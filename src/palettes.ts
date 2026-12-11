import type { StrandId } from './data';

export type PaletteId = 'cobalt' | 'jade' | 'acid';
export type PaletteMode = 'dark' | 'light';
export const STORAGE_KEY = 'zhouheng.palette.v1';

export interface PaletteSpec {
  id: PaletteId; code: string; nameZh: string; shortZh: string; subtitleEn: string; mode: PaletteMode;
  swatchBase: string; swatchMid: string; skyTop: string; skyHorizon: string; skyZenith: string; skyGlow: string; skyGlowAmt: number;
  floor: string; floorRoughness: number; floorMetalness: number;
  monolithBase: string; monolithShadow: string; monolithRim: string; monolithSecondaryRim: string; monolithGlint: string;
  latticeLine: string; latticeOpacity: number; trussLine: string; cableLine: string;
  totemSteel: string; totemSteelFacet: string; totemCarbon: string; totemObsidian: string; totemTrim: string;
  totemTrimMetalness: number; totemTrimRoughness: number; totemCeramic: string; totemRubber: string; totemGlass: string;
  conduitA: string; conduitB: string; conduitC: string;
  accent: string; accentText: string; accentSoft: string; onAccent: string; marker: string; rimTick: string; secondaryGlow: string;
  exposure: number; envIntensity: number; keyLightColor: string; keyGain: number; rimLightColor: string; rimGain: number;
  fillRimColor: string; fillRimIntensity: number; crownLightIntensity: number; baseSpillColor: string; baseSpillIntensity: number;
  hemiSky: string; hemiGround: string; hemiIntensity: number; screenLightColor: string; screenFrameColor: string; screenDarkColor: string;
  vignette: number; dimTint: string; plaqueBg: string; plaqueInk: string;
  typeHeadline: string; typeMain: string; typeKickerAccent: string; typeRule: string; typeBody: string; typeVertical: string;
  text: string; textBody: string; textMuted: string; surface: string;
  panelBg: string; panelStrong: string; panelSoft: string; panelBorder: string; line: string;
  accentBorder: string; accentHover: string; accentQuoteBg: string; pillBg: string; pillBorder: string;
  pillActiveBg: string; pillActiveText: string; scrimTop: string; scrimBottom: string; scrimLeft: string; aboutBg: string; shadowColor: string;
  strands: Record<StrandId, string>;
}

const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

type Core = Omit<
  PaletteSpec,
  | 'monolithRim' | 'latticeOpacity' | 'typeHeadline' | 'typeRule' | 'typeBody' | 'typeVertical'
  | 'panelBg' | 'panelStrong' | 'panelSoft' | 'panelBorder' | 'line' | 'accentBorder' | 'accentHover'
  | 'accentQuoteBg' | 'pillBg' | 'pillBorder' | 'pillActiveBg' | 'pillActiveText'
  | 'scrimTop' | 'scrimBottom' | 'scrimLeft' | 'aboutBg' | 'shadowColor'
> & { panelRgb: string; panelStrongRgb: string; panelSoftRgb: string; borderRgb: string; pillRgb: string; aboutMidRgb: string; aboutEndRgb: string };

