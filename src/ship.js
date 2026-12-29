import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHIP_SCALE } from './config.js';

const PIVOT_X = -20; // hull centre in model units; the model's nose points +X
// Nozzles in ship space (nose -Z).
const ENGINES = [
  { p: new THREE.Vector3(0, 0, 5.7), r: 0.62 },
  { p: new THREE.Vector3(1.95, -0.27, 3.75), r: 0.26 },
  { p: new THREE.Vector3(-1.95, -0.27, 3.75), r: 0.26 },
];

/** Merges the model into one mesh (nose -Z) and repaints it: ivory hull, blue stripes. */
export function createShipFactory(gltf) {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const parts = [];
  let material;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'tangent'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(o.matrixWorld);
    parts.push(g);
    material = o.material;
  });
  const geometry = mergeGeometries(parts);
  geometry.translate(-PIVOT_X, 0, 0).rotateY(Math.PI / 2).scale(SHIP_SCALE, SHIP_SCALE, SHIP_SCALE);
  geometry.computeBoundingSphere();

  material.envMapIntensity = 1.5;
  material.emissiveIntensity = 5;
  for (const t of [material.map, material.normalMap, material.roughnessMap]) if (t) t.anisotropy = 8;
  material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        { vec3 c=diffuseColor.rgb; float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b));
          float l=dot(c,vec3(.3,.59,.11)), sat=(mx-mn)/max(mx,.001);
          vec3 hull=pow(l*3.4,1.15)*vec3(1.,.9,.74), stripe=c*vec3(.7,1.5,2.3);
          diffuseColor.rgb=mix(hull,stripe,smoothstep(.55,.8,sat)); }`)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        totalEmissiveRadiance=dot(totalEmissiveRadiance,vec3(.33))*vec3(.45,.95,1.5);`);
  };

  return (scene, trailColor) => new Ship(scene, geometry, material, trailColor);
}

const glowTexture = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(0.18, 'rgba(255,255,255,.6)'); g.addColorStop(0.5, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();

class Ship {
  constructor(scene, geometry, material, trailColor) {
    this.group = new THREE.Group();          // position and heading
    this.model = new THREE.Mesh(geometry, material); // extra visual banking
    this.model.receiveShadow = true;
    this.group.add(this.model);
    scene.add(this.group);
    const color = new THREE.Color(trailColor);
    this.engines = ENGINES.map(({ p, r }) => {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: color.clone().multiplyScalar(2.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      glow.position.copy(p);
      this.model.add(glow);
      return { p, r, glow, trail: new Trail(scene, color, r) };
    });
  }

  /** power 0..1, higher when boosting */
  update(dt, power, camera) {
    this.group.updateMatrixWorld(true);
    const flick = 1 + Math.sin(performance.now() * 0.06) * 0.05;
    for (const e of this.engines) {
      e.glow.scale.setScalar(e.r * (2.2 + power * 4) * flick);
      e.trail.update(dt, tmp.copy(e.p).applyMatrix4(this.model.matrixWorld), power, camera);
    }
  }

  resetTrails() { for (const e of this.engines) e.trail.clear(); }
}
const tmp = new THREE.Vector3();

const TRAIL_N = 110, TRAIL_LIFE = 1.9;

/** Camera-facing engine ribbon: a long, smooth trail. */
export class Trail {
  constructor(scene, color, radius) {
    this.radius = radius; this.count = 0; this.timer = 0;
    this.pts = Array.from({ length: TRAIL_N }, () => ({ p: new THREE.Vector3(), age: 0, w: 0 }));
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 6), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 6), 3).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < TRAIL_N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uC: { value: color } },
      vertexShader: 'attribute vec3 aT; varying vec3 vT; varying float vN; void main(){ vT=aT; vN=smoothstep(2.,16.,length(position-cameraPosition)); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: /* glsl */`varying vec3 vT; varying float vN; uniform vec3 uC;
        void main(){ float e=clamp(1.-abs(vT.x),0.,1.), f=clamp(1.-vT.y,0.,1.), a=pow(f,1.6)*vT.z*vN*.8;
          gl_FragColor=vec4((uC*pow(e,1.5)*1.1+vec3(1.)*pow(e,6.)*pow(f,8.))*a,1.); }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  clear() { this.count = 0; this.geo.setDrawRange(0, 0); }

  update(dt, head, power, camera) {
    const { pts } = this;
    for (let i = 0; i < this.count; i++) pts[i].age += dt;
    this.timer += dt;
    // Point 0 always sits on the nozzle; new points are added at a fixed rate.
    if (this.count < 2 || this.timer > TRAIL_LIFE / (TRAIL_N - 4)) {
      this.timer = 0;
      const last = pts.pop(); last.age = 0; pts.unshift(last);
      this.count = Math.min(this.count + 1, TRAIL_N);
    }
    pts[0].p.copy(head); pts[0].age = 0; pts[0].w = Math.min(power, 1.3);
    while (this.count > 2 && pts[this.count - 1].age > TRAIL_LIFE) this.count--;

    const pos = this.geo.attributes.position, at = this.geo.attributes.aT;
    for (let i = 0; i < this.count; i++) {
      const c = pts[i], a = pts[Math.max(i - 1, 0)].p, b = pts[Math.min(i + 1, this.count - 1)].p;
      const t = Math.min(c.age / TRAIL_LIFE, 1);
      v1.subVectors(a, b); v2.subVectors(camera.position, c.p);
      v1.cross(v2);
      if (v1.lengthSq() < 1e-8) v1.set(0, 1, 0);
      v1.setLength(this.radius * (0.62 - 0.4 * t));
      pos.setXYZ(i * 2, c.p.x + v1.x, c.p.y + v1.y, c.p.z + v1.z);
      pos.setXYZ(i * 2 + 1, c.p.x - v1.x, c.p.y - v1.y, c.p.z - v1.z);
      at.setXYZ(i * 2, 1, t, c.w); at.setXYZ(i * 2 + 1, -1, t, c.w);
    }
    this.geo.setDrawRange(0, Math.max(0, this.count - 1) * 6);
    pos.needsUpdate = at.needsUpdate = true;
  }
}
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
