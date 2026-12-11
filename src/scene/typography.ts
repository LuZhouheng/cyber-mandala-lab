import * as THREE from 'three';
import { TAGLINE, thesisLines } from '../data';
import { PALETTE_BY_ID, type PaletteSpec } from '../palettes';
import { CANVAS_CJK, CANVAS_CJK_DISPLAY, CANVAS_DISPLAY, CANVAS_MONO, onFontsLoaded } from './fonts';

const hexAlpha = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

export class TypePlane {
  readonly canvas = document.createElement('canvas');
  texture: THREE.CanvasTexture;
  readonly material: THREE.MeshBasicMaterial;
  readonly mesh: THREE.Mesh;
  private aspect = 0;
  private drawn = false;
  private offFonts: () => void;
  private redrawRaf = 0;

  constructor(private maxAniso: number, private palette: PaletteSpec = PALETTE_BY_ID.cobalt) {
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = maxAniso;
    this.material = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    this.mesh.renderOrder = 2;
    this.offFonts = onFontsLoaded(() => {
      cancelAnimationFrame(this.redrawRaf);
      this.redrawRaf = requestAnimationFrame(() => this.aspect > 0 && this.draw(this.aspect));
    });
  }

  setPalette(spec: PaletteSpec) {
    this.palette = spec;
    if (this.aspect > 0) this.draw(this.aspect);
  }

  place(camPos: THREE.Vector3, target: THREE.Vector3, fov: number, aspect: number, depthZ: number, deferDraw = false) {
    const dir = target.clone().sub(camPos).normalize();
    const center = camPos.clone().addScaledVector(dir, (depthZ - camPos.z) / dir.z);
    const h = 2 * camPos.distanceTo(center) * Math.tan((fov * Math.PI) / 360);
    this.mesh.position.copy(center);
    this.mesh.scale.set(h * aspect, h, 1);
    this.mesh.lookAt(camPos);
    if (deferDraw) {
      if (!this.drawn) this.mesh.visible = false;
      return;
    }
    if (!this.drawn || Math.abs(aspect - this.aspect) > 0.01) this.draw(aspect);
  }

  private draw(aspect: number) {
    this.drawn = true;
    this.aspect = aspect;
    const pal = this.palette;
    let H = 2048;
    let W = Math.round(H * aspect);
    if (W > 4096) { W = 4096; H = Math.round(W / aspect); }
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.texture.dispose();
      Object.assign(this.canvas, { width: W, height: H });
      this.texture = new THREE.CanvasTexture(this.canvas);
      this.texture.colorSpace = THREE.SRGBColorSpace;
      this.material.map = this.texture;
      this.material.needsUpdate = true;
    }
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    const c2 = ctx as CanvasRenderingContext2D & { fontStretch?: string; letterSpacing?: string };
    const setFont = (font: string, track: string, fill?: string) => {
      ctx.font = font;
      if ('letterSpacing' in c2) c2.letterSpacing = track;
      if (fill) ctx.fillStyle = fill;
    };
    if ('fontStretch' in c2) c2.fontStretch = 'normal';
    const portrait = aspect < 0.9;
    const lt = pal.mode === 'light';

