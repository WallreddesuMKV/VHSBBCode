import { decodeHtmlEntities, fetchForumIndex } from './indexGenerator.js';

const REQUEST_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json,text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

export const STEAM_GENRE_TAGS = [
  { id: '1667', label: 'Horror' },
  { id: '1721', label: 'Psychological Horror' },
  { id: '3978', label: 'Survival Horror' },
  { id: '19', label: 'Action' },
  { id: '21', label: 'Adventure' },
  { id: '492', label: 'Indie' },
  { id: '122', label: 'RPG' },
  { id: '599', label: 'Simulation' },
  { id: '9', label: 'Strategy' },
  { id: '1662', label: 'Survival' },
  { id: '4182', label: 'Singleplayer' },
  { id: '1685', label: 'Co-op' },
  { id: '1695', label: 'Open World' },
  { id: '1742', label: 'Story Rich' },
  { id: '1716', label: 'Roguelike' },
  { id: '3839', label: 'First-Person' },
  { id: '1663', label: 'FPS' },
  { id: '1664', label: 'Puzzle' },
  { id: '4085', label: 'Anime' },
  { id: '3799', label: 'Visual Novel' },
  { id: '4004', label: 'Retro' },
  { id: '699', label: 'Racing' },
];

// Normalize game / forum / scene titles for cross-checking against VHSTaPE forum topics
export function normalizeGameTitle(raw) {
  if (!raw) return '';
  let s = decodeHtmlEntities(String(raw)).trim();

  // Strip trailing scene group suffix like -RUNE, -TENOKE, -FLT, -RAZOR1911, -ELAMIGOS
  s = s.replace(/-[A-Za-z0-9_]{2,16}$/, '');

  // Replace dots/underscores used as spaces in scene dirnames
  if (!/\s/.test(s) && /[._]/.test(s)) {
    s = s.replace(/[._]+/g, ' ');
  }

  // Strip common repack / forum / scene suffixes starting from version/build/update/multi markers
  s = s.replace(
    /\b(?:v\.?\d[\w.-]*|build\s*\d[\w.-]*|rev\.?\s*\d[\w.-]*|update\s*(?:v\.?\d[\w.-]*)?|multi\d+|repack|elamigos|fitgirl|dodi|vhstape|crackfix|proper|repack|hotfix|incl\.?\s*dlc.*|plus\s*\d+\s*trainer|trainer|iso|gog|p2p)\b.*$/i,
    ''
  );

  // Strip bracketed creator prefixes/tags like [Chilla's Art] or (The Lingering) only as fallback
  s = s
    .replace(/[™®©]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toLowerCase();

  return s;
}

// Secondary normalization that strips leading bracketed/parenthetical labels e.g. "[Chilla's Art] Title"
function stripLeadingTag(raw) {
  return normalizeGameTitle(String(raw || '').replace(/^\s*(?:\[[^\]]+\]|\([^)]+\))\s*/g, ''));
}

export function extractVersionBuild(raw) {
  if (!raw) return { version: '', build: '', label: '' };
  const s = decodeHtmlEntities(String(raw));

  const buildMatch = s.match(/\bbuild[._\s-]*(\d{4,})\b/i);
  const build = buildMatch ? buildMatch[1] : '';

  // Match v1.2.3, v.2015, v481d, Update.v1.0.2 (avoid matching 'v' inside words)
  const verMatch = s.match(/(?:^|[\s._(-])v\.?\s*(\d+(?:[._]\d+)*[a-z]?)(?=$|[\s._)-])/i);
  const version = verMatch ? verMatch[1].replace(/_/g, '.') : '';

  const parts = [];
  if (version) parts.push(`v${version}`);
  if (build) parts.push(`Build ${build}`);

  return { version, build, label: parts.join(' • ') };
}

function compareNumericParts(a, b) {
  const pa = String(a).split(/[^0-9]+/).filter(Boolean).map(Number);
  const pb = String(b).split(/[^0-9]+/).filter(Boolean).map(Number);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  if (String(a).toLowerCase() === String(b).toLowerCase()) return 0;
  return String(a).localeCompare(String(b));
}

export function compareVersionBuild(incoming, forum) {
  if (!incoming || !forum) return 'unknown';

  if (incoming.build && forum.build) {
    const cmp = compareNumericParts(incoming.build, forum.build);
    if (cmp === 0) return 'same';
    return cmp > 0 ? 'newer' : 'older';
  }

  if (incoming.version && forum.version) {
    const cmp = compareNumericParts(incoming.version, forum.version);
    if (cmp === 0) return 'same';
    return cmp > 0 ? 'newer' : 'older';
  }

  return 'unknown';
}

const STEAM_INFO_TTL_MS = 30 * 60 * 1000;
const steamInfoCache = new Map();

