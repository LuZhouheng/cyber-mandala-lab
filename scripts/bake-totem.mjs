#!/usr/bin/env node
/**
 * Wave 8.9 · Offline Parametric Hard-Surface CAD + Bone-Indexed GPU Instancing Baker (THB2)
 * Outputs: totem-l0.bin | totem-hi.bin | metal-normal.png (2048px Sobel) | metal-roughness.png (2048px)
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const OUT_DIR = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'src/baked');
const DEG = Math.PI / 180;
const PI = Math.PI;
const HPI = PI / 2;
const CRAFT_LO = 1.2;
const CRAFT_HI = 3.0;

const ARM_SPECS = [
  {
    y: 4.02, yaw: -14, counterweight: 1.15, massFactor: 1.15, payload: 'projector', role: 'accent',
    segments: [
      { len: 1.50, r0: 0.250, r1: 0.160, pitch: 26, yaw: 0, style: 'boom', arch: 0.14 },
      { len: 1.38, r0: 0.155, r1: 0.100, pitch: -34, yaw: -18, style: 'pantograph', arch: -0.06 },
      { len: 1.07, r0: 0.095, r1: 0.062, pitch: 20, yaw: -15, style: 'truss', arch: 0.05 },
      { len: 0.58, r0: 0.056, r1: 0.044, pitch: -10, yaw: -8, style: 'needle', arch: 0.02 },
    ],
  },
  {
    y: 3.38, yaw: 192, counterweight: 1.35, massFactor: 1.40, payload: 'niche', role: 'secondary',
    segments: [
      { len: 1.04, r0: 0.300, r1: 0.220, pitch: -14, yaw: 0, style: 'boom', arch: -0.10 },
      { len: 0.89, r0: 0.210, r1: 0.155, pitch: 42, yaw: 16, style: 'crank', arch: 0.12 },
      { len: 0.62, r0: 0.150, r1: 0.120, pitch: -18, yaw: 14, style: 'boom', arch: 0.06 },
    ],
  },
  {
    y: 2.38, yaw: 18, counterweight: 0.45, massFactor: 0.82, payload: 'twin', role: 'accent',
    segments: [
      { len: 0.76, r0: 0.150, r1: 0.105, pitch: -28, yaw: 0, style: 'crank', arch: -0.06 },
      { len: 0.62, r0: 0.100, r1: 0.072, pitch: 50, yaw: -24, style: 'pantograph', arch: 0.07 },
      { len: 0.44, r0: 0.068, r1: 0.052, pitch: -22, yaw: -16, style: 'truss', arch: 0.02 },
    ],
  },
  {
    y: 1.05, yaw: 170, counterweight: 1.25, massFactor: 1.25, payload: 'ring', role: 'secondary',
    segments: [
      { len: 1.62, r0: 0.250, r1: 0.150, pitch: -16, yaw: 0, style: 'boom', arch: -0.14 },
      { len: 1.48, r0: 0.145, r1: 0.092, pitch: 32, yaw: 14, style: 'pantograph', arch: 0.12 },
      { len: 1.24, r0: 0.088, r1: 0.052, pitch: -16, yaw: 10, style: 'whip', arch: 0.08 },
      { len: 0.82, r0: 0.048, r1: 0.035, pitch: 8, yaw: 6, style: 'needle', arch: 0.03 },
    ],
  },
  {
    y: 1.52, yaw: -46, counterweight: 0, massFactor: 0.60, payload: 'reticle', role: 'secondary',
    segments: [
      { len: 0.60, r0: 0.092, r1: 0.064, pitch: -18, yaw: 0, style: 'needle', arch: -0.04 },
      { len: 0.50, r0: 0.060, r1: 0.044, pitch: 32, yaw: -12, style: 'pantograph', arch: 0.04 },
      { len: 0.40, r0: 0.042, r1: 0.032, pitch: -14, yaw: -10, style: 'needle', arch: 0.02 },
    ],
  },
  {
    y: -0.62, yaw: 210, counterweight: 1.20, massFactor: 1.35, payload: 'flood', role: 'accent',
    segments: [
      { len: 1.38, r0: 0.280, r1: 0.200, pitch: -20, yaw: 0, style: 'boom', arch: -0.10 },
      { len: 1.15, r0: 0.190, r1: 0.140, pitch: 46, yaw: 18, style: 'crank', arch: 0.12 },
      { len: 0.85, r0: 0.135, r1: 0.105, pitch: -16, yaw: 12, style: 'truss', arch: 0.05 },
    ],
  },
];

const BONE_NAMES = [
  'root', 'spine', 'crown', 'lotusCore', 'halo', 'gear_0', 'gear_1',
  ...ARM_SPECS.flatMap((spec, i) => [`arm_${i}_mount`, ...spec.segments.map((_, s) => `arm_${i}_seg${s}`), `arm_${i}_head`]),
];
const BONE_INDEX = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i]));
const SHADOW_MATS = new Set(['steel', 'steelFacet', 'carbon', 'brass']);
const ARCH_IDX = { hexBolt: 0, gearTooth: 1, microFin: 2, opticRing: 3, cableCollar: 4, vernierPin: 5 };

/* ═══════════ 1. Pure-Node PNG Encoder & 2048px Sobel PBR Micro-Surface Atlas ═══════════ */

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function encodePng(w, h, colorType, pixels) {
  const chunk = (type, data) => {
    const out = Buffer.allocUnsafe(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 4, 'ascii');
    data.copy(out, 8);
    let c = 0xffffffff;
    for (let i = 4; i < 8 + data.length; i += 1) c = CRC_TABLE[(c ^ out[i]) & 0xff] ^ (c >>> 8);
    out.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + data.length);
    return out;
  };
  const bpp = colorType === 2 ? 3 : 1;
  const stride = w * bpp;
  const scan = Buffer.allocUnsafe((stride + 1) * h);
  for (let y = 0; y < h; y += 1) {
    const rs = y * (stride + 1);
    const so = y * stride;
    scan[rs] = 1;
    for (let x = 0; x < stride; x += 1) scan[rs + 1 + x] = (pixels[so + x] - (x >= bpp ? pixels[so + x - bpp] : 0)) & 0xff;
  }
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, colorType, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(scan, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

function hash2(ix, iy, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function pNoise(u, v, px, py, seed) {
  const fx = u * px, fy = v * py;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  const tx = fx - ix, ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const x0 = ix % px, x1 = (x0 + 1) % px, y0 = iy % py, y1 = (y0 + 1) % py;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function generateMetalMaps(size = 2048) {
  const hField = new Float32Array(size * size);
  const rField = new Float32Array(size * size);
  const hSeams = [0, 512, 1024, 1536], vSeams = [0, 640, 1024, 1664];
  const mask = size - 1;
  const seamLUT = (seams) =>
    Float32Array.from({ length: size }, (_, i) => seams.reduce((m, s) => Math.min(m, Math.abs(i - s), size - Math.abs(i - s)), size));
  const dyLUT = seamLUT(hSeams), dxLUT = seamLUT(vSeams);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    const stepOver = Math.sin(v * PI * 384) * 0.016 + Math.sin(v * PI * 1024) * 0.010;
    const dyS = dyLUT[y];
    const mod512 = y & 511;
    const knurlBand = mod512 > 456 && mod512 < 492;
    const rulerBand = mod512 > 16 && mod512 < 42;
    const dSub = Math.abs(((y + 256) & 511) - 256);
    const subG = dSub < 3 ? (1 - dSub / 3) * 0.24 : 0;
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const b1 = pNoise(u, v, 16, 256, 11) - 0.5;
      const b2 = pNoise(u, v, 32, 512, 23) - 0.5;
      const b3 = pNoise(u, v, 64, 1024, 37) - 0.5;
      const macro = pNoise(u, v, 8, 8, 71) - 0.5;
      let h = b1 * 0.095 + b2 * 0.068 + b3 * 0.048 + stepOver - subG;
      let rough = 0.27 + b1 * 0.055 + b2 * 0.032 + macro * 0.04 + subG * 0.22;

      const dSeam = Math.min(dyS, dxLUT[x]);
      if (dSeam < 7.5) {
        const t = 1 - dSeam / 7.5;
        h -= t * t * 1.05;
        rough += t * t * 0.18;
      } else if (dSeam < 12.5) {
        const lip = 1 - (dSeam - 7.5) / 5;
        h += lip * 0.07;
        rough -= lip * 0.035;
      }
      if (knurlBand) {
        const k = Math.min(Math.abs((((x + y) & 15) / 15) * 2 - 1), Math.abs((((x - y) & 15) / 15) * 2 - 1));
        h += (k - 0.5) * 0.28;
        rough += (0.5 - k) * 0.1;
      }
      if (rulerBand && (x & 7) === 0 && ((x & 31) === 0 || mod512 < 30)) {
        h -= 0.34;
        rough += 0.12;
      }
      hField[row + x] = h;
      rField[row + x] = Math.min(0.46, Math.max(0.19, rough));
    }
  }

  for (const sy of hSeams) {
    for (let k = 0; k < 32; k += 1) {
      const cx = (k * 64 + 32) & mask;
      for (const cy of [(sy + 28) & mask, (sy - 28) & mask]) {
        for (let dy = -6; dy <= 6; dy += 1) {
          const py = ((cy + dy) & mask) * size;
          for (let dx = -6; dx <= 6; dx += 1) {
            const d = Math.hypot(dx, dy);
            if (d < 5.8) {
              const idx = py + ((cx + dx) & mask);
              const t = 1 - d / 5.8;
              hField[idx] -= t * t * 0.56;
              rField[idx] = Math.min(0.46, rField[idx] + t * 0.12);
            }
          }
        }
      }
    }
  }

  const normalRgb = Buffer.allocUnsafe(size * size * 3);
  const roughGray = Buffer.allocUnsafe(size * size);
  const strength = 1.65;
  for (let y = 0; y < size; y += 1) {
    const ym = ((y - 1) & mask) * size, y0 = y * size, yp = ((y + 1) & mask) * size;
    for (let x = 0; x < size; x += 1) {
      const xm = (x - 1) & mask, xp = (x + 1) & mask;
      const gx = (hField[ym + xp] + 2 * hField[y0 + xp] + hField[yp + xp] - hField[ym + xm] - 2 * hField[y0 + xm] - hField[yp + xm]) * 0.125 * strength;
      const gy = (hField[yp + xm] + 2 * hField[yp + x] + hField[yp + xp] - hField[ym + xm] - 2 * hField[ym + x] - hField[ym + xp]) * 0.125 * strength;
      const inv = 1 / Math.hypot(gx, gy, 1);
      const o = (y0 + x) * 3;
      normalRgb[o] = Math.max(0, Math.min(255, Math.round((-gx * inv * 0.5 + 0.5) * 255)));
      normalRgb[o + 1] = Math.max(0, Math.min(255, Math.round((-gy * inv * 0.5 + 0.5) * 255)));
      normalRgb[o + 2] = Math.max(0, Math.min(255, Math.round((inv * 0.5 + 0.5) * 255)));
      roughGray[y0 + x] = Math.max(0, Math.min(255, Math.round(rField[y0 + x] * 255)));
    }
  }
  return { normalPng: encodePng(size, size, 2, normalRgb), roughnessPng: encodePng(size, size, 0, roughGray) };
}

/* ═══════════ 2. CAD Combinators & 6 Chamfered Master Archetypes ═══════════ */

const UP = new THREE.Vector3(0, 1, 0);
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler(0, 0, 0, 'XYZ');
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();

const xform = (p, r, s) => {
  tmpP.set(p ? p[0] : 0, p ? p[1] : 0, p ? p[2] : 0);
  if (r) tmpQ.setFromEuler(tmpE.set(r[0], r[1], r[2], 'XYZ'));
  else tmpQ.identity();
  tmpS.set(s ? s[0] : 1, s ? s[1] : 1, s ? s[2] : 1);
  return new THREE.Matrix4().compose(tmpP, tmpQ, tmpS);
};
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 12, open = false, ts = 0, tl = PI * 2) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open, ts, tl);
const tor = (r, t, rs = 8, ts = 24, arc = PI * 2) => new THREE.TorusGeometry(r, t, rs, ts, arc);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

function chamferRect(w, h, c) {
  const x = w / 2, y = h / 2, cc = Math.min(c, x * 0.45, y * 0.45);
  return new THREE.Shape()
    .moveTo(-x + cc, -y).lineTo(x - cc, -y).lineTo(x, -y + cc).lineTo(x, y - cc)
    .lineTo(x - cc, y).lineTo(-x + cc, y).lineTo(-x, y - cc).lineTo(-x, -y + cc).closePath();
}

function cBox(w, h, d, c = 0.025, bevSegs = 1) {
  const cc = Math.min(c, w * 0.28, h * 0.28, d * 0.28);
  const g = new THREE.ExtrudeGeometry(chamferRect(w - cc * 2, h - cc * 2, cc * 0.78), {
    depth: Math.max(0.002, d - cc * 2), bevelEnabled: true, bevelThickness: cc, bevelSize: cc, bevelSegments: bevSegs, curveSegments: 1,
  });
  return g.translate(0, 0, -(d - cc * 2) / 2);
}

function beam(len, w, h, c) {
  return cBox(h, w, len, c ?? Math.min(0.024, w * 0.18, h * 0.18)).rotateY(HPI).translate(len / 2, 0, 0);
}

function rodBetween(a, b, r, segs = 10) {
  const dir = v3(0, 0, 0).subVectors(b, a);
  const mid = v3(0, 0, 0).addVectors(a, b).multiplyScalar(0.5);
  return cyl(r, r, Math.max(0.002, dir.length()), segs).applyMatrix4(
    new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()), v3(1, 1, 1)),
  );
}

function smoothLoftLimb(len, rFn, yFn, stations = 16, radialSegs = 20, zScale = 0.84, yOffScale = 0, radiusScale = 1) {
  const rings = stations + 1;
  const barrelVerts = rings * radialSegs;
  const capVerts = 2 * (radialSegs + 1);
  const pos = new Float32Array((barrelVerts + capVerts) * 3);
  const idx = [];
  const evalCenterY = (t) => yFn(t) + yOffScale * rFn(t);

  for (let i = 0; i <= stations; i += 1) {
    const t = i / stations;
    const x = t * len;
    const yc = evalCenterY(t);
    const r = Math.max(0.004, rFn(t) * radiusScale);
    const t0 = Math.max(0, t - 0.01);
    const t1 = Math.min(1, t + 0.01);
    const dx = (t1 - t0) * len;
    const dy = evalCenterY(t1) - evalCenterY(t0);
    const tl = Math.hypot(dx, dy) || 1;
    const nx = -dy / tl;
    const ny = dx / tl;
    for (let j = 0; j < radialSegs; j += 1) {
      const ang = (j / radialSegs) * PI * 2;
      const c = Math.cos(ang), s = Math.sin(ang);
      const vi = (i * radialSegs + j) * 3;
      pos[vi] = x + nx * c * r;
      pos[vi + 1] = yc + ny * c * r;
      pos[vi + 2] = s * r * zScale;
    }
  }
  for (let i = 0; i < stations; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const jn = (j + 1) % radialSegs;
      const a = i * radialSegs + j, b = (i + 1) * radialSegs + j;
      const c = (i + 1) * radialSegs + jn, d = i * radialSegs + jn;
      idx.push(a, d, b, d, c, b);
    }
  }

  // Separate flat end-cap vertices so barrel specular normals stay 100% continuous without cap bleeding
  const c0Idx = barrelVerts;
  pos[c0Idx * 3] = 0;
  pos[c0Idx * 3 + 1] = evalCenterY(0);
  pos[c0Idx * 3 + 2] = 0;
  for (let j = 0; j < radialSegs; j += 1) {
    const dst = (c0Idx + 1 + j) * 3, src = j * 3;
    pos[dst] = pos[src]; pos[dst + 1] = pos[src + 1]; pos[dst + 2] = pos[src + 2];
  }
  for (let j = 0; j < radialSegs; j += 1) {
    const jn = (j + 1) % radialSegs;
    idx.push(c0Idx, c0Idx + 1 + jn, c0Idx + 1 + j);
  }

  const c1Idx = c0Idx + 1 + radialSegs;
  pos[c1Idx * 3] = len;
  pos[c1Idx * 3 + 1] = evalCenterY(1);
  pos[c1Idx * 3 + 2] = 0;
  for (let j = 0; j < radialSegs; j += 1) {
    const dst = (c1Idx + 1 + j) * 3, src = (stations * radialSegs + j) * 3;
    pos[dst] = pos[src]; pos[dst + 1] = pos[src + 1]; pos[dst + 2] = pos[src + 2];
  }
  for (let j = 0; j < radialSegs; j += 1) {
    const jn = (j + 1) % radialSegs;
    idx.push(c1Idx, c1Idx + 1 + j, c1Idx + 1 + jn);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function taperedLimb(a, b, ra, rb, segs = 8, zScale = 0.84) {
  const dir = v3(0, 0, 0).subVectors(b, a);
  const mid = v3(0, 0, 0).addVectors(a, b).multiplyScalar(0.5);
  return cyl(rb, ra, Math.max(0.004, dir.length()), segs).scale(1, 1, zScale).applyMatrix4(
    new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()), v3(1, 1, 1)),
  );
}

