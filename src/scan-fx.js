import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/** Small repeating 3D noise: the fine grain of every surface comes from it, so no image files are needed. */
function noiseTexture(size = 48) {
  const data = new Uint8Array(size ** 3).map(() => Math.random() * 256), t = new THREE.Data3DTexture(data, size, size, size);
  t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}
export const noise = { value: noiseTexture() };

/**
 * The laser projector stands above and to the left of the viewer. Because it looks from the side, its straight grid
 * bends over the virus. X and Y are its axes; the wide grid travels against Y.
 */
const TRAVEL = new THREE.Vector3(0.3, -0.36, -1).normalize();
export const PROJECTOR = { x: new THREE.Vector3().crossVectors(TRAVEL, new THREE.Vector3(0, 1, 0)).normalize(), y: new THREE.Vector3() };
PROJECTOR.y.crossVectors(PROJECTOR.x, TRAVEL).normalize();

/**
 * `laserGrid(q, h)`: the wide grid; q = position on the projector axes, h = height above the middle of the grid.
 * `laserSpot(d)`: the small square grid under the pointer; d = distance from its middle on the projector axes.
 */
export const GRID = /* glsl */`
  float laserGrid(vec2 q, float h){
    vec2 cell=vec2(q.x,h)/.092, d=abs(fract(cell-.5)-.5)/max(fwidth(cell),vec2(1e-4));
    float thin=max(smoothstep(1.7,.4,d.x),smoothstep(1.7,.4,d.y));
    return (thin+.05)*smoothstep(.46,.40,abs(h));
  }
  float laserSpot(vec2 d){
    vec2 cell=d/.046+.5, w=max(fwidth(cell),vec2(1e-4)), e=abs(fract(cell-.5)-.5)/w; float far=max(abs(d.x),abs(d.y));
    float thin=max(smoothstep(1.5,.35,e.x),smoothstep(1.5,.35,e.y));
    return (thin+.07)*smoothstep(.186,.18,far)+exp(-9.*dot(d,d)*4.)*.05;
  }`;

/** The support film behind the sample and dust in front of it. */
export class ScanEffects {
  constructor(scene) {
    // `spot`: middle of the small grid on the projector axes, in world space.
    this.time = { value: 0 }; this.power = { value: 0 }; this.sweep = { value: 9 }; this.beam = { value: 0 }; this.spot = { value: new THREE.Vector2() }; this.pixel = { value: 1 };
    this.film = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.ShaderMaterial({
      uniforms: { uNoise: noise, uPower: this.power, uSweep: this.sweep, uBeam: this.beam, uSpot: this.spot, uPX: { value: PROJECTOR.x }, uPY: { value: PROJECTOR.y } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: /* glsl */`precision highp sampler3D; varying vec3 vW; uniform sampler3D uNoise; uniform float uPower,uSweep,uBeam; uniform vec2 uSpot; uniform vec3 uPX,uPY; ${GRID}
        void main(){
          float n=texture(uNoise,vec3(vW.xy*.035,.3)).r*.5+texture(uNoise,vec3(vW.xy*.11,.6)).r*.3+texture(uNoise,vec3(vW.xy*.6,.1)).r*.2;
          float r=length(vW.xy*vec2(.8,1.));
          vec3 c=vec3(.058,.057,.055)*(.45+1.1*n)*mix(.42,1.,smoothstep(.5,2.6,r));
          c+=vec3(.75,.02,.015)*laserGrid(vec2(dot(vW,uPX),0.),dot(vW,uPY)-uSweep)*uPower*smoothstep(3.4,1.2,r);
          c+=vec3(.75,.02,.015)*laserSpot(vec2(dot(vW,uPX),dot(vW,uPY))-uSpot)*uBeam;
          gl_FragColor=vec4(c,1.);
        }`,
    }));
    this.film.position.z = -1.35; this.film.renderOrder = -1;
    const motes = new THREE.BufferGeometry(), n = 160;
    motes.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => (Math.random() - 0.5) * [7, 5, 5][i % 3]), 3));
    this.motes = new THREE.Points(motes, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: this.time, uPx: this.pixel },
      vertexShader: /* glsl */`uniform float uT,uPx; varying float vA;
        void main(){ vec3 p=position+.14*sin(uT*.17+position.yzx*3.); vec4 v=modelViewMatrix*vec4(p,1.);
          vA=smoothstep(1.,3.,-v.z)*(.5+.5*sin(uT*.6+position.x*9.)); gl_Position=projectionMatrix*v; gl_PointSize=11.*uPx/-v.z; }`,
      fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(vec3(.8)*smoothstep(.5,0.,length(gl_PointCoord-.5))*vA*.16,1.); }',
    }));
    this.motes.frustumCulled = false;
    scene.add(this.film, this.motes);
  }

  update(dt, power, sweep) { this.time.value += dt; this.power.value = power; this.sweep.value = sweep; }
}

