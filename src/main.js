import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import cellUrl from '../assets/models/animal-cell.glb?url';
import shipUrl from '../assets/models/spaceship-cb1.glb?url';
import { MAX_SPEED, PATROL, SURFACE, SUN_COLOR, SUN_DIR, TARGETS, WORLD_CENTER, WORLD_K } from './config.js';
import { shared } from './materials.js';
import { loadTextures } from './textures.js';
import { createSky } from './sky.js';
import { createCell } from './cell.js';
import { createShipFactory } from './ship.js';
import { createDust } from './dust.js';
import { createPost } from './post.js';
import { Flight } from './flight.js';
import { CameraRig } from './camera.js';
import { Input } from './input.js';
import { Life } from './life.js';
import { Scanner } from './scanner.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';

const body = document.body, startBtn = document.getElementById('start');

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('view'), powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false; // only the static cell casts shadows
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 1, 26000);

const sun = new THREE.DirectionalLight(SUN_COLOR, 5.2);
sun.position.copy(SUN_DIR).multiplyScalar(3000 * WORLD_K).add(WORLD_CENTER);
sun.target.position.copy(WORLD_CENTER);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -1500 * WORLD_K, right: 1500 * WORLD_K, top: 1500 * WORLD_K, bottom: -1500 * WORLD_K, near: 500, far: 6000 * WORLD_K });
sun.shadow.normalBias = 5; sun.shadow.bias = -0.0006;
scene.add(sun, sun.target);

async function load() {
  const got = {}, total = 48172168; // combined size of both GLB files
  const loader = new GLTFLoader();
  const get = (url) => loader.loadAsync(url, (e) => {
    got[url] = e.loaded;
    const p = Math.min(99, Math.round(Object.values(got).reduce((a, b) => a + b, 0) / total * 100));
    startBtn.textContent = `Loading models… ${p}%`;
  });
  return Promise.all([get(cellUrl), get(shipUrl), SURFACE === 'textured' ? loadTextures() : null]);
}

