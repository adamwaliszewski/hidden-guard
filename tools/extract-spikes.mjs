// Builds assets/models/influenza-spikes.glb: one light HA spike and one light NA spike, cut out of the original
// model, which is a cutaway, too heavy for the web, and stays outside git in private/models.
// src/virus.js places copies of them on a closed ball.
//   node tools/extract-spikes.mjs
// Source: "Influenza Virus" by XR Life Science / Glasgow Life Sciences, CC BY 4.0.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MeshoptSimplifier } from '../node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js';

const SOURCE = fileURLToPath(new URL('../private/models/influenza-virus.glb', import.meta.url));
const OUTPUT = fileURLToPath(new URL('../assets/models/influenza-spikes.glb', import.meta.url));

// Keyed by the source object name. `triangles` is a budget for one whole spike. `crumbs`: separate pieces with fewer
// triangles than this are dropped. `reach`: pieces whose centres are closer than this belong to the same spike.
const SPIKES = {
  'Object003': { name: 'ha-spike', triangles: 240, crumbs: 100, reach: 0.045 },
  'OBJ Mushrooms 3101_ML 2': { name: 'na-spike', triangles: 420, crumbs: 5000, reach: 0.01 },
};

// ---------- reading ----------

function readGlb(file) {
  const data = readFileSync(file);
  const jsonLength = data.readUInt32LE(12);
  return {
    json: JSON.parse(data.subarray(20, 20 + jsonLength)),
    bin: data.subarray(28 + jsonLength),
  };
}

function readAccessor({ json, bin }, index) {
  const accessor = json.accessors[index];
  const view = json.bufferViews[accessor.bufferView];
  const width = { SCALAR: 1, VEC3: 3 }[accessor.type];
  const [size, read] = {
    5123: [2, (o) => bin.readUInt16LE(o)],
    5125: [4, (o) => bin.readUInt32LE(o)],
    5126: [4, (o) => bin.readFloatLE(o)],
  }[accessor.componentType];
  const stride = view.byteStride || width * size;
  const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  const out = new Array(accessor.count * width);
  for (let i = 0; i < accessor.count; i++) {
    for (let c = 0; c < width; c++) out[i * width + c] = read(start + i * stride + c * size);
  }
  return out;
}

// Column-major 4x4 product.
function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

// One entry per source object: the exporter's chunks joined, world transforms baked in.
function readObjects(glb) {
  const { json } = glb;
  const objects = new Map();
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const walk = (index, parentMatrix, parentName) => {
    const node = json.nodes[index];
    const m = node.matrix ? multiply(parentMatrix, node.matrix) : parentMatrix;
    if (node.mesh !== undefined && SPIKES[parentName]) {
      for (const primitive of json.meshes[node.mesh].primitives) {
        if (!objects.has(parentName)) {
          objects.set(parentName, { source: parentName, material: primitive.material, positions: [], indices: [] });
        }
        const object = objects.get(parentName);
        const base = object.positions.length / 3;
        const p = readAccessor(glb, primitive.attributes.POSITION);
        for (let i = 0; i < p.length; i += 3) {
          for (let r = 0; r < 3; r++) {
            object.positions.push(m[r] * p[i] + m[4 + r] * p[i + 1] + m[8 + r] * p[i + 2] + m[12 + r]);
          }
        }
        for (const i of readAccessor(glb, primitive.indices)) object.indices.push(base + i);
      }
    }
    for (const child of node.children || []) walk(child, m, node.name);
  };
  for (const root of json.scenes[json.scene || 0].nodes) walk(root, identity, '');
  return [...objects.values()];
}

// Centre at the origin and make the largest dimension 2.
function normalise(objects) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of objects) {
    for (let i = 0; i < positions.length; i++) {
      min[i % 3] = Math.min(min[i % 3], positions[i]);
      max[i % 3] = Math.max(max[i % 3], positions[i]);
    }
  }
  const centre = min.map((v, c) => (v + max[c]) / 2);
  const scale = 2 / Math.max(...max.map((v, c) => v - min[c]));
  for (const { positions } of objects) {
    for (let i = 0; i < positions.length; i++) positions[i] = (positions[i] - centre[i % 3]) * scale;
  }
}

// ---------- mesh processing ----------

// Keeps only the vertices the indices use.
function compact(positions, indices) {
  const remap = new Map();
  const out = [];
  const newIndices = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i];
    let n = remap.get(v);
    if (n === undefined) {
      n = out.length / 3;
      remap.set(v, n);
      out.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]);
    }
    newIndices[i] = n;
  }
  return { positions: new Float32Array(out), indices: newIndices };
}