    if (portrait) {
      const drawRule = (ry: number, ticks: number) => {
        const ruleH = Math.max(1.5, H * 0.00085);
        ctx.fillStyle = hexAlpha(pal.typeMain, lt ? 0.48 : 0.52);
        ctx.fillRect(0, ry, W, ruleH);
        for (let i = 0; i <= ticks; i += 1) {
          const tx = (i / ticks) * W;
          const maj = i % 10 === 0, mid = i % 5 === 0;
          const th = maj ? Math.max(11, H * 0.0064) : mid ? Math.max(6.5, H * 0.0038) : Math.max(3.5, H * 0.002);
          ctx.fillStyle = maj ? pal.accent : hexAlpha(pal.typeMain, lt ? 0.42 : 0.44);
          ctx.fillRect(tx, ry - th * 0.5, Math.max(1.1, H * 0.00062), th);
        }
        for (const frac of [0.06, 0.28, 0.5, 0.72, 0.94]) {
          ctx.beginPath();
          ctx.arc(W * frac, ry, Math.max(2.6, H * 0.0016), 0, Math.PI * 2);
          ctx.fillStyle = pal.accent;
          ctx.fill();
        }
      };

      const topRuleY = H * 0.115;
      const botRuleY = H * 0.764;
      drawRule(topRuleY, 80);
      drawRule(botRuleY, 80);

      // 3-Tier Monumental Vertical Off-Frame Bleed Typography (100% above floor horizon y=0.775H)
      ctx.textBaseline = 'alphabetic';
      ctx.lineJoin = 'miter';
      const strokeW = Math.max(1.5, H * 0.00095);
      const fillCol = hexAlpha(pal.typeHeadline, lt ? 0.2 : 0.16);
      const strokeCol = hexAlpha(pal.typeHeadline, lt ? 0.52 : 0.56);

      // Tier 1: Upper band (y ≈ 0.13H..0.35H) — monumental "AI" spanning upper sky
      let s1 = H * 0.31;
      setFont(`900 ${s1}px ${CANVAS_DISPLAY}`, `${s1 * 0.14}px`);
      s1 = Math.min(H * 0.31, s1 * ((W * 1.04) / Math.max(1, ctx.measureText('AI').width)));
      setFont(`900 ${s1}px ${CANVAS_DISPLAY}`, `${s1 * 0.14}px`, fillCol);
      const w1 = ctx.measureText('AI').width;
      const x1 = (W - w1) * 0.54;
      const y1 = H * 0.344;
      ctx.fillText('AI', x1, y1);
      ctx.lineWidth = strokeW;
      ctx.strokeStyle = strokeCol;
      ctx.strokeText('AI', x1, y1);

      // Tier 2: Middle band (y ≈ 0.36H..0.57H) — monumental "AGENT" bleeding left & right
      let s2 = H * 0.29;
      setFont(`900 ${s2}px ${CANVAS_DISPLAY}`, `${-s2 * 0.032}px`);
      s2 = Math.min(H * 0.3, s2 * ((W * 1.15) / Math.max(1, ctx.measureText('AGENT').width)));
      setFont(`900 ${s2}px ${CANVAS_DISPLAY}`, `${-s2 * 0.032}px`, fillCol);
      const w2 = ctx.measureText('AGENT').width;
      const x2 = (W - w2) * 0.5;
      const y2 = H * 0.568;
      ctx.fillText('AGENT', x2, y2);
      ctx.lineWidth = strokeW;
      ctx.strokeStyle = strokeCol;
      ctx.strokeText('AGENT', x2, y2);

      // Tier 3: Lower band (y ≈ 0.61H..0.73H) — "算龛" + accent-stroked "RIG" anchoring lower third above floor
      const s3 = Math.min(H * 0.118, W * 0.24);
      setFont(`900 ${s3}px ${CANVAS_CJK_DISPLAY}`, `${-s3 * 0.02}px`, hexAlpha(pal.typeMain, lt ? 0.20 : 0.70));
      const wZh = ctx.measureText('算龛').width;
      setFont(`900 ${s3 * 1.12}px ${CANVAS_DISPLAY}`, `${-s3 * 0.03}px`);
      const wEn = ctx.measureText('RIG').width;
      const gap3 = s3 * 0.18;
      const x3 = Math.max(W * 0.11, (W - wZh - gap3 - wEn) * 0.54);
      const y3 = H * 0.722;
      setFont(`900 ${s3}px ${CANVAS_CJK_DISPLAY}`, `${-s3 * 0.02}px`, hexAlpha(pal.typeMain, lt ? 0.20 : 0.70));
      ctx.fillText('算龛', x3, y3);
      ctx.lineWidth = strokeW;
      ctx.strokeStyle = hexAlpha(pal.accent, 0.52);
      ctx.strokeText('算龛', x3, y3);
      setFont(`900 ${s3 * 1.12}px ${CANVAS_DISPLAY}`, `${-s3 * 0.03}px`);
      ctx.lineWidth = Math.max(2, s3 * (lt ? 0.024 : 0.022));
      ctx.strokeStyle = pal.accent;
      ctx.strokeText('RIG', x3 + wZh + gap3, y3);

      // Lower datum mono caption cleanly above bottom rule
      const capSize = Math.min(H * 0.0115, W * 0.0225);
      const caption = '2014 → 2026+ · 31 WORKS · 06 ARMS · 39 BONES';
      setFont(`700 ${capSize}px ${CANVAS_MONO}`, `${capSize * 0.09}px`, hexAlpha(pal.typeMain, lt ? 0.66 : 0.72));
      ctx.fillText(caption, (W - ctx.measureText(caption).width) * 0.5, botRuleY - capSize * 0.85);

      // Far-left vertical margin tagline — zero horizontal collisions
      const vs = H * 0.0155;
      const chars = [...TAGLINE];
      const stepY = Math.min(vs * 1.18, (H * 0.56) / Math.max(1, chars.length));
      setFont(`900 ${vs}px ${CANVAS_CJK_DISPLAY}`, '0px', hexAlpha(pal.accent, lt ? 0.56 : 0.52));
      chars.forEach((ch, i) => ctx.fillText(ch, W * 0.038, H * 0.155 + i * stepY));

      this.texture.anisotropy = this.maxAniso;
      this.texture.needsUpdate = true;
      return;
    }

