import * as THREE from 'three';
import { PALETTE_BY_ID, type PaletteSpec } from '../palettes';

const SKY_VERT = `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const SKY_FRAG = `
uniform vec3 uTop,uHorizon,uZenith,uGlow;
uniform float uGlowAmt,uIsLight;
varying vec3 vDir;
void main(){
  vec3 d=normalize(vDir);
  vec3 col=mix(uHorizon,uTop,pow(clamp(d.y*1.6+0.12,0.0,1.0),0.52));
  col=mix(col,uZenith,smoothstep(0.55,1.0,d.y)*0.72);
  col+=uGlow*pow(max(dot(d,normalize(vec3(0.42,0.1,-1.0))),0.0),22.0)*uGlowAmt*(1.0-uIsLight*0.55);
  col=mix(col,mix(uTop*0.65,mix(uHorizon,uTop,0.25),uIsLight),smoothstep(0.02,-0.28,d.y));
  gl_FragColor=vec4(col,1.0);
  #include <colorspace_fragment>
}`;

const MONO_VERT = `
varying vec3 vNrm,vWorld;
void main(){
  vec4 w=modelMatrix*vec4(position,1.0);
  vWorld=w.xyz;
  vNrm=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

const MONO_FRAG = `
uniform vec3 uBase,uShadow,uRim,uSecondaryRim,uGlint;
uniform float uTopY,uBottomY,uRimAmt,uIsLight;
varying vec3 vNrm,vWorld;
void main(){
  float h=clamp((vWorld.y-uBottomY)/(uTopY-uBottomY),0.0,1.0);
  vec3 n=normalize(vNrm),v=normalize(cameraPosition-vWorld);
  float fres=pow(1.0-max(dot(n,v),0.0),4.5);
  float slash=pow(max(dot(n,normalize(vec3(0.96,0.12,0.08))),0.0),8.0);
  float counter=pow(max(dot(n,normalize(vec3(-0.96,0.16,0.08))),0.0),8.0);
  float glint=pow(max(n.y,0.0),20.0);
  vec3 darkCol=uBase*mix(0.55,0.96,h)
    +uRim*(slash*0.34+fres*0.14)*(0.14+0.86*pow(h,1.25))*uRimAmt
    +uSecondaryRim*counter*0.18*(0.12+0.88*h)*uRimAmt
    +uGlint*glint*0.24*h*uRimAmt;
  float shade=smoothstep(0.24,0.86,dot(n,normalize(vec3(-0.58,0.70,0.42)))*0.5+0.5);
  vec3 lightCol=mix(uShadow,uBase,shade)*mix(0.95,1.02,h)+uGlint*glint*0.07;
  lightCol=mix(lightCol,uShadow,fres*0.14);
  gl_FragColor=vec4(mix(darkCol,lightCol,uIsLight),1.0);
  #include <colorspace_fragment>
}`;

const SLAB_FRAG = `
uniform vec3 uFaceTop,uFaceBot,uCore,uRim;
uniform float uMinY,uMaxY,uIsLight;
varying vec3 vNrm,vWorld;
void main(){
  float h=clamp((vWorld.y-uMinY)/max(0.001,uMaxY-uMinY),0.0,1.0);
  vec3 n=normalize(vNrm),v=normalize(cameraPosition-vWorld);
  float frontFace=smoothstep(0.42,0.84,abs(n.z));
  float bevel=1.0-frontFace;
  float fres=pow(1.0-max(dot(n,v),0.0),3.6);
  float key=dot(n,normalize(vec3(-0.42,0.68,0.60)))*0.5+0.5;
  vec3 frontCol=mix(uFaceBot,uFaceTop,h)*mix(0.96,1.03,key);
  vec3 lightCore=mix(uCore,frontCol,0.45)*mix(0.94,1.05,key)+uRim*fres*0.09;
  vec3 darkCore=uCore*mix(0.88,1.10,key)+uRim*(fres*0.20+0.08);
  vec3 col=mix(mix(darkCore,lightCore,uIsLight),frontCol,frontFace);
  col+=uRim*bevel*pow(max(dot(n,normalize(vec3(0.75,0.4,0.5))),0.0),4.0)*mix(0.18,0.08,uIsLight);
  gl_FragColor=vec4(col,1.0);
  #include <colorspace_fragment>
}`;

export interface Backdrop {
  group: THREE.Group;
  sky: THREE.Mesh;
  skyMat: THREE.ShaderMaterial;
  beacons: THREE.Sprite[];
  setRim: (amt: number) => void;
  setPalette: (spec: PaletteSpec) => void;
  dispose: () => void;
}

function glowTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const half = 31.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.min(1, Math.hypot((x - half) / half, (y - half) / half));
      const a = r < 0.18 ? 1 - (r / 0.18) * 0.45 : r < 0.5 ? 0.55 - ((r - 0.18) / 0.32) * 0.43 : 0.12 * (1 - (r - 0.5) / 0.5);
      const o = (y * size + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.max(0, Math.min(255, Math.round(a * 255)));
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function buildBackdrop(initial: PaletteSpec = PALETTE_BY_ID.cobalt): Backdrop {
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const tg = <T extends THREE.BufferGeometry>(g: T) => (geos.push(g), g);
  const tm = <T extends THREE.Material>(m: T) => (mats.push(m), m);
  const group = new THREE.Group();

  const skyMat = tm(new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(initial.skyTop) }, uHorizon: { value: new THREE.Color(initial.skyHorizon) },
      uZenith: { value: new THREE.Color(initial.skyZenith) }, uGlow: { value: new THREE.Color(initial.skyGlow) },
      uGlowAmt: { value: initial.skyGlowAmt }, uIsLight: { value: initial.mode === 'light' ? 1 : 0 },
    },
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false,
  }));
  const sky = new THREE.Mesh(tg(new THREE.SphereGeometry(90, 32, 16)), skyMat);
  sky.renderOrder = -10;
  group.add(sky);

  const monoMats: { mat: THREE.ShaderMaterial; shadeScale: number }[] = [];
  const monoMat = (shadeScale: number, top: number) => {
    const m = tm(new THREE.ShaderMaterial({
      uniforms: {
        uBase: { value: new THREE.Color(initial.monolithBase) }, uShadow: { value: new THREE.Color(initial.monolithShadow) },
        uRim: { value: new THREE.Color(initial.monolithRim) }, uSecondaryRim: { value: new THREE.Color(initial.monolithSecondaryRim) },
        uGlint: { value: new THREE.Color(initial.monolithGlint) }, uTopY: { value: top }, uBottomY: { value: -3 },
        uRimAmt: { value: 1 }, uIsLight: { value: initial.mode === 'light' ? 1 : 0 },
      },
      vertexShader: MONO_VERT, fragmentShader: MONO_FRAG,
    }));
    monoMats.push({ mat: m, shadeScale });
    return m;
  };
  const latticeMat = tm(new THREE.LineBasicMaterial({ color: initial.latticeLine, transparent: true, opacity: initial.latticeOpacity, depthWrite: false }));
  const latticeAccent = tm(new THREE.LineBasicMaterial({ color: initial.accent, transparent: true, opacity: 0.62, depthWrite: false }));
  const trussMat = tm(new THREE.LineBasicMaterial({ color: initial.trussLine }));
  const cableMat = tm(new THREE.LineBasicMaterial({ color: initial.cableLine }));

  // 0 · Monumental Off-Frame Architectural Macro-Slabs (Wave 8.12 · Horizontal-Dominant Monolith Framing)
  const macroMat = tm(new THREE.ShaderMaterial({
    uniforms: {
      uFaceTop: { value: new THREE.Color('#DCE4F2') },
      uFaceBot: { value: new THREE.Color('#CBD7EB') },
      uCore: { value: new THREE.Color('#BCCAE2') },
      uRim: { value: new THREE.Color(initial.accent) },
      uMinY: { value: -6.5 },
      uMaxY: { value: 14.5 },
      uIsLight: { value: initial.mode === 'light' ? 1 : 0 },
    },
    vertexShader: MONO_VERT,
    fragmentShader: SLAB_FRAG,
  }));
  const macroSeamMat = tm(new THREE.LineBasicMaterial({ color: initial.accent, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }));

  const chamferSlabGeo = (w: number, h: number, d: number, bev = 0.09) => {
    const hw = w * 0.5, hh = h * 0.5;
    const sh = new THREE.Shape().moveTo(-hw, -hh).lineTo(hw, -hh).lineTo(hw, hh).lineTo(-hw, hh).closePath();
    const g = tg(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: bev * 1.35, bevelSize: bev, bevelSegments: 2 }));
    g.translate(0, 0, -d * 0.5);
    return g;
  };
  // Off-frame far-left plane + wide upper-right cantilevered soffit/lintel (zero vertical bars beside the totem)
  const macroLeftSlab = new THREE.Mesh(chamferSlabGeo(13.0, 15.0, 0.38, 0.09), macroMat);
  macroLeftSlab.position.set(-12.2, 2.2, -6.8);
  const macroRightSlab = new THREE.Mesh(chamferSlabGeo(16.5, 8.0, 0.34, 0.09), macroMat);
  macroRightSlab.position.set(14.2, 8.8, -12.8);

  const seamPts: number[] = [
    -18.7, 2.35, -6.46, -5.7, 2.35, -6.46,
    -18.7, 5.8, -6.46, -5.7, 5.8, -6.46,
    5.95, 4.78, -12.48, 22.45, 4.78, -12.48,
  ];
  const macroSeams = new THREE.LineSegments(tg(new THREE.BufferGeometry()).setAttribute('position', new THREE.Float32BufferAttribute(seamPts, 3)), macroSeamMat);
  group.add(macroLeftSlab, macroRightSlab, macroSeams);

  const block = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, lat = 1.1, ry = 0) => {
    const m = new THREE.Mesh(tg(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y + h / 2, z);
    m.rotation.y = ry;
    group.add(m);
    if (lat > 0) {
      const pts: number[] = [];
      const fz = d / 2 + 0.02;
      for (let yy = -h / 2; yy <= h / 2; yy += lat) pts.push(-w / 2, yy, fz, w / 2, yy, fz);
      for (let xx = -w / 2; xx <= w / 2; xx += lat) pts.push(xx, -h / 2, fz, xx, h / 2, fz);
      for (let yy = -h / 2; yy + lat <= h / 2; yy += lat * 2) pts.push(-w / 2, yy, fz, w / 2, yy + lat * 2, fz);
      const lg = tg(new THREE.BufferGeometry()).setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      m.add(new THREE.LineSegments(lg, latticeMat));
    }
  };

  const beacons: THREE.Sprite[] = [];
  const beaconInfo: { role: 'accent' | 'secondary'; core: THREE.Mesh }[] = [];
  const glowTex = glowTexture();
  const beacon = (x: number, y: number, z: number, role: 'accent' | 'secondary', size: number) => {
    const col = role === 'accent' ? initial.accent : initial.secondaryGlow;
    const s = new THREE.Sprite(tm(new THREE.SpriteMaterial({ map: glowTex, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })));
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    const core = new THREE.Mesh(tg(new THREE.SphereGeometry(size * 0.022, 8, 6)), tm(new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.4) })));
    core.position.set(x, y, z);
    group.add(s, core);
    beacons.push(s);
    beaconInfo.push({ role, core });
  };

  // 1 · Left Stupa + 2 · Center Arch Gate + 3 · Right Slabs + 4 · Truss Mast + 5 · Horizon + 6 · Cables
  const stupa = monoMat(1, 22);
  let ty = -3;
  for (const [w, h] of [[8.4, 4.2], [6.8, 4.0], [5.4, 3.8], [4.0, 3.4], [2.6, 3.0]]) {
    block(w, h, w * 0.9, -15.5, ty, -26, stupa, 1.2);
    ty += h;
  }
  const spire = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.05, 0.5, 5, 6)), stupa);
  spire.position.set(-15.5, ty + 2.5, -26);
  group.add(spire);
  beacon(-15.5, ty + 5.2, -26, 'accent', 2.8);

  const gateShape = new THREE.Shape().moveTo(-7, -4.5).lineTo(7, -4.5).lineTo(7, 21).lineTo(-7, 21).closePath();
  const hole = new THREE.Path().moveTo(-4.6, -3.6).lineTo(-4.6, 9.5).quadraticCurveTo(-4.6, 15.2, 0, 17.6).quadraticCurveTo(4.6, 15.2, 4.6, 9.5).lineTo(4.6, -3.6).closePath();
  gateShape.holes.push(hole);
  const gate = new THREE.Mesh(tg(new THREE.ExtrudeGeometry(gateShape, { depth: 2.4, bevelEnabled: false, curveSegments: 10 })), monoMat(0.94, 20));
  gate.position.set(1.2, 0, -31);
  const hPts = hole.getPoints(14);
  const gePts: number[] = [];
  for (let i = 0; i < hPts.length - 1; i += 1) gePts.push(hPts[i].x, hPts[i].y, 2.45, hPts[i + 1].x, hPts[i + 1].y, 2.45);
  gate.add(new THREE.LineSegments(tg(new THREE.BufferGeometry()).setAttribute('position', new THREE.Float32BufferAttribute(gePts, 3)), latticeAccent));
  group.add(gate);
  beacon(1.2, 21.6, -29.6, 'secondary', 2.2);

  const slab = monoMat(0.98, 26);
  block(2.6, 27, 3.2, 13.5, -3, -27, slab, 1.3, -0.15);
  block(2.2, 23, 3.0, 18.6, -3, -24.5, slab, 1.3, -0.3);
  const bridge = new THREE.Mesh(tg(new THREE.BoxGeometry(6.4, 0.5, 1.2)), slab);
  bridge.position.set(16, 17.5, -25.8);
  bridge.rotation.y = -0.22;
  group.add(bridge);
  beacon(13.5, 24.6, -26.6, 'accent', 2.4);
  beacon(18.6, 20.6, -24, 'secondary', 1.5);

  const tPts: number[] = [];
  for (let y = -3; y < 24; y += 1.4) {
    const s1 = 1.6 * (1 - (y + 3) / 30);
    const s2 = 1.6 * (1 - (y + 4.4) / 30);
    tPts.push(25 - s1, y, -22, 25 - s2, y + 1.4, -22, 25 + s1, y, -22, 25 + s2, y + 1.4, -22, 25 - s1, y, -22, 25 + s2, y + 1.4, -22, 25 + s1, y, -22, 25 - s2, y + 1.4, -22, 25 - s2, y + 1.4, -22, 25 + s2, y + 1.4, -22);
  }
  group.add(new THREE.LineSegments(tg(new THREE.BufferGeometry()).setAttribute('position', new THREE.Float32BufferAttribute(tPts, 3)), trussMat));
  beacon(25, 24.6, -22, 'accent', 2.1);

  const low = monoMat(0.88, 6);
  for (const [w, h, d, x, z, l, ry] of [[9, 3.5, 4, -6, -20, 0.9, 0.1], [6, 2.4, 3, 7.5, -18.5, 0.9, -0.2], [12, 1.8, 5, 22, -19, 0, 0], [10, 2.6, 4, -24, -21, 0.9, 0.3]]) {
    block(w, h, d, x, -3, z, low, l, ry);
  }
  for (const [a, b, sag] of [
    [new THREE.Vector3(-30, 19, -16), new THREE.Vector3(13.5, 22, -27), 3.4],
    [new THREE.Vector3(-30, 17.4, -15), new THREE.Vector3(13.5, 21, -27), 3.0],
    [new THREE.Vector3(13.5, 22.5, -27), new THREE.Vector3(25, 24, -22), 1.2],
    [new THREE.Vector3(18.6, 19, -24.5), new THREE.Vector3(40, 9, -14), 2.2],
    [new THREE.Vector3(-15.5, 15, -26), new THREE.Vector3(1.2, 19, -30), 1.6],
  ] as [THREE.Vector3, THREE.Vector3, number][]) {
    const pts = Array.from({ length: 41 }, (_, i) => {
      const p = a.clone().lerp(b, i / 40);
      p.y -= Math.sin((Math.PI * i) / 40) * sag;
      return p;
    });
    group.add(new THREE.Line(tg(new THREE.BufferGeometry().setFromPoints(pts)), cableMat));
  }

  const setPalette = (s: PaletteSpec) => {
    const lt = s.mode === 'light';
    const su = skyMat.uniforms;
    su.uTop.value.set(s.skyTop);
    su.uHorizon.value.set(s.skyHorizon);
    su.uZenith.value.set(s.skyZenith);
    su.uGlow.value.set(s.skyGlow);
    su.uGlowAmt.value = s.skyGlowAmt;
    su.uIsLight.value = lt ? 1 : 0;
    const base = new THREE.Color(s.monolithBase);
    for (const { mat, shadeScale } of monoMats) {
      const u = mat.uniforms;
      u.uBase.value.copy(base).multiplyScalar(lt ? 1 : shadeScale);
      u.uShadow.value.set(s.monolithShadow);
      u.uRim.value.set(s.monolithRim);
      u.uSecondaryRim.value.set(s.monolithSecondaryRim);
      u.uGlint.value.set(s.monolithGlint);
      u.uIsLight.value = lt ? 1 : 0;
    }
    latticeMat.color.set(s.latticeLine);
    latticeMat.opacity = lt ? 0.33 : s.latticeOpacity;
    latticeAccent.color.set(s.accent);
    latticeAccent.opacity = lt ? 0.68 : 0.56;
    trussMat.color.set(s.trussLine);
    cableMat.color.set(s.cableLine);
    const mu = macroMat.uniforms;
    if (s.id === 'cobalt') {
      mu.uFaceTop.value.set('#DCE4F2'); mu.uFaceBot.value.set('#CBD7EB'); mu.uCore.value.set('#BCCAE2');
    } else if (s.id === 'jade') {
      mu.uFaceTop.value.set('#122E35'); mu.uFaceBot.value.set('#0A1D22'); mu.uCore.value.set('#0A2026');
    } else {
      mu.uFaceTop.value.set('#242C36'); mu.uFaceBot.value.set('#161B22'); mu.uCore.value.set('#171D25');
    }
    mu.uRim.value.set(s.accent);
    mu.uIsLight.value = lt ? 1 : 0;
    macroSeamMat.color.set(lt ? s.accent : s.accentSoft);
    macroSeamMat.opacity = lt ? 0.22 : 0.26;
    beacons.forEach((sp, i) => {
      const { role, core } = beaconInfo[i];
      (sp.material as THREE.SpriteMaterial).color.set(role === 'accent' ? s.accent : s.secondaryGlow);
      sp.visible = !lt;
      const col = new THREE.Color(role === 'accent' ? s.accent : lt ? s.totemSteel : s.secondaryGlow);
      if (!lt) col.multiplyScalar(2.4);
      (core.material as THREE.MeshBasicMaterial).color.copy(col);
    });
  };
  setPalette(initial);

  return {
    group, sky, skyMat, beacons,
    setRim: (amt) => monoMats.forEach(({ mat }) => (mat.uniforms.uRimAmt.value = amt)),
    setPalette,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      glowTex.dispose();
    },
  };
}
