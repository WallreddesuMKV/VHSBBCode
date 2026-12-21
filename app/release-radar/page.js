'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Header from '../components/Header';
import { useLang } from '../utils/useLang';
import { STEAM_GENRE_TAGS } from '../utils/releaseRadar';
import {
  IconSteam,
  IconRefresh,
  IconExternal,
  IconGenerator,
  IconRadar,
  IconCheck,
} from '../components/Icons';

function formatRelativeTime(ts) {
  if (!ts) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString();
}

export default function ReleaseRadarPage() {
  const { lang, setLang, dict } = useLang();
  const t = dict.releaseRadar;

  const [tab, setTab] = useState('steam'); // 'steam' | 'scene'
  const [sceneSource, setSceneSource] = useState('xrel'); // 'xrel' | 'predb'
  const [selectedTags, setSelectedTags] = useState([]);
  const [sort, setSort] = useState('Released_DESC');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [forumFilter, setForumFilter] = useState('all'); // 'all' | 'missing' | 'outdated' | 'exists'
  const [sizeFilter, setSizeFilter] = useState('all'); // 'all' | 'lt1' | '1to5' | '5to20' | 'gt20'
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(false);
  const [refreshingForum, setRefreshingForum] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  const fetchRadar = useCallback(
    async ({ forceRefreshForum = false } = {}) => {
      if (forceRefreshForum) setRefreshingForum(true);
      else setLoading(true);
      setError('');

      try {
        const params = new URLSearchParams({
          tab,
          sceneSource,
          sort,
          page: String(page),
          checkForum: '1',
        });
        if (tab === 'steam' && selectedTags.length > 0) {
          params.set('tags', selectedTags.join(','));
        }
        if (activeQuery.trim()) {
          params.set('q', activeQuery.trim());
        }
        if (forceRefreshForum) {
          params.set('refreshForum', '1');
        }

        const res = await fetch(`/api/release-radar?${params.toString()}`);
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(json?.error || `HTTP ${res.status}`);
        }
        setData(json);
      } catch (err) {
        setError(err.message || t.error_load);
      } finally {
        setLoading(false);
        setRefreshingForum(false);
      }
    },
    [tab, sceneSource, selectedTags, sort, page, activeQuery, t.error_load]
  );

  useEffect(() => {
    fetchRadar();
  }, [fetchRadar]);

  function handleSwitchTab(nextTab) {
    if (nextTab === tab) return;
    setTab(nextTab);
    setPage(1);
    setForumFilter('all');
    setSizeFilter('all');
  }

  function handleToggleTag(tagId) {
    setPage(1);
    setSelectedTags(prev =>
      prev.includes(tagId) ? prev.filter(id => id !== tagId) : [...prev, tagId]
    );
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    setActiveQuery(searchInput.trim());
  }

  function handleClearSearch() {
    setSearchInput('');
    setActiveQuery('');
    setPage(1);
  }

  const allItems = data?.items || [];
  const filteredItems = allItems.filter(item => {
    if (forumFilter === 'missing' && item.forumStatus !== 'missing') return false;
    if (forumFilter === 'outdated' && !(item.forumStatus === 'exists' && item.versionStatus === 'newer')) return false;
    if (forumFilter === 'exists' && item.forumStatus !== 'exists') return false;

    if (sizeFilter !== 'all') {
      const mb = Number(item.sizeMb) || 0;
      if (mb <= 0) return false;
      if (sizeFilter === 'lt1' && mb >= 1024) return false;
      if (sizeFilter === '1to5' && (mb < 1024 || mb >= 5 * 1024)) return false;
      if (sizeFilter === '5to20' && (mb < 5 * 1024 || mb >= 20 * 1024)) return false;
      if (sizeFilter === 'gt20' && mb < 20 * 1024) return false;
    }

    return true;
  });

  const forumStats = data?.forumStats;
  const totalPages =
    data?.totalCount && data?.perPage
      ? Math.max(1, Math.ceil(data.totalCount / data.perPage))
      : null;

  return (
    <>
      <Header currentLang={lang} onLangChange={setLang} />
      <main id="main-content" className="main-layout">
        <div className="page-header">
          <div>
            <h1 className="page-title">{t.title}</h1>
            <p className="page-subtitle">{t.subtitle}</p>
          </div>
          <div className="radar-header-actions">
            {forumStats && (
              <span className="radar-forum-meta" title={forumStats.error || ''}>
                {forumStats.error
                  ? t.forum_offline
                  : `${forumStats.totalTopics} ${t.forum_indexed}`}
              </span>
            )}
            <button
              type="button"
              className="neo-btn neo-btn-subtle"
              disabled={refreshingForum || loading}
              onClick={() => fetchRadar({ forceRefreshForum: true })}
            >
              <IconRefresh size={14} />
              {refreshingForum ? t.refreshing_forum : t.refresh_forum}
            </button>
          </div>
        </div>

        {/* Main Unified Controls Card */}
        <section className="neo-card">
          <div className="neo-card-header">
            <div
              className="source-switch"
              role="tablist"
              aria-label={t.title}
              style={{ margin: 0, width: 'min(520px, 100%)', gridTemplateColumns: '1fr 1fr' }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'steam'}
                className={`source-btn ${tab === 'steam' ? 'active' : ''}`}
                onClick={() => handleSwitchTab('steam')}
              >
                <IconSteam size={14} />
                {t.tab_steam}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'scene'}
                className={`source-btn ${tab === 'scene' ? 'active' : ''}`}
                onClick={() => handleSwitchTab('scene')}
              >
                <IconRadar size={14} />
                {t.tab_scene}
              </button>
            </div>

            {tab === 'scene' && (
              <div
                className="source-switch"
                role="group"
                aria-label={t.scene_source_label}
                style={{ margin: 0, width: 220, gridTemplateColumns: '1fr 1fr' }}
              >
                <button
                  type="button"
                  className={`source-btn ${sceneSource === 'xrel' ? 'active' : ''}`}
                  style={{ minHeight: 34, padding: '5px 10px', fontSize: 12 }}
                  onClick={() => {
                    setSceneSource('xrel');
                    setPage(1);
                  }}
                >
                  xREL
                </button>
                <button
                  type="button"
                  className={`source-btn ${sceneSource === 'predb' ? 'active' : ''}`}
                  style={{ minHeight: 34, padding: '5px 10px', fontSize: 12 }}
                  onClick={() => {
                    setSceneSource('predb');
                    setPage(1);
                  }}
                >
                  PreDB
                </button>
              </div>
            )}
          </div>

          <div className="neo-card-body">
            {/* Search & Sort Row */}
            <form className="radar-controls-row" onSubmit={handleSearchSubmit}>
              <div className="input-group" style={{ flex: 1, minWidth: 220 }}>
                <input
                  type="text"
                  value={searchInput}
                  onChange={e => setSearchInput(e.target.value)}
                  placeholder={tab === 'steam' ? t.search_steam_ph : t.search_scene_ph}
                  aria-label={tab === 'steam' ? t.search_steam_ph : t.search_scene_ph}
                />
                {activeQuery && (
                  <button
                    type="button"
                    className="neo-btn neo-btn-subtle"
                    onClick={handleClearSearch}
                  >
                    {t.clear_btn}
                  </button>
                )}
                <button type="submit" className="neo-btn neo-btn-primary" disabled={loading}>
                  {t.search_btn}
                </button>
              </div>

              {tab === 'steam' && (
                <select
                  className="radar-sort-select"
                  value={sort}
                  aria-label={t.sort_label}
                  onChange={e => {
                    setSort(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="Released_DESC">{t.sort_newest}</option>
                  <option value="Relevance_DESC">{t.sort_relevance}</option>
                  <option value="Reviews_DESC">{t.sort_reviews}</option>
                </select>
              )}
            </form>

            {/* Genre / Tag Pills (Steam tab) */}
            {tab === 'steam' && (
              <div className="radar-tags-wrap">
                <div className="radar-tags-head">
                  <span className="form-label" style={{ margin: 0 }}>
                    {t.tags_label}
                  </span>
                  {selectedTags.length > 0 && (
                    <button
                      type="button"
                      className="radar-clear-link"
                      onClick={() => {
                        setSelectedTags([]);
                        setPage(1);
                      }}
                    >
                      {t.clear_tags} ({selectedTags.length})
                    </button>
                  )}
                </div>
                <div className="index-letter-pills" role="group" aria-label={t.tags_label}>
                  {STEAM_GENRE_TAGS.map(tag => {
                    const active = selectedTags.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        aria-pressed={active}
                        className={`index-letter-pill ${active ? 'active' : ''}`}
                        onClick={() => handleToggleTag(tag.id)}
                      >
                        {tag.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Forum Cross-Check Filter Bar */}
            <div className="radar-forum-filter-row">
              <div className="index-letter-pills" role="group" aria-label={t.forum_filter_label}>
                <button
                  type="button"
                  className={`index-letter-pill ${forumFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setForumFilter('all')}
                >
                  {t.filter_all} ({allItems.length})
                </button>
                <button
                  type="button"
                  className={`index-letter-pill ${forumFilter === 'missing' ? 'active' : ''}`}
                  onClick={() => setForumFilter('missing')}
                >
                  {t.filter_missing} ({forumStats?.missingCount ?? 0})
                </button>
                <button
                  type="button"
                  className={`index-letter-pill ${forumFilter === 'outdated' ? 'active' : ''}`}
                  onClick={() => setForumFilter('outdated')}
                >
                  {t.filter_outdated} ({forumStats?.outdatedCount ?? 0})
                </button>
                <button
                  type="button"
                  className={`index-letter-pill ${forumFilter === 'exists' ? 'active' : ''}`}
                  onClick={() => setForumFilter('exists')}
                >
                  {t.filter_exists} ({forumStats?.matchedCount ?? 0})
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <select
                  className="radar-size-select"
                  value={sizeFilter}
                  aria-label={t.size_filter_label}
                  onChange={e => setSizeFilter(e.target.value)}
                >
                  <option value="all">{t.size_all}</option>
                  <option value="lt1">{t.size_lt1}</option>
                  <option value="1to5">{t.size_1to5}</option>
                  <option value="5to20">{t.size_5to20}</option>
                  <option value="gt20">{t.size_gt20}</option>
                </select>
                {tab === 'scene' && (
                  <a
                    href={
                      sceneSource === 'predb'
                        ? 'https://predb.net/section/GAMES'
                        : 'https://www.xrel.to/games-release-list.html'
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="neo-btn neo-btn-subtle"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                  >
                    <IconExternal size={12} />
                    {sceneSource === 'predb' ? 'predb.net' : 'xrel.to'}
                  </a>
                )}
              </div>
            </div>

            {error && <div className="status-banner show error">{error}</div>}
          </div>
        </section>

        {/* Results Card */}
        <section className="neo-card">
          <div className="neo-card-header">
            <span className="neo-card-title">
              {tab === 'steam' ? t.results_steam : t.results_scene}
              {!loading && (
                <span className="index-count-meta">
                  {filteredItems.length} {t.shown_label}
                </span>
              )}
            </span>

            <div className="radar-pagination">
              <button
                type="button"
                className="neo-btn neo-btn-subtle"
                style={{ padding: '4px 10px', fontSize: 12 }}
                disabled={loading || page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
              >
                {t.prev_page}
              </button>
              <span className="radar-page-num">
                {t.page_label} {page}
                {totalPages ? ` / ${totalPages}` : ''}
              </span>
              <button
                type="button"
                className="neo-btn neo-btn-subtle"
                style={{ padding: '4px 10px', fontSize: 12 }}
                disabled={loading || allItems.length === 0 || (totalPages && page >= totalPages)}
                onClick={() => setPage(p => p + 1)}
              >
                {t.next_page}
              </button>
            </div>
          </div>

          {loading ? (
            <div className="radar-empty-state">
              <span className="spinner" aria-hidden="true" />
              <span>{t.loading}</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="radar-empty-state">{t.no_results}</div>
          ) : tab === 'steam' ? (
            <div className="radar-list">
              {filteredItems.map(item => (
                <div key={item.id} className="radar-item">
                  {item.capsule ? (
                    <img
                      src={item.capsule}
                      alt=""
                      className="radar-capsule"
                      loading="lazy"
                    />
                  ) : (
                    <div className="radar-capsule radar-capsule-empty" aria-hidden="true" />
                  )}

                  <div className="radar-item-main">
                    <div className="radar-item-title-row">
                      <span className="radar-item-title">{item.title}</span>
                      {item.forumStatus === 'missing' && (
                        <span className="radar-badge radar-badge-missing">
                          {t.badge_missing}
                        </span>
                      )}
                      {item.forumStatus === 'exists' && item.forumTopic && (
                        <>
                          <a
                            href={item.forumTopic.url}
                            target="_blank"
                            rel="noreferrer"
                            className={`radar-badge ${
                              item.versionStatus === 'newer'
                                ? 'radar-badge-outdated'
                                : 'radar-badge-exists'
                            }`}
                            title={item.forumTopic.title}
                          >
                            <IconCheck size={11} />
                            {item.versionStatus === 'newer'
                              ? t.badge_outdated
                              : item.versionStatus === 'same'
                                ? t.badge_uptodate
                                : t.badge_exists}
                          </a>
                        </>
                      )}
                    </div>
                    <div className="radar-item-meta">
                      <span className="mono">AppID {item.appid}</span>
                      {item.size && <span className="radar-size-pill mono">{item.size}</span>}
                      {item.releaseDate && <span>• {item.releaseDate}</span>}
                      {item.price && <span>• {item.price}</span>}
                    </div>
                    {item.forumStatus === 'exists' && item.forumTopic && (
                      <div className="radar-crosscheck">
                        {item.forumTopic.author && (
                          <span className="radar-repacker">
                            {t.repacker_by} <strong>{item.forumTopic.author}</strong>
                          </span>
                        )}
                        {item.forumTopic.versionLabel && (
                          <span className="radar-ver-chip mono">
                            {t.forum_build}: {item.forumTopic.versionLabel}
                          </span>
                        )}
                        {item.incomingVersion && (
                          <span className="radar-ver-chip mono">
                            {t.latest_build}: {item.incomingVersion}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="radar-item-actions">
                    <Link
                      href={`/?appid=${item.appid}`}
                      className="neo-btn neo-btn-primary"
                      style={{ padding: '5px 11px', fontSize: 12 }}
                    >
                      <IconGenerator size={12} />
                      {t.btn_generate}
                    </Link>
                    <a
                      href={item.steamDbUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="neo-btn neo-btn-subtle"
                      style={{ padding: '5px 10px', fontSize: 12 }}
                    >
                      <IconExternal size={12} />
                      SteamDB
                    </a>
                    <a
                      href={item.storeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="neo-btn neo-btn-subtle"
                      style={{ padding: '5px 10px', fontSize: 12 }}
                    >
                      Steam
                    </a>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="radar-list">
              {filteredItems.map(item => (
                <div key={item.id} className="radar-item radar-item-scene">
                  <div className="radar-item-main">
                    <div className="radar-item-title-row">
                      <span className="radar-item-title">{item.title}</span>
                      {item.group && <span className="radar-group-tag">{item.group}</span>}
                      {item.forumStatus === 'missing' && (
                        <span className="radar-badge radar-badge-missing">
                          {t.badge_missing}
                        </span>
                      )}
                      {item.forumStatus === 'exists' && item.forumTopic && (
                        <a
                          href={item.forumTopic.url}
                          target="_blank"
                          rel="noreferrer"
                          className={`radar-badge ${
                            item.versionStatus === 'newer'
                              ? 'radar-badge-outdated'
                              : 'radar-badge-exists'
                          }`}
                          title={item.forumTopic.title}
                        >
                          <IconCheck size={11} />
                          {item.versionStatus === 'newer'
                            ? t.badge_outdated
                            : item.versionStatus === 'same'
                              ? t.badge_uptodate
                              : t.badge_exists}
                        </a>
                      )}
                    </div>
                    <div className="radar-scene-release mono">{item.release}</div>
                    <div className="radar-item-meta">
                      {item.size && <span className="radar-size-pill mono">{item.size}</span>}
                      {item.timestamp && (
                        <span>
                          {item.size ? '• ' : ''}
                          {formatRelativeTime(item.timestamp)}
                        </span>
                      )}
                      <span>• {item.source === 'predb' ? 'PreDB' : 'xREL'}</span>
                    </div>
                    {item.forumStatus === 'exists' && item.forumTopic && (
                      <div className="radar-crosscheck">
                        {item.forumTopic.author && (
                          <span className="radar-repacker">
                            {t.repacker_by} <strong>{item.forumTopic.author}</strong>
                          </span>
                        )}
                        {item.forumTopic.versionLabel && (
                          <span className="radar-ver-chip mono">
                            {t.forum_build}: {item.forumTopic.versionLabel}
                          </span>
                        )}
                        {item.incomingVersion && (
                          <span className="radar-ver-chip mono">
                            {t.latest_build}: {item.incomingVersion}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="radar-item-actions">
                    <a
                      href={`https://steamdb.info/search/?a=all&q=${encodeURIComponent(item.title)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="neo-btn neo-btn-subtle"
                      style={{ padding: '5px 10px', fontSize: 12 }}
                    >
                      <IconExternal size={12} />
                      SteamDB
                    </a>
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="neo-btn neo-btn-subtle"
                      style={{ padding: '5px 10px', fontSize: 12 }}
                    >
                      <IconExternal size={12} />
                      NFO
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </>
  );
}
