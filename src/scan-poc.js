/**
 * Mission 1 test, separate from the flight (open /scan-poc.html on the dev server).
 * The sample starts as a faint shadow. The player paints it with a laser: the grid follows the pointer over the surface
 * and resolves what it touches. Turning the sample brings up the parts that are still hidden.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createScope, GRID, noise, PROJECTOR, ScanEffects, ScanSound } from './scan-fx.js';
import { buildVirus, LIFT, surfaceMap } from './virus.js';
import spikesUrl from '../assets/models/influenza-spikes.glb?url';

const GOAL = 0.95; // share of the surface to paint; shown to the player as 100%, because the last specks are hard to find
const BRUSH = 0.255, DOSE = 8; // half the side of the laser grid; how much of a place is resolved per second under it
const SPLIT_TIME = 5, ZOOM_TIME = 16, ZOOM = 0.46; // slow camera move towards the fragments: seconds, and the distance left at its end
const FILM_Z = -1.35; // the film behind the sample
const MAP_W = 128, MAP_H = 96; // what has been painted, laid out by `spot` (virus.js)
const HA_TINT = '#b7a19d', NA_TINT = '#9299a8', ENVELOPE_TINT = '#8f8a82'; // washed out, like a faintly coloured micrograph
const NM_PER_UNIT = 129; // so that the rod is about 134 nm thick with its spikes

const TEXT = {
  pl: {
    mission: 'Misja 1', title: 'Poznaj wirusa grypy', whatLabel: 'Zadanie', whyLabel: 'Po co',
    what: 'Zeskanuj laserem całą powierzchnię wirusa i odtwórz jego kształt.',
    why: 'Skaner drona nie zna jeszcze grypy. Bez wzorca nie rozpozna jej w organizmie.',
    howMouse: 'Lewy przycisk myszy: laser. Prawy: obrót.', howTouch: 'Jeden palec: laser. Dwa palce: obrót.', begin: 'Rozpocznij misję',
    start: 'Prowadź laser po powierzchni wirusa.',
    more: 'Obróć próbkę i zeskanuj pozostałe strony.',
    done: 'Wzorzec gotowy. Skaner rozpozna grypę po tych kolcach.',
    vaccine: 'Szczepionka zawiera głównie takie fragmenty, nie działającego wirusa.',
    retry: 'Od nowa', loading: 'Wczytywanie…', error: 'Nie udało się wczytać modelu.',
    coverage: (p) => `Wzorzec: ${p}%`, note: 'To model. Prawdziwe wirusy grypy różnią się kształtem, niektóre są długie jak nitki.', other: 'EN', soundOn: 'Dźwięk: tak', soundOff: 'Dźwięk: nie',
  },
  en: {
    mission: 'Mission 1', title: 'Learn the flu virus', whatLabel: 'Task', whyLabel: 'Why',
    what: 'Scan the whole surface of the virus with a laser and rebuild its shape.',
    why: 'The drone\'s scanner does not know flu yet. Without a pattern it cannot spot it in the body.',
    howMouse: 'Left mouse button: laser. Right button: turn.', howTouch: 'One finger: laser. Two fingers: turn.', begin: 'Start mission',
    start: 'Guide the laser over the surface of the virus.',
    more: 'Turn the sample and scan the other sides.',
    done: 'Pattern ready. The scanner will know flu by these spikes.',
    vaccine: 'The vaccine holds mostly fragments like these, not a working virus.',
    retry: 'Start again', loading: 'Loading…', error: 'The model could not be loaded.',
    coverage: (p) => `Pattern: ${p}%`, note: 'This is a model. Real flu viruses vary in shape; some are long threads.', other: 'PL', soundOn: 'Sound: on', soundOff: 'Sound: off',
  },
};

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);
const sample = new THREE.Group();
scene.add(sample);
renderer.toneMapping = THREE.NeutralToneMapping;
const post = createScope(renderer, scene, camera), effects = new ScanEffects(scene), sound = new ScanSound();
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Painted map: red = how far a place is resolved, green = how recently the laser touched it.
const dose = new Float32Array(MAP_W * MAP_H), fresh = new Float32Array(MAP_W * MAP_H), pixels = new Uint8Array(MAP_W * MAP_H * 2);
const painted = new THREE.DataTexture(pixels, MAP_W, MAP_H, THREE.RGFormat);
painted.minFilter = painted.magFilter = THREE.LinearFilter; painted.wrapT = THREE.RepeatWrapping; painted.unpackAlignment = 1; painted.needsUpdate = true;
const places = surfaceMap(MAP_W, MAP_H, LIFT);

const uniforms = {
  uPaint: { value: painted }, uUp: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3() }, uView: { value: new THREE.Vector3() }, // axes in the sample's own space
  uSpot: { value: new THREE.Vector3(9, 9, 9) }, uBeam: { value: 0 }, // the laser grid: where it touches the sample, and its strength
  uSplit: { value: 0 }, uFill: { value: 0 }, uLife: { value: 0 }, uT: effects.time, uNoise: noise,
};

const COMMON = /* glsl */`
  precision highp sampler3D;
  varying vec3 vP,vN,vNv,vV; varying float vAlong,vSeen,vFresh;
  uniform vec3 uUp,uRight,uView,uSpot; uniform float uBeam,uSplit,uFill,uSpike,uT,uLife;`;

