import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PALETTE_BPM, ShrineAudio } from './audio';
import { ARMS, ENTRIES, HIGHLIGHT_REEL, PLATFORMS, TAGLINE, WORK_COUNT, indexOfWork, pad2 } from './data';
import { PALETTES, PALETTE_BY_ID, applyPaletteToDocument, nextPaletteId, resolveInitialPalette, savePalettePreference, type PaletteId } from './palettes';
import { DEFAULT_PARAMS, type StageParams } from './params';
import { Stage, type ShotId, type ViewId } from './scene/Stage';
import { About } from './ui/About';
import { DebugPanel } from './ui/DebugPanel';
import { Theater } from './ui/Theater';
import { WorkRail, WorksPanel, type StrandFilter } from './ui/Works';

const SHOT_LABEL: Record<ShotId, string> = {
  hero: 'CAM 01 / WATCH', works: 'CAM 02 / WORKS', detail: 'CAM 03 / JOINTS', nexus: 'CAM 04 / NEXUS', about: 'CAM 00 / ABOUT',
};
const SHOT_KEYS: { key: string; view: ViewId; shot: ShotId }[] = [
  { key: '1', view: 'watch', shot: 'hero' }, { key: '2', view: 'works', shot: 'works' },
  { key: '3', view: 'watch', shot: 'detail' }, { key: '4', view: 'watch', shot: 'nexus' },
];
const MOBILE_SHOTS: { shot: ShotId; label: string }[] = [
  { shot: 'hero', label: '01 TOTEM' }, { shot: 'detail', label: '02 JOINTS' }, { shot: 'nexus', label: '03 CROWN' },
];
const NAV: { id: string; view: ViewId; en: string; zh: string; label: string }[] = [
  { id: 'campus', view: 'watch', en: 'WATCH', zh: '观', label: 'WATCH / 3D 展场' },
  { id: 'archive', view: 'works', en: 'WORKS', zh: '展', label: 'WORKS / 全部作品' },
  { id: 'self', view: 'about', en: 'ABOUT', zh: '思', label: 'ABOUT / 自述演进' },
];
const INITIAL_INDEX = HIGHLIGHT_REEL[0] ?? 0;

