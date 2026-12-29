import * as THREE from 'three';

// 1 cell-model unit = CELL_SCALE world units. The cytosol surface sits at y ≈ 0.
export const CELL_SCALE = 900;
// Distances that were tuned at the original scale of 340 are multiplied by this.
export const WORLD_K = CELL_SCALE / 340;
// Look of the cell: 'textured' (painted textures, 0.2), 'hull' (plated megastructure, 0.1) or 'tissue' (organic).
// 'textured' also switches the sky and the cytosol to the painted versions.
export const SURFACE = 'textured';
export const SHIP_SCALE = 0.2;
export const SHIP_RADIUS = 5;
export const MAX_SPEED = 200;
export const BOOST_SPEED = 620;
export const SCAN_RANGE = 1700;
export const SCAN_TIME = 1.8; // seconds of beam contact needed to identify something new
export const READ_TIME = 0.6; // seconds needed to read a fresh report from something already identified
export const NM = 4; // nanometres shown on the HUD per world unit (the cell reads as ~20 µm across)

export const SUN_DIR = new THREE.Vector3(-0.8, 0.4, -0.42).normalize();
export const SUN_COLOR = 0xffd9a0;

const u = (x, y, z) => new THREE.Vector3(x, y, z).multiplyScalar(CELL_SCALE);

export const START = { pos: u(-0.3, 0.42, 4.5), yaw: 0 };
export const WORLD_CENTER = u(-0.26, 0, 0.43);
export const WORLD_RADIUS = 2900 * WORLD_K;

// Closed route above the cell, used by the title screen and the wingmen.
export const PATROL = new THREE.CatmullRomCurve3([
  [-0.3, 0.42, 3.6], [1.5, 0.3, 2.7], [2.3, 0.35, 0.9], [1.8, 0.55, -1.4],
  [0.1, 0.95, -2.7], [-1.9, 0.5, -2.0], [-2.6, 0.35, 0], [-2.0, 0.3, 2.0],
].map((p) => u(...p)), true);

// A free vesicle that always exists, so this contact has a fixed place on the map.
export const MARKED_VESICLE = { c: u(3.0, 0.2, -2.3), r: 60 };

export const NUCLEUS = u(-0.39, 0, -0.61);
export const NUCLEUS_RADIUS = 1.09 * CELL_SCALE;
// Tops of the three mitochondria, where ATP leaves.
export const MITOCHONDRIA = [u(-0.39, 0.16, 3.25), u(-2.73, 0.12, 0.12), u(0.84, 0.1, -2.29)];

// What the cell makes. aa = length in amino acids; dest: out (released), stay (kept in the membrane), lyso (lysosome).
export const PROTEINS = [
  { name: 'collagen', color: 0xffc46b, aa: 1464, dest: 'out', about: 'Collagen is the rope of the body. It holds skin, bone and tendons together.' },
  { name: 'insulin receptor', color: 0xc78bff, aa: 1382, dest: 'stay', about: 'The insulin receptor sits in the membrane and tells the cell when to take in sugar.' },
  { name: 'cathepsin D', color: 0x9dff8a, aa: 412, dest: 'lyso', about: 'Cathepsin D is a digestive enzyme. It only works in the acid inside a lysosome.' },
  { name: 'growth factor', color: 0xff7f6b, aa: 211, dest: 'out', about: 'This growth factor (PDGF) is a message to neighbouring cells: grow and divide.' },
];

/**
 * Everything the scanner can identify. `pos` is where the map label and course marker point.
 * `moving` kinds belong to life.js, which updates their `pos` every frame. Repeated scans step through `facts`.
 */
