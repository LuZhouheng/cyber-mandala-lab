import * as THREE from 'three';
import { PALETTE_BY_ID, type PaletteSpec } from '../palettes';
import type { ShotId, ViewId } from './Stage';

const PT_VERT = `
attribute float aSize, aTone, aPhase, aAlpha;
uniform float uTime, uReduced, uPixelRatio;
uniform vec2 uParallax;
varying float vTone, vAlpha;
void main() {
  vTone = aTone;
  vAlpha = aAlpha;
  vec3 pos = position;
  float amp = (1.0 - uReduced) * 0.036;
  pos.y += sin(uTime * 0.45 + aPhase) * amp;
  pos.x += cos(uTime * 0.34 + aPhase * 1.37) * amp * 0.72;
  float depthFactor = clamp((pos.z + 4.0) * 0.085, -0.45, 0.95);
  pos.x += uParallax.x * depthFactor * 0.42;
  pos.y += uParallax.y * depthFactor * 0.24;
  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPos;
  gl_PointSize = clamp(aSize * uPixelRatio * (16.0 / max(-mvPos.z, 2.5)), 0.75 * uPixelRatio, 1.75 * uPixelRatio);
}`;

const PT_FRAG = `
uniform vec3 uPrimary, uAccent;
uniform float uOpacity;
varying float vTone, vAlpha;
void main() {
  float dist = length(gl_PointCoord - vec2(0.5));
  float disc = 1.0 - smoothstep(0.22, 0.50, dist);
  if (disc < 0.01) discard;
  vec3 col = mix(uPrimary, uAccent, vTone);
  gl_FragColor = vec4(col, disc * vAlpha * uOpacity);
  #include <colorspace_fragment>
}`;

const VEIL_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const VEIL_FRAG = `
uniform vec3 uSolid, uSolidBevel, uFill, uEdge, uAccent;
uniform float uOpacity, uFillAlpha;
varying vec2 vUv;
void main() {
  vec2 sizeM = vec2(7.0, 4.0);
  vec2 posM = vUv * sizeM;
  float cornerCut = (sizeM.x - posM.x) + (sizeM.y - posM.y);
  if (cornerCut < 0.78) discard;
  float cutBorder = 1.0 - smoothstep(0.78, 0.805, cornerCut);
  vec2 edge = min(vUv, vec2(1.0) - vUv) * sizeM;
  float minEdge = min(edge.x, edge.y);
  float border = max(1.0 - smoothstep(0.008, 0.019, minEdge), cutBorder);

  // Two-zone architectural seam: lower-left solid matte obsidian/mineral wedge + upper-right frosted shear glass
  float splitVal = vUv.x * 0.88 + vUv.y * 0.72;
  float solidMask = 1.0 - smoothstep(0.84, 0.852, splitVal);
  float seamLine = 1.0 - smoothstep(0.0, 0.014, abs(splitVal - 0.846));

  vec2 inset = abs(edge - vec2(0.18));
  float innerCorner = step(edge.x, 0.44) * step(edge.y, 0.44) * (1.0 - smoothstep(0.004, 0.013, min(inset.x, inset.y)));
  float vernierBar = step(edge.y, 0.14) * step(0.45, vUv.x) * step(vUv.x, 0.92) * step(0.84, fract(vUv.x * 54.0));

  float sheen = smoothstep(0.0, 1.0, vUv.x * 0.65 + vUv.y * 0.55);
  vec3 solidCol = mix(uSolid, uSolidBevel, smoothstep(0.18, 0.76, splitVal) * 0.55) + uAccent * seamLine * 0.48;
  float glassFillA = (uFillAlpha + sheen * 0.07) * (1.0 - border * 0.35);
  float lineA = max(max(border * 0.88, innerCorner * 0.72), max(seamLine * 0.92, vernierBar * 0.62));
  vec3 glassCol = mix(uFill, mix(uEdge, uAccent, clamp(innerCorner * 0.85 + seamLine + vUv.x * 0.3, 0.0, 1.0)), clamp(lineA * 1.25, 0.0, 1.0));

  vec3 col = mix(glassCol, solidCol, solidMask);
  float outA = mix(max(glassFillA, lineA), 0.96, solidMask) * uOpacity;
  if (outA < 0.004) discard;
  gl_FragColor = vec4(col, outA);
  #include <colorspace_fragment>
}`;