function nichePts(w, h, archH, seg = 11) {
  const x = w / 2;
  const pts = [new THREE.Vector2(-x, -h / 2), new THREE.Vector2(x, -h / 2), new THREE.Vector2(x, h / 2 - archH)];
  for (let i = 1; i < seg; i += 1) {
    const a = (i / seg) * PI;
    pts.push(new THREE.Vector2(Math.cos(a) * x, h / 2 - archH + Math.sin(a) * archH * (1 - 0.25 * Math.abs(Math.cos(a))) + (1 - Math.abs(Math.cos(a))) * archH * 0.18));
  }
  return [...pts, new THREE.Vector2(-x, h / 2 - archH)];
}

function extrudeHole(outer, inner, depth, bevel = 0.015, segs = 6) {
  const s = new THREE.Shape(outer);
  s.holes.push(new THREE.Path([...inner].reverse()));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: segs }).translate(0, 0, -depth / 2);
}

function petalShape(w, h) {
  const s = new THREE.Shape().moveTo(0, 0).quadraticCurveTo(w, h * 0.45, 0, h).quadraticCurveTo(-w, h * 0.45, 0, 0);
  s.holes.push(new THREE.Path().moveTo(0, h * 0.16).quadraticCurveTo(-w * 0.62, h * 0.47, 0, h * 0.84).quadraticCurveTo(w * 0.62, h * 0.47, 0, h * 0.16));
  return s;
}

function geoBounds(pos) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.count; i += 1) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    for (let k = 0; k < 3; k += 1) {
      if (p[k] < b[k]) b[k] = p[k];
      if (p[k] > b[k + 3]) b[k + 3] = p[k];
    }
  }
  return b;
}

function prepPart(raw, matrix, ao = {}) {
  const g = raw.clone();
  if (matrix) g.applyMatrix4(matrix);
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const pos = g.getAttribute('position'), nrm = g.getAttribute('normal'), vc = pos.count;
  const [minX, minY, minZ, maxX, maxY, maxZ] = geoBounds(pos);
  const s = 1.25, ox = Math.floor(minX * s) / s, oy = Math.floor(minY * s) / s, oz = Math.floor(minZ * s) / s;
  const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
  const uvs = new Float32Array(vc * 2), aos = new Float32Array(vc);
  const base = ao.base ?? 0.94, rec = ao.recess ?? 0, creases = ao.creaseYs, bowl = ao.bowlCenter;
  for (let i = 0; i < vc; i += 1) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i);
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    uvs[i * 2] = Math.max(0, Math.min(4, (ax >= ay && ax >= az ? z - oz : x - ox) * s));
    uvs[i * 2 + 1] = Math.max(0, Math.min(4, (ay >= ax && ay >= az ? z - oz : y - oy) * s));
    let v = base - rec - Math.max(0, -ny) * 0.11 + Math.max(0, ny) * 0.04;
    const dl = Math.hypot(x - cx, y - cy, z - cz);
    if (dl > 1e-4) {
      const dot = ((x - cx) * nx + (y - cy) * ny + (z - cz) * nz) / dl;
      if (dot < 0) v -= Math.min(0.24, -dot * 0.22);
    }
    if (creases) for (const c0 of creases) if (Math.abs(y - c0) < 0.14) v -= (1 - Math.abs(y - c0) / 0.14) * 0.22;
    if (bowl) v *= 0.54 + 0.46 * Math.min(1, Math.hypot(x - bowl[0], y - bowl[1], z - bowl[2]) / bowl[3]);
    aos[i] = Math.max(0.46, Math.min(1, v));
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('aAo', new THREE.BufferAttribute(aos, 1));
  if (!g.index) g.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: vc }, (_, i) => i), 1));
  else if (g.index.array instanceof Uint16Array) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index.array), 1));
  return g;
}

function buildArchetypes() {
  const merge = (parts) => {
    const m = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    const out = mergeVertices(m, 1e-4);
    m.dispose();
    return out;
  };
  const hexBolt = merge([
    prepPart(cyl(1.42, 1.54, 0.22, 16), xform([0, 0.11, 0]), { base: 0.74, recess: 0.12 }),
    prepPart(cyl(0.96, 1.04, 0.64, 6), xform([0, 0.54, 0]), { base: 0.94 }),
    prepPart(cyl(0.84, 0.96, 0.14, 6), xform([0, 0.93, 0]), { base: 0.98 }),
    prepPart(cyl(0.54, 0.46, 0.28, 6, true), xform([0, 0.88, 0]), { base: 0.48, recess: 0.2 }),
    prepPart(cyl(0.46, 0.46, 0.06, 6), xform([0, 0.74, 0]), { base: 0.48, recess: 0.24 }),
  ]);
  const toothSh = new THREE.Shape().moveTo(-0.52, -0.5).lineTo(0.52, -0.5).lineTo(0.36, 0.36).lineTo(0.24, 0.5).lineTo(-0.24, 0.5).lineTo(-0.36, 0.36).closePath();
  const gearTooth = merge([prepPart(new THREE.ExtrudeGeometry(toothSh, { depth: 0.76, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.06, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, -0.38).rotateX(HPI), null, { base: 0.94 })]);
  const finSh = new THREE.Shape().moveTo(-0.5, -0.5).lineTo(0.5, -0.5).lineTo(0.36, 0.5).lineTo(-0.36, 0.5).closePath();
  const microFin = merge([prepPart(new THREE.ExtrudeGeometry(finSh, { depth: 0.82, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.05, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, -0.41), null, { base: 0.9 })]);
  const opticRing = merge([prepPart(tor(1.0, 0.105, 10, 32), null, { base: 0.96 }), prepPart(tor(0.79, 0.058, 8, 28), xform([0, 0, -0.06]), { base: 0.72, recess: 0.14 })]);
  const cableCollar = merge([prepPart(cyl(0.72, 0.72, 0.56, 16), null, { base: 0.92 }), prepPart(cyl(0.84, 0.84, 0.16, 16), xform([0, 0.26, 0]), { base: 0.96 }), prepPart(box(1.9, 0.28, 0.24), null, { base: 0.86 })]);
  const vernierPin = merge([prepPart(cyl(0.62, 0.85, 0.65, 6), xform([0, 0.32, 0]), { base: 0.96 }), prepPart(new THREE.ConeGeometry(0.62, 0.5, 6), xform([0, 0.9, 0]), { base: 1 })]);
  return [
    { name: 'hexBolt', geo: hexBolt }, { name: 'gearTooth', geo: gearTooth }, { name: 'microFin', geo: microFin },
    { name: 'opticRing', geo: opticRing }, { name: 'cableCollar', geo: cableCollar }, { name: 'vernierPin', geo: vernierPin },
  ];
}

/* ═══════════ 3. RigBuilder (Static Chunks + Bone-Indexed GPU Instances) ═══════════ */

class RigBuilder {
  constructor(lod) {
    this.lod = lod;
    this.hi = lod === 'hi';
    this.buckets = new Map();
    this.instGroups = new Map();
    this.baseParts = 0;
    this.instances = 0;
  }

  add(bone, mat, rawGeo, matrix = null, ao = {}) {
    let eff = mat;
    if (!this.hi) {
      if (bone.endsWith('_seg0')) eff = 'steel';
      else if (bone.endsWith('_seg1')) eff = 'carbon';
      else if (bone.endsWith('_seg2')) eff = 'steel';
      else if (bone.endsWith('_seg3')) eff = 'brass';
      else if (bone.endsWith('_head')) eff = mat.startsWith('accent') || mat === 'secondaryGlow' ? 'accent' : 'steel';
      else if (mat === 'steelFacet' || mat.startsWith('conduit')) eff = 'steel';
      else if (['obsidian', 'rubber', 'glass', 'sapphire'].includes(mat)) eff = 'carbon';
      else if (['rimTick', 'secondaryGlow', 'accentDim'].includes(mat)) eff = 'accent';
      else if (mat === 'ceramic') eff = 'brass';
    }
    const key = `${bone}::${eff}`;
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = { bone, mat: eff, geos: [] }));
    b.geos.push(prepPart(rawGeo, matrix, ao));
    this.baseParts += 1;
  }

  inst(bone, arch, mat, p, q, s) {
    if (!this.hi) return;
    const key = `${arch}::${mat}`;
    let g = this.instGroups.get(key);
    if (!g) this.instGroups.set(key, (g = { arch: ARCH_IDX[arch], mat, items: [] }));
    g.items.push([p[0], p[1], p[2], q[0], q[1], q[2], q[3], s[0], s[1], s[2], BONE_INDEX[bone]]);
    this.instances += 1;
  }

  instM(bone, arch, mat, m, s = [1, 1, 1]) {
    if (!this.hi) return;
    m.decompose(tmpP, tmpQ, tmpS);
    this.inst(bone, arch, mat, [tmpP.x, tmpP.y, tmpP.z], [tmpQ.x, tmpQ.y, tmpQ.z, tmpQ.w], [Math.abs(tmpS.x * s[0]), Math.abs(tmpS.y * s[1]), Math.abs(tmpS.z * s[2])]);
  }

  bolt(bone, mat, m, r = 0.014, h = 0.018) {
    this.instM(bone, 'hexBolt', mat, m, [r, h, r]);
  }

  boltRing(bone, mat, n, rad, y, r, h, baseM = null, rotX = 0) {
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * PI * 2;
      const m = xform([Math.sin(a) * rad, y, Math.cos(a) * rad], [rotX, a, 0]);
      this.bolt(bone, mat, baseM ? m.premultiply(baseM) : m, r, h);
    }
  }

  gearRing(bone, mat, n, rad, y, w, h, d, baseM = null, phase = 0) {
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * PI * 2 + phase;
      const m = xform([Math.sin(a) * rad, y, Math.cos(a) * rad], [0, a, 0]);
      this.instM(bone, 'gearTooth', mat, baseM ? m.premultiply(baseM) : m, [w, h, d]);
    }
  }

  collarCurve(bone, mat, curve, count, r, h) {
    if (!this.hi) return;
    for (let k = 1; k <= count; k += 1) {
      const t = k / (count + 1), pt = curve.getPoint(t);
      tmpQ.setFromUnitVectors(UP, curve.getTangent(t).normalize());
      this.inst(bone, 'cableCollar', mat, [pt.x, pt.y, pt.z], [tmpQ.x, tmpQ.y, tmpQ.z, tmpQ.w], [r, h, r]);
    }
  }

  collarLine(bone, mat, a, b, count, r, h, baseM = null) {
    if (!this.hi) return;
    const q = new THREE.Quaternion().setFromUnitVectors(UP, v3(0, 0, 0).subVectors(b, a).normalize());
    for (let k = 1; k <= count; k += 1) {
      const m = new THREE.Matrix4().compose(v3(0, 0, 0).lerpVectors(a, b, k / (count + 1)), q, v3(1, 1, 1));
      this.instM(bone, 'cableCollar', mat, baseM ? m.premultiply(baseM) : m, [r, h, r]);
    }
  }
}

/* ═══════════ 4. Recursive CAD Architecture + Live Internal Clockwork ═══════════ */

function buildPlinth(b) {
  const hi = b.hi, cr = [-2.92, -2.6, -2.3];
  b.add('root', 'carbon', hi ? cBox(3.6, 0.32, 3.6, 0.055, 2) : box(3.6, 0.32, 3.6), xform([0, -2.76, 0]), { base: 0.9, creaseYs: cr });
  b.add('root', 'steel', hi ? cBox(2.5, 0.3, 2.5, 0.05, 2) : box(2.5, 0.3, 2.5), xform([0, -2.45, 0]), { base: 0.94, creaseYs: cr });
  b.add('root', 'accent', box(2.54, 0.025, 2.54), xform([0, -2.29, 0]), { base: 1 });
  if (!hi) {
    for (let i = 0; i < 4; i += 1) b.add('root', 'steel', box(0.18, 0.24, 0.42), xform([Math.sin(i * HPI) * 1.48, -2.52, Math.cos(i * HPI) * 1.48], [0, i * HPI, 0]));
    return;
  }
  b.add('root', 'carbon', cyl(0.95, 1.08, 0.08, 24), xform([0, -2.26, 0]), { base: 0.85, creaseYs: [-2.3, -2.22] });
  b.boltRing('root', 'steel', 28, 0.84, -2.22, 0.0095, 0.012);
  b.boltRing('root', 'carbon', 20, 1.02, -2.29, 0.008, 0.01);
  for (let i = 0; i < 64; i += 1) {
    const a = Math.floor(i / 16) * HPI, t = ((i % 16) / 15 - 0.5) * 2.24;
    b.instM('root', 'vernierPin', 'accent', xform([t, -2.28, 1.24]).premultiply(xform([0, 0, 0], [0, a, 0])), [0.0042, 0.011, 0.0042]);
  }
  const gs = new THREE.Shape().moveTo(0, 0).lineTo(0.56, 0).lineTo(0.56, 0.07).lineTo(0.14, 0.34).lineTo(0, 0.34).closePath();
  gs.holes.push(new THREE.Path().absarc(0.19, 0.12, 0.055, 0, PI * 2, true));
  const gusGeo = new THREE.ExtrudeGeometry(gs, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 8 }).translate(0, 0, -0.045);
  for (let i = 0; i < 8; i += 1) {
    const a = (i * PI) / 4, rad = i % 2 ? 1.54 : 1.2;
    b.add('root', 'steel', gusGeo, xform([Math.sin(a) * rad, -2.6, Math.cos(a) * rad], [0, -a + HPI, 0]), { base: 0.9, creaseYs: [-2.6, -2.3] });
    const bm = xform([Math.sin(a) * (rad + 0.32), -2.59, Math.cos(a) * (rad + 0.32)], [0, a, 0]);
    b.add('root', 'carbon', cBox(0.24, 0.04, 0.32, 0.008), bm, { base: 0.78 });
    for (const sx of [-0.08, 0.08]) for (const sz of [-0.08, 0.08]) b.bolt('root', 'steel', xform([sx, 0.022, sz]).premultiply(bm), 0.0075, 0.01);
  }
  for (const [jx, jz] of [[-1.88, -1.52], [-1.52, -1.88], [1.88, -1.52], [1.52, -1.88], [1.88, 1.52], [1.52, 1.88], [-1.88, 1.52], [-1.52, 1.88]]) {
    b.add('root', 'steel', cyl(0.11, 0.125, 0.032, 16), xform([jx, -2.904, jz]), { base: 0.82, creaseYs: [-2.92] });
    b.add('root', 'rubber', cyl(0.095, 0.105, 0.048, 16), xform([jx, -2.864, jz]), { base: 0.72, recess: 0.1 });
    b.add('root', 'steel', cyl(0.036, 0.036, 0.28, 12), xform([jx, -2.7, jz]), { base: 0.86 });
    b.add('root', 'brass', cyl(0.072, 0.074, 0.045, 6), xform([jx, -2.6, jz]), { base: 0.94 });
    for (let t = 0; t < 24; t += 1) b.instM('root', 'opticRing', 'brass', xform([jx, -2.83 + t * 0.011, jz], [HPI, 0, 0]), [0.048, 0.048, 0.018]);
    const dx = Math.abs(jx) > Math.abs(jz) ? -Math.sign(jx) * 0.14 : 0, dz = Math.abs(jz) >= Math.abs(jx) ? -Math.sign(jz) * 0.14 : 0;
    b.add('root', 'steel', cBox(dx ? 0.34 : 0.18, 0.12, dz ? 0.34 : 0.18, 0.016), xform([jx + dx, -2.72, jz + dz]), { base: 0.88 });
    b.bolt('root', 'steel', xform([jx + dx, -2.66, jz + dz]), 0.009, 0.011);
  }
  for (let i = 0; i < 4; i += 1) {
    const a = i * HPI, fm = xform([Math.sin(a) * 1.81, -2.76, Math.cos(a) * 1.81], [0, a, 0]);
    b.add('root', 'carbon', cBox(0.92, 0.22, 0.04, 0.01), fm, { base: 0.65, recess: 0.15 });
    b.add('root', 'steel', cBox(0.8, 0.16, 0.032, 0.008), xform([0, 0, 0.022]).premultiply(fm), { base: 0.92 });
    b.add('root', 'brass', cBox(0.24, 0.024, 0.028, 0.005), xform([0, 0, 0.046]).premultiply(fm), { base: 0.95 });
    for (const sx of [-0.36, -0.18, 0, 0.18, 0.36]) for (const sy of [-0.06, 0.06]) b.bolt('root', 'steel', xform([sx, sy, 0.038], [HPI, 0, 0]).premultiply(fm), 0.0055, 0.007);
    const f2 = xform([Math.sin(a) * 1.26, -2.45, Math.cos(a) * 1.26], [0, a, 0]);
    for (let f = 0; f < 32; f += 1) b.instM('root', 'microFin', 'carbon', xform([-1 + f * (2 / 31), 0, 0.01]).premultiply(f2), [0.018, 0.22, 0.04]);
    const da = a + PI / 4, tm = xform([Math.sin(da) * 2.18, -2.905, Math.cos(da) * 2.18], [0, da, 0]);
    for (const sx of [-0.22, 0.22]) b.add('root', 'steel', cBox(0.055, 0.042, 1.05, 0.008), xform([sx, 0.015, 0]).premultiply(tm), { base: 0.88 });
    b.add('root', 'carbon', box(0.39, 0.016, 1.02), xform([0, 0.002, 0]).premultiply(tm), { base: 0.52, recess: 0.2 });
    for (const px of [-0.07, 0.07]) {
      b.add('root', 'conduitB', cyl(0.02, 0.02, 1.0, 8), xform([px, 0.014, 0], [HPI, 0, 0]).premultiply(tm), { base: 0.72 });
      b.collarLine('root', 'conduitB', v3(px, 0.014, -0.46), v3(px, 0.014, 0.46), 22, 0.018, 0.013, tm);
    }
    for (let k = 0; k < 10; k += 1) {
      const gz = -0.45 + k * 0.1;
      b.add('root', 'steel', cBox(0.39, 0.014, 0.036, 0.004), xform([0, 0.032, gz]).premultiply(tm), { base: 0.86 });
      for (const sx of [-0.22, 0.22]) b.bolt('root', 'steel', xform([sx, 0.038, gz]).premultiply(tm), 0.005, 0.006);
    }
  }
}