export const TARGETS = [
  { id: 'mrna', name: 'Messenger RNA', pos: u(0, 0, 0), moving: true, facts: [
    'A working copy of one gene. The DNA never leaves the nucleus, so orders go out as mRNA.',
    'Every three letters stand for one amino acid. The ribosome reads them in order, without skipping.',
    'An mRNA does not last. Most are broken down within hours, which lets the cell change its plans.'] },
  { id: 'ribosome', name: 'Ribosome', pos: u(0, 0, 0), moving: true, facts: [
    'A machine that reads mRNA and joins amino acids into a protein, about five per second in animal cells.',
    'It has two parts. The small one reads the message, the large one links the chain.',
    'The new protein is threaded straight into the ER, where it folds into shape.'] },
  { id: 'transport', name: 'Transport vesicle', pos: u(0, 0, 0), moving: true, facts: [
    'A bubble of membrane with cargo inside. Proteins on its surface act as an address label.',
    'In a real cell, motor proteins drag vesicles along protein tracks called microtubules.',
    'When it arrives, its membrane merges with the target and the cargo is on the other side.'] },
  { id: 'atp', name: 'ATP', pos: u(0, 0, 0), moving: true, facts: [
    'The energy currency of the cell. Breaking off one phosphate group releases energy for work.',
    'Joining a single amino acid to a protein costs about four of these energy units.',
    'Each molecule is recycled again and again. You turn over roughly your own body weight in ATP every day.'] },
  { id: 'mito', name: 'Mitochondrion', pos: u(-0.39, 0.2, 3.25), facts: [
    'The power plant. Its folded inner membrane makes ATP from food and oxygen.',
    'It has its own small loop of DNA, a trace of the free-living bacterium it once was.',
    'The folds are called cristae. More folds mean more surface, and more ATP.'] },
  { id: 'centriole', name: 'Centrioles', pos: u(-1.23, 0.1, 2.32), facts: [
    'Two barrels of microtubules set at right angles. They organise the skeleton of the cell.',
    'Before division the pair is copied, and each pair moves to its own side of the cell.'] },
  { id: 'golgi', name: 'Golgi apparatus', pos: u(1.2, 0.12, 1.85), facts: [
    'The sorting office. Proteins from the ER are finished here, then packed and addressed.',
    'Cargo enters on the side facing the nucleus and leaves on the side facing the membrane.',
    'Enzymes bound for lysosomes get a sugar tag here. Without it they would be shipped out by mistake.'] },
  { id: 'er', name: 'Rough endoplasmic reticulum', pos: u(0.45, 0.14, 0.75), facts: [
    'A maze of membranes around the nucleus. Ribosomes dock here to build proteins for export.',
    'Proteins fold inside it. Badly folded ones are pulled back out and destroyed.'] },
  { id: 'lyso', name: 'Lysosome', pos: u(1.92, 0.05, -0.21), facts: [
    'Recycling plant. Enzymes in its acid interior break down worn-out parts and invaders.',
    'Its enzymes barely work outside the acid, so a small leak does little harm to the cell.'] },
  { id: 'envelope', name: 'Nuclear envelope', pos: u(0.48, 0.6, -0.83), facts: [
    'A double membrane that separates the DNA from the rest of the cell.',
    'Its outer layer continues directly into the ER. They are one connected membrane.'] },
  { id: 'pore', name: 'Nuclear pore', pos: u(0, 1, 0), facts: [
    'A guarded gate. mRNA may leave only after it has been processed and checked.',
    'Small molecules drift through freely. Large ones need the right transport tag.'] },
  { id: 'chromatin', name: 'Chromatin', pos: u(-0.6, 0.02, 0), facts: [
    'DNA wound around proteins. About two metres of it are packed into one human nucleus.',
    'Tightly packed regions are silent. A gene must be unpacked before it can be copied.'] },
  { id: 'nucleolus', name: 'Nucleolus', pos: u(-0.37, 0.25, -0.58), facts: [
    'The core inside the nucleus. It assembles the two parts of every ribosome.',
    'It has no membrane of its own. It is a dense droplet that forms where ribosomal genes are busy.'] },
  { id: 'membrane', name: 'Cell membrane', pos: u(-3.05, 0.09, 0.4), facts: [
    'The border: two layers of lipids that decide what gets in and what stays out.',
    'It is fluid. Lipids and proteins drift sideways in it all the time.'] },
  { id: 'vesicle', name: 'Extracellular vesicle', pos: MARKED_VESICLE.c, facts: [
    'A bubble released by a cell. Vesicles like this can carry proteins and RNA to other cells.'] },
];
