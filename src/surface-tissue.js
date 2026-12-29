import * as THREE from 'three';
import { NOISE_TEX as NOISE } from './noise.glsl.js';
import { FOG, SCAN_GLOW, SCAN_UNIFORMS, shared } from './materials.js';

// Organic look. Currently switched off: see SURFACE in config.js.
const LOOKS = {
  Sphere_0: { // lipid heads with protein patches
    dark: 0x4a2a20, mid: 0xa86f4c, light: 0xe0b083, scale: 0.0035, ridge: 0.35, cells: [120, 0.45],
    grains: [8, 0.55, 0.85], grain: 0xe9c79a, vein: 0x7a2f28, veins: 0.6, rim: 0xffb98a },
  Icosphere_0: { // perforated by small pores
    dark: 0x4b3f4a, mid: 0x9c8580, light: 0xdcc3ae, scale: 0.005, ridge: 0.2, cells: [150, 0.3],
    grains: [17, -0.8, 0.75], grain: 0x2b1f2b, vein: 0x6a4a5c, veins: 0.5, rim: 0xe8c6b8 },
  Icosphere002_0: {
    dark: 0x2a3b3c, mid: 0x5d8a83, light: 0xb5d6bd, scale: 0.02, ridge: 0.2, cells: [22, 0.6], grains: [4, 0.5, 0.6], rim: 0x9fe8d8 },
  Roundcube_0: { // tangled threads
    dark: 0x07161d, mid: 0x10343d, light: 0x2a6a70, scale: 0.006, bump: 0.6, ridge: 0.9, cells: [70, 0.35],
    grains: [9, 0.5, 0.4], grain: 0x3f9a98, vein: 0x4fb8b4, veins: 0.4, glow: 0x1fa3ad, glowPower: 0.5 },
  Roundcube001_0: {
    dark: 0x2a0d05, mid: 0x7a2c0c, light: 0xe08a36, scale: 0.02, bump: 0.6, ridge: 0.5, cells: [45, 0.7],
    grains: [6, 0.6, 0.6], glow: 0xff7a22, glowPower: 1.4, rim: 0xffa050 },
  BezierCurve_0: { // ribosome-studded sheets
    dark: 0x17303a, mid: 0x3f7480, light: 0x8fb9b0, scale: 0.006, ridge: 0.45, cells: [75, 0.35],
    grains: [6.5, 0.95, 0.9], grain: 0xd9b27a, vein: 0x1b3f4d, veins: 0.4, rim: 0x8fdcd8 },
  BezierCurve002_0: { // smooth, folded, waxy
    dark: 0x5a200c, mid: 0xbd6526, light: 0xf0b866, scale: 0.005, ridge: 0.7, cells: [130, 0.35],
    grains: [11, 0.6, 0.35], grain: 0xffd694, vein: 0x7d2a10, veins: 0.6, rim: 0xffb870, roughness: 0.4 },
  Sphere002_0: {
    dark: 0x3b100c, mid: 0x9c3a28, light: 0xdc8a62, scale: 0.007, ridge: 0.65, cells: [60, 0.5],
    grains: [7, 0.5, 0.5], grain: 0xf0a67c, vein: 0x4d1010, veins: 0.7, rim: 0xff9a60, roughness: 0.4 },
  Sphere005_0: { // cristae
    dark: 0x301006, mid: 0x9a3e10, light: 0xffb050, scale: 0.015, ridge: 0.6, cells: [30, 0.5],
    grains: [4, 0.7, 0.7], glow: 0xff6a18, glowPower: 1.2, rim: 0xffa050 },
  Roundcube000_0: { dark: 0x2b3a34, mid: 0x7d9a78, light: 0xdfe3b8, scale: 0.01, ridge: 0.4, cells: [42, 0.6],
      grains: [6, 0.6, 0.6], grain: 0xeef0c4, vein: 0x3f5a48, veins: 0.4, rim: 0xc9f0c0 },
  vesicle: {
    dark: 0x5a3a3a, mid: 0xa9806c, light: 0xe6cfa6, scale: 0.012, bump: 0.45, ridge: 0.15, cells: [40, 0.35],
    grains: [5, 0.6, 0.7], grain: 0xf2dcb2, vein: 0x8a3b34, veins: 0.5, rim: 0xffd2a8, rimPower: 0.8, roughness: 0.38, },
};

export const surface = (name) => tissueMaterial(LOOKS[name]);

/**
 * Living tissue on top of MeshStandardMaterial. The model is low-poly with 1K textures but is seen from a few metres,
 * so all detail is computed in world space:
 *  - marbled colour ramp dark/mid/light with folds (`ridge` 0 = soft lumps, 1 = wrinkles),
 *  - `cells`  [size, strength]: large pillowy lobes with creases,
 *  - `grains` [size, strength, coverage 0..1] + `grain` colour: ribosomes, proteins, lipid heads; negative strength = pores,
 *  - `veins` + `vein` colour: branching capillary-like lines.
 */