const VERTEX = /* glsl */`${COMMON}
  attribute vec3 centre,outward; attribute vec2 spot; attribute float along; uniform sampler2D uPaint;
  void main(){
    vAlong=along; vP=position; vN=outward;
    vec2 paint=texture2D(uPaint,spot).rg; vSeen=paint.r; vFresh=paint.g; // a spike is resolved as a whole
    vec3 p=position, root=mix(position,centre,uSpike);
    // Slow breathing, and a wave that runs through the spikes like wind through grass.
    p+=outward*.007*uLife*sin(uT*1.1+dot(root,vec3(4.,3.,1.)));
    p+=uSpike*along*along*(.006+.012*uLife)*sin(uT*1.7+centre.yzx*6.+vec3(0.,2.,4.));
    // Spikes twitch as the laser passes them.
    p+=uSpike*(p-centre+outward*.06)*vFresh*(.24+.10*sin(uT*31.+centre.x*40.));
    p+=uSpike*uSplit*(centre*.15+outward*.12+.16*sin(centre.yzx*37.)+.025*sin(uT*.5+centre.zxy*20.));
    vec4 v=modelViewMatrix*vec4(p,1.); vNv=normalMatrix*normal; vV=-v.xyz; gl_Position=projectionMatrix*v;
  }`;

/** Red laser light on this point of the sample. */
const LASER = /* glsl */`${GRID}
  float underSpot(){ vec2 d=vec2(dot(vP-uSpot,uRight),dot(vP-uSpot,uUp)); return smoothstep(.262,.256,max(abs(d.x),abs(d.y)))*smoothstep(.74,.62,distance(vP,uSpot))*uBeam; }
  float laser(){
    vec2 d=vec2(dot(vP-uSpot,uRight),dot(vP-uSpot,uUp));
    return laserSpot(d)*smoothstep(.74,.62,distance(vP,uSpot))*uBeam*smoothstep(0.,.25,dot(vN,uView));
  }`;

