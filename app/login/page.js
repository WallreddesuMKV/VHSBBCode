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
                <svg className="vhs-tape-svg" viewBox="0 0 380 236" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                    <clipPath id="animeLeftWin">
                      <rect x="44" y="66" width="84" height="106" rx="16" />
                    </clipPath>
                    <clipPath id="animeRightWin">
                      <rect x="252" y="66" width="84" height="106" rx="16" />
                    </clipPath>
                    <clipPath id="animeLabelClip">
                      <rect x="136" y="66" width="108" height="106" rx="8" />
                    </clipPath>
                  </defs>

                  {/* Anime cel-shaded sparkles around the cassette */}
                  <g className="vhs-sparkle vhs-sparkle-1">
                    <path d="M352 24 L355 34 L365 37 L355 40 L352 50 L349 40 L339 37 L349 34 Z" fill="#ffd166" stroke="#0b0d14" strokeWidth="1.8" strokeLinejoin="round" />
                  </g>
                  <g className="vhs-sparkle vhs-sparkle-2">
                    <path d="M22 186 L24.2 193 L31 195.2 L24.2 197.4 L22 204.4 L19.8 197.4 L13 195.2 L19.8 193 Z" fill="#72efdd" stroke="#0b0d14" strokeWidth="1.6" strokeLinejoin="round" />
                  </g>
                  <g className="vhs-sparkle vhs-sparkle-3">
                    <circle cx="356" cy="182" r="4" fill="#ff6b6b" stroke="#0b0d14" strokeWidth="1.6" />
                    <circle cx="24" cy="40" r="3.2" fill="#ffd166" stroke="#0b0d14" strokeWidth="1.5" />
                  </g>

                  {/* Chunky cel-shaded 3D extruded cassette side/bottom block */}
                  <rect x="24" y="28" width="334" height="186" rx="16" fill="#121420" stroke="#0b0d14" strokeWidth="3.5" />

                  {/* Main anime-inked VHS shell */}
                  <rect x="18" y="20" width="334" height="184" rx="16" fill="#2a2f45" stroke="#0b0d14" strokeWidth="3.5" />

                  {/* Hard-edged anime cel shadow across lower-right half */}
                  <path
                    d="M18 178 Q18 204 34 204 H336 Q352 204 352 188 V92 L292 204 H34 Q18 204 18 188 Z"
                    fill="#1d2133"
                    opacity="0.7"
                  />

                  {/* Top dust-guard flap with crisp cel highlight */}
                  <path
                    d="M34 20 H336 A16 16 0 0 1 352 36 V48 H18 V36 A16 16 0 0 1 34 20 Z"
                    fill="#3a4261"
                    stroke="#0b0d14"
                    strokeWidth="3.5"
                  />
                  {/* Anime specular highlight bar on top flap */}
                  <path d="M36 27 H210" stroke="#7c8bb8" strokeWidth="3.5" strokeLinecap="round" opacity="0.65" />
                  <path d="M224 27 H248" stroke="#7c8bb8" strokeWidth="3.5" strokeLinecap="round" opacity="0.65" />

                  {/* Recessed dark cassette deck bay */}
                  <rect x="34" y="58" width="302" height="122" rx="16" fill="#171a29" stroke="#0b0d14" strokeWidth="3" />

                  {/* Left Smoked-Glass Reel Window */}
                  <g clipPath="url(#animeLeftWin)">
                    <rect x="44" y="66" width="84" height="106" rx="16" fill="#0f1320" />
                    {/* Wound magnetic tape pack */}
                    <circle cx="86" cy="119" r="34" fill="#23283d" stroke="#0b0d14" strokeWidth="2.5" />
                    <circle cx="86" cy="119" r="27" stroke="#353d5c" strokeWidth="1.5" />
                    {/* Spinning cel-shaded white reel hub */}
                    <g className="vhs-reel vhs-reel-left">
                      <circle cx="86" cy="119" r="18" fill="#f4efe6" stroke="#0b0d14" strokeWidth="2.5" />
                      <circle cx="86" cy="119" r="7.5" fill="#171a29" stroke="#0b0d14" strokeWidth="2.2" />
                      <g stroke="#0b0d14" strokeWidth="2.4" strokeLinecap="round">
                        <line x1="86" y1="104" x2="86" y2="109" />
                        <line x1="86" y1="129" x2="86" y2="134" />
                        <line x1="72.5" y1="112" x2="77" y2="114.5" />
                        <line x1="95" y1="123.5" x2="99.5" y2="126" />
                        <line x1="99.5" y1="112" x2="95" y2="114.5" />
                        <line x1="77" y1="123.5" x2="72.5" y2="126" />
                      </g>
                    </g>
                    {/* Crisp anime diagonal glass reflection slashes */}
                    <polygon points="44,66 76,66 44,126" fill="#a8dadc" opacity="0.16" />
                    <polygon points="84,66 96,66 44,158 44,142" fill="#ffffff" opacity="0.14" />
                  </g>
                  <rect x="44" y="66" width="84" height="106" rx="16" stroke="#0b0d14" strokeWidth="2.8" />

                  {/* Right Smoked-Glass Reel Window */}
                  <g clipPath="url(#animeRightWin)">
                    <rect x="252" y="66" width="84" height="106" rx="16" fill="#0f1320" />
                    {/* Smaller wound tape pack */}
                    <circle cx="294" cy="119" r="25" fill="#23283d" stroke="#0b0d14" strokeWidth="2.5" />
                    {/* Spinning cel-shaded white reel hub */}
                    <g className="vhs-reel vhs-reel-right">
                      <circle cx="294" cy="119" r="18" fill="#f4efe6" stroke="#0b0d14" strokeWidth="2.5" />
                      <circle cx="294" cy="119" r="7.5" fill="#171a29" stroke="#0b0d14" strokeWidth="2.2" />
                      <g stroke="#0b0d14" strokeWidth="2.4" strokeLinecap="round">
                        <line x1="294" y1="104" x2="294" y2="109" />
                        <line x1="294" y1="129" x2="294" y2="134" />
                        <line x1="280.5" y1="112" x2="285" y2="114.5" />
                        <line x1="303" y1="123.5" x2="307.5" y2="126" />
                        <line x1="307.5" y1="112" x2="303" y2="114.5" />
                        <line x1="285" y1="123.5" x2="280.5" y2="126" />
                      </g>
                    </g>
                    {/* Crisp anime diagonal glass reflection slashes */}
                    <polygon points="252,66 284,66 252,126" fill="#a8dadc" opacity="0.16" />
                    <polygon points="292,66 304,66 252,158 252,142" fill="#ffffff" opacity="0.14" />
                  </g>
                  <rect x="252" y="66" width="84" height="106" rx="16" stroke="#0b0d14" strokeWidth="2.8" />

                  {/* Center Warm-Cream Retro Anime Sticker Label (VHSTaPE only) */}
                  <g clipPath="url(#animeLabelClip)">
                    <rect x="136" y="66" width="108" height="106" fill="#f7f1e3" />
                    {/* Hard cel shadow on bottom of sticker */}
                    <rect x="136" y="158" width="108" height="14" fill="#e2d7c1" />
                    {/* 90s retro anime tri-color header stripes */}
                    <rect x="136" y="66" width="108" height="14" fill="#e63946" />
                    <rect x="136" y="80" width="108" height="7" fill="#ff7b47" />
                    <rect x="136" y="87" width="108" height="5" fill="#ffd166" />
                    <line x1="136" y1="92" x2="244" y2="92" stroke="#0b0d14" strokeWidth="2" />
                    {/* Bold inked VHSTaPE wordmark */}
                    <text
                      x="190"
                      y="136"
                      textAnchor="middle"
                      fill="#141724"
                      fontFamily="var(--font-mono)"
                      fontSize="18.5"
                      fontWeight="800"
                      letterSpacing="1.2"
                    >
                      VHSTaPE
                    </text>
                  </g>
                  <rect x="136" y="66" width="108" height="106" rx="8" stroke="#0b0d14" strokeWidth="2.8" />

                  {/* Bottom cassette grip notch */}
                  <rect x="162" y="189" width="46" height="6" rx="3" fill="#121420" stroke="#0b0d14" strokeWidth="1.5" />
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