    // Monumental off-frame bleed headline ("破形") piercing both left & right viewport boundaries
    let size = portrait ? H * 0.16 : H * 0.42;
    const track = portrait ? -size * 0.03 : -size * 0.028;
    setFont(`900 ${size}px ${CANVAS_DISPLAY}`, `${track}px`);
    const maxW = portrait ? W * 1.18 : W * 1.14;
    const measured = ctx.measureText('AI AGENT').width;
    size = Math.min(portrait ? H * 0.22 : H * 0.5, size * (maxW / Math.max(1, measured)));
    setFont(`900 ${size}px ${CANVAS_DISPLAY}`, `${-size * 0.028}px`);
    const hw = ctx.measureText('AI AGENT').width;
    const hx = portrait ? -W * 0.06 : -W * 0.048;
    const top = portrait ? H * 0.56 : H * 0.165;
    const baseline = top + size * 0.74;

    // Safe-margin Swiss kickers tucked cleanly below HUD band (desktop) or above bleed title (portrait)
    const safeL = W * 0.045;
    const safeR = W * 0.955;
    const kSize = portrait ? H * 0.012 : H * 0.0145;
    const ruleY = baseline + size * 0.06;
    const kickerY = portrait ? top - kSize * 0.85 : ruleY - kSize * 0.9;
    setFont(`700 ${kSize}px ${CANVAS_MONO}`, `${kSize * 0.14}px`, pal.typeMain);
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('千手算龛 · CYBER-MANDALA RIG', safeL, kickerY);
    const kRight = '[AI · CODE · 3D · GAME]';
    ctx.fillStyle = pal.typeKickerAccent;
    ctx.fillText(kRight, safeR - ctx.measureText(kRight).width, kickerY);

    // Calibrated translucent Swiss pigment fill + razor-crisp hairline stroke for figure-ground depth
    setFont(`900 ${size}px ${CANVAS_DISPLAY}`, `${-size * 0.028}px`, hexAlpha(pal.typeHeadline, lt ? 0.22 : 0.17));
    ctx.fillText('AI AGENT', hx, baseline);
    ctx.lineWidth = Math.max(1.8, H * (lt ? 0.0013 : 0.0015));
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = hexAlpha(pal.typeHeadline, lt ? 0.52 : 0.58);
    ctx.strokeText('AI AGENT', hx, baseline);