function surface(tint, spike) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: true,
    uniforms: { ...uniforms, uTint: { value: new THREE.Color(tint) }, uSpike: { value: spike ? 1 : 0 } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */`${COMMON} uniform vec3 uTint; uniform sampler3D uNoise; ${LASER}
      float hash(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      void main(){
        float seen=max(vSeen,uFill); // the last specks fade in once the pattern is complete
        // Grain is tied to the sample, so the picture settles out of noise instead of flickering.
        float g=hash(floor(vP*170.));
        if(seen<=g*.98+.01 || (1.-uSpike)*uSplit>g) discard;
        // Fine relief at two sizes.
        float coarse=texture(uNoise,vP*.42).r, fine=texture(uNoise,vP*1.7+.3).r, relief=coarse*.65+fine*.35;
        vec3 v=normalize(vV), nv=normalize(vNv); if(dot(nv,v)<0.) nv=-nv;
        vec3 px=dFdx(-vV), py=dFdy(-vV), across=cross(py,nv), down=cross(nv,px); float det=dot(px,across);
        vec3 slope=sign(det)*(dFdx(relief)*across+dFdy(relief)*down);
        nv=normalize(abs(det)*nv-slope*mix(.022,.016,uSpike));
        // Electron microscope light: no colour, no hard shadow, edges brighter than faces, hollows dark.
        float facing=clamp(dot(nv,v),0.,1.), edge=pow(1.-facing,1.7), side=.5+.5*dot(nv,normalize(vec3(-.6,.65,.35)));
        float c=.05+.40*side*side*side+.58*edge;
        c*=mix(.62+.5*relief,mix(.16,1.12,smoothstep(0.,.85,vAlong))*(.85+.3*relief),uSpike);
        c*=1.+.22*uLife*sin(uT*1.3-dot(vP,vec3(5.,4.,2.)))*mix(.4,vAlong,uSpike)+vFresh*.16;
        c*=1.-.6*underSpot(); // darker under the grid, so that its lines stand out
        c*=1.-(1.-uSpike)*uLife*.72*smoothstep(.35,.95,facing); // the envelope turns translucent and shows the genes
        vec3 col=mix(vec3(c)*vec3(1.,.985,.955),uTint*c*1.75,.42);
        col+=vec3(.34,.03,.02)*vFresh*vFresh*mix(.3,vAlong,uSpike)*(1.-underSpot()); // cooling down after the laser
        float beam=laser();
        gl_FragColor=vec4(col*(1.-.75*min(1.,beam))+vec3(2.1,.045,.03)*beam,1.);
      }`,
  });
}

/** The unresolved sample: a soft projection. */
const shadow = (spike) => new THREE.ShaderMaterial({
  side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { ...uniforms, uSpike: { value: spike ? 1 : 0 } },
  vertexShader: VERTEX,
  fragmentShader: /* glsl */`${COMMON} ${LASER}
    void main(){
      gl_FragColor=vec4((vec3(.0095+.004*smoothstep(-.1,.3,dot(vN,uView)))+vec3(.55,.012,.008)*laser()*${spike ? '.55' : '1.'})*(1.-uSplit),1.);
    }`,
});

/** Dark body of the unresolved sample, so that the grid on the film does not show through it. */
const bodyMaterial = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { ...uniforms, uSpike: { value: 0 } }, vertexShader: VERTEX,
  fragmentShader: 'uniform float uSplit; void main(){ gl_FragColor=vec4(vec3(.012),.94*(1.-uSplit)); }',
});

/** Gene segments show faintly through the envelope. When it dissolves they are bare for a moment, then fade as well. */
const geneMaterial = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { ...uniforms, uSpike: { value: 0 } },
  vertexShader: /* glsl */`varying vec3 vP,vNv,vV; uniform float uT;
    void main(){ vP=position; vec3 p=position+.012*sin(uT*.6+position.zxy*7.+vec3(0.,2.,4.));
      vec4 v=modelViewMatrix*vec4(p,1.); vNv=normalMatrix*normal; vV=-v.xyz; gl_Position=projectionMatrix*v; }`,
  fragmentShader: /* glsl */`precision highp sampler3D; varying vec3 vP,vNv,vV; uniform sampler3D uNoise; uniform float uT,uLife,uSplit;
    void main(){ float f=abs(dot(normalize(vNv),normalize(vV))), n=texture(uNoise,vP*.9).r, w=.5+.5*sin(vP.x*5.-uT*.9);
      gl_FragColor=vec4(vec3(1.,.95,.88)*f*f*(.45+.9*n)*(.05+uLife*(.11+.08*w)+.16*smoothstep(0.,.3,uSplit))*(1.-smoothstep(.5,.95,uSplit)),1.); }`,
});

// brief -> scan -> vaccine (the virus comes apart; its message and button follow when it has)
let lang = 'pl', message = 'start', state = 'loading', coverage = 0, split = 0, zoom = 0, distance = 5.2, previous = 0, beam = 0, kick = 0, ticks = 0, onVirus = false, hull = null;
const spin = new THREE.Vector2(), turn = new THREE.Quaternion(), axis = new THREE.Vector3(), inverse = new THREE.Quaternion();
const start = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, -0.45, innerWidth < innerHeight ? 1.2 : 0.3));
let touch = matchMedia('(pointer: coarse)').matches;

