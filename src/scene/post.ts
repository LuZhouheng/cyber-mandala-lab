import * as THREE from 'three';

const POST_VERT = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`;
const POST_FRAG = `
uniform sampler2D tScene;
uniform vec2 uRes;
uniform float uK,uAspect,uTime,uGrain,uDim,uVignette,uMode;
uniform vec3 uDimTint;
varying vec2 vUv;
float grainHash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
void main(){
  vec2 dv=vUv-0.5,pa=dv*vec2(uAspect,1.0);
  float r2=dot(pa,pa),rmax2=0.25*(uAspect*uAspect+1.0),k=clamp(uK,0.0,0.35);
  float fac=(1.0+k*r2)/(1.0+k*rmax2),ca=0.00085*(r2/rmax2)*(1.0+k*2.6);
  vec2 uv0=0.5+dv*fac,px=1.0/max(uRes,vec2(1.0));
  vec3 cN=texture2D(tScene,uv0+vec2(0.0,px.y)).rgb,cS=texture2D(tScene,uv0-vec2(0.0,px.y)).rgb;
  vec3 cE=texture2D(tScene,uv0+vec2(px.x,0.0)).rgb,cW=texture2D(tScene,uv0-vec2(px.x,0.0)).rgb;
  vec3 col=vec3(texture2D(tScene,0.5+dv*fac*(1.0+ca)).r,texture2D(tScene,uv0).g,texture2D(tScene,0.5+dv*fac*(1.0-ca)).b);
  vec3 nbMin=min(col,min(min(cN,cS),min(cE,cW))),nbMax=max(col,max(max(cN,cS),max(cE,cW)));
  col=clamp(col+(col-(cN+cS+cE+cW)*0.25)*0.14,nbMin,nbMax);
  float vig=1.0-smoothstep(0.42,1.32,length(dv*vec2(1.22,1.0))*1.48);
  col*=mix(1.0,vig,uVignette*(1.0-uMode*0.92));
  float luma=dot(col,vec3(0.2126,0.7152,0.0722));
  col=mix(mix(col,vec3(luma)*(uDimTint*3.0+vec3(0.28)),uDim*0.52)*(1.0-uDim*0.72),mix(col,uDimTint,uDim*0.72),uMode);
  gl_FragColor=vec4(col,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(grainHash(vUv*uRes+vec2(uTime*61.0,uTime*17.0))-0.5)*uGrain*mix(0.65,0.28,uMode);
}`;

export class OpticalPass {
  readonly target: THREE.WebGLRenderTarget;
  readonly material: THREE.ShaderMaterial;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;

  constructor(samples: number) {
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer: true });
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.target.texture }, uRes: { value: new THREE.Vector2(1, 1) }, uK: { value: 0.1 },
        uAspect: { value: 1.6 }, uTime: { value: 0 }, uGrain: { value: 0.035 }, uDim: { value: 0 },
        uVignette: { value: 0.04 }, uMode: { value: 1 }, uDimTint: { value: new THREE.Color('#EEF2F8') },
      },
      vertexShader: POST_VERT,
      fragmentShader: POST_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  setSize(w: number, h: number, pr: number) {
    this.target.setSize(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)));
    this.material.uniforms.uRes.value.set(w * pr, h * pr);
    this.material.uniforms.uAspect.value = w / Math.max(1, h);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}

export function fisheyeForward(sx: number, sy: number, k: number, aspect: number): [number, number] {
  const dx = sx - 0.5;
  const dy = sy - 0.5;
  const f = (1 + k * (dx * dx * aspect * aspect + dy * dy)) / (1 + k * 0.25 * (aspect * aspect + 1));
  return [0.5 + dx * f, 0.5 + dy * f];
}

export function fisheyeInverse(ux: number, uy: number, k: number, aspect: number): [number, number] {
  let sx = ux;
  let sy = uy;
  for (let i = 0; i < 6; i += 1) {
    const [fx, fy] = fisheyeForward(sx, sy, k, aspect);
    sx += ux - fx;
    sy += uy - fy;
  }
  return [sx, sy];
}

const OUTLINE_VERT = `
uniform float uTime,uFps,uWidth,uAmp;
void main(){
  float tq=floor(uTime*uFps);
  vec4 wp=modelMatrix*vec4(position,1.0);
  float boil=sin(wp.y*17.0+tq*1.9)*0.6+sin(wp.x*23.0+wp.z*11.0-tq*2.7)*0.4;
  vec4 mv=viewMatrix*wp;
  mv.xyz+=normalize(normalMatrix*normal)*(uWidth+boil*uAmp)*(-mv.z)*0.01;
  gl_Position=projectionMatrix*mv;
}`;
const OUTLINE_FRAG = `uniform vec3 uColor; void main(){ gl_FragColor=vec4(uColor,1.0);\n#include <colorspace_fragment>\n}`;

export function createOutlineMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFps: { value: 8 }, uWidth: { value: 0.42 }, uAmp: { value: 0.16 }, uColor: { value: new THREE.Color('#1638D6') } },
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    side: THREE.BackSide,
    toneMapped: false,
  });
}
