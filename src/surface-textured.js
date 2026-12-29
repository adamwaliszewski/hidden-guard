import * as THREE from 'three';
import { NOISE_TEX as NOISE } from './noise.glsl.js';
import { FOG, SCAN_GLOW, SCAN_UNIFORMS, shared } from './materials.js';
import { tiles } from './textures.js';

// Painted lymph-node look: collagen fibres and membrane lobes, with glowing webs and streams on top.
// `map`: 'fibres' or 'membrane'; `tile`: [close-up, distant] size of one repeat in world units.
const LOOKS = {
  Sphere_0: { map: 'membrane', tile: [420, 2900], tint: 0xc4d4e4, hue: 0.6, web: 0.5, webTile: 1500, rim: 0x9fd8e0 },
  Icosphere_0: { map: 'membrane', tile: [260, 1300], tint: 0xdcd4cc, hue: 0.5, bump: 0.8, web: 0.7, webTile: 900, rim: 0xe8d6a8 },
  Icosphere002_0: { map: 'fibres', tile: [70, 300], tint: 0x8fd0c8, rim: 0x9fe8d8 },
  Roundcube_0: { map: 'fibres', tile: [160, 800], tint: 0x34566c, web: 1.1, webTile: 640, rim: 0x4fb8c4 },
  Roundcube001_0: { map: 'membrane', tile: [120, 500], tint: 0xc08a50, hue: 0.3, flow: 0.7, flowTile: 700, rim: 0xffc070 },
  BezierCurve_0: { map: 'fibres', tile: [230, 1100], tint: 0xa8c8e0, rim: 0x8fdcd8 },
  BezierCurve002_0: { map: 'fibres', tile: [200, 900], tint: 0xe8b878, hue: 0.15, bump: 0.7, rim: 0xffd08a },
  Sphere002_0: { map: 'membrane', tile: [150, 700], tint: 0xcc8674, hue: 0.3, web: 0.5, webTile: 420, rim: 0xffb090 },
  Sphere005_0: { map: 'membrane', tile: [90, 400], tint: 0xd08850, hue: 0.3, flow: 0.8, flowTile: 520, rim: 0xffb060 },
  Roundcube000_0: { map: 'fibres', tile: [90, 420], tint: 0xc8d4d4, hue: 0.4, rim: 0xc9f0c0 },
  vesicle: { map: 'membrane', tile: [110, 480], tint: 0xd4d6e0, rim: 0xd8e8f0, rimPower: 0.9, roughness: 0.4 },
};

export const surface = (name) => texturedMaterial(LOOKS[name]);

/**
 * MeshStandardMaterial with textures projected along the three world axes, because the model has no usable UVs.
 * The picture is used at two sizes at once: the distant one hides the repeats, the close one adds detail near the ship.
 * `hue` is how much of the picture's own colour survives under `tint`; `web` and `flow` are the strengths of the glowing overlays.
 */
