# Architecture

How the current code works. It is a proof of concept of the technology: the rules below keep this code running, but they are not requirements for Hidden Guard, which is described in [PRD.md](PRD.md).

`src/main.js` loads both GLBs, builds everything and owns the loop and the mode (`intro` = autopilot behind the title screen, `fly`, `pause`). Per frame: input → `Flight.update` → ship transforms → `CameraRig.update` → ships/trails, HUD → `post.render`.

**Coordinates.** World units are cell-model units × `CELL_SCALE` (900); the cytosol surface is at y ≈ 0. Absolute distances are multiplied by `WORLD_K` where they must follow the cell's size; detail sizes in `surface-tissue.js` are plain world units, those in `surface-hull.js` are given at the original scale of 340. Ship forward is -Z (the source model points +X and is re-baked in `ship.js`). Scannable structures (`TARGETS`), speeds, scanner range and the patrol path live in `src/config.js`. The HUD shows world units × `NM` as nanometres.

**Models are only used for geometry (cell) or repainted (ship).** The cell GLB requires `KHR_materials_pbrSpecularGlossiness`, which three.js no longer supports; the console warning is expected. `cell.js` discards its materials and maps mesh names to scanner targets in `PARTS`; an unknown mesh name throws. GLTFLoader strips dots from names (`Sphere.001_0` → `Sphere001_0`). The ship is merged into one static mesh, dropping its skeleton and animation.

**Three looks, switched by `SURFACE` in `config.js`**: `surface-textured.js` (painted textures, active since 0.2), `surface-hull.js` (plating and lit windows, the 0.1 look) and `surface-tissue.js` (organic). Each exports `surface(meshName)`. All patch `MeshStandardMaterial` through `onBeforeCompile` and compute all detail in world space, because the cell is low-poly and seen up close; UVs are ignored and vertex transforms must be baked. `materials.js` holds what they share: common uniforms, haze, the scanner glow and the cytosol.

**Painted textures** (`textures.js`, only loaded for `textured`; files and sources are listed in [assets/README.md](../assets/README.md)): `fibres` and `membrane` are projected along the world axes at two sizes at once, using the slopes in `*-relief.jpg` for bump; `web` and `flow` are glowing overlays; `flow` also drifts on the cytosol. Projection weights use the real face normal, because the smoothed normals smear the picture on steep walls. The three `sky-*` panoramas are baked into the sky cubemap in `sky.js`, turned so that the light in `sky-light` sits at `SUN_DIR`, and are then freed.

**Life simulation** (`life.js`): each `Order` takes one protein through the whole pathway (copy, export, travel, build, bud, toGolgi, sort, ship, deliver) and then starts again; ATP particles fly from the nearest mitochondrion to whatever is working. `advance(dt)` is pure state, `draw()` fills instanced meshes, so it can be fast-forwarded (this is how the game starts mid-story). Pores, ribosome sites and membrane docks are derived from the model's geometry at load. Moving things register in `probes` for the scanner and in `cell.obstacles` for collisions.

**Reports** (`reports.js`): a scan shows a live status sentence computed from the simulation plus the next entry of the target's `facts`. A new `TARGETS` entry needs `facts` and a function in `STATUS`; `moving: true` means `life.js` updates its `pos` every frame.

**Scanner** (`scanner.js`): while V or the left button is held, the beam goes from the nose to the point under the cursor. It takes the nearest of `cell.probe` (solid structures) and `life.probe` (moving things, with a generous reach and a lock on the one already held). The first contact with a kind identifies it; later scans of that kind read a fresh report. The HUD and map show "Unknown contact" until then. `cell.probe` maps a BVH hit to a mesh by vertex index, because `MeshBVH` reorders triangles but not vertices.

**Noise has two GLSL versions with the same interface (`noise.glsl.js`)**: `NOISE` (procedural hash, used only for the sky, which is baked once to a cubemap) and `NOISE_TEX` (3D texture lookup, needs `uNoise` and `uCells`; also adds `lobes()`, cellular noise). Per-frame shaders must use `NOISE_TEX`: the procedural one ran at 14 fps on the Intel HD 530 this is tested on.

**Other performance decisions to preserve:** a depth-only pre-pass of the merged cell avoids hull-shader overdraw; the shadow map is static (`shadowMap.autoUpdate = false`, only the cell casts), so anything that moves cell geometry must set `needsUpdate`; below 42 fps the render loop first swaps MSAA for FXAA (MSAA is very expensive on integrated GPUs), then lowers the pixel ratio.

**Collision** (`flight.js`) is a sphere against one `three-mesh-bvh` BVH of all solid cell meshes plus a linear scan of the spheres in `cell.obstacles`. Movement is sub-stepped, with a raycast that reverts a step crossing a wall. The cytosol plane is deliberately not solid.

When importing a new `three/addons` module, add it to `optimizeDeps.include` in `vite.config.js`, otherwise the first load on a clean install reloads mid-way.
