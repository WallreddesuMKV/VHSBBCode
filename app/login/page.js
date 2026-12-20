'use client';

import { useState, useEffect, useRef } from 'react';
import {
  IconDiscord,
  IconExternal,
  IconMoon,
  IconSun,
  IconSnowflake,
} from '../components/Icons';
import { createBrowserSupabase } from '../utils/supabaseClient';
import { DISCORD_OAUTH_SCOPES, sanitizeNextPath } from '../utils/discordAuth';
import { resolveLoginBanner } from '../utils/announcement';
import { useLang } from '../utils/useLang';

function getAvailableThemes(date = new Date()) {
  const m = date.getMonth();
  return (m === 10 || m === 11 || m === 0)
    ? ['christmas', 'winter', 'dark', 'light']
    : ['dark', 'light', 'winter'];
}

export default function LoginPage() {
  const { lang, setLang, dict } = useLang();
  const t = dict.login;
  const nav = dict.nav;
  const [errorCode, setErrorCode] = useState('');
  const [nextPath, setNextPath] = useState('/');
  const [loading, setLoading] = useState(false);
  const [availableThemes, setAvailableThemes] = useState(['dark', 'light']);
  const [theme, setTheme] = useState('dark');
  const [announcementData, setAnnouncementData] = useState({ message: '', updatedBy: null });
  const [newsItems, setNewsItems] = useState([]);
  const [newsIdx, setNewsIdx] = useState(0);
  const [wirePaused, setWirePaused] = useState(false);
  const themeTimerRef = useRef(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setErrorCode(params.get('error') || '');
    setNextPath(sanitizeNextPath(params.get('next')));

    const allowed = getAvailableThemes();
    const rawTheme = localStorage.getItem('bbcode_theme');
    const resolved = allowed.includes(rawTheme) ? rawTheme : allowed[0];
    setAvailableThemes(allowed);
    setTheme(resolved);
    document.documentElement.setAttribute('data-theme', resolved);

    try {
      const cached = localStorage.getItem('bbcode_login_announcement');
      if (cached) {
        const parsed = JSON.parse(cached);
        setAnnouncementData(parsed);
        if (Array.isArray(parsed.news) && parsed.news.length > 0) {
          setNewsItems(parsed.news);
        }
      }
    } catch {}

    let active = true;
    fetch('/api/announcement', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!active || !data) return;
        try {
          localStorage.setItem('bbcode_login_announcement', JSON.stringify(data));
        } catch {}
        setAnnouncementData(data);
        const list = Array.isArray(data.news) ? data.news : [];
        setNewsItems(list);
        if (list.length > 1) {
          const freshPool = Math.min(list.length, 10);
          setNewsIdx(Math.floor(Math.random() * freshPool));
        }
      })
      .catch(() => {});

    return () => { active = false; };
  }, []);

  const banner = resolveLoginBanner(announcementData, newsItems, newsIdx);

  useEffect(() => {
    if (banner.isAnnouncement || newsItems.length <= 1 || wirePaused) return;
    const timer = setInterval(() => {
      setNewsIdx(prev => (prev + 1) % newsItems.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [banner.isAnnouncement, newsItems.length, wirePaused]);

  const handleSelectLang = (newLang) => {
    setLang(newLang);
    localStorage.setItem('bbcode_lang', newLang);
    window.dispatchEvent(new CustomEvent('bbcode-lang-change', { detail: newLang }));
  };

  const handleCycleTheme = () => {
    const idx = availableThemes.indexOf(theme);
    const next = availableThemes[(idx + 1) % availableThemes.length];
    const root = document.documentElement;
    root.classList.add('theme-transitioning');
    if (themeTimerRef.current) clearTimeout(themeTimerRef.current);
    themeTimerRef.current = setTimeout(() => {
      root.classList.remove('theme-transitioning');
    }, 380);
    setTheme(next);
    localStorage.setItem('bbcode_theme', next);
    root.setAttribute('data-theme', next);
  };

  async function handleDiscordLogin() {
    const supabase = createBrowserSupabase();
    if (!supabase) {
      setErrorCode('server_config');
      return;
    }

    setLoading(true);
    setErrorCode('');
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'discord',
      options: {
        scopes: DISCORD_OAUTH_SCOPES,
        redirectTo,
      },
    });

    if (error) {
      setLoading(false);
      setErrorCode('oauth_failed');
    }
  }

  const themeOptions = [
    { id: 'dark', label: nav.theme_dark, icon: IconMoon },
    { id: 'light', label: nav.theme_light, icon: IconSun },
    { id: 'winter', label: nav.theme_winter, icon: IconSnowflake },
    { id: 'christmas', label: nav.theme_christmas, icon: IconSnowflake },
  ];
  const currentThemeOpt = themeOptions.find(o => o.id === theme) || themeOptions[0];
  const CurrentThemeIcon = currentThemeOpt.icon;
  const errorMessage = errorCode ? (t[`err_${errorCode}`] || t.err_unauthorized) : '';

  return (
    <div className="login-page">
      <header className="login-topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-text">
            <span className="brand-name">BBCode Gen</span>
            <span className="brand-sub">VHSTaPE</span>
          </span>
        </div>

        <div className="login-topbar-controls">
          <div className="lang-switch" role="group" aria-label="Language" style={{ width: 138 }}>
            {(['en', 'fr', 'jp']).map(code => (
              <button
                key={code}
                type="button"
                className={`lang-btn ${lang === code ? 'active' : ''}`}
                onClick={() => handleSelectLang(code)}
                aria-pressed={lang === code}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={handleCycleTheme}
            aria-label={`${nav.theme_switch}: ${currentThemeOpt.label}`}
            title={`${nav.theme_switch}: ${currentThemeOpt.label}`}
          >
            <span key={theme} className="theme-icon-anim">
              <CurrentThemeIcon size={15} />
            </span>
          </button>
        </div>
      </header>

      {banner.text && (
        <aside
          className={`login-wire ${banner.isAnnouncement ? 'is-announcement' : ''}`}
          aria-label={banner.isAnnouncement ? t.announcement_badge : t.crackwatch_badge}
          onMouseEnter={() => setWirePaused(true)}
          onMouseLeave={() => setWirePaused(false)}
          onFocus={() => setWirePaused(true)}
          onBlur={() => setWirePaused(false)}
        >
          <div className="login-wire-inner">
            <span className="login-wire-label">
              {banner.isAnnouncement ? t.announcement_badge : t.crackwatch_badge}
            </span>
            <span className="login-wire-sep" aria-hidden="true">/</span>
            <div key={banner.isAnnouncement ? 'notice' : `${newsIdx}-${banner.title}`} className="login-wire-track">
              {banner.isAnnouncement ? (
                <span className="login-wire-text">{banner.text}</span>
              ) : (
                <>
                  {banner.url ? (
                    <a
                      href={banner.url}
                      target="_blank"
                      rel="noreferrer"
                      className="login-wire-link"
                    >
                      {banner.title}
                    </a>
                  ) : (
                    <span className="login-wire-text">{banner.title}</span>
                  )}
                  {banner.info && <span className="login-wire-meta">{banner.info}</span>}
                </>
              )}
            </div>
            {!banner.isAnnouncement && banner.crackDate && (
              <time
                key={`date-${newsIdx}`}
                dateTime={banner.crackDate}
                className="login-wire-date"
              >
                {banner.crackDate}
              </time>
            )}
          </div>
          {!banner.isAnnouncement && newsItems.length > 1 && (
            <span
              key={`prog-${newsIdx}`}
              className={`login-wire-progress ${wirePaused ? 'paused' : ''}`}
              aria-hidden="true"
            />
          )}
        </aside>
      )}

      <main id="main-content" className="login-main">
        <div className="login-grid">
          <section className="login-intro">
            <h1 className="login-title">{t.title}</h1>
            <p className="login-desc">{t.desc}</p>

            <div className="vhs-stage" aria-hidden="true">
              <div className="vhs-floater">
                <svg className="vhs-tape-svg" viewBox="0 0 340 196" fill="none" xmlns="http://www.w3.org/2000/svg">
                  {/* Main flat VHS shell */}
                  <rect x="6" y="6" width="328" height="184" rx="10" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="1.5" />

                  {/* Top dust-guard flap */}
                  <path
                    d="M16 6 H324 A10 10 0 0 1 334 16 V26 H6 V16 A10 10 0 0 1 16 6 Z"
                    fill="var(--surface-2)"
                    stroke="var(--border-strong)"
                    strokeWidth="1.5"
                  />
                  <line x1="6" y1="26" x2="334" y2="26" stroke="var(--border)" strokeWidth="1.5" />

                  {/* Left reel window (classic VHS D-shape) */}
                  <rect x="24" y="46" width="68" height="114" rx="34" fill="var(--input-bg)" stroke="var(--border)" strokeWidth="1.5" />
                  <circle cx="58" cy="103" r="24" fill="var(--surface-3)" stroke="var(--border-strong)" strokeWidth="1.25" />
                  <g className="vhs-reel vhs-reel-left">
                    <circle cx="58" cy="103" r="13" fill="var(--surface)" stroke="var(--text-dim)" strokeWidth="1.5" />
                    <circle cx="58" cy="103" r="4.5" fill="var(--input-bg)" stroke="var(--text-dim)" strokeWidth="1.25" />
                    <g stroke="var(--text-dim)" strokeWidth="1.75" strokeLinecap="round">
                      <line x1="58" y1="92.5" x2="58" y2="96" />
                      <line x1="48.9" y1="108.2" x2="52" y2="106.5" />
                      <line x1="67.1" y1="108.2" x2="64" y2="106.5" />
                    </g>
                  </g>

                  {/* Right reel window */}
                  <rect x="248" y="46" width="68" height="114" rx="34" fill="var(--input-bg)" stroke="var(--border)" strokeWidth="1.5" />
                  <circle cx="282" cy="103" r="19" fill="var(--surface-3)" stroke="var(--border-strong)" strokeWidth="1.25" />
                  <g className="vhs-reel vhs-reel-right">
                    <circle cx="282" cy="103" r="13" fill="var(--surface)" stroke="var(--text-dim)" strokeWidth="1.5" />
                    <circle cx="282" cy="103" r="4.5" fill="var(--input-bg)" stroke="var(--text-dim)" strokeWidth="1.25" />
                    <g stroke="var(--text-dim)" strokeWidth="1.75" strokeLinecap="round">
                      <line x1="282" y1="92.5" x2="282" y2="96" />
                      <line x1="272.9" y1="108.2" x2="276" y2="106.5" />
                      <line x1="291.1" y1="108.2" x2="288" y2="106.5" />
                    </g>
                  </g>

                  {/* Center VHS face label (authentic cassette position) */}
                  <rect x="106" y="46" width="128" height="114" rx="6" fill="var(--surface-2)" stroke="var(--border)" strokeWidth="1.5" />
                  {/* Signature VHSTaPE accent spine stripe */}
                  <rect x="106" y="46" width="128" height="7" rx="3" fill="var(--accent)" />
                  <text
                    x="170"
                    y="110"
                    textAnchor="middle"
                    fill="var(--text-white)"
                    fontFamily="var(--font-mono)"
                    fontSize="17"
                    fontWeight="700"
                    letterSpacing="1.6"
                  >
                    VHSTaPE
                  </text>

                  {/* Subtle bottom cassette alignment notch */}
                  <rect x="148" y="176" width="44" height="5" rx="2.5" fill="var(--border)" />
                </svg>
              </div>
              <div className="vhs-shadow" />
            </div>
          </section>

          <section className="login-panel" aria-label={t.panel_title}>
            <div className="login-panel-head">
              <span className="neo-card-title">{t.panel_title}</span>
            </div>
            <div className="login-panel-body">
              {errorMessage && (
                <div className="status-banner show error" role="alert" style={{ marginTop: 0, marginBottom: 16 }}>
                  {errorMessage}
                </div>
              )}

              <div className="login-actions">
                <button
                  type="button"
                  className="neo-btn neo-btn-discord login-cta"
                  onClick={handleDiscordLogin}
                  disabled={loading}
                >
                  <IconDiscord size={16} />
                  <span>{loading ? t.redirecting : t.login_btn}</span>
                </button>

                <a
                  href="https://vhstaperepacks.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="neo-btn neo-btn-subtle login-cta"
                >
                  <IconExternal size={15} />
                  <span>{t.forums_btn}</span>
                </a>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
