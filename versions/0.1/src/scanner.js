import * as THREE from 'three';
import { READ_TIME, SCAN_RANGE, SCAN_TIME } from './config.js';
import { shared } from './materials.js';

const NOSE = new THREE.Vector3(0, -0.3, -6.2), UP = new THREE.Vector3(0, 1, 0);
const ray = new THREE.Ray(), nose = new THREE.Vector3(), end = new THREE.Vector3(), dir = new THREE.Vector3(), v = new THREE.Vector3();

const beamMaterial = (fragment) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  uniforms: { uT: shared.uTime, uA: { value: 0 }, uL: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec2 vUv; uniform float uT,uA,uL; void main(){ ${fragment} }`,
});

/**
 * Radar-like laser. While held it points at the cursor, paints rings on the tissue it touches (see `uScan` in
 * materials.js) and fills a progress bar. A full bar identifies something new, or, for a kind that is already known,
 * reads a fresh report from it. It only observes: nothing in the cell reacts to it.
 */
export class Scanner {
  constructor(scene, cell, life, isKnown) {
    this.cell = cell; this.life = life; this.isKnown = isKnown;
    this.progress = new Map(); // identification progress by kind
    this.reading = 0; this.subject = null; this.read = null; // what is being read, and what has been read during this press
    this.on = false; this.hit = null; this.power = 0; this.tick = 0; this.pulse = 0;
    // Unit cylinder and cone running from the origin along +Y.
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0), beamMaterial(
      'float p=.55+.45*step(.5,fract(vUv.y*uL*.02-uT*7.)); gl_FragColor=vec4(vec3(.35,1.5,1.3)*p*uA*smoothstep(0.,.12,vUv.y),1.);'));
    this.cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 48, 1, true).rotateX(Math.PI).translate(0, 0.5, 0), beamMaterial(
      // sweeping radar arm + waves travelling away from the ship; vUv.y runs from the rim (0) to the ship (1)
      `float arm=pow(fract(vUv.x-uT*.9),5.), wave=smoothstep(.85,1.,fract(vUv.y*uL*.011+uT*2.2));
       gl_FragColor=vec4(vec3(.12,.75,.65)*(arm*.5+wave*.18+.025)*uA*smoothstep(1.,.75,vUv.y),1.);`));
    for (const m of [this.beam, this.cone]) { m.frustumCulled = false; m.visible = false; scene.add(m); }
  }

  /** Solid structures and moving things together. */
  probe(ray, range) {
    const solid = this.cell.probe(ray, range), moving = this.life.probe(ray, range, this.hit?.entity);
    return moving && (!solid || moving.distance < solid.distance + 30) ? moving : solid;
  }

  /** Returns { tick, report: hit, isNew } events for sound and HUD. */
  update(dt, active, aim, camera, flight) {
    const out = { tick: false, report: null, isNew: false };
    this.on = active;
    this.power += ((active ? 1 : 0) - this.power) * (1 - Math.exp(-14 * dt));
    if (!active && this.power < 0.01) this.power = 0;

    if (active) {
      // The aim point comes from the camera, the beam itself starts at the nose, so nearer obstacles block it.
      v.set(aim.x, aim.y, 0.5).unproject(camera);
      ray.direction.subVectors(v, camera.position).normalize();
      const skip = camera.position.distanceTo(flight.pos) + 8;
      ray.origin.copy(camera.position).addScaledVector(ray.direction, skip);
      const seen = this.probe(ray, SCAN_RANGE);
      end.copy(seen ? seen.point : ray.at(SCAN_RANGE, v));
      nose.copy(NOSE).applyQuaternion(flight.quat).add(flight.pos);
      ray.origin.copy(nose); ray.direction.subVectors(end, nose).normalize();
      if (seen?.entity) { // moving things are tracked, and only a wall in between can block the beam
        const d = nose.distanceTo(end);
        this.hit = this.cell.probe(ray, Math.max(1, d - 40)) || { ...seen, distance: d };
      } else this.hit = this.cell.probe(ray, SCAN_RANGE);
      end.copy(this.hit ? this.hit.point : ray.at(SCAN_RANGE, v));

      if ((this.tick -= dt) <= 0) { this.tick = this.hit && !this.isKnown(this.hit.id) ? 0.3 : 0.75; out.tick = true; }
      const { hit } = this, subject = hit && (hit.entity || hit.id);
      if (subject !== this.subject) { this.subject = subject; this.reading = 0; }
      if (hit && !this.isKnown(hit.id)) {
        const p = Math.min(1, (this.progress.get(hit.id) || 0) + dt / SCAN_TIME * (hit.id === 'atp' ? 3 : 1));
        this.progress.set(hit.id, p);
        if (p >= 1) {
          out.report = hit; out.isNew = true; this.read = subject;
          shared.uPulse.value.set(end.x, end.y, end.z, 0); this.pulse = 1;
        }
      } else if (hit && this.read !== subject && (this.reading += dt / READ_TIME) >= 1) {
        out.report = hit; this.read = subject;
      }
    } else {
      this.hit = this.subject = this.read = null; this.tick = 0;
      nose.copy(NOSE).applyQuaternion(flight.quat).add(flight.pos);
    }

    const len = nose.distanceTo(end), foot = THREE.MathUtils.clamp(len * 0.13, 14, 170);
    dir.subVectors(end, nose).normalize();
    for (const [m, r] of [[this.beam, 0.05 + len * 0.0003], [this.cone, foot]]) {
      m.visible = this.power > 0;
      m.position.copy(nose); m.quaternion.setFromUnitVectors(UP, dir); m.scale.set(r, len, r);
      m.material.uniforms.uA.value = this.power; m.material.uniforms.uL.value = len;
    }
    const lit = this.hit ? this.power : 0;
    shared.uScan.value.set(end.x, end.y, end.z, lit); shared.uScanR.value = foot * 1.5;

    if (this.pulse > 0) {
      this.pulse = Math.max(0, this.pulse - dt / 2.4);
      shared.uPulse.value.w += dt * 420;
    }
    shared.uPulseA.value = this.pulse * 1.3;
    return out;
  }
}
