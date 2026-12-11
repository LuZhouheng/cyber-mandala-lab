import * as THREE from 'three';
import { ENTRIES, HIGHLIGHT_REEL } from '../data';
import { PALETTE_BY_ID, type PaletteSpec } from '../palettes';
import { DEFAULT_PARAMS, type StageParams } from '../params';
import { buildBackdrop, type Backdrop } from './backdrop';
import { loadMetalMaps, loadRigPack } from './bakedRig';
import { buildGraphicField, type GraphicField } from './graphicField';
import { OpticalPass, createOutlineMaterial, fisheyeForward, fisheyeInverse } from './post';
import { WorkTextures, buildScreenWall, type ScreenWall, type SliceMaterial } from './screens';
import { ARM_LENGTH_RATIO, CALIBER_CONTRAST_RATIO, MAX_ARM_SEGMENTS, buildTotem, createRigMaterials, type RigMaterials, type TotemRig } from './totem';
import { TypePlane } from './typography';

export type ViewId = 'watch' | 'works' | 'about';
export type ShotId = 'hero' | 'works' | 'detail' | 'nexus' | 'about';

export interface TotemPerfTelemetry {
  firstFrameMs: number;
  bootBreakdown?: { glMs: number; buildMs: number; render0Ms: number };
  hyperSwapMs: number | null;
  pmremMs: number | null;
  lod: 'proxy' | 'l0' | 'hi';
  baseTriangles: number;
  effectiveTriangles: number;
  triangles: number;
  instances: number;
  drawCalls: number;
  logicalParts: number;
  microPoints: number;
  microPointCount: number;
  hairlineSegments: number;
  hairlineSegmentCount: number;
  l0Kb: number | null;
  hiKb: number | null;
  fps: number;
  armLengthRatio: number;
  maxArmSegments: number;
  caliberContrastRatio: number;
  tvHighlightCount: number;
  orbitYaw: number;
}
declare global { interface Window { __TOTEM_PERF__?: TotemPerfTelemetry } }
export interface StageCallbacks { onHover: (a: string | null) => void; onAnchorClick: (a: string) => void; onEmptyClick?: () => void; onReelChange?: (index: number) => void }
export interface StageOptions { reducedMotion: boolean; initialIndex: number; initialPalette?: PaletteSpec }
const TV_REEL_INTERVAL = 8.0;

class Spring {
  v = 0;
  constructor(public x = 0) {}
  step(target: number, k: number, zeta: number, dt: number) {
    this.v += (k * (target - this.x) - 2 * zeta * Math.sqrt(k) * this.v) * dt;
    this.x += this.v * dt;
  }
}

interface Shot { pos: THREE.Vector3; target: THREE.Vector3; fov: number }
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const r2 = (n: number) => Math.round(n * 100) / 100;

