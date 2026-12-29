import * as THREE from 'three';
import { NOISE_TEX as NOISE } from './noise.glsl.js';
import { FOG, SCAN_GLOW, SCAN_UNIFORMS, shared } from './materials.js';
import { WORLD_K } from './config.js';

// Megastructure look: hull plating and lit windows over weathered noise.
const LOOKS = {
  Sphere_0: { dark: 0x3a2f24, mid: 0x947750, light: 0xcdb488, scale: 0.008, panel: 0.85, panelSize: 30, windows: 1 },
  Icosphere_0: { dark: 0x4a4a46, mid: 0xa39c8a, light: 0xd9cfb6, scale: 0.012, bump: 0.35, panel: 1, panelSize: 22, windows: 1, metalness: 0.3, roughness: 0.6 },
  Icosphere002_0: { dark: 0x1d3034, mid: 0x3d6466, light: 0x86aaa2, scale: 0.02, panel: 0.6, windows: 0.6 },
  Roundcube_0: { dark: 0x06151b, mid: 0x0e2e38, light: 0x1c5560, scale: 0.014, bump: 0.7, glow: 0x1fa3ad, glowPower: 0.5 },
  Roundcube001_0: { dark: 0x2a0d05, mid: 0x7a2c0c, light: 0xe08a36, scale: 0.05, bump: 0.8, glow: 0xff7a22, glowPower: 1.8, rim: 0xffa050 },
  BezierCurve_0: { dark: 0x14262e, mid: 0x3a5c68, light: 0x86a3a3, scale: 0.014, bump: 0.45, panel: 0.75, panelSize: 18, windows: 1 },
  BezierCurve002_0: { dark: 0x3b1a0a, mid: 0xa85a20, light: 0xe2a85a, scale: 0.016, bump: 0.45, panel: 0.55, panelSize: 18, windows: 0.7, rim: 0xffb870 },
  Sphere002_0: { dark: 0x2a0f0b, mid: 0x8a3322, light: 0xc97a55, scale: 0.018, bump: 0.5, panel: 0.6, panelSize: 16, windows: 0.8, rim: 0xff9a60 },
  Sphere005_0: { dark: 0x301006, mid: 0x9a3e10, light: 0xffb050, scale: 0.035, bump: 0.6, glow: 0xff6a18, glowPower: 1.5, rim: 0xffa050 },
  Roundcube000_0: { dark: 0x1a2f3a, mid: 0x5f8b98, light: 0xd2dfd6, scale: 0.03, bump: 0.5, panel: 0.5, panelSize: 12, windows: 0.5 },
  vesicle: { dark: 0x4a453a, mid: 0x7f7562, light: 0xb3a07c, scale: 0.02, bump: 0.7, panel: 0.35, panelSize: 10 },
};

export const surface = (name) => hullMaterial(LOOKS[name]);

// Plates and windows grow less than the cell did, so they still give a sense of scale next to the ship.
const PLATE_K = 1.6;
const f = (v) => v.toFixed(3);

/**
 * MeshStandardMaterial with all detail computed in world space, because the model is low-poly and seen up close.
 * `scale` and `panelSize` are given at the original cell scale of 340.
 */