function tissueMaterial({ dark, mid, light, scale = 0.006, bump = 0.5, ridge = 0.3, cells = [90, 0.4],
  grains = [7, 0.6, 0.5], grain = light, vein = dark, veins = 0.3, glow = 0x000000, glowPower = 0,
  rim = 0x5fa6b5, rimPower = 0.5, roughness = 0.48 }) {
  const m = new THREE.MeshStandardMaterial({ roughness, metalness: 0, side: THREE.DoubleSide });
  const c = (v) => ({ value: new THREE.Color(v) });
  const uniforms = {
    ...shared, uDark: c(dark), uMid: c(mid), uLight: c(light), uGlow: c(glow), uRim: c(rim), uGrain: c(grain), uVein: c(vein),
    uP: { value: new THREE.Vector4(scale, bump, ridge, veins) },
    uC: { value: new THREE.Vector2(...cells) },
    uG: { value: new THREE.Vector3(...grains) },
    uQ: { value: new THREE.Vector2(glowPower, rimPower) },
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
        uniform float uTime; uniform vec4 uP; ${SCAN_UNIFORMS} uniform vec3 uDark,uMid,uLight,uGlow,uRim,uGrain,uVein,uG;
        uniform vec2 uQ,uC;
        ${NOISE}${FOG}`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        float dist=length(vWP-cameraPosition), h=0., aw=.5, wl=1./uP.x, sl=1.; vec3 g=vec3(0.), np=vWP*uP.x;
        vec3 warp=noised(np*.6+5.).yzw; np+=warp*.3;
        for(int i=0;i<6;i++){
          float k=1.-smoothstep(wl*90.,wl*280.,dist);
          if(k<=0.){ h+=aw*.5; aw*=.5; continue; }
          vec4 n=noised(np); float t=2.*n.x-1.;
          n=mix(n,vec4(1.-abs(t),-2.*sign(t)*n.yzw*min(1.,abs(t)*6.)),uP.z);
          h+=aw*mix(.5,n.x,k); g+=n.yzw*sl*k; np=np*2.07+11.3; aw*=.5; wl/=2.07; sl*=.78;
        }
        vec3 WN=normalize(vWN)*(gl_FrontFacing?1.:-1.);
        vec3 base=mix(uDark,uMid,smoothstep(.28,.5,h)); base=mix(base,uLight,smoothstep(.5,.78,h));
        g*=.32;
        // branching veins
        vec3 vp=vWP*uP.x*1.1+warp*1.1; vp+=noised(vp.zxy*1.9+7.).yzw*.3;
        float vn=abs(noised(vp+31.).x-.5), vl=1.-smoothstep(.0,.05,vn);
        base=mix(base,uVein,vl*uP.w*.75);
        // pillowy lobes
        vec4 w=lobes(vWP/uC.x+warp*.22);
        g-=w.yzw*w.x*uC.y*1.7;
        float crease=smoothstep(.45,1.,w.x)*uC.y;
        base*=1.-.6*crease;
        // granules or pores, in patches
        float gk=1.-smoothstep(uG.x*70.,uG.x*220.,dist);
        if(gk>0.&&uG.z>0.){
          vec4 p=lobes(vWP/uG.x+warp*.4);
          float patch_=smoothstep(1.-uG.z,1.15-uG.z,noised(vWP/(uG.x*9.)+3.).x*.8+.2);
          float in_=(1.-smoothstep(.36,.5,p.x))*patch_*gk;
          g-=p.yzw*(p.x/.45)*in_*uG.y*1.9;
          base=mix(base,uGrain,in_*.65);
          base*=1.-.35*patch_*gk*smoothstep(.45,.6,p.x)*(1.-smoothstep(.6,.85,p.x))*abs(uG.y);
        }
        // too far to resolve grains: keep their average colour
        base=mix(base,uGrain,(1.-gk)*uG.z*.16);
        vec3 bw=normalize(WN-uP.y*(g-dot(g,WN)*WN));
        roughnessFactor=clamp(roughnessFactor+(h-.5)*.5+crease*.25,.22,1.);
        diffuseColor.rgb=base;
        normal=normalize((viewMatrix*vec4(bw,0.)).xyz);`)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        vec3 vd=normalize(cameraPosition-vWP);
        float beat=.75+.25*sin(uTime*.9+(vWP.x+vWP.z)*.006);
        totalEmissiveRadiance+=uGlow*uQ.x*(.12+(smoothstep(.42,.78,h)*.55+vl*.8)*beat);
        // wet rim and light bleeding through thin tissue
        float fr=pow(1.-clamp(dot(vd,bw),0.,1.),3.);
        totalEmissiveRadiance+=uRim*fr*uQ.y*(.3+.7*clamp(dot(bw,uSun)+.4,0.,1.));
        totalEmissiveRadiance+=base*vec3(1.,.6,.38)*(.05+pow(clamp(dot(-vd,uSun),0.,1.),2.)*(.12+fr*.9));
        float detail=min(1.,vl+crease);
        ${SCAN_GLOW}`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb=haze(gl_FragColor.rgb,vWP);');
  };
  return m;
}