function buildSpineAndClockwork(b) {
  const hi = b.hi, collarYs = [-1.65, 0.35, CRAFT_LO, CRAFT_HI, 4.72], collarGlow = ['rimTick', 'accent', 'rimTick', 'accent', 'rimTick'];
  const faceR = hi ? 0.452 : 0.43 * Math.cos(22.5 * DEG) + 0.012, sleeveR = hi ? 0.552 : 0.54 * Math.cos(22.5 * DEG) + 0.014;
  const viewports = [
    { y: -0.1, h: 0.54, r: 0.44, sleeve: false },
    { y: 1.02, h: 0.24, r: 0.43, sleeve: false },
    { y: 1.95, h: 0.42, r: 0.54, sleeve: true },
    { y: 3.66, h: 0.42, r: 0.41, sleeve: false },
  ];

  if (!hi) {
    b.add('spine', 'steelFacet', cyl(0.4, 0.46, 7.0, 8), xform([0, 1.3, 0]));
    b.add('spine', 'carbon', cyl(0.54, 0.54, CRAFT_HI - CRAFT_LO, 8), xform([0, 2.1, 0]));
  } else {
    for (const [y0, y1] of [[-2.2, -0.37], [0.17, 0.9], [1.14, 1.74], [2.16, 3.45], [3.87, 4.8]]) {
      b.add('spine', 'steel', cyl(0.46 - 0.06 * ((y1 + 2.2) / 7), 0.46 - 0.06 * ((y0 + 2.2) / 7), y1 - y0, 24), xform([0, (y0 + y1) / 2, 0]), { base: 0.9, creaseYs: collarYs });
    }
    for (const [y0, y1] of [[CRAFT_LO, 1.74], [2.16, CRAFT_HI]]) {
      b.add('spine', 'carbon', cyl(0.54, 0.54, y1 - y0, 24), xform([0, (y0 + y1) / 2, 0]), { base: 0.88, creaseYs: [CRAFT_LO, CRAFT_HI] });
    }
    // Recessed sapphire-glass clockwork chambers + live counter-rotating planetary gear stages (gear_0 & gear_1)
    for (const { y, h, r, sleeve } of viewports) {
      const zF = r * Math.cos(7.5 * DEG), bw = sleeve ? 0.38 : 0.32, bm = xform([0, y, zF + 0.018]);
      b.add('spine', 'obsidian', cyl(0.15, 0.15, h + 0.04, 12), xform([0, y, 0]), { base: 0.5, recess: 0.25 });
      b.add('spine', 'obsidian', cyl(r * 0.94, r * 0.94, h + 0.02, 12, true, PI * 0.35, PI * 1.3), xform([0, y, 0]), { base: 0.46, recess: 0.28 });
      for (const ang of [-38, 38, 125, -125]) {
        const a = ang * DEG;
        b.add('spine', 'steel', cBox(0.065, h + 0.06, 0.075, 0.008), xform([Math.sin(a) * r * 0.9, y, Math.cos(a) * r * 0.9], [0, a, 0]), { base: 0.92 });
      }
      for (const fa of [-26, -9, 9, 26]) {
        const a = fa * DEG;
        b.add('spine', 'accentBright', cyl(0.011, 0.011, h - 0.02, 8), xform([Math.sin(a) * 0.19, y, Math.cos(a) * 0.19]), { base: 1 });
        for (let k = 0; k < 12; k += 1) b.instM('spine', 'vernierPin', 'accent', xform([Math.sin(a) * 0.205, y - h * 0.44 + (k / 11) * h * 0.88, Math.cos(a) * 0.205], [HPI, a, 0]), [0.0042, 0.0095, 0.0042]);
      }
      for (const sy of [-h / 2, h / 2]) b.add('spine', 'carbon', cBox(bw + 0.08, 0.044, 0.048, 0.007), xform([0, sy, 0]).premultiply(bm), { base: 0.82 });
      for (const sx of [-bw / 2 - 0.018, bw / 2 + 0.018]) b.add('spine', 'steel', cBox(0.042, h + 0.04, 0.046, 0.007), xform([sx, 0, 0]).premultiply(bm), { base: 0.92 });
      for (let k = 0; k < 5; k += 1) {
        for (const sy of [-h / 2, h / 2]) b.bolt('spine', 'steel', xform([-bw / 2 + (k / 4) * bw, sy, 0.024], [HPI, 0, 0]).premultiply(bm), 0.0048, 0.0065);
        for (const sx of [-bw / 2 - 0.018, bw / 2 + 0.018]) b.bolt('spine', 'carbon', xform([sx, -h * 0.38 + (k / 4) * h * 0.76, 0.024], [HPI, 0, 0]).premultiply(bm), 0.0045, 0.006);
      }
      for (let k = 0; k < 13; k += 1) {
        for (const sy of [-h / 2 + 0.014, h / 2 - 0.014]) b.instM('spine', 'vernierPin', 'accent', xform([-bw * 0.44 + (k / 12) * bw * 0.88, sy, 0.025], [HPI, 0, 0]).premultiply(bm), [0.0028, k % 4 === 0 ? 0.009 : 0.0055, 0.0028]);
      }
      for (let k = 0; k < 9; k += 1) {
        for (const sx of [-bw / 2 - 0.004, bw / 2 + 0.004]) b.instM('spine', 'vernierPin', 'accent', xform([sx, -h * 0.4 + (k / 8) * h * 0.8, 0.025], [HPI, 0, 0]).premultiply(bm), [0.0026, 0.0065, 0.0026]);
      }
      b.add('spine', 'sapphire', box(bw, h - 0.036, 0.012), xform([0, 0, 0.004]).premultiply(bm), { base: 1 });

      // Coaxial counter-rotating planetary gear trains (gear_0 = brass +ω, gear_1 = steel -1.6ω)
      const gR = r * 0.82;
      const stages = [
        ['gear_0', 'brass', 'steel', y - h * 0.16, 6, 48, 0.038, 1],
        ['gear_1', 'steel', 'brass', y + h * 0.16, 5, 40, -0.036, -1],
      ];
      for (const [bone, mA, mB, gy, spokes, teeth, dy2, sgn] of stages) {
        b.add(bone, mA, tor(gR * 0.83, 0.031, 8, 32), xform([0, gy, 0], [HPI, 0, 0]), { base: 0.95 });
        b.add(bone, mA, cyl(0.185, 0.185, 0.054, 16), xform([0, gy, 0]), { base: 0.94 });
        for (let s = 0; s < spokes; s += 1) {
          const sa = (s / spokes) * PI * 2;
          b.add(bone, mA, box(0.031, 0.035, gR * 0.7), xform([Math.sin(sa) * gR * 0.42, gy, Math.cos(sa) * gR * 0.42], [0, sa, 0]), { base: 0.94 });
        }
        b.gearRing(bone, mA, teeth, gR * 0.92, gy, 0.019, 0.047, 0.042);
        b.gearRing(bone, mB, teeth, gR * 0.73, gy + dy2, 0.015, 0.022, 0.024);
        b.instM(bone, 'opticRing', 'brass', xform([0, gy, 0], [HPI, 0, 0]), [gR * 0.6, gR * 0.6, 0.035]);
        for (let j = 0; j < 16; j += 1) {
          const ja = (j / 16) * PI * 2;
          b.instM(bone, 'vernierPin', 'accent', xform([Math.sin(ja) * gR * 0.83, gy + sgn * 0.022, Math.cos(ja) * gR * 0.83], [sgn > 0 ? 0 : PI, 0, 0]), [0.0042, 0.01, 0.0042]);
        }
      }
    }
    for (const ang of [112.5, 157.5, -157.5, -112.5]) {
      const a = ang * DEG;
      for (const [y0, y1] of [[-1.4, 0.1], [0.52, 1.02], [3.22, 4.48]]) {
        const bays = Math.max(2, Math.round((y1 - y0) / 0.36)), step = (y1 - y0) / bays;
        for (let k = 0; k < bays; k += 1) {
          const ym = y0 + (k + 0.5) * step, ry = (0.46 - 0.06 * ((ym + 2.2) / 7)) * Math.cos(7.5 * DEG);
          const pm = xform([Math.sin(a) * ry, ym, Math.cos(a) * ry], [0, a, 0]);
          b.add('spine', 'obsidian', box(0.22, step * 0.72, 0.018), xform([0, 0, 0.002]).premultiply(pm), { base: 0.5, recess: 0.22 });
          for (let f = -2; f <= 2; f += 1) b.instM('spine', 'microFin', 'carbon', xform([0, f * step * 0.14, 0.014], [0, 0, HPI]).premultiply(pm), [0.014, 0.22, 0.022]);
          for (const sx of [-0.11, 0.11]) b.bolt('spine', 'steel', xform([sx, 0, 0.018], [HPI, 0, 0]).premultiply(pm), 0.0046, 0.006);
        }
      }
    }
  }

  // 4 Backbone Conduits + Craft Sleeve + 5 Flanged Chapter Collars + 4 Year Plaque Bezels
  const chDefs = [{ a: -67.5, k: 'a' }, { a: -22.5, k: 'b' }, { a: 22.5, k: 'ai' }, { a: 67.5, k: 'c' }];
  const nMat = (k) => (k === 'a' ? 'conduitA' : k === 'b' ? 'conduitB' : 'conduitC');
  const strip = (ang, y0, y1, mat, r, w = 0.055, d = 0.03, ao = {}) => {
    const a = ang * DEG;
    b.add('spine', mat, box(w, y1 - y0, d), xform([Math.sin(a) * r, (y0 + y1) / 2, Math.cos(a) * r], [0, a, 0]), ao);
  };
  for (const def of chDefs) {
    const a = def.a * DEG;
    strip(def.a, -2.15, 4.75, 'obsidian', faceR - 0.006, 0.1, 0.026, { base: 0.55, recess: 0.18 });
    if (def.k === 'ai') {
      strip(def.a, -2.1, CRAFT_LO, 'accent', faceR + 0.004, 0.056, 0.032, { base: 1 });
      strip(def.a, CRAFT_HI, 4.75, 'accentBright', faceR + 0.004, 0.072, 0.034, { base: 1 });
      strip(def.a, CRAFT_LO + 0.04, CRAFT_HI - 0.04, 'obsidian', sleeveR, 0.085, 0.048, { base: 0.58, recess: 0.15 });
      for (let i = 0; i < 3; i += 1) strip(def.a, CRAFT_LO + 0.32 + i * 0.56, CRAFT_LO + 0.362 + i * 0.56, 'accentDim', sleeveR + 0.018, 0.05, 0.024, { base: 1 });
    } else {
      strip(def.a, -2.1, 4.75, nMat(def.k), faceR + 0.004, 0.046, 0.03, { base: 0.92 });
      strip(def.a, CRAFT_LO + 0.04, CRAFT_HI - 0.04, nMat(def.k), sleeveR, 0.042, 0.032, { base: 0.92 });
    }
    if (hi) {
      for (const sx of [-0.056, 0.056]) b.add('spine', 'steel', box(0.016, 6.85, 0.038), xform([Math.sin(a) * (faceR + 0.004) + Math.cos(a) * sx, 1.3, Math.cos(a) * (faceR + 0.004) - Math.sin(a) * sx], [0, a, 0]), { base: 0.86, creaseYs: collarYs });
      for (let k = 0; k < 116; k += 1) {
        const y = -2.05 + (k / 115) * 6.7;
        if (collarYs.some((cy) => Math.abs(y - cy) < 0.09)) continue;
        const cr = y > CRAFT_LO + 0.04 && y < CRAFT_HI - 0.04 ? sleeveR + 0.01 : faceR + 0.016;
        const cm = xform([Math.sin(a) * cr, y, Math.cos(a) * cr], [0, a, 0]);
        b.instM('spine', 'cableCollar', 'conduitB', cm, [0.021, 0.016, 0.018]);
        if (k % 3 === 0) for (const sx of [-0.052, 0.052]) b.bolt('spine', 'steel', xform([sx, 0, 0.02], [HPI, 0, 0]).premultiply(cm), 0.0046, 0.006);
      }
    }
  }
  if (hi) {
    for (let i = 0; i < 8; i += 1) b.add('spine', 'steel', cBox(0.042, 1.74, 0.046, 0.008), xform([Math.sin(i * 45 * DEG) * 0.555, 2.1, Math.cos(i * 45 * DEG) * 0.555], [0, i * 45 * DEG, 0]), { base: 0.92 });
    for (const ang of [112.5, 157.5, -157.5, -112.5]) {
      const a = ang * DEG, vm = xform([Math.sin(a) * (sleeveR - 0.004), 2.1, Math.cos(a) * (sleeveR - 0.004)], [0, a, 0]);
      b.add('spine', 'obsidian', box(0.24, 0.84, 0.022), vm, { base: 0.48, recess: 0.25 });
      for (let s = 0; s < 24; s += 1) b.instM('spine', 'microFin', 'carbon', xform([0, -0.38 + s * (0.76 / 23), 0.022], [0.42, 0, HPI]).premultiply(vm), [0.016, 0.22, 0.036]);
    }
    for (const [ang, dy] of [[-45, 2.52], [45, 2.52], [-45, 1.56], [45, 1.56]]) {
      const a = ang * DEG, dm = xform([Math.sin(a) * (sleeveR + 0.008), dy, Math.cos(a) * (sleeveR + 0.008)], [0, a, 0]);
      b.add('spine', 'obsidian', cyl(0.064, 0.064, 0.018, 16), xform([0, 0, 0.014], [HPI, 0, 0]).premultiply(dm), { base: 0.5 });
      b.add('spine', 'accent', box(0.052, 0.008, 0.008), xform([0.01, 0.01, 0.026], [0, 0, 0.65]).premultiply(dm), { base: 1 });
      for (const sc of [0.072, 0.058, 0.044]) b.instM('spine', 'opticRing', 'brass', xform([0, 0, 0.02]).premultiply(dm), [sc, sc, 0.028]);
      for (let k = 0; k < 6; k += 1) b.bolt('spine', 'steel', xform([Math.cos((k / 6) * PI * 2) * 0.084, Math.sin((k / 6) * PI * 2) * 0.084, 0.018], [HPI, 0, 0]).premultiply(dm), 0.0038, 0.0055);
    }
  }
  collarYs.forEach((cy, i) => {
    const seg = hi ? 48 : 16;
    b.add('spine', 'steel', cyl(0.635, 0.635, 0.1, seg), xform([0, cy, 0]), { base: 0.92, creaseYs: [cy - 0.05, cy + 0.05] });
    b.add('spine', 'brass', cyl(0.6, 0.645, 0.03, seg), xform([0, cy + 0.065, 0]), { base: 0.95 });
    b.add('spine', collarGlow[i], cyl(0.648, 0.648, 0.013, seg, true), xform([0, cy - 0.018, 0]), { base: 1 });
    if (hi) {
      b.add('spine', 'carbon', cyl(0.66, 0.615, 0.032, 48), xform([0, cy - 0.066, 0]), { base: 0.84 });
      b.boltRing('spine', 'steel', 36, 0.56, cy + 0.078, 0.0072, 0.01);
      b.boltRing('spine', 'carbon', 36, 0.56, cy - 0.08, 0.0072, 0.01, null, PI);
      b.gearRing('spine', 'steel', 64, 0.642, cy + 0.02, 0.02, 0.036, 0.024);
      for (let k = 0; k < 48; k += 1) b.instM('spine', 'vernierPin', 'accent', xform([Math.sin((k / 48) * PI * 2) * 0.652, cy - 0.042, Math.cos((k / 48) * PI * 2) * 0.652], [HPI, (k / 48) * PI * 2, 0]), [0.0036, 0.01, 0.0036]);
    }
  });
  if (hi) {
    const pa = -45 * DEG;
    for (const py of [-1.35, 0.62, 1.45, 3.25]) {
      const r = py > CRAFT_LO && py < CRAFT_HI ? 0.556 : 0.468 - 0.06 * ((py + 2.2) / 7), pm = xform([Math.sin(pa) * r, py, Math.cos(pa) * r], [0, pa, 0]);
      b.add('spine', 'steel', cBox(0.41, 0.185, 0.022, 0.006), xform([0, 0, -0.006]).premultiply(pm), { base: 0.86 });
      for (const sy of [-0.08, 0.08]) b.add('spine', 'brass', cBox(0.415, 0.024, 0.03, 0.005), xform([0, sy, 0.002]).premultiply(pm), { base: 0.95 });
      for (const sx of [-0.194, 0.194]) b.add('spine', 'brass', cBox(0.026, 0.14, 0.03, 0.005), xform([sx, 0, 0.002]).premultiply(pm), { base: 0.95 });
      for (const sx of [-0.192, -0.064, 0.064, 0.192]) for (const sy of [-0.078, 0.078]) b.bolt('spine', 'steel', xform([sx, sy, 0.018], [HPI, 0, 0]).premultiply(pm), 0.0042, 0.0055);
    }
  }
  const aiAng = 22.5 * DEG;
  for (let i = 0; i < 3; i += 1) {
    const r = faceR + 0.04 + i * 0.05, bm = xform([Math.sin(aiAng) * r, 4.45 + i * 0.05, Math.cos(aiAng) * r], [0, aiAng, (i - 1) * 0.32]);
    b.add('spine', 'accentBright', box(0.035, 0.9, 0.014), bm, { base: 1 });
    if (hi) b.add('spine', 'steel', cBox(0.065, 0.12, 0.045, 0.008), xform([0, -0.44, 0]).premultiply(bm), { base: 0.88 });
  }
  for (const spec of ARM_SPECS) {
    const sc = Math.max(0.62, Math.min(1.24, spec.segments[0].r0 / 0.22));
    const am = xform([0, spec.y, 0], [0, spec.yaw * DEG, 0]), cm = xform([0, 0, 0], [0, -spec.yaw * DEG, 0]).premultiply(am);
    b.add('spine', 'carbon', cyl(0.58, 0.58, 0.18 * sc, hi ? 32 : 12), cm, { base: 0.86 });
    b.add('spine', 'steel', hi ? cBox(0.5, 0.38 * sc, 0.38 * sc, 0.042 * sc, 2) : box(0.5, 0.38 * sc, 0.38 * sc), xform([0.6, 0, 0]).premultiply(am), { base: 0.92 });
    b.add('spine', spec.role === 'accent' ? 'accent' : 'rimTick', box(0.06, 0.055 * sc, 0.022), xform([0.85, 0.2 * sc, 0.18 * sc]).premultiply(am), { base: 1 });
    if (hi) {
      for (const sy of [-0.095 * sc, 0.095 * sc]) b.add('spine', 'steel', cyl(0.6, 0.6, 0.024, 32), xform([0, sy, 0]).premultiply(cm), { base: 0.9 });
      for (let k = 0; k < 16; k += 1) b.bolt('spine', 'steel', xform([0.845, Math.sin((k / 16) * PI * 2) * 0.145 * sc, Math.cos((k / 16) * PI * 2) * 0.145 * sc], [0, 0, -HPI]).premultiply(am), 0.0058 * sc, 0.008 * sc);
      b.boltRing('spine', 'carbon', 20, 0.54, 0.108 * sc, 0.0056, 0.0078, cm);
      for (let f = 0; f < 20; f += 1) {
        const fx = 0.39 + f * (0.42 / 19);
        b.instM('spine', 'microFin', 'carbon', xform([fx, 0.21 * sc, 0]).premultiply(am), [0.01, 0.05 * sc, 0.31 * sc]);
        b.instM('spine', 'microFin', 'carbon', xform([fx, -0.205 * sc, 0], [PI, 0, 0]).premultiply(am), [0.01, 0.044 * sc, 0.31 * sc]);
      }
      for (let f = 0; f < 14; f += 1) b.instM('spine', 'microFin', 'carbon', xform([0.42 + f * (0.36 / 13), 0, 0.205 * sc], [HPI, 0, 0]).premultiply(am), [0.011, 0.036 * sc, 0.24 * sc]);
      const jm = xform([0.56, -0.02, -0.215 * sc]).premultiply(am);
      b.add('spine', 'carbon', cBox(0.26, 0.2 * sc, 0.08 * sc, 0.01), jm, { base: 0.84 });
      for (const cx of [-0.07, 0, 0.07]) {
        b.add('spine', 'brass', cyl(0.02 * sc, 0.02 * sc, 0.05 * sc, 10), xform([cx, -0.12 * sc, -0.01]).premultiply(jm), { base: 0.94 });
        b.instM('spine', 'opticRing', 'brass', xform([cx, -0.145 * sc, -0.01], [HPI, 0, 0]).premultiply(jm), [0.024 * sc, 0.024 * sc, 0.016]);
      }
    }
  }
}

