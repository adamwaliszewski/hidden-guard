import * as THREE from 'three';
import { BOOST_SPEED, MAX_SPEED, WORLD_CENTER, WORLD_K } from './config.js';

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const m = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), ray = new THREE.Ray();
const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.05);
const SENSOR_POS = new THREE.Vector3(0, 2500, 1750).multiplyScalar(WORLD_K).add(WORLD_CENTER);

/** Chase camera with a smooth transition to the sensors map. `orbit` circles the ship and is only for the title screen. */
export class CameraRig {
  constructor(camera, bvh) {
    this.camera = camera; this.bvh = bvh;
    this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.vq = new THREE.Quaternion();
    this.orbit = true; this.sensors = false; this.blend = 0; this.t = 0; this.fov = 55;
    this.sensorQ = new THREE.Quaternion().setFromRotationMatrix(m.lookAt(SENSOR_POS, WORLD_CENTER, UP));
  }

  snap(flight) { this.q.copy(flight.quat); }

  update(dt, flight) {
    this.t += dt;
    const boost = THREE.MathUtils.clamp((flight.speed - MAX_SPEED) / (BOOST_SPEED - MAX_SPEED), 0, 1);
    this.q.slerp(flight.quat, 1 - Math.exp(-4.5 * dt));
    if (this.orbit) {
      const a = this.t * 0.11 + 2.4;
      this.p.set(Math.cos(a) * 21, 4.5 + Math.sin(this.t * 0.17) * 3.5, Math.sin(a) * 21).add(flight.pos);
      this.vq.setFromRotationMatrix(m.lookAt(this.p, flight.pos, UP));
    } else {
      this.p.set(0, 5, 19 + boost * 4).applyQuaternion(this.q).add(flight.pos);
      this.vq.copy(this.q).multiply(tilt);
    }
    // Keep the camera out of organelle walls.
    dir.subVectors(this.p, flight.pos); const d = dir.length(); dir.divideScalar(d);
    ray.set(flight.pos, dir);
    const hit = this.bvh.raycastFirst(ray, THREE.DoubleSide);
    if (hit && hit.distance < d + 1) this.p.copy(flight.pos).addScaledVector(dir, Math.max(2.5, hit.distance - 1));
    if (flight.impact > 0) {
      const s = flight.impact * 0.5;
      this.p.x += (Math.random() - 0.5) * s; this.p.y += (Math.random() - 0.5) * s;
    }

    this.blend = damp(this.blend, this.sensors ? 1 : 0, 3.2, dt);
    if (Math.abs(this.blend - (this.sensors ? 1 : 0)) < 0.002) this.blend = this.sensors ? 1 : 0;
    const k = this.blend * this.blend * (3 - 2 * this.blend), c = this.camera;
    c.position.lerpVectors(this.p, SENSOR_POS, k);
    c.quaternion.slerpQuaternions(this.vq, this.sensorQ, k);
    this.fov = damp(this.fov, 55 + boost * 18, 3, dt);
    c.fov = THREE.MathUtils.lerp(this.fov, 45, k);
    c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
}
