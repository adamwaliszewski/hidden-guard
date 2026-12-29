import * as THREE from 'three';
import fibres from '../assets/textures/fibres.jpg?url';
import fibresRelief from '../assets/textures/fibres-relief.jpg?url';
import membrane from '../assets/textures/membrane.jpg?url';
import membraneRelief from '../assets/textures/membrane-relief.jpg?url';
import web from '../assets/textures/web.jpg?url';
import flow from '../assets/textures/flow.jpg?url';
import skyLight from '../assets/textures/sky-light.jpg?url';
import skyMacrophages from '../assets/textures/sky-macrophages.jpg?url';
import skyDark from '../assets/textures/sky-dark.jpg?url';

// Made from assets/textures-source by tools/prepare-textures.py.
const TILES = { fibres, fibresRelief, membrane, membraneRelief, web, flow };
// From left to right as seen by the camera; the first one holds the sun (see sky.js).
const SKY = [skyLight, skyMacrophages, skyDark];

/** Tiling textures as uniforms, empty until loadTextures() has finished. */
export const tiles = Object.fromEntries(Object.keys(TILES).map((k) => [k, { value: null }]));

/** Loads the tiles into `tiles` and returns the three sky panoramas. */
export async function loadTextures() {
  const loader = new THREE.TextureLoader();
  const load = async (url, linear) => {
    const t = await loader.loadAsync(url);
    if (!linear) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  await Promise.all(Object.entries(TILES).map(async ([k, url]) => {
    const t = await load(url, k.endsWith('Relief'));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    tiles[k].value = t;
  }));
  return Promise.all(SKY.map((url) => load(url)));
}