const ENV_PANELS: Record<'light' | 'dark', [number, number, string, number, [number, number, number]][]> = {
  light: [[14, 14, '#FFFFFF', 2.4, [0, 9.5, 1]], [10, 8, '#FAFBFD', 1.7, [-8, 3, 4]], [10, 8, '#F2F4F8', 1.5, [8, 2, -2]], [14, 14, '#D6DCE6', 0.9, [0, -9, 0]], [10, 6, '#F5F7FA', 1.3, [0, 3, -9]]],
  dark: [[8, 4.5, '#F6F7FA', 5.2, [-3, 9, 5]], [1.8, 12, '#EFECE6', 4.6, [9, 1.5, -3]], [6, 8, '#95A2B8', 1.15, [-9, 1.5, -2]], [9, 1.6, '#C8D0DC', 1.1, [0, -6, 6]], [7, 4, '#242934', 1.0, [0, 2, -9]]],
};

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private params: StageParams = { ...DEFAULT_PARAMS };
  private palette: PaletteSpec;
  private mats: RigMaterials;
  private outlineMat: THREE.ShaderMaterial;
  private totem: TotemRig;
  private full: {
    wall: ScreenWall; backdrop: Backdrop; graphicField: GraphicField; typePlane: TypePlane; post: OpticalPass;
    textures: WorkTextures; screenMats: THREE.MeshStandardMaterial[];
  } | null = null;
  private envRT: Partial<Record<'light' | 'dark', THREE.WebGLRenderTarget>> = {};
  private L: { key: THREE.DirectionalLight; rim: THREE.DirectionalLight; cool: THREE.DirectionalLight; mint: THREE.PointLight; hemi: THREE.HemisphereLight; base: THREE.PointLight; screen: THREE.PointLight };
  private armStates: { segments: { pitch: Spring; yaw: Spring }[]; headYaw: Spring; headPitch: Spring; massFactor: number; phase: number }[];
  private spineYaw = new Spring(0);
  private crownTilt = new Spring(0);
  private orbitYaw = new Spring(0);
  private orbitPitch = new Spring(0);

  private perf: TotemPerfTelemetry;
  private ro: ResizeObserver;
  private raycaster = new THREE.Raycaster();
  private pickables: THREE.Object3D[] = [];
  private calloutEl: HTMLElement | null = null;
  private st = {
    boot: 0, w: 1, h: 1, raf: 0, last: 0, time: 0, frames: 0, fpsFrames: 0, fpsLast: 0,
    pmrem: false, hyper: false, disposed: false,
    view: 'watch' as ViewId, shot: 'hero' as ShotId, theater: false,
    tween: null as { from: Shot; t: number; dur: number; start: number } | null, settleTimer: 0,
    inside: false, dirty: false, lastMove: -10, frozen: false, downAt: null as { x: number; y: number } | null,
    dragging: false, dragMoved: false, lastDrag: null as { x: number; y: number } | null,
    orbitTargetYaw: 0, orbitTargetPitch: 0, orbitReleaseAt: -10,
    hovered: null as string | null, focusArm: null as number | null,
    kNow: DEFAULT_PARAMS.baseK, dimNow: 0, typeOp: 1,
    index: 0, seq: 0, reelTimer: 0,
    trans: null as { t: number; dur: number } | null, wingTrans: null as { t: number; dur: number } | null,
    video: null as HTMLVideoElement | null, videoTex: null as THREE.VideoTexture | null,
  };
  private camTarget = new THREE.Vector3();
  private parallax = new THREE.Vector2();
  private ptr = new THREE.Vector2(0.5, 0.5);
  private ndc = new THREE.Vector2();
  private tmpV = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private aimT = new THREE.Vector3(0, 2, 12);

  constructor(private container: HTMLElement, private cbs: StageCallbacks, private opts: StageOptions) {
    this.st.boot = performance.now();
    this.st.index = opts.initialIndex;
    this.palette = opts.initialPalette ?? PALETTE_BY_ID.cobalt;
    const w = window.innerWidth || 1440;
    const h = window.innerHeight || 900;
    const pr = Math.min(window.devicePixelRatio || 1, w / Math.max(1, h) < 0.9 ? 2.5 : 2);
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.floor(w * pr)), height: Math.max(1, Math.floor(h * pr)), className: 'stage-canvas' });
    canvas.setAttribute('aria-hidden', 'true');

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = this.palette.exposure;
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(this.palette.skyTop, 1);
    container.appendChild(canvas);
    this.renderer = renderer;
    this.st.w = w;
    this.st.h = h;
    const tGl = performance.now();

    this.camera = new THREE.PerspectiveCamera(this.params.fov, w / Math.max(1, h), 0.1, 220);
    this.scene.environment = null;
    this.scene.environmentIntensity = this.palette.envIntensity;

    const key = new THREE.DirectionalLight(this.palette.keyLightColor, this.params.keyIntensity);
    key.position.set(-4.5, 11, 7.5);
    key.target.position.set(0, 1.4, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 9, bottom: -5, near: 2, far: 32 });
    Object.assign(key.shadow, { bias: -0.0004, normalBias: 0.025 });
    const rim = new THREE.DirectionalLight(this.palette.rimLightColor, this.params.rimIntensity);
    rim.position.set(8, 3.5, -5.5);
    const cool = new THREE.DirectionalLight(this.palette.fillRimColor, this.palette.fillRimIntensity);
    cool.position.set(-8, 2.5, -4);
    const mint = new THREE.PointLight(this.palette.accent, this.palette.crownLightIntensity, 7.5, 2);
    mint.position.set(0.4, 4.3, 1.3);
    const hemi = new THREE.HemisphereLight(this.palette.hemiSky, this.palette.hemiGround, this.palette.hemiIntensity);
    const base = new THREE.PointLight(this.palette.baseSpillColor, this.palette.baseSpillIntensity, 5.5, 2);
    base.position.set(0.6, -2.0, 1.8);
    const screen = new THREE.PointLight(this.palette.screenLightColor, 5, 9, 2);
    this.L = { key, rim, cool, mint, hemi, base, screen };
    this.scene.add(key, key.target, rim, cool, mint, hemi, base, screen);

    this.mats = createRigMaterials(this.palette);
    this.outlineMat = createOutlineMaterial();
    this.totem = buildTotem(this.mats, (geo) => new THREE.Mesh(geo, this.outlineMat), this.palette);
    this.scene.add(this.totem.root);
    this.applyPaletteLightsAndPost(this.palette);

    this.raycaster.layers.set(1);
    this.pickables = [...this.totem.arms.flatMap((a) => a.pickables), ...this.totem.lotusPickables];
    this.armStates = this.totem.arms.map((arm, i) => ({
      segments: arm.segments.map((_, k) => ({ pitch: new Spring(arm.restPitch[k]), yaw: new Spring(arm.restYaw[k]) })),
      headYaw: new Spring(0), headPitch: new Spring(0), massFactor: arm.massFactor, phase: i * 1.15,
    }));
    this.initHeadRest();

    this.bindEvents(true);
    this.ro = new ResizeObserver(this.onResize);
    this.ro.observe(container);

    this.snapTo(this.computeShot('hero'));
    this.setSettled(false);
    const tR0 = performance.now();
    this.totem.setFrame0Mode(true);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
    this.st.frames += 1;
    const tDone = performance.now();
    this.perf = {
      firstFrameMs: r2(tDone - this.st.boot),
      bootBreakdown: { glMs: r2(tGl - this.st.boot), buildMs: r2(tR0 - tGl), render0Ms: r2(tDone - tR0) },
      hyperSwapMs: null, pmremMs: null, ...this.totem.proxyStats, microPoints: 0, microPointCount: 0, hairlineSegments: 0, hairlineSegmentCount: 0, l0Kb: null, hiKb: null, fps: 60, armLengthRatio: ARM_LENGTH_RATIO, maxArmSegments: MAX_ARM_SEGMENTS, caliberContrastRatio: CALIBER_CONTRAST_RATIO, tvHighlightCount: HIGHLIGHT_REEL.length, orbitYaw: 0,
    };
    this.publishPerf();
    this.startProgressiveLoad(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
    this.st.last = this.st.fpsLast = performance.now();
    this.st.raf = requestAnimationFrame(this.tick);
  }

  private onPageHide = () => this.dispose();
  private onVisibilityChange = () => { if (document.hidden) this.st.reelTimer = 0; };
  private publishPerf() { window.__TOTEM_PERF__ = { ...this.perf }; }

  private ensureFullScene() {
    if (this.full || this.st.disposed) return;
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const textures = new WorkTextures(maxAniso, this.palette);
    const fm = new THREE.MeshStandardMaterial({ color: this.palette.screenFrameColor, metalness: 0.6, roughness: 0.42 });
    const dm = new THREE.MeshStandardMaterial({ color: this.palette.screenDarkColor, metalness: 0.72, roughness: 0.4 });
    const wall = buildScreenWall(textures.placeholder, fm, this.mats.accent, dm);
    wall.pickables.forEach((m) => m.layers.enable(1));
    this.L.screen.position.copy(wall.center).addScaledVector(wall.normal, 2.4);
    this.pickables.push(...wall.pickables);
    const backdrop = buildBackdrop(this.palette);
    const pr = Math.min(window.devicePixelRatio || 1, this.aspect < 0.9 ? 2.5 : 2);
    const graphicField = buildGraphicField(this.palette, pr);
    const typePlane = new TypePlane(maxAniso, this.palette);
    const post = new OpticalPass(Math.min(4, this.renderer.capabilities.maxSamples));
    post.setSize(this.st.w, this.st.h, pr);
    this.scene.add(wall.group, backdrop.group, graphicField.group, typePlane.mesh);
    wall.group.visible = !(this.aspect < 0.9 && this.st.view === 'watch');
    this.full = { wall, backdrop, graphicField, typePlane, post, textures, screenMats: [fm, dm] };
    this.perf.microPoints = this.perf.microPointCount = graphicField.counts.microPoints;
    this.perf.hairlineSegments = this.perf.hairlineSegmentCount = graphicField.counts.hairlineSegments;
    this.perf.drawCalls += graphicField.counts.drawCalls;
    this.publishPerf();
    this.totem.setFrame0Mode(false);
    this.applyPaletteLightsAndPost(this.palette);
    this.setParams(this.params);
    this.placeTypePlane(false);
    this.loadInitialWork();
  }

  private ensureEnv(mode: 'light' | 'dark'): THREE.WebGLRenderTarget {
    if (this.envRT[mode]) return this.envRT[mode]!;
    const t0 = performance.now();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new THREE.Scene();
    const trash: { dispose: () => void }[] = [];
    const put = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      trash.push(geo, mat);
      const m = new THREE.Mesh(geo, mat);
      env.add(m);
      return m;
    };
    put(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: mode === 'light' ? 0xe7eaf0 : 0x07080b, side: THREE.BackSide }));
    for (const [w, h, col, gain, pos] of ENV_PANELS[mode]) {
      const m = put(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(gain), side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
    }
    const rt = pmrem.fromScene(env, mode === 'light' ? 0.04 : 0.035);
    trash.forEach((d) => d.dispose());
    pmrem.dispose();
    this.envRT[mode] = rt;
    if (this.perf.pmremMs === null) {
      this.perf.pmremMs = r2(performance.now() - t0);
      this.publishPerf();
    }
    return rt;
  }

  private startProgressiveLoad(maxAniso: number) {
    loadRigPack('l0').then((pack) => {
      this.perf.l0Kb = Math.round((pack.bytes / 1024) * 10) / 10;
      if (this.st.disposed || this.st.hyper) { pack.chunks.forEach((c) => c.geometry.dispose()); return this.publishPerf(); }
      const l0Stats = this.totem.applyBakedPack(pack);
      Object.assign(this.perf, l0Stats, { drawCalls: l0Stats.drawCalls + (this.full?.graphicField.counts.drawCalls ?? 0) });
      this.publishPerf();
    }).catch(() => {});

    Promise.all([loadRigPack('hi'), loadMetalMaps(maxAniso)]).then(([pack, maps]) => {
      if (this.st.disposed) {
        pack.chunks.forEach((c) => c.geometry.dispose());
        pack.archetypes.forEach((a) => a.dispose());
        return maps.dispose();
      }
      const hiStats = this.totem.applyBakedPack(pack, maps);
      Object.assign(this.perf, hiStats, { drawCalls: hiStats.drawCalls + (this.full?.graphicField.counts.drawCalls ?? 0) });
      this.st.hyper = true;
      this.perf.hiKb = Math.round((pack.bytes / 1024) * 10) / 10;
      this.perf.hyperSwapMs = r2(performance.now() - this.st.boot);
      this.publishPerf();
      if (this.st.frames >= 3 && !this.st.tween) this.setSettled(true);
    }).catch(() => {
      this.st.hyper = true;
      if (this.st.frames >= 3 && !this.st.tween) this.setSettled(true);
    });
  }

  private applyPaletteLightsAndPost(s: PaletteSpec) {
    const lt = s.mode === 'light';
    this.renderer.setClearColor(s.skyTop, 1);
    this.renderer.toneMappingExposure = s.exposure;
    if (this.st.pmrem) this.scene.environment = this.ensureEnv(s.mode).texture;
    this.scene.environmentIntensity = s.envIntensity;
    const setL = (l: THREE.Light, c: string, i: number) => { l.color.set(c); l.intensity = i; };
    setL(this.L.key, s.keyLightColor, this.params.keyIntensity * s.keyGain);
    setL(this.L.rim, s.rimLightColor, this.params.rimIntensity * s.rimGain);
    setL(this.L.cool, s.fillRimColor, s.fillRimIntensity);
    setL(this.L.mint, s.accent, s.crownLightIntensity);
    setL(this.L.hemi, s.hemiSky, s.hemiIntensity);
    this.L.hemi.groundColor.set(s.hemiGround);
    setL(this.L.base, s.baseSpillColor, s.baseSpillIntensity);
    setL(this.L.screen, s.screenLightColor, lt ? 3.2 : 5.0);
    if (this.full) {
      const { wall, post, screenMats } = this.full;
      screenMats[0].color.set(s.screenFrameColor);
      screenMats[1].color.set(s.screenDarkColor);
      [wall.mainMat, wall.wingLMat, wall.wingRMat].forEach((m) => m.uniforms.uFlashColor.value.set(s.accent));
      post.material.uniforms.uVignette.value = s.vignette;
      post.material.uniforms.uMode.value = lt ? 1 : 0;
      (post.material.uniforms.uDimTint.value as THREE.Color).set(s.dimTint);
    }
    (this.outlineMat.uniforms.uColor.value as THREE.Color).set(s.marker);
  }

  setPalette(spec: PaletteSpec) {
    this.palette = spec;
    this.applyPaletteLightsAndPost(spec);
    this.totem.setPalette(spec);
    if (!this.full) return;
    const { wall, backdrop, graphicField, typePlane, textures } = this.full;
    backdrop.setPalette(spec);
    graphicField.setPalette(spec);
    typePlane.setPalette(spec);
    const n = ENTRIES.length, prev = (this.st.index - 1 + n) % n, next = (this.st.index + 1) % n;
    const flags = [textures.isPlate(this.st.index), textures.isPlate(prev), textures.isPlate(next)];
    const disposed = textures.invalidatePlates(spec);
    if (disposed.size) {
      for (const m of [wall.mainMat, wall.wingLMat, wall.wingRMat]) {
        if (disposed.has(m.uniforms.uTexA.value)) m.uniforms.uTexA.value = textures.placeholder;
        if (disposed.has(m.uniforms.uTexB.value)) m.uniforms.uTexB.value = textures.placeholder;
      }
    }
    if (flags[0]) this.setWork(this.st.index, true);
    else {
      const seq = this.st.seq;
      if (flags[1]) textures.get(prev, spec).then((t) => !this.st.disposed && seq === this.st.seq && this.setStatic(wall.wingLMat, t));
      if (flags[2]) textures.get(next, spec).then((t) => !this.st.disposed && seq === this.st.seq && this.setStatic(wall.wingRMat, t));
    }
  }

  setParams(p: StageParams) {
    this.params = { ...p };
    this.L.key.intensity = p.keyIntensity * this.palette.keyGain;
    this.L.rim.intensity = p.rimIntensity * this.palette.rimGain;
    const u = this.outlineMat.uniforms;
    u.uFps.value = this.opts.reducedMotion ? 0 : p.boilFps;
    u.uWidth.value = p.outlineWidth;
    u.uAmp.value = this.opts.reducedMotion ? 0 : p.outlineAmplitude;
    (u.uColor.value as THREE.Color).set(p.outlineColor);
    if (this.full) {
      this.full.backdrop.setRim(clamp(p.rimIntensity / 3.8, 0, 2.5));
      this.full.post.material.uniforms.uGrain.value = p.grainOpacity;
      [this.full.wall.mainMat, this.full.wall.wingLMat, this.full.wall.wingRMat].forEach((m) => (m.uniforms.uStrength.value = p.sliceTearStrength));
    }
    this.placeTypePlane(this.st.frames <= 1);
  }

  setCalloutEl(el: HTMLElement | null) { this.calloutEl = el; }

  setView(view: ViewId, shot: ShotId, fromKey = false) {
    this.ensureFullScene();
    this.st.view = view;
    this.st.reelTimer = 0;
    if (fromKey) {
      this.st.frozen = true;
      this.armStates.forEach((s) => {
        s.headYaw.v = s.headPitch.v = 0;
        s.segments.forEach((seg) => (seg.pitch.v = seg.yaw.v = 0));
      });
    }
    if (view !== 'watch') {
      this.st.focusArm = null;
      this.st.orbitTargetYaw = this.st.orbitTargetPitch = 0;
      this.st.dragging = false;
      this.st.lastDrag = null;
    }
    this.goTo(shot);
  }

  setTheater(open: boolean) {
    if (this.st.theater === open) return;
    this.st.theater = open;
    if (open) this.st.reelTimer = 0;
    this.goTo(this.st.shot);
  }

  setFocusArm(index: number | null) {
    this.st.focusArm = index;
    this.applyHover(this.st.hovered, true);
  }

  setWork(index: number, force = false) {
    this.ensureFullScene();
    this.st.reelTimer = 0;
    if ((!force && index === this.st.index && !this.st.trans) || !this.full) return;
    const { textures, wall } = this.full;
    this.st.index = index;
    const seq = ++this.st.seq, n = ENTRIES.length;
    textures.get(index, this.palette).then((tex) => {
      if (this.st.disposed || seq !== this.st.seq) return;
      this.beginTrans(wall.mainMat, tex);
      this.st.trans = { t: 0, dur: this.opts.reducedMotion ? 0.001 : 0.95 };
    });
    Promise.all([textures.get((index - 1 + n) % n, this.palette), textures.get((index + 1) % n, this.palette)]).then(([tp, tn]) => {
      if (this.st.disposed || seq !== this.st.seq) return;
      this.beginTrans(wall.wingLMat, tp);
      this.beginTrans(wall.wingRMat, tn);
      this.st.wingTrans = { t: 0, dur: this.opts.reducedMotion ? 0.001 : 1.15 };
    });
    void textures.get((index + 2) % n, this.palette);
  }

  private bindEvents(on: boolean) {
    const el = this.renderer.domElement;
    if (on) {
      el.addEventListener('pointermove', this.onPtrMove);
      el.addEventListener('pointerdown', this.onPtrDown);
      el.addEventListener('pointerup', this.onPtrUp);
      el.addEventListener('pointercancel', this.onPtrCancel);
      el.addEventListener('pointerleave', this.onPtrLeave);
      window.addEventListener('resize', this.onResize);
      window.addEventListener('pagehide', this.onPageHide);
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    } else {
      el.removeEventListener('pointermove', this.onPtrMove);
      el.removeEventListener('pointerdown', this.onPtrDown);
      el.removeEventListener('pointerup', this.onPtrUp);
      el.removeEventListener('pointercancel', this.onPtrCancel);
      el.removeEventListener('pointerleave', this.onPtrLeave);
      window.removeEventListener('resize', this.onResize);
      window.removeEventListener('pagehide', this.onPageHide);
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  dispose() {
    if (this.st.disposed) return;
    this.st.disposed = true;
    cancelAnimationFrame(this.st.raf);
    this.bindEvents(false);
    this.ro.disconnect();
    window.clearTimeout(this.st.settleTimer);
    this.stopVideo();
    const f = this.full;
    [this.totem, f?.wall, f?.backdrop, f?.graphicField, f?.typePlane, f?.post, f?.textures, ...(f?.screenMats ?? []), this.envRT.dark, this.envRT.light, this.outlineMat, this.L.key.shadow.map, ...this.mats.all].forEach((d) => d?.dispose());
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private get aspect() { return this.st.w / Math.max(1, this.st.h); }

  private computeShot(id: ShotId): Shot {
    const p = this.params, a = this.aspect, port = a < 0.9, zm = a < 1.25 ? clamp(1 + (1.25 - a) * 0.62, 1, 1.55) : 1;
    if (id === 'hero') {
      if (port) return { pos: new THREE.Vector3(1.65, 1.02, 26.5), target: new THREE.Vector3(-0.25, 1.98, 0), fov: 38 };
      return { pos: new THREE.Vector3(p.heroCamX, p.heroCamY, p.heroCamZ * zm), target: new THREE.Vector3(0.28, 2.74, 0), fov: p.fov };
    }
    if (id === 'works') {
      this.ensureFullScene();
      const { center, normal } = this.full!.wall;
      const up = new THREE.Vector3(0, 1, 0), right = up.clone().cross(normal).normalize();
      if (port) {
        return {
          pos: center.clone().addScaledVector(up, 0.75).addScaledVector(normal, 26.8),
          target: center.clone().addScaledVector(up, -4.45),
          fov: 44,
        };
      }
      return {
        pos: center.clone().addScaledVector(right, p.worksCamX + (this.st.theater ? 1.6 : 0)).addScaledVector(up, p.worksCamY).addScaledVector(normal, p.worksCamZ * zm),
        target: center.clone().addScaledVector(right, this.st.theater ? 2.7 : -2.2).addScaledVector(up, 0.05),
        fov: p.fov,
      };
    }
    if (id === 'detail') {
      if (port) return { pos: new THREE.Vector3(-1.35, 1.05, 11.4), target: new THREE.Vector3(-0.18, 1.92, 0), fov: 40 };
      return { pos: new THREE.Vector3(-1.75, 0.35, 5.6 * zm), target: new THREE.Vector3(0.25, 2.0, 0), fov: 42 };
    }
    if (id === 'nexus') {
      if (port) return { pos: new THREE.Vector3(1.45, 4.35, 9.0), target: new THREE.Vector3(0, 5.75, 0), fov: 44 };
      return { pos: new THREE.Vector3(1.7, 3.85, 4.9 * zm), target: new THREE.Vector3(0, 6.05, 0), fov: 46 };
    }
    return { pos: new THREE.Vector3(-1.8, 2.8, 24 * zm), target: new THREE.Vector3(0.4, 2.3, 0), fov: p.fov };
  }

  private goTo(id: ShotId) {
    this.st.shot = id;
    if (this.opts.reducedMotion) { this.st.tween = null; this.snapTo(this.computeShot(id)); return this.setSettled(true); }
    const tw = { from: { pos: this.camera.position.clone(), target: this.camTarget.clone(), fov: this.camera.fov }, t: 0, dur: 1.35, start: performance.now() };
    this.st.tween = tw;
    this.setSettled(false);
    window.clearTimeout(this.st.settleTimer);
    this.st.settleTimer = window.setTimeout(() => {
      if (this.st.disposed || this.st.tween !== tw) return;
      this.st.tween = null;
      this.snapTo(this.computeShot(this.st.shot));
      this.setSettled(true);
    }, 1410);
  }

  private snapTo(s: Shot) {
    this.camera.position.copy(s.pos);
    this.camTarget.copy(s.target);
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.camTarget);
  }

  private setSettled(v: boolean) {
    if (v && (this.st.frames < 3 || !this.st.hyper)) return;
    document.documentElement.dataset.cameraSettled = v ? 'true' : 'false';
  }

  private placeTypePlane(defer = false) {
    if (!this.full) return;
    const s = this.computeShot('hero');
    this.full.typePlane.place(s.pos, s.target, s.fov, this.aspect, -3.6, defer);
  }

  private loadInitialWork() {
    if (!this.full) return;
    const { textures, wall } = this.full;
    const n = ENTRIES.length, i = this.st.index, seq = ++this.st.seq;
    Promise.all([textures.get(i, this.palette), textures.get((i - 1 + n) % n, this.palette), textures.get((i + 1) % n, this.palette)]).then(([tm, tp, tn]) => {
      if (this.st.disposed || seq !== this.st.seq) return;
      this.setStatic(wall.mainMat, tm);
      this.setStatic(wall.wingLMat, tp);
      this.setStatic(wall.wingRMat, tn);
      this.startVideo(i);
    });
  }

  private setStatic(m: SliceMaterial, tex: THREE.Texture) {
    m.uniforms.uTexA.value = m.uniforms.uTexB.value = tex;
    m.uniforms.uAspA.value = m.uniforms.uAspB.value = this.full?.textures.aspectOf(tex) ?? 16 / 9;
    m.uniforms.uProgress.value = 1;
  }

  private beginTrans(m: SliceMaterial, tex: THREE.Texture) {
    m.uniforms.uTexA.value = m.uniforms.uTexB.value;
    m.uniforms.uAspA.value = m.uniforms.uAspB.value;
    m.uniforms.uTexB.value = tex;
    m.uniforms.uAspB.value = this.full?.textures.aspectOf(tex) ?? 16 / 9;
    m.uniforms.uProgress.value = 0;
    m.uniforms.uSeed.value = Math.floor(Math.random() * 997);
  }

  private attachVideoTex(video: HTMLVideoElement, index: number) {
    if (this.st.disposed || this.st.video !== video || this.st.index !== index || this.st.trans || !this.full || this.st.videoTex) return;
    const tex = new THREE.VideoTexture(video);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.st.videoTex = tex;
    const m = this.full.wall.mainMat;
    m.uniforms.uTexA.value = m.uniforms.uTexB.value = tex;
    m.uniforms.uAspA.value = m.uniforms.uAspB.value = video.videoWidth / Math.max(1, video.videoHeight) || m.uniforms.uAspB.value;
    m.uniforms.uProgress.value = 1;
  }

  private startVideo(index: number) {
    this.stopVideo();
    const clip = !this.opts.reducedMotion ? ENTRIES[index]?.media.clip : null;
    if (!clip) return;
    const video = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'auto', src: clip.mp4 });
    this.st.video = video;
    const onReady = () => this.attachVideoTex(video, index);
    if (video.readyState >= 2) onReady();
    else {
      video.addEventListener('loadeddata', onReady, { once: true });
      video.addEventListener('canplay', onReady, { once: true });
    }
    video.play().catch(() => {});
  }

  private stopVideo() {
    const { video, videoTex } = this.st;
    this.st.video = this.st.videoTex = null;
    if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
    if (videoTex) {
      if (this.full) {
        const m = this.full.wall.mainMat;
        if (m.uniforms.uTexA.value === videoTex) m.uniforms.uTexA.value = this.full.textures.placeholder;
        if (m.uniforms.uTexB.value === videoTex) m.uniforms.uTexB.value = this.full.textures.placeholder;
      }
      videoTex.dispose();
    }
  }

  private updatePtr(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ptr.set((e.clientX - r.left) / Math.max(1, r.width), 1 - (e.clientY - r.top) / Math.max(1, r.height));
    this.st.inside = this.st.dirty = true;
    this.st.lastMove = this.st.time;
    this.st.frozen = false;
  }
  private onPtrMove = (e: PointerEvent) => {
    this.updatePtr(e);
    const S = this.st;
    if (S.dragging && S.lastDrag && S.view === 'watch') {
      const dx = e.clientX - S.lastDrag.x;
      const dy = e.clientY - S.lastDrag.y;
      S.lastDrag = { x: e.clientX, y: e.clientY };
      if (S.downAt && Math.hypot(e.clientX - S.downAt.x, e.clientY - S.downAt.y) >= 6) S.dragMoved = true;
      if (S.dragMoved) {
        const inv = 1 / Math.max(this.aspect < 0.9 ? 220 : 420, S.w);
        S.orbitTargetYaw = clamp(S.orbitTargetYaw - dx * inv * 2.35, -0.62, 0.62);
        S.orbitTargetPitch = clamp(S.orbitTargetPitch + dy * inv * 1.15, -0.22, 0.22);
        S.orbitReleaseAt = S.time;
      }
    }
  };
  private onPtrDown = (e: PointerEvent) => {
    this.updatePtr(e);
    this.st.downAt = { x: e.clientX, y: e.clientY };
    this.st.dragMoved = false;
    if (this.st.view === 'watch') {
      this.st.dragging = true;
      this.st.lastDrag = { x: e.clientX, y: e.clientY };
      try { this.renderer.domElement.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
  };
  private onPtrUp = (e: PointerEvent) => {
    const S = this.st;
    const wasDrag = S.dragMoved;
    if (S.dragging) {
      S.dragging = false;
      S.lastDrag = null;
      S.orbitReleaseAt = S.time;
      try { this.renderer.domElement.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    if (!S.downAt) return;
    const d = Math.hypot(e.clientX - S.downAt.x, e.clientY - S.downAt.y);
    S.downAt = null;
    S.dragMoved = false;
    if (wasDrag || d >= 6) return;
    this.updatePtr(e);
    const a = this.pick();
    if (a) this.cbs.onAnchorClick(a);
    else this.cbs.onEmptyClick?.();
  };
  private onPtrCancel = () => {
    this.st.dragging = false;
    this.st.lastDrag = null;
    this.st.downAt = null;
    this.st.dragMoved = false;
    this.st.orbitReleaseAt = this.st.time;
  };
  private onPtrLeave = () => {
    if (!this.st.dragging) this.st.inside = false;
    this.applyHover(null);
  };

  private pick(): string | null {
    const [ux, uy] = fisheyeForward(this.ptr.x, this.ptr.y, this.st.kNow, this.aspect);
    this.raycaster.setFromCamera(this.ndc.set(ux * 2 - 1, uy * 2 - 1), this.camera);
    for (const hit of this.raycaster.intersectObjects(this.pickables, false)) {
      const anchor = hit.object.userData.anchor as string | undefined;
      if (anchor === 'screen' && this.full && !this.full.wall.group.visible) continue;
      if (anchor) return anchor;
    }
    return null;
  }

  private applyHover(anchor: string | null, force = false) {
    if (anchor === this.st.hovered && !force) return;
    const changed = anchor !== this.st.hovered;
    this.st.hovered = anchor;
    const activeArm = anchor?.startsWith('arm:') ? Number(anchor.slice(4)) : this.st.focusArm;
    this.totem.arms.forEach((a) => a.outlineMeshes.forEach((o) => (o.visible = a.index === activeArm)));
    this.totem.lotusOutline.forEach((o) => (o.visible = anchor === 'lotus'));
    this.renderer.domElement.style.cursor = anchor ? 'pointer' : '';
    if (changed) this.cbs.onHover(anchor);
  }

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    if (w === this.st.w && h === this.st.h) return;
    this.st.w = w; this.st.h = h;
    const pr = Math.min(window.devicePixelRatio || 1, w / Math.max(1, h) < 0.9 ? 2.5 : 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.full?.post.setSize(w, h, pr);
    this.full?.graphicField.setPixelRatio(pr);
    this.placeTypePlane(this.st.frames === 0);
    if (!this.st.tween) this.snapTo(this.computeShot(this.st.shot));
  };

  private headAngles(yp: THREE.Object3D, pp: THREE.Object3D, target: THREE.Vector3): [number, number] {
    const loc = yp.worldToLocal(this.tmpV2.copy(target)).sub(pp.position);
    return [clamp(Math.atan2(-loc.z, loc.x), -1.8, 1.8), clamp(Math.atan2(loc.y, Math.hypot(loc.x, loc.z)), -0.95, 0.95)];
  }

  private initHeadRest() {
    this.totem.root.updateMatrixWorld(true);
    const rest = new THREE.Vector3(0, 2, 12);
    this.totem.arms.forEach((arm, i) => {
      const [hy, hp] = this.headAngles(arm.lastSeg, arm.pitchPivot, rest);
      arm.pitchPivot.rotation.y = this.armStates[i].headYaw.x = hy;
      arm.pitchPivot.rotation.z = this.armStates[i].headPitch.x = hp;
    });
  }

  private updateRig(dt: number) {
    const p = this.params, t = this.st.time, idle = t - this.st.lastMove > 2.6 || !this.st.inside;
    if (this.st.frozen || (this.opts.reducedMotion && idle)) this.aimT.lerp(this.tmpV.set(0, 2.1, 12), 1 - Math.exp(-dt * 4));
    else if (!idle) {
      const [ux, uy] = fisheyeForward(this.ptr.x, this.ptr.y, this.st.kNow, this.aspect);
      this.raycaster.setFromCamera(this.ndc.set(ux * 2 - 1, uy * 2 - 1), this.camera);
      const { ray } = this.raycaster;
      const tt = (4.5 - ray.origin.z) / (ray.direction.z || -1e-4);
      if (tt > 0) this.aimT.copy(ray.origin).addScaledVector(ray.direction, tt);
    } else this.aimT.set(Math.sin(t * 0.31) * 5.2, 2.3 + Math.sin(t * 0.47) * 2.2, 6 + Math.sin(t * 0.19) * 2.5);

    const nx = clamp(this.aimT.x / 6, -1, 1), ny = clamp((this.aimT.y - 2) / 4, -1, 1);
    const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps, z = p.damping;
    const waveOn = !this.opts.reducedMotion && !this.st.frozen;
    this.totem.root.updateMatrixWorld(true);
    const tgts = this.totem.arms.map((arm, i) => {
      const s = this.armStates[i];
      const mount = arm.segments[0].parent ?? this.totem.spine;
      const loc = mount.worldToLocal(this.tmpV2.copy(this.aimT)).sub(arm.segments[0].position);
      const rawYaw = clamp(wrap(Math.atan2(-loc.z, loc.x) - arm.restYaw[0]) * 0.24, -0.26, 0.26);
      const rawPitch = clamp(Math.atan2(loc.y, Math.hypot(loc.x, loc.z)) * 0.18, -0.18, 0.18);
      const segs = arm.segments.map((_, k) => {
        const wave = waveOn ? Math.sin(t * (0.95 / s.massFactor) + s.phase + k * 0.85) * (0.025 + k * 0.012) : 0;
        if (k === 0) return { pitch: arm.restPitch[0] + rawPitch + wave * 0.55, yaw: arm.restYaw[0] + rawYaw * 0.65, stiff: p.armStiffness / s.massFactor };
        const counter = k % 2 === 1 ? -0.58 : 0.34;
        return {
          pitch: arm.restPitch[k] + rawPitch * counter + wave,
          yaw: arm.restYaw[k] + rawYaw * (k % 2 === 1 ? 0.55 : -0.28) + wave * 0.45,
          stiff: (p.armStiffness * (1 + k * 0.22)) / s.massFactor,
        };
      });
      return { segs, head: this.headAngles(arm.lastSeg, arm.pitchPivot, this.aimT) };
    });
    for (let k = 0; k < steps; k += 1) {
      this.spineYaw.step(-nx * 0.16, p.spineStiffness, Math.min(1.2, z + 0.25), h);
      this.crownTilt.step(ny, p.headStiffness, z, h);
      this.armStates.forEach((s, i) => {
        const tg = tgts[i];
        s.segments.forEach((segS, j) => {
          segS.pitch.step(tg.segs[j].pitch, tg.segs[j].stiff, z, h);
          segS.yaw.step(tg.segs[j].yaw, tg.segs[j].stiff, z, h);
        });
        s.headYaw.step(tg.head[0], p.headStiffness, z, h);
        s.headPitch.step(tg.head[1], p.headStiffness, z, h);
      });
    }
    this.totem.spine.rotation.y = this.spineYaw.x;
    this.totem.arms.forEach((arm, i) => {
      const s = this.armStates[i];
      arm.segments.forEach((grp, j) => {
        grp.rotation.z = s.segments[j].pitch.x;
        grp.rotation.y = s.segments[j].yaw.x;
      });
      arm.pitchPivot.rotation.y = s.headYaw.x; arm.pitchPivot.rotation.z = s.headPitch.x;
    });
    this.totem.crown.rotation.set(-this.crownTilt.x * 0.05, 0, -nx * 0.03);
  }

  private tick = (now: number) => {
    const S = this.st;
    if (S.disposed) return;
    S.raf = requestAnimationFrame(this.tick);
    if (!this.full) this.ensureFullScene();
    const raw = Math.max(0, (now - S.last) / 1000), dt = Math.min(0.05, raw), wall = Math.min(10, raw);
    S.last = now; S.time += wall;
    const t = S.time;

    this.updateRig(dt);
    if (!this.opts.reducedMotion) {
      this.totem.gear0.rotation.y = t * 0.65;
      this.totem.gear1.rotation.y = -t * 1.04;
      this.totem.lotusCore.rotation.y += wall * 0.45;
      this.totem.lotusCore.rotation.x = Math.sin(t * 0.3) * 0.2;
      this.totem.lotusWire.rotation.y -= wall * 0.22;
      this.totem.halo.rotation.z += wall * 0.05;
      this.totem.beacons.forEach((b, i) => b.scale.setScalar(Math.sin(t * 2.2 + i * 1.7) > 0.2 ? 1 : 0.35));
      this.full?.backdrop.beacons.forEach((b, i) => ((b.material as THREE.SpriteMaterial).opacity = 0.75 + 0.25 * Math.sin(t * 1.4 + i * 2.1)));
    }
    this.totem.syncBones();

    const shot = this.computeShot(S.shot);
    if (S.tween) {
      S.tween.t = (now - S.tween.start) / 1000 / S.tween.dur;
      const e = ease(clamp(S.tween.t, 0, 1));
      this.camera.position.lerpVectors(S.tween.from.pos, shot.pos, e);
      this.camera.position.y += Math.sin(Math.PI * e) * 0.35;
      this.camTarget.lerpVectors(S.tween.from.target, shot.target, e);
      this.camera.fov = lerp(S.tween.from.fov, shot.fov, e);
      if (S.tween.t >= 1) { S.tween = null; this.setSettled(true); }
    } else {
      this.camera.position.copy(shot.pos);
      this.camTarget.copy(shot.target);
      this.camera.fov = shot.fov;
    }

    const isWatch = S.view === 'watch';
    if (!isWatch) {
      S.orbitTargetYaw = S.orbitTargetPitch = 0;
    } else if (!S.dragging && S.time - S.orbitReleaseAt > 2.2) {
      const decay = 1 - Math.exp(-wall * 2.2);
      S.orbitTargetYaw = lerp(S.orbitTargetYaw, 0, decay);
      S.orbitTargetPitch = lerp(S.orbitTargetPitch, 0, decay);
    }
    const orbK = this.opts.reducedMotion ? 160 : 38;
    this.orbitYaw.step(S.orbitTargetYaw, orbK, 0.88, dt);
    this.orbitPitch.step(S.orbitTargetPitch, orbK, 0.88, dt);
    this.perf.orbitYaw = r2(this.orbitYaw.x);
    if (window.__TOTEM_PERF__) window.__TOTEM_PERF__.orbitYaw = this.perf.orbitYaw;

    if (Math.abs(this.orbitYaw.x) > 1e-4 || Math.abs(this.orbitPitch.x) > 1e-4) {
      const off = this.tmpV.copy(this.camera.position).sub(this.camTarget);
      const cy = Math.cos(this.orbitYaw.x), sy = Math.sin(this.orbitYaw.x);
      const rx = off.x * cy + off.z * sy;
      const rz = -off.x * sy + off.z * cy;
      const horiz = Math.hypot(rx, rz);
      const pitch = clamp(Math.atan2(off.y, horiz) + this.orbitPitch.x, -0.52, 0.72);
      const rad = off.length();
      const scaleH = horiz > 1e-4 ? (Math.cos(pitch) * rad) / horiz : 1;
      this.camera.position.set(
        this.camTarget.x + rx * scaleH,
        Math.max(-2.2, this.camTarget.y + Math.sin(pitch) * rad),
        this.camTarget.z + rz * scaleH,
      );
    }

    const activePtr = S.inside && !S.frozen && !this.opts.reducedMotion;
    this.parallax.x = lerp(this.parallax.x, activePtr ? (this.ptr.x - 0.5) * 2 : 0, 1 - Math.exp(-wall * 3));
    this.parallax.y = lerp(this.parallax.y, activePtr ? (this.ptr.y - 0.5) * 2 : 0, 1 - Math.exp(-wall * 3));
    this.camera.position.x += this.parallax.x * 0.28;
    this.camera.position.y += this.parallax.y * 0.16;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.camTarget);
    if (S.dirty && S.inside) { S.dirty = false; this.applyHover(this.pick()); }
    S.kNow = lerp(S.kNow, clamp(S.hovered || S.focusArm !== null ? this.params.hoverK : this.params.baseK, 0, 0.35), 1 - Math.exp(-wall * 6));
    this.outlineMat.uniforms.uTime.value = t;
    S.typeOp = lerp(S.typeOp, S.view === 'watch' ? (S.shot === 'hero' ? 1 : 0.36) : 0, 1 - Math.exp(-wall * (this.opts.reducedMotion ? 60 : 4)));

    if (this.full) {
      const { backdrop, graphicField, post, typePlane, wall: W } = this.full;
      const isPortrait = this.aspect < 0.9;
      W.group.visible = !(isPortrait && S.view === 'watch');
      backdrop.group.position.set(this.parallax.x * -0.9, this.parallax.y * -0.4, 0);
      graphicField.update(S.view, S.shot, t, this.opts.reducedMotion, this.parallax, isPortrait);
      post.material.uniforms.uK.value = S.kNow;
      post.material.uniforms.uTime.value = this.opts.reducedMotion ? 0 : t;
      S.dimNow = lerp(S.dimNow, S.view === 'about' ? 1 : S.theater ? 0.28 : 0, 1 - Math.exp(-wall * (this.opts.reducedMotion ? 60 : 3.2)));
      post.material.uniforms.uDim.value = S.dimNow;
      typePlane.material.opacity = S.typeOp;
      typePlane.mesh.visible = S.typeOp > 0.01;
      if (S.trans) {
        S.trans.t += wall / S.trans.dur;
        W.mainMat.uniforms.uProgress.value = clamp(S.trans.t, 0, 1);
        if (S.trans.t >= 1) { S.trans = null; this.startVideo(S.index); }
      }
      if (S.wingTrans) {
        S.wingTrans.t += wall / S.wingTrans.dur;
        W.wingLMat.uniforms.uProgress.value = W.wingRMat.uniforms.uProgress.value = clamp(S.wingTrans.t, 0, 1);
        if (S.wingTrans.t >= 1) S.wingTrans = null;
      }
      const ez = 1 - Math.exp(-wall * 3);
      W.mainMat.uniforms.uGain.value = lerp(W.mainMat.uniforms.uGain.value, S.view === 'works' ? 1.12 : 0.92, ez);
      W.wingLMat.uniforms.uGain.value = lerp(W.wingLMat.uniforms.uGain.value, S.view === 'works' ? 0.5 : 0.82, ez);
      if (S.view === 'watch' && !S.theater && !this.opts.reducedMotion && !document.hidden && HIGHLIGHT_REEL.length > 1) {
        S.reelTimer += wall;
        if (S.reelTimer >= TV_REEL_INTERVAL) {
          S.reelTimer = 0;
          const curPos = HIGHLIGHT_REEL.indexOf(S.index);
          const nextIdx = HIGHLIGHT_REEL[(curPos + 1) % HIGHLIGHT_REEL.length];
          if (nextIdx !== undefined && nextIdx !== S.index) {
            this.setWork(nextIdx);
            this.cbs.onReelChange?.(nextIdx);
          }
        }
      }
    }

    if (S.frames === 2 && !S.pmrem) {
      this.renderer.shadowMap.enabled = true;
      S.pmrem = true;
      this.scene.environment = this.ensureEnv(this.palette.mode).texture;
    }
    this.updateCallout();
    if (this.full) this.full.post.render(this.renderer, this.scene, this.camera);
    else this.renderer.render(this.scene, this.camera);

    S.frames += 1;
    S.fpsFrames += 1;
    if (now - S.fpsLast >= 500) {
      this.perf.fps = Math.round((S.fpsFrames * 1000) / (now - S.fpsLast));
      S.fpsFrames = 0;
      S.fpsLast = now;
      this.publishPerf();
    }
    if (S.frames >= 3 && S.hyper && !S.tween && document.documentElement.dataset.cameraSettled !== 'true') this.setSettled(true);
  };

  private updateCallout() {
    const el = this.calloutEl, S = this.st;
    if (!el) return;
    const idx = S.hovered?.startsWith('arm:') ? Number(S.hovered.slice(4)) : S.focusArm !== null ? S.focusArm : S.view === 'watch' && S.shot === 'hero' && !S.hovered ? 0 : null;
    if (idx === null) return void (el.dataset.visible = 'false');
    this.tmpV.set(idx === 0 ? 0.88 : 0.48, idx === 0 ? 0.06 : 0, 0);
    this.totem.arms[idx].head.localToWorld(this.tmpV).project(this.camera);
    if (this.tmpV.z > 1) return void (el.dataset.visible = 'false');
    const [sx, sy] = fisheyeInverse((this.tmpV.x + 1) / 2, (this.tmpV.y + 1) / 2, S.kNow, this.aspect);
    const y = (1 - sy) * S.h;
    el.style.transform = `translate3d(${(sx * S.w).toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    el.dataset.visible = 'true';
    el.dataset.arm = String(idx);
    el.dataset.side = sx > 0.78 ? 'left' : 'right';
    el.dataset.vert = y < 250 ? 'below' : 'above';
  }
}
