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
  return (m === 10 || m === 11 || m === 0) ? ['christmas', 'dark', 'light'] : ['dark', 'light'];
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
                <svg className="vhs-tape-svg" viewBox="0 0 360 218" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                    <linearGradient id="vhsShellGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--surface-2)" />
                      <stop offset="100%" stopColor="var(--surface)" />
                    </linearGradient>
                    <linearGradient id="vhsFlapGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--surface-3)" />
                      <stop offset="100%" stopColor="var(--surface-2)" />
                    </linearGradient>
                    <linearGradient id="vhsGlassSheen" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
                      <stop offset="45%" stopColor="#ffffff" stopOpacity="0.02" />
                      <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                    </linearGradient>
                    <clipPath id="vhsLeftWinClip">
                      <rect x="34" y="46" width="106" height="76" rx="10" />
                    </clipPath>
                    <clipPath id="vhsRightWinClip">
                      <rect x="220" y="46" width="106" height="76" rx="10" />
                    </clipPath>
                  </defs>

                  {/* 3D bottom lip extrusion */}
                  <rect x="10" y="16" width="340" height="196" rx="13" fill="var(--input-bg)" stroke="var(--border)" strokeWidth="1.5" />

                  {/* Main molded VHS shell */}
                  <rect x="8" y="8" width="344" height="196" rx="12" fill="url(#vhsShellGrad)" stroke="var(--border-strong)" strokeWidth="1.75" />

                  {/* Top hinged dust-cover flap */}
                  <path
                    d="M20 8 H340 A12 12 0 0 1 352 20 V30 H8 V20 A12 12 0 0 1 20 8 Z"
                    fill="url(#vhsFlapGrad)"
                    stroke="var(--border-strong)"
                    strokeWidth="1.5"
                  />
                  {/* Flap highlight & release seam */}
                  <line x1="22" y1="14" x2="338" y2="14" stroke="var(--text-white)" strokeOpacity="0.1" strokeWidth="1" />
                  <line x1="10" y1="30" x2="350" y2="30" stroke="var(--input-bg)" strokeWidth="2" />
                  <rect x="44" y="18" width="24" height="5" rx="2" fill="var(--input-bg)" opacity="0.65" />
                  <rect x="292" y="18" width="24" height="5" rx="2" fill="var(--input-bg)" opacity="0.65" />

                  {/* Molded side grip ribs */}
                  <g stroke="var(--border-strong)" strokeOpacity="0.55" strokeWidth="1.5" strokeLinecap="round">
                    <line x1="15" y1="54" x2="15" y2="118" />
                    <line x1="19" y1="62" x2="19" y2="110" />
                    <line x1="345" y1="54" x2="345" y2="118" />
                    <line x1="341" y1="62" x2="341" y2="110" />
                  </g>

                  {/* Upper recessed cassette bay */}
                  <rect x="26" y="40" width="308" height="88" rx="12" fill="var(--input-bg)" stroke="var(--border)" strokeWidth="1.5" />

                  {/* Left Acrylic Window & Tape Spool */}
                  <g clipPath="url(#vhsLeftWinClip)">
                    <rect x="34" y="46" width="106" height="76" rx="10" fill="var(--bg)" />
                    {/* Magnetic tape pack with concentric wrap grooves */}
                    <circle cx="96" cy="84" r="35" fill="var(--surface-3)" stroke="var(--border-strong)" strokeWidth="1.5" />
                    <circle cx="96" cy="84" r="30" stroke="var(--border)" strokeWidth="1" strokeOpacity="0.8" />
                    <circle cx="96" cy="84" r="25" stroke="var(--border)" strokeWidth="1" strokeOpacity="0.6" />
                    <circle cx="96" cy="84" r="20" stroke="var(--border)" strokeWidth="1" strokeOpacity="0.5" />
                    {/* Spinning 6-tooth VHS hub */}
                    <g className="vhs-reel vhs-reel-left">
                      <circle cx="96" cy="84" r="16.5" fill="var(--surface)" stroke="var(--text-dim)" strokeWidth="1.5" />
                      <circle cx="96" cy="84" r="11.5" stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="3 3" />
                      <circle cx="96" cy="84" r="6" fill="var(--input-bg)" stroke="var(--text-dim)" strokeWidth="1.5" />
                      <g stroke="var(--text-white)" strokeOpacity="0.85" strokeWidth="2" strokeLinecap="round">
                        <line x1="96" y1="70" x2="96" y2="75" />
                        <line x1="96" y1="93" x2="96" y2="98" />
                        <line x1="83.9" y1="77" x2="88.2" y2="79.5" />
                        <line x1="103.8" y1="88.5" x2="108.1" y2="91" />
                        <line x1="108.1" y1="77" x2="103.8" y2="79.5" />
                        <line x1="88.2" y1="88.5" x2="83.9" y2="91" />
                      </g>
                    </g>
                    {/* Subtle diagonal glass sheen */}
                    <polygon points="34,46 108,46 66,122 34,122" fill="url(#vhsGlassSheen)" />
                  </g>
                  <rect x="34" y="46" width="106" height="76" rx="10" stroke="var(--border-strong)" strokeWidth="1.25" />

                  {/* Right Acrylic Window & Tape Spool */}
                  <g clipPath="url(#vhsRightWinClip)">
                    <rect x="220" y="46" width="106" height="76" rx="10" fill="var(--bg)" />
                    {/* Smaller wound tape pack */}
                    <circle cx="264" cy="84" r="26" fill="var(--surface-3)" stroke="var(--border-strong)" strokeWidth="1.5" />
                    <circle cx="264" cy="84" r="21.5" stroke="var(--border)" strokeWidth="1" strokeOpacity="0.7" />
                    {/* Spinning 6-tooth VHS hub */}
                    <g className="vhs-reel vhs-reel-right">
                      <circle cx="264" cy="84" r="16.5" fill="var(--surface)" stroke="var(--text-dim)" strokeWidth="1.5" />
                      <circle cx="264" cy="84" r="11.5" stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="3 3" />
                      <circle cx="264" cy="84" r="6" fill="var(--input-bg)" stroke="var(--text-dim)" strokeWidth="1.5" />
                      <g stroke="var(--text-white)" strokeOpacity="0.85" strokeWidth="2" strokeLinecap="round">
                        <line x1="264" y1="70" x2="264" y2="75" />
                        <line x1="264" y1="93" x2="264" y2="98" />
                        <line x1="251.9" y1="77" x2="256.2" y2="79.5" />
                        <line x1="271.8" y1="88.5" x2="276.1" y2="91" />
                        <line x1="276.1" y1="77" x2="271.8" y2="79.5" />
                        <line x1="256.2" y1="88.5" x2="251.9" y2="91" />
                      </g>
                    </g>
                    <polygon points="220,46 294,46 252,122 220,122" fill="url(#vhsGlassSheen)" />
                  </g>
                  <rect x="220" y="46" width="106" height="76" rx="10" stroke="var(--border-strong)" strokeWidth="1.25" />

                  {/* Center Sculpted Bridge */}
                  <rect x="148" y="46" width="64" height="76" rx="7" fill="var(--surface-2)" stroke="var(--border)" strokeWidth="1.25" />
                  <rect x="158" y="55" width="44" height="16" rx="3" fill="var(--input-bg)" stroke="var(--border)" strokeWidth="1" />
                  <text x="180" y="66.5" textAnchor="middle" fill="var(--text-white)" fontFamily="var(--font-mono)" fontSize="9.5" fontWeight="700" letterSpacing="1.8">VHS</text>

                  {/* REC status LED */}
                  <circle cx="166" cy="85" r="2.8" fill="var(--accent)" className="vhs-rec-dot" />
                  <text x="174" y="88" fill="var(--text-muted)" fontFamily="var(--font-mono)" fontSize="8" fontWeight="600" letterSpacing="0.8">PLAY</text>

                  {/* Molded grip bars */}
                  <line x1="158" y1="100" x2="202" y2="100" stroke="var(--border-strong)" strokeWidth="1.5" strokeLinecap="round" />
                  <line x1="158" y1="106" x2="202" y2="106" stroke="var(--border)" strokeWidth="1.5" strokeLinecap="round" />
                  <line x1="158" y1="112" x2="202" y2="112" stroke="var(--border)" strokeWidth="1.5" strokeLinecap="round" />

                  {/* Lower Face Label Sticker */}
                  <rect x="26" y="138" width="308" height="52" rx="6" fill="var(--surface-2)" stroke="var(--border-strong)" strokeWidth="1.25" />
                  {/* Classic retro tri-stripe branding */}
                  <path d="M32 138 H39 V190 H32 A6 6 0 0 1 26 184 V144 A6 6 0 0 1 32 138 Z" fill="var(--accent)" />
                  <rect x="42" y="138" width="4" height="52" fill="var(--accent-text)" opacity="0.65" />
                  <rect x="49" y="138" width="1.5" height="52" fill="var(--border-strong)" opacity="0.7" />

                  {/* Brand Typography */}
                  <text x="62" y="170" fill="var(--text-white)" fontFamily="var(--font-mono)" fontSize="17" fontWeight="800" letterSpacing="2">VHSTaPE</text>

                  {/* Corner recessed Phillips screws */}
                  <g stroke="var(--input-bg)" strokeWidth="1">
                    <circle cx="17" cy="193" r="3" fill="var(--border-strong)" />
                    <line x1="15.5" y1="193" x2="18.5" y2="193" />
                    <line x1="17" y1="191.5" x2="17" y2="194.5" />
                    <circle cx="343" cy="193" r="3" fill="var(--border-strong)" />
                    <line x1="341.5" y1="193" x2="344.5" y2="193" />
                    <line x1="343" y1="191.5" x2="343" y2="194.5" />
                  </g>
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
