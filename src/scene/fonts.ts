export const CANVAS_DISPLAY = '"Barlow Condensed", "Source Han Sans CN Heavy", "Source Han Sans CN", "PingFang SC", sans-serif';
export const CANVAS_CJK_DISPLAY = '"Source Han Sans CN Heavy", "Source Han Sans CN", "Smiley Sans", "PingFang SC", sans-serif';
export const CANVAS_CJK = '"Source Han Sans CN", "PingFang SC", "Hiragino Sans GB", sans-serif';
export const CANVAS_MONO = '"IBM Plex Mono", "JetBrains Mono", ui-monospace, monospace';

const FACES = [
  '900 64px "Barlow Condensed"', '700 64px "Barlow Condensed"', '600 64px "Barlow Condensed"',
  '700 32px "IBM Plex Mono"', '500 32px "IBM Plex Mono"', '400 32px "IBM Plex Mono"',
  '900 64px "Source Han Sans CN Heavy"', '400 32px "Source Han Sans CN"', '500 32px "Source Han Sans CN"', '700 32px "Source Han Sans CN"',
];

let readyP: Promise<void> | null = null;

export function canvasFontsReady(): Promise<void> {
  if (readyP) return readyP;
  if (typeof document === 'undefined' || !document.fonts) return (readyP = Promise.resolve());
  const f = document.fonts;
  return (readyP = Promise.all(FACES.map((face) => f.load(face, 'AI 算龛 0123').catch(() => []))).then(() => f.ready).then(() => undefined, () => undefined));
}

export function onFontsLoaded(cb: () => void): () => void {
  if (typeof document === 'undefined' || !document.fonts) return () => {};
  let alive = true;
  const h = () => { if (alive) cb(); };
  void canvasFontsReady().then(h);
  document.fonts.addEventListener('loadingdone', h);
  return () => {
    alive = false;
    document.fonts.removeEventListener('loadingdone', h);
  };
}