const segR = (seg, t) => seg.r0 * Math.pow(seg.r1 / seg.r0, Math.pow(t, 0.85));
const segY = (seg, t) => seg.arch * Math.sin(t * PI);

function addHarmonicJointDrum(b, bone, r, segIdx, hi, pMat, sMat) {
  const rad = r * 1.15, w = r * 2.1, teeth = Math.max(18, Math.round(r * 260));
  const br = Math.max(0.0022, Math.min(0.0058, r * 0.032)), vr = Math.max(0.0016, Math.min(0.0038, r * 0.022));
  const tw = Math.max(0.0032, ((2 * PI * rad * 1.12) / teeth) * 0.42);
  if (segIdx === 0) {
    b.add(bone, sMat, cyl(rad, rad, w, hi ? 36 : 12), xform([0, 0, 0], [HPI, 0, 0]), { base: 0.84 });
    if (!hi) return;
    const zRot = xform([0, 0, 0], [HPI, 0, 0]);
    b.gearRing(bone, 'brass', teeth, rad * 1.06, w * 0.16, tw, w * 0.18, r * 0.12, zRot);
    b.gearRing(bone, 'steel', teeth, rad * 1.06, -w * 0.16, tw, w * 0.18, r * 0.12, zRot, PI / teeth);
    for (const sz of [-w * 0.52, w * 0.52]) {
      b.add(bone, pMat, cyl(rad * 0.84, rad * 0.92, r * 0.22, 32), xform([0, 0, sz], [HPI, 0, 0]), { base: 0.94 });
      b.add(bone, pMat, tor(rad * 1.04, r * 0.045, 8, 32), xform([0, 0, sz - Math.sign(sz) * r * 0.04]), { base: 0.96 });
      for (const sc of [rad * 0.86, rad * 0.54]) b.instM(bone, 'opticRing', 'brass', xform([0, 0, sz + Math.sign(sz) * r * 0.13]), [sc, sc, r * 0.18]);
      const bn = Math.max(8, Math.round(r * 78));
      for (let k = 0; k < bn; k += 1) {
        const a = (k / bn) * PI * 2;
        b.bolt(bone, 'steel', xform([Math.cos(a) * rad * 0.68, Math.sin(a) * rad * 0.68, sz + Math.sign(sz) * r * 0.11], [sz > 0 ? HPI : -HPI, 0, 0]), br, br * 1.38);
      }
    }
    const vn = Math.max(12, Math.round(r * 130));
    for (let k = 0; k < vn; k += 1) {
      const a = (k / vn) * PI * 2;
      b.instM(bone, 'vernierPin', 'accent', xform([Math.cos(a) * rad * 1.09, Math.sin(a) * rad * 1.09, 0], [0, 0, a - HPI]), [vr, Math.max(0.0045, r * 0.055), vr]);
    }
    return;
  }
  b.add(bone, pMat, cyl(rad, rad, w, hi ? 36 : 12), null, { base: 0.92 });
  b.add(bone, sMat, cyl(rad * 0.78, rad * 0.78, w * 0.95, hi ? 32 : 8), xform([0, 0, 0], [HPI, 0, 0]), { base: 0.8 });
  if (!hi) return;
  b.add(bone, sMat, cyl(rad * 1.08, rad * 1.08, w * 0.36, 36), null, { base: 0.72, recess: 0.12 });
  for (const sy of [-w * 0.52, w * 0.52]) {
    b.add(bone, sMat, cyl(rad * 0.58, rad * 0.64, r * 0.22, 32), xform([0, sy + Math.sign(sy) * r * 0.05, 0]), { base: 0.72 });
    b.add(bone, pMat, tor(rad * 1.04, r * 0.045, 8, 32), xform([0, sy, 0], [HPI, 0, 0]), { base: 0.95 });
    for (const sc of [rad * 0.9, rad * 0.58]) b.instM(bone, 'opticRing', 'brass', xform([0, sy + Math.sign(sy) * r * 0.05, 0], [HPI, 0, 0]), [sc, sc, r * 0.2]);
    b.boltRing(bone, 'steel', Math.max(8, Math.round(r * 100)), rad * 0.72, sy + Math.sign(sy) * r * 0.09, br, br * 1.38, null, sy > 0 ? 0 : PI);
  }
  b.gearRing(bone, 'brass', teeth, rad * 1.11, w * 0.11, tw, w * 0.16, r * 0.11);
  b.gearRing(bone, 'steel', teeth, rad * 1.11, -w * 0.11, tw, w * 0.16, r * 0.11, null, PI / teeth);
  const vn = Math.max(12, Math.round(r * 150));
  for (let k = 0; k < vn; k += 1) {
    const a = (k / vn) * PI * 2;
    b.instM(bone, 'vernierPin', 'accent', xform([Math.cos(a) * rad * 1.14, 0, Math.sin(a) * rad * 1.14], [0, -a, -HPI]), [vr, Math.max(0.0045, r * 0.062), vr]);
  }
}

function addCounterweightYoke(b, bone, cw, seg, hi, pMat, sMat) {
  if (cw <= 0) return;
  const r0 = seg.r0, sgnY = seg.pitch >= 0 ? -1 : 1;
  const oy = sgnY * (r0 * 1.18 + 0.14 * cw), ox = -(0.08 + 0.14 * cw);
  const bw = 0.26 + 0.22 * cw, bh = r0 * 1.48, bd = r0 * 1.85;
  for (const sz of [-r0 * 0.84, r0 * 0.84]) {
    b.add(bone, pMat, rodBetween(v3(0.05, 0, sz), v3(ox, oy, sz * 0.88), r0 * 0.24, hi ? 12 : 5), null, { base: 0.94 });
    b.add(bone, pMat, rodBetween(v3(r0 * 0.55, sgnY * r0 * 0.35, sz * 0.88), v3(ox + bw * 0.26, oy, sz * 0.84), r0 * 0.16, hi ? 10 : 4), null, { base: 0.9 });
  }
  const tilt = sgnY * 0.26;
  const bm = xform([ox, oy, 0], [0, 0, tilt]);
  b.add(bone, sMat, hi ? cBox(bw, bh, bd, Math.min(0.04, r0 * 0.16), 2) : box(bw, bh, bd), bm, { base: 0.48, recess: 0.24 });
  b.add(bone, sMat, hi ? cBox(bw * 0.54, bh * 0.72, bd * 0.82, Math.min(0.028, r0 * 0.12), 2) : box(bw * 0.54, bh * 0.72, bd * 0.82), xform([-bw * 0.62, sgnY * bh * 0.08, 0]).premultiply(bm), { base: 0.46, recess: 0.25 });
  b.add(bone, pMat, hi ? cBox(bw * 0.24, bh * 1.1, bd * 1.1, 0.014, 2) : box(bw * 0.24, bh * 1.1, bd * 1.1), xform([bw * 0.22, 0, 0]).premultiply(bm), { base: 0.95 });
  if (!hi) return;
  for (let f = 0; f < 12; f += 1) {
    const fx = -bw * 0.4 + f * ((bw * 0.8) / 11);
    b.instM(bone, 'microFin', 'carbon', xform([fx, sgnY * bh * 0.56, 0], [sgnY > 0 ? 0 : PI, 0, 0]).premultiply(bm), [0.011, r0 * 0.26, bd * 0.84]);
  }
  for (const sz of [-bd * 0.52, bd * 0.52]) {
    b.instM(bone, 'opticRing', 'brass', xform([0, 0, sz]).premultiply(bm), [bh * 0.36, bh * 0.36, 0.036]);
    b.instM(bone, 'opticRing', 'brass', xform([0, 0, sz]).premultiply(bm), [bh * 0.2, bh * 0.2, 0.042]);
    for (let g = 0; g < 6; g += 1) b.instM(bone, 'gearTooth', 'brass', xform([-bw * 0.32 + g * (bw * 0.13), sgnY * bh * 0.34, sz], [sz > 0 ? 0 : PI, 0, 0]).premultiply(bm), [bw * 0.09, 0.018, bh * 0.2]);
    for (const bx of [-bw * 0.34, 0, bw * 0.34]) for (const by of [-bh * 0.34, bh * 0.34]) {
      b.bolt(bone, 'steel', xform([bx, by, sz + Math.sign(sz) * 0.012], [sz > 0 ? HPI : -HPI, 0, 0]).premultiply(bm), 0.0054, 0.0076);
    }
  }
}

