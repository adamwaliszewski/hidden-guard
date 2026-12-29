import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CELL_SCALE, MITOCHONDRIA, NUCLEUS, NUCLEUS_RADIUS, PROTEINS, TARGETS, WORLD_CENTER } from './config.js';
import { Trail } from './ship.js';

/**
 * What the cell does on its own. The player only watches: nothing here reads input.
 *
 * Each Order is one protein going through the whole pathway:
 *   copy (gene -> mRNA) -> export (to a nuclear pore, checked there) -> travel (to a ribosome) -> build -> bud
 *   -> toGolgi -> sort -> ship -> deliver, then the next order starts.
 * ATP flows all the time from the mitochondria to whatever is working.
 */
const ORDERS = 11, SITES = 28, ATP = 360;
const BEADS = 64, SPACING = 5, STRAND = BEADS * SPACING; // mRNA
const CHAIN = 18, CARGO = 6;                              // protein beads on the ribosome / in the vesicle
const VESICLE_R = 27, RIBOSOME_R = 17;
const SPEED = { copy: STRAND / 10, export: 90, travel: 150, vesicle: 150, atp: 170 };
const TIME = { check: 2.5, bud: 3, sort: 10, deliver: 5 };
const MAX_RECEPTORS = 24;

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), rnd = (a, b) => a + Math.random() * (b - a), pick = (a) => a[Math.floor(Math.random() * a.length)];
const smooth = (t) => t * t * (3 - 2 * t), clamp01 = (t) => Math.max(0, Math.min(1, t));
const p0 = V(), p1 = V(), p2 = V(), q0 = new THREE.Quaternion(), m0 = new THREE.Matrix4(), s0 = V(), col = new THREE.Color();
const MRNA = new THREE.Color(0x7fe9ff), IDLE = new THREE.Color(0x6d7f80), GOLD = new THREE.Color(0xffb54a);

export class Life {
  constructor(scene, cell) {
    this.cell = cell; this.time = 0;
    this.stats = { exported: 0, enzymes: 0, receptors: 0, copied: 0, shipped: 0, subunits: 0 };
    this.receptors = [];
    this.findPlaces();
    this.createMeshes(scene);
    this.orders = Array.from({ length: ORDERS }, (_, i) => new Order(this, i, scene));
    this.atp = Array.from({ length: ATP }, () => ({ a: V(), b: V(), c: V(), t: 0, dur: 1, pos: V(), to: '', entity: null }));
    this.atp.forEach((p) => { p.entity = { kind: 'atp', atp: p }; this.launch(p); p.t = Math.random(); });
    this.probes = [];
    this.live = Object.fromEntries(TARGETS.filter((t) => t.moving).map((t) => [t.id, { target: t, entity: null }]));
    // Start mid-story: every stage of the pathway is already occupied when the player arrives.
    this.orders.forEach((o, i) => { for (let t = 0; t < i * 11; t += 0.1) o.advance(0.1); });
  }

  geometry(name) { return this.cell.group.getObjectByName(name).geometry; }

