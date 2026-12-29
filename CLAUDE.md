# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**Hidden Guard**: an educational game about how flu vaccination works, for teenagers and adults in their 20s and 30s. The player pilots a helper drone inside the human body and completes missions in its tissues. `docs/PRD.md` says what the game should be; read it before any design or content work.

What exists now (`src/`, `versions/0.1`) is a **proof of concept of the technology** (three.js + Vite, plain JS): a flight over a living animal cell, still called "Cytoplasm". Its rules and content are not requirements for the game.

The game will be in Polish and English: every new text the player sees needs both. Code, comments and documentation are in English; the user writes in Polish.

## Documentation

Each subject has one home. Update it in the same change that makes it out of date, without being asked, and link to it instead of repeating it.

- `private/LOG.md`: **after every piece of work on this repository, add an entry before your final answer.** The rules are at the top of the file. The `private/` folder exists only on the user's computer and is ignored by git: never commit it, and do not link to it from published files. If the log is missing (a fresh clone), say so instead of starting a new one.
- `docs/PRD.md`: what the game should be. Only the user settles things there: do not build "Proposed" items or fill in "To decide" without asking. Change its "Last updated" date with every edit.
- `docs/ARCHITECTURE.md`: how the code works now. Update it when structure, conventions or performance choices change.
- `assets/README.md`: every model and texture, where it came from and what uses it. Update it with every asset change, and `CREDITS.md` when an author or licence is involved.
- `README.md`: the short introduction for people. Update it when running the game or the folder layout changes.

Assets go in `assets/models`, `assets/textures` (generated, never edited by hand) and `assets/textures-source` (originals, numbered like their prompts in `PROMPTS.md`). Use lowercase names with hyphens. Git keeps every version of a binary file forever, so do not replace large files without need.

## Commands

- `npm run dev`: dev server on http://localhost:5173. Vite refuses a second dev server for the same project.
- `npm run build` / `npm run preview`: production build to `dist/`.
- `uruchom.bat`: end-user launcher (installs dependencies on first run, starts the server, opens the browser; if the game is already served on 5173 it only opens the browser). Keep CRLF line endings and ASCII text.
- `python tools/prepare-textures.py` (needs pillow and numpy): rebuilds `assets/textures/*.jpg` from `assets/textures-source`.

`versions/0.1` is an older proof-of-concept build with its own dependencies and port (5190). Leave it as it is.

There are no tests and no linter. In dev, `window.__game` (end of `src/main.js`) exposes `flight`, `rig`, `hud`, `input`, `cell`, `life`, `scanner`, `post`, `step(dt)` and `render()`, so states can be set up and simulated from the console, e.g. set `flight.pos`, call `step(1/60)` in a loop, then `render()`.

## Git

- The repository is public: https://github.com/adamwaliszewski/hidden-guard. Never commit private data, and keep the GitHub `noreply` address set in this repository's git config as the author.
- Every push to `main` that touches the game builds it and publishes it at https://adamwaliszewski.github.io/hidden-guard/ (`.github/workflows/deploy.yml`). Run `npm run build` before pushing.

## Architecture

@docs/ARCHITECTURE.md

## Licensing

Both GLB files are CC BY 4.0. The attributions in `CREDITS.md` and in the title-screen footer (`index.html`) must stay visible. Do not add Homeworld assets, logos or names to the game.
