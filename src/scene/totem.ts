import * as THREE from 'three';
import { PALETTE_BY_ID, type PaletteSpec } from '../palettes';
import type { DecodedRigPack, MatBucket, MetalMaps } from './bakedRig';
import { CANVAS_DISPLAY, canvasFontsReady } from './fonts';

export interface RigMaterials {
  accent: THREE.MeshStandardMaterial;
  accentBright: THREE.MeshStandardMaterial;
  rimTick: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  boneUniform: { value: THREE.Matrix4[] };
  applyPalette: (spec: PaletteSpec) => void;
  setVertexAoEnabled: (on: boolean) => void;
  attachMetalMaps: (maps: MetalMaps, spec: PaletteSpec) => void;
  byBucket: (bucket: MatBucket) => THREE.MeshStandardMaterial;
  all: THREE.Material[];
}

function injectBoneAndGlint(mat: THREE.MeshStandardMaterial, boneUniform: { value: THREE.Matrix4[] }, metallic: boolean) {
  mat.customProgramCacheKey = () => (metallic ? 'totem-bone-glint-m' : 'totem-bone-glint-e');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBoneMat = boneUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n#ifdef USE_INSTANCING\nattribute float aBone;\nuniform mat4 uBoneMat[32];\n#endif`)
      .replace(
        '#include <defaultnormal_vertex>',
        `#ifdef USE_INSTANCING\nmat4 bMat = uBoneMat[int(aBone + 0.5)];\nmat3 bInstM = mat3(bMat) * mat3(instanceMatrix);\nvec3 transformedNormal = objectNormal / vec3(dot(bInstM[0], bInstM[0]), dot(bInstM[1], bInstM[1]), dot(bInstM[2], bInstM[2]));\ntransformedNormal = normalMatrix * (bInstM * transformedNormal);\n#else\n#include <defaultnormal_vertex>\n#endif`,
      )
      .replace('#include <project_vertex>', `#ifdef USE_INSTANCING\nvec4 mvPosition = modelViewMatrix * bMat * instanceMatrix * vec4(transformed, 1.0);\ngl_Position = projectionMatrix * mvPosition;\n#else\n#include <project_vertex>\n#endif`)
      .replace('#include <worldpos_vertex>', `#ifdef USE_INSTANCING\n#if defined(USE_ENVMAP) || defined(DISTANCE) || defined(USE_SHADOWMAP) || defined(USE_TRANSMISSION) || NUM_SPOT_LIGHT_COORDS > 0\nvec4 worldPosition = modelMatrix * bMat * instanceMatrix * vec4(transformed, 1.0);\n#endif\n#else\n#include <worldpos_vertex>\n#endif`);
    if (metallic) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float edgeNdv = clamp(dot(normal, geometryViewDir), 0.0, 1.0);\nfloat microGlint = pow(1.0 - edgeNdv, 3.6) * (0.18 + 0.32 * metalnessFactor) * (1.0 - roughnessFactor * 0.65);\noutgoingLight += diffuseColor.rgb * microGlint + vec3(microGlint * 0.12);\n#include <opaque_fragment>`,
      );
    }
  };
}

