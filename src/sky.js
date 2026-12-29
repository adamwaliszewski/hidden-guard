import * as THREE from 'three';
import { NOISE } from './noise.glsl.js';
import { SUN_DIR } from './config.js';

// The panoramas stand in a ring, each PANO_W wide, and overlap their neighbours. The first is turned so that its own light
// source, at (LIGHT_U, LIGHT_V) in the picture, meets the sun.
const PANO_W = 2.45, PANO_H = PANO_W * 9 / 16, LIGHT_U = 0.7, LIGHT_V = 0.7;
const PANO_AZ = Math.atan2(SUN_DIR.x, -SUN_DIR.z) - (LIGHT_U - 0.5) * PANO_W;
const PANO_EL = Math.asin(SUN_DIR.y) - (LIGHT_V - 0.5) * PANO_H;
const f = (v) => v.toFixed(5);

/** Nebula baked once to a cubemap (background + ambient light), with crisp stars drawn as points. `panoramas` are painted over it. */
export function createSky(renderer, scene, panoramas) {
  const skyScene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, defines: panoramas ? { PAINTED: '' } : {},
    uniforms: { uSun: { value: SUN_DIR }, uPano: { value: panoramas || [] } },
    vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */`
      varying vec3 vD; uniform vec3 uSun; ${NOISE}
      #ifdef PAINTED
      uniform sampler2D uPano[3];
      // rgb = picture, a = its weight, fading out unevenly towards the edges
      vec4 pano(sampler2D t,float az,float el,float i,float ragged){
        float a=az-(${f(PANO_AZ)})-i*${f(Math.PI * 2 / 3)}; a-=${f(Math.PI * 2)}*floor(a/${f(Math.PI * 2)}+.5);
        vec2 uv=vec2(a/${f(PANO_W)},(el-(${f(PANO_EL)}))/${f(PANO_H)})+.5, e=min(uv,1.-uv);
        float w=smoothstep(.0,.2,e.x+(ragged-.5)*.12)*smoothstep(.0,.16,e.y+(ragged-.5)*.1)*step(0.,min(e.x,e.y));
        return vec4(textureLod(t,clamp(uv,.001,.999),0.).rgb,w*smoothstep(0.,.03,min(e.x,e.y)));
      }
      #endif
      void main(){
        vec3 d=normalize(vD);
        vec3 q=d*vec3(1.6,2.6,1.6);
        float a=fbm(q+4.), b=fbm(q*1.4+vec3(a*3.,a*1.5,2.)), c=fbm(q*3.2+vec3(b*2.5,-a*2.,b));
        float s=dot(d,uSun), sun=max(s,0.);
        float belt=exp(-pow((d.y-.10-.35*(a-.5))*2.3,2.));
        vec3 col=mix(vec3(.006,.016,.03),vec3(.02,.085,.105),smoothstep(.3,.7,b));
        col=mix(col,vec3(.055,.2,.21),belt*smoothstep(.38,.72,c)*.9);
        vec3 warm=mix(vec3(.32,.09,.035),vec3(.95,.5,.17),smoothstep(.35,.7,b));
        col=mix(col,warm,clamp((pow(sun,2.2)*1.15+.12*belt)*smoothstep(.22,.68,c+.12*sun),0.,1.));
        col+=vec3(1.,.72,.38)*pow(sun,14.)*.55;
        col*=1.-.75*belt*smoothstep(.55,.72,fbm(q*2.3+vec3(9.,b*2.,a)));
        col+=vec3(1.,.86,.62)*(pow(sun,260.)*3.+smoothstep(.99965,.9999,s)*40.);
        #ifdef PAINTED
        float az=atan(d.x,-d.z), el=asin(clamp(d.y,-1.,1.));
        vec4 sum=vec4(0.), p; float top=0.;
        p=pano(uPano[0],az,el,0.,c); sum+=vec4(p.rgb,1.)*p.a; top=max(top,p.a);
        p=pano(uPano[1],az,el,1.,c); sum+=vec4(p.rgb,1.)*p.a; top=max(top,p.a);
        p=pano(uPano[2],az,el,2.,c); sum+=vec4(p.rgb,1.)*p.a; top=max(top,p.a);
        vec3 art=sum.rgb/max(sum.a,.001);
        art*=.62+.3*dot(art,vec3(.3,.59,.11));
        // the gaps show the nebula in the muted slate and gold of the paintings
        float cl=dot(col,vec3(.3,.59,.11)); col=mix(vec3(.75,1.,1.1)*cl,vec3(1.1,.95,.65)*cl,smoothstep(.5,1.,s))*.45;
        col=mix(col,art,top)+vec3(1.,.86,.62)*(pow(sun,500.)*1.5+smoothstep(.99965,.9999,s)*25.);
        #endif
        gl_FragColor=vec4(col,1.);
      }`,
  });
  skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat));
  // The paintings need twice the resolution; the packed float format keeps the memory in check.
  const rt = new THREE.WebGLCubeRenderTarget(panoramas ? 2048 : 1024, {
    ...(panoramas ? { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type } : { type: THREE.HalfFloatType }), generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  new THREE.CubeCamera(0.1, 100, rt).update(renderer, skyScene);
  panoramas?.forEach((t) => t.dispose());
  scene.background = rt.texture;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromCubemap(rt.texture).texture;
  scene.environmentIntensity = 1.05;
  pmrem.dispose();

  const N = 2600, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), v = new THREE.Vector3(), cc = new THREE.Color();
  for (let i = 0; i < N; i++) {
    v.randomDirection().multiplyScalar(18000).toArray(pos, i * 3);
    cc.setHSL(Math.random() < 0.6 ? 0.55 : 0.09, 0.5, 0.75).multiplyScalar((0.15 + Math.pow(Math.random(), 7) * 3) * (panoramas ? 0.45 : 1)).toArray(col, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({
    size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  stars.frustumCulled = false;
  scene.add(stars);
  return { update: (camera) => stars.position.copy(camera.position) };
}
