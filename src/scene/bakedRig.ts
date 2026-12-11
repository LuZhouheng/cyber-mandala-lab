import * as THREE from 'three';
import totemHiUrl from '../baked/totem-hi.bin?url';
import totemL0Url from '../baked/totem-l0.bin?url';
import metalNormalUrl from '../baked/metal-normal.png?url';
import metalRoughUrl from '../baked/metal-roughness.png?url';

export type MatBucket =
  | 'steel' | 'steelFacet' | 'carbon' | 'obsidian' | 'brass' | 'ceramic' | 'rubber' | 'glass' | 'sapphire'
  | 'conduitA' | 'conduitB' | 'conduitC' | 'accent' | 'accentBright' | 'accentDim' | 'rimTick' | 'secondaryGlow';

interface GeoSpec {
  aabb: [number, number, number, number, number, number];
  vCount: number; iCount: number; posOff: number; normOff: number; uvOff: number; aoOff: number; idxOff: number; idx32: boolean;
}
export interface ChunkSpec extends GeoSpec { bone: string; mat: MatBucket; castShadow: boolean }
export interface InstanceGroupSpec {
  arch: number; mat: MatBucket; count: number;
  posAabb: [number, number, number, number, number, number]; scaleMax: [number, number, number];
  posOff: number; quatOff: number; scaleOff: number; boneOff: number;
}
interface THB2Header {
  lod: 'l0' | 'hi'; baseParts: number; instances: number; logicalParts: number;
  baseTriangles: number; effectiveTriangles: number; triangles: number; vertices: number; drawCalls: number;
  chunks: ChunkSpec[]; archetypes: (GeoSpec & { name: string })[]; instanceGroups: InstanceGroupSpec[];
}
export interface DecodedInstanceGroup { arch: number; mat: MatBucket; count: number; matrices: Float32Array; bones: Float32Array }
export interface DecodedRigPack {
  lod: 'l0' | 'hi'; baseParts: number; instances: number; logicalParts: number;
  baseTriangles: number; effectiveTriangles: number; triangles: number; drawCalls: number; bytes: number;
  chunks: { spec: ChunkSpec; geometry: THREE.BufferGeometry }[];
  archetypes: THREE.BufferGeometry[];
  instanceGroups: DecodedInstanceGroup[];
}
export interface MetalMaps { normalMap: THREE.Texture; roughnessMap: THREE.Texture; dispose: () => void }

let l0P: Promise<ArrayBuffer> | null = null;
let hiP: Promise<ArrayBuffer> | null = null;
let normP: Promise<ImageBitmap | HTMLImageElement> | null = null;
let roughP: Promise<ImageBitmap | HTMLImageElement> | null = null;

const fetchBin = (url: string) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Baked rig ${url}: ${r.status}`);
    return r.arrayBuffer();
  });

const loadImg = (url: string): Promise<ImageBitmap | HTMLImageElement> => {
  if (typeof createImageBitmap === 'function') {
    return fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`Baked texture ${url}: ${r.status}`);
        return r.blob();
      })
      .then((b) => createImageBitmap(b, { imageOrientation: 'flipY' }));
  }
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = Object.assign(new Image(), { decoding: 'async', crossOrigin: 'anonymous' });
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Baked texture ${url}`));
    img.src = url;
  });
};

export function prefetchBakedRig(): void {
  l0P ??= fetchBin(totemL0Url);
  hiP ??= fetchBin(totemHiUrl);
}

const decoder = new TextDecoder();

function decodeGeo(buf: ArrayBuffer, s: GeoSpec): THREE.BufferGeometry {
  const n = s.vCount;
  const [x0, y0, z0, x1, y1, z1] = s.aabb;
  const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0;
  const qP = new Int16Array(buf, s.posOff, n * 3);
  const qN = new Int8Array(buf, s.normOff, n * 3);
  const qU = new Uint16Array(buf, s.uvOff, n * 2);
  const qA = new Uint8Array(buf, s.aoOff, n);
  const pos = new Float32Array(n * 3), norm = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  const invP = 0.5 / 32767, invU = 4 / 65535, invA = 0.58 / 255;

  for (let i = 0; i < n; i += 1) {
    const i3 = i * 3, i2 = i * 2;
    pos[i3] = x0 + (qP[i3] * invP + 0.5) * sx;
    pos[i3 + 1] = y0 + (qP[i3 + 1] * invP + 0.5) * sy;
    pos[i3 + 2] = z0 + (qP[i3 + 2] * invP + 0.5) * sz;
    const nx = qN[i3], ny = qN[i3 + 1], nz = qN[i3 + 2], nl = Math.hypot(nx, ny, nz) || 1;
    norm[i3] = nx / nl;
    norm[i3 + 1] = ny / nl;
    norm[i3 + 2] = nz / nl;
    uv[i2] = qU[i2] * invU;
    uv[i2 + 1] = qU[i2 + 1] * invU;
    col[i3] = col[i3 + 1] = col[i3 + 2] = 0.42 + qA[i] * invA;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(s.idx32 ? new Uint32Array(buf, s.idxOff, s.iCount) : new Uint16Array(buf, s.idxOff, s.iCount), 1));
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
  geo.computeBoundingSphere();
  return geo;
}