function derivePalette(c: Core): PaletteSpec {
  const lt = c.mode === 'light';
  return {
    ...c,
    monolithRim: c.accent, latticeOpacity: 0.42, typeHeadline: c.accent,
    typeRule: rgba(c.typeMain, lt ? 0.82 : 0.86), typeBody: rgba(c.typeMain, 0.82), typeVertical: rgba(c.accent, lt ? 0.8 : 0.71),
    panelBg: rgba(c.panelRgb, lt ? 0.92 : 0.91), panelStrong: rgba(c.panelStrongRgb, 0.96), panelSoft: rgba(c.panelSoftRgb, lt ? 0.9 : 0.79),
    panelBorder: rgba(c.borderRgb, lt ? 0.14 : 0.2), line: rgba(c.borderRgb, lt ? 0.12 : 0.15),
    accentBorder: rgba(c.accent, lt ? 0.36 : 0.45), accentHover: rgba(c.accent, lt ? 0.1 : 0.14), accentQuoteBg: rgba(c.accent, lt ? 0.07 : 0.08),
    pillBg: rgba(c.pillRgb, lt ? 0.86 : 0.77), pillBorder: rgba(c.borderRgb, lt ? 0.14 : 0.22), pillActiveBg: c.accent, pillActiveText: c.onAccent,
    scrimTop: rgba(c.skyTop, lt ? 0.5 : 0.54), scrimBottom: rgba(lt ? c.skyHorizon : c.skyTop, lt ? 0.42 : 0.45), scrimLeft: rgba(c.skyTop, lt ? 0.86 : 0.82),
    aboutBg: lt
      ? `radial-gradient(120% 90% at 78% 40%, ${rgba(c.skyTop, 0.72)}, ${rgba(c.skyTop, 0.94)} 70%), linear-gradient(90deg, ${rgba('#FFFFFF', 0.95)} 0%, ${rgba(c.skyTop, 0.88)} 62%, ${rgba(c.aboutEndRgb, 0.76)} 100%)`
      : `radial-gradient(120% 90% at 78% 40%, ${rgba(c.aboutMidRgb, 0.48)}, ${rgba(c.skyTop, 0.91)} 70%), linear-gradient(90deg, ${rgba(c.skyTop, 0.94)} 0%, ${rgba(c.aboutEndRgb, 0.74)} 62%, ${rgba(c.skyTop, 0.57)} 100%)`,
    shadowColor: lt ? 'rgba(14, 24, 52, 0.12)' : 'rgba(0, 0, 0, 0.55)',
  };
}