function addOrganicHull(b, bone, seg, hi, pMat, sMat) {
  const N = hi ? 6 : 3, { len, style, r0 } = seg;
  if (style === 'boom' || style === 'crank' || style === 'whip') {
    const zScale = style === 'whip' ? 0.72 : 0.84;
    const st = hi ? 16 : 5, rSeg = hi ? 20 : 10, subSeg = hi ? 14 : 8;
    const rFn = (t) => segR(seg, t), yFn = (t) => segY(seg, t);
    b.add(bone, pMat, smoothLoftLimb(len, rFn, yFn, st, rSeg, zScale, 0, 1.0), null, { base: 0.94 });
    b.add(bone, pMat, smoothLoftLimb(len, rFn, yFn, st, subSeg, 0.9, 0.86, 0.24), null, { base: 0.97 });
    b.add(bone, sMat, smoothLoftLimb(len, rFn, yFn, st, subSeg, 0.72, -0.44, 0.48), null, { base: 0.58, recess: 0.22 });
    if (hi) {
      for (let i = 1; i < N; i += 1) {
        const t0 = i / N, tm = (i - 0.5) / N;
        const ribR = segR(seg, t0), rm = segR(seg, tm);
        const px = t0 * len, py = segY(seg, t0);
        b.add(bone, pMat, cBox(Math.max(0.014, ribR * 0.16), ribR * 2.08, ribR * zScale * 2.08, Math.max(0.003, ribR * 0.04)), xform([px, py, 0]), { base: 0.9 });
        const br = Math.max(0.0024, Math.min(0.005, ribR * 0.032));
        for (const sz of [-ribR * zScale * 1.04, ribR * zScale * 1.04]) {
          for (const sy of [-ribR * 0.65, 0, ribR * 0.65]) b.bolt(bone, 'steel', xform([px, py + sy, sz], [sz > 0 ? HPI : -HPI, 0, 0]), br, br * 1.35);
          b.instM(bone, 'microFin', 'carbon', xform([px - (len / N) * 0.45, py, sz * 0.86], [0, 0, 0.58]), [Math.max(0.006, rm * 0.06), rm * 1.35, rm * 0.32]);
        }
      }
    }
    if (style === 'crank') {
      const kx = len * 0.46, ky = segY(seg, 0.46), kr = segR(seg, 0.46);
      b.add(bone, sMat, hi ? cBox(kr * 1.45, kr * 2.45, kr * 1.55, kr * 0.1, 2) : box(kr * 1.45, kr * 2.45, kr * 1.55), xform([kx, ky + kr * 0.28, 0], [0, 0, 0.22]), { base: 0.8 });
      if (hi) {
        for (const sz of [-kr * 0.84, kr * 0.84]) b.instM(bone, 'opticRing', 'brass', xform([kx, ky + kr * 0.28, sz]), [kr * 0.72, kr * 0.72, kr * 0.16]);
      }
    }
    if (hi && style === 'whip') {
      const fins = 26;
      for (let f = 0; f < fins; f += 1) {
        const t = 0.06 + (f / (fins - 1)) * 0.88, r = segR(seg, t), y = segY(seg, t);
        b.instM(bone, 'microFin', 'carbon', xform([t * len, y + r * 1.05, 0]), [0.008, r * 0.65, r * 1.1]);
        b.instM(bone, 'vernierPin', 'accent', xform([t * len, y + r * 1.38, 0]), [0.0022, Math.max(0.005, r * 0.14), 0.0022]);
      }
    }
    return;
  }
  if (style === 'truss' || style === 'pantograph') {
    const bays = Math.max(4, Math.round(len / Math.max(0.16, r0 * 1.75)));
    const sgnC = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    const cPt = (t, sy, sz) => { const r = segR(seg, t); return v3(t * len, segY(seg, t) + sy * r * 0.82, sz * r * 0.72); };
    for (let i = 0; i < bays; i += 1) {
      const t0 = i / bays, t1 = (i + 1) / bays, rm = segR(seg, (t0 + t1) * 0.5), fl = i % 2 === 0;
      const lr = Math.max(0.0055, rm * 0.21), dr = Math.max(0.0038, rm * 0.11);
      sgnC.forEach(([sy, sz], c) => {
        b.add(bone, c % 2 === 0 ? pMat : sMat, rodBetween(cPt(t0, sy, sz), cPt(t1, sy, sz), lr, hi ? 10 : 4), null, { base: c % 2 === 0 ? 0.95 : 0.78 });
      });
      const fA = cPt(t0, fl ? -1 : 1, 1), fB = cPt(t1, fl ? 1 : -1, 1);
      b.add(bone, pMat, rodBetween(fA, fB, dr, hi ? 8 : 5), null, { base: 0.9 });
      b.add(bone, pMat, rodBetween(cPt(t0, fl ? 1 : -1, -1), cPt(t1, fl ? -1 : 1, -1), dr, hi ? 8 : 5), null, { base: 0.82 });
      if (hi) {
        b.add(bone, sMat, rodBetween(cPt(t0, 1, fl ? -1 : 1), cPt(t1, 1, fl ? 1 : -1), dr * 0.9, 8), null, { base: 0.72, recess: 0.12 });
        b.add(bone, sMat, rodBetween(cPt(t0, -1, fl ? 1 : -1), cPt(t1, -1, fl ? -1 : 1), dr * 0.9, 8), null, { base: 0.66, recess: 0.15 });
        b.collarLine(bone, 'steel', fA, fB, 3, dr * 1.15, dr * 1.6);
        if (i > 0) {
          const r = segR(seg, t0), y = segY(seg, t0);
          b.add(bone, pMat, cBox(Math.max(0.012, r * 0.18), r * 1.76, r * 1.56, Math.max(0.0025, r * 0.04)), xform([t0 * len, y, 0]), { base: 0.88 });
          const br = Math.max(0.002, Math.min(0.0044, r * 0.036));
          for (const [sy, sz] of sgnC) b.bolt(bone, 'steel', xform([t0 * len, y + sy * r * 0.82, sz * r * 0.8], [sz > 0 ? HPI : -HPI, 0, 0]), br, br * 1.35);
          b.instM(bone, 'microFin', 'carbon', xform([t0 * len, y, 0], [HPI, 0, 0]), [Math.max(0.007, r * 0.12), r * 1.38, r * 0.16]);
        }
      }
    }
    return;
  }
  // style === 'needle': ultra-delicate watchmaker dual/tri-quill parallel tapered wires + jewelled micro-ferrules
  const qN = hi ? 5 : 2;
  for (let i = 0; i < qN; i += 1) {
    const t0 = i / qN, t1 = (i + 1) / qN, rA = segR(seg, t0), rB = segR(seg, t1), y0 = segY(seg, t0), y1 = segY(seg, t1);
    const wA = Math.max(0.006, rA * 0.24), wB = Math.max(0.005, rB * 0.24);
    for (const sz of [-1, 1]) {
      b.add(bone, pMat, taperedLimb(v3(t0 * len, y0, sz * rA * 0.72), v3(t1 * len, y1, sz * rB * 0.72), wA, wB, 6, 1), null, { base: 0.96 });
    }
    b.add(bone, pMat, taperedLimb(v3(t0 * len, y0 + rA * 0.68, 0), v3(t1 * len, y1 + rB * 0.68, 0), wA * 0.72, wB * 0.72, 5, 1), null, { base: 0.98 });
    if (hi && i > 0) {
      b.add(bone, sMat, cBox(Math.max(0.012, rA * 0.34), rA * 1.48, rA * 1.72, 0.003), xform([t0 * len, y0 + rA * 0.16, 0]), { base: 0.82 });
      b.instM(bone, 'opticRing', 'brass', xform([t0 * len, y0, 0], [0, HPI, 0]), [rA * 1.05, rA * 1.05, Math.max(0.014, rA * 0.32)]);
      b.instM(bone, 'vernierPin', 'accent', xform([t0 * len, y0 + rA * 0.95, 0]), [0.002, Math.max(0.006, rA * 0.26), 0.002]);
    }
  }
}

function addPantographAndCrank(b, bone, seg, hi, pMat, sMat) {
  const { len, r0, r1 } = seg, rodR = Math.max(0.0048, (r0 + r1) * 0.078);
  const pairs = [
    [v3(len * 0.07, r0 * 1.22, r0 * 0.36), v3(len * 0.93, r1 * 1.22, r1 * 0.36), v3(0, 0, r0 * 0.36), v3(len, 0, r1 * 0.36)],
    [v3(len * 0.09, -r0 * 1.06, -r0 * 0.36), v3(len * 0.91, -r1 * 1.06, -r1 * 0.36), v3(0, 0, -r0 * 0.36), v3(len, 0, -r1 * 0.36)],
  ];
  for (const [a, c, piv0, piv1] of pairs) {
    b.add(bone, pMat, rodBetween(a, c, rodR, hi ? 12 : 5), null, { base: 0.95 });
    b.add(bone, pMat, rodBetween(piv0, a, rodR * 1.35, hi ? 10 : 6), null, { base: 0.92 });
    b.add(bone, pMat, rodBetween(piv1, c, rodR * 1.25, hi ? 10 : 6), null, { base: 0.92 });
    const mid0 = v3(0, 0, 0).lerpVectors(a, c, 0.42), mid1 = v3(0, 0, 0).lerpVectors(a, c, 0.58);
    b.add(bone, sMat, rodBetween(mid0, mid1, rodR * 1.85, hi ? 12 : 6), null, { base: 0.72, recess: 0.12 });
    if (hi) {
      const qAxis = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), v3(0, 0, 0).subVectors(c, a).normalize());
      for (const ep of [a, c]) {
        b.add(bone, sMat, cyl(rodR * 2.1, rodR * 2.1, rodR * 2.8, 10), xform([ep.x, ep.y, ep.z], [HPI, 0, 0]), { base: 0.82 });
        b.instM(bone, 'opticRing', 'brass', xform([ep.x, ep.y, ep.z]), [rodR * 2.3, rodR * 2.3, rodR * 2.6]);
      }
      for (const mp of [mid0, mid1]) b.inst(bone, 'opticRing', 'brass', [mp.x, mp.y, mp.z], [qAxis.x, qAxis.y, qAxis.z, qAxis.w], [rodR * 2.15, rodR * 2.15, rodR * 2.4]);
      b.collarLine(bone, 'steel', a, mid0, Math.max(3, Math.round(len * 5)), rodR * 1.3, rodR * 1.2);
      b.collarLine(bone, 'steel', mid1, c, Math.max(3, Math.round(len * 5)), rodR * 1.3, rodR * 1.2);
    }
  }
}

function addHydraulicActuator(b, bone, p0, p1, r, hi, pMat, sMat) {
  const dir = v3(0, 0, 0).subVectors(p1, p0), len = Math.max(0.06, dir.length()), u = dir.clone().divideScalar(len);
  const pEnd = p0.clone().addScaledVector(u, len * 0.56);
  const rodR = Math.max(0.008, r * 0.14), barR = Math.max(0.015, r * 0.27);
  b.add(bone, pMat, rodBetween(p0, p1, rodR, hi ? 12 : 6), null, { base: 0.96 });
  b.add(bone, sMat, rodBetween(p0, pEnd, barR, hi ? 12 : 8), null, { base: 0.78 });
  for (const ep of [p0, p1]) b.add(bone, pMat, cyl(barR * 0.85, barR * 0.85, barR * 1.9, hi ? 14 : 8), xform([ep.x, ep.y, ep.z], [HPI, 0, 0]), { base: 0.9 });
  if (!hi) return;
  const qRing = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), u);
  for (const frac of [0.05, 0.54]) {
    const gp = p0.clone().addScaledVector(u, len * frac);
    b.inst(bone, 'opticRing', 'brass', [gp.x, gp.y, gp.z], [qRing.x, qRing.y, qRing.z, qRing.w], [barR * 1.18, barR * 1.18, barR * 0.65]);
  }
  b.collarLine(bone, 'steel', p0.clone().addScaledVector(u, len * 0.08), p0.clone().addScaledVector(u, len * 0.51), Math.max(6, Math.round(len * 14)), barR * 0.82, barR * 0.24);
}

function addCatenaryTendon(b, bone, len, r0, r1, arch, hi, mat) {
  const sag = Math.max(0.08, r0 * 1.15 + Math.abs(arch) * 0.95), tubeR = Math.max(0.006, Math.min(0.022, r0 * 0.105));
  const zOff = -Math.max(0.032, r0 * 0.62);
  const c1 = new THREE.CatmullRomCurve3([
    v3(-r0 * 0.25, -r0 * 0.55, zOff), v3(len * 0.34, -sag + arch * 0.25, zOff * 1.18),
    v3(len * 0.72, -sag * 0.72 + arch * 0.2, zOff * 1.06), v3(len, -r1 * 0.55, -Math.max(0.024, r1 * 0.6)),
  ]);
  b.add(bone, mat, new THREE.TubeGeometry(c1, hi ? 32 : 10, tubeR, hi ? 10 : 5), null, { base: 0.66, recess: 0.14 });
  if (!hi) return;
  b.collarCurve(bone, 'conduitB', c1, Math.max(18, Math.round(len * 28)), tubeR * 0.9, tubeR * 0.72);
  if (r0 >= 0.14) {
    const c2 = new THREE.CatmullRomCurve3([
      v3(-r0 * 0.18, -r0 * 0.66, zOff * 0.7), v3(len * 0.32, -sag * 0.82 + arch * 0.2, zOff * 0.88),
      v3(len * 0.7, -sag * 0.56 + arch * 0.15, zOff * 0.78), v3(len, -r1 * 0.62, -Math.max(0.018, r1 * 0.45)),
    ]);
    b.add(bone, mat, new THREE.TubeGeometry(c2, 24, tubeR * 0.6, 8), null, { base: 0.74 });
    b.collarCurve(bone, 'steel', c2, Math.max(14, Math.round(len * 22)), tubeR * 0.58, tubeR * 0.54);
  }
}

function buildArmSegments(b, spec, idx) {
  const hi = b.hi;
  spec.segments.forEach((seg, s) => {
    const bone = `arm_${idx}_seg${s}`;
    // Material budget: dual steel+carbon on heavy proximal/elbow bones, single primary + rich multi-material GPU instances on distal/micro bones (keeps total drawCalls <= 102)
    const dual = (s === 0 && spec.segments[0].r0 >= 0.14) || (s === 1 && seg.r0 >= 0.14);
    const pMat = s === 3 ? 'brass' : (s === 1 && !dual) ? 'carbon' : 'steel';
    const sMat = dual ? 'carbon' : pMat;

    addHarmonicJointDrum(b, bone, seg.r0, s, hi, pMat, sMat);
    if (s === 0 && spec.counterweight > 0) addCounterweightYoke(b, bone, spec.counterweight, seg, hi, pMat, sMat);
    addOrganicHull(b, bone, seg, hi, pMat, sMat);

    if (seg.style === 'pantograph' || seg.style === 'crank' || (seg.style === 'boom' && seg.r0 >= 0.15 && s === 0)) {
      addPantographAndCrank(b, bone, seg, hi, pMat, sMat);
    }
    if ((s === 0 && seg.r0 >= 0.15) || (s === 1 && seg.style === 'crank')) {
      const hz = seg.r0 * 0.54;
      addHydraulicActuator(b, bone, v3(seg.len * 0.08, -seg.r0 * 1.18, hz), v3(seg.len * 0.74, segY(seg, 0.74) - segR(seg, 0.74) * 1.06, hz * 0.8), seg.r0, hi, pMat, sMat);
      if (s === 0 && seg.r0 >= 0.24) {
        addHydraulicActuator(b, bone, v3(-seg.r0 * 0.18, seg.r0 * 1.16, -hz * 0.85), v3(seg.len * 0.56, segY(seg, 0.56) + segR(seg, 0.56) * 1.15, -hz * 0.7), seg.r0 * 0.86, hi, pMat, sMat);
      }
    }
    if (seg.style !== 'needle' || s === 0) addCatenaryTendon(b, bone, seg.len, seg.r0, seg.r1, seg.arch, hi, sMat);
  });
}

