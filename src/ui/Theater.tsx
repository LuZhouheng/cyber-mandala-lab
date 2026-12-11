import { useEffect, useMemo, useRef, type PointerEvent, type TouchEvent } from 'react';
import { CHAPTER_BY_ID, WORK_COUNT, lineageOf, pad2, type WorkEntry } from '../data';
import type { PaletteSpec } from '../palettes';
import { drawWorkPlate } from '../scene/screens';
import { BreakTitle } from './Works';

interface TheaterProps {
  entry: WorkEntry;
  pos?: number;
  total?: number;
  reduced: boolean;
  palette: PaletteSpec;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onJump: (id: string) => void;
}

const FIELDS: [keyof Pick<WorkEntry['work'], 'ins' | 'sta' | 'see'>, string, string][] = [
  ['ins', 'INSPIRATION', '起念'],
  ['sta', 'STATEMENT', '陈述'],
  ['see', 'WITNESS', '回响'],
];

export function Theater({ entry, pos, total, reduced, palette, onClose, onPrev, onNext, onJump }: TheaterProps) {
  const { work, media, narrative, toolLabels } = entry;
  const panelRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const dragYRef = useRef<number | null>(null);
  const plateUrl = useMemo(() => (media.cover ? null : drawWorkPlate(entry, palette).toDataURL('image/png')), [entry, media.cover, palette]);
  const lineage = lineageOf(work.id);
  const chapter = CHAPTER_BY_ID[narrative.note.chapterId];
  const displayPos = pos ?? entry.index + 1;
  const displayTotal = total ?? WORK_COUNT;
  const strandHex = palette.strands[narrative.strand.id];
  const progressPct = `${(displayPos / Math.max(1, displayTotal)) * 100}%`;

  const onDragStart = (y: number, target: EventTarget | null) => {
    if ((target as HTMLElement | null)?.closest('button, a')) return;
    dragYRef.current = y;
  };
  const onDragEnd = (y: number) => {
    const startY = dragYRef.current;
    dragYRef.current = null;
    if (startY !== null && y - startY > 64) onClose();
  };
  const dragProps = {
    onPointerDown: (e: PointerEvent) => onDragStart(e.clientY, e.target),
    onPointerUp: (e: PointerEvent) => onDragEnd(e.clientY),
    onPointerCancel: () => { dragYRef.current = null; },
    onTouchStart: (e: TouchEvent) => { if (e.touches[0]) onDragStart(e.touches[0].clientY, e.target); },
    onTouchEnd: (e: TouchEvent) => { if (e.changedTouches[0]) onDragEnd(e.changedTouches[0].clientY); },
    onTouchCancel: () => { dragYRef.current = null; },
  };

  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [work.id]);

  return (
    <aside ref={panelRef} tabIndex={-1} className="theater" data-theater role="dialog" aria-modal="false" aria-labelledby="theater-title" style={{ ['--strand' as string]: strandHex }}>
      <div className="theater__grab" aria-hidden="true" {...dragProps}><span /></div>
      <div className="theater__bar" {...dragProps}>
        <span className="theater__kicker">DETAIL THEATER · {pad2(displayPos)} / {pad2(displayTotal)}</span>
        <div className="theater__ctrls">
          <button type="button" className="tbtn" onClick={onPrev} aria-label="上一件作品">PREV</button>
          <span className="tdash">—</span>
          <button type="button" className="tbtn" onClick={onNext} aria-label="下一件作品">NEXT</button>
          <button type="button" className="tbtn tbtn--close" data-close-theater aria-label="关闭" onClick={onClose}>✕</button>
        </div>
      </div>
      <div className="theater__progress" aria-hidden="true">
        <i className="theater__progressFill" style={{ width: progressPct }} />
      </div>

      <div className="theater__body" ref={bodyRef}>
        <div key={work.id} className="theater__content">
        <div className="theater__media" data-kind={media.clip ? 'clip' : media.cover ? 'still' : 'plate'}>
          {media.clip ? (
            <video key={work.id} src={media.clip.mp4} poster={media.clip.poster} autoPlay={!reduced} muted loop playsInline controls preload="auto" />
          ) : (
            <img key={work.id} src={media.cover ?? plateUrl ?? ''} alt={media.cover ? work.title : `${work.title} · 蚀刻铭牌`} />
          )}
          <span className="theater__mediaTag">{media.clip ? 'CLIP · LOOP' : media.cover ? 'STILL' : 'ETCHED PLATE'}</span>
        </div>

        <h2 className="theater__title" id="theater-title"><BreakTitle text={work.title} reduced /></h2>
        <div className="theater__meta">
          <span>{work.date}</span>
          <span>{work.med}</span>
          <span className="chip" style={{ ['--chip' as string]: palette.strands[narrative.strand.id] }}>{narrative.strand.name}</span>
          <span>{chapter.years} · {chapter.title}</span>
        </div>
        <p className="theater__arrow">{narrative.note.causalArrow}</p>
        <p className="theater__mono">{narrative.note.curatorialMonologue}</p>
        {narrative.note.seedQuote && <blockquote className="theater__quote">「{narrative.note.seedQuote}」</blockquote>}

        {FIELDS.map(([key, en, zh]) =>
          work[key] ? (
            <div className="theater__field" key={key}>
              <span className="theater__label">{en} / {zh}</span>
              <p>{work[key]}</p>
            </div>
          ) : null,
        )}

        {work.meta.length > 0 && (
          <dl className="theater__dl">
            {work.meta.map(([k, v], i) => (
              <div key={`${k}-${i}`}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
        )}
        {toolLabels.length > 0 && <div className="theater__tools">{toolLabels.map((t) => <span key={t}>{t}</span>)}</div>}

        {lineage.length > 0 && (
          <div className="theater__field">
            <span className="theater__label">LINEAGE / 谱系</span>
            <ul className="theater__lineage">
              {lineage.map((l) => (
                <li key={`${l.direction}-${l.targetId}`}>
                  <button type="button" data-jump-work={l.targetId} onClick={() => onJump(l.targetId)}>
                    <span className="dir">{l.direction === 'in' ? '← FROM' : 'TO →'}</span>
                    <span>{l.label}</span>
                    {l.inferred && <span className="badge">推断</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {work.todo && <p className="theater__todo">待补 · {work.todo}</p>}
        {work.ext?.length ? (
          <ul className="theater__links">
            {work.ext.map((x) => (
              <li key={x.url}>
                <a href={x.url} target="_blank" rel="noreferrer noopener">{x.label} ↗</a>
                {x.note && <span>{x.note}</span>}
              </li>
            ))}
          </ul>
        ) : null}
        </div>
      </div>

      <footer className="theater__foot" aria-label="详览导航">
        <button type="button" className="theater__footBtn" onClick={onPrev} aria-label="上一件作品">← 上一件</button>
        <button type="button" className="theater__footBtn theater__footBtn--center" onClick={onClose} aria-label="返回展馆">
          <span>返回展馆</span>
          <kbd className="theater__esc">ESC</kbd>
        </button>
        <button type="button" className="theater__footBtn" onClick={onNext} aria-label="下一件作品">下一件 →</button>
      </footer>
    </aside>
  );
}
