'use client';

import Link from 'next/link';
import Header from '../components/Header';
import {
  IconGenerator,
  IconMovie,
  IconIndex,
  IconUpload,
  IconSteam,
  IconGOG,
  IconEpic,
  IconItch,
} from '../components/Icons';
import { useLang } from '../utils/useLang';

function splitLabelDesc(text) {
  const match = text.match(/^([^:：]+)[:：]\s*(.*)$/);
  if (!match) return { label: '', desc: text };
  return { label: match[1].trim(), desc: match[2].trim() };
}

export default function HelpPage() {
  const { lang, setLang, dict } = useLang();
  const t = dict.help;

  const steps = [
    { num: '01', title: t.step1_t, desc: t.step1_p },
    { num: '02', title: t.step2_t, desc: t.step2_p },
    { num: '03', title: t.step3_t, desc: t.step3_p },
    { num: '04', title: t.step4_t, desc: t.step4_p },
  ];

  const sources = [
    {
      name: 'Steam',
      color: 'var(--steam)',
      Icon: IconSteam,
      format: t.steam_fmt,
      examples: ['3500390', 'https://store.steampowered.com/app/3500390/'],
    },
    {
      name: 'GOG',
      color: 'var(--gog)',
      Icon: IconGOG,
      format: t.gog_fmt,
      examples: ['https://www.gog.com/en/game/dark_fall_lost_souls'],
    },
    {
      name: 'Epic Games',
      color: 'var(--epic)',
      Icon: IconEpic,
      format: t.epic_fmt,
      examples: ['https://store.epicgames.com/p/goat-simulator-3'],
    },
    {
      name: 'itch.io',
      color: 'var(--itch)',
      Icon: IconItch,
      format: t.itch_fmt,
      examples: ['https://developer.itch.io/game-title'],
    },
    {
      name: t.imdb_label,
      color: 'var(--accent-text)',
      Icon: IconMovie,
      format: t.imdb_fmt,
      examples: ['tt43739386', 'https://www.imdb.com/title/tt43739386/'],
    },
  ];

  const integrations = [t.s3_pt, t.s3_imgbb, t.s3_clip].map(splitLabelDesc);

  return (
    <>
      <Header currentLang={lang} onLangChange={setLang} />
      <main id="main-content" className="main-layout">
        <div className="page-header">
          <div>
            <h1 className="page-title">{t.title}</h1>
            <p className="page-subtitle help-intro">
              {t.intro_pre}<strong>BBCode Gen (VHSTaPE)</strong>{t.intro_post}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link href="/" className="neo-btn neo-btn-subtle">
              <IconGenerator size={14} />
              {t.games_btn}
            </Link>
            <Link href="/movies" className="neo-btn neo-btn-subtle">
              <IconMovie size={14} />
              {t.movies_btn}
            </Link>
          </div>
        </div>

        {/* Section 1: Workflow */}
        <section className="neo-card" aria-labelledby="help-workflow-heading">
          <div className="neo-card-header">
            <h2 id="help-workflow-heading" className="neo-card-title">
              <IconIndex size={15} />
              {t.s1_title}
            </h2>
          </div>
          <div className="neo-card-body">
            <div className="help-steps-grid">
              {steps.map(({ num, title, desc }) => (
                <div key={num} className="help-step-card">
                  <div className="help-step-head">
                    <span className="help-step-num">{num}</span>
                    <div className="help-step-title">{title}</div>
                  </div>
                  <p className="help-step-desc">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 2: Store Syntax */}
        <section className="neo-card" aria-labelledby="help-syntax-heading">
          <div className="neo-card-header">
            <h2 id="help-syntax-heading" className="neo-card-title">
              <IconGenerator size={15} />
              {t.s2_title}
            </h2>
          </div>
          <div className="table-scroll">
            <table className="help-tbl">
              <thead>
                <tr>
                  <th style={{ width: '18%' }}>{t.th_store}</th>
                  <th style={{ width: '32%' }}>{t.th_format}</th>
                  <th>{t.th_example}</th>
                </tr>
              </thead>
              <tbody>
                {sources.map(({ name, color, Icon, format, examples }) => (
                  <tr key={name}>
                    <td>
                      <span className="help-source-cell" style={{ color }}>
                        <Icon size={15} />
                        {name}
                      </span>
                    </td>
                    <td>{format}</td>
                    <td>
                      <div className="help-examples">
                        {examples.map((ex, i) => (
                          <span key={ex} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {i > 0 && <span className="help-code-sep">/</span>}
                            <code className="help-code">{ex}</code>
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 3: Direct Image Hosting & Pearcrypt */}
        <section className="neo-card" aria-labelledby="help-hosting-heading">
          <div className="neo-card-header">
            <h2 id="help-hosting-heading" className="neo-card-title">
              <IconUpload size={15} />
              {t.s3_title}
            </h2>
          </div>
          <div className="neo-card-body">
            <p className="help-integration-intro">{t.s3_intro}</p>
            <div className="help-integration-grid">
              {integrations.map((item, idx) => (
                <div key={idx} className="help-integration-item">
                  {item.label && <div className="help-integration-title">{item.label}</div>}
                  <p className="help-integration-desc">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
