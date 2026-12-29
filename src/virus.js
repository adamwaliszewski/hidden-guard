import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A thick, slightly bent rod along X: a tube of length 2 * HALF with round ends. Longer than the common round particle,
// see docs/biology.md, Influenza virus.
const RADIUS = 0.385, HALF = 0.62, BEND = 0.1;
const SPIKES = 640, SPIKE_SIZE = 0.72, SINK = 0.012; // SINK: how deep a spike sits in the envelope

export const LIFT = 0.07; // the pointer touches the virus this far above the envelope, among the spikes

/** Small seeded generator (mulberry32), so that the virus looks the same on every visit. */
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const bend = (p) => { p.y += BEND * (p.x * p.x - 0.35); return p; };

/** Point of the envelope at `x` along the rod and `angle` around it, with the direction pointing outwards. */
function place(x, angle, point, outward) {
  const over = Math.max(0, Math.abs(x) - HALF) / RADIUS, r = Math.sqrt(Math.max(0, 1 - over * over));
  outward.set(Math.sign(x) * over, Math.cos(angle) * r, Math.sin(angle) * r);
  const uneven = 1 + 0.05 * Math.sin(3.1 * x + 1.2) + 0.035 * Math.sin(5.3 * x - 2 * angle) + 0.03 * Math.sin(3 * angle + 2.2 * x + 0.7);
  point.copy(outward).multiplyScalar(RADIUS * uneven); point.x += Math.sign(x) * Math.min(Math.abs(x), HALF);
  bend(point);
  const slope = Math.atan(2 * BEND * x), c = Math.cos(slope), s = Math.sin(slope), { x: nx, y: ny } = outward;
  outward.x = nx * c - ny * s; outward.y = nx * s + ny * c;
}

/** Where a place lies on the surface map: along the rod and around it, both 0 to 1. Equal areas of the map are equal areas of the virus. */
const spotOf = (x, angle) => [(x / (HALF + RADIUS) + 1) / 2, ((angle / (Math.PI * 2)) % 1 + 1) % 1];

/** The surface as a grid of places. `lift` raises them above the envelope. */
export function surfaceMap(width, height, lift) {
  const positions = new Float32Array(width * height * 3), outwards = new Float32Array(width * height * 3), p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const k = (j * width + i) * 3;
    place(((i + 0.5) / width * 2 - 1) * (HALF + RADIUS), (j + 0.5) / height * Math.PI * 2, p, n);
    p.addScaledVector(n, lift).toArray(positions, k); n.toArray(outwards, k);
  }
  return { positions, outwards };
}

function envelope(RINGS = 120, SIDES = 100) {
  const end = HALF + RADIUS, cap = RADIUS * Math.PI / 2;
  const position = [], outward = [], index = [], spot = [], p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i <= RINGS; i++) {
    const s = (i / RINGS * 2 - 1) * (HALF + cap), over = Math.max(0, Math.abs(s) - HALF) / RADIUS;
    const x = i === 0 ? -end : i === RINGS ? end : Math.sign(s) * (Math.min(Math.abs(s), HALF) + RADIUS * Math.sin(over));
    for (let k = 0; k < SIDES; k++) { place(x, k / SIDES * Math.PI * 2, p, n); position.push(p.x, p.y, p.z); outward.push(n.x, n.y, n.z); spot.push(...spotOf(x, k / SIDES * Math.PI * 2)); }
  }
  for (let i = 0; i < RINGS; i++) for (let k = 0; k < SIDES; k++) {
    const a = i * SIDES + k, b = i * SIDES + (k + 1) % SIDES; index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
  }
  const g = new THREE.BufferGeometry().setIndex(index), count = position.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('outward', new THREE.Float32BufferAttribute(outward, 3));
  g.setAttribute('spot', new THREE.Float32BufferAttribute(spot, 2));
  g.computeVertexNormals();
  for (let i = 0; i < SIDES; i++) for (const k of [i, RINGS * SIDES + i]) g.attributes.normal.setXYZ(k, outward[k * 3], outward[k * 3 + 1], outward[k * 3 + 2]); // the two tips
  g.setAttribute('centre', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('along', new THREE.BufferAttribute(new Float32Array(count), 1));
  return g;
}

/**
 * Copies of one spike merged into a single mesh. `centre` holds the middle of the spike each vertex belongs to,
 * `outward` the direction it stands in, `spot` its place on the surface map, and `along` runs from 0 at its foot to 1 at its tip.
 */