// Joins vertices at the same position, so that edges can collapse.
function weld(positions, indices) {
  const seen = new Map();
  const remap = new Uint32Array(positions.length / 3);
  for (let v = 0; v < remap.length; v++) {
    const key = [0, 1, 2].map((c) => Math.round(positions[v * 3 + c] * 1e5)).join();
    if (!seen.has(key)) seen.set(key, v);
    remap[v] = seen.get(key);
  }
  const out = [];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [remap[indices[t]], remap[indices[t + 1]], remap[indices[t + 2]]];
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  return compact(positions, out);
}

// Splits a welded mesh into its connected pieces.
function pieces({ positions, indices }) {
  const parent = new Int32Array(positions.length / 3).map((_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  for (let t = 0; t < indices.length; t += 3) {
    parent[find(indices[t])] = find(indices[t + 1]);
    parent[find(indices[t + 1])] = find(indices[t + 2]);
  }
  const groups = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    const root = find(indices[t]);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(indices[t], indices[t + 1], indices[t + 2]);
  }
  return [...groups.values()].map((group) => compact(positions, group));
}

function reduce({ positions, indices }, targetTriangles) {
  const target = Math.min(indices.length, Math.max(4, Math.round(targetTriangles)) * 3);
  if (target === indices.length) return { positions, indices };
  let [out] = MeshoptSimplifier.simplify(indices, positions, 3, target, 1);
  // Noisy surfaces stall well above the target: cluster vertices instead.
  if (out.length > target * 1.3) {
    const [sloppy] = MeshoptSimplifier.simplifySloppy(indices, positions, 3, null, target, 1);
    if (sloppy.length) out = sloppy;
  }
  return compact(positions, out);
}

const centreOf = ({ positions }) => {
  const sum = [0, 0, 0];
  positions.forEach((v, i) => { sum[i % 3] += v; });
  return sum.map((v) => v / (positions.length / 3));
};
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Groups the pieces into spikes and returns the most ordinary one: the usual number of pieces, far from its neighbours.
function typicalSpike(object, { crumbs, reach }) {
  const kept = pieces(weld(object.positions, object.indices)).filter((p) => p.indices.length / 3 >= crumbs);
  const centres = kept.map(centreOf);
  const groups = [];
  const taken = new Set();
  kept.forEach((_, start) => {
    if (taken.has(start)) return;
    const group = [start];
    taken.add(start);
    for (const i of group) {
      centres.forEach((c, k) => {
        if (!taken.has(k) && distance(c, centres[i]) < reach) { taken.add(k); group.push(k); }
      });
    }
    groups.push(group);
  });
  const counts = {};
  for (const g of groups) counts[g.length] = (counts[g.length] || 0) + 1;
  const usual = Number(Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0]);
  console.log(`${object.source}: ${groups.length} groups, pieces per group: ${JSON.stringify(counts)}`);
  const middles = groups.map((g) => [0, 1, 2].map((k) => g.reduce((n, i) => n + centres[i][k], 0) / g.length));
  const room = (i) => Math.min(...middles.map((m, k) => (k === i ? Infinity : distance(m, middles[i]))));
  const candidates = groups.map((_, i) => i).filter((i) => groups[i].length === usual);
  const best = candidates.reduce((a, b) => (room(b) > room(a) ? b : a));
  return groups[best].map((i) => kept[i]);
}

// Turns the spike so that its long axis is +Y, pointing away from the virus, with its foot at the origin.
function stand({ positions, indices }) {
  const centre = centreOf({ positions });
  let axis = [...centre];
  for (let step = 0; step < 40; step++) { // power iteration for the direction of greatest spread
    const next = [0, 0, 0];
    for (let i = 0; i < positions.length; i += 3) {
      const d = [0, 1, 2].map((k) => positions[i + k] - centre[k]);
      const along = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
      for (let k = 0; k < 3; k++) next[k] += d[k] * along;
    }
    const length = Math.hypot(...next);
    axis = next.map((v) => v / length);
  }
  if (axis[0] * centre[0] + axis[1] * centre[1] + axis[2] * centre[2] < 0) axis = axis.map((v) => -v);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const side = cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  const x = side.map((v) => v / Math.hypot(...side));
  const z = cross(x, axis);
  const out = new Float32Array(positions.length);
  let foot = Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const d = [0, 1, 2].map((k) => positions[i + k] - centre[k]);
    [x, axis, z].forEach((a, k) => { out[i + k] = d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; });
    foot = Math.min(foot, out[i + 1]);
  }
  for (let i = 1; i < out.length; i += 3) out[i] -= foot;
  return { positions: out, indices };
}