function paint() {
  const t = TEXT[lang], apart = message === 'vaccine';
  document.documentElement.lang = lang;
  document.body.classList.toggle('brief', state === 'loading' || state === 'brief');
  document.body.classList.toggle('close', state === 'vaccine');
  for (const id of ['title', 'what', 'why', 'whatLabel', 'whyLabel']) $(id).textContent = t[id];
  $('how').textContent = $('hint').textContent = touch ? t.howTouch : t.howMouse;
  $('mission').textContent = t.mission; $('objective').textContent = `${t.mission}: ${t.title}`;
  $('begin').textContent = state === 'loading' ? t.loading : t.begin; $('begin').disabled = state === 'loading';
  $('message').textContent = t[message];
  $('note').textContent = t.note; $('lang').textContent = t.other; $('sound').textContent = sound.muted ? t.soundOff : t.soundOn;
  $('next').textContent = t.retry;
  $('scale').style.opacity = state === 'vaccine' ? 0 : ''; // the camera moves, so the bar would be wrong
  $('next').hidden = !apart; $('hint').hidden = apart; $('hint').style.visibility = state === 'vaccine' ? 'hidden' : ''; $('meter').hidden = $('coverage').hidden = apart;
  progress();
}

function progress() {
  $('coverage').textContent = TEXT[lang].coverage(Math.floor(coverage * 100));
  document.querySelector('#meter i').style.transform = `scaleX(${coverage})`;
}

function reset(to = 'scan') {
  coverage = split = zoom = ticks = 0; state = to; message = 'start';
  dose.fill(0); fresh.fill(0); uniforms.uSplit.value = uniforms.uFill.value = uniforms.uLife.value = 0;
  sample.scale.setScalar(1); sample.quaternion.copy(start()); spin.set(0, 0);
  paint();
}

function begin() { if (state !== 'brief') return; sound.start(); state = 'scan'; paint(); document.activeElement?.blur(); }

function next() {
  if (message === 'vaccine') { reset(); document.activeElement?.blur(); }
}

const caster = new THREE.Raycaster(), screen = new THREE.Vector2(), hit = new THREE.Vector3(), place = new THREE.Vector3();
/** What the pointer touches: sets `hit` in world space, on the virus or on the film behind it. Returns whether it is the virus. */
function aim(x, y) {
  caster.setFromCamera(screen.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), camera);
  const found = caster.intersectObject(hull, false)[0];
  if (found) hit.copy(found.point);
  else hit.copy(caster.ray.direction).multiplyScalar((effects.film.position.z - camera.position.z) / caster.ray.direction.z).add(camera.position);
  return !!found;
}

/** Resolves the places under the laser grid, whose middle touches the sample at `at` (in its own space). */
function burn(at, amount) {
  const { uRight: { value: r }, uUp: { value: u }, uView: { value: v } } = uniforms, { positions: p, outwards: n } = places;
  for (let i = 0, k = 0; i < dose.length; i++, k += 3) {
    const x = p[k] - at.x, y = p[k + 1] - at.y, z = p[k + 2] - at.z;
    if (x * x + y * y + z * z > 0.41) continue;
    const far = Math.max(Math.abs(x * r.x + y * r.y + z * r.z), Math.abs(x * u.x + y * u.y + z * u.z));
    if (far > BRUSH || n[k] * v.x + n[k + 1] * v.y + n[k + 2] * v.z < 0.05) continue;
    if (dose[i] < 1) fresh[i] = 1;
    dose[i] = Math.min(1, dose[i] + amount * Math.min(1, (BRUSH - far) / 0.05 + 0.25));
  }
}

function finish() {
  coverage = 1; state = 'vaccine'; message = 'done'; pointer.mode = pointer.mode && 'rest'; // a stroke in progress must not turn into a turn
  sound.snap(); sound.done(); kick = calm ? 0 : 1;
  paint();
}

/** While the virus comes apart the camera drifts in on a slight arc. `t` runs from 0 to 1. */
function placeCamera(t) {
  const k = t * t * (3 - 2 * t), arc = Math.sin(k * Math.PI / 2);
  camera.position.set(0.55 * arc, 0.22 * arc, distance * (1 - (1 - ZOOM) * k));
  camera.lookAt(0.16 * k, 0.05 * k, 0);
  effects.film.position.z = FILM_Z + camera.position.z - distance; // the film keeps its distance, so its grain does not grow
}

