import * as THREE from 'three';
import { ENTRIES, pad2, WORK_COUNT, type WorkEntry } from '../data';
import { PALETTE_BY_ID, type PaletteSpec } from '../palettes';
import { CANVAS_CJK, CANVAS_DISPLAY, CANVAS_MONO, canvasFontsReady } from './fonts';

const SLICE_VERT = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const SLICE_FRAG = `
uniform sampler2D uTexA,uTexB;
uniform float uAspA,uAspB,uScreenAsp,uProgress,uSeed,uStrength,uMono,uFlip,uTime,uGain;
uniform vec3 uTint,uFlashColor;
varying vec2 vUv;
float hash1(float n){ return fract(sin(n*91.3458+17.17)*47453.5453); }
vec2 coverUv(vec2 st,float asp){
  vec2 sc=asp>uScreenAsp?vec2(uScreenAsp/asp,1.0):vec2(1.0,asp/uScreenAsp);
  return (st-0.5)*sc+0.5;
}
void main(){
  vec2 st=vec2(mix(vUv.x,1.0-vUv.x,uFlip),vUv.y);
  float pulse=sin(3.14159265*uProgress);
  float band=floor(st.y*14.0);
  float tear=(hash1(band+uSeed)-0.5)*0.42*pulse*uStrength;
  float fine=(hash1(floor(st.y*61.0)+uSeed*3.1)-0.5)*0.05*pulse*uStrength;
  float split=0.012*pulse*uStrength;
  vec2 ca=coverUv(vec2(fract(st.x+tear+fine),st.y),uAspA);
  vec2 cb=coverUv(vec2(fract(st.x-tear*0.6+fine),st.y),uAspB);
  vec3 cA=vec3(texture2D(uTexA,ca+vec2(split,0.0)).r,texture2D(uTexA,ca).g,texture2D(uTexA,ca-vec2(split,0.0)).b);
  vec3 cB=vec3(texture2D(uTexB,cb+vec2(split,0.0)).r,texture2D(uTexB,cb).g,texture2D(uTexB,cb-vec2(split,0.0)).b);
  vec3 col=mix(cA,cB,smoothstep(0.18,0.82,uProgress));
  col=mix(col,uFlashColor,step(0.82,hash1(band*1.7+uSeed))*pulse*0.35*uStrength);
  col=mix(col,vec3(dot(col,vec3(0.299,0.587,0.114)))*uTint,uMono);
  vec2 edge=abs(vUv-0.5)*2.0;
  col*=(0.94+0.06*sin(vUv.y*900.0))*(1.0-0.38*pow(max(edge.x,edge.y),4.0))*uGain;
  gl_FragColor=vec4(col,1.0);
  #include <colorspace_fragment>
}`;

export interface SliceMaterial extends THREE.ShaderMaterial {
  uniforms: Record<'uTexA' | 'uTexB', { value: THREE.Texture }> &
    Record<'uAspA' | 'uAspB' | 'uScreenAsp' | 'uProgress' | 'uSeed' | 'uStrength' | 'uMono' | 'uFlip' | 'uTime' | 'uGain', { value: number }> &
    Record<'uTint' | 'uFlashColor', { value: THREE.Color }>;
}

const makeSliceMat = (ph: THREE.Texture, asp: number, mono: number, flip: number) =>
  new THREE.ShaderMaterial({
    uniforms: {
      uTexA: { value: ph }, uTexB: { value: ph }, uAspA: { value: 16 / 9 }, uAspB: { value: 16 / 9 },
      uScreenAsp: { value: asp }, uProgress: { value: 1 }, uSeed: { value: 0 }, uStrength: { value: 1 },
      uMono: { value: mono }, uFlip: { value: flip }, uTime: { value: 0 }, uGain: { value: 1.08 },
      uTint: { value: new THREE.Color(0.92, 0.94, 0.98) }, uFlashColor: { value: new THREE.Color('#1638D6') },
    },
    vertexShader: SLICE_VERT,
    fragmentShader: SLICE_FRAG,
    side: THREE.DoubleSide,
    toneMapped: false,
  }) as SliceMaterial;

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      out.push(line);
      line = ch;
    } else line += ch;
  }
  if (line) out.push(line);
  return out;
}