  /** Reads the real geometry to find pores, flat spots on the ER and docking points on the membrane. */
  findPlaces() {
    // Pores: greedy clusters of the pore mesh.
    const pp = this.geometry('Icosphere002_0').attributes.position, clusters = [];
    for (let i = 0; i < pp.count; i++) {
      p0.fromBufferAttribute(pp, i);
      let c = clusters.find((k) => k.first.distanceTo(p0) < 0.2 * CELL_SCALE);
      if (!c) clusters.push(c = { first: p0.clone(), sum: V(), n: 0 });
      c.sum.add(p0); c.n++;
    }
    this.pores = clusters.map((c) => {
      const out = c.sum.divideScalar(c.n).clone().sub(NUCLEUS).normalize();
      return { pos: c.sum, out };
    }).filter((c) => c.pos.y > 0.35 * CELL_SCALE);

    // Ribosome sites: upward-facing ER vertices, spread by farthest-point sampling.
    const er = this.geometry('BezierCurve_0'), ep = er.attributes.position, en = er.attributes.normal, tops = [];
    for (let i = 0; i < ep.count; i += 5) if (Math.abs(en.getY(i)) > 0.9 && ep.getY(i) > 0.075 * CELL_SCALE) tops.push(V().fromBufferAttribute(ep, i));
    this.sites = [];
    const gap = tops.map(() => Infinity);
    for (let k = 0, i = 0; k < SITES; k++) {
      this.sites.push({ pos: tops[i].clone().addScaledVector(UP, RIBOSOME_R * 0.75), order: null, spin: Math.random() * 6 });
      tops.forEach((t, j) => { gap[j] = Math.min(gap[j], t.distanceTo(tops[i])); });
      i = gap.indexOf(Math.max(...gap));
    }
    for (const s of this.sites) { s.entity = { kind: 'ribosome', site: s }; s.ball = { c: s.pos, r: RIBOSOME_R }; this.cell.obstacles.push(s.ball); }

    // Docking points: the membrane rim on the Golgi side.
    const mg = this.geometry('Sphere_0'), mp = mg.attributes.position;
    this.golgi = TARGETS.find((t) => t.id === 'golgi').pos;
    this.lyso = TARGETS.find((t) => t.id === 'lyso').pos;
    p1.subVectors(this.golgi, WORLD_CENTER).setY(0).normalize();
    const rim = new Map(); // the rim is uneven: keep the highest vertex in every 4-degree slice
    for (let i = 0; i < mp.count; i++) {
      p0.fromBufferAttribute(mp, i);
      p2.subVectors(p0, WORLD_CENTER).setY(0).normalize();
      if (p2.dot(p1) < 0.62) continue;
      const slice = Math.round(Math.atan2(p2.z, p2.x) / 0.07);
      if (!rim.has(slice) || rim.get(slice).pos.y < p0.y) rim.set(slice, { pos: p0.clone(), out: p2.clone() });
    }
    this.docks = [...rim.values()];
    if (!this.pores.length || !this.docks.length) throw new Error('Cell model: pores or membrane rim not found');
  }