export function createRigMaterials(initial: PaletteSpec = PALETTE_BY_ID.cobalt): RigMaterials {
  const all: THREE.Material[] = [];
  const boneUniform = { value: Array.from({ length: 32 }, () => new THREE.Matrix4()) };
  const mk = (params: THREE.MeshStandardMaterialParameters, metallic = false, instHook = false) => {
    const m = new THREE.MeshStandardMaterial(params);
    if (instHook) injectBoneAndGlint(m, boneUniform, metallic);
    all.push(m);
    return m;
  };
  let hasMaps = false;
  let aoOn = false;

  const B: Record<MatBucket, THREE.MeshStandardMaterial> = {
    steel: mk({ metalness: 0.86, roughness: 0.27 }, true, true),
    steelFacet: mk({ metalness: 0.82, roughness: 0.31, flatShading: true }, true, false),
    carbon: mk({ metalness: 0.56, roughness: 0.34 }, true, true),
    obsidian: mk({ metalness: 0.48, roughness: 0.12 }),
    brass: mk({ metalness: initial.totemTrimMetalness, roughness: initial.totemTrimRoughness }, true, true),
    ceramic: mk({ metalness: 0.04, roughness: 0.62 }),
    rubber: mk({ metalness: 0.05, roughness: 0.72 }),
    glass: mk({ metalness: 0.92, roughness: 0.08 }),
    sapphire: mk({ color: '#9ec5ff', metalness: 0.9, roughness: 0.08, transparent: true, opacity: 0.24, depthWrite: false }),
    conduitA: mk({ metalness: 0.88, roughness: 0.26 }),
    conduitB: mk({ metalness: 0.82, roughness: 0.34 }, true, true),
    conduitC: mk({ metalness: 0.68, roughness: 0.42 }),
    accent: mk({ roughness: 0.36, metalness: 0.12 }, false, true),
    accentBright: mk({ roughness: 0.3, metalness: 0.08 }),
    accentDim: mk({ roughness: 0.45, metalness: 0.1 }),
    rimTick: mk({ roughness: 0.35, metalness: 0.15 }),
    secondaryGlow: mk({ roughness: 0.34, metalness: 0.22 }),
  };
  const floor = mk({ color: initial.floor, metalness: initial.floorMetalness, roughness: initial.floorRoughness });
  const aoList = (['steel', 'steelFacet', 'carbon', 'obsidian', 'brass', 'ceramic', 'rubber', 'conduitA', 'conduitB', 'conduitC'] as MatBucket[]).map((k) => B[k]);
  const mapped = (['steel', 'steelFacet', 'carbon', 'brass', 'conduitA', 'conduitB', 'conduitC'] as MatBucket[]).map((k) => B[k]);

  const applyPalette = (s: PaletteSpec) => {
    const lt = s.mode === 'light';
    const rs = (t: number) => (hasMaps ? Math.min(1.65, t / 0.3) : t);
    const metalRows: [MatBucket, string, number, number, number][] = [
      ['steel', s.totemSteel, lt ? 0.62 : 0.86, lt ? 0.34 : 0.27, lt ? 0.32 : 0.5],
      ['steelFacet', s.totemSteelFacet, lt ? 0.56 : 0.82, lt ? 0.38 : 0.31, lt ? 0.3 : 0.46],
      ['carbon', s.totemCarbon, lt ? 0.35 : 0.56, lt ? 0.44 : 0.34, lt ? 0.36 : 0.54],
      ['brass', s.totemTrim, s.totemTrimMetalness, s.totemTrimRoughness, lt ? 0.28 : 0.44],
      ['conduitA', s.conduitA, 0.88, 0.26, lt ? 0.28 : 0.44],
      ['conduitB', s.conduitB, 0.82, 0.34, lt ? 0.28 : 0.44],
      ['conduitC', s.conduitC, 0.68, 0.42, lt ? 0.28 : 0.44],
    ];
    for (const [k, c, m, r, n] of metalRows) {
      B[k].color.set(c);
      B[k].metalness = m;
      B[k].roughness = rs(r);
      B[k].normalScale.setScalar(n);
    }
    B.obsidian.color.set(s.totemObsidian);
    B.ceramic.color.set(s.totemCeramic);
    B.rubber.color.set(s.totemRubber);
    B.glass.color.set(s.totemGlass);
    B.sapphire.color.set(lt ? '#dceaff' : s.accentSoft);
    const glowRows: [MatBucket, string, string, number][] = [
      ['accent', s.accent, s.accent, lt ? 1.15 : 2.6],
      ['accentBright', s.accent, s.accent, lt ? 1.55 : 4.4],
      ['accentDim', lt ? s.accent : s.totemObsidian, s.accent, lt ? 0.45 : 0.78],
      ['rimTick', s.rimTick, s.rimTick, lt ? 0.45 : 1.75],
      ['secondaryGlow', s.secondaryGlow, s.secondaryGlow, lt ? 0.35 : 1.35],
    ];
    for (const [k, c, e, i] of glowRows) {
      B[k].color.set(c);
      B[k].emissive.set(e);
      B[k].emissiveIntensity = i;
    }
    floor.color.set(s.floor);
    floor.metalness = s.floorMetalness;
    floor.roughness = s.floorRoughness;
  };
  applyPalette(initial);

  return {
    accent: B.accent, accentBright: B.accentBright, rimTick: B.rimTick, floor, boneUniform, applyPalette,
    setVertexAoEnabled: (on) => {
      if (aoOn === on) return;
      aoOn = on;
      aoList.forEach((m) => { m.vertexColors = on; m.needsUpdate = true; });
    },
    attachMetalMaps: (maps, spec) => {
      hasMaps = true;
      mapped.forEach((m) => { m.normalMap = maps.normalMap; m.roughnessMap = maps.roughnessMap; m.needsUpdate = true; });
      applyPalette(spec);
    },
    byBucket: (k) => B[k],
    all,
  };
}