export interface GraphicField {
  group: THREE.Group;
  counts: { microPoints: number; hairlineSegments: number; drawCalls: number };
  setPalette: (spec: PaletteSpec) => void;
  setPixelRatio: (pr: number) => void;
  update: (view: ViewId, shot: ShotId, elapsed: number, reduced: boolean, parallax: THREE.Vector2, portrait?: boolean) => void;
  dispose: () => void;
}

interface ArcDef {
  center: [number, number, number];
  radius: number;
  rot: [number, number, number];
  start: number;
  end: number;
  segs: number;
  dashed?: boolean;
  accent?: boolean;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildGraphicField(initial: PaletteSpec = PALETTE_BY_ID.cobalt, pixelRatio = 1): GraphicField {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const tg = <T extends THREE.BufferGeometry>(g: T) => (geos.push(g), g);
  const tm = <T extends THREE.Material>(m: T) => (mats.push(m), m);
  const rand = mulberry32(8112026);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-6, rand()))) * Math.cos(Math.PI * 2 * rand());

  const arcDefs: ArcDef[] = [
    { center: [-3.8, 1.4, -2.6], radius: 8.4, rot: [0.08, -0.14, 0.05], start: -1.15, end: 1.55, segs: 220 },
    { center: [6.8, 5.2, -5.2], radius: 13.8, rot: [-0.06, 0.12, -0.04], start: 2.05, end: 4.35, segs: 220 },
    { center: [-9.5, -7.8, -8.5], radius: 20.5, rot: [0.04, 0.08, 0.02], start: 0.12, end: 1.48, segs: 220 },
    { center: [5.4, -2.8, 3.8], radius: 6.2, rot: [-0.05, -0.1, 0.04], start: 1.45, end: 3.35, segs: 160, dashed: true, accent: true },
  ];

  const arcPoint = (arc: ArcDef, ang: number, radOff = 0, zOff = 0) => {
    const r = arc.radius + radOff;
    const p = new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, zOff);
    p.applyEuler(new THREE.Euler(arc.rot[0], arc.rot[1], arc.rot[2], 'XYZ'));
    return p.add(new THREE.Vector3(arc.center[0], arc.center[1], arc.center[2]));
  };

  /* ── 1. 3-Tier Ultra-Fine 1px Structural Line Hierarchy (3 Draw Calls, >= 2,100 segments) ── */
  const tier1Pts: number[] = []; // Whisper spider-silk grid (0.14–0.22 alpha)
  const tier2Pts: number[] = []; // Precision engineering sub-ticks (0.38–0.52 alpha)
  const tier3Pts: number[] = []; // Surgical accent master vectors (EXACTLY 4 vectors at 0.78–0.92 alpha)
  const pushSeg = (dst: number[], a: THREE.Vector3, b: THREE.Vector3) => dst.push(a.x, a.y, a.z, b.x, b.y, b.z);
  const pushLine = (dst: number[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => dst.push(x0, y0, z0, x1, y1, z1);
  const pushCross = (dst: number[], x: number, y: number, z: number, r: number) => {
    pushLine(dst, x - r, y, z, x + r, y, z);
    pushLine(dst, x, y - r, z, x, y + r, z);
  };
  const pushCrop = (dst: number[], x: number, y: number, z: number, s: number, sx: number, sy: number) => {
    pushLine(dst, x, y, z, x + sx * s, y, z);
    pushLine(dst, x, y, z, x, y + sy * s, z);
  };

  // Tier 1: 4 eccentric sweeping arcs + parallel echo threads; Tier 2: arc radial calibration ticks
  arcDefs.forEach((arc, ai) => {
    for (let i = 0; i < arc.segs; i += 1) {
      if (arc.dashed && i % 2 === 1) continue;
      const a0 = arc.start + ((arc.end - arc.start) * i) / arc.segs;
      const a1 = arc.start + ((arc.end - arc.start) * (i + 1)) / arc.segs;
      pushSeg(tier1Pts, arcPoint(arc, a0), arcPoint(arc, a1));
      if (ai < 2 && i % 3 === 0) {
        pushSeg(tier1Pts, arcPoint(arc, a0, ai === 0 ? 0.18 : -0.24), arcPoint(arc, a1, ai === 0 ? 0.18 : -0.24));
      }
      if (i % 3 === 0) {
        const len = i % 15 === 0 ? 0.24 : i % 6 === 0 ? 0.13 : 0.065;
        pushSeg(i % 6 === 0 ? tier2Pts : tier1Pts, arcPoint(arc, a0, 0), arcPoint(arc, a0, len));
      }
    }
  });

  // Tier 1: Infinite-bleed perspective diagonals + horizontal slab construction hairlines (zero vertical bars)
  const sightDefs: [number, number, number, number, number][] = [
    [-19, 0.2, 2.3, -3.1, 46], [-19, 0.38, 2.15, -3.1, 46],
    [61.8, -1.2, 1.8, -2.8, 48], [61.8, 2.4, 3.1, -4.4, 48],
    [-7, 0.0, 5.8, -1.9, 50], [-7, 0.0, -0.4, -3.6, 50],
    [34, 1.4, 2.6, -2.4, 48], [34, -2.1, 0.8, 2.8, 42],
    [-19, 2.6, 4.9, 3.1, 40], [-7, -1.8, 3.5, 3.4, 44],
    [61.8, 3.8, 1.2, -6.2, 52], [-34, -0.8, 4.1, -5.0, 48],
    [0, -12.2, 7.6, -6.45, 28], [0, -12.2, -2.1, -6.45, 28],
  ];
  for (const [deg, cx, cy, cz, len] of sightDefs) {
    const rad = (deg * Math.PI) / 180;
    const dx = Math.cos(rad) * (len * 0.5), dy = Math.sin(rad) * (len * 0.5);
    pushLine(tier1Pts, cx - dx, cy - dy, cz, cx + dx, cy + dy, cz);
  }

  // Tier 1: Dashed horizontal datum threads across full frame (zero vertical plumb columns)
  for (const [y, z] of [[-2.28, -2.2], [0.35, -3.2], [2.1, -2.6], [4.78, -1.8], [5.8, -0.64], [7.25, -4.2]] as [number, number][]) {
    for (let i = 0; i < 48; i += 1) {
      const x0 = -16.8 + i * 0.72;
      pushLine(tier1Pts, x0, y, z, x0 + 0.34, y, z);
    }
  }

  // Tier 1: 84 ultra-fine 1px registration crosshairs (+) & 28 corner crop brackets
  for (let i = 0; i < 84; i += 1) {
    let p: THREE.Vector3;
    if (i < 48) {
      const arc = arcDefs[i % arcDefs.length];
      const u = (i * 0.6180339) % 1;
      p = arcPoint(arc, arc.start + (arc.end - arc.start) * u, ((i % 3) - 1) * 0.16);
    } else if (i < 66) {
      const band = i % 3;
      const u = ((i - 48) + 0.5) / 18;
      if (band === 0) {
        p = new THREE.Vector3(-17.8 + u * 11.8, 2.35 + (rand() - 0.5) * 0.35, -6.44);
      } else if (band === 1) {
        p = new THREE.Vector3(6.4 + u * 14.5, 4.78 + (rand() - 0.5) * 0.35, -12.46);
      } else {
        p = new THREE.Vector3(-12.2 + u * 25.0, -2.8 + u * 12.2 + (rand() - 0.5) * 0.4, -2.1);
      }
    } else {
      const fg = i >= 74;
      p = new THREE.Vector3((rand() - 0.5) * (fg ? 11.5 : 15.5), -2.2 + rand() * 9.8, fg ? 2.5 + rand() * 2.2 : -5.5 + rand() * 4.5);
    }
    const r = 0.068 + (i % 4) * 0.016;
    pushCross(i % 4 === 0 ? tier2Pts : tier1Pts, p.x, p.y, p.z, r);
    if (i < 28) {
      const s = 0.135;
      const sx = i % 2 === 0 ? 1 : -1;
      const sy = i % 4 < 2 ? 1 : -1;
      pushCrop(i % 3 === 0 ? tier2Pts : tier1Pts, p.x + sx * 0.11, p.y + sy * 0.11, p.z, s, -sx, -sy);
    }
  }

  // Tier 2: Cyber-Lotus radial angular degree sub-ticks (180 divisions) + 8 halo tangents
  for (let i = 0; i < 180; i += 1) {
    const ang = (i / 180) * Math.PI * 2;
    const maj = i % 15 === 0, mid = i % 5 === 0;
    const r0 = 1.66, r1 = r0 + (maj ? 0.34 : mid ? 0.2 : 0.1);
    pushLine(tier2Pts, Math.cos(ang) * r0, 5.8 + Math.sin(ang) * r0, -0.62, Math.cos(ang) * r1, 5.8 + Math.sin(ang) * r1, -0.62);
  }
  for (const deg of [-32, -14, 18, 42, 148, 166, 198, 222]) {
    const rad = (deg * Math.PI) / 180;
    const tx = Math.cos(rad) * 1.5, ty = 5.8 + Math.sin(rad) * 1.5;
    const dx = -Math.sin(rad) * 20, dy = Math.cos(rad) * 20;
    pushLine(tier2Pts, tx - dx * 0.32, ty - dy * 0.32, -0.62, tx + dx, ty + dy, -0.62);
  }

  // Tier 2: Horizontal millimeter caliper ticks along slab reveal datums & horizon axis
  for (let i = 0; i < 90; i += 1) {
    const x = -18.5 + (i / 89) * 12.6;
    const h = i % 10 === 0 ? 0.34 : i % 5 === 0 ? 0.2 : 0.1;
    pushLine(tier2Pts, x, 2.35, -6.45, x, 2.35 - h, -6.45);
  }
  for (let i = 0; i < 70; i += 1) {
    const x = -18.5 + (i / 69) * 12.6;
    const h = i % 10 === 0 ? 0.3 : i % 5 === 0 ? 0.18 : 0.09;
    pushLine(tier2Pts, x, 5.8, -6.45, x, 5.8 + h, -6.45);
  }
  for (let i = 0; i < 90; i += 1) {
    const x = 6.05 + (i / 89) * 16.2;
    const h = i % 10 === 0 ? 0.36 : i % 5 === 0 ? 0.22 : 0.11;
    pushLine(tier2Pts, x, 4.78, -12.47, x, 4.78 - h, -12.47);
  }
  for (let i = 0; i < 120; i += 1) {
    const x = -15.2 + (i / 119) * 31.2;
    const h = i % 10 === 0 ? 0.26 : i % 5 === 0 ? 0.15 : 0.08;
    pushLine(tier2Pts, x, 0.35, -2.4, x, 0.35 - h, -2.4);
  }

  // Floor architectural concentric radial compass hairlines at y = -2.89 (0 extra draw calls)
  const floorY = -2.89;
  const compassRadii = [2.4, 3.8, 5.4];
  const ringSegs = 72;
  for (const r of compassRadii) {
    for (let i = 0; i < ringSegs; i += 1) {
      const a0 = (i / ringSegs) * Math.PI * 2;
      const a1 = ((i + 1) / ringSegs) * Math.PI * 2;
      pushLine(tier1Pts, Math.cos(a0) * r, floorY, Math.sin(a0) * r, Math.cos(a1) * r, floorY, Math.sin(a1) * r);
    }
  }
  for (let deg = 0; deg < 360; deg += 15) {
    const a = (deg * Math.PI) / 180;
    const ca = Math.cos(a), sa = Math.sin(a);
    const maj = deg % 45 === 0;
    for (const r of compassRadii) {
      const half = maj ? 0.18 : 0.095;
      pushLine(tier2Pts, ca * (r - half), floorY, sa * (r - half), ca * (r + half), floorY, sa * (r + half));
    }
    if (maj) pushLine(tier1Pts, ca * 2.4, floorY, sa * 2.4, ca * 5.4, floorY, sa * 5.4);
  }

  // Tier 3: EXACTLY 4 surgical palette-accent master sighting vectors (zero vertical center bar)
  pushLine(tier3Pts, -1.2, 5.4, -0.56, 15.2, 10.7, -0.56);     // 1. Cyber-Lotus crown master ray
  pushLine(tier3Pts, -15.2, 2.35, -2.55, 3.6, 2.35, -2.55);    // 2. AI Conduit origin -> Left Slab datum
  pushLine(tier3Pts, -13.5, -3.4, -2.1, 14.8, 10.2, -2.1);     // 3. Sweeping diagonal golden-ratio master vector
  pushLine(tier3Pts, -15.5, 0.35, -2.4, 16.5, 0.35, -2.4);     // 4. Slab-to-Slab monumental horizon balance

  const tier1Mat = tm(new THREE.LineBasicMaterial({ color: initial.totemSteel, transparent: true, opacity: 0.18, depthWrite: false, toneMapped: false }));
  const tier2Mat = tm(new THREE.LineBasicMaterial({ color: initial.totemSteel, transparent: true, opacity: 0.44, depthWrite: false, toneMapped: false }));
  const tier3Mat = tm(new THREE.LineBasicMaterial({ color: initial.accent, transparent: true, opacity: 0.86, depthWrite: false, toneMapped: false }));
  const tier1Lines = new THREE.LineSegments(tg(new THREE.BufferGeometry()).setAttribute('position', new THREE.Float32BufferAttribute(tier1Pts, 3)), tier1Mat);
  const tier2Lines = new THREE.LineSegments(tg(new THREE.BufferGeometry()).setAttribute('position', new THREE.Float32BufferAttribute(tier2Pts, 3)), tier2Mat);
  const tier3Lines = new THREE.LineSegments(tg(new THREE.BufferGeometry()).setAttribute('position', new THREE.Float32BufferAttribute(tier3Pts, 3)), tier3Mat);
  tier1Lines.renderOrder = tier2Lines.renderOrder = tier3Lines.renderOrder = 3;

  /* ── 2. Needle-Fine 0.75–1.75px Circular SDF Micro-Dots (1 Draw Call, 6,400 pts) ── */
  const PT_COUNT = 6400;
  const ptPos = new Float32Array(PT_COUNT * 3);
  const ptSize = new Float32Array(PT_COUNT);
  const ptTone = new Float32Array(PT_COUNT);
  const ptPhase = new Float32Array(PT_COUNT);
  const ptAlpha = new Float32Array(PT_COUNT);

  const setPt = (i: number, x: number, y: number, z: number, tone: number, alpha: number) => {
    ptPos[i * 3] = x; ptPos[i * 3 + 1] = y; ptPos[i * 3 + 2] = z;
    // Skew ~75% into 0.75–1.15px needle dust and ~25% into 1.25–1.75px calibration studs
    ptSize[i] = rand() < 0.75 ? 0.75 + rand() * 0.4 : 1.25 + rand() * 0.5;
    ptTone[i] = tone;
    ptPhase[i] = rand() * Math.PI * 2;
    ptAlpha[i] = alpha;
  };

  for (let i = 0; i < PT_COUNT; i += 1) {
    const tone = rand() < 0.24 ? 1 : 0;
    if (i < 1920) {
      // 30%: Tight logarithmic bands tracing the 4 eccentric orbit tangents
      const arc = arcDefs[i % arcDefs.length];
      const u = Math.pow(rand(), 0.94);
      const ang = arc.start + (arc.end - arc.start) * u;
      const side = rand() < 0.5 ? -1 : 1;
      const spread = side * (0.02 + Math.pow(rand(), 2.2) * 0.65);
      const p = arcPoint(arc, ang, spread, gauss() * 0.18);
      setPt(i, p.x, p.y, p.z, tone, 0.42 + rand() * 0.52);
    } else if (i < 3328) {
      // 22%: Logarithmic ring hugging the Cyber-Lotus crown halo (calm interior void)
      const a = rand() * Math.PI * 2;
      const r = 1.48 + Math.pow(rand(), 1.9) * 1.65;
      const x = Math.cos(a) * r + 0.18;
      const y = 5.8 + Math.sin(a) * r * 0.84;
      const z = -1.1 + gauss() * 1.1;
      setPt(i, x, y, z, tone, 0.4 + rand() * 0.54);
    } else if (i < 4480) {
      // 18%: Buried 2018–2022 AI conduit seam hugging the central spine
      const side = rand() < 0.5 ? -1 : 1;
      const x = 0.08 + side * Math.pow(rand(), 2.1) * 1.65;
      const y = -0.3 + rand() * 4.7;
      const z = -0.7 + gauss() * 0.95;
      setPt(i, x, y, z, tone, 0.38 + rand() * 0.52);
    } else if (i < 5632) {
      // 18%: Logarithmic density bands hugging horizontal slab reveal bands & sweeping diagonal vector
      const band = i % 4;
      const sign = rand() < 0.5 ? -1 : 1;
      if (band === 0) {
        const x = -18.4 + rand() * 12.6;
        const y = 2.35 + sign * Math.pow(rand(), 2.3) * 0.9;
        setPt(i, x, y, -6.4 + gauss() * 0.35, tone, 0.4 + rand() * 0.54);
      } else if (band === 1) {
        const x = -18.4 + rand() * 12.6;
        const y = 5.8 + sign * Math.pow(rand(), 2.3) * 0.85;
        setPt(i, x, y, -6.4 + gauss() * 0.35, tone, 0.38 + rand() * 0.52);
      } else if (band === 2) {
        const x = 6.0 + rand() * 16.0;
        const y = 4.78 + sign * Math.pow(rand(), 2.3) * 0.95;
        setPt(i, x, y, -12.4 + gauss() * 0.45, tone, 0.38 + rand() * 0.52);
      } else {
        const u = rand();
        const x = -13.5 + u * 28.3;
        const y = -3.4 + u * 13.6 + sign * Math.pow(rand(), 2.2) * 0.85;
        setPt(i, x, y, -2.1 + gauss() * 0.4, tone, 0.4 + rand() * 0.52);
      }
    } else {
      // 12%: Crisp foreground parallax coordinate dust (keep upper-left editorial corner calm)
      let x = (rand() - 0.46) * 14.0;
      const y = -3.0 + rand() * 10.0;
      if (x < -2.4 && y > 4.4) x += 5.8;
      setPt(i, x, y, 2.2 + rand() * 2.8, tone, 0.36 + rand() * 0.48);
    }
  }

  const ptGeo = tg(new THREE.BufferGeometry());
  ptGeo.setAttribute('position', new THREE.BufferAttribute(ptPos, 3));
  ptGeo.setAttribute('aSize', new THREE.BufferAttribute(ptSize, 1));
  ptGeo.setAttribute('aTone', new THREE.BufferAttribute(ptTone, 1));
  ptGeo.setAttribute('aPhase', new THREE.BufferAttribute(ptPhase, 1));
  ptGeo.setAttribute('aAlpha', new THREE.BufferAttribute(ptAlpha, 1));

  const ptMat = tm(new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReduced: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uParallax: { value: new THREE.Vector2() },
      uPrimary: { value: new THREE.Color(initial.totemSteel) },
      uAccent: { value: new THREE.Color(initial.accent) },
      uOpacity: { value: 0.9 },
    },
    vertexShader: PT_VERT,
    fragmentShader: PT_FRAG,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  }));
  const microPoints = new THREE.Points(ptGeo, ptMat);
  microPoints.frustumCulled = false;
  microPoints.renderOrder = 4;

  /* ── 3. Ultra-Slim 0.0024m × 0.018m Vernier Needles (1 Draw Call, 1,600 inst) ── */
  const VERNIER_COUNT = 1600;
  const vernierGeo = tg(new THREE.BoxGeometry(0.0024, 0.018, 0.0024));
  const vernierMat = tm(new THREE.MeshBasicMaterial({ color: initial.accent, transparent: true, opacity: 0.76, depthWrite: false, toneMapped: false }));
  const vernierMesh = new THREE.InstancedMesh(vernierGeo, vernierMat, VERNIER_COUNT);
  const m4 = new THREE.Matrix4(), qv = new THREE.Quaternion(), sv = new THREE.Vector3(), upV = new THREE.Vector3(0, 1, 0), dirV = new THREE.Vector3();
  const ARC_VERNIER = 1360;
  for (let i = 0; i < VERNIER_COUNT; i += 1) {
    if (i < ARC_VERNIER) {
      const arc = arcDefs[i % arcDefs.length];
      const localIdx = Math.floor(i / arcDefs.length);
      const totalPerArc = Math.ceil(ARC_VERNIER / arcDefs.length);
      const ang = arc.start + ((arc.end - arc.start) * localIdx) / Math.max(1, totalPerArc - 1);
      const p0 = arcPoint(arc, ang, 0);
      const p1 = arcPoint(arc, ang, 0.08);
      dirV.subVectors(p1, p0).normalize();
      qv.setFromUnitVectors(upV, dirV);
      sv.set(1, localIdx % 15 === 0 ? 2.4 : localIdx % 5 === 0 ? 1.5 : 0.88, 1);
      m4.compose(p0, qv, sv);
    } else if (i < 1500) {
      const k = i - ARC_VERNIER;
      const x = -15.0 + (k / 139) * 31.0;
      qv.identity();
      sv.set(1, k % 10 === 0 ? 2.4 : k % 5 === 0 ? 1.5 : 0.88, 1);
      m4.compose(new THREE.Vector3(x, 0.35, -2.4), qv, sv);
    } else {
      const k = i - 1500;
      const x = -14.8 + (k / 99) * 18.0;
      qv.identity();
      sv.set(1, k % 10 === 0 ? 2.4 : k % 5 === 0 ? 1.5 : 0.88, 1);
      m4.compose(new THREE.Vector3(x, 2.35, -2.55), qv, sv);
    }
    vernierMesh.setMatrixAt(i, m4);
  }
  vernierMesh.instanceMatrix.needsUpdate = true;
  vernierMesh.frustumCulled = false;
  vernierMesh.renderOrder = 4;

  /* ── 4. Two-Zone Anchored Foreground Veil Blade (1 Draw Call) ── */
  const veilMat = tm(new THREE.ShaderMaterial({
    uniforms: {
      uSolid: { value: new THREE.Color('#202C44') },
      uSolidBevel: { value: new THREE.Color('#324468') },
      uFill: { value: new THREE.Color('#C5D5F5') },
      uEdge: { value: new THREE.Color(initial.totemSteel) },
      uAccent: { value: new THREE.Color(initial.accent) },
      uOpacity: { value: 1 },
      uFillAlpha: { value: 0.24 },
    },
    vertexShader: VEIL_VERT,
    fragmentShader: VEIL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  }));
  const veilBlade = new THREE.Mesh(tg(new THREE.PlaneGeometry(6.6, 3.6)), veilMat);
  veilBlade.position.set(-4.68, -2.52, 3.95);
  veilBlade.rotation.set(0.14, 0.32, -0.18);
  veilBlade.renderOrder = 5;

  const linesGroup = new THREE.Group();
  linesGroup.add(tier1Lines, tier2Lines, tier3Lines, vernierMesh);
  group.add(linesGroup, microPoints, veilBlade);

  let baseT1 = 0.18, baseT2 = 0.44, baseT3 = 0.86, basePtOp = 0.92, baseVernierOp = 0.76;
  let fieldFade = 1, veilFade = 1;

  const setPalette = (s: PaletteSpec) => {
    const lt = s.mode === 'light';
    tier1Mat.color.set(lt ? s.totemSteel : s.accentSoft);
    tier2Mat.color.set(lt ? '#1E2942' : s.accentSoft);
    tier3Mat.color.set(s.accent);
    baseT1 = lt ? 0.19 : 0.16;
    baseT2 = lt ? 0.46 : 0.42;
    baseT3 = lt ? 0.88 : 0.84;
    (ptMat.uniforms.uPrimary.value as THREE.Color).set(lt ? '#0E1525' : s.text);
    (ptMat.uniforms.uAccent.value as THREE.Color).set(s.accent);
    basePtOp = lt ? 0.94 : 0.92;
    vernierMat.color.set(lt ? s.accent : s.accentSoft);
    baseVernierOp = lt ? 0.78 : 0.74;
    if (s.id === 'cobalt') {
      (veilMat.uniforms.uSolid.value as THREE.Color).set('#202C44');
      (veilMat.uniforms.uSolidBevel.value as THREE.Color).set('#324468');
      (veilMat.uniforms.uFill.value as THREE.Color).set('#BDD0F4');
      veilMat.uniforms.uFillAlpha.value = 0.24;
    } else if (s.id === 'jade') {
      (veilMat.uniforms.uSolid.value as THREE.Color).set('#040E11');
      (veilMat.uniforms.uSolidBevel.value as THREE.Color).set('#0E282E');
      (veilMat.uniforms.uFill.value as THREE.Color).set('#0C242A');
      veilMat.uniforms.uFillAlpha.value = 0.24;
    } else {
      (veilMat.uniforms.uSolid.value as THREE.Color).set('#0A0C0F');
      (veilMat.uniforms.uSolidBevel.value as THREE.Color).set('#20262F');
      (veilMat.uniforms.uFill.value as THREE.Color).set('#1A1F26');
      veilMat.uniforms.uFillAlpha.value = 0.24;
    }
    (veilMat.uniforms.uEdge.value as THREE.Color).set(lt ? s.accent : s.accentSoft);
    (veilMat.uniforms.uAccent.value as THREE.Color).set(s.accent);
  };
  setPalette(initial);

  const hairlineSegments = Math.round((tier1Pts.length + tier2Pts.length + tier3Pts.length) / 6);

  return {
    group,
    counts: { microPoints: PT_COUNT + VERNIER_COUNT, hairlineSegments, drawCalls: 6 },
    setPalette,
    setPixelRatio: (pr: number) => { ptMat.uniforms.uPixelRatio.value = pr; },
    update: (view, shot, elapsed, reduced, parallax, portrait = false) => {
      const tgtField = view === 'watch' ? (shot === 'hero' ? 1 : 0.78) : view === 'works' ? 0.34 : 0.16;
      const tgtVeil = view === 'watch' ? (shot === 'hero' ? 1 : 0.36) : 0;
      const k = reduced ? 1 : 0.12;
      fieldFade += (tgtField - fieldFade) * k;
      veilFade += (tgtVeil - veilFade) * k;

      tier1Mat.opacity = baseT1 * fieldFade;
      tier2Mat.opacity = baseT2 * fieldFade;
      tier3Mat.opacity = baseT3 * fieldFade;
      vernierMat.opacity = baseVernierOp * fieldFade;
      ptMat.uniforms.uOpacity.value = basePtOp * fieldFade;
      ptMat.uniforms.uTime.value = elapsed;
      ptMat.uniforms.uReduced.value = reduced ? 1 : 0;
      (ptMat.uniforms.uParallax.value as THREE.Vector2).copy(parallax);

      linesGroup.position.set(parallax.x * -0.18, parallax.y * -0.1, 0);
      veilBlade.position.set(-4.68 + parallax.x * 0.22, -2.52 + parallax.y * 0.12, 3.95);
      veilMat.uniforms.uOpacity.value = veilFade;
      veilBlade.visible = !portrait && veilFade > 0.01;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