export const PALETTES: PaletteSpec[] = [
  derivePalette({
    id: 'cobalt', code: '01', nameZh: '01 · 冰川克莱因', shortZh: '冰川克莱因', subtitleEn: 'Glacial Porcelain & Ultramarine', mode: 'light',
    swatchBase: '#F5F6F8', swatchMid: '#181E29', skyTop: '#F5F6F8', skyHorizon: '#E6EBF3', skyZenith: '#FAFBFC', skyGlow: '#C7D6F5', skyGlowAmt: 0.18,
    floor: '#EAEEF5', floorRoughness: 0.55, floorMetalness: 0.08, monolithBase: '#FFFFFF', monolithShadow: '#CED8EB', monolithSecondaryRim: '#DCE4F4', monolithGlint: '#FFFFFF',
    latticeLine: '#B5C2D9', trussLine: '#98A8C4', cableLine: '#6F7E99', totemSteel: '#181E29', totemSteelFacet: '#1F2736', totemCarbon: '#283245', totemObsidian: '#11151E',
    totemTrim: '#BCC7D9', totemTrimMetalness: 0.86, totemTrimRoughness: 0.22, totemCeramic: '#FFFFFF', totemRubber: '#242B38', totemGlass: '#141B29',
    conduitA: '#DCE3F0', conduitB: '#7E8BA3', conduitC: '#344056', accent: '#1638D6', accentText: '#1230B8', accentSoft: '#3A58E0', onAccent: '#FFFFFF',
    marker: '#1638D6', rimTick: '#EBF0FA', secondaryGlow: '#C7D4F0', exposure: 1.06, envIntensity: 1.25, keyLightColor: '#FFFFFF', keyGain: 0.92,
    rimLightColor: '#DCE6FF', rimGain: 0.65, fillRimColor: '#E8EFFC', fillRimIntensity: 1.85, crownLightIntensity: 5.5, baseSpillColor: '#DCE5F5', baseSpillIntensity: 0.9,
    hemiSky: '#F7F9FD', hemiGround: '#D3DCEC', hemiIntensity: 1.5, screenLightColor: '#FFFFFF', screenFrameColor: '#1F2633', screenDarkColor: '#2B3446',
    vignette: 0.04, dimTint: '#EEF2F8', plaqueBg: '#FFFFFF', plaqueInk: '#0E1117', typeMain: '#0E1117', typeKickerAccent: '#3D4D6B',
    text: '#0E1117', textBody: '#1F2633', textMuted: '#4D5769', surface: '#FFFFFF',
    panelRgb: '#FFFFFF', panelStrongRgb: '#FFFFFF', panelSoftRgb: '#F3F6FB', borderRgb: '#181E29', pillRgb: '#FFFFFF', aboutMidRgb: '#F5F6F8', aboutEndRgb: '#EBF0F8',
    strands: { 'ai-agent': '#1638D6', 'spatial-3d': '#244A9E', 'game-motion': '#1B2A4A', 'field-cross': '#455A7E' },
  }),
  derivePalette({
    id: 'jade', code: '02', nameZh: '02 · 暗夜青瓷', shortZh: '暗夜青瓷', subtitleEn: 'Nocturne Jade & Obsidian', mode: 'dark',
    swatchBase: '#0E2226', swatchMid: '#88C9BE', skyTop: '#040B0D', skyHorizon: '#0E2226', skyZenith: '#061418', skyGlow: '#2EE6A8', skyGlowAmt: 0.028,
    floor: '#061114', floorRoughness: 0.34, floorMetalness: 0.44, monolithBase: '#081619', monolithShadow: '#03080A', monolithSecondaryRim: '#88C9BE', monolithGlint: '#DCFFF6',
    latticeLine: '#1A3E45', trussLine: '#1B3B42', cableLine: '#040B0D', totemSteel: '#102226', totemSteelFacet: '#0C1B1F', totemCarbon: '#081316', totemObsidian: '#03080A',
    totemTrim: '#88C9BE', totemTrimMetalness: 0.85, totemTrimRoughness: 0.24, totemCeramic: '#E4F2EF', totemRubber: '#060F12', totemGlass: '#050F12',
    conduitA: '#88C9BE', conduitB: '#447670', conduitC: '#1B383D', accent: '#2EE6A8', accentText: '#56F0BC', accentSoft: '#88C9BE', onAccent: '#031210',
    marker: '#8CFFE0', rimTick: '#D7F5EE', secondaryGlow: '#88C9BE', exposure: 1.16, envIntensity: 1.16, keyLightColor: '#EBFAF7', keyGain: 1,
    rimLightColor: '#2EE6A8', rimGain: 0.86, fillRimColor: '#88C9BE', fillRimIntensity: 1.35, crownLightIntensity: 13, baseSpillColor: '#2EE6A8', baseSpillIntensity: 2.2,
    hemiSky: '#1B4047', hemiGround: '#040B0D', hemiIntensity: 0.62, screenLightColor: '#E0F7F2', screenFrameColor: '#0A191D', screenDarkColor: '#11262B',
    vignette: 0.48, dimTint: '#0A1A1E', plaqueBg: '#E4F2EF', plaqueInk: '#061417', typeMain: '#EBF5F3', typeKickerAccent: '#88C9BE',
    text: '#EBF5F3', textBody: '#D8EBE7', textMuted: '#8AB8B0', surface: '#081619',
    panelRgb: '#071417', panelStrongRgb: '#051013', panelSoftRgb: '#0C1E22', borderRgb: '#88C9BE', pillRgb: '#0A1A1E', aboutMidRgb: '#081619', aboutEndRgb: '#061215',
    strands: { 'ai-agent': '#2EE6A8', 'spatial-3d': '#7BD6C9', 'game-motion': '#9AD4E6', 'field-cross': '#BCE0C6' },
  }),
  derivePalette({
    id: 'acid', code: '03', nameZh: '03 · 石墨酸黄', shortZh: '石墨酸黄', subtitleEn: 'Graphite & Acid Chartreuse', mode: 'dark',
    swatchBase: '#1C2024', swatchMid: '#C8D0DC', skyTop: '#0E1012', skyHorizon: '#1C2024', skyZenith: '#13161A', skyGlow: '#D4FF00', skyGlowAmt: 0.022,
    floor: '#111417', floorRoughness: 0.4, floorMetalness: 0.38, monolithBase: '#15181C', monolithShadow: '#0A0C0E', monolithSecondaryRim: '#C8D0DC', monolithGlint: '#FFFFFF',
    latticeLine: '#323842', trussLine: '#2E343D', cableLine: '#0B0D0F', totemSteel: '#1D2126', totemSteelFacet: '#181C21', totemCarbon: '#111418', totemObsidian: '#080A0C',
    totemTrim: '#C8D0DC', totemTrimMetalness: 0.9, totemTrimRoughness: 0.24, totemCeramic: '#F0F2F5', totemRubber: '#0C0E11', totemGlass: '#0A0C0E',
    conduitA: '#C8D0DC', conduitB: '#737B87', conduitC: '#353B45', accent: '#D4FF00', accentText: '#D4FF00', accentSoft: '#C8D0DC', onAccent: '#0D0F11',
    marker: '#D4FF00', rimTick: '#EEF2F7', secondaryGlow: '#C8D0DC', exposure: 1.16, envIntensity: 1.18, keyLightColor: '#F5F7FA', keyGain: 1,
    rimLightColor: '#D4FF00', rimGain: 0.82, fillRimColor: '#C8D0DC', fillRimIntensity: 1.45, crownLightIntensity: 12, baseSpillColor: '#D4FF00', baseSpillIntensity: 2,
    hemiSky: '#2E343E', hemiGround: '#0E1012', hemiIntensity: 0.64, screenLightColor: '#F2F5FA', screenFrameColor: '#15181D', screenDarkColor: '#1E2329',
    vignette: 0.44, dimTint: '#14171B', plaqueBg: '#EDF0F4', plaqueInk: '#0E1012', typeMain: '#F6F7F9', typeKickerAccent: '#C8D0DC',
    text: '#F6F7F9', textBody: '#E5E8EE', textMuted: '#9AA3B0', surface: '#15181C',
    panelRgb: '#121519', panelStrongRgb: '#0E1114', panelSoftRgb: '#1A1E24', borderRgb: '#C8D0DC', pillRgb: '#161A1F', aboutMidRgb: '#14181C', aboutEndRgb: '#111418',
    strands: { 'ai-agent': '#D4FF00', 'spatial-3d': '#C8D0DC', 'game-motion': '#DCE896', 'field-cross': '#AEB8C7' },
  }),
];