  createMeshes(scene) {
    const lit = (extra) => {
      const m = new THREE.MeshStandardMaterial({ roughness: 0.45, ...extra });
      m.onBeforeCompile = (s) => { // self-lit by their instance colour, so they read against dark hull
        s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vColor.rgb*vColor.rgb*.9;');
      };
      return m;
    };
    const pool = (geo, mat, n) => {
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false;
      for (let i = 0; i < n; i++) mesh.setColorAt(i, col.set(0xffffff));
      scene.add(mesh);
      return mesh;
    };
    this.beads = pool(new THREE.SphereGeometry(1, 12, 9), lit(), ORDERS * (BEADS + CHAIN + CARGO) + MAX_RECEPTORS);
    const big = new THREE.SphereGeometry(1, 24, 16).scale(1, 0.78, 1), small = new THREE.SphereGeometry(0.72, 24, 14).scale(1.1, 0.62, 1).translate(0.12, 0.95, 0);
    this.ribosomes = pool(mergeGeometries([big, small]), lit({ roughness: 0.6 }), SITES);
    this.shells = pool(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `varying vec3 vN,vV,vC; void main(){ vec4 w=instanceMatrix*vec4(position,1.); vN=normalize(mat3(instanceMatrix)*normal);
        vV=normalize(cameraPosition-w.xyz); vC=instanceColor; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vN,vV,vC; void main(){ float f=pow(1.-max(dot(normalize(vN),normalize(vV)),0.),2.);
        gl_FragColor=vec4(mix(vec3(.75,.7,.58),vC,.55)*(.25+f*1.5),.16+f*.75); }`,
    }), ORDERS);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ATP * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uH: { value: 900 }, uC: { value: GOLD } },
      vertexShader: `uniform float uH; varying float vA; void main(){ vec4 v=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v;
        float s=9.*uH/-v.z; vA=min(1.,s/2.2); gl_PointSize=clamp(s,2.2,46.); }`,
      fragmentShader: `uniform vec3 uC; varying float vA; void main(){ float r=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4((uC*pow(max(0.,1.-r),2.)*1.5+vec3(1.,.9,.7)*smoothstep(.35,.0,r)*1.4)*vA,1.); }`,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  /** Points between a and b at height y, going round the nucleus when it is in the way. */
  between(a, b, y) {
    const pts = [], R = NUCLEUS_RADIUS * 1.25;
    p0.subVectors(b, a).setY(0);
    const t = clamp01(p1.subVectors(NUCLEUS, a).setY(0).dot(p0) / p0.lengthSq());
    if (p1.copy(a).addScaledVector(p0, t).sub(NUCLEUS).setY(0).length() < R) {
      const a0 = Math.atan2(a.z - NUCLEUS.z, a.x - NUCLEUS.x), ra = Math.hypot(a.z - NUCLEUS.z, a.x - NUCLEUS.x);
      let d = Math.atan2(b.z - NUCLEUS.z, b.x - NUCLEUS.x) - a0; const rb = Math.hypot(b.z - NUCLEUS.z, b.x - NUCLEUS.x);
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const n = Math.max(2, Math.ceil(Math.abs(d) / 0.6));
      for (let i = 1; i < n; i++) {
        const k = i / n, r = Math.max(R, ra + (rb - ra) * k);
        pts.push(V(NUCLEUS.x + Math.cos(a0 + d * k) * r, y, NUCLEUS.z + Math.sin(a0 + d * k) * r));
      }
    } else pts.push(V((a.x + b.x) / 2, y, (a.z + b.z) / 2));
    return pts;
  }

  /** Flight path that climbs to cruising height y, crosses over and comes down. */
  route(a, b, y) {
    const above = (p) => p.clone().setY(Math.max(p.y + 40, y * 0.75));
    return new THREE.CatmullRomCurve3([a.clone(), above(a), ...this.between(a, b, y), above(b), b.clone()], false, 'centripetal');
  }

  /** Sends an ATP packet from the nearest mitochondrion to something that is working right now. */
  launch(p) {
    const jobs = [];
    for (const o of this.orders) {
      if (o.stage === 'build') jobs.push([o.site.pos, 'a ribosome that is building protein'], [o.site.pos, 'a ribosome that is building protein']);
      if (o.stage === 'copy') jobs.push([o.curve.points[0], 'the nucleus, where a gene is being copied']);
      if (o.stage === 'sort') jobs.push([this.golgi, 'the Golgi apparatus']);
      if (o.stage === 'deliver') jobs.push([o.dock.pos, 'a vesicle that is unloading its cargo']);
    }
    jobs.push([this.golgi, 'the Golgi apparatus'], [this.lyso, 'the proton pumps of a lysosome']);
    const [to, label] = pick(jobs);
    const from = MITOCHONDRIA.reduce((a, b) => (a.distanceTo(to) < b.distanceTo(to) ? a : b));
    p.a.copy(from).add(p0.set(rnd(-1, 1), 0, rnd(-1, 1)).multiplyScalar(0.12 * CELL_SCALE));
    p.c.copy(to).add(p0.randomDirection().multiplyScalar(22));
    p.b.addVectors(p.a, p.c).multiplyScalar(0.5); p.b.y += rnd(140, 420); p.b.x += rnd(-120, 120); p.b.z += rnd(-120, 120);
    p.dur = p.a.distanceTo(p.c) * 1.15 / (SPEED.atp * rnd(0.8, 1.2)); p.t = 0; p.to = label;
  }

  update(dt, camera, height) {
    this.time += dt;
    this.stats.subunits += dt * 0.7;
    for (const o of this.orders) o.advance(dt);
    this.probes.length = 0;

    const pos = this.points.geometry.attributes.position;
    this.atp.forEach((p, i) => {
      if ((p.t += dt / p.dur) >= 1) this.launch(p);
      const t = p.t, u = 1 - t;
      p.pos.set(0, 0, 0).addScaledVector(p.a, u * u).addScaledVector(p.b, 2 * u * t).addScaledVector(p.c, t * t);
      pos.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
      this.probes.push({ c: p.pos, r: 5, reach: 0.006, entity: p.entity });
    });
    pos.needsUpdate = true;
    this.points.material.uniforms.uH.value = height * camera.projectionMatrix.elements[5] / 2;

    this.sites.forEach((s, i) => {
      const o = s.order, busy = o && o.stage === 'build';
      const k = busy ? 1 + 0.05 * Math.sin(this.time * 9) : 1;
      m0.compose(s.pos, q0.setFromAxisAngle(UP, s.spin + (busy ? Math.sin(this.time * 2) * 0.25 : 0)), s0.setScalar(RIBOSOME_R * k));
      this.ribosomes.setMatrixAt(i, m0);
      this.ribosomes.setColorAt(i, busy ? col.copy(IDLE).lerp(o.color, 0.65) : col.copy(IDLE));
      this.probes.push({ c: s.pos, r: RIBOSOME_R, reach: 0.014, entity: s.entity });
    });

    this.n = 0;
    this.orders.forEach((o, i) => o.draw(i, dt, camera));
    for (const r of this.receptors) this.bead(r.pos, 9, r.color);
    for (let i = this.n; i < this.beads.count; i++) this.beads.setMatrixAt(i, m0.makeScale(0, 0, 0));
    for (const m of [this.beads, this.ribosomes, this.shells]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }

    // Map labels and course markers follow one representative of each moving kind.
    for (const l of Object.values(this.live)) {
      let e = l.entity && this.probes.find((p) => p.entity === l.entity);
      if (!e) { e = this.probes.find((p) => p.entity.kind === l.target.id && (l.target.id !== 'ribosome' || p.entity.site.order?.stage === 'build')); l.entity = e?.entity || null; }
      l.target.live = !!e;
      if (e) l.target.pos.copy(e.c);
    }
  }

  bead(pos, r, color) {
    this.beads.setMatrixAt(this.n, m0.makeScale(r, r, r).setPosition(pos));
    this.beads.setColorAt(this.n++, color);
  }

  /** Moving things along a ray. Small targets get a generous reach, and the one already held (`lock`) is easier to keep. */
  probe(ray, range, lock) {
    let best = null;
    for (const p of this.probes) {
      p0.subVectors(p.c, ray.origin);
      const along = p0.dot(ray.direction);
      if (along < 0 || along > range) continue;
      const held = lock === p.entity, reach = Math.max(p.r * 1.2, along * p.reach) * (held ? 2.5 : 1);
      if (p0.lengthSq() - along * along > reach * reach) continue;
      if (held) return { id: p.entity.kind, entity: p.entity, point: p.c.clone(), distance: along };
      if (!best || along < best.distance) best = { id: p.entity.kind, entity: p.entity, point: p.c.clone(), distance: along };
    }
    return best;
  }

  /** Names of proteins whose order is in one of the given stages. */
  at(...stages) { return this.orders.filter((o) => stages.includes(o.stage)); }
}