function rotate(x, y) {
  turn.setFromAxisAngle(axis.set(0, 1, 0), x); sample.quaternion.premultiply(turn);
  turn.setFromAxisAngle(axis.set(1, 0, 0), y); sample.quaternion.premultiply(turn).normalize();
}

const fading = []; // everything but the spikes; not drawn once the virus has come apart
const keys = new Set();
const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
const pointer = { mode: null, x: 0, y: 0, fromX: 0, fromY: 0, since: 0, over: false }; // mode: null | 'laser' | 'turn'

function laser(dt) {
  const u = uniforms, on = state === 'scan' && pointer.mode === 'laser' && performance.now() > pointer.since;
  const key = state === 'scan' && keys.has('Space'), lit = on || key;
  let target = lit ? 1 : 0, touching = false;
  if (key && !on) { pointer.x = pointer.fromX = innerWidth / 2; pointer.y = pointer.fromY = innerHeight * 0.45; }
  if (state === 'scan' && (lit || (pointer.over && !pointer.mode))) {
    if (!lit) target = 0.3; // the grid waits under the mouse
    // Fast strokes are painted in small steps, so that they leave no gaps.
    const steps = lit ? THREE.MathUtils.clamp(Math.ceil(Math.hypot(pointer.x - pointer.fromX, pointer.y - pointer.fromY) / (innerHeight * 0.03)), 1, 10) : 1;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      touching = aim(pointer.fromX + (pointer.x - pointer.fromX) * k, pointer.fromY + (pointer.y - pointer.fromY) * k);
      if (touching && lit) burn(sample.worldToLocal(place.copy(hit)), dt / steps * DOSE);
    }
    pointer.fromX = pointer.x; pointer.fromY = pointer.y;
    effects.spot.value.set(hit.dot(PROJECTOR.x), hit.dot(PROJECTOR.y));
    onVirus = touching;
    if (touching) sample.worldToLocal(u.uSpot.value.copy(hit)); else u.uSpot.value.set(9, 9, 9);
  }
  beam = ease(beam, target, target ? 30 : 14, dt);
  u.uBeam.value = beam * (lit && !calm ? 0.93 + 0.07 * Math.sin(effects.time.value * 45) : 1);
  effects.beam.value = onVirus ? 0 : u.uBeam.value; // on the film only beside the virus: no second grid behind it
  sound.laser(lit, touching, coverage);

  const cool = Math.exp(-3 * dt); let done = 0;
  for (let i = 0; i < dose.length; i++) {
    if (dose[i] > 0.6) done++;
    pixels[i * 2] = dose[i] * 255; pixels[i * 2 + 1] = (fresh[i] *= cool) * 255;
  }
  painted.needsUpdate = true;
  if (state !== 'scan') return;
  const share = Math.min(1, done / dose.length / GOAL);
  if (share !== coverage) { coverage = share; progress(); }
  if (coverage * 40 > ticks) { ticks = Math.floor(coverage * 40) + 1; sound.tick(coverage); }
  if (message === 'start' && coverage > 0.22) { message = 'more'; paint(); }
  if (coverage === 1) finish();
}

