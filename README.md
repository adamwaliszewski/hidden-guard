# Hidden Guard

An educational game about how flu vaccination works, planned in Polish and English. You pilot a helper drone inside the human body and complete missions that help it build resistance.

**Status: proof of concept.** What you can run today is a technology test, still called "Cytoplasm": a flight over a living animal cell, in English, where you scan things to read what they are doing. The missions do not exist yet.

## Try it

The latest test build runs in the browser: https://adamwaliszewski.github.io/hidden-guard/. It needs a computer with a mouse and keyboard, and downloads about 55 MB.

## Run it locally

On Windows, double-click `uruchom.bat`. It needs [Node.js](https://nodejs.org) and installs the rest on the first run.

Anywhere else:

```
npm install
npm run dev
```

Then open http://localhost:5173. The controls are listed on the title screen.

## Where things are

| Place | What is there |
|---|---|
| [docs/PRD.md](docs/PRD.md) | What the game should be |
| [docs/LOG.md](docs/LOG.md) | What was done and decided, newest first |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the proof of concept works |
| `src/` | Code of the proof of concept |
| [assets/](assets/README.md) | Models, textures and the pictures they were made from |
| `tools/` | Script that prepares the textures |
| `versions/` | An older build, still playable |
| `.github/` | Automatic test build |

## Credits

3D models by Kerem Kavalci and Lauri Purhonen, CC BY 4.0. Details in [CREDITS.md](CREDITS.md).