function join(list) {
  const positions = new Float32Array(list.reduce((n, p) => n + p.positions.length, 0));
  const indices = new Uint32Array(list.reduce((n, p) => n + p.indices.length, 0));
  let v = 0;
  let i = 0;
  for (const piece of list) {
    positions.set(piece.positions, v);
    for (const index of piece.indices) indices[i++] = index + v / 3;
    v += piece.positions.length;
  }
  return { positions, indices };
}

// Area-weighted smooth normals.
function smoothNormals({ positions, indices }) {
  const normals = new Float32Array(positions.length);
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
    const u = [0, 1, 2].map((k) => positions[b + k] - positions[a + k]);
    const w = [0, 1, 2].map((k) => positions[c + k] - positions[a + k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) normals[v + k] += n[k];
  }
  for (let v = 0; v < normals.length; v += 3) {
    const length = Math.hypot(normals[v], normals[v + 1], normals[v + 2]);
    if (length > 0) for (let k = 0; k < 3; k++) normals[v + k] /= length;
    else normals[v + 1] = 1;
  }
  return normals;
}

// ---------- writing ----------

function writeGlb(file, meshes, source) {
  const json = {
    asset: {
      version: '2.0',
      generator: 'tools/extract-spikes.mjs',
      extras: {
        ...source.json.asset.extras,
        changes:
          'For the web game Hidden Guard: one HA spike and one NA spike cut out, simplified, turned upright and ' +
          'rescaled, normals recomputed. The rest of the model is left out.',
      },
    },
    scene: 0,
    scenes: [{ name: 'influenza-spikes', nodes: meshes.map((_, i) => i) }],
    nodes: meshes.map((m, i) => ({ name: m.name, mesh: i })),
    meshes: [],
    materials: [],
    accessors: [],
    bufferViews: [],
    buffers: [{ byteLength: 0 }],
  };
  const chunks = [];
  // All data is 4-byte types, so every view stays aligned.
  const addAccessor = (array, type, target, extra = {}) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    json.bufferViews.push({ buffer: 0, byteOffset: json.buffers[0].byteLength, byteLength: bytes.length, target });
    json.buffers[0].byteLength += bytes.length;
    chunks.push(bytes);
    json.accessors.push({
      bufferView: json.bufferViews.length - 1,
      componentType: array instanceof Float32Array ? 5126 : 5125,
      count: array.length / (type === 'VEC3' ? 3 : 1),
      type,
      ...extra,
    });
    return json.accessors.length - 1;
  };

  meshes.forEach((mesh, i) => {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    mesh.positions.forEach((v, k) => {
      min[k % 3] = Math.min(min[k % 3], v);
      max[k % 3] = Math.max(max[k % 3], v);
    });
    const original = source.json.materials[mesh.material];
    json.materials.push({
      name: mesh.name,
      doubleSided: true,
      pbrMetallicRoughness: original.pbrMetallicRoughness,
    });
    json.meshes.push({
      name: mesh.name,
      extras: { originalName: mesh.source },
      primitives: [
        {
          attributes: {
            POSITION: addAccessor(mesh.positions, 'VEC3', 34962, { min, max }),
            NORMAL: addAccessor(smoothNormals(mesh), 'VEC3', 34962),
          },
          indices: addAccessor(mesh.indices, 'SCALAR', 34963),
          material: i,
        },
      ],
    });
  });

  const pad = (buffer, byte) => Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4, byte)]);
  const chunk = (data, type) => {
    const header = Buffer.alloc(8);
    header.writeUInt32LE(data.length, 0);
    header.writeUInt32LE(type, 4);
    return Buffer.concat([header, data]);
  };
  const body = Buffer.concat([
    chunk(pad(Buffer.from(JSON.stringify(json)), 0x20), 0x4e4f534a),
    chunk(pad(Buffer.concat(chunks), 0), 0x004e4942),
  ]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + body.length, 8);
  writeFileSync(file, Buffer.concat([header, body]));
  return 12 + body.length;
}

// ---------- main ----------

await MeshoptSimplifier.ready;
const source = readGlb(SOURCE);
const objects = readObjects(source);
normalise(objects);

const meshes = objects.map((object) => {
  const spike = SPIKES[object.source];
  const parts = typicalSpike(object, spike);
  const before = parts.reduce((n, p) => n + p.indices.length / 3, 0);
  const result = stand(join(parts.map((p) => reduce(p, (p.indices.length / 3) * (spike.triangles / before)))));
  const height = result.positions.reduce((max, v, i) => (i % 3 === 1 ? Math.max(max, v) : max), 0);
  console.log(`${spike.name}: ${parts.length} pieces, ${before} -> ${result.indices.length / 3} triangles, height ${height.toFixed(3)}`);
  return { ...result, name: spike.name, source: object.source, material: object.material };
});
console.log(`${(writeGlb(OUTPUT, meshes, source) / 1e3).toFixed(1)} kB`);
