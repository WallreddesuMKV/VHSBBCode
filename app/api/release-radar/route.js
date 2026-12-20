import { NextResponse } from 'next/server';
import { requireVerifiedUser } from '../../utils/requireAuth';
import {
  fetchSteamNewReleases,
  fetchSceneReleases,
  getCachedForumIndex,
  findForumMatch,
  extractVersionBuild,
  compareVersionBuild,
  fetchSteamBuildId,
} from '../../utils/releaseRadar';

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

    // Second pass: compare incoming build/version vs forum build/version
    const items = await Promise.all(
      matchedItems.map(async item => {
        if (tab === 'scene') {
          const incomingVer = extractVersionBuild(item.release);
          const versionStatus = item.forumTopic
            ? compareVersionBuild(incomingVer, item.forumTopic)
            : 'unknown';
          if (versionStatus === 'newer') outdatedCount++;
          return {
            ...item,
            incomingVersion: incomingVer.label || '',
            versionStatus,
          };
        }

        // Steam tab: fetch live Steam public Build ID only for games already on the forum
        if (item.forumTopic && item.appid) {
          const liveBuildId = await fetchSteamBuildId(item.appid);
          const incomingVer = liveBuildId
            ? { version: '', build: liveBuildId, label: `Build ${liveBuildId}` }
            : { version: '', build: '', label: '' };
          const versionStatus = liveBuildId
            ? compareVersionBuild(incomingVer, item.forumTopic)
            : 'unknown';
          if (versionStatus === 'newer') outdatedCount++;
          return {
            ...item,
            incomingVersion: incomingVer.label,
            versionStatus,
          };
        }

        return item;
      })
    );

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
