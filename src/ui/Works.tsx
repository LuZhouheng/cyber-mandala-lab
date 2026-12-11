import { Fragment, useEffect, useRef } from 'react';
import { DOMAIN_STRANDS, classifyWorkStrand, type StrandId } from '@shared/data/narrative';
import { CHAPTER_BY_ID, ENTRIES, STRAND_ORDER, WORK_COUNT, pad2 } from '../data';
import type { PaletteSpec } from '../palettes';
import { Scramble, useScramble } from './scramble';

export type StrandFilter = 'all' | StrandId;

const FILTER_SHORT: Record<StrandId, string> = {
  'ai-agent': 'AGENT',
  'spatial-3d': 'SPACE',
  'game-motion': 'MOTION',
  'field-cross': 'FIELD',
};

const CJK_RE = /[\u3000-\u9fff\uff00-\uffef]/;

function breakPoints(title: string): number[] {
  const chars = [...title];
  const out: number[] = [];
  chars.forEach((ch, i) => {
    if (ch === '@' && i > 0) out.push(i);
    if ((ch === '/' || ch === '_') && i < chars.length - 1) out.push(i + 1);
  });
  return out;
}

function longestSegment(title: string): number {
  const breaks = new Set(breakPoints(title));
  let best = 1;
  let run = 0;
  [...title].forEach((ch, i) => {
    if (breaks.has(i) || ch === ' ' || CJK_RE.test(ch)) run = 0;
    else best = Math.max(best, (run += 1));
  });
  return best;
}

export function BreakTitle({ text, reduced }: { text: string; reduced: boolean }) {
  const s = useScramble(text, reduced);
  const cuts = breakPoints(text);
  if (!cuts.length) return <>{s}</>;
  const chars = [...s];
  const parts = [...cuts, chars.length].map((c, i) => chars.slice(i ? cuts[i - 1] : 0, c).join(''));
  return <>{parts.map((p, i) => <Fragment key={i}>{i > 0 && <wbr />}{p}</Fragment>)}</>;
}

interface WorksPanelProps {
  active: boolean; index: number; reduced: boolean; theaterOpen: boolean; palette: PaletteSpec;
  filter: StrandFilter; filteredPos: number; filteredTotal: number;
  onClearFilter: () => void; onPrev: () => void; onNext: () => void; onInfos: () => void;
}

export function WorksPanel({ active, index, reduced, theaterOpen, palette, filter, filteredPos, filteredTotal, onClearFilter, onPrev, onNext, onInfos }: WorksPanelProps) {
  const { work, narrative } = ENTRIES[index];
  const chapter = CHAPTER_BY_ID[narrative.note.chapterId];
  const strandHex = palette.strands[narrative.strand.id];
  return (
    <section className="works" data-active={active && !theaterOpen} aria-hidden={!active} aria-label="WORKS / 全部作品" style={{ ['--strand' as string]: strandHex }}>
      <span className="works__kick">
        <Scramble text={`PROJECT ${pad2(index + 1)} / ${work.date} · ${work.med}`} reduced={reduced} />
      </span>
      <div className="works__title" role="heading" aria-level={2} style={{ ['--seg' as string]: longestSegment(work.title) }}>
        <BreakTitle text={work.title} reduced={reduced} />
      </div>
      <p className="works__arrow">
        <span className="works__arrowLabel">CAUSAL ARROW</span>
        <Scramble text={narrative.note.causalArrow} reduced={reduced} duration={380} />
      </p>
      <p className="works__line">
        <span className="chip" style={{ ['--chip' as string]: strandHex }}>{narrative.strand.name}</span>
        <span>{chapter.years} · {chapter.title}</span>
      </p>
      <button type="button" className="works__infos" aria-label="展开作品详览 · INFOS" onClick={onInfos}>
        <span>展开作品详览</span>
        <i>·</i>
        <b>INFOS ↗</b>
      </button>
      <div className="works__counter">
        <span className="works__num">{pad2(filter === 'all' ? index + 1 : filteredPos)}</span>
        <span className="works__of">/ {filter === 'all' ? WORK_COUNT : pad2(filteredTotal)}</span>
        <button type="button" onClick={onPrev} aria-label="上一件作品">PREV</button>
        <span>—</span>
        <button type="button" onClick={onNext} aria-label="下一件作品">NEXT</button>
        {filter !== 'all' && (
          <button type="button" className="works__filterPill" onClick={onClearFilter} aria-label={`清除 ${FILTER_SHORT[filter]} 筛选，返回全部 ${WORK_COUNT} 件`}>
            <span>{FILTER_SHORT[filter]}</span><b>×</b>
          </button>
        )}
        <span className="works__hint" aria-hidden="true">←/→ · ENTER</span>
      </div>
    </section>
  );
}