    // Full-bleed edge-to-edge 0 -> W 1px hairline axis + 120 vernier micro-ticks + registration dots
    const ruleH = Math.max(1.5, H * 0.00085);
    ctx.fillStyle = hexAlpha(pal.typeMain, lt ? 0.52 : 0.56);
    ctx.fillRect(0, ruleY, W, ruleH);
    const tickCount = 120;
    for (let i = 0; i <= tickCount; i += 1) {
      const tx = (i / tickCount) * W;
      const major = i % 10 === 0;
      const mid = i % 5 === 0;
      const th = major ? Math.max(11, H * 0.0066) : mid ? Math.max(6.5, H * 0.004) : Math.max(3.5, H * 0.002);
      ctx.fillStyle = major ? pal.accent : hexAlpha(pal.typeMain, lt ? 0.44 : 0.46);
      ctx.fillRect(tx, ruleY - th * 0.5, Math.max(1.1, H * 0.00062), th);
    }
    for (const frac of [0.06, 0.22, 0.382, 0.618, 0.78, 0.94]) {
      ctx.beginPath();
      ctx.arc(W * frac, ruleY, Math.max(2.5, H * 0.0016), 0, Math.PI * 2);
      ctx.fillStyle = pal.accent;
      ctx.fill();
    }
    ctx.fillStyle = pal.accent;
    ctx.fillRect(safeL, ruleY - ruleH * 2.5, Math.max(8, W * 0.012), ruleH * 5);

    const s2 = portrait ? size * 0.54 : H * 0.095;
    const y2 = ruleY + s2 * 1.04;
    setFont(`900 ${s2}px ${CANVAS_CJK_DISPLAY}`, `${-s2 * 0.02}px`, pal.typeMain);
    const wZh = ctx.measureText('算龛').width;
    setFont(`900 ${s2 * 1.12}px ${CANVAS_DISPLAY}`, `${-s2 * 0.03}px`);
    const wEn = ctx.measureText('RIG').width, gap = s2 * 0.18;
    const x2 = portrait ? (W - wZh - gap - wEn) / 2 : W * 0.138;
    setFont(`900 ${s2}px ${CANVAS_CJK_DISPLAY}`, `${-s2 * 0.02}px`, pal.typeMain);
    ctx.fillText('算龛', x2, y2);
    setFont(`900 ${s2 * 1.12}px ${CANVAS_DISPLAY}`, `${-s2 * 0.03}px`);
    ctx.lineWidth = Math.max(2, s2 * (lt ? 0.024 : 0.022));
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = pal.accent;
    ctx.strokeText('RIG', x2 + wZh + gap, y2);

    if (!portrait) {
      const ps = H * 0.017;
      setFont(`500 ${ps}px ${CANVAS_CJK}`, `${ps * 0.015}px`, pal.typeBody);
      thesisLines(20).slice(0, 6).forEach((line, i) => ctx.fillText(line, W * 0.142, y2 + ps * 2.1 + i * ps * 1.62));
      const vs = H * 0.0235, perCol = Math.floor((H * 0.34) / (vs * 1.16));
      setFont(`900 ${vs}px ${CANVAS_CJK_DISPLAY}`, '0px', pal.typeVertical);
      [...TAGLINE].forEach((ch, idx) => ctx.fillText(ch, safeL + Math.floor(idx / perCol) * vs * 1.24, ruleY + vs * 1.35 + (idx % perCol) * vs * 1.16));
    } else {
      const vs = H * 0.0155;
      setFont(`900 ${vs}px ${CANVAS_CJK_DISPLAY}`, '0px', pal.typeVertical);
      [...TAGLINE].forEach((ch, i) => ctx.fillText(ch, W * 0.045, H * 0.15 + i * vs * 1.2));
    }
    void hw;
    this.texture.anisotropy = this.maxAniso;
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.offFonts();
    cancelAnimationFrame(this.redrawRaf);
    this.texture.dispose();
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}
