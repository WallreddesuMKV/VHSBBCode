import { NextResponse } from 'next/server';
import { requireVerifiedUser } from '../../utils/requireAuth';
import {
  fetchSteamNewReleases,
  fetchSceneReleases,
  getCachedForumIndex,
  findForumMatch,
  extractVersionBuild,
  compareVersionBuild,
  fetchSteamAppInfo,
  fetchForumTopicBuildId,
} from '../../utils/releaseRadar';

async function mapWithConcurrency(list, limit, fn) {
  const results = new Array(list.length);
  let idx = 0;
  async function worker() {
    while (idx < list.length) {
      const cur = idx++;
      results[cur] = await fn(list[cur], cur);
    }
  }
  const workers = Array.from({ length: Math.min(limit, list.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

export async function GET(request) {
  const { response: authError } = await requireVerifiedUser();
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const tab = searchParams.get('tab') === 'scene' ? 'scene' : 'steam';
    const sceneSource = searchParams.get('sceneSource') === 'predb' ? 'predb' : 'xrel';
    const tagsParam = searchParams.get('tags') || '';
    const query = searchParams.get('q') || '';
    const sort = searchParams.get('sort') || 'Released_DESC';
    const page = Math.max(1, parseInt(searchParams.get('page'), 10) || 1);
    const checkForum = searchParams.get('checkForum') !== '0';
    const refreshForum = searchParams.get('refreshForum') === '1';

    const feedPromise =
      tab === 'scene'
        ? fetchSceneReleases({ source: sceneSource, query, page, count: 30 })
        : fetchSteamNewReleases({ tags: tagsParam, query, sort, page, count: 30 });

    const forumPromise = checkForum
      ? getCachedForumIndex({ forceRefresh: refreshForum }).catch(err => ({
          error: err.message,
          topics: [],
          lookup: null,
          fetchedAt: null,
        }))
      : Promise.resolve(null);

    const [feed, forum] = await Promise.all([feedPromise, forumPromise]);

    let matchedCount = 0;
    let missingCount = 0;
    let outdatedCount = 0;

    // First pass: match every item against the cached VHSTaPE forum index
    const matchedItems = feed.items.map(item => {
      if (!forum?.lookup) {
        return { ...item, forumStatus: 'unchecked', forumTopic: null, versionStatus: 'unknown' };
      }
      const match = findForumMatch(item.title, forum.lookup);
      if (match) {
        matchedCount++;
        return {
          ...item,
          forumStatus: 'exists',
          forumTopic: {
            id: match.id,
            title: match.title,
            url: match.url,
            author: match.author || '',
            version: match.version || '',
            build: match.build || '',
            versionLabel: match.versionLabel || '',
          },
          versionStatus: 'unknown',
        };
      }
      missingCount++;
      return { ...item, forumStatus: 'missing', forumTopic: null, versionStatus: 'unknown' };
    });

    // Second pass: enrich with Steam game size/Build ID + forum topic body Build ID fallback
    const items = await mapWithConcurrency(matchedItems, 8, async item => {
      let forumTopic = item.forumTopic;

      // If matched on forum but topic title had no Build ID, check the first post content
      if (forumTopic && !forumTopic.build && forumTopic.id) {
        const postBuild = await fetchForumTopicBuildId(forumTopic.id);
        if (postBuild) {
          const parts = [];
          if (forumTopic.version) parts.push(`v${forumTopic.version}`);
          parts.push(`Build ${postBuild}`);
          forumTopic = {
            ...forumTopic,
            build: postBuild,
            versionLabel: parts.join(' • '),
          };
        }
      }

      if (tab === 'scene') {
        const incomingVer = extractVersionBuild(item.release);
        const versionStatus = forumTopic
          ? compareVersionBuild(incomingVer, forumTopic)
          : 'unknown';
        if (versionStatus === 'newer') outdatedCount++;
        return {
          ...item,
          forumTopic,
          incomingVersion: incomingVer.label || '',
          versionStatus,
        };
      }

      // Steam tab: fetch depot size + live public Build ID via SteamCMD (cached 30m)
      const steamInfo = item.appid
        ? await fetchSteamAppInfo(item.appid)
        : { buildId: '', sizeMb: 0, size: '' };

      const incomingVer = steamInfo.buildId
        ? { version: '', build: steamInfo.buildId, label: `Build ${steamInfo.buildId}` }
        : { version: '', build: '', label: '' };

      const versionStatus =
        forumTopic && steamInfo.buildId
          ? compareVersionBuild(incomingVer, forumTopic)
          : 'unknown';
      if (versionStatus === 'newer') outdatedCount++;

      return {
        ...item,
        size: steamInfo.size,
        sizeMb: steamInfo.sizeMb,
        forumTopic,
        incomingVersion: incomingVer.label,
        versionStatus,
      };
    });

    return NextResponse.json({
      success: true,
      tab,
      sceneSource,
      items,
      totalCount: feed.totalCount,
      page: feed.page,
      perPage: feed.perPage,
      forumStats: forum
        ? {
            totalTopics: forum.topics?.length || 0,
            fetchedAt: forum.fetchedAt || null,
            cached: Boolean(forum.cached),
            matchedCount,
            missingCount,
            outdatedCount,
            error: forum.error || null,
          }
        : null,
    });
  } catch (error) {
    console.error('Release radar error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to load release radar.' },
      { status: 500 }
    );
  }
}