function addLens(b, bone, x, y, z, r, depth, accentMat, blades = 9, teeth = 48) {
  const hi = b.hi;
  b.add(bone, 'carbon', cyl(r * 0.98, r * 1.08, depth, hi ? 24 : 14), xform([x + depth / 2, y, z], [0, 0, -HPI]), { base: 0.86 });
  b.add(bone, 'glass', new THREE.CircleGeometry(r * 0.82, hi ? 24 : 14), xform([x + depth - (hi ? 0.025 : -0.002), y, z], [0, HPI, 0]), { base: 0.95 });
  b.add(bone, accentMat, tor(r * 0.9, r * 0.075, hi ? 8 : 5, hi ? 28 : 16), xform([x + depth + 0.004, y, z], [0, HPI, 0]), { base: 1 });
  b.add(bone, accentMat, new THREE.CircleGeometry(r * 0.18, 12), xform([x + depth - (hi ? 0.018 : -0.006), y, z], [0, HPI, 0]), { base: 1 });
  if (!hi) return;
  b.gearRing(bone, 'steel', teeth, r * 1.1, 0, r * 0.075, depth * 0.22, r * 0.085, xform([x + depth * 0.36, y, z], [0, 0, -HPI]));
  b.gearRing(bone, 'brass', Math.round(teeth * 0.75), r * 1.05, 0, r * 0.06, depth * 0.12, r * 0.06, xform([x + depth * 0.72, y, z], [0, 0, -HPI]));
  for (let e = 0; e < 6; e += 1) b.instM(bone, 'opticRing', 'brass', xform([x + depth * (0.18 + e * 0.15), y, z], [0, HPI, 0]), [r * (0.98 - e * 0.09), r * (0.98 - e * 0.09), 0.025]);
  for (let k = 0; k < blades; k += 1) {
    const a = (k / blades) * PI * 2;
    b.add(bone, 'steel', box(0.008, r * 0.56, r * 0.28), xform([x + depth - 0.012, y + Math.cos(a) * r * 0.52, z + Math.sin(a) * r * 0.52], [-a + 0.42, 0, 0]), { base: 0.64, recess: 0.16, bowlCenter: [x + depth - 0.02, y, z, r * 1.1] });
  }
}

function buildArmHead(b, spec, idx) {
  const hi = b.hi, bone = `arm_${idx}_head`, accentMat = spec.role === 'accent' ? 'accent' : 'secondaryGlow', hx = 0.12;
  const lastR = spec.segments[spec.segments.length - 1].r1, ws = Math.max(0.42, Math.min(1.12, lastR / 0.11));
  if (!hi) b.add(bone, 'brass', cBox(0.16 * ws, 0.16 * ws, 0.16 * ws, 0.02 * ws));
  else {
    b.add(bone, 'steel', cBox(0.055 * ws, 0.22 * ws, 0.22 * ws, 0.009 * ws), xform([-0.035 * ws, 0, 0]), { base: 0.92 });
    b.add(bone, 'carbon', tor(0.082 * ws, 0.017 * ws, 8, 20), xform([0.072 * ws, 0, 0], [0, HPI, 0]), { base: 0.84 });
    for (let k = 0; k < 24; k += 1) {
      const ga = (k / 24) * PI * 2;
      b.instM(bone, 'vernierPin', 'accent', xform([0.072 * ws, Math.cos(ga) * 0.098 * ws, Math.sin(ga) * 0.098 * ws], [-ga, 0, 0]), [0.0024 * ws, (k % 6 === 0 ? 0.0085 : 0.0048) * ws, 0.0024 * ws]);
    }
    for (const sz of [-0.105 * ws, 0.105 * ws]) {
      b.add(bone, 'steel', cBox(0.18 * ws, 0.072 * ws, 0.034 * ws, 0.007 * ws), xform([0.04 * ws, 0, sz]), { base: 0.92 });
      b.instM(bone, 'opticRing', 'brass', xform([0.075 * ws, 0, sz + Math.sign(sz) * 0.02 * ws]), [0.048 * ws, 0.048 * ws, 0.028 * ws]);
      for (let k = 0; k < 10; k += 1) b.bolt(bone, 'steel', xform([0.075 * ws + Math.cos((k / 10) * PI * 2) * 0.035 * ws, Math.sin((k / 10) * PI * 2) * 0.035 * ws, sz + Math.sign(sz) * 0.03 * ws], [sz > 0 ? HPI : -HPI, 0, 0]), Math.max(0.0022, 0.0034 * ws), Math.max(0.0032, 0.005 * ws));
    }
    for (const [pos, rot] of [[[0.055 * ws, 0, 0.16 * ws], [HPI, 0, 0]], [[0.055 * ws, 0.145 * ws, 0], [0, 0, 0]]]) {
      const sm = xform(pos, rot);
      b.add(bone, 'carbon', cyl(0.04 * ws, 0.04 * ws, 0.07 * ws, 12), sm, { base: 0.84 });
      for (let k = 0; k < 10; k += 1) {
        const a = (k / 10) * PI * 2;
        b.instM(bone, 'microFin', 'carbon', xform([Math.cos(a) * 0.044 * ws, 0, Math.sin(a) * 0.044 * ws], [0, -a, 0]).premultiply(sm), [0.007 * ws, 0.06 * ws, 0.015 * ws]);
        b.instM(bone, 'vernierPin', 'accent', xform([Math.cos(a) * 0.03 * ws, 0.038 * ws, Math.sin(a) * 0.03 * ws]).premultiply(sm), [0.0022 * ws, 0.0065 * ws, 0.0022 * ws]);
      }
    }
    const whip = new THREE.CatmullRomCurve3([v3(-0.04 * ws, -0.075 * ws, 0.075 * ws), v3(0.03 * ws, -0.14 * ws, 0.13 * ws), v3(0.11, -0.065 * ws, 0.08 * ws)]);
    b.add(bone, 'carbon', new THREE.TubeGeometry(whip, 14, Math.max(0.006, 0.01 * ws), 6), null, { base: 0.72 });
    b.collarCurve(bone, 'conduitB', whip, 20, Math.max(0.0055, 0.009 * ws), Math.max(0.0055, 0.0085 * ws));
  }

  switch (spec.payload) {
    case 'projector':
      b.add(bone, 'steel', hi ? cBox(0.42, 0.4, 0.86, 0.05, 2) : box(0.42, 0.4, 0.86), xform([hx + 0.32, 0, 0], [0, HPI, 0]), { base: 0.93 });
      addLens(b, bone, hx + 0.74, 0, 0, 0.155, 0.24, accentMat, 9, 72);
      if (hi) {
        for (let f = 0; f < 36; f += 1) b.instM(bone, 'microFin', 'carbon', xform([hx - 0.05 + f * (0.72 / 35), 0.23, 0]), [0.01, 0.075, 0.36]);
        for (let f = 0; f < 20; f += 1) b.instM(bone, 'microFin', 'carbon', xform([hx - 0.13, 0, -0.16 + f * (0.32 / 19)], [0, HPI, 0]), [0.01, 0.32, 0.068]);
        for (const sz of [-0.215, 0.215]) {
          b.add(bone, 'carbon', cBox(0.54, 0.24, 0.018, 0.006), xform([hx + 0.32, 0, sz]), { base: 0.72, recess: 0.12 });
          for (let f = 0; f < 12; f += 1) b.instM(bone, 'microFin', 'carbon', xform([hx + 0.08 + f * 0.044, -0.14, sz], [HPI, 0, 0]), [0.012, 0.036, 0.065]);
          for (const bx of [0.06, 0.24, 0.42, 0.58]) for (const by of [-0.11, 0.11]) b.bolt(bone, 'steel', xform([hx + bx, by, sz + Math.sign(sz) * 0.012], [sz > 0 ? HPI : -HPI, 0, 0]), 0.0048, 0.0065);
        }
        for (const sz of [-0.11, 0.11]) {
          b.add(bone, 'carbon', cyl(0.014, 0.014, 0.88, 10), xform([hx + 0.62, -0.23, sz], [0, 0, HPI]), { base: 0.84 });
          b.collarLine(bone, 'steel', v3(hx + 0.24, -0.23, sz), v3(hx + 0.98, -0.23, sz), 14, 0.013, 0.012);
        }
        const hX = hx + 1.03;
        for (const [p, r, s] of [[[hX, 0.19, 0], [0, 0, 0.24], [0.22, 0.024, 0.36]], [[hX, -0.19, 0], [0, 0, -0.24], [0.22, 0.024, 0.36]], [[hX, 0, 0.19], [0, -0.24, 0], [0.22, 0.36, 0.024]], [[hX, 0, -0.19], [0, 0.24, 0], [0.22, 0.36, 0.024]]]) {
          b.add(bone, 'carbon', cBox(s[0], s[1], s[2], 0.006), xform(p, r), { base: 0.84, bowlCenter: [hx + 0.92, 0, 0, 0.32] });
        }
        b.add(bone, 'accent', box(0.11, 0.048, 0.008), xform([hx + 0.18, 0.1, 0.242]), { base: 1 });
      }
      break;
    case 'niche':
      b.add(bone, 'steel', beam(0.32, 0.1, 0.1, 0.012), xform([hx, 0, 0]), { base: 0.9 });
      b.add(bone, 'brass', extrudeHole(nichePts(1.25, 1.65, 0.45, hi ? 13 : 7), nichePts(0.96, 1.34, 0.36, hi ? 13 : 7), 0.11, 0.018, hi ? 6 : 3), xform([hx + 0.42, 0.15, 0], [0, HPI, 0]), { base: 0.94, bowlCenter: [hx + 0.36, 0.15, 0, 0.95] });
      b.add(bone, 'accent', box(0.022, 0.96, 0.022), xform([hx + 0.4, 0.12, 0]), { base: 1 });
      addLens(b, bone, hx + 0.25, -0.38, 0, 0.09, 0.14, 'accent', 6, 36);
      if (hi) {
        b.add(bone, 'steel', extrudeHole(nichePts(1.1, 1.48, 0.4, 13), nichePts(0.94, 1.32, 0.36, 13), 0.07, 0.012, 6), xform([hx + 0.34, 0.15, 0], [0, HPI, 0]), { base: 0.84, recess: 0.1 });
        b.add(bone, 'carbon', extrudeHole(nichePts(1.01, 1.38, 0.37, 13), nichePts(0.92, 1.29, 0.35, 13), 0.05, 0.008, 6), xform([hx + 0.27, 0.15, 0], [0, HPI, 0]), { base: 0.68, recess: 0.18 });
        for (const sz of [-0.26, 0.26]) {
          b.add(bone, 'brass', box(0.014, 0.88, 0.014), xform([hx + 0.4, 0.12, sz]), { base: 0.94 });
          for (let k = 0; k < 6; k += 1) {
            const p0 = v3(hx + 0.4, -0.28 + k * 0.16, sz), p1 = v3(hx + 0.4, -0.12 + k * 0.16, sz * 0.35);
            b.add(bone, 'steel', rodBetween(p0, p1, 0.006, 5), null, { base: 0.9 });
            b.collarLine(bone, 'conduitB', p0, p1, 8, 0.0062, 0.007);
          }
        }
        for (const pt of nichePts(1.13, 1.52, 0.41, 31)) {
          b.bolt(bone, 'steel', xform([hx + 0.49, 0.15 + pt.y, pt.x], [0, 0, -HPI]), 0.0058, 0.0075);
          b.instM(bone, 'vernierPin', 'accent', xform([hx + 0.47, 0.15 + pt.y * 0.9, pt.x * 0.9], [0, 0, -HPI]), [0.0034, 0.0085, 0.0034]);
        }
        for (const sz of [-0.43, 0.43]) for (const sy of [-0.2, 0.05, 0.3, 0.52]) {
          const nm = xform([hx + 0.38, sy, sz], [Math.sign(sz) * HPI, 0, 0]);
          b.add(bone, 'steel', cyl(0.022, 0.032, 0.08, 10), nm, { base: 0.86 });
          for (const sc of [0.034, 0.024, 0.016]) b.instM(bone, 'opticRing', 'brass', xform([0, -0.04, 0], [HPI, 0, 0]).premultiply(nm), [sc, sc, 0.015]);
        }
        b.add(bone, 'carbon', cBox(0.36, 0.24, 0.075, 0.012), xform([hx + 0.34, -0.78, 0]), { base: 0.82 });
        b.add(bone, 'accent', new THREE.SphereGeometry(0.038, 10, 8), xform([hx + 0.46, 0.99, 0]), { base: 1 });
      }
      break;
    case 'twin':
      b.add(bone, 'carbon', hi ? cBox(0.11, 0.8, 0.52, 0.022) : box(0.11, 0.8, 0.52), xform([hx + 0.08, 0, 0]), { base: 0.85 });
      for (const yy of [-0.21, 0.21]) {
        b.add(bone, 'steel', hi ? cBox(0.3, 0.31, 0.72, 0.04, 2) : box(0.3, 0.31, 0.72), xform([hx + 0.42, yy, 0], [0, HPI, 0]), { base: 0.93 });
        addLens(b, bone, hx + 0.77, yy, 0, 0.112, 0.17, accentMat, 7, 48);
        if (hi) {
          for (const sz of [-0.155, 0.155]) for (let f = 0; f < 16; f += 1) b.instM(bone, 'microFin', 'carbon', xform([hx + 0.12 + f * 0.038, yy, sz], [HPI, 0, 0]), [0.01, 0.035, 0.18]);
          for (const sy of [-0.16, 0.16]) for (let f = 0; f < 16; f += 1) b.instM(bone, 'microFin', 'carbon', xform([hx + 0.12 + f * 0.038, yy + sy, 0]), [0.01, 0.035, 0.22]);
        }
      }
      if (hi) {
        for (const sz of [-0.275, 0.275]) {
          b.add(bone, 'steel', cyl(0.11, 0.11, 0.055, 18), xform([hx + 0.14, 0, sz], [HPI, 0, 0]), { base: 0.92 });
          b.instM(bone, 'opticRing', 'brass', xform([hx + 0.14, 0, sz + Math.sign(sz) * 0.03]), [0.095, 0.095, 0.026]);
          for (let k = 0; k < 12; k += 1) b.bolt(bone, 'steel', xform([hx + 0.14 + Math.cos((k / 12) * PI * 2) * 0.08, Math.sin((k / 12) * PI * 2) * 0.08, sz + Math.sign(sz) * 0.028], [sz > 0 ? HPI : -HPI, 0, 0]), 0.0045, 0.006);
        }
        b.add(bone, 'brass', tor(0.24, 0.012, 6, 20, PI * 0.8), xform([hx + 0.14, 0, 0.27], [0, 0, -PI * 0.4]), { base: 0.96 });
        for (let t = -12; t <= 12; t += 1) b.instM(bone, 'vernierPin', 'accent', xform([hx + 0.14 + Math.cos(t * 0.05) * 0.255, Math.sin(t * 0.05) * 0.255, 0.274], [0, 0, t * 0.05 - HPI]), [0.0032, 0.01, 0.0032]);
        b.add(bone, 'carbon', cBox(0.24, 0.085, 0.18, 0.012), xform([hx + 0.56, 0, 0]), { base: 0.78 });
        b.add(bone, 'accent', new THREE.CircleGeometry(0.018, 12), xform([hx + 0.732, 0, 0], [0, HPI, 0]), { base: 1 });
        const umb = new THREE.CatmullRomCurve3([v3(hx + 0.12, 0.22, -0.1), v3(hx - 0.04, 0.12, -0.18), v3(hx - 0.04, -0.12, -0.18), v3(hx + 0.12, -0.22, -0.1)]);
        b.add(bone, 'carbon', new THREE.TubeGeometry(umb, 18, 0.016, 6), null, { base: 0.74 });
        b.collarCurve(bone, 'conduitB', umb, 48, 0.014, 0.011);
      }
      break;
    case 'ring':
      b.add(bone, 'steel', beam(0.36, 0.095, 0.095, 0.012), xform([hx, 0, 0]), { base: 0.9 });
      b.add(bone, 'brass', tor(0.58, 0.044, hi ? 12 : 6, hi ? 64 : 32), xform([hx + 0.46, 0, 0], [0, HPI, 0]), { base: 0.94 });
      b.add(bone, 'secondaryGlow', tor(0.44, 0.012, 6, hi ? 56 : 28), xform([hx + 0.46, 0, 0], [0, HPI, 0]), { base: 1 });
      addLens(b, bone, hx + 0.32, 0, 0, 0.125, 0.18, 'secondaryGlow', 7, 48);
      if (hi) {
        b.add(bone, 'carbon', tor(0.515, 0.022, 8, 56), xform([hx + 0.46, 0, 0], [0, HPI, 0]), { base: 0.72, recess: 0.15 });
        b.gearRing(bone, 'brass', 144, 0.628, 0, 0.01, 0.024, 0.036, xform([hx + 0.46, 0, 0], [0, 0, -HPI]));
        for (let i = 0; i < 24; i += 1) {
          const a = (i / 24) * PI * 2, pm = xform([hx + 0.46, Math.cos(a) * 0.66, Math.sin(a) * 0.66], [-a, 0, 0]);
          b.add(bone, 'carbon', cBox(0.044, 0.042, 0.044, 0.005), xform([0, -0.015, 0]).premultiply(pm), { base: 0.8 });
          for (const sc of [0.03, 0.022, 0.014]) b.instM(bone, 'opticRing', 'brass', xform([0, 0.022, 0], [HPI, 0, 0]).premultiply(pm), [sc, sc, 0.016]);
          b.instM(bone, 'vernierPin', 'accent', xform([0, 0.032, 0]).premultiply(pm), [0.0032, 0.0095, 0.0032]);
        }
        for (let s = 0; s < 3; s += 1) {
          const a = (s / 3) * PI * 2 + PI / 6, p0 = v3(hx + 0.44, Math.cos(a) * 0.145, Math.sin(a) * 0.145), p1 = v3(hx + 0.46, Math.cos(a) * 0.56, Math.sin(a) * 0.56);
          b.add(bone, 'steel', rodBetween(p0, p1, 0.012, 8), null, { base: 0.92 });
          b.collarLine(bone, 'conduitB', p0, p1, 22, 0.0115, 0.012);
        }
        b.boltRing(bone, 'steel', 24, 0.144, 0, 0.0042, 0.0058, xform([hx + 0.358, 0, 0], [0, 0, -HPI]));
      }
      break;
    case 'reticle': {
      b.add(bone, 'carbon', beam(0.32, 0.1, 0.1, 0.012), xform([hx, 0, 0]), { base: 0.86 });
      const rp = (w, c) => chamferRect(w, w, c).getPoints(1);
      b.add(bone, 'steel', extrudeHole(rp(0.84, 0.12), rp(0.6, 0.08), 0.085, 0.016, 4), xform([hx + 0.4, 0, 0], [0, HPI, 0]), { base: 0.93 });
      b.add(bone, 'accent', box(0.014, 0.6, 0.014), xform([hx + 0.4, 0, 0]), { base: 1 });
      b.add(bone, 'accent', box(0.014, 0.014, 0.6), xform([hx + 0.4, 0, 0]), { base: 1 });
      b.add(bone, 'ceramic', box(0.022, 0.12, 0.32), xform([hx + 0.42, -0.5, 0.1]), { base: 0.95 });
      if (hi) {
        b.add(bone, 'carbon', extrudeHole(rp(0.7, 0.09), rp(0.58, 0.07), 0.055, 0.008, 4), xform([hx + 0.37, 0, 0], [0, HPI, 0]), { base: 0.68, recess: 0.16 });
        for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
          b.add(bone, 'brass', cBox(0.115, 0.18, 0.055, 0.007), xform([hx + 0.4, sy * 0.35, sz * 0.415]), { base: 0.95 });
          b.add(bone, 'brass', cBox(0.115, 0.055, 0.18, 0.007), xform([hx + 0.4, sy * 0.415, sz * 0.35]), { base: 0.95 });
          for (const o of [0.3, 0.36, 0.41]) {
            b.bolt(bone, 'steel', xform([hx + 0.46, sy * o, sz * 0.4], [0, 0, -HPI]), 0.0048, 0.0065);
            b.bolt(bone, 'steel', xform([hx + 0.46, sy * 0.4, sz * o], [0, 0, -HPI]), 0.0048, 0.0065);
          }
          for (const sc of [0.036, 0.024, 0.015]) b.instM(bone, 'opticRing', 'brass', xform([hx + 0.45, sy * 0.33, sz * 0.33], [0, HPI, 0]), [sc, sc, 0.018]);
        }
        for (const [pos, rot] of [[[hx + 0.4, 0.54, 0], [0, 0, 0]], [[hx + 0.4, 0, 0.54], [HPI, 0, 0]]]) {
          const mm = xform(pos, rot);
          b.add(bone, 'steel', cyl(0.044, 0.044, 0.16, 16), mm, { base: 0.92 });
          b.gearRing(bone, 'brass', 36, 0.052, 0.06, 0.006, 0.068, 0.01, mm);
          for (let k = 0; k < 24; k += 1) b.instM(bone, 'vernierPin', 'accent', xform([Math.cos((k / 24) * PI * 2) * 0.048, -0.01, Math.sin((k / 24) * PI * 2) * 0.048], [0, -(k / 24) * PI * 2, -HPI]).premultiply(mm), [0.0026, 0.0075, 0.0026]);
        }
        b.add(bone, 'carbon', cBox(0.28, 0.022, 0.8, 0.006), xform([hx + 0.56, 0.47, 0], [0, 0, -0.22]), { base: 0.84 });
      }
      break;
    }
    case 'flood':
      b.add(bone, 'steel', hi ? cBox(0.34, 0.32, 1.32, 0.04, 2) : box(0.34, 0.32, 1.32), xform([hx + 0.24, 0, 0]), { base: 0.92 });
      if (!hi) {
        b.add(bone, 'accent', box(0.024, 0.2, 1.18), xform([hx + 0.42, 0, 0]));
        break;
      }
      for (let r = 0; r < 4; r += 1) for (let c = 0; c < 8; c += 1) {
        const ey = -0.09 + r * 0.06, ez = -0.525 + c * 0.15;
        b.add(bone, 'accent', cyl(0.02, 0.02, 0.014, 10), xform([hx + 0.408, ey, ez], [0, 0, HPI]), { base: 1 });
        for (const [rad, dx] of [[0.03, 0.422], [0.022, 0.417], [0.014, 0.413], [0.036, 0.408]]) b.instM(bone, 'opticRing', 'brass', xform([hx + dx, ey, ez], [0, HPI, 0]), [rad, rad, 0.014]);
      }
      for (let r = 0; r <= 4; r += 1) b.add(bone, 'carbon', box(0.048, 0.008, 1.22), xform([hx + 0.432, -0.12 + r * 0.06, 0]), { base: 0.72 });
      for (let c = 0; c <= 8; c += 1) b.add(bone, 'carbon', box(0.048, 0.248, 0.008), xform([hx + 0.432, 0, -0.6 + c * 0.15]), { base: 0.72 });
      for (const sy of [-1, 1]) {
        b.add(bone, 'carbon', cBox(0.24, 0.018, 1.26, 0.005), xform([hx + 0.51, sy * 0.24, 0], [0, 0, sy * 0.62]), { base: 0.84 });
        for (let f = 0; f < 32; f += 1) b.instM(bone, 'microFin', 'carbon', xform([hx + 0.24, sy * 0.18, -0.58 + f * (1.16 / 31)], [sy > 0 ? 0 : PI, HPI, 0]), [0.01, 0.045, 0.24]);
      }
      for (const sz of [-1, 1]) {
        b.add(bone, 'carbon', cBox(0.22, 0.28, 0.018, 0.005), xform([hx + 0.5, 0, sz * 0.74], [0, -sz * 0.58, 0]), { base: 0.84 });
        const hc = new THREE.CatmullRomCurve3([v3(hx + 0.14, 0.14, sz * 0.66), v3(hx + 0.12, 0.17, sz * 0.78), v3(hx + 0.12, -0.17, sz * 0.78), v3(hx + 0.14, -0.14, sz * 0.66)]);
        b.add(bone, 'steel', new THREE.TubeGeometry(hc, 14, 0.016, 8), null, { base: 0.92 });
        b.collarCurve(bone, 'conduitB', hc, 22, 0.014, 0.011);
      }
      for (let f = 0; f < 40; f += 1) b.instM(bone, 'microFin', 'carbon', xform([hx + 0.03, 0, -0.6 + f * (1.2 / 39)], [0, HPI, 0]), [0.012, 0.28, 0.08]);
      for (const bz of [-0.36, 0.36]) {
        b.add(bone, 'steel', cyl(0.068, 0.068, 0.24, 16), xform([hx + 0.18, -0.22, bz], [HPI, 0, 0]), { base: 0.9 });
        for (let k = 0; k < 20; k += 1) b.instM(bone, 'opticRing', 'brass', xform([hx + 0.18, -0.22, bz - 0.1 + k * (0.2 / 19)]), [0.078, 0.078, 0.014]);
      }
      break;
  }
}

