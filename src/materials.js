import * as THREE from 'three';
import { NOISE_TEX as NOISE, noiseTexture, cellTexture } from './noise.glsl.js';
import { tiles } from './textures.js';
import { SUN_DIR, SURFACE, WORLD_K } from './config.js';

// Uniforms shared by every cell material.
export const shared = {
  uTime: { value: 0 },
  uNoise: { value: noiseTexture },
  uCells: { value: cellTexture },
  uSun: { value: SUN_DIR },
  uFogCool: { value: new THREE.Color(0x12343c) },
  uFogWarm: { value: new THREE.Color(0xd08a45) },
  // Scanner: xyz = beam hit point, w = strength; uScanR = lit radius around the hit point.
  uScan: { value: new THREE.Vector4() },
  uScanR: { value: 100 },
  // Identification pulse: xyz = origin, w = current radius; uPulseA = strength.
  uPulse: { value: new THREE.Vector4() },
  uPulseA: { value: 0 },
};

const f = (v) => v.toFixed(6);

export const FOG = /* glsl */`
uniform vec3 uSun,uFogCool,uFogWarm;
vec3 haze(vec3 col, vec3 wp){
  vec3 v=wp-cameraPosition; float d=length(v); v/=d;
  float low=smoothstep(${f(60 * WORLD_K)},${f(-500 * WORLD_K)},wp.y);
  float f=1.-exp(-d*mix(${f(0.0002 / WORLD_K)},${f(0.0011 / WORLD_K)},low));
  float s=pow(max(dot(v,uSun),0.),3.);
  return mix(col, mix(uFogCool,uFogWarm,s*(1.-low*.7)), f);
}`;

/** Emission from the scanner beam and the identification pulse. Expects vWP and a float `detail` 0..1 to pick out relief. */
export const SCAN_UNIFORMS = 'uniform float uScanR,uPulseA; uniform vec4 uScan,uPulse;';
export const SCAN_GLOW = /* glsl */`// scanner footprint: radar rings running outwards from the beam
        if(uScan.w>0.){
          float sd=length(vWP-uScan.xyz)/uScanR, fall=1.-smoothstep(.0,1.,sd);
          float ring=smoothstep(.8,.98,fract(sd*3.-uTime*1.6));
          totalEmissiveRadiance+=vec3(.25,1.1,.95)*uScan.w*fall*(ring*1.5+.1+detail*.5);
        }
        if(uPulseA>0.){
          float pd=(length(vWP-uPulse.xyz)-uPulse.w)/(20.+uPulse.w*.09);
          totalEmissiveRadiance+=vec3(1.3,.72,.25)*uPulseA*exp(-pd*pd)*(.5+detail);
        }`;

/** Cytosol surface: a translucent nebula-like sea the ship can fly through; streams of lymph drift on it in the textured look. */
export function cytosolMaterial() {
  const streams = SURFACE === 'textured';
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    defines: streams ? { FLOW: '' } : {}, uniforms: { ...shared, uFlow: tiles.flow },
    vertexShader: 'varying vec3 vWP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`
      varying vec3 vWP; uniform float uTime; uniform sampler2D uFlow; ${NOISE}${FOG}
      void main(){
        vec3 p=vec3(vWP.xz*.0021,uTime*.012);
        float w1=fbm(p), w2=fbm(p+vec3(w1*2.6,w1*1.7,3.));
        vec3 v=normalize(cameraPosition-vWP); float d=length(cameraPosition-vWP);
        vec4 r=noised(vec3(vWP.xz*.03,uTime*.25)), r2=noised(vec3(vWP.xz*.11,uTime*.4));
        float k=1.-smoothstep(500.,2200.,d);
        vec3 n=normalize(vec3(-(r.y*.10+r2.y*.05)*k-(w2-.5)*.25,1.,-(r.z*.10+r2.z*.05)*k-(w1-.5)*.25));
        if(v.y<0.) n=-n;
        float fr=pow(1.-clamp(dot(v,n),0.,1.),4.);
        float sp=pow(max(dot(reflect(-v,n),uSun),0.),90.);
        float band=smoothstep(.42,.66,w2);
        vec3 col=mix(vec3(.008,.045,.055),vec3(.03,.19,.2),band);
        float glow=0.;
        #ifdef FLOW
        vec2 q=vWP.xz+vec2(w1,w2)*320.;
        vec3 fl=texture2D(uFlow,q/4200.-vec2(uTime*.004,0.)).rgb*(.35+1.3*texture2D(uFlow,q.yx/1500.-vec2(uTime*.011,.3)).rgb);
        fl*=smoothstep(.28,.6,w2)*.8;
        col+=fl; glow=min(dot(fl,vec3(.6)),.5);
        #else
        col+=vec3(.55,.27,.09)*smoothstep(.56,.74,w2)*.35;
        #endif
        col+=fr*mix(vec3(.08,.2,.24),vec3(.75,.42,.18),pow(max(dot(-v,uSun),0.),2.))*.8;
        col+=vec3(1.,.75,.45)*sp*1.6;
        float a=clamp(.4+band*.25+fr*.4+sp+glow,0.,.93)*smoothstep(6.,60.,d);
        gl_FragColor=vec4(haze(col,vWP),a);
      }`,
  });
}