function run([cellGltf, shipGltf, panoramas]) {
  const sky = createSky(renderer, scene, panoramas);
  const cell = createCell(cellGltf, scene);
  renderer.shadowMap.needsUpdate = true;
  const makeShip = createShipFactory(shipGltf);
  const player = makeShip(scene, 0x58b8ff);
  const wing = [[0, 0, 0], [-16, -3, 20], [17, 2, 22]].map((o) => ({ ship: makeShip(scene, 0xff8a30), off: new THREE.Vector3(...o) }));
  const dust = createDust(scene);
  const post = createPost(renderer, scene, camera);
  const flight = new Flight(cell);
  const life = new Life(scene, cell);
  const rig = new CameraRig(camera, cell.bvh);
  const hud = new Hud(life), sound = new Sound();
  const scanner = new Scanner(scene, cell, life, (id) => hud.found.has(id));
  // mode: 'intro' (autopilot behind the title screen) | 'fly' | 'pause'
  let mode = 'intro', time = 0, welcomed = false;

  const setMode = (m) => {
    mode = m;
    if (m !== 'fly') setSensors(false);
    body.classList.toggle('intro', m !== 'fly');
    body.classList.toggle('fly', m === 'fly');
    startBtn.textContent = welcomed ? 'Resume flight' : 'Take the controls';
    if (m !== 'fly') startBtn.focus({ preventScroll: true });
  };
  const setSensors = (on) => { rig.sensors = on; body.classList.toggle('sensors', on); body.classList.toggle('fly', mode === 'fly' && !on); };
  const reset = () => { flight.reset(); rig.snap(flight); player.resetTrails(); };

  startBtn.addEventListener('click', () => {
    startBtn.blur(); sound.start(); input.center();
    if (!welcomed) {
      welcomed = true; reset(); rig.orbit = false;
      hud.say('Command', `The cell runs itself and you are only here to watch. Hold V to scan whatever you see and read what it is doing. ${TARGETS.length} kinds of contact are still unknown.`, 13);
    }
    setMode('fly');
  });
  hud.onPick = () => { setSensors(false); input.center(); };

  const input = new Input(renderer.domElement, (code, e) => {
    if (code === 'Escape' || code === 'KeyP') { if (rig.sensors) setSensors(false); else if (mode === 'fly') setMode('pause'); else if (mode === 'pause') startBtn.click(); return; }
    if (mode !== 'fly') return;
    if (code === 'KeyM' || code === 'Tab') { e.preventDefault(); setSensors(!rig.sensors); }
    if (code === 'KeyH') body.classList.toggle('nohud');
    if (code === 'KeyR') reset();
    if (code === 'KeyI') { input.invert = !input.invert; hud.say('Controls', input.invert ? 'Vertical axis inverted.' : 'Vertical axis normal.', 2.5); }
    if (code === 'KeyN') hud.say('Sound', sound.toggle() ? 'On' : 'Off', 2);
  });

  // Title screen: autopilot along the patrol route.
  let introU = 0.03;
  flight.pos.copy(PATROL.getPointAt(introU));
  flight.quat.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), PATROL.getTangentAt(introU), new THREE.Vector3(0, 1, 0)));
  rig.snap(flight);
  const len = PATROL.getLength(), a = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), m = new THREE.Matrix4(), O = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

  function step(dt) {
    const paused = mode === 'pause';
    const sdt = paused ? 0 : dt * (rig.sensors ? 0.15 : 1);
    time += sdt; shared.uTime.value = time;

    let ctl;
    if (mode === 'intro') {
      while (PATROL.getPointAt(introU, a).distanceTo(flight.pos) < 200) introU = (introU + 0.003) % 1;
      ctl = { ...flight.steerTo(a), throttle: 0 };
    } else {
      ctl = input.read();
      if (rig.sensors) ctl.yaw = ctl.pitch = ctl.roll = 0;
    }
    flight.update(sdt, ctl);
    player.group.position.copy(flight.pos); player.group.quaternion.copy(flight.quat);
    player.model.rotation.set(flight.rate.pitch * 0.12, 0, flight.bank);

    const base = 0.32 + time * 140 / len;
    for (const w of wing) {
      const u = (base - w.off.z / len) % 1;
      PATROL.getPointAt(u, w.ship.group.position);
      PATROL.getTangentAt(u, t1); PATROL.getTangentAt((u + 0.015) % 1, t2);
      w.ship.group.quaternion.setFromRotationMatrix(m.lookAt(O, t1, UP));
      w.ship.model.rotation.z = THREE.MathUtils.clamp((t1.z * t2.x - t1.x * t2.z) * 5, -0.8, 0.8);
      w.ship.group.position.add(a.set(w.off.x, w.off.y + 28 + Math.sin(time * 0.7 + w.off.x) * 0.8, 0).applyQuaternion(w.ship.group.quaternion));
    }

    rig.update(paused ? 0 : dt, flight);
    life.update(paused ? 0 : dt, camera, innerHeight * ratio); // full speed on the map too, to watch the traffic
    sky.update(camera);
    player.update(sdt, flight.speed / MAX_SPEED, camera);
    for (const w of wing) w.ship.update(sdt, 0.8, camera);
    dust.uA.value = 1 - rig.blend;
    const flying = mode === 'fly' && !rig.sensors;
    const scan = scanner.update(sdt, flying && input.scan, input.aim, camera, flight);
    if (scan.report) { hud.report(scan.report, scan.isNew); if (scan.isNew) sound.ping(); else sound.blip(1); }
    else if (scan.tick) sound.blip(scanner.progress.get(scanner.hit?.id) || 0);
    hud.update(sdt, { flight, camera, input, sensors: rig.sensors, steering: flying, scanner });
    sound.update(flight.speed, mode !== 'fly');
  }

  let ratio = Math.min(devicePixelRatio, 1.5);
  const resize = () => {
    renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false);
    post.resize(innerWidth, innerHeight, ratio); dust.uPx.value = ratio;
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize); resize();
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'fly') setMode('pause'); });

  // If the GPU cannot keep up, first swap MSAA for FXAA, then lower the render resolution step by step.
  let cheap = false, last = performance.now(), acc = 0, frames = 0;
  const render = () => post.render(time, rig.blend);
  renderer.setAnimationLoop((now) => {
    const raw = (now - last) / 1000; last = now;
    step(Math.min(raw, 0.05)); render();
    if (raw < 0.25) { acc += raw; frames++; }
    if (acc > 2.5) { if (frames / acc < 42) {
        if (!cheap) { cheap = true; post.useCheapAA(); }
        else if (ratio > 0.6) { ratio = Math.max(0.6, ratio * 0.85); resize(); }
      }
      acc = frames = 0; }
  });

  startBtn.disabled = false; setMode('intro');
  if (import.meta.env.DEV) window.__game = { flight, rig, hud, input, step, render, renderer, scene, camera, cell, life, scanner, post, setSensors, get ratio() { return ratio; }, get mode() { return mode; } };
}

load().then(run).catch((err) => { console.error(err); startBtn.textContent = 'The game failed to load. Details are in the console (F12).'; });