function buildCrownAndHalo(b) {
  const hi = b.hi;
  b.add('crown', 'steel', cyl(0.72, 0.5, 0.26, hi ? 24 : 8), xform([0, 0.1, 0]), { base: 0.92, creaseYs: [0, 0.24] });
  b.add('crown', 'carbon', cyl(1.02, 0.86, 0.12, hi ? 36 : 20), xform([0, 0.3, 0]), { base: 0.88, creaseYs: [0.24, 0.36] });
  b.add('crown', 'accent', tor(1.02, 0.022, hi ? 8 : 5, hi ? 64 : 32), xform([0, 0.36, 0], [HPI, 0, 0]), { base: 1 });
  if (hi) {
    b.gearRing('crown', 'steel', 120, 0.97, 0.295, 0.016, 0.088, 0.044);
    b.gearRing('crown', 'steel', 96, 0.88, 0.235, 0.018, 0.042, 0.036);
    b.gearRing('crown', 'steel', 64, 0.72, 0.18, 0.02, 0.036, 0.03);
    b.boltRing('crown', 'steel', 48, 0.92, 0.362, 0.006, 0.0085);
    b.boltRing('crown', 'carbon', 32, 0.62, 0.362, 0.0054, 0.0078);
    for (let f = 0; f < 96; f += 1) b.instM('crown', 'microFin', 'carbon', xform([Math.sin((f / 96) * PI * 2) * 0.68, 0.1, Math.cos((f / 96) * PI * 2) * 0.68], [0, (f / 96) * PI * 2, 0]), [0.01, 0.22, 0.055]);
    for (let k = 0; k < 120; k += 1) b.instM('crown', 'vernierPin', 'accent', xform([Math.sin((k / 120) * PI * 2) * 1.04, 0.376, Math.cos((k / 120) * PI * 2) * 1.04]), [0.0034, k % 10 === 0 ? 0.015 : 0.0085, 0.0034]);
  }
  const pOut = new THREE.ExtrudeGeometry(petalShape(0.36, 1.25), { depth: 0.052, bevelEnabled: hi, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 2, curveSegments: hi ? 12 : 5 });
  const pIn = new THREE.ExtrudeGeometry(petalShape(0.28, 0.9), { depth: 0.048, bevelEnabled: hi, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: hi ? 10 : 5 });
  for (const [cnt, geo, tilt, rad, off, mat, w, h] of [[10, pOut, 0.95, 0.62, 0, 'steel', 0.36, 1.25], [7, pIn, 0.42, 0.3, 0.3, 'brass', 0.28, 0.9]]) {
    for (let i = 0; i < cnt; i += 1) {
      const pm = xform([0, 0, rad], [tilt, 0, 0]).premultiply(xform([0, 0.36, 0], [0, (i / cnt) * PI * 2 + off, 0]));
      b.add('crown', mat, geo, pm, { base: 0.94 });
      b.add('crown', 'accent', box(0.016, h * 0.58, 0.018), xform([0, h * 0.48, 0.036]).premultiply(pm), { base: 1 });
      if (hi) {
        b.add('crown', 'carbon', cBox(0.036, h * 0.82, 0.034, 0.006), xform([0, h * 0.44, 0.016]).premultiply(pm), { base: 0.86 });
        for (const [yr, yt, xs] of [[h * 0.24, h * 0.46, w * 0.52], [h * 0.48, h * 0.68, w * 0.36]]) {
          for (const sx of [-1, 1]) b.add('crown', mat === 'steel' ? 'brass' : 'steel', rodBetween(v3(0, yr, 0.026), v3(sx * xs, yt, 0.026), 0.0085, 6), pm, { base: 0.92 });
        }
        const km = xform([0, 0.015, 0.01]).premultiply(pm);
        b.add('crown', 'carbon', cBox(0.11, 0.085, 0.095, 0.01), km, { base: 0.8 });
        b.instM('crown', 'opticRing', 'brass', xform([0, 0, 0], [0, HPI, 0]).premultiply(km), [0.024, 0.024, 0.14]);
        for (const sx of [-0.04, 0.04]) for (const sy of [-0.025, 0.025]) b.bolt('crown', 'steel', xform([sx, sy, 0.052], [HPI, 0, 0]).premultiply(km), 0.0045, 0.0065);
        for (let f = 0; f < 14; f += 1) b.instM('crown', 'microFin', 'carbon', xform([0, h * (0.18 + (f / 13) * 0.64), 0.026], [0, 0, HPI]).premultiply(pm), [0.008, Math.sin((f / 13) * PI) * w * 0.48 + 0.04, 0.024]);
        for (let v = 0; v < 12; v += 1) b.instM('crown', 'vernierPin', 'accent', xform([0, h * (0.2 + (v / 11) * 0.56), 0.048], [HPI, 0, 0]).premultiply(pm), [0.0034, 0.0095, 0.0034]);
      }
    }
  }
  b.add('lotusCore', 'accentBright', new THREE.IcosahedronGeometry(0.28, hi ? 1 : 0), null, { base: 1 });
  if (hi) {
    for (const [rot, rad] of [[[0.42, 0.2, 0.18], 0.365], [[-0.55, 1.15, -0.25], 0.425]]) {
      const gm = xform([0, 0, 0], rot);
      b.add('lotusCore', 'brass', tor(rad, 0.017, 10, 52), gm, { base: 0.94 });
      for (let k = 0; k < 24; k += 1) b.instM('lotusCore', 'opticRing', 'brass', xform([Math.cos((k / 24) * PI * 2) * rad, Math.sin((k / 24) * PI * 2) * rad, 0], [0, HPI, (k / 24) * PI * 2]).premultiply(gm), [0.026, 0.026, 0.018]);
      b.gearRing('lotusCore', 'steel', 48, rad + 0.024, 0, 0.01, 0.018, 0.02, xform([0, 0, 0], [HPI, 0, 0]).premultiply(gm));
    }
  }
  b.add('halo', 'steel', tor(1.5, 0.032, hi ? 10 : 5, hi ? 96 : 32), null, { base: 0.94 });
  b.add('halo', 'accent', tor(1.32, 0.01, hi ? 6 : 4, hi ? 96 : 32), xform([0, 0, 0.01]), { base: 1 });
  if (hi) {
    b.add('halo', 'brass', tor(1.42, 0.014, 8, 84), xform([0, 0, -0.014]), { base: 0.92 });
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * PI * 2, p0 = v3(Math.sin(a) * 1.32, Math.cos(a) * 1.32, 0), p1 = v3(Math.sin(a) * 1.5, Math.cos(a) * 1.5, 0);
      b.add('halo', 'steel', rodBetween(p0, p1, 0.008, 6), null, { base: 0.92 });
      b.collarLine('halo', 'steel', p0, p1, 14, 0.0095, 0.01);
    }
    for (let i = 0; i < 144; i += 1) {
      const a = (i / 144) * PI * 2, maj = i % 12 === 0, h = maj ? 0.16 : i % 6 === 0 ? 0.1 : 0.048;
      b.instM('halo', 'gearTooth', maj ? 'brass' : 'steel', xform([0, 0, 0], [-HPI, 0, 0]).premultiply(xform([Math.sin(a) * (1.53 + h * 0.5), Math.cos(a) * (1.53 + h * 0.5), 0], [0, 0, -a])), [maj ? 0.022 : 0.01, 0.02, h]);
      b.instM('halo', 'vernierPin', 'accent', xform([Math.sin(a) * 1.46, Math.cos(a) * 1.46, 0.022], [HPI, 0, 0]), [0.0034, maj ? 0.015 : 0.0075, 0.0034]);
    }
    for (let i = 0; i < 4; i += 1) {
      const a = i * HPI, nm = xform([Math.sin(a) * 1.5, Math.cos(a) * 1.5, 0], [0, 0, -a]);
      b.add('halo', 'steel', cBox(0.11, 0.11, 0.08, 0.012), nm, { base: 0.94 });
      b.add('halo', 'accent', new THREE.OctahedronGeometry(0.036, 0), xform([0, 0, 0.035]).premultiply(nm), { base: 1 });
      for (const sc of [0.068, 0.048]) b.instM('halo', 'opticRing', 'brass', xform([0, 0, 0.04]).premultiply(nm), [sc, sc, 0.02]);
      for (const sx of [-0.04, 0.04]) for (const sy of [-0.04, 0.04]) {
        b.bolt('halo', 'steel', xform([sx, sy, 0.042], [HPI, 0, 0]).premultiply(nm), 0.0045, 0.006);
        b.bolt('halo', 'carbon', xform([sx, sy, -0.042], [-HPI, 0, 0]).premultiply(nm), 0.0045, 0.006);
      }
    }
  } else {
    for (let i = 0; i < 36; i += 1) b.add('halo', i % 3 === 0 ? 'accent' : 'brass', box(0.018, i % 3 === 0 ? 0.16 : 0.08, 0.018), xform([Math.sin((i / 36) * PI * 2) * 1.62, Math.cos((i / 36) * PI * 2) * 1.62, 0], [0, 0, -(i / 36) * PI * 2]));
  }
  const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const def of [{ a: 20, r: 0.42, h: 2.5, l: 0.06 }, { a: 95, r: 0.5, h: 1.65, l: 0.12 }, { a: 170, r: 0.4, h: 2.15, l: 0.05 }, { a: 250, r: 0.52, h: 1.3, l: 0.14 }, { a: 320, r: 0.46, h: 1.9, l: 0.09 }]) {
    const a = def.a * DEG, mb = xform([Math.sin(a) * def.r, 0.36, Math.cos(a) * def.r], [Math.cos(a) * def.l, 0, -Math.sin(a) * def.l]);
    if (!hi) {
      b.add('crown', 'steel', box(0.045, def.h, 0.045), xform([0, def.h / 2, 0]).premultiply(mb));
      continue;
    }
    for (const [sx, sz] of cs) {
      const p0 = v3(sx * 0.052, 0, sz * 0.052), p1 = v3(sx * 0.022, def.h, sz * 0.022);
      b.add('crown', 'steel', rodBetween(p0, p1, 0.0095, 6), mb, { base: 0.93 });
      b.collarLine('crown', 'conduitB', p0, p1, 36, 0.0085, 0.0085, mb);
    }
    const bays = Math.max(5, Math.round(def.h / 0.24));
    for (let k = 0; k < bays; k += 1) {
      const y0 = (k / bays) * def.h, y1 = ((k + 1) / bays) * def.h, w0 = 0.052 - 0.03 * (k / bays), w1 = 0.052 - 0.03 * ((k + 1) / bays);
      for (let f = 0; f < 4; f += 1) {
        const [ax, az] = cs[f], [bx, bz] = cs[(f + 1) % 4];
        const bl = v3(ax * w0, y0, az * w0), br = v3(bx * w0, y0, bz * w0), tl = v3(ax * w1, y1, az * w1), tr = v3(bx * w1, y1, bz * w1);
        b.add('crown', 'carbon', rodBetween(tl, tr, 0.0055, 5), mb, { base: 0.85 });
        b.add('crown', 'steel', rodBetween(k % 2 === 0 ? bl : br, k % 2 === 0 ? tr : tl, 0.005, 5), mb, { base: 0.9 });
      }
    }
    b.add('crown', 'carbon', cBox(0.145, 0.14, 0.145, 0.012), xform([0, 0.09, 0]).premultiply(mb), { base: 0.84 });
    for (const [sx, sz] of cs) for (const oy of [0.02, 0.15]) b.bolt('crown', 'steel', xform([sx * 0.068, oy, sz * 0.068]).premultiply(mb), 0.0048, 0.0065);
    for (const ry of def.h > 1.8 ? [def.h * 0.42, def.h * 0.64, def.h * 0.82] : [def.h * 0.5, def.h * 0.78]) {
      b.instM('crown', 'opticRing', 'brass', xform([0, ry, 0], [HPI, 0, 0]).premultiply(mb), [0.115, 0.115, 0.02]);
      for (let d = 0; d < 8; d += 1) b.instM('crown', 'vernierPin', 'accent', xform([Math.sin((d / 8) * PI * 2) * 0.115, ry, Math.cos((d / 8) * PI * 2) * 0.115]).premultiply(mb), [0.0034, 0.036, 0.0034]);
    }
    b.add('crown', 'brass', cyl(0.056, 0.044, 0.036, 12), xform([0, def.h + 0.005, 0]).premultiply(mb), { base: 0.95 });
    for (let r = 0; r < 4; r += 1) b.add('crown', 'steel', tor(0.062, 0.006, 5, 14, PI), xform([0, def.h + 0.042, 0], [0, r * HPI, 0]).premultiply(mb), { base: 0.92 });
  }
}