function crowd(spike, places) {
  const pos = spike.attributes.position, nor = spike.attributes.normal, index = spike.index.array, n = pos.count;
  const out = Object.fromEntries(['position', 'normal', 'centre', 'outward'].map((name) => [name, new Float32Array(places.length * n * 3)]));
  const spots = new Float32Array(places.length * n * 2), along = new Float32Array(places.length * n), indices = new Uint32Array(places.length * index.length);
  const v = new THREE.Vector3(), middle = new THREE.Vector3();
  spike.computeBoundingBox(); const half = spike.boundingBox.max.y / 2;
  places.forEach(({ matrix, turn, outward, spot }, p) => {
    middle.set(0, half, 0).applyMatrix4(matrix);
    for (let i = 0; i < n; i++) {
      const k = (p * n + i) * 3;
      v.fromBufferAttribute(pos, i).applyMatrix4(matrix).toArray(out.position, k);
      v.fromBufferAttribute(nor, i).applyQuaternion(turn).toArray(out.normal, k);
      middle.toArray(out.centre, k); outward.toArray(out.outward, k); along[p * n + i] = pos.getY(i) / (half * 2); spots.set(spot, (p * n + i) * 2);
    }
    for (let i = 0; i < index.length; i++) indices[p * index.length + i] = p * n + index[i];
  });
  const g = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(indices, 1));
  for (const [name, array] of Object.entries(out)) g.setAttribute(name, new THREE.BufferAttribute(array, 3));
  g.setAttribute('along', new THREE.BufferAttribute(along, 1));
  g.setAttribute('spot', new THREE.BufferAttribute(spots, 2));
  return g;
}

/** Eight gene segments of unequal length: soft, lumpy strands that wander past each other inside the envelope. */
function genes(rnd) {
  const list = [], v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    const a = (i - 1) / 7 * Math.PI * 2, y = i ? Math.cos(a) * 0.2 : 0, z = i ? Math.sin(a) * 0.2 : 0;
    const half = 0.74 - i * 0.055, shift = (rnd() - 0.5) * 0.3, knots = 9;
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: knots }, (_, k) => bend(new THREE.Vector3(
      shift + (k / (knots - 1) * 2 - 1) * half + (rnd() - 0.5) * 0.09, y + (rnd() - 0.5) * 0.17, z + (rnd() - 0.5) * 0.17))));
    const tube = new THREE.TubeGeometry(curve, 150, 0.03, 9), pos = tube.attributes.position, nor = tube.attributes.normal, phase = rnd() * 6;
    for (let k = 0; k < pos.count; k++) {
      const u = Math.floor(k / 10) / 150, q = k % 10 / 9 * Math.PI * 2;
      const lump = 0.35 * Math.sin(u * 46 + phase + 2 * Math.sin(q)) + 0.3 * Math.sin(u * 19 + phase * 2) + 0.2 * Math.sin(u * 83 - q);
      const taper = Math.sqrt(Math.max(0, 1 - Math.abs(u * 2 - 1) ** 8));
      v.fromBufferAttribute(pos, k); n.fromBufferAttribute(nor, k);
      v.addScaledVector(n, 0.03 * ((1 + lump * 0.7) * taper - 1)); pos.setXYZ(k, v.x, v.y, v.z);
    }
    tube.computeVertexNormals();
    list.push(tube);
  }
  return mergeGeometries(list);
}

/**
 * A closed, rod-shaped influenza virus about 2.3 long, made from one HA and one NA spike standing on +Y with the foot
 * at the origin. `hull` is a simple shape around it for finding what the pointer touches.
 */
export function buildVirus(ha, na) {
  const rnd = random(7), places = { ha: [], na: [] };
  const up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), lean = new THREE.Vector3(), size = new THREE.Vector3(), spin = new THREE.Quaternion();
  // NA tends to stand in loose patches, with a few single ones between them.
  const patches = Array.from({ length: 9 }, () => {
    const p = new THREE.Vector3(); place((rnd() * 2 - 1) * (HALF + RADIUS), rnd() * 6.28, p, lean); return p;
  });
  for (let i = 0; i < SPIKES; i++) {
    // Even steps along the rod give even density, also on the round ends. A nudge hides the spiral.
    const x = THREE.MathUtils.clamp((2 * (i + 0.5) / SPIKES - 1) + (rnd() - 0.5) * 0.035, -0.999, 0.999) * (HALF + RADIUS);
    const outward = new THREE.Vector3(), angle = i * Math.PI * (3 - Math.sqrt(5)) + (rnd() - 0.5) * 0.12, spot = spotOf(x, angle);
    place(x, angle, at, outward);
    const isNa = rnd() < (patches.some((c) => c.distanceTo(at) < 0.19) ? 0.75 : 0.05);
    at.addScaledVector(outward, -SINK);
    lean.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.3).add(outward).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(up, lean).multiply(spin.setFromAxisAngle(up, rnd() * Math.PI * 2));
    const matrix = new THREE.Matrix4().compose(at, turn, size.setScalar(SPIKE_SIZE * (0.92 + rnd() * 0.18)));
    places[isNa ? 'na' : 'ha'].push({ turn, matrix, outward, spot });
  }
  const hull = envelope(40, 32), { position, outward } = hull.attributes;
  for (let i = 0; i < position.count; i++) at.fromBufferAttribute(position, i).addScaledVector(lean.fromBufferAttribute(outward, i), LIFT).toArray(position.array, i * 3);
  return { hull, envelope: envelope(), ha: crowd(ha, places.ha), na: crowd(na, places.na), genes: genes(rnd) };
}