class Order {
  constructor(life, index, scene) {
    this.life = life; this.index = index; this.run = 0; this.color = new THREE.Color();
    this.strand = { kind: 'mrna', order: this }; this.vesicle = { kind: 'transport', order: this };
    this.pos = V(); this.ball = { c: this.pos, r: 0 }; life.cell.obstacles.push(this.ball);
    this.trail = new Trail(scene, this.color, 3.2);
    this.points = Array.from({ length: BEADS }, V0);
    this.begin();
  }

  begin() {
    const { life } = this;
    this.run++;
    this.protein = PROTEINS[(this.index + this.run) % PROTEINS.length];
    this.color.set(this.protein.color);
    const pore = this.pore = pick(life.pores);
    const exit = p0.copy(pore.pos).addScaledVector(pore.out, 200).clone();
    this.site = pick(life.sites.filter((s) => !s.order)); this.site.order = this;
    const a = Math.random() * Math.PI * 2, r = rnd(0.3, 0.62) * NUCLEUS_RADIUS;
    const start = V(NUCLEUS.x + Math.cos(a) * r, 0.03 * CELL_SCALE, NUCLEUS.z + Math.sin(a) * r);
    const inner = pore.pos.clone().addScaledVector(pore.out, -110);
    const lift = this.site.pos.clone(); lift.y += 170;
    this.curve = new THREE.CatmullRomCurve3([start, start.clone().setY(130), inner, pore.pos.clone(), exit, ...life.between(exit, lift, 250), lift, this.site.pos.clone()], false, 'centripetal');
    this.length = this.curve.getLength();
    let best = Infinity;
    for (let i = 0; i <= 200; i++) { const d = this.curve.getPointAt(i / 200, p1).distanceTo(pore.pos); if (d < best) { best = d; this.gate = i / 200 * this.length; } }
    this.head = 0; this.buildTime = 18 + this.protein.aa / 70;
    this.enter('copy');
  }

