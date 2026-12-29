import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { cytosolMaterial } from './materials.js';
import { surface as hull } from './surface-hull.js';
import { surface as textured } from './surface-textured.js';
import { surface as tissue } from './surface-tissue.js';
import { CELL_SCALE, MARKED_VESICLE, PATROL, SURFACE, TARGETS, WORLD_CENTER, WORLD_K } from './config.js';

const CENTRIOLES = TARGETS.find((t) => t.id === 'centriole').pos;

// GLB mesh name (as sanitised by GLTFLoader) -> what the scanner calls it.
const PARTS = {
  Sphere_0: 'membrane',
  Icosphere_0: 'envelope',
  Icosphere002_0: 'pore',
  Roundcube_0: 'chromatin',
  Roundcube001_0: 'nucleolus',
  BezierCurve_0: 'er',
  BezierCurve002_0: 'golgi',
  Sphere002_0: 'mito',
  Sphere005_0: 'mito', // cristae
  // one mesh holds both the centrioles and the lysosomes
  Roundcube000_0: (p) => (Math.hypot(p.x - CENTRIOLES.x, p.z - CENTRIOLES.z) < 0.75 * CELL_SCALE ? 'centriole' : 'lyso'),
};
const surface = { hull, textured, tissue }[SURFACE];
const CYTOSOL = 'Sphere001_0';

function bake(mesh) {
  const g = mesh.geometry.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.applyMatrix4(mesh.matrixWorld);
  return g;
}

/** Pore clusters are scattered over the envelope: point the map marker at the westernmost one. */
function markPore(geo) {
  const p = geo.attributes.position; let best = 0;
  for (let i = 1; i < p.count; i++) if (p.getX(i) < p.getX(best)) best = i;
  TARGETS.find((t) => t.id === 'pore').pos.fromBufferAttribute(p, best);
}

export function createCell(gltf, scene) {
  const root = gltf.scene;
  root.scale.setScalar(CELL_SCALE);
  root.updateMatrixWorld(true);

  const group = new THREE.Group(), solids = [], ranges = [];
  let vertices = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const geo = bake(o);
    let mesh;
    if (o.name === CYTOSOL) {
      mesh = new THREE.Mesh(geo, cytosolMaterial());
    } else {
      const target = PARTS[o.name];
      if (!target) throw new Error(`Unknown mesh in the cell model: ${o.name}`);
      mesh = new THREE.Mesh(geo, surface(o.name));
      mesh.castShadow = mesh.receiveShadow = true;
      solids.push(geo);
      vertices += geo.attributes.position.count;
      ranges.push({ end: vertices, target });
      if (target === 'pore') markPore(geo);
    }
    mesh.name = o.name;
    group.add(mesh);
  });
  scene.add(group);

  const merged = mergeGeometries(solids.map((g) => { const c = g.clone(); c.deleteAttribute('normal'); return c; }));
  // Depth-only pass: the expensive surface shader then runs for visible pixels only.
  const depth = new THREE.Mesh(merged.clone(), new THREE.MeshBasicMaterial({
    colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  }));
  depth.renderOrder = -1;
  scene.add(depth);

  const bvh = new MeshBVH(merged), vesicles = createVesicles(scene), oc = new THREE.Vector3();

  /** First structure along a ray: { id, point, distance } or null. */
  function probe(ray, range) {
    let best = null;
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, range);
    if (hit) {
      // The BVH reorders triangles but not vertices, so the vertex index still tells which mesh was hit.
      const { target } = ranges.find((r) => hit.face.a < r.end);
      best = { id: typeof target === 'function' ? target(hit.point) : target, point: hit.point.clone(), distance: hit.distance };
    }
    for (const s of vesicles) {
      oc.subVectors(s.c, ray.origin);
      const along = oc.dot(ray.direction), h = s.r * s.r - (oc.lengthSq() - along * along);
      if (h < 0) continue;
      const d = along - Math.sqrt(h);
      if (d > 0 && d < (best ? best.distance : range)) best = { id: 'vesicle', point: ray.at(d, new THREE.Vector3()), distance: d };
    }
    return best;
  }
  // Everything round the ship can bump into; life.js adds its moving objects here.
  return { group, bvh, obstacles: [...vesicles], probe };
}

/** A belt of free vesicles around the cell: scale and a sense of speed. */
function createVesicles(scene) {
  let geo = new THREE.IcosahedronGeometry(1, 11);
  geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
  geo = mergeVertices(geo);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(1 + 0.035 * Math.sin(v.x * 3.1 + v.y * 2) + 0.03 * Math.sin(v.z * 4.3 - v.x * 2.2));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();

  const spheres = [MARKED_VESICLE], path = PATROL.getSpacedPoints(300);
  while (spheres.length < 210) {
    const a = Math.random() * Math.PI * 2, r = (1450 + Math.pow(Math.random(), 1.6) * 1100) * WORLD_K;
    const c = new THREE.Vector3(Math.cos(a) * r, (Math.random() - 0.55) * 1300, Math.sin(a) * r).add(WORLD_CENTER);
    const s = 18 + Math.pow(Math.random(), 4) * 190;
    if (path.some((q) => q.distanceTo(c) < s + 45)) continue;
    spheres.push({ c, r: s });
  }
  const mesh = new THREE.InstancedMesh(geo, surface('vesicle'), spheres.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  spheres.forEach((s, i) => mesh.setMatrixAt(i, m.compose(s.c, q.setFromEuler(e.set(Math.random() * 6, Math.random() * 6, 0)), v.setScalar(s.r))));
  mesh.frustumCulled = false;
  scene.add(mesh);
  return spheres;
}