/** The picture tube of the microscope: a slight glow, then film grain, faint scan lines and darker corners. */
export function createScope(renderer, scene, camera) {
  // No MSAA: it alone took over 20 ms a frame on an Intel HD 530. FXAA is nearly free.
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.5, 0.42));
  composer.addPass(new OutputPass());
  composer.addPass(new FXAAPass());
  const tube = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uFlash: { value: 0 }, uRatio: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uT,uFlash,uRatio;
      float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      void main(){
        vec3 c=texture2D(tDiffuse,vUv).rgb; float l=dot(c,vec3(.3,.59,.11));
        c+=uFlash*.10*(.3+l);
        vec2 px=floor(gl_FragCoord.xy/uRatio); float beat=floor(uT*10.);
        float grain=hash(px+beat*17.)+hash(px*.5+beat*7.)-1., row=hash(vec2(px.y,beat))-.5;
        c+=(grain*.055+row*.016)*(.55+.9*sqrt(l));
        c*=.975+.025*step(1.,mod(px.y,3.));
        vec2 q=vUv-.5; c*=1.-dot(q,q)*.95;
        gl_FragColor=vec4(c,1.);
      }`,
  });
  composer.addPass(tube);
  return {
    resize(w, h, ratio) { composer.setPixelRatio(ratio); composer.setSize(w, h); tube.uniforms.uRatio.value = ratio; },
    render(t, flash) { tube.uniforms.uT.value = t; tube.uniforms.uFlash.value = flash; composer.render(); },
  };
}

/** Synthesised sounds of the scan. Starts only after a user gesture. */
export class ScanSound {
  start() {
    if (this.ctx) return void this.ctx.resume();
    const c = this.ctx = new AudioContext();
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.5; this.out.connect(c.destination);
    const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.value = 260; g.gain.value = 0;
    g.gain.linearRampToValueAtTime(0.045, c.currentTime + 4);
    for (const hz of [55, 82.4, 123.5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = Math.random() * 10 - 5; o.connect(f); o.start(); }
    f.connect(g).connect(this.out);
    // The laser: a low buzz that is silent until `laser()` opens it.
    this.buzz = c.createGain(); this.buzz.gain.value = 0; this.buzz.connect(this.out);
    this.pitch = [110, 220.7].map((hz, i) => { const o = c.createOscillator(), v = c.createGain(); o.type = i ? 'sine' : 'triangle'; o.frequency.value = hz; v.gain.value = i ? 0.4 : 1; o.connect(v).connect(this.buzz); o.start(); return o.detune; });
  }

  /** `touching`: the light falls on the virus; `progress` raises the pitch. */
  laser(on, touching, progress) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.buzz.gain.setTargetAtTime(on ? (touching ? 0.11 : 0.045) : 0, t, 0.04);
    for (const d of this.pitch) d.setTargetAtTime(progress * 900 + (touching ? 200 : 0), t, 0.1);
  }

  tone(hz, to, length, volume, type = 'sine', delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(volume, t + Math.min(0.08, length / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + length + 0.05);
  }

  sweep(length) { this.tone(420, 150, length, 0.09, 'triangle'); this.tone(423, 152, length, 0.03, 'sawtooth'); }
  tick(k) { this.tone(900 + 900 * k + Math.random() * 200, 700 + 700 * k, 0.09, 0.025); }
  snap() { this.tone(180, 45, 0.5, 0.3); this.tone(660, 655, 0.8, 0.05); }
  done() { [330, 495, 660, 990].forEach((hz, i) => this.tone(hz, hz, 1.8, 0.07, 'sine', 0.25 + i * 0.12)); }

  toggle() { this.muted = !this.muted; if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.05); return !this.muted; }
}