export const PALETTE_BY_ID = Object.fromEntries(PALETTES.map((p) => [p.id, p])) as Record<PaletteId, PaletteSpec>;
export const isPaletteId = (v: string | null | undefined): v is PaletteId => Boolean(v && Object.prototype.hasOwnProperty.call(PALETTE_BY_ID, v));

export function resolveInitialPalette(): PaletteId {
  if (typeof window === 'undefined') return 'cobalt';
  const raw = new URLSearchParams(window.location.search).get('palette')?.trim().toLowerCase();
  if (isPaletteId(raw)) return raw;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)?.trim().toLowerCase();
    if (isPaletteId(stored)) return stored;
  } catch { /* ignore */ }
  return 'cobalt';
}

export function savePalettePreference(id: PaletteId): void {
  try { window.localStorage.setItem(STORAGE_KEY, id); } catch { /* ignore */ }
}

export const nextPaletteId = (cur: PaletteId): PaletteId => PALETTES[(PALETTES.findIndex((p) => p.id === cur) + 1) % PALETTES.length].id;

export function applyPaletteToDocument(s: PaletteSpec): void {
  const root = document.documentElement;
  root.dataset.theme = s.mode;
  root.dataset.palette = s.id;
  root.style.colorScheme = s.mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', s.skyTop);
  const vars: Record<string, string> = {
    '--ink': s.skyTop, '--surface': s.surface, '--panel': s.panelBg, '--panel-strong': s.panelStrong,
    '--panel-soft': s.panelSoft, '--panel-border': s.panelBorder, '--line': s.line,
    '--accent': s.accent, '--accent-text': s.accentText, '--accent-soft': s.accentSoft,
    '--accent-border': s.accentBorder, '--accent-hover': s.accentHover, '--accent-quote-bg': s.accentQuoteBg,
    '--on-accent': s.onAccent, '--cream': s.text, '--read': s.textBody, '--muted': s.textMuted, '--marker': s.marker,
    '--pill-bg': s.pillBg, '--pill-border': s.pillBorder, '--pill-active-bg': s.pillActiveBg, '--pill-active-text': s.pillActiveText,
    '--scrim-top': s.scrimTop, '--scrim-bottom': s.scrimBottom, '--scrim-left': s.scrimLeft, '--about-bg': s.aboutBg, '--shadow-color': s.shadowColor,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
}