function hullMaterial({ dark, mid, light, scale = 0.012, bump = 0.55, panel = 0, panelSize = 26,
  windows = 0, glow = 0x000000, glowPower = 0, rim = 0x5fa6b5, rimPower = 0.35, roughness = 0.72, metalness = 0.15 }) {
  const m = new THREE.MeshStandardMaterial({ roughness, metalness, side: THREE.DoubleSide });
  const c = (v) => ({ value: new THREE.Color(v) });
  const uniforms = {
    ...shared, uDark: c(dark), uMid: c(mid), uLight: c(light), uGlow: c(glow), uRim: c(rim),
    uP: { value: new THREE.Vector4(scale / WORLD_K, bump, panel, panelSize * PLATE_K) },
    uQ: { value: new THREE.Vector3(windows, glowPower, rimPower) },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
        { vec4 q=vec4(transformed,1.); vec3 n=objectNormal;
          #ifdef USE_INSTANCING
          q=instanceMatrix*q; n=mat3(instanceMatrix)*n;
          #endif
          vWP=(modelMatrix*q).xyz; vWN=mat3(modelMatrix)*n; }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        varying vec3 vWP; varying vec3 vWN;
        uniform float uTime; uniform vec3 uDark,uMid,uLight,uGlow,uRim,uQ; uniform vec4 uP; ${SCAN_UNIFORMS}
        ${NOISE}${FOG}
        float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
        // x: distance to the plate edge, yz: random values of the plate
        vec3 plate(vec2 uv,float size){
          uv/=size; float row=floor(uv.y); uv.x=uv.x*.6+h12(vec2(row,3.))*5.;
          vec2 id=vec2(floor(uv.x),row), f=fract(uv);
          vec2 e=min(f,1.-f)*vec2(size/.6,size);
          return vec3(min(e.x,e.y),h12(id),h12(id+19.));
        }`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        float dist=length(vWP-cameraPosition), h=0., aw=.5, wl=1./uP.x, sl=1.; vec3 g=vec3(0.), np=vWP*uP.x;
        for(int i=0;i<7;i++){
          float k=1.-smoothstep(wl*90.,wl*280.,dist);
          if(k<=0.){ h+=aw*.5; aw*=.5; continue; }
          vec4 n=noised(np); h+=aw*mix(.5,n.x,k); g+=n.yzw*sl*k; np=np*2.07+11.3; aw*=.5; wl/=2.07; sl*=.8;
        }
        vec3 WN=normalize(vWN)*(gl_FrontFacing?1.:-1.);
        vec3 bw=normalize(WN-uP.y*.35*(g-dot(g,WN)*WN));
        vec3 base=mix(uDark,uMid,smoothstep(.3,.5,h)); base=mix(base,uLight,smoothstep(.5,.72,h));
        float lit=0., detail=0.;
        if(uP.z>0.){
          vec3 an=abs(WN); vec2 uv=an.y>an.x&&an.y>an.z?vWP.xz:(an.x>an.z?vWP.zy:vWP.xy);
          float pf=uP.z*(1.-smoothstep(${f(500 * PLATE_K)},${f(1500 * PLATE_K)},dist)), px=dist*.0016;
          vec3 a=plate(uv,uP.w*4.), b=plate(uv+71.,uP.w);
          float la=1.-smoothstep(${f(0.5 * PLATE_K)},${f(0.9 * PLATE_K)}+px,a.x);
          float lb=(1.-smoothstep(.2,.45+px,b.x))*(1.-smoothstep(${f(250 * PLATE_K)},${f(700 * PLATE_K)},dist));
          base*=1.+pf*((a.y-.5)*.5+(b.y-.5)*.4);
          base*=1.-pf*max(la*.75,lb*.6);
          detail=max(la,lb);
          roughnessFactor=clamp(roughnessFactor+(b.z-.5)*.35*pf,.2,1.);
          vec2 w=uv/vec2(${f(3.2 * PLATE_K)},${f(5.5 * PLATE_K)}), wf=fract(w)-.5;
          lit=step(abs(wf.x),.2)*step(abs(wf.y),.1)*step(.72,h12(floor(w)))*step(.8,a.z)*step(.45,b.z)
            *uQ.x*(1.-smoothstep(${f(350 * PLATE_K)},${f(900 * PLATE_K)},dist));
        }
        diffuseColor.rgb=base;
        normal=normalize((viewMatrix*vec4(bw,0.)).xyz);`)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        vec3 vp=vWP*uP.x*1.7+3.; vp+=noised(vWP*uP.x*1.1).yzw*.45;
        float vein=(smoothstep(.42,.78,h)*.55+.75*pow(1.-abs(noised(vp).x-.5)*2.,9.)*smoothstep(.35,.6,h))
          *(.75+.25*sin(uTime*.9+(vWP.x+vWP.z)*.006));
        totalEmissiveRadiance+=uGlow*uQ.y*(.12+vein);
        totalEmissiveRadiance+=vec3(1.,.72,.35)*lit*3.5;
        float fr=pow(1.-clamp(dot(normalize(cameraPosition-vWP),bw),0.,1.),3.5);
        totalEmissiveRadiance+=uRim*fr*uQ.z*(.35+.65*clamp(dot(bw,uSun)+.4,0.,1.));
        ${SCAN_GLOW}`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb=haze(gl_FragColor.rgb,vWP);');
  };
  return m;
}
