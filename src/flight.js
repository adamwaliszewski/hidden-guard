import * as THREE from 'three';
import { BOOST_SPEED, MAX_SPEED, SHIP_RADIUS, START, WORLD_CENTER, WORLD_K, WORLD_RADIUS } from './config.js';

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), tmp = new THREE.Vector3();
const dq = new THREE.Quaternion(), iq = new THREE.Quaternion(), e = new THREE.Euler(), prev = new THREE.Vector3(), ray = new THREE.Ray();

/** Arcade flight model. Controls: { yaw, pitch, roll } in -1..1, positive = left / up / roll left. */
export class Flight {
  constructor(cell) {
    this.cell = cell;
    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.vel = new THREE.Vector3();
    this.rate = { yaw: 0, pitch: 0, roll: 0 };
    this.hit = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
    this.reset();
  }

  reset() {
    this.pos.copy(START.pos); this.quat.setFromEuler(e.set(0, START.yaw, 0));
    this.vel.set(0, 0, 0); this.throttle = 0.6; this.bank = 0; this.impact = 0; this.surface = Infinity; this.outside = false;
  }

  get speed() { return this.vel.length(); }

  /** Controls needed to fly towards a point. */
  steerTo(target) {
    tmp.subVectors(target, this.pos).normalize().applyQuaternion(iq.copy(this.quat).invert());
    if (tmp.z > 0) return { yaw: tmp.x > 0 ? -1 : 1, pitch: 0, roll: 0 };
    return { yaw: THREE.MathUtils.clamp(-tmp.x * 2, -1, 1), pitch: THREE.MathUtils.clamp(tmp.y * 2, -1, 1), roll: 0 };
  }

  update(dt, input) {
    if (dt <= 0) return;
    this.outside = this.pos.distanceTo(WORLD_CENTER) > WORLD_RADIUS;
    const ctl = this.outside ? this.steerTo(tmp.copy(WORLD_CENTER).setY(300 * WORLD_K).clone()) : input;
    this.throttle = THREE.MathUtils.clamp(this.throttle + input.throttle * dt * 0.7, 0, 1);

    const r = this.rate;
    r.yaw = damp(r.yaw, ctl.yaw * 1.05, 4, dt);
    r.pitch = damp(r.pitch, ctl.pitch * 1.05, 4, dt);
    fwd.set(0, 0, -1).applyQuaternion(this.quat);
    right.set(1, 0, 0).applyQuaternion(this.quat);
    // Without Q/E the ship slowly levels out (less so when flying vertically).
    const level = -right.y * 1.4 * (1 - Math.abs(fwd.y));
    r.roll = damp(r.roll, ctl.roll ? ctl.roll * 2.4 : level, 5, dt);
    this.quat.multiply(dq.setFromEuler(e.set(r.pitch * dt, r.yaw * dt, r.roll * dt))).normalize();
    this.bank = damp(this.bank, r.yaw * 0.75, 5, dt);

    const target = input.brake ? 0 : input.boost ? BOOST_SPEED : this.throttle * MAX_SPEED;
    fwd.set(0, 0, -1).applyQuaternion(this.quat).multiplyScalar(target);
    this.vel.lerp(fwd, 1 - Math.exp(-(input.brake ? 2.2 : 1.7) * dt));

    this.impact = Math.max(0, this.impact - dt * 2);
    const steps = Math.max(1, Math.ceil(this.vel.length() * dt / (SHIP_RADIUS * 0.6)));
    for (let i = 0; i < steps; i++) {
      prev.copy(this.pos);
      this.pos.addScaledVector(this.vel, dt / steps);
      this.collide();
      // In a tight fold, being pushed off one wall can throw the ship through the other: undo that step.
      ray.direction.subVectors(this.pos, prev); const d = ray.direction.length();
      if (d < 1e-5) continue;
      ray.origin.copy(prev); ray.direction.divideScalar(d);
      const wall = this.cell.bvh.raycastFirst(ray, THREE.DoubleSide);
      if (wall && wall.distance <= d + 0.5) { this.pos.copy(prev); this.vel.multiplyScalar(0.5); }
    }
  }

  collide() {
    this.surface = Infinity;
    for (let i = 0; i < 4; i++) { // several passes: a corner needs pushing off two walls
      const hit = this.cell.bvh.closestPointToPoint(this.pos, this.hit, 0, 1500);
      if (!hit) break;
      this.surface = hit.distance;
      if (hit.distance >= SHIP_RADIUS) break;
      this.push(hit.point, hit.distance, SHIP_RADIUS);
    }
    for (const s of this.cell.obstacles) {
      if (s.r <= 0) continue;
      const d = this.pos.distanceTo(s.c);
      this.surface = Math.min(this.surface, d - s.r);
      if (d < s.r + SHIP_RADIUS) this.push(s.c, d, s.r + SHIP_RADIUS);
    }
  }

  push(point, dist, min) {
    if (dist >= min || dist < 1e-4) return;
    tmp.subVectors(this.pos, point).divideScalar(dist);
    this.pos.addScaledVector(tmp, min - dist);
    const into = this.vel.dot(tmp);
    if (into < 0) {
      this.vel.addScaledVector(tmp, -into * 1.25);
      this.impact = Math.max(this.impact, Math.min(1, -into / 90));
    }
  }
}
