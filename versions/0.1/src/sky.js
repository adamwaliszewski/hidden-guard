import * as THREE from 'three';
import { NOISE } from './noise.glsl.js';
import { SUN_DIR } from './config.js';

/** Painted nebula baked once to a cubemap (background + ambient light), with crisp stars drawn as points. */
export function createSky(renderer, scene) {
  const skyScene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { uSun: { value: SUN_DIR } },
    vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */`
      varying vec3 vD; uniform vec3 uSun; ${NOISE}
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
        gl_FragColor=vec4(col,1.);
      }`,
  });
  skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat));
  const rt = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  new THREE.CubeCamera(0.1, 100, rt).update(renderer, skyScene);
  scene.background = rt.texture;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromCubemap(rt.texture).texture;
  scene.environmentIntensity = 1.05;
  pmrem.dispose();

  const N = 2600, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), v = new THREE.Vector3(), cc = new THREE.Color();
  for (let i = 0; i < N; i++) {
    v.randomDirection().multiplyScalar(18000).toArray(pos, i * 3);
    cc.setHSL(Math.random() < 0.6 ? 0.55 : 0.09, 0.5, 0.75).multiplyScalar(0.15 + Math.pow(Math.random(), 7) * 3).toArray(col, i * 3);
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
