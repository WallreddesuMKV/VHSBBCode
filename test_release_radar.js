// test_release_radar.js — Minimal runnable check for Release Radar normalization, parsing, and forum matching
import assert from 'node:assert';
import { parseForumTopics } from './app/utils/indexGenerator.js';
import {
  normalizeGameTitle,
  extractVersionBuild,
  compareVersionBuild,
  parseSteamDepotSizeMb,
  parseBuildIdFromPostHtml,
  buildForumLookup,
  findForumMatch,
  parseSteamSearchHtml,
} from './app/utils/releaseRadar.js';

console.log('--- Running Release Radar Verification Checks ---');

// 1. Title normalization across forum, Steam, and Scene naming
assert.strictEqual(
  normalizeGameTitle('A Dance of Fire and Ice v2.9.8 MULTi15-Repack'),
  'a dance of fire and ice'
);
assert.strictEqual(
  normalizeGameTitle('Yet.Another.Zombie.Survivors.Update.v1.0.2-RUNE'),
  'yet another zombie survivors'
);
assert.strictEqual(
  normalizeGameTitle('Ace Attorney Investigations Collection Build 20413232 MULTi7-Repack'),
  'ace attorney investigations collection'
);
console.log('✓ normalizeGameTitle passed');

// 2. Version & Build extraction + comparison
const vForum = extractVersionBuild('A Dance of Fire and Ice v2.9.8 MULTi15-Repack');
assert.strictEqual(vForum.version, '2.9.8');
assert.strictEqual(vForum.label, 'v2.9.8');

const bForum = extractVersionBuild('Ace Attorney Investigations Collection Build 20413232 MULTi7-Repack');
assert.strictEqual(bForum.build, '20413232');
assert.strictEqual(bForum.label, 'Build 20413232');

const vSceneNewer = extractVersionBuild('A.Dance.of.Fire.and.Ice.Update.v2.10.0-TENOKE');
assert.strictEqual(compareVersionBuild(vSceneNewer, vForum), 'newer');
assert.strictEqual(compareVersionBuild(extractVersionBuild('v2.9.8'), vForum), 'same');
assert.strictEqual(compareVersionBuild({ build: '20500000' }, bForum), 'newer');
assert.strictEqual(compareVersionBuild({ build: '20413232' }, bForum), 'same');
console.log('✓ extractVersionBuild & compareVersionBuild passed');

// 3. phpBB topic row author (repacker) parsing
const phpbbRow = `
<li class="row bg2 sticky">
  <dl class="row-item sticky_read"><dt><div class="list-inner">
    <a href="./viewtopic.php?t=83&amp;sid=abc" class="topictitle">(The Lingering) Graveyard Visit v.2015 Repack</a>
    <div class="responsive-show clutter">Last post by <a class="username">OtherUser</a></div>
    <div class="topic-poster responsive-hide left-box">by <a href="./memberlist.php?mode=viewprofile&amp;u=2" class="username-coloured">Wallreddesu</a></div>
  </div></dt></dl>
</li>`;
const parsedRows = parseForumTopics(phpbbRow);
assert.strictEqual(parsedRows.length, 1);
assert.strictEqual(parsedRows[0].author, 'Wallreddesu', 'Should extract topic poster, not last post author');
console.log('✓ parseForumTopics repacker author extraction passed');

// 4. Forum lookup & matching (including leading bracketed studio prefix + author + version)
const forumTopics = [
  { id: '165', title: "[Chilla's Art] Inunaki Tunnel v1.0 Repack", author: 'Wallreddesu' },
  { id: '238', title: 'A Dance of Fire and Ice v2.9.8 MULTi15-Repack', author: 'Wallreddesu' },
  { id: '515', title: 'Ace Attorney Investigations Collection Build 20413232 MULTi7-Repack', author: 'RepackerB' },
];
const lookup = buildForumLookup(forumTopics);

const m1 = findForumMatch('A Dance of Fire and Ice', lookup);
assert.ok(m1 && m1.id === '238' && m1.author === 'Wallreddesu' && m1.versionLabel === 'v2.9.8');

const m2 = findForumMatch('Inunaki Tunnel', lookup);
assert.ok(m2 && m2.id === '165' && m2.author === 'Wallreddesu');

const m3 = findForumMatch('Totally Unposted Indie Horror Game', lookup);
assert.strictEqual(m3, null);
console.log('✓ buildForumLookup & findForumMatch passed');

// 5. Steam search HTML parser
const sampleSteamHtml = `
<a href="https://store.steampowered.com/app/4201310/Rudravati/" data-ds-appid="4201310" data-ds-tagids="[1721,1667]" class="search_result_row ds_collapse_flag ">
  <div class="search_capsule"><img src="https://example.com/cap.jpg" ></div>
  <div class="responsive_search_name_combined">
    <div class="search_name ellipsis"><span class="title">Rudravati: Curse &amp; Fear</span></div>
    <div class="search_released responsive_secondrow"> 19 Dec, 2026 </div>
    <div class="discount_final_price">$9.99</div>
  </div>
</a>`;
const parsed = parseSteamSearchHtml(sampleSteamHtml);
assert.strictEqual(parsed.length, 1);
assert.strictEqual(parsed[0].appid, '4201310');
assert.strictEqual(parsed[0].title, 'Rudravati: Curse & Fear');
assert.strictEqual(parsed[0].releaseDate, '19 Dec, 2026');
assert.strictEqual(parsed[0].price, '$9.99');
assert.strictEqual(parsed[0].steamDbUrl, 'https://steamdb.info/app/4201310/');
console.log('✓ parseSteamSearchHtml passed');

// 6. Steam depot size & forum post Build ID extraction
const sampleDepots = {
  '3500391': { manifests: { public: { size: String(5 * 1024 * 1024 * 1024) } } },
  '3500392': { config: { oslist: 'macos' }, manifests: { public: { size: String(4 * 1024 * 1024 * 1024) } } },
  '4059840': { dlcappid: '9999', manifests: { public: { size: String(2 * 1024 * 1024 * 1024) } } },
};
assert.strictEqual(Math.round(parseSteamDepotSizeMb(sampleDepots)), 5120);

const samplePostHtml = '<div class="content"><div>Game Info</div><b>Based On:</b> A Dance of Fire and Ice (Build 21638462)</div>';
assert.strictEqual(parseBuildIdFromPostHtml(samplePostHtml), '21638462');
console.log('✓ parseSteamDepotSizeMb & parseBuildIdFromPostHtml passed');

console.log('All Release Radar verification checks passed!');
