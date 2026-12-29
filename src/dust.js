import * as THREE from 'three';
const N = 1500, SIZE = 300;

/** Specks wrapped around the camera: readable speed without tracking particles on the CPU. */
export function createDust(scene) {
  const p = new Float32Array(N * 3).map(() => Math.random() * SIZE);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 1 }, uA: { value: 1 } },
    vertexShader: /* glsl */`uniform float uPx; varying float vA;
      void main(){ vec3 q=mod(position-cameraPosition,${SIZE}.)-${SIZE / 2}.; float d=length(q);
        vA=smoothstep(${SIZE / 2}.,60.,d)*smoothstep(3.,14.,d);
        gl_Position=projectionMatrix*viewMatrix*vec4(q+cameraPosition,1.); gl_PointSize=clamp(70./d,1.,5.)*uPx; }`,
    fragmentShader: /* glsl */`varying float vA; uniform float uA;
      void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(1.,.82,.58)*smoothstep(.5,.05,r)*vA*.45*uA,1.); }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  scene.add(pts);
  return m.uniforms;
}