export default function App() {
  const stageHost = useRef<HTMLDivElement>(null);
  const calloutRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const audioRef = useRef<ShrineAudio | null>(null);
  const reduced = useMemo(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches), []);

  const [paletteId, setPaletteId] = useState<PaletteId>(resolveInitialPalette);
  const initPalRef = useRef(PALETTE_BY_ID[paletteId]);
  const palette = PALETTE_BY_ID[paletteId];

  const [view, setView] = useState<ViewId>('watch');
  const [shot, setShot] = useState<ShotId>('hero');
  const [index, setIndex] = useState(INITIAL_INDEX);
  const [theater, setTheater] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focusArm, setFocusArm] = useState<number | null>(null);
  const [sound, setSound] = useState(false);
  const [debug, setDebug] = useState(() => new URLSearchParams(window.location.search).has('debug'));
  const [params, setParams] = useState<StageParams>(() => ({ ...DEFAULT_PARAMS, outlineColor: initPalRef.current.marker }));
  const [menu, setMenu] = useState(false);
  const [railOpen, setRailOpen] = useState(true);
  const [strandFilter, setStrandFilter] = useState<StrandFilter>('all');
  const [glError, setGlError] = useState<string | null>(null);
  const wheelLockRef = useRef(0);

  const filteredIndices = useMemo(
    () => (strandFilter === 'all' ? ENTRIES.map((e) => e.index) : ENTRIES.filter((e) => e.derivedStrand === strandFilter).map((e) => e.index)),
    [strandFilter],
  );

  const stateRef = useRef({ view, theater, index, focusArm, menu, debug, paletteId, strandFilter, filteredIndices });
  stateRef.current = { view, theater, index, focusArm, menu, debug, paletteId, strandFilter, filteredIndices };

  const selectPalette = useCallback((id: PaletteId) => {
    const spec = PALETTE_BY_ID[id];
    savePalettePreference(id);
    setPaletteId(id);
    applyPaletteToDocument(spec);
    stageRef.current?.setPalette(spec);
    audioRef.current?.setPalette(id);
    audioRef.current?.paletteShift(id);
    setParams((prev) => (prev.outlineColor === spec.marker ? prev : { ...prev, outlineColor: spec.marker }));
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('palette', id);
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => applyPaletteToDocument(palette), [palette]);

  const go = useCallback((nextView: ViewId, nextShot: ShotId, fromKey = false) => {
    setView(nextView);
    setShot(nextShot);
    setMenu(false);
    if (nextView !== 'works') setTheater(false);
    if (nextView !== 'watch') setFocusArm(null);
    if (nextView !== 'works') stageRef.current?.setTheater(false);
    stageRef.current?.setView(nextView, nextShot, fromKey);
    audioRef.current?.setViewMode(nextView);
    audioRef.current?.camWhoosh();
  }, []);

  const openTheater = useCallback(() => {
    setTheater(true);
    stageRef.current?.setTheater(true);
    audioRef.current?.theaterToggle(true);
  }, []);

  const selectWork = useCallback(
    (i: number, shouldOpenTheater: boolean) => {
      const next = ((i % WORK_COUNT) + WORK_COUNT) % WORK_COUNT;
      const wasTheater = stateRef.current.theater;
      setIndex(next);
      stageRef.current?.setWork(next);
      audioRef.current?.screenSlice();
      if (stateRef.current.view !== 'works') go('works', 'works');
      if (shouldOpenTheater) {
        setTheater(true);
        stageRef.current?.setTheater(true);
        if (!wasTheater) audioRef.current?.theaterToggle(true);
      }
    },
    [go],
  );

  const step = useCallback(
    (d: number) => {
      const { index: cur, theater: open, filteredIndices: list } = stateRef.current;
      const pos = list.indexOf(cur);
      if (pos >= 0 && list.length > 0) {
        selectWork(list[(pos + d + list.length) % list.length], open);
      } else {
        selectWork(cur + d, open);
      }
    },
    [selectWork],
  );
  const handleFilter = useCallback(
    (next: StrandFilter) => {
      audioRef.current?.uiTick();
      setStrandFilter(next);
      if (next !== 'all' && ENTRIES[stateRef.current.index]?.derivedStrand !== next) {
        const first = ENTRIES.find((e) => e.derivedStrand === next);
        if (first) selectWork(first.index, stateRef.current.theater);
      }
    },
    [selectWork],
  );
  const closeTheater = useCallback(() => {
    setTheater(false);
    stageRef.current?.setTheater(false);
    audioRef.current?.theaterToggle(false);
  }, []);
  const jumpTo = useCallback((id: string) => {
    const i = indexOfWork(id);
    if (i < 0) return;
    if (stateRef.current.strandFilter !== 'all' && ENTRIES[i]?.derivedStrand !== stateRef.current.strandFilter) {
      setStrandFilter('all');
    }
    selectWork(i, stateRef.current.theater);
  }, [selectWork]);

  useEffect(() => {
    const host = stageHost.current;
    if (!host) return;
    let stage: Stage;
    try {
      stage = new Stage(
        host,
        {
          onHover: (a) => {
            setHovered(a);
            if (a?.startsWith('arm:')) audioRef.current?.click(Number(a.slice(4)));
          },
          onAnchorClick: (a) => {
            if (a === 'lotus') go('about', 'about');
            else if (a === 'screen') {
              if (stateRef.current.view === 'works') openTheater();
              else go('works', 'works');
            } else if (a.startsWith('arm:')) {
              const arm = ARMS[Number(a.slice(4))];
              if (arm) selectWork(arm.flagship.index, false);
            }
          },
          onEmptyClick: () => {
            if (stateRef.current.theater) closeTheater();
          },
          onReelChange: (nextIdx) => {
            if (stateRef.current.view !== 'watch') return;
            setIndex(nextIdx);
            audioRef.current?.screenSlice();
          },
        },
        { reducedMotion: reduced, initialIndex: INITIAL_INDEX, initialPalette: initPalRef.current },
      );
    } catch (err) {
      document.documentElement.dataset.cameraSettled = 'true';
      return setGlError(err instanceof Error ? err.message : String(err));
    }
    stageRef.current = stage;
    stage.setCalloutEl(calloutRef.current);
    stage.setParams({ ...DEFAULT_PARAMS, outlineColor: initPalRef.current.marker });
    stage.setPalette(PALETTE_BY_ID[stateRef.current.paletteId]);
    const audio = new ShrineAudio();
    audio.setPalette(stateRef.current.paletteId);
    audio.setViewMode(stateRef.current.view);
    audioRef.current = audio;
    return () => {
      stage.dispose();
      audio.dispose();
      stageRef.current = audioRef.current = null;
    };
  }, [closeTheater, go, openTheater, reduced, selectWork]);

  useEffect(() => { stageRef.current?.setParams(params); }, [params]);
  useEffect(() => { stageRef.current?.setFocusArm(focusArm); }, [focusArm]);
  useEffect(() => {
    if (theater) document.documentElement.dataset.selectedWork = ENTRIES[index].work.id;
    else delete document.documentElement.dataset.selectedWork;
  }, [theater, index]);
  useEffect(() => { document.documentElement.dataset.view = view; }, [view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || ['INPUT', 'TEXTAREA', 'VIDEO', 'SELECT'].includes(el?.tagName ?? '') || el?.isContentEditable) return;
      if (e.shiftKey && (e.key === 'D' || e.key === 'd')) { e.preventDefault(); return setDebug((d) => !d); }
      const s = stateRef.current;
      if (!e.shiftKey && (e.key === 'c' || e.key === 'C')) { e.preventDefault(); return selectPalette(nextPaletteId(s.paletteId)); }
      const preset = SHOT_KEYS.find((k) => k.key === e.key);
      if (preset) return go(preset.view, preset.shot, true);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const d = e.key === 'ArrowRight' ? 1 : -1;
        if (s.theater || s.view === 'works') step(d);
        else if (s.view === 'watch') setFocusArm((f) => (f === null ? (d > 0 ? 0 : ARMS.length - 1) : (f + d + ARMS.length) % ARMS.length));
      } else if (e.key === 'Enter' && s.view === 'watch' && s.focusArm !== null && ARMS[s.focusArm]) {
        e.preventDefault();
        selectWork(ARMS[s.focusArm].flagship.index, false);
      } else if ((e.key === 'Enter' || e.key === ' ') && s.view === 'works' && !s.theater && !s.menu && !s.debug && !['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'VIDEO', 'SELECT'].includes(el?.tagName ?? '')) {
        e.preventDefault();
        openTheater();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (s.theater) closeTheater();
        else if (s.menu) setMenu(false);
        else if (s.focusArm !== null) setFocusArm(null);
        else if (s.view === 'about') go('watch', 'hero');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeTheater, go, openTheater, selectPalette, selectWork, step]);

  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      const s = stateRef.current;
      if (s.view !== 'works' || s.theater || s.menu || s.debug) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.theater, .about, .debug, .menu-sheet')) return;
      if (target?.closest('.rail__list') && Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const primary = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(primary) < 8) return;
      const now = performance.now();
      if (now - wheelLockRef.current < 260) return;
      wheelLockRef.current = now;
      step(primary > 0 ? 1 : -1);
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    let swipe: { x: number; y: number } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      const s = stateRef.current;
      if (s.view !== 'works' || s.theater || s.menu || s.debug || e.touches.length !== 1) return;
      if ((e.target as HTMLElement | null)?.closest('.rail__list, button, a, input, textarea, select, video, .theater, .about, .debug, .menu-sheet')) return;
      swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const onTouchEnd = (e: TouchEvent) => {
      const start = swipe;
      swipe = null;
      if (!start || !e.changedTouches[0]) return;
      const dx = e.changedTouches[0].clientX - start.x;
      const dy = e.changedTouches[0].clientY - start.y;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) step(dx < 0 ? 1 : -1);
    };
    const onTouchCancel = () => { swipe = null; };
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [step]);

  const toggleSound = () => {
    const a = audioRef.current;
    if (!a) return;
    if (sound) a.disable();
    else { a.setPalette(paletteId); a.setViewMode(view); a.enable(); }
    setSound(!sound);
  };

  const activeFilteredIdx = filteredIndices.indexOf(index);
  const filteredPos = activeFilteredIdx >= 0 ? activeFilteredIdx + 1 : index + 1;
  const filteredTotal = activeFilteredIdx >= 0 ? filteredIndices.length : WORK_COUNT;
  const calloutArm = hovered?.startsWith('arm:') ? ARMS[Number(hovered.slice(4))] : focusArm !== null ? ARMS[focusArm] : view === 'watch' && shot === 'hero' && !hovered ? ARMS[0] : null;
  const calloutLive = Boolean(hovered?.startsWith('arm:') || focusArm !== null);

  return (
    <div className="app" data-view={view} data-shot={shot} data-theater-state={theater ? 'open' : 'closed'} data-debug={debug ? 'open' : 'closed'}>
      <div className="stage" ref={stageHost} />
      <div className="film" aria-hidden="true" />
      <div className="graphic-margin" aria-hidden="true">
        <span className="graphic-margin__rail graphic-margin__rail--l">
          <i>00°</i><i>36°</i><i>90°</i>
        </span>
        <span className="graphic-margin__rail graphic-margin__rail--r">
          <i>00°</i><i>36°</i><i>90°</i>
        </span>
        <i className="graphic-margin__crop graphic-margin__crop--tl" />
        <i className="graphic-margin__crop graphic-margin__crop--tr" />
        <i className="graphic-margin__crop graphic-margin__crop--bl" />
        <i className="graphic-margin__crop graphic-margin__crop--br" />
      </div>
      {glError && (
        <div className="webgl-fallback" role="alert">
          <b>WebGL 无法初始化</b>
          <span>千手算龛需要 WebGL2。请改用最新版 Chrome / Safari / Edge 访问。（{glError}）</span>
        </div>
      )}
      <div className="sr-only">
        <div role="heading" aria-level={1}>卢周亨 · AI AGENT · 算龛 RIG — 千手算龛 CYBER-MANDALA RIG</div>
        <p>{TAGLINE}</p>
      </div>
      <div className="callout" ref={calloutRef} data-visible="false" data-live={calloutLive} aria-hidden="true" style={{ ['--arm' as string]: calloutArm?.strandId ? palette.strands[calloutArm.strandId] : palette.accent }}>
        {calloutArm && (
          <div className="callout__pill">
            <span className="callout__code">{calloutArm.code} / {calloutArm.label}</span>
            <span className="callout__sub">{pad2(calloutArm.works.length)} WORKS · {calloutArm.labelZh}</span>
            <span className="callout__role">{calloutArm.years} · FLAGSHIP 《{calloutArm.flagship.work.short || calloutArm.flagship.work.title}》</span>
          </div>
        )}
      </div>

      <WorksPanel active={view === 'works'} index={index} reduced={reduced} theaterOpen={theater} palette={palette} filter={strandFilter} filteredPos={filteredPos} filteredTotal={filteredTotal} onClearFilter={() => handleFilter('all')} onPrev={() => step(-1)} onNext={() => step(1)} onInfos={openTheater} />
      <WorkRail active={view === 'works'} index={index} open={railOpen} palette={palette} filter={strandFilter} visibleCount={filteredIndices.length} onFilter={handleFilter} onToggle={() => setRailOpen((o) => !o)} onPick={(i) => selectWork(i, true)} />
      <About active={view === 'about'} palette={palette} onJump={jumpTo} />
      {theater && (
        <Theater
          entry={ENTRIES[index]}
          pos={filteredPos}
          total={filteredTotal}
          reduced={reduced}
          palette={palette}
          onClose={closeTheater}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          onJump={jumpTo}
        />
      )}

      <div className="hud-brand" data-hud-zone="brand">
        <button type="button" className="brand__mark" onClick={() => go('watch', 'hero')} aria-label="回到 WATCH">ZHOUHENG<sup>©12</sup></button>
        <div className="brand__micro">
          <span>AI AGENT × 3D / GAME · LU ZHOUHENG</span>
          <span>千手算龛 · CYBER-MANDALA RIG</span>
          <span>2014 → 2026+ · {WORK_COUNT} WORKS · 06 ARMS</span>
        </div>
      </div>
      <nav className="hud-nav" data-hud-zone="nav" aria-label="主导航">
        {NAV.map((n) => (
          <button key={n.id} type="button" data-nav={n.id} aria-label={n.label} aria-current={view === n.view} onClick={() => go(n.view, n.view === 'watch' ? 'hero' : n.view === 'works' ? 'works' : 'about')}>
            <b>{n.en}</b><i>/ {n.zh}</i>
          </button>
        ))}
      </nav>
      <div className="hud-status" data-hud-zone="status" aria-live="polite">
        <div className="hud-status__readout">
          <span>SYS.ONLINE / 06 ARMS</span>
          <span>{SHOT_LABEL[shot]} · {pad2(index + 1)}/{WORK_COUNT}</span>
        </div>
        <div className="palette-seg" role="radiogroup" aria-label="配色主题（按 C 切换）">
          {PALETTES.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={p.id === paletteId} aria-label={`${p.nameZh} · ${p.subtitleEn}`} title={`${p.nameZh} · ${p.subtitleEn} (C)`} className="palette-seg__btn" onClick={() => selectPalette(p.id)}>
              <span className="palette-seg__dot" aria-hidden="true" style={{ background: `linear-gradient(135deg, ${p.swatchBase} 45%, ${p.accent} 45%)` }} />
              <span>{p.shortZh}</span>
            </button>
          ))}
        </div>
      </div>
      <button type="button" className="hud-menu" data-hud-zone="menu" aria-label="菜单" aria-expanded={menu} onClick={() => setMenu((m) => !m)}><span /><span /></button>
      <div className="hud-mactions" data-hud-zone="mobile-actions" aria-label="快捷控制">
        <div className="hud-mactions__pals" role="radiogroup" aria-label="配色主题">
          {PALETTES.map((p) => (
            <button key={p.id} type="button" role="radio" data-mobile-palette={p.id} aria-checked={p.id === paletteId} aria-label={`${p.nameZh} · ${p.subtitleEn}`} className="hud-mactions__swatch" onClick={() => selectPalette(p.id)}>
              <span className="palette-seg__dot" aria-hidden="true" style={{ background: `linear-gradient(135deg, ${p.swatchBase} 45%, ${p.accent} 45%)` }} />
            </button>
          ))}
        </div>
        <span className="hud-mactions__sep" aria-hidden="true" />
        <button type="button" className="hud-mactions__sound" data-mobile-sound="true" data-playing={sound ? 'true' : 'false'} aria-pressed={sound} aria-label={sound ? '关闭声音' : '开启声音'} onClick={toggleSound}>
          <span className="bars" aria-hidden="true"><i /><i /><i /><i /></span>
        </button>
        <button type="button" className="hud-mactions__menu" aria-label="菜单" aria-expanded={menu} onClick={() => setMenu((m) => !m)}><span /><span /></button>
      </div>
      <div className="hud-mcams" data-hud-zone="mobile-cams" data-active={view === 'watch' && !theater ? 'true' : 'false'} role="group" aria-label="快捷机位">
        {MOBILE_SHOTS.map((m) => (
          <button key={m.shot} type="button" data-mobile-shot={m.shot} aria-pressed={shot === m.shot} onClick={() => go('watch', m.shot, true)}>{m.label}</button>
        ))}
      </div>
      <div className="hud-scrubber" data-hud-zone="scrubber" role="group" aria-label="机位 1–4">
        <span className="ticks" aria-hidden="true"><i /><i /><i /></span>
        {SHOT_KEYS.map((k) => (
          <button key={k.key} type="button" aria-pressed={shot === k.shot} aria-label={SHOT_LABEL[k.shot]} onClick={() => go(k.view, k.shot, true)}>
            {shot === k.shot ? SHOT_LABEL[k.shot] : `0${k.key}`}
          </button>
        ))}
      </div>
      <button type="button" className="hud-sound" data-hud-zone="sound" data-playing={sound ? 'true' : 'false'} aria-pressed={sound} aria-label={sound ? '关闭声音' : '开启声音'} onClick={toggleSound}>
        <span className="bars" aria-hidden="true"><i /><i /><i /><i /></span>
        <span className="hud-sound__txt">{sound ? (view === 'about' ? 'BGM ON · 420Hz' : `BGM ON · ${PALETTE_BPM[paletteId]}`) : 'SOUND OFF'}</span>
      </button>

      {menu && (
        <div className="menu-sheet">
          <div className="menu-sheet__label">THEME · 三套配色（C）</div>
          <div className="menu-sheet__palettes">
            {PALETTES.map((p) => (
              <button key={p.id} type="button" className="menu-sheet__pal" aria-pressed={p.id === paletteId} onClick={() => { selectPalette(p.id); setMenu(false); }}>
                <span className="palette-seg__dot" aria-hidden="true" style={{ background: `linear-gradient(135deg, ${p.swatchBase} 45%, ${p.accent} 45%)` }} />
                <span>{p.shortZh}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={toggleSound}>{sound ? 'SOUND ON · 点击静音' : 'SOUND OFF · 点击开启'}</button>
          {SHOT_KEYS.map((k) => <button key={k.key} type="button" onClick={() => go(k.view, k.shot, true)}>{SHOT_LABEL[k.shot]}</button>)}
          <button type="button" onClick={() => setDebug((d) => !d)}>ART-DIRECTOR PANEL</button>
          <div className="menu-sheet__links">
            {PLATFORMS.slice(0, 4).map((p) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer noopener">{p.label} ↗</a>)}
          </div>
        </div>
      )}
      {debug && <DebugPanel params={params} paletteId={paletteId} onSelectPalette={selectPalette} onChange={setParams} onClose={() => setDebug(false)} />}
    </div>
  );
}
