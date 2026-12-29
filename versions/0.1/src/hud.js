import * as THREE from 'three';
import { NM, SCAN_RANGE, TARGETS } from './config.js';
import { cargo, chapter, status } from './reports.js';

const $ = (id) => document.getElementById(id);
const v = new THREE.Vector3();
const set = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const nm = (units) => `${Math.round(Math.max(0, units) * NM).toLocaleString('en-US')} nm`;
const UNKNOWN = 'Unknown contact';

export class Hud {
  constructor(life) {
    this.life = life; this.open = null; this.seen = new Map();
    this.found = new Set(); this.target = null; this.msgT = 0;
    this.items = TARGETS.map((s) => {
      const label = document.createElement('button'); label.className = 'label'; label.tabIndex = -1;
      label.append(document.createElement('i'), document.createElement('span'));
      label.addEventListener('click', () => { this.setTarget(s); this.onPick?.(); });
      $('labels').append(label);
      return { s, label };
    });
    this.own = document.createElement('div'); this.own.className = 'label own'; this.own.innerHTML = '<i></i>CB1'; $('labels').append(this.own);
    this.refresh();
  }

  setTarget(s) { this.target = s; this.refresh(); }
  nameOf(s) { return this.found.has(s.id) ? s.name : UNKNOWN; }

  refresh() {
    set($('count'), `${this.found.size}/${TARGETS.length}`);
    for (const { s, label } of this.items) {
      set(label.lastChild, this.nameOf(s));
      label.classList.toggle('found', this.found.has(s.id)); label.classList.toggle('target', this.target === s);
    }
    const left = TARGETS.length - this.found.size;
    const row = (text, cls) => { const li = document.createElement('li'); li.textContent = text; li.className = cls; return li; };
    const rows = [...this.found].map((id) => row(TARGETS.find((t) => t.id === id).name, 'found'));
    if (left) rows.push(row(`${left} unknown contact${left > 1 ? 's' : ''}`, ''));
    $('log').replaceChildren(...rows);
  }

  say(who, text, time = 9) {
    $('comms').querySelector('b').textContent = who; $('comms').querySelector('p').textContent = text;
    $('comms').classList.add('on'); this.msgT = time;
  }

  /** Opens the report of a finished scan; `isNew` also ticks the kind off the list. */
  report({ id, entity }, isNew) {
    const t = TARGETS.find((x) => x.id === id), times = this.seen.get(id) || 0;
    this.seen.set(id, times + 1);
    this.open = { t, entity, chapter: chapter(entity), left: 16 };
    const el = $('report'), protein = cargo(entity);
    el.querySelector('h2').textContent = t.name;
    el.querySelector('.now').textContent = status(id, entity, this.life);
    el.querySelector('.fact').textContent = t.facts[times % t.facts.length];
    el.querySelector('.about').textContent = protein ? protein.about : '';
    el.classList.add('on');
    if (!isNew) return;
    $('comms').classList.remove('on'); this.msgT = 0;
    this.found.add(id);
    if (this.target === t) this.target = null;
    this.refresh();
    if (this.found.size === TARGETS.length) setTimeout(() => this.say('Command', 'Every kind of contact is identified. Keep watching: the cell never stops, and each scan brings a fresh report.', 12), 9500);
  }

  /** The status line keeps updating while the report is open, until its subject moves on to something else. */
  showReport(dt, sensors) {
    const o = this.open;
    if (!o) return;
    if ((o.left -= dt) <= 0) { this.open = null; $('report').classList.remove('on'); return; }
    $('report').classList.toggle('on', !sensors);
    if (chapter(o.entity) === o.chapter) set($('report').querySelector('.now'), status(o.t.id, o.entity, this.life));
  }

  project(pos, camera) {
    v.copy(pos).project(camera);
    const behind = v.z > 1;
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, behind };
  }

  update(dt, { flight, camera, input, sensors, steering, scanner }) {
    set($('speed'), Math.round(flight.speed * NM).toLocaleString('en-US'));
    $('throttle').style.transform = `scaleX(${flight.throttle})`;
    set($('thr-txt'), `${Math.round(flight.throttle * 100)}%`);
    set($('alt'), flight.surface < 1500 ? nm(flight.surface - 5) : `over ${nm(1500)}`);
    set($('warn'), flight.outside ? 'Leaving the sector. Autopilot is turning back' : flight.impact > 0.15 ? 'Collision' : '');
    if (this.msgT > 0 && (this.msgT -= dt) <= 0) $('comms').classList.remove('on');

    const cx = innerWidth / 2 + input.mx * input.radius, cy = innerHeight / 2 + input.my * input.radius;
    $('cursor').style.opacity = steering ? 1 : 0;
    $('cursor').style.transform = `translate(${cx}px,${cy}px)`;
    this.readout(scanner, cx, cy);
    // The reticle shows where the nose really points.
    const nose = this.project(v.set(0, 0, -600).applyQuaternion(flight.quat).add(flight.pos).clone(), camera);
    $('reticle').style.opacity = steering && !nose.behind ? 1 : 0;
    $('reticle').style.transform = `translate(${nose.x}px,${nose.y}px)`;

    const mk = $('marker');
    mk.style.opacity = this.target && !sensors ? 1 : 0;
    if (this.target) {
      const p = this.project(this.target.pos, camera), m = 60;
      if (p.behind) { p.x = innerWidth - p.x; p.y = innerHeight - m; }
      const x = THREE.MathUtils.clamp(p.x, m, innerWidth - m), y = THREE.MathUtils.clamp(p.y, m, innerHeight - m);
      mk.style.transform = `translate(${x}px,${y}px)`;
      set(mk.querySelector('span'), `${this.nameOf(this.target)}, ${nm(this.target.pos.distanceTo(flight.pos))}`);
    }
    this.showReport(dt, sensors);
    if (sensors) {
      for (const { s, label } of this.items) { this.place(label, s.pos, camera); label.style.visibility = s.moving && !s.live ? 'hidden' : ''; }
      this.place(this.own, flight.pos, camera);
    }
  }

  /** Scanner panel next to the cursor. */
  readout(scanner, x, y) {
    const el = $('scan'), { hit, on } = scanner;
    el.classList.toggle('on', on);
    if (!on) return;
    el.style.transform = `translate(${x}px,${y}px)`;
    const known = hit && this.found.has(hit.id), p = !hit ? 0 : !known ? scanner.progress.get(hit.id) || 0 : scanner.read ? 1 : scanner.reading;
    el.classList.toggle('known', !!known);
    set(el.querySelector('b'), !hit ? 'No contact' : known ? TARGETS.find((t) => t.id === hit.id).name : UNKNOWN);
    set(el.querySelector('span'), !hit ? `Range ${nm(SCAN_RANGE)}` : known ? nm(hit.distance) : `Analysing ${Math.round(p * 100)}%, ${nm(hit.distance)}`);
    el.querySelector('i').style.transform = `scaleX(${p})`;
  }

  place(el, pos, camera) { const p = this.project(pos, camera); el.style.transform = `translate(${p.x}px,${p.y}px)`; }
}