function update(dt) {
  const u = uniforms, idle = effects.time.value;
  if (state === 'loading') return;
  if (state !== 'brief' && pointer.mode !== 'turn') {
    const kx = keys.has('ArrowRight') - keys.has('ArrowLeft'), ky = keys.has('ArrowDown') - keys.has('ArrowUp');
    if (kx || ky) spin.set(kx * 1.6, ky * 1.6);
    rotate(spin.x * dt, spin.y * dt);
    spin.multiplyScalar(Math.exp(-4 * dt));
  }
  if (pointer.mode !== 'turn' && (state === 'brief' || state === 'vaccine')) rotate((state === 'vaccine' ? 0.12 - 0.06 * zoom : 0.12) * dt, 0);
  sample.updateMatrixWorld();
  inverse.copy(sample.quaternion).invert();
  u.uView.value.set(0, 0, 1).applyQuaternion(inverse); u.uUp.value.copy(PROJECTOR.y).applyQuaternion(inverse); u.uRight.value.copy(PROJECTOR.x).applyQuaternion(inverse);
  laser(dt);
  kick = ease(kick, 0, 5, dt);
  u.uLife.value = ease(u.uLife.value, state === 'vaccine' ? 1 : coverage * 0.6, 1.6, dt);
  if (state === 'vaccine') { split = Math.min(1, split + dt / SPLIT_TIME); u.uSplit.value = split * split * (3 - 2 * split); }
  if (state === 'vaccine') u.uFill.value = Math.min(1, u.uFill.value + dt / 0.6);
  if (split === 1 && message === 'done') { message = 'vaccine'; paint(); }
  zoom = state === 'vaccine' && !calm ? Math.min(1, zoom + dt / ZOOM_TIME) : 0;
  placeCamera(zoom);
  for (const mesh of fading) mesh.visible = split < 1;
  sample.scale.setScalar((1 - 0.22 * u.uSplit.value) * (1 + 0.035 * kick));
  effects.update(dt);
}

// Mouse: left button = laser, right = turn. Touch: one finger = laser, two = turn. Once nothing is left to scan, everything turns.
const fingers = new Map();
let grip = null; // middle and angle of two fingers, or the position of the mouse, at the last event
const canScan = () => state === 'scan';
function stop() { pointer.mode = null; }

function hold(mode, x, y, delay = 0) {
  if (mode === 'laser' && !canScan()) mode = 'turn';
  if (pointer.mode === mode) return;
  pointer.mode = mode; grip = null; spin.set(0, 0);
  if (mode === 'laser') { pointer.x = pointer.fromX = x; pointer.y = pointer.fromY = y; pointer.since = performance.now() + delay; }
}

function drag(x, y, time, angle = 0) {
  if (grip) {
    const k = 4 / Math.min(innerWidth, innerHeight), dx = (x - grip.x) * k, dy = (y - grip.y) * k, dt = Math.max(0.008, (time - grip.time) / 1000);
    let twist = angle - grip.angle; if (Math.abs(twist) > Math.PI) twist -= Math.sign(twist) * Math.PI * 2;
    rotate(dx, dy); turn.setFromAxisAngle(axis.set(0, 0, 1), -twist); sample.quaternion.premultiply(turn).normalize();
    spin.lerp(place.set(dx / dt, dy / dt, 0), 0.5).clampLength(0, 5);
  }
  grip = { x, y, angle, time };
}

function pinch(time) {
  const [a, b] = [...fingers.values()];
  drag((a.x + b.x) / 2, (a.y + b.y) / 2, time, Math.atan2(b.y - a.y, b.x - a.x));
}