  enter(stage) { this.stage = stage; this.t = 0; }
  /** 0..1 within the current stage. */
  get done() {
    if (this.stage === 'copy') return clamp01(this.head / STRAND);
    if (this.stage === 'toGolgi' || this.stage === 'ship') return clamp01(this.t * SPEED.vesicle / this.pathLength);
    return clamp01(this.t / (this.stage === 'build' ? this.buildTime : TIME[this.stage] || 1));
  }

  fly(curve) { this.path = curve; this.pathLength = curve.getLength(); }

  advance(dt) {
    const { life } = this, { stats } = life;
    this.t += dt;
    switch (this.stage) {
      case 'copy':
        this.head += SPEED.copy * dt;
        if (this.head >= STRAND) { stats.copied++; this.enter('export'); }
        break;
      case 'export':
        this.checking = this.head >= this.gate;
        if (!this.checking) { this.head = Math.min(this.gate, this.head + SPEED.export * dt); this.t = 0; }
        else if (this.t > TIME.check) this.enter('travel');
        break;
      case 'travel':
        this.head += SPEED.travel * dt;
        if (this.head >= this.length) this.enter('build');
        break;
      case 'build': // the strand is threaded through the ribosome as it is read
        this.head = this.length + this.done * STRAND;
        if (this.done >= 1) this.enter('bud');
        break;
      case 'bud':
        if (this.done >= 1) {
          this.site.order = null;
          const from = this.site.pos.clone().addScaledVector(UP, 45);
          this.fly(life.route(from, life.golgi.clone().add(p2.set(rnd(-260, -120), 10, rnd(-330, -180))), 175 + this.index * 18));
          this.enter('toGolgi');
        }
        break;
      case 'toGolgi': if (this.done >= 1) this.enter('sort'); break;
      case 'sort':
        if (this.done >= 1) {
          stats.shipped++;
          const enzyme = this.protein.dest === 'lyso';
          this.dock = enzyme ? { pos: life.lyso.clone().add(p2.set(rnd(-60, 60), 165, rnd(-60, 60))), out: V(0, -1, 0) } : pick(life.docks);
          const from = life.golgi.clone().add(p2.set(rnd(120, 330), 10, rnd(120, 330)));
          this.fly(life.route(from, this.dock.pos.clone().addScaledVector(this.dock.out, enzyme ? 0 : -20).addScaledVector(UP, 24), 150 + this.index * 15));
          this.enter('ship');
        }
        break;
      case 'ship':
        if (this.done >= 1) {
          if (this.protein.dest === 'lyso') stats.enzymes++;
          else if (this.protein.dest === 'stay') {
            stats.receptors++;
            life.receptors.push({ pos: this.dock.pos.clone().addScaledVector(UP, 5), color: this.color.clone() });
            if (life.receptors.length > MAX_RECEPTORS) life.receptors.shift();
          } else stats.exported++;
          this.enter('deliver');
        }
        break;
      case 'deliver': if (this.done >= 1) this.begin(); break;
    }
  }