export function parseSteamDepotSizeMb(depots) {
  if (!depots || typeof depots !== 'object') return 0;
  let baseBytes = 0;
  let allBytes = 0;

  for (const [id, dep] of Object.entries(depots)) {
    if (!/^\d+$/.test(id) || !dep || typeof dep !== 'object') continue;
    const os = String(dep.config?.oslist || '').toLowerCase();
    if (os && !os.includes('windows')) continue;

    const rawBytes = Number(dep.manifests?.public?.size || dep.maxsize || 0);
    if (!Number.isFinite(rawBytes) || rawBytes <= 0) continue;

    allBytes += rawBytes;
    if (!dep.dlcappid) {
      baseBytes += rawBytes;
    }
  }

  const chosenBytes = baseBytes > 0 ? baseBytes : allBytes;
  if (chosenBytes <= 0) return 0;
  return chosenBytes / (1024 * 1024);
}

export async function fetchSteamAppInfo(appid) {
  if (!appid || !/^\d+$/.test(String(appid))) {
    return { buildId: '', sizeMb: 0, size: '' };
  }
  const key = String(appid);
  const cached = steamInfoCache.get(key);
  if (cached && Date.now() - cached.at < STEAM_INFO_TTL_MS) {
    return cached.data;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`https://api.steamcmd.net/v1/info/${key}`, {
      headers: REQUEST_HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) return { buildId: '', sizeMb: 0, size: '' };
    const json = await res.json();
    const appData = json?.data?.[key] || (json?.data && Object.values(json.data)[0]);
    const bId = appData?.depots?.branches?.public?.buildid;
    const buildId = bId ? String(bId) : '';
    const sizeMb = parseSteamDepotSizeMb(appData?.depots);
    const data = {
      buildId,
      sizeMb: sizeMb > 0 ? Math.round(sizeMb) : 0,
      size: formatSizeMb(sizeMb),
    };
    steamInfoCache.set(key, { data, at: Date.now() });
    return data;
  } catch {
    return { buildId: '', sizeMb: 0, size: '' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSteamBuildId(appid) {
  const info = await fetchSteamAppInfo(appid);
  return info.buildId;
}

const FORUM_TOPIC_TTL_MS = 30 * 60 * 1000;
const forumTopicBuildCache = new Map();

export function parseBuildIdFromPostHtml(html) {
  if (!html) return '';
  const idx = html.indexOf('<div class="content">');
  const slice = idx >= 0 ? html.slice(idx, idx + 6500) : html.slice(0, 6500);
  const plain = decodeHtmlEntities(slice.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
  const basedOn = plain.match(/Based\s+On\s*:[^|\n]{0,160}?\bBuild\s*[:#]?\s*(\d{5,})\b/i);
  if (basedOn) return basedOn[1];
  const generic = plain.match(/\bBuild\s*[:#]?\s*(\d{5,})\b/i);
  return generic ? generic[1] : '';
}

export async function fetchForumTopicBuildId(topicId) {
  if (!topicId || !/^\d+$/.test(String(topicId))) return '';
  const key = String(topicId);
  const cached = forumTopicBuildCache.get(key);
  if (cached && Date.now() - cached.at < FORUM_TOPIC_TTL_MS) {
    return cached.buildId;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`https://vhstaperepacks.com/viewtopic.php?t=${key}`, {
      headers: REQUEST_HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) return '';
    const html = await res.text();
    const buildId = parseBuildIdFromPostHtml(html);
    forumTopicBuildCache.set(key, { buildId, at: Date.now() });
    return buildId;
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

export function buildForumLookup(topics = []) {
  const exact = new Map();
  const entries = [];

  for (const t of topics) {
    if (!t?.title) continue;
    const norm = normalizeGameTitle(t.title);
    const stripped = stripLeadingTag(t.title);
    const verInfo = extractVersionBuild(t.title);
    const item = {
      id: t.id,
      title: t.title,
      author: t.author || '',
      version: verInfo.version,
      build: verInfo.build,
      versionLabel: verInfo.label,
      url: `https://vhstaperepacks.com/viewtopic.php?t=${t.id}`,
      norm,
      stripped,
    };
    if (norm && !exact.has(norm)) exact.set(norm, item);
    if (stripped && !exact.has(stripped)) exact.set(stripped, item);
    if (norm) entries.push(item);
  }

  return { exact, entries };
}

export function findForumMatch(title, lookup) {
  if (!title || !lookup) return null;
  const norm = normalizeGameTitle(title);
  if (!norm || norm.length < 2) return null;

  if (lookup.exact.has(norm)) {
    return lookup.exact.get(norm);
  }

  const stripped = stripLeadingTag(title);
  if (stripped && lookup.exact.has(stripped)) {
    return lookup.exact.get(stripped);
  }

  // ponytail: O(n) prefix/word-boundary scan across ~900 forum topics; fast enough under ~5k topics.
  // Upgrade to a prefix trie or token index if the forum grows past 10k topics.
  if (norm.length >= 6) {
    for (const entry of lookup.entries) {
      if (!entry.norm || entry.norm.length < 6) continue;
      if (
        entry.norm.startsWith(norm + ' ') ||
        norm.startsWith(entry.norm + ' ')
      ) {
        return entry;
      }
    }
  }

  return null;
}

export function parseSteamSearchHtml(html) {
  if (!html) return [];
  const items = [];
  const rowRegex = /<a\b[^>]*class="[^"]*search_result_row[^"]*"[^>]*>[\s\S]*?<\/a>/g;
  let match;

  while ((match = rowRegex.exec(html)) !== null) {
    const block = match[0];
    const appIdMatch = block.match(/data-ds-appid="(\d+)"/);
    if (!appIdMatch) continue;
    const appid = appIdMatch[1];

    const titleMatch = block.match(/<span class="title">([\s\S]*?)<\/span>/);
    const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '')).trim() : '';
    if (!title) continue;

    const capsuleMatch = block.match(/<div class="search_capsule">\s*<img[^>]*src="([^"]+)"/);
    const capsule = capsuleMatch ? capsuleMatch[1] : '';

    const releasedMatch = block.match(/class="[^"]*search_released[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const releaseDate = releasedMatch
      ? decodeHtmlEntities(releasedMatch[1].replace(/<[^>]+>/g, '')).trim()
      : '';

    const priceMatch = block.match(/class="discount_final_price"[^>]*>([\s\S]*?)<\/div>/);
    const price = priceMatch
      ? decodeHtmlEntities(priceMatch[1].replace(/<[^>]+>/g, '')).trim()
      : '';

    const tagMatch = block.match(/data-ds-tagids="\[([^\]]*)\]"/);
    const tagIds = tagMatch
      ? tagMatch[1]
          .split(',')
          .map(x => x.trim())
          .filter(Boolean)
      : [];

    items.push({
      id: `steam-${appid}`,
      appid,
      title,
      capsule,
      releaseDate,
      price,
      tagIds,
      storeUrl: `https://store.steampowered.com/app/${appid}/`,
      steamDbUrl: `https://steamdb.info/app/${appid}/`,
    });
  }

  return items;
}

export async function fetchSteamNewReleases({
  tags = [],
  query = '',
  sort = 'Released_DESC',
  page = 1,
  count = 30,
} = {}) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeCount = Math.max(10, Math.min(50, parseInt(count, 10) || 30));
  const start = (safePage - 1) * safeCount;

  const allowedSorts = new Set(['Released_DESC', 'Relevance_DESC', 'Reviews_DESC']);
  const safeSort = allowedSorts.has(sort) ? sort : 'Released_DESC';

  const cleanQuery = String(query || '').trim();
  const params = new URLSearchParams({
    start: String(start),
    count: String(safeCount),
    category1: '998', // Games only
    infinite: '1',
    cc: 'us',
    l: 'english',
  });

  if (cleanQuery) {
    params.set('term', cleanQuery);
  }
  if (safeSort !== 'Relevance_DESC') {
    params.set('sort_by', safeSort);
  }

  const cleanTags = (Array.isArray(tags) ? tags : String(tags || '').split(','))
    .map(t => String(t).trim())
    .filter(t => /^\d+$/.test(t));

  if (cleanTags.length > 0) {
    params.set('tags', cleanTags.join(','));
  }

  const url = `https://store.steampowered.com/search/results/?${params.toString()}`;
  const res = await fetch(url, { headers: REQUEST_HEADERS });
  if (!res.ok) {
    throw new Error(`Steam Store search failed: HTTP ${res.status}`);
  }
  const data = await res.json();
  const items = parseSteamSearchHtml(data.results_html || '');
  return {
    items,
    totalCount: Number(data.total_count) || items.length,
    page: safePage,
    perPage: safeCount,
  };
}

function formatSizeMb(mb) {
  const n = Number(mb);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 1024) return `${(n / 1024).toFixed(2)} GB`;
  return `${Math.round(n)} MB`;
}

export async function fetchSceneReleases({
  source = 'xrel',
  query = '',
  page = 1,
  count = 30,
} = {}) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeCount = Math.max(10, Math.min(50, parseInt(count, 10) || 30));
  const cleanQuery = String(query || '').trim();

  if (source === 'predb') {
    const params = new URLSearchParams({
      section: 'GAMES',
      page: String(safePage),
    });
    if (cleanQuery) params.set('q', cleanQuery);

    const res = await fetch(`https://api.predb.net/?${params.toString()}`, {
      headers: REQUEST_HEADERS,
    });
    if (!res.ok) {
      throw new Error(`PreDB API failed: HTTP ${res.status}`);
    }
    const json = await res.json();
    const list = Array.isArray(json.data) ? json.data : [];
    const items = list.map(row => {
      const release = row.release || '';
      const cleanTitle = release
        .replace(/-[A-Za-z0-9_]{2,16}$/, '')
        .replace(/[._]+/g, ' ')
        .trim();
      const sizeMb = Number(row.size) > 0 ? Math.round(Number(row.size)) : 0;
      return {
        id: `predb-${row.id}`,
        release,
        title: cleanTitle,
        group: row.group || '',
        section: row.section || 'GAMES',
        size: formatSizeMb(sizeMb),
        sizeMb,
        timestamp: row.pretime ? Number(row.pretime) * 1000 : null,
        sourceUrl: row.url ? `https://predb.net${row.url}` : 'https://predb.net/',
        source: 'predb',
      };
    });

    return {
      items,
      totalCount: Number(json.results) || items.length,
      page: safePage,
      perPage: items.length || safeCount,
    };
  }

  // Default: xREL v2 public API
  const url = cleanQuery
    ? `https://api.xrel.to/v2/search/releases.json?q=${encodeURIComponent(cleanQuery)}&scene=true&p2p=false&limit=${safeCount}`
    : `https://api.xrel.to/v2/release/browse_category.json?category_name=GAMES&per_page=${safeCount}&page=${safePage}`;

  const res = await fetch(url, { headers: REQUEST_HEADERS });
  if (!res.ok) {
    throw new Error(`xREL API failed: HTTP ${res.status}`);
  }
  const json = await res.json();
  const list = Array.isArray(json.list)
    ? json.list
    : Array.isArray(json.results)
      ? json.results
      : [];

  const items = list.map(row => {
    const release = row.dirname || '';
    const extTitle = row.ext_info?.title || '';
    const fallbackTitle = release
      .replace(/-[A-Za-z0-9_]{2,16}$/, '')
      .replace(/[._]+/g, ' ')
      .trim();
    let sizeMb = 0;
    if (row.size && Number(row.size.number) > 0) {
      const n = Number(row.size.number);
      const unit = String(row.size.unit || 'MB').toUpperCase();
      if (unit === 'GB') sizeMb = Math.round(n * 1024);
      else if (unit === 'TB') sizeMb = Math.round(n * 1024 * 1024);
      else if (unit === 'KB') sizeMb = Math.max(1, Math.round(n / 1024));
      else sizeMb = Math.round(n);
    }
    const sizeText = sizeMb > 0 ? formatSizeMb(sizeMb) : '';

    return {
      id: `xrel-${row.id || release}`,
      release,
      title: extTitle || fallbackTitle,
      group: row.group_name || '',
      section: 'GAMES',
      size: sizeText,
      sizeMb,
      timestamp: row.time ? Number(row.time) * 1000 : null,
      sourceUrl: row.link_href || 'https://www.xrel.to/games-release-list.html',
      source: 'xrel',
    };
  });

  return {
    items,
    totalCount: Number(json.total_count) || items.length,
    page: safePage,
    perPage: safeCount,
  };
}

// ponytail: in-memory forum topic cache (10 min TTL) per server instance so tab/tag switches don't re-crawl 36 forum pages.
// Upgrade to Supabase/Redis cache if deployed across many serverless instances with heavy concurrent traffic.
const FORUM_CACHE_TTL_MS = 10 * 60 * 1000;
let forumCache = {
  topics: null,
  lookup: null,
  fetchedAt: 0,
  inFlight: null,
};

export async function getCachedForumIndex({ forceRefresh = false } = {}) {
  const now = Date.now();
  if (!forceRefresh && forumCache.lookup && now - forumCache.fetchedAt < FORUM_CACHE_TTL_MS) {
    return {
      topics: forumCache.topics,
      lookup: forumCache.lookup,
      fetchedAt: forumCache.fetchedAt,
      cached: true,
    };
  }

  if (forumCache.inFlight && !forceRefresh) {
    return forumCache.inFlight;
  }

  const job = (async () => {
    const idx = await fetchForumIndex({ includeHeader: false });
    const flatTopics = [];
    for (const key of idx.sectionKeys || []) {
      const list = idx.groups?.[key] || [];
      flatTopics.push(...list);
    }
    const lookup = buildForumLookup(flatTopics);
    const fetchedAt = Date.now();
    forumCache = { topics: flatTopics, lookup, fetchedAt, inFlight: null };
    return { topics: flatTopics, lookup, fetchedAt, cached: false };
  })();

  forumCache.inFlight = job;
  try {
    return await job;
  } catch (err) {
    forumCache.inFlight = null;
    throw err;
  }
}