/* ═══════════ 5. THB2 Binary Packer & Quantizer ═══════════ */

const align4 = (n) => (n + 3) & ~3;
const q16 = (v, lo, sp) => Math.max(-32767, Math.min(32767, Math.round((((v - lo) / sp) * 2 - 1) * 32767)));
const q8 = (v) => Math.max(-127, Math.min(127, Math.round(v * 127)));
const asBuf = (arr) => Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);

function quantizeGeo(geo) {
  const pos = geo.getAttribute('position'), nrm = geo.getAttribute('normal'), uv = geo.getAttribute('uv'), ao = geo.getAttribute('aAo'), idx = geo.index;
  const vc = pos.count, ic = idx.count;
  const aabb = geoBounds(pos);
  const sp = [0, 1, 2].map((k) => Math.max(1e-6, aabb[k + 3] - aabb[k]));
  const pB = new Int16Array(vc * 3), nB = new Int8Array(vc * 3), uB = new Uint16Array(vc * 2), aB = new Uint8Array(vc);
  for (let i = 0; i < vc; i += 1) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const n = [nrm.getX(i), nrm.getY(i), nrm.getZ(i)];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    for (let k = 0; k < 3; k += 1) {
      pB[i * 3 + k] = q16(p[k], aabb[k], sp[k]);
      nB[i * 3 + k] = q8(n[k] / nl);
    }
    uB[i * 2] = Math.round((Math.max(0, Math.min(4, uv.getX(i))) / 4) * 65535);
    uB[i * 2 + 1] = Math.round((Math.max(0, Math.min(4, uv.getY(i))) / 4) * 65535);
    aB[i] = Math.round(((Math.max(0.42, Math.min(1, ao.getX(i))) - 0.42) / 0.58) * 255);
  }
  const idx32 = vc > 65535, iB = idx32 ? new Uint32Array(ic) : new Uint16Array(ic);
  for (let i = 0; i < ic; i += 1) iB[i] = idx.getX(i);
  return {
    meta: { aabb: aabb.map((v) => +v.toFixed(5)), vCount: vc, iCount: ic, idx32, posOff: 0, normOff: 0, uvOff: 0, aoOff: 0, idxOff: 0 },
    bufs: [pB, nB, uB, aB, iB].map(asBuf),
  };
}

function packTHB2(lod, archetypes) {
  const b = new RigBuilder(lod);
  buildPlinth(b);
  buildSpineAndClockwork(b);
  ARM_SPECS.forEach((spec, i) => {
    buildArmSegments(b, spec, i);
    buildArmHead(b, spec, i);
  });
  buildCrownAndHalo(b);

  const chunks = [], archParts = [], instParts = [];
  let baseTris = 0, baseVerts = 0, effTris = 0;
  for (const key of [...b.buckets.keys()].sort()) {
    const { bone, mat, geos } = b.buckets.get(key);
    const raw = mergeGeometries(geos, false);
    if (!raw) throw new Error(`mergeGeometries failed for ${key}`);
    geos.forEach((g) => g.dispose());
    const merged = mergeVertices(raw, 1e-4);
    raw.dispose();
    const q = quantizeGeo(merged);
    merged.dispose();
    baseVerts += q.meta.vCount;
    baseTris += q.meta.iCount / 3;
    chunks.push({ meta: { bone, mat, castShadow: SHADOW_MATS.has(mat) && bone !== 'halo' && bone !== 'lotusCore', ...q.meta }, bufs: q.bufs });
  }
  effTris = baseTris;
  if (b.hi) {
    const archTris = archetypes.map((a) => {
      const q = quantizeGeo(a.geo);
      archParts.push({ meta: { name: a.name, ...q.meta }, bufs: q.bufs });
      return q.meta.iCount / 3;
    });
    for (const key of [...b.instGroups.keys()].sort()) {
      const { arch, mat, items } = b.instGroups.get(key), count = items.length;
      effTris += count * archTris[arch];
      const pb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      const sm = [1e-5, 1e-5, 1e-5];
      for (const it of items) {
        for (let k = 0; k < 3; k += 1) {
          if (it[k] < pb[k]) pb[k] = it[k];
          if (it[k] > pb[k + 3]) pb[k + 3] = it[k];
          if (it[7 + k] > sm[k]) sm[k] = it[7 + k];
        }
      }
      const sp = [0, 1, 2].map((k) => Math.max(1e-6, pb[k + 3] - pb[k]));
      const pB = new Int16Array(count * 3), qB = new Int8Array(count * 4), sB = new Uint16Array(count * 3), bB = new Uint8Array(count);
      for (let i = 0; i < count; i += 1) {
        const it = items[i], ql = Math.hypot(it[3], it[4], it[5], it[6]) || 1;
        for (let k = 0; k < 3; k += 1) {
          pB[i * 3 + k] = q16(it[k], pb[k], sp[k]);
          sB[i * 3 + k] = Math.min(65535, Math.round((it[7 + k] / sm[k]) * 65535));
        }
        for (let k = 0; k < 4; k += 1) qB[i * 4 + k] = q8(it[3 + k] / ql);
        bB[i] = it[10];
      }
      instParts.push({
        meta: { arch, mat, count, posAabb: pb.map((v) => +v.toFixed(5)), scaleMax: sm.map((v) => +v.toFixed(5)), posOff: 0, quatOff: 0, scaleOff: 0, boneOff: 0 },
        bufs: [pB, qB, sB, bB].map(asBuf),
      });
    }
  }

  let rel = 0;
  const geoKs = ['posOff', 'normOff', 'uvOff', 'aoOff', 'idxOff'], instKs = ['posOff', 'quatOff', 'scaleOff', 'boneOff'];
  const assign = (parts, ks) =>
    parts.forEach((p) =>
      ks.forEach((k, i) => {
        p.meta[k] = rel;
        rel = align4(rel + p.bufs[i].length);
      }),
    );
  assign(chunks, geoKs);
  assign(archParts, geoKs);
  assign(instParts, instKs);

  const drawCalls = chunks.length + instParts.length, logicalParts = b.baseParts + b.instances;
  const shift = (arr, ks, off) => arr.map((p) => Object.fromEntries(Object.entries(p.meta).map(([k, v]) => [k, ks.includes(k) ? v + off : v])));
  const makeHdr = (off) => JSON.stringify({
    lod, baseParts: b.baseParts, instances: b.instances, logicalParts,
    baseTriangles: Math.round(baseTris), effectiveTriangles: Math.round(effTris), triangles: Math.round(effTris),
    vertices: baseVerts, drawCalls,
    chunks: shift(chunks, geoKs, off), archetypes: shift(archParts, geoKs, off), instanceGroups: shift(instParts, instKs, off),
  });

  let hdrLen = align4(Buffer.byteLength(makeHdr(0), 'utf8')), hdrBuf;
  for (let pass = 0; pass < 4; pass += 1) {
    const raw = Buffer.from(makeHdr(8 + hdrLen), 'utf8'), al = align4(raw.length);
    if (al === hdrLen) {
      hdrBuf = Buffer.alloc(al, 0x20);
      raw.copy(hdrBuf, 0);
      break;
    }
    hdrLen = al;
  }
  const out = Buffer.alloc(8 + hdrBuf.length + rel), base = 8 + hdrBuf.length;
  out.write('THB2', 0, 4, 'ascii');
  out.writeUInt32LE(hdrBuf.length, 4);
  hdrBuf.copy(out, 8);
  const dump = (parts, ks) => parts.forEach((p) => ks.forEach((k, i) => p.bufs[i].copy(out, base + p.meta[k])));
  dump(chunks, geoKs);
  dump(archParts, geoKs);
  dump(instParts, instKs);
  return { buffer: out, stats: { lod, baseParts: b.baseParts, instances: b.instances, logicalParts, baseTriangles: Math.round(baseTris), effectiveTriangles: Math.round(effTris), vertices: baseVerts, drawCalls, bytes: out.length, gzipBytes: gzipSync(out).length } };
}

function main() {
  const t0 = performance.now();
  mkdirSync(OUT_DIR, { recursive: true });
  const archetypes = buildArchetypes();
  const l0 = packTHB2('l0', archetypes), hi = packTHB2('hi', archetypes);
  archetypes.forEach((a) => a.geo.dispose());
  const { normalPng, roughnessPng } = generateMetalMaps(2048);
  const paths = ['totem-l0.bin', 'totem-hi.bin', 'metal-normal.png', 'metal-roughness.png'].map((f) => join(OUT_DIR, f));
  [l0.buffer, hi.buffer, normalPng, roughnessPng].forEach((buf, i) => writeFileSync(paths[i], buf));

  const kb = (n) => `${(n / 1024).toFixed(1)} KiB`;
  console.log(`[bake-totem] THB2 bake completed in ${(performance.now() - t0).toFixed(0)} ms`);
  console.log(`  totem-l0.bin       : ${kb(statSync(paths[0]).size)} (gz ${kb(l0.stats.gzipBytes)}) | ${l0.stats.baseTriangles.toLocaleString()} tris | ${l0.stats.drawCalls} draw calls`);
  console.log(`  totem-hi.bin       : ${kb(statSync(paths[1]).size)} (gz ${kb(hi.stats.gzipBytes)}) | base ${hi.stats.baseTriangles.toLocaleString()} + ${hi.stats.instances.toLocaleString()} inst = ${hi.stats.effectiveTriangles.toLocaleString()} eff tris | ${hi.stats.logicalParts.toLocaleString()} parts | ${hi.stats.drawCalls} draw calls`);
  console.log(`  metal-normal.png   : ${kb(statSync(paths[2]).size)} (2048x2048 RGB 3x3 Sobel)`);
  console.log(`  metal-roughness.png: ${kb(statSync(paths[3]).size)} (2048x2048 Gray)`);
  if (l0.stats.bytes > 520 * 1024 || hi.stats.logicalParts < 5000 || hi.stats.instances < 12000 || hi.stats.effectiveTriangles < 1400000 || hi.stats.drawCalls > 104 || hi.stats.bytes > 4800 * 1024) {
    throw new Error(`Validation failed: l0=${JSON.stringify(l0.stats)} hi=${JSON.stringify(hi.stats)}`);
  }
  console.log('[bake-totem] ALL WAVE 8.16 VALIDATION GATES PASSED.');
}

main();