canvas.addEventListener('pointerdown', (e) => {
  if (state === 'brief' || state === 'loading') return;
  e.preventDefault(); canvas.setPointerCapture(e.pointerId); sound.start();
  const isTouch = e.pointerType === 'touch';
  if (isTouch !== touch) { touch = isTouch; paint(); }
  if (!isTouch) { pointer.over = true; hold(e.button === 0 ? 'laser' : 'turn', e.clientX, e.clientY); if (pointer.mode === 'turn') drag(e.clientX, e.clientY, e.timeStamp); return; }
  pointer.over = false; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (fingers.size === 1) { hold('laser', e.clientX, e.clientY, 80); if (pointer.mode === 'turn') drag(e.clientX, e.clientY, e.timeStamp); } // the delay leaves time for the second finger
  else if (fingers.size === 2) { hold('turn'); grip = null; pinch(e.timeStamp); }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') {
    const finger = fingers.get(e.pointerId); if (!finger) return;
    finger.x = e.clientX; finger.y = e.clientY;
    if (fingers.size === 2 && pointer.mode === 'turn') return pinch(e.timeStamp);
    if (fingers.size > 1) return;
  } else {
    pointer.over = true;
    if (e.buttons && pointer.mode !== 'rest') hold(e.buttons & 6 ? 'turn' : 'laser', e.clientX, e.clientY);
  }
  if (pointer.mode === 'turn') drag(e.clientX, e.clientY, e.timeStamp);
  else if (pointer.mode === 'laser') { pointer.x = e.clientX; pointer.y = e.clientY; } else { pointer.x = pointer.fromX = e.clientX; pointer.y = pointer.fromY = e.clientY; }
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => {
  if (e.pointerType === 'touch') {
    if (!fingers.delete(e.pointerId)) return;
    if (fingers.size) { grip = null; if (pointer.mode === 'turn' && fingers.size === 1) pointer.mode = 'rest'; return; } // the last finger of a turn does not fire the laser
  }
  if (pointer.mode === 'turn' && grip && e.timeStamp - grip.time > 80) spin.set(0, 0); // held still before letting go
  stop(); grip = null;
});
canvas.addEventListener('pointerleave', () => { pointer.over = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault()); // page zoom in Safari
addEventListener('keydown', (e) => {
  if (e.key.startsWith('Arrow')) { keys.add(e.key); e.preventDefault(); }
  if (e.code === 'Space' && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); if (state === 'brief') begin(); else if (canScan()) { sound.start(); keys.add('Space'); } else if (!e.repeat) next(); }
});
addEventListener('keyup', (e) => { keys.delete(e.key); if (e.code === 'Space') keys.delete('Space'); });
addEventListener('blur', () => { keys.clear(); fingers.clear(); stop(); });
$('begin').addEventListener('click', begin);
$('next').addEventListener('click', next);
$('lang').addEventListener('click', () => { lang = lang === 'pl' ? 'en' : 'pl'; paint(); });
$('sound').addEventListener('click', () => { sound.toggle(); paint(); });

let ratio = Math.min(devicePixelRatio, 1.5);
function resize() {
  renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); post.resize(innerWidth, innerHeight, ratio);
  effects.pixel.value = innerHeight * ratio / 900;
  camera.aspect = innerWidth / innerHeight;
  distance = 5.2 / Math.min(1, camera.aspect * 1.1);
  $('scale').style.width = `${100 / NM_PER_UNIT * innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * distance)}px`;
  camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.05, innerWidth, innerHeight); // room for the panel
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

const render = () => post.render(effects.time.value, kick);
const debug = { speed: 1 };
let frames = 0, spent = 0, step = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = (now - previous) / 1000; previous = now;
  update(Math.min(0.05, dt) * debug.speed);
  render();
  // On weak graphics: fewer pixels. Very long frames are pauses, such as a hidden tab.
  if (state !== 'loading' && state !== 'brief' && dt < 1 && step < 3 && (spent += dt, ++frames === 60)) {
    if (frames / spent < 42) { step++; ratio *= 0.8; resize(); }
    frames = spent = 0;
  }
}

resize(); paint();
try {
  const gltf = await new GLTFLoader().loadAsync(spikesUrl);
  const spike = (name) => gltf.scene.getObjectByName(name).geometry;
  const virus = buildVirus(spike('ha-spike'), spike('na-spike'));
  // Drawing order: dark body, envelope, genes shining through it, spikes, unresolved shadow.
  const add = (geometry, material, order) => { const m = new THREE.Mesh(geometry, material); m.renderOrder = order; m.frustumCulled = false; sample.add(m); return m; };
  fading.push(add(virus.envelope, bodyMaterial, -0.5), add(virus.genes, geneMaterial, 1));
  for (const [part, tint] of [['envelope', ENVELOPE_TINT], ['ha', HA_TINT], ['na', NA_TINT]]) {
    const isSpike = part !== 'envelope';
    const solid = add(virus[part], surface(tint, isSpike), isSpike ? 2 : 0);
    fading.push(add(virus[part], shadow(isSpike), 3)); if (!isSpike) fading.push(solid);
  }
  hull = new THREE.Mesh(virus.hull, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); hull.visible = false; sample.add(hull);
  reset('brief');
} catch (error) {
  console.error(error);
  $('begin').textContent = TEXT[lang].error;
}
requestAnimationFrame(frame);

if (import.meta.env.DEV) window.__scan = { debug, sample, uniforms, dose, begin, next, rotate, update, render, renderer, post, scene, camera, pointer, get state() { return { state, coverage, zoom, step, ratio }; } };
