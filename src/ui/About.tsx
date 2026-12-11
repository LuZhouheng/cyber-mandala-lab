import {
  CREATOR_THESIS, EVOLUTION_CHAPTERS, LINEAGE_STORIES, PLATFORMS, PROFILE, SELF, WORK_COUNT,
  chapterStats, pad2, strandStats, workShortOf,
} from '../data';
import type { PaletteSpec } from '../palettes';

interface AboutProps {
  active: boolean;
  palette: PaletteSpec;
  onJump: (id: string) => void;
}

export function About({ active, palette, onJump }: AboutProps) {
  const strands = strandStats();
  const chapters = chapterStats();
  return (
    <section className="about" data-active={active} aria-hidden={!active} aria-label="ABOUT / 自述演进">
      <div className="about__scroll">
        <div className="about__hero">
          <div className="about__left">
            <span className="kick">ABOUT / 自述演进 — THE PERSON BEHIND THE RIG</span>
            <p className="about__lead">{CREATOR_THESIS.currentFocus}</p>
            <div className="about__giant" role="heading" aria-level={1}>
              <span>COMPUTE.</span>
              <span>SPACE.</span>
              <span>AGENT<em>.</em></span>
            </div>
            <div className="about__zh">计算 · 空间 · Agent</div>
            <p className="about__thesisHead">{CREATOR_THESIS.headline}</p>
            <p className="about__body">{CREATOR_THESIS.subheadline}</p>
            <p className="about__tagline">「{PROFILE.tagline}」</p>
            <div className="about__links">
              {PLATFORMS.slice(0, 6).map((p) => (
                <a key={p.id} href={p.url} target="_blank" rel="noreferrer noopener">[ {p.label.toUpperCase()} ]</a>
              ))}
            </div>
          </div>
          <div className="about__right">
            <span className="kick">FROM SEED TO AGENT · 2014 → 2026+</span>
            <div className="about__chain">
              {EVOLUTION_CHAPTERS.map((c, i) => (
                <span key={c.id}>
                  {c.title.split('·')[0].trim()}
                  {i < EVOLUTION_CHAPTERS.length - 1 && <b> → </b>}
                </span>
              ))}
            </div>
            <p className="about__roles">{PROFILE.roles.join(' / ')} · {PROFILE.nameZh} {PROFILE.nameEn}</p>
            <div className="about__matrix">
              {strands.map(({ strand, count }) => (
                <div className="mrow" key={strand.id} style={{ ['--strand' as string]: palette.strands[strand.id] }}>
                  <span className="mrow__name">{strand.enName.toUpperCase()}</span>
                  <span className="mrow__zh">{strand.name}</span>
                  <span className="mrow__years">{strand.pivotYears}</span>
                  <span className="mrow__count">{pad2(count)}</span>
                </div>
              ))}
            </div>
            <ul className="about__bullets">
              {CREATOR_THESIS.manifestoBullets.map((b) => <li key={b.slice(0, 12)}>{b}</li>)}
            </ul>
          </div>
        </div>

        <div className="about__section">
          <h3 className="sect"><span>04 STRANDS</span> 四条领域线</h3>
          <div className="strands">
            {strands.map(({ strand, count }) => (
              <article key={strand.id} className="strand" style={{ ['--strand' as string]: palette.strands[strand.id] }}>
                <div className="strand__top">
                  <span className="strand__swatch" />
                  <span>{strand.enName}</span>
                  <span className="strand__count">{pad2(count)} / {WORK_COUNT}</span>
                </div>
                <h4>{strand.name}</h4>
                <p>{strand.thesis}</p>
                <p className="strand__dest">→ {strand.destinationAnchor}</p>
              </article>
            ))}
          </div>
        </div>

        <div className="about__section">
          <h3 className="sect"><span>04 CHAPTERS</span> 四个演进章节</h3>
          <div className="chapters">
            {chapters.map(({ chapter, count }) => (
              <article key={chapter.id} className="chapter">
                <span className="chapter__no">{pad2(chapter.order)}</span>
                <span className="chapter__years">{chapter.years}</span>
                <h4>{chapter.title}</h4>
                <span className="chapter__en">{chapter.enTitle}</span>
                <blockquote>「{chapter.keyQuote}」<cite>— {chapter.keyQuoteSource}</cite></blockquote>
                <p>{chapter.turningPoint}</p>
                <span className="chapter__count">{pad2(count)} WORKS</span>
              </article>
            ))}
          </div>
        </div>

        <div className="about__section">
          <h3 className="sect"><span>10 LINEAGE STORIES</span> 十条因果谱系</h3>
          <ol className="lineage">
            {LINEAGE_STORIES.map((s, i) => (
              <li key={`${s.fromId}-${s.toId}`}>
                <span className="lineage__no">{pad2(i + 1)}</span>
                <div className="lineage__main">
                  <div className="lineage__head">
                    <button type="button" data-jump-work={s.fromId} onClick={() => onJump(s.fromId)}>{workShortOf(s.fromId)}</button>
                    <b>→</b>
                    <button type="button" data-jump-work={s.toId} onClick={() => onJump(s.toId)}>{workShortOf(s.toId)}</button>
                    <span className="lineage__thread">{s.threadLabel}</span>
                    <span className={s.inferred ? 'badge' : 'badge badge--fact'}>{s.inferred ? '推断' : '有据'}</span>
                  </div>
                  <p>{s.causalStory}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="about__section about__duo">
          <div>
            <h3 className="sect"><span>SELF</span> 自述时间线</h3>
            <ul className="self">
              {SELF.map((s, i) => (
                <li key={`${s.y}-${i}`}>
                  <span className="self__y">{s.y}</span>
                  <span className="badge badge--kind">{s.kind}</span>
                  <a href={s.url} target="_blank" rel="noreferrer noopener" className="self__where">{s.where} ↗</a>
                  <p>{s.text}</p>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="sect"><span>PLATFORMS</span> 公开平台</h3>
            <ul className="platforms">
              {PLATFORMS.map((p) => (
                <li key={p.id}>
                  <a href={p.url} target="_blank" rel="noreferrer noopener">{p.label} ↗</a>
                  <span className="platforms__stat">{p.stat}</span>
                  <p>{p.note}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <footer className="about__end">
          <span>END OF TRANSMISSION · {PROFILE.nameEn} · 2014 → 2026+</span>
          <a href={`mailto:${PROFILE.email}`}>{PROFILE.email}</a>
          <p>{PROFILE.disclaimer}</p>
        </footer>
      </div>
    </section>
  );
}
