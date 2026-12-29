# Assets

Update this file whenever a file here is added, replaced or removed. Licences and authors are in [CREDITS.md](../CREDITS.md).

## models/

| File | Original name | Used for |
|---|---|---|
| `animal-cell.glb` | `animal_cell_-_downloadable.glb` | The cell. Only its geometry is used |
| `spaceship-cb1.glb` | `spaceship_-_cb1.glb` | The player's ship and the wingmen, repainted |

Both are the unchanged originals under new file names.

## textures/

Loaded by the game (`src/textures.js`). Do not edit them by hand: `tools/prepare-textures.py` makes them from the source pictures and overwrites them.

| File | Made from | Used for |
|---|---|---|
| `fibres.jpg`, `fibres-relief.jpg` | `05-fibres` | Surfaces of the cell; relief for bumps |
| `membrane.jpg`, `membrane-relief.jpg` | `06-membrane` | Surfaces of the cell; relief for bumps |
| `web.jpg` | `07-web` | Glowing overlay |
| `flow.jpg` | `08-flow` | Glowing overlay, also drifts on the cytosol |
| `sky-light.jpg` | `03-sky-light` | Sky, the part with the sun |
| `sky-macrophages.jpg` | `01-sky-macrophages` | Sky |
| `sky-dark.jpg` | `02-sky-dark` | Sky |

## textures-source/

Full-quality pictures generated with Google Gemini. They are not loaded directly. The number in the name is the number of the prompt in [PROMPTS.md](textures-source/PROMPTS.md). The game does not use `04-canyon-unused`.