export function drawWorkPlate(entry: WorkEntry, palette: PaletteSpec = PALETTE_BY_ID.cobalt): HTMLCanvasElement {
  const { work, narrative, toolLabels } = entry;
  const W = 1600;
  const H = 900;
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const lt = palette.mode === 'light';
  const strandCol = palette.strands[narrative.strand.id] ?? palette.accent;
  const grd = ctx.createLinearGradient(0, 0, W, H);
  grd.addColorStop(0, lt ? '#FAFBFC' : palette.skyTop);
  grd.addColorStop(1, lt ? '#EAEEF6' : palette.surface);
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.strokeStyle = lt ? 'rgba(22,56,214,0.08)' : palette.latticeLine;
  ctx.globalAlpha = lt ? 1 : 0.24;
  for (let x = 0; x <= W; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 80) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.restore();

  ctx.fillStyle = strandCol;
  ctx.fillRect(80, 80, 14, 140);
  const c2 = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  const sp = (v: string) => { if ('letterSpacing' in c2) c2.letterSpacing = v; };

  ctx.fillStyle = palette.textMuted;
  ctx.font = `500 26px ${CANVAS_MONO}`;
  sp('3.6px');
  ctx.fillText(`ETCHED PLATE · ${pad2(entry.index + 1)} / ${WORK_COUNT} · ${work.date}`, 120, 108);
  ctx.fillText(work.med.toUpperCase(), 120, 148);

  const ts = work.title.length > 14 ? 104 : 140;
  ctx.fillStyle = lt ? '#0E1117' : palette.text;
  ctx.font = `900 ${ts}px ${CANVAS_DISPLAY}`;
  sp(`${-ts * 0.03}px`);
  const tLines = wrapText(ctx, work.title, W - 240).slice(0, 2);
  tLines.forEach((l, i) => ctx.fillText(l, 120, 320 + i * 124));
  const after = 320 + tLines.length * 124;

  sp('0px');
  ctx.fillStyle = palette.accent;
  ctx.font = `700 40px ${CANVAS_CJK}`;
  ctx.fillText(narrative.note.causalArrow, 120, after + 10);

  const body = work.sta ?? work.see ?? work.ins ?? narrative.note.seedQuote ?? '';
  if (body) {
    ctx.fillStyle = lt ? 'rgba(14,17,23,0.84)' : palette.textBody;
    ctx.font = `400 30px ${CANVAS_CJK}`;
    sp('0.45px');
    wrapText(ctx, body, W - 260).slice(0, 4).forEach((l, i) => ctx.fillText(l, 120, after + 80 + i * 50));
  }
  const metaLine = [...work.meta.map(([k, v]) => `${k} ${v}`), ...toolLabels].join('  ·  ');
  if (metaLine) {
    ctx.fillStyle = palette.textMuted;
    ctx.font = `500 22px ${CANVAS_MONO}`;
    sp('1.5px');
    wrapText(ctx, metaLine, W - 240).slice(0, 2).forEach((l, i) => ctx.fillText(l, 120, H - 110 + i * 32));
  }
  ctx.save();
  ctx.fillStyle = strandCol;
  ctx.font = `700 22px ${CANVAS_MONO}`;
  ctx.textAlign = 'right';
  sp('3.2px');
  ctx.fillText(narrative.strand.enName.toUpperCase(), W - 80, 108);
  ctx.restore();
  return canvas;
}

export class WorkTextures {
  private loader = new THREE.TextureLoader();
  private cache = new Map<number, THREE.Texture>();
  private pending = new Map<number, Promise<THREE.Texture>>();
  private plates = new Set<number>();
  private palette: PaletteSpec;
  private gen = 0;
  private disposed = false;
  readonly placeholder: THREE.Texture;

