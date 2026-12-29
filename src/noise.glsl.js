import * as THREE from 'three';

// 3D value noise with analytic derivatives: x = value 0..1, yzw = gradient.
export const NOISE = /* glsl */`
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec4 noised(vec3 x){
  vec3 i=floor(x), w=fract(x);
  vec3 u=w*w*w*(w*(w*6.-15.)+10.), du=30.*w*w*(w*(w-2.)+1.);
  float a=h13(i),b=h13(i+vec3(1,0,0)),c=h13(i+vec3(0,1,0)),d=h13(i+vec3(1,1,0));
  float e=h13(i+vec3(0,0,1)),f=h13(i+vec3(1,0,1)),g=h13(i+vec3(0,1,1)),h=h13(i+vec3(1));
  float k1=b-a,k2=c-a,k3=e-a,k4=a-b-c+d,k5=a-c-e+g,k6=a-b-e+f,k7=-a+b+c-d+e-f-g+h;
  return vec4(a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z,
    du*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z, k2+k5*u.z+k4*u.x+k7*u.z*u.x, k3+k6*u.x+k5*u.y+k7*u.x*u.y));
}
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noised(p).x; p=p*2.03+17.1; a*=.5; } return s; }
`;

const CELLS = 16, RES = 64;

/** The same noise baked to a tiling 3D texture: one fetch instead of eight hashes per octave. */
export const noiseTexture = (() => {
  const lattice = new Float32Array(CELLS ** 3).map(() => Math.random());
  const at = (x, y, z) => lattice[(x % CELLS) + CELLS * ((y % CELLS) + CELLS * (z % CELLS))];
  const data = new Uint8Array(RES ** 3 * 4);
  const axis = Array.from({ length: RES }, (_, i) => {
    const p = i * CELLS / RES, k = Math.floor(p), w = p - k;
    return [k, w * w * w * (w * (w * 6 - 15) + 10), 30 * w * w * (w * (w - 2) + 1)];
  });
  const enc = (v) => Math.round((v / 4 + 0.5) * 255);
  let o = 0;
  for (const [z, uz, dz] of axis) for (const [y, uy, dy] of axis) for (const [x, ux, dx] of axis) {
    const a = at(x, y, z), b = at(x + 1, y, z), c = at(x, y + 1, z), d = at(x + 1, y + 1, z);
    const e = at(x, y, z + 1), f = at(x + 1, y, z + 1), g = at(x, y + 1, z + 1), h = at(x + 1, y + 1, z + 1);
    const k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
    data[o++] = Math.round(255 * (a + k1 * ux + k2 * uy + k3 * uz + k4 * ux * uy + k5 * uy * uz + k6 * uz * ux + k7 * ux * uy * uz));
    data[o++] = enc(dx * (k1 + k4 * uy + k6 * uz + k7 * uy * uz));
    data[o++] = enc(dy * (k2 + k5 * uz + k4 * ux + k7 * uz * ux));
    data[o++] = enc(dz * (k3 + k6 * ux + k5 * uy + k7 * ux * uy));
  }
  return volume(data, RES);
})();

const LOBES = 12, LRES = 96;

/** Tiling cellular (Worley) noise: r = distance to the nearest seed / 1.2, gba = unit vector away from it. */
export const cellTexture = (() => {
  const seeds = new Float32Array(LOBES ** 3 * 3).map(() => 0.08 + Math.random() * 0.84);
  const data = new Uint8Array(LRES ** 3 * 4);
  let o = 0;
  for (let k = 0; k < LRES; k++) for (let j = 0; j < LRES; j++) for (let i = 0; i < LRES; i++) {
    const x = i * LOBES / LRES, y = j * LOBES / LRES, z = k * LOBES / LRES;
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    let best = 9, bx = 0, by = 0, bz = 0;
    for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const s = 3 * (((X + a + LOBES) % LOBES) + LOBES * (((Y + b + LOBES) % LOBES) + LOBES * ((Z + c + LOBES) % LOBES)));
      const dx = x - X - a - seeds[s], dy = y - Y - b - seeds[s + 1], dz = z - Z - c - seeds[s + 2], d = dx * dx + dy * dy + dz * dz;
      if (d < best) { best = d; bx = dx; by = dy; bz = dz; }
    }
    const d = Math.sqrt(best) || 1e-4;
    data[o++] = Math.min(255, d / 1.2 * 255);
    data[o++] = (bx / d * 0.5 + 0.5) * 255; data[o++] = (by / d * 0.5 + 0.5) * 255; data[o++] = (bz / d * 0.5 + 0.5) * 255;
  }
  return volume(data, LRES);
})();

function volume(data, size) {
  const t = new THREE.Data3DTexture(data, size, size, size);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// Drop-in for NOISE (noised, fbm) plus lobes(): needs the uNoise and uCells uniforms.
export const NOISE_TEX = /* glsl */`
uniform highp sampler3D uNoise,uCells;
vec4 lobes(vec3 p){ vec4 t=texture(uCells,p/${LOBES}.); return vec4(t.x*1.2,t.yzw*2.-1.); }
vec4 noised(vec3 x){ vec4 t=texture(uNoise,x/${CELLS}.); return vec4(t.x,(t.yzw-.5)*4.); }
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noised(p).x; p=p*2.03+17.1; a*=.5; } return s; }
`;