export function decodeTHB2(buffer: ArrayBuffer): DecodedRigPack {
  const b = new Uint8Array(buffer);
  if (b.byteLength < 12 || b[0] !== 0x54 || b[1] !== 0x48 || b[2] !== 0x42 || b[3] !== 0x32) throw new Error('Invalid THB2 header');
  const hdrLen = new DataView(buffer).getUint32(4, true);
  const hdr = JSON.parse(decoder.decode(new Uint8Array(buffer, 8, hdrLen))) as THB2Header;
  const m4 = new THREE.Matrix4(), pv = new THREE.Vector3(), qv = new THREE.Quaternion(), sv = new THREE.Vector3();
  const invP = 0.5 / 32767;

  const instanceGroups = (hdr.instanceGroups ?? []).map((g) => {
    const [x0, y0, z0, x1, y1, z1] = g.posAabb;
    const [mx, my, mz] = g.scaleMax;
    const qP = new Int16Array(buffer, g.posOff, g.count * 3);
    const qQ = new Int8Array(buffer, g.quatOff, g.count * 4);
    const qS = new Uint16Array(buffer, g.scaleOff, g.count * 3);
    const qB = new Uint8Array(buffer, g.boneOff, g.count);
    const matrices = new Float32Array(g.count * 16), bones = new Float32Array(g.count);
    for (let i = 0; i < g.count; i += 1) {
      const i3 = i * 3, i4 = i * 4;
      pv.set(x0 + (qP[i3] * invP + 0.5) * (x1 - x0), y0 + (qP[i3 + 1] * invP + 0.5) * (y1 - y0), z0 + (qP[i3 + 2] * invP + 0.5) * (z1 - z0));
      qv.set(qQ[i4], qQ[i4 + 1], qQ[i4 + 2], qQ[i4 + 3]).normalize();
      sv.set((qS[i3] / 65535) * mx, (qS[i3 + 1] / 65535) * my, (qS[i3 + 2] / 65535) * mz);
      m4.compose(pv, qv, sv).toArray(matrices, i * 16);
      bones[i] = qB[i];
    }
    return { arch: g.arch, mat: g.mat, count: g.count, matrices, bones };
  });

  return {
    lod: hdr.lod, baseParts: hdr.baseParts, instances: hdr.instances, logicalParts: hdr.logicalParts,
    baseTriangles: hdr.baseTriangles, effectiveTriangles: hdr.effectiveTriangles, triangles: hdr.triangles,
    drawCalls: hdr.drawCalls, bytes: buffer.byteLength,
    chunks: hdr.chunks.map((spec) => ({ spec, geometry: decodeGeo(buffer, spec) })),
    archetypes: (hdr.archetypes ?? []).map((spec) => decodeGeo(buffer, spec)),
    instanceGroups,
  };
}

export async function loadRigPack(lod: 'l0' | 'hi'): Promise<DecodedRigPack> {
  prefetchBakedRig();
  return decodeTHB2(await (lod === 'l0' ? l0P! : hiP!));
}

export async function loadMetalMaps(maxAniso: number): Promise<MetalMaps> {
  normP ??= loadImg(metalNormalUrl);
  roughP ??= loadImg(metalRoughUrl);
  const [nImg, rImg] = await Promise.all([normP, roughP]);
  const mk = (img: ImageBitmap | HTMLImageElement) => {
    const t = new THREE.Texture(img);
    if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) t.flipY = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = maxAniso;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  const normalMap = mk(nImg), roughnessMap = mk(rImg);
  return { normalMap, roughnessMap, dispose: () => { normalMap.dispose(); roughnessMap.dispose(); } };
}