interface RailProps {
  active: boolean; index: number; open: boolean; palette: PaletteSpec;
  filter: StrandFilter; visibleCount: number;
  onFilter: (next: StrandFilter) => void;
  onToggle: () => void; onPick: (index: number) => void;
}

export function WorkRail({ active, index, open, palette, filter, visibleCount, onFilter, onToggle, onPick }: RailProps) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const card = list?.querySelector<HTMLElement>(`[data-rail-index="${index}"]`);
    if (list && card && active && card.offsetParent !== null) {
      list.scrollTo({ left: card.offsetLeft - list.clientWidth / 2 + card.clientWidth / 2, behavior: 'smooth' });
    }
  }, [index, active, filter]);

  return (
    <nav className="rail" data-active={active} data-open={open} aria-label="31 件作品索引">
      <div className="rail__bar">
        <button type="button" className="rail__toggle" onClick={onToggle} aria-expanded={open}>
          INDEX · {filter === 'all' ? WORK_COUNT : `${pad2(visibleCount)}/${WORK_COUNT}`} <span>{open ? '▾' : '▸'}</span>
        </button>
        <div className="rail__filters" role="group" aria-label="领域线索筛选">
          <button
            type="button"
            className="rail__pill"
            data-strand-filter="all"
            aria-pressed={filter === 'all'}
            onClick={() => onFilter('all')}
          >
            ALL {WORK_COUNT}
          </button>
          {STRAND_ORDER.map((id) => {
            const strand = DOMAIN_STRANDS[id];
            const count = ENTRIES.filter((e) => classifyWorkStrand(e.work) === id).length;
            return (
              <button
                key={id}
                type="button"
                className="rail__pill"
                data-strand-filter={id}
                aria-pressed={filter === id}
                title={`${strand.name} (${count})`}
                style={{ ['--pill-strand' as string]: palette.strands[id] }}
                onClick={() => onFilter(id)}
              >
                <i className="rail__pillDot" aria-hidden="true" />
                <span>{FILTER_SHORT[id]}</span>
                <em>{pad2(count)}</em>
              </button>
            );
          })}
        </div>
      </div>
      <div className="rail__list" ref={listRef}>
        {ENTRIES.map((e) => {
          const strandId = classifyWorkStrand(e.work);
          const match = filter === 'all' || strandId === filter;
          const mediaTag = e.media.clip ? 'CLIP' : e.media.cover ? 'IMG' : 'PLT';
          return (
            <button
              type="button"
              key={e.work.id}
              className={match ? 'rail__card' : 'rail__card rail__card--hidden'}
              data-work-id={e.work.id}
              data-rail-index={e.index}
              data-strand={strandId}
              aria-current={e.index === index}
              aria-hidden={!match || undefined}
              tabIndex={match ? 0 : -1}
              style={{ ['--strand' as string]: palette.strands[strandId] }}
              onClick={() => onPick(e.index)}
            >
              <span className="rail__top">
                <span className="rail__no">{pad2(e.index + 1)}</span>
                <span className="rail__tag" data-media={mediaTag.toLowerCase()}>{mediaTag}</span>
              </span>
              <span className="rail__title">{e.work.short || e.work.title}</span>
              <span className="rail__date">{e.work.date}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