function texturedMaterial({ map, tile, tint, hue = 0.7, bump = 1, web = 0, webTile = 1, flow = 0, flowTile = 1,
  rim, rimPower = 0.5, roughness = 0.62 }) {
  const m = new THREE.MeshStandardMaterial({ roughness, metalness: 0, side: THREE.DoubleSide });
  if (web) m.defines.WEB = '';
  if (flow) m.defines.FLOW = '';
  const c = (v) => ({ value: new THREE.Color(v) });
  const uniforms = {
    ...shared, uMap: tiles[map], uRelief: tiles[`${map}Relief`], uWeb: tiles.web, uFlow: tiles.flow,
    uTint: c(tint), uRim: c(rim),
    uT: { value: new THREE.Vector4(...tile, webTile, flowTile) },
    uQ: { value: new THREE.Vector4(bump, rimPower, web, flow) }, uHue: { value: hue },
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
        uniform float uTime,uHue; uniform vec3 uTint,uRim; uniform vec4 uT,uQ; uniform sampler2D uMap,uRelief,uWeb,uFlow; ${SCAN_UNIFORMS}
        ${NOISE}${FOG}
        vec3 gCol=vec3(0.), gGlow=vec3(0.); float gH=0.;
        // One projection, weighted by w. Returns the slope along u and v. Explicit gradients, as this runs inside branches.
        vec2 project_(vec2 p,vec2 dx,vec2 dy,float w,float near){
          vec2 uv=p/uT.y; vec3 c=textureGrad(uMap,uv,dx/uT.y,dy/uT.y).rgb, r=textureGrad(uRelief,uv,dx/uT.y,dy/uT.y).xyz*2.-1.;
          vec2 g=r.xy; float h=r.z;
          if(near>0.){
            uv=p/uT.x+.37;
            vec3 r2=textureGrad(uRelief,uv,dx/uT.x,dy/uT.x).xyz*2.-1.;
            c*=mix(vec3(1.),textureGrad(uMap,uv,dx/uT.x,dy/uT.x).rgb*1.9,near);
            g=mix(g,g*.6+r2.xy,near); h=mix(h,h*.5+r2.z,near);
          }
          gCol+=c*w; gH+=h*w;
          #ifdef WEB
          gGlow+=textureGrad(uWeb,p/uT.z,dx/uT.z,dy/uT.z).rgb*vec3(.7,.95,1.1)*uQ.z*w;
          #endif
          #ifdef FLOW
          vec2 fu=p/uT.w+vec2(-uTime*.02,0.);
          gGlow+=textureGrad(uFlow,fu,dx/uT.w,dy/uT.w).rgb*uQ.w*w;
          #endif
          return g*w;
        }`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        float dist=length(vWP-cameraPosition);
        vec4 n0=noised(vWP/(uT.y*.9)+3.);
        vec3 WN=normalize(vWN)*(gl_FrontFacing?1.:-1.);
        vec3 q=vWP+n0.yzw*uT.x*.12, dx=dFdx(vWP), dy=dFdy(vWP), g=vec3(0.);
        // Weights follow the real face: the smoothed normals of the low-poly walls would pick an axis that smears the picture.
        vec3 bl=pow(abs(normalize(cross(dx,dy))+WN*.001),vec3(6.)); bl/=bl.x+bl.y+bl.z; bl=max(bl-.04,0.); bl/=bl.x+bl.y+bl.z;
        float near=1.-smoothstep(uT.x*2.,uT.x*9.,dist);
        if(bl.x>0.) g.zy+=project_(q.zy,dx.zy,dy.zy,bl.x,near);
        if(bl.y>0.) g.xz+=project_(q.xz,dx.xz,dy.xz,bl.y,near);
        if(bl.z>0.) g.xy+=project_(q.xy,dx.xy,dy.xy,bl.z,near);
        vec3 bw=normalize(WN-uQ.x*.55*(g-dot(g,WN)*WN));
        float detail=clamp(gH*.5+.5,0.,1.);
        // The pictures are pale and evenly lit: deepen the hollows so the sun can model them.
        gCol=mix(vec3(dot(gCol,vec3(.3,.59,.11))),gCol,uHue);
        vec3 base=gCol*sqrt(max(gCol,0.))*uTint*mix(1.3,2.7,detail)*mix(.75,1.2,smoothstep(.25,.75,n0.x));
        roughnessFactor=clamp(roughnessFactor-gH*.15,.25,1.);
        diffuseColor.rgb=base;
        normal=normalize((viewMatrix*vec4(bw,0.)).xyz);`)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        vec3 vd=normalize(cameraPosition-vWP);
        // signals running through the webs
        totalEmissiveRadiance+=gGlow*(.55+.45*sin(uTime*1.1+n0.x*14.+(vWP.x+vWP.z)*.004));
        float fr=pow(1.-clamp(dot(vd,bw),0.,1.),3.5);
        totalEmissiveRadiance+=uRim*fr*uQ.y*(.35+.65*clamp(dot(bw,uSun)+.4,0.,1.));
        // light bleeding through thin tissue
        totalEmissiveRadiance+=base*vec3(1.,.8,.5)*pow(clamp(dot(-vd,uSun),0.,1.),2.)*(.15+fr*.8);
        ${SCAN_GLOW}`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb=haze(gl_FragColor.rgb,vWP);');
  };
  return m;
}
