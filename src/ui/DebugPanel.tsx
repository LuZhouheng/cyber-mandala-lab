import { useEffect, useState } from 'react';
import { PALETTES, PALETTE_BY_ID, type PaletteId } from '../palettes';
import { DEFAULT_PARAMS, PARAM_GROUPS, type StageParams } from '../params';
import type { TotemPerfTelemetry } from '../scene/Stage';

interface DebugProps {
  params: StageParams;
  paletteId: PaletteId;
  onSelectPalette: (id: PaletteId) => void;
  onChange: (p: StageParams) => void;
  onClose: () => void;
}

export function DebugPanel({ params, paletteId, onSelectPalette, onChange, onClose }: DebugProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [perf, setPerf] = useState<TotemPerfTelemetry | null>(() => window.__TOTEM_PERF__ ?? null);

  useEffect(() => {
    const sync = () => setPerf(window.__TOTEM_PERF__ ? { ...window.__TOTEM_PERF__ } : null);
    sync();
    const id = window.setInterval(sync, 500);
    return () => window.clearInterval(id);
  }, []);

  const set = (key: keyof StageParams, val: number | string) => onChange({ ...params, [key]: val });
  const copy = () =>
    navigator.clipboard?.writeText(JSON.stringify(params, null, 2)).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1200);
      },
      () => setCopied(false),
    );

  const metrics: [string, string][] = [
    ['LOD', perf ? perf.lod.toUpperCase() : '—'],
    ['Eff Tris', perf ? perf.effectiveTriangles.toLocaleString() : '—'],
    ['Instances', perf ? perf.instances.toLocaleString() : '—'],
    ['Draw Calls', perf ? String(perf.drawCalls) : '—'],
    ['Parts', perf ? perf.logicalParts.toLocaleString() : '—'],
    ['Micro Pts', perf ? (perf.microPointCount ?? perf.microPoints).toLocaleString() : '—'],
    ['Hairlines', perf ? (perf.hairlineSegmentCount ?? perf.hairlineSegments).toLocaleString() : '—'],
    ['First Paint', perf ? `${perf.firstFrameMs.toFixed(1)} ms` : '—'],
    ['Hyper Swap', perf?.hyperSwapMs != null ? `${perf.hyperSwapMs.toFixed(1)} ms` : '…'],
    ['Segments', perf ? `3–${perf.maxArmSegments} seg` : '—'],
    ['Caliber×', perf ? `${perf.caliberContrastRatio.toFixed(2)}×` : '—'],
    ['Live FPS', perf ? String(perf.fps) : '—'],
  ];

  return (
    <div className="debug" aria-label="Art-Director 调参面板">
      <div className="debug__head">
        <span>调参面板 <i>/?debug · Shift+D</i></span>
        <button type="button" onClick={onClose} aria-label="收起调参面板">✕</button>
      </div>
      <div className="debug__body">
        <div className="debug__group">
          <div className="debug__gtitle">BAKED RIG TELEMETRY</div>
          <div className="debug__telemetry" aria-label="Baked Rig Performance Telemetry">
            {metrics.map(([k, v]) => (
              <div key={k}><span>{k}</span><b>{v}</b></div>
            ))}
          </div>
        </div>
        <div className="debug__group">
          <div className="debug__gtitle">Color Grading · 3 Editions (C)</div>
          <div className="debug__palettes">
            {PALETTES.map((p) => (
              <button key={p.id} type="button" className="debug__palBtn" aria-pressed={p.id === paletteId} onClick={() => onSelectPalette(p.id)}>
                <span className="debug__palDots" aria-hidden="true"><i style={{ background: p.swatchBase }} /><i style={{ background: p.accent }} /></span>
                <span>{p.shortZh}</span>
              </button>
            ))}
          </div>
        </div>
        {PARAM_GROUPS.map((group) => (
          <div className="debug__group" key={group.title}>
            <button type="button" className="debug__gtitle" onClick={() => setCollapsed((c) => ({ ...c, [group.title]: !c[group.title] }))}>
              {collapsed[group.title] ? '▸' : '▾'} {group.title}
            </button>
            {!collapsed[group.title] && (
              <>
                {group.specs.map((s) => (
                  <label className="debug__row" key={s.key}>
                    <span>{s.key}</span>
                    <input type="range" min={s.min} max={s.max} step={s.step} value={params[s.key] as number} onChange={(e) => set(s.key, Number(e.target.value))} />
                    <output>{Number(params[s.key]).toFixed(s.step < 0.01 ? 3 : s.step < 1 ? 2 : 0)}</output>
                  </label>
                ))}
                {group.title.startsWith('Fisheye') && (
                  <label className="debug__row">
                    <span>outlineColor</span>
                    <input type="color" value={params.outlineColor} onChange={(e) => set('outlineColor', e.target.value)} />
                    <output>{params.outlineColor}</output>
                  </label>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <div className="debug__foot">
        <button type="button" onClick={() => onChange({ ...DEFAULT_PARAMS, outlineColor: PALETTE_BY_ID[paletteId].marker })}>Reset Defaults</button>
        <button type="button" onClick={copy}>{copied ? 'Copied ✓' : 'Copy Preset JSON'}</button>
      </div>
    </div>
  );
}