  constructor(private maxAniso: number, initial: PaletteSpec = PALETTE_BY_ID.cobalt) {
    this.palette = initial;
    const c = new THREE.Color(initial.skyHorizon);
    const t = new THREE.DataTexture(new Uint8Array([c.r * 255, c.g * 255, c.b * 255, 255]), 1, 1, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    this.placeholder = t;
  }

  aspectOf(tex: THREE.Texture) {
    const img = tex.image as { width?: number; height?: number; videoWidth?: number; videoHeight?: number } | undefined;
    return (img?.videoWidth || img?.width || 16) / (img?.videoHeight || img?.height || 9);
  }

  isPlate(i: number) {
    return this.plates.has(i) || !ENTRIES[i]?.media.cover;
  }

  invalidatePlates(palette: PaletteSpec) {
    this.palette = palette;
    this.gen += 1;
    const disposed = new Set<THREE.Texture>();
    for (const idx of this.plates) {
      const tex = this.cache.get(idx);
      if (tex) { disposed.add(tex); tex.dispose(); }
      this.cache.delete(idx);
      this.pending.delete(idx);
    }
    this.plates.clear();
    return disposed;
  }

  get(index: number, palette: PaletteSpec = this.palette): Promise<THREE.Texture> {
    if (this.cache.has(index)) return Promise.resolve(this.cache.get(index)!);
    if (this.pending.has(index)) return this.pending.get(index)!;
    const entry = ENTRIES[index];
    const gen = this.gen;
    const prom = new Promise<THREE.Texture>((resolve) => {
      const finish = (tex: THREE.Texture, isPl: boolean) => {
        if (this.disposed) { tex.dispose(); return resolve(this.placeholder); }
        if (isPl && gen !== this.gen) { tex.dispose(); this.pending.delete(index); return resolve(this.get(index, this.palette)); }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = this.maxAniso;
        tex.needsUpdate = true;
        if (isPl) this.plates.add(index);
        this.cache.set(index, tex);
        this.pending.delete(index);
        resolve(tex);
      };
      const plate = () => void canvasFontsReady().then(() => finish(new THREE.CanvasTexture(drawWorkPlate(entry, palette)), true));
      if (!entry.media.cover) plate();
      else this.loader.load(entry.media.cover, (t) => finish(t, false), undefined, plate);
    });
    this.pending.set(index, prom);
    return prom;
  }

  dispose() {
    this.disposed = true;
    this.cache.forEach((t) => t.dispose());
    this.cache.clear();
    this.plates.clear();
    this.placeholder.dispose();
  }
}

export interface ScreenWall {
  group: THREE.Group;
  mainMat: SliceMaterial;
  wingLMat: SliceMaterial;
  wingRMat: SliceMaterial;
  center: THREE.Vector3;
  normal: THREE.Vector3;
  pickables: THREE.Mesh[];
  dispose: () => void;
}

export function buildScreenWall(ph: THREE.Texture, frameMat: THREE.Material, edgeMat: THREE.Material, darkMat: THREE.Material): ScreenWall {
  const geos: THREE.BufferGeometry[] = [];
  const tg = <T extends THREE.BufferGeometry>(g: T) => (geos.push(g), g);
  const group = new THREE.Group();
  const R = 11, H = 5.0, L = 0.82;
  const mainMat = makeSliceMat(ph, (R * L) / H, 0, 1);
  const main = new THREE.Mesh(tg(new THREE.CylinderGeometry(R, R, H, 64, 1, true, Math.PI - L / 2, L)).translate(0, 0, R), mainMat);
  main.userData.anchor = 'screen';
  const shell = new THREE.Mesh(tg(new THREE.CylinderGeometry(R + 0.16, R + 0.16, H + 0.42, 64, 1, true, Math.PI - (L + 0.05) / 2, L + 0.05)).translate(0, 0, R), frameMat);
  shell.castShadow = true;
  group.add(main, shell);

  const arcTube = (rad: number, y: number, r: number, seg: number) => {
    const pts = Array.from({ length: 49 }, (_, i) => {
      const th = Math.PI - (L + 0.04) / 2 + ((L + 0.04) * i) / 48;
      return new THREE.Vector3(Math.sin(th) * rad, y, Math.cos(th) * rad + R);
    });
    return tg(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, r, seg));
  };
  for (const y of [H / 2 + 0.1, -H / 2 - 0.1]) {
    group.add(new THREE.Mesh(arcTube(R - 0.04, y, 0.11, 6), darkMat));
    group.add(new THREE.Mesh(arcTube(R - 0.16, y + (y > 0 ? -0.06 : 0.06), 0.018, 4), edgeMat));
  }
  for (const side of [-1, 1]) {
    const th = Math.PI + (side * (L + 0.04)) / 2;
    const post = new THREE.Mesh(tg(new THREE.BoxGeometry(0.24, H + 0.5, 0.3)), darkMat);
    post.position.set(Math.sin(th) * (R - 0.04), 0, Math.cos(th) * (R - 0.04) + R);
    post.rotation.y = th;
    group.add(post);
  }
  const pole = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.16, 0.2, 4.6, 10)), darkMat);
  pole.position.set(0, -H / 2 - 2.3, 0.4);
  const poleEdge = new THREE.Mesh(tg(new THREE.BoxGeometry(0.04, 4.4, 0.04)), edgeMat);
  poleEdge.position.set(0, -H / 2 - 2.3, 0.62);
  group.add(pole, poleEdge);

  const wingLMat = makeSliceMat(ph, 4.2 / 2.36, 0, 0);
  const wingRMat = makeSliceMat(ph, 4.2 / 2.36, 1, 0);
  wingLMat.uniforms.uGain.value = 0.82;
  wingRMat.uniforms.uGain.value = 0.9;
  const wGeo = tg(new THREE.PlaneGeometry(4.2, 2.36));
  const wfGeo = tg(new THREE.BoxGeometry(4.44, 2.6, 0.12));
  const lipGeo = tg(new THREE.BoxGeometry(4.44, 0.03, 0.03));
  for (const [mat, x, y, z, ry, rz] of [[wingLMat, -6.4, 1.2, 1.6, 0.62, 0.03], [wingRMat, 6.1, -1.55, 1.9, -0.7, -0.05]] as [SliceMaterial, number, number, number, number, number][]) {
    const h = new THREE.Group();
    h.position.set(x, y, z);
    h.rotation.set(0, ry, rz);
    const f = new THREE.Mesh(wfGeo, darkMat);
    f.position.z = -0.08;
    f.castShadow = true;
    const lip = new THREE.Mesh(lipGeo, edgeMat);
    lip.position.set(0, -1.3, 0.02);
    h.add(f, new THREE.Mesh(wGeo, mat), lip);
    group.add(h);
  }

  group.position.set(9.8, 0.95, -9.8);
  group.rotation.y = -0.3;
  group.updateMatrixWorld(true);
  return {
    group, mainMat, wingLMat, wingRMat,
    center: new THREE.Vector3().applyMatrix4(group.matrixWorld),
    normal: new THREE.Vector3(0, 0, 1).transformDirection(group.matrixWorld).normalize(),
    pickables: [main],
    dispose: () => {
      geos.forEach((g) => g.dispose());
      [mainMat, wingLMat, wingRMat].forEach((m) => m.dispose());
    },
  };
}