export interface ArmSpec { y: number; yaw: number; elev: number; bend: number; len1: number; len2: number; payload: 'projector' | 'niche' | 'twin' | 'ring' | 'reticle' | 'flood' }
export interface ArmRig { index: number; shoulder: THREE.Group; yawPivot: THREE.Group; pitchPivot: THREE.Group; head: THREE.Group; restYaw: number; pickables: THREE.Mesh[]; outlineMeshes: THREE.Mesh[] }
export interface AppliedRigStats { lod: 'proxy' | 'l0' | 'hi'; baseTriangles: number; effectiveTriangles: number; triangles: number; instances: number; drawCalls: number; logicalParts: number }
export interface TotemRig {
  root: THREE.Group; spine: THREE.Group; crown: THREE.Group; lotusCore: THREE.Group; lotusWire: THREE.LineSegments; halo: THREE.Group; gear0: THREE.Group; gear1: THREE.Group;
  arms: ArmRig[]; lotusPickables: THREE.Mesh[]; lotusOutline: THREE.Mesh[]; beacons: THREE.Mesh[]; proxyStats: AppliedRigStats;
  setFrame0Mode: (on: boolean) => void; applyBakedPack: (pack: DecodedRigPack, maps?: MetalMaps) => AppliedRigStats; syncBones: () => void; setPalette: (spec: PaletteSpec) => void; dispose: () => void;
}