  draw(i, dt, camera) {
    const { life, stage, site } = this, T = life.time;
    // mRNA strand
    if (['copy', 'export', 'travel', 'build', 'bud'].includes(stage)) {
      const fade = stage === 'bud' ? 1 - smooth(this.done) : 1;
      for (let k = 0; k < BEADS; k++) {
        const s = this.head - k * SPACING;
        if (s < 0) continue;
        const p = this.points[k], over = s - this.length;
        this.curve.getPointAt(clamp01(s / this.length), p);
        if (over > 0) { p.y += over * 0.55; p.x += Math.sin(over * 0.03) * 50; p.z += (1 - Math.cos(over * 0.03)) * 50; }
        const w = Math.min(1, Math.abs(over) / 60) * 8;
        p.x += Math.sin(s * 0.035 + T * 1.7) * w; p.y += Math.sin(s * 0.05 + T * 1.3 + 2) * w * 0.7; p.z += Math.cos(s * 0.04 + T * 1.5) * w;
        life.bead(p, (k % 8 ? 3 : 4.6) * fade, k % 8 ? MRNA : this.color);
        if (k % 4 === 0) life.probes.push({ c: p, r: 10, reach: 0.014, entity: this.strand });
      }
    }
    // growing protein chain, then the vesicle that carries it
    const flying = stage === 'toGolgi' || stage === 'ship', unloading = stage === 'deliver';
    if (stage === 'build') {
      const n = this.done * CHAIN;
      for (let k = 0; k < n; k++) {
        const a = k * 0.75 + T * 0.4, r = 25 + Math.sin(k * 1.9) * 5;
        life.bead(p1.copy(site.pos).add(p2.set(Math.cos(a) * r, 4 + k * 1.7, Math.sin(a) * r)), 5 * Math.min(1, n - k), this.color);
      }
    }
    let r = 0;
    if (stage === 'bud') { r = VESICLE_R * smooth(this.done); this.pos.copy(site.pos).addScaledVector(UP, 45 * smooth(this.done)); }
    if (flying) { r = VESICLE_R; this.path.getPointAt(this.done, this.pos); }
    if (flying && this.done > 0.94 && stage === 'toGolgi') r *= (1 - this.done) / 0.06;
    if (stage === 'ship' && this.done < 0.06) r *= this.done / 0.06;
    if (unloading) r = VESICLE_R * (1 - smooth(clamp01(this.t / 1.6)));
    if (r > 0.5) {
      for (let k = 0; k < CARGO; k++) {
        const a = k * 2.4 + T * 0.5, h = (k / (CARGO - 1) - 0.5) * 1.1;
        life.bead(p1.set(Math.cos(a) * 0.5, h, Math.sin(a) * 0.5).multiplyScalar(r).add(this.pos), r * 0.24, this.color);
      }
      life.probes.push({ c: this.pos, r: Math.max(r, 12), reach: 0.016, entity: this.vesicle });
    }
    if (unloading && this.protein.dest !== 'stay') { // proteins spill out of the cell, or into the lysosome
      const k = this.done, spread = this.protein.dest === 'lyso' ? 45 : 130;
      for (let j = 0; j < CARGO + 4; j++) {
        p1.set(Math.sin(j * 2.4), Math.sin(j * 4.1) * 0.6, Math.cos(j * 2.4)).multiplyScalar(spread * k).add(this.pos);
        p1.addScaledVector(this.dock.out, (this.protein.dest === 'lyso' ? 110 : 330) * smooth(k));
        life.bead(p1, 6 * (1 - k * k), this.color);
      }
    }
    this.ball.r = r > 5 ? r : 0;
    life.shells.setMatrixAt(i, m0.makeScale(r, r, r).setPosition(this.pos)); life.shells.setColorAt(i, this.color);
    if (!flying) this.trail.clear(); else if (dt > 0) this.trail.update(dt, this.pos, 0.75, camera);
  }
}
function V0() { return new THREE.Vector3(); }