export const ARM_SPECS: ArmSpec[] = [
  { y: 4.05, yaw: -14, elev: 15, bend: -32, len1: 2.55, len2: 1.85, payload: 'projector' },
  { y: 3.45, yaw: 192, elev: 12, bend: 30, len1: 1.48, len2: 0.90, payload: 'niche' },
  { y: 2.35, yaw: 18, elev: -4, bend: -36, len1: 1.08, len2: 0.70, payload: 'twin' },
  { y: 1.05, yaw: 170, elev: 6, bend: 24, len1: 3.05, len2: 2.05, payload: 'ring' },
  { y: 1.50, yaw: -46, elev: -10, bend: -18, len1: 0.90, len2: 0.64, payload: 'reticle' },
  { y: -0.65, yaw: 212, elev: 22, bend: 28, len1: 2.05, len2: 1.35, payload: 'flood' },
];
export const ARM_LENGTH_RATIO = (() => {
  const spans = ARM_SPECS.map((s) => s.len1 + s.len2);
  return Math.round((Math.max(...spans) / Math.min(...spans)) * 100) / 100;
})();
const BONE_NAMES = ['root', 'spine', 'crown', 'lotusCore', 'halo', 'gear_0', 'gear_1', ...ARM_SPECS.flatMap((_, i) => [`arm_${i}_mount`, `arm_${i}_upper`, `arm_${i}_fore`, `arm_${i}_head`])];
const DEG = Math.PI / 180;
const P_VERT = `varying vec3 vNrm; void main(){ vNrm=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const P_FRAG = `uniform vec3 uColor,uEmissive; varying vec3 vNrm; void main(){ float ndl=max(dot(normalize(vNrm),normalize(vec3(-0.35,0.78,0.52))),0.0); gl_FragColor=vec4(uColor*(0.42+0.28*(vNrm.y*0.5+0.5)+0.65*ndl)+uEmissive,1.0);\n#include <colorspace_fragment>\n}`;

export function buildTotem(mats: RigMaterials, createOutline: (geo: THREE.BufferGeometry) => THREE.Mesh, initial: PaletteSpec = PALETTE_BY_ID.cobalt): TotemRig {
  let curPal = initial;
  const staticGeos: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  const g = <T extends THREE.BufferGeometry>(geo: T): T => (staticGeos.push(geo), geo);
  const fastMat = (hex: string, em = '#000000') => {
    const m = new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Color(hex) }, uEmissive: { value: new THREE.Color(em) } }, vertexShader: P_VERT, fragmentShader: P_FRAG });
    extraMats.push(m);
    return m;
  };
  const [pSteel, pCarbon, pBrass, pAccent, pFloor] = [fastMat(initial.totemSteel), fastMat(initial.totemCarbon), fastMat(initial.totemTrim), fastMat(initial.accent, initial.accent), fastMat(initial.floor)];
  const proxyVis: THREE.Mesh[] = [];
  const proxyPick: THREE.Mesh[] = [];
  const boneGroups = new Map<string, THREE.Group>();
  let proxyTris = 0, proxyDraws = 0;

  const regBone = (n: string, par: THREE.Object3D) => {
    const grp = new THREE.Group();
    par.add(grp);
    boneGroups.set(n, grp);
    return grp;
  };
  const addM = (geo: THREE.BufferGeometry, mat: THREE.Material, par: THREE.Object3D, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    par.add(m);
    return m;
  };
  const addProxy = (geo: THREE.BufferGeometry, mat: THREE.Material, par: THREE.Object3D, pick = false, cast = true) => {
    const m = addM(geo, mat, par, cast);
    proxyTris += geo.index ? geo.index.count / 3 : (geo.getAttribute('position')?.count ?? 0) / 3;
    proxyDraws += 1;
    if (pick) { m.layers.enable(1); proxyPick.push(m); } else proxyVis.push(m);
    return m;
  };
  const makeHull = (m: THREE.Mesh) => {
    const h = createOutline(m.geometry);
    h.visible = false;
    h.layers.set(0);
    h.raycast = () => {};
    m.add(h);
    return h;
  };

  const root = new THREE.Group(), spine = new THREE.Group(), gear0 = new THREE.Group(), gear1 = new THREE.Group();
  root.add(spine);
  spine.add(gear0, gear1);
  regBone('root', root); regBone('spine', spine); regBone('gear_0', gear0); regBone('gear_1', gear1);

  const floor = addM(g(new THREE.CircleGeometry(40, 48)), pFloor, root, false);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.92;

  addProxy(g(new THREE.BoxGeometry(3.6, 0.32, 3.6)), pCarbon, root).position.y = -2.76;
  addProxy(g(new THREE.BoxGeometry(2.5, 0.3, 2.5)), pSteel, root).position.y = -2.45;
  addProxy(g(new THREE.BoxGeometry(2.54, 0.025, 2.54)), pAccent, root, false, false).position.y = -2.29;
  addProxy(g(new THREE.CylinderGeometry(0.4, 0.46, 7, 8)), pSteel, spine).position.y = 1.3;
  addProxy(g(new THREE.CylinderGeometry(0.54, 0.54, 1.8, 8)), pCarbon, spine).position.y = 2.1;
  const colGeo = g(new THREE.CylinderGeometry(0.64, 0.64, 0.1, 16));
  [-1.65, 0.35, 1.2, 3.0, 4.72].forEach((y) => (addProxy(colGeo, pSteel, spine).position.y = y));

  const plaqueGroup = new THREE.Group();
  spine.add(plaqueGroup);
  const plaquePainters: ((p: PaletteSpec) => void)[] = [];
  const plaqueGeo = g(new THREE.BoxGeometry(0.36, 0.135, 0.02));
  const initPlaques = () => {
    if (plaquePainters.length) return;
    (['2014', '2016', '2018', '2023'] as const).forEach((yr, i) => {
      const py = [-1.35, 0.62, 1.45, 3.25][i];
      const cv = Object.assign(document.createElement('canvas'), { width: 256, height: 96 });
      const ctx = cv.getContext('2d');
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const paint = (pal: PaletteSpec) => {
        if (!ctx) return;
        ctx.fillStyle = pal.plaqueBg; ctx.fillRect(0, 0, 256, 96);
        ctx.fillStyle = pal.accent; ctx.font = `900 74px ${CANVAS_DISPLAY}`; ctx.textBaseline = 'middle'; ctx.fillText(yr, 18, 52);
        ctx.fillStyle = pal.plaqueInk; ctx.fillRect(200, 22, 36, 52);
        tex.needsUpdate = true;
      };
      plaquePainters.push(paint);
      paint(curPal);
      void canvasFontsReady().then(() => paint(curPal));
      const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0 });
      extraMats.push(m);
      const p = addM(plaqueGeo, m, plaqueGroup, false);
      const a = -45 * DEG, r = py > 1.2 && py < 3.0 ? 0.53 : 0.42;
      p.position.set(Math.sin(a) * r, py, Math.cos(a) * r);
      p.rotation.y = a;
    });
  };

  const sClamp = g(new THREE.CylinderGeometry(0.58, 0.58, 0.2, 10)), sBox = g(new THREE.BoxGeometry(0.5, 0.42, 0.42)), sElbow = g(new THREE.CylinderGeometry(0.15, 0.15, 0.4, 10));
  const arms: ArmRig[] = ARM_SPECS.map((spec, idx) => {
    const pickables: THREE.Mesh[] = [];
    const ap = (geo: THREE.BufferGeometry, mat: THREE.Material, par: THREE.Object3D) => {
      const m = addProxy(geo, mat, par, true);
      m.userData.anchor = `arm:${idx}`;
      pickables.push(m);
      return m;
    };
    const armG = new THREE.Group();
    armG.position.y = spec.y; armG.rotation.y = spec.yaw * DEG;
    spine.add(armG); regBone(`arm_${idx}_mount`, armG);
    ap(sClamp, pCarbon, armG).rotation.y = -spec.yaw * DEG;
    ap(sBox, pSteel, armG).position.x = 0.6;
    const shoulder = new THREE.Group();
    shoulder.position.x = 0.72; shoulder.rotation.z = spec.elev * DEG;
    armG.add(shoulder); regBone(`arm_${idx}_upper`, shoulder);
    ap(g(new THREE.BoxGeometry(spec.len1, 0.22, 0.2)), pSteel, shoulder).position.x = spec.len1 / 2;
    const yawPivot = new THREE.Group();
    yawPivot.position.x = spec.len1; yawPivot.rotation.y = spec.bend * DEG;
    shoulder.add(yawPivot); regBone(`arm_${idx}_fore`, yawPivot);
    ap(sElbow, pSteel, yawPivot);
    ap(g(new THREE.BoxGeometry(spec.len2, 0.15, 0.14)), pCarbon, yawPivot).position.x = spec.len2 / 2;
    const pitchPivot = new THREE.Group();
    pitchPivot.position.x = spec.len2; pitchPivot.rotation.order = 'YZX';
    yawPivot.add(pitchPivot); regBone(`arm_${idx}_head`, pitchPivot);
    const head = new THREE.Group();
    head.position.x = 0.12;
    pitchPivot.add(head);

    if (spec.payload === 'ring') {
      const rm = ap(g(new THREE.TorusGeometry(0.58, 0.055, 6, 24)), pBrass, head);
      rm.rotation.y = Math.PI / 2; rm.position.x = 0.46;
    } else {
      const dims: Record<string, [number, number, number, number, number, THREE.Material]> = {
        projector: [0.86, 0.4, 0.42, 0.32, 0, pSteel], niche: [0.14, 1.65, 1.25, 0.4, 0.15, pBrass],
        twin: [0.76, 0.78, 0.44, 0.42, 0, pSteel], reticle: [0.1, 0.84, 0.84, 0.4, 0, pSteel], flood: [0.36, 0.32, 1.32, 0.24, 0, pSteel],
      };
      const [bw, bh, bd, px, py, mat] = dims[spec.payload];
      ap(g(new THREE.BoxGeometry(bw, bh, bd)), mat, head).position.set(px, py, 0);
    }
    return { index: idx, shoulder, yawPivot, pitchPivot, head, restYaw: spec.bend * DEG, pickables, outlineMeshes: pickables.map(makeHull) };
  });

  const crown = new THREE.Group(), lotusCore = new THREE.Group(), halo = new THREE.Group(), beaconsGroup = new THREE.Group();
  crown.position.y = 4.8; lotusCore.position.y = 0.95; halo.position.set(0, 1.0, -0.62);
  spine.add(crown); crown.add(lotusCore, halo, beaconsGroup);
  regBone('crown', crown); regBone('lotusCore', lotusCore); regBone('halo', halo);

  const lotusPickables: THREE.Mesh[] = [];
  const cp = (geo: THREE.BufferGeometry, mat: THREE.Material, par: THREE.Object3D = crown, cast = true) => {
    const m = addProxy(geo, mat, par, true, cast);
    m.userData.anchor = 'lotus';
    lotusPickables.push(m);
    return m;
  };
  const capP = cp(g(new THREE.CylinderGeometry(0.72, 0.5, 0.26, 8)), pSteel); capP.position.y = 0.1;
  const daisP = cp(g(new THREE.CylinderGeometry(1.02, 0.86, 0.12, 16)), pCarbon); daisP.position.y = 0.3;
  const coreP = cp(g(new THREE.IcosahedronGeometry(0.3, 0)), pAccent, lotusCore, false);
  const haloP = cp(g(new THREE.TorusGeometry(1.5, 0.03, 6, 36)), pSteel, halo, false);
  const wireMat = new THREE.LineBasicMaterial({ color: initial.accent, transparent: true, opacity: 0.85 });
  const haloLineMat = new THREE.LineBasicMaterial({ color: initial.accent, transparent: true, opacity: initial.mode === 'light' ? 0.46 : 0.54, depthWrite: false });
  const tickLineMat = new THREE.LineBasicMaterial({ color: initial.mode === 'light' ? initial.totemSteel : initial.accentSoft, transparent: true, opacity: initial.mode === 'light' ? 0.55 : 0.62, depthWrite: false });
  extraMats.push(wireMat, haloLineMat, tickLineMat);
  const lotusWire = new THREE.LineSegments(g(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.49, 0))), wireMat);
  lotusWire.position.y = 0.95;
  crown.add(lotusWire);

  // Watchmaker concentric halo calibration hairlines (R = 1.66m with 180 micro-degree ticks + R = 1.38m inner thread)
  const haloPts: number[] = [];
  const pushRing = (r: number, segs: number, z = 0) => {
    for (let i = 0; i < segs; i += 1) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      haloPts.push(Math.sin(a0) * r, Math.cos(a0) * r, z, Math.sin(a1) * r, Math.cos(a1) * r, z);
    }
  };
  pushRing(1.66, 180, 0.008);
  pushRing(1.38, 120, 0.012);
  for (let i = 0; i < 180; i += 1) {
    const a = (i / 180) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
    const len = i % 15 === 0 ? 0.11 : i % 5 === 0 ? 0.06 : 0.028;
    haloPts.push(s * 1.66, c * 1.66, 0.008, s * (1.66 + len), c * (1.66 + len), 0.008);
  }
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2, s = Math.sin(a), c = Math.cos(a);
    haloPts.push(s * 1.32, c * 1.32, 0.01, s * 1.84, c * 1.84, 0.01);
  }
  const haloHairline = new THREE.LineSegments(g(new THREE.BufferGeometry()).setAttribute('position', new THREE.Float32BufferAttribute(haloPts, 3)), haloLineMat);
  halo.add(haloHairline);

  const bGeo = g(new THREE.OctahedronGeometry(0.014, 0));
  const crossGeo = g(new THREE.BufferGeometry()).setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-0.06, 0, 0, 0.06, 0, 0, 0, -0.06, 0, 0, 0.06, 0, 0, 0, -0.06, 0, 0, 0.06], 3),
  );
  const beacons = [[20, 0.42, 2.5, 0.06], [95, 0.5, 1.65, 0.12], [170, 0.4, 2.15, 0.05], [250, 0.52, 1.3, 0.14], [320, 0.46, 1.9, 0.09]].map(([deg, r, h, l], i) => {
    const holder = new THREE.Group(), a = deg * DEG;
    holder.position.set(Math.sin(a) * r, 0.36, Math.cos(a) * r);
    holder.rotation.set(Math.cos(a) * l, 0, -Math.sin(a) * l);
    beaconsGroup.add(holder);
    const tip = addM(bGeo, i === 0 || i === 2 ? mats.accentBright : mats.rimTick, holder, false);
    tip.position.y = h + 0.05;
    const cross = new THREE.LineSegments(crossGeo, tickLineMat);
    cross.position.y = h + 0.05;
    holder.add(cross);
    return tip;
  });

  let bakedGeos: THREE.BufferGeometry[] = [], bakedObjs: THREE.Object3D[] = [], metalMaps: MetalMaps | null = null;
  const boneList = BONE_NAMES.map((n) => boneGroups.get(n)!), invRoot = new THREE.Matrix4();
  const clearBaked = () => {
    bakedObjs.forEach((o) => o.parent?.remove(o));
    bakedGeos.forEach((geo) => geo.dispose());
    bakedObjs = []; bakedGeos = [];
  };
  const syncBones = () => {
    root.updateMatrixWorld(true);
    invRoot.copy(root.matrixWorld).invert();
    for (let i = 0; i < boneList.length; i += 1) mats.boneUniform.value[i].multiplyMatrices(invRoot, boneList[i].matrixWorld);
  };

  let plaquesPainted = false;
  return {
    root, spine, crown, lotusCore, lotusWire, halo, gear0, gear1, arms, lotusPickables,
    lotusOutline: [capP, daisP, coreP, haloP].map(makeHull), beacons,
    proxyStats: { lod: 'proxy', baseTriangles: Math.round(proxyTris), effectiveTriangles: Math.round(proxyTris), triangles: Math.round(proxyTris), instances: 0, drawCalls: proxyDraws, logicalParts: proxyDraws },
    setFrame0Mode: (on) => {
      plaqueGroup.visible = beaconsGroup.visible = lotusWire.visible = haloHairline.visible = !on;
      floor.material = on ? pFloor : mats.floor;
      if (!on && !plaquesPainted) { plaquesPainted = true; initPlaques(); }
    },
    applyBakedPack: (pack, maps) => {
      clearBaked();
      proxyVis.forEach((m) => (m.visible = false));
      proxyPick.forEach((m) => m.layers.set(1));
      for (const c of pack.chunks) {
        const par = boneGroups.get(c.spec.bone);
        if (!par) { c.geometry.dispose(); continue; }
        const mesh = new THREE.Mesh(c.geometry, mats.byBucket(c.spec.mat));
        mesh.castShadow = c.spec.castShadow; mesh.receiveShadow = c.spec.mat !== 'sapphire'; mesh.layers.set(0);
        par.add(mesh); bakedObjs.push(mesh); bakedGeos.push(c.geometry);
      }
      for (const grp of pack.instanceGroups) {
        const baseGeo = pack.archetypes[grp.arch];
        if (!baseGeo) continue;
        const geo = baseGeo.clone();
        geo.setAttribute('aBone', new THREE.InstancedBufferAttribute(grp.bones, 1));
        const im = new THREE.InstancedMesh(geo, mats.byBucket(grp.mat), grp.count);
        im.instanceMatrix.array.set(grp.matrices);
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false; im.layers.set(0);
        root.add(im); bakedObjs.push(im); bakedGeos.push(geo);
      }
      pack.archetypes.forEach((geo) => geo.dispose());
      mats.setVertexAoEnabled(true);
      if (maps) { if (metalMaps && metalMaps !== maps) metalMaps.dispose(); metalMaps = maps; mats.attachMetalMaps(maps, curPal); }
      syncBones();
      return { lod: pack.lod, baseTriangles: pack.baseTriangles, effectiveTriangles: pack.effectiveTriangles, triangles: pack.effectiveTriangles, instances: pack.instances, drawCalls: pack.drawCalls, logicalParts: pack.logicalParts };
    },
    syncBones,
    setPalette: (spec) => {
      curPal = spec;
      mats.applyPalette(spec);
      (pSteel.uniforms.uColor.value as THREE.Color).set(spec.totemSteel);
      (pCarbon.uniforms.uColor.value as THREE.Color).set(spec.totemCarbon);
      (pBrass.uniforms.uColor.value as THREE.Color).set(spec.totemTrim);
      (pAccent.uniforms.uColor.value as THREE.Color).set(spec.accent);
      (pAccent.uniforms.uEmissive.value as THREE.Color).set(spec.accent);
      (pFloor.uniforms.uColor.value as THREE.Color).set(spec.floor);
      wireMat.color.set(spec.accent);
      haloLineMat.color.set(spec.accent);
      haloLineMat.opacity = spec.mode === 'light' ? 0.46 : 0.54;
      tickLineMat.color.set(spec.mode === 'light' ? spec.totemSteel : spec.accentSoft);
      tickLineMat.opacity = spec.mode === 'light' ? 0.55 : 0.62;
      if (plaquesPainted) plaquePainters.forEach((fn) => fn(spec));
    },
    dispose: () => { clearBaked(); metalMaps?.dispose(); staticGeos.forEach((geo) => geo.dispose()); extraMats.forEach((m) => m.dispose()); },
  };
}
