# Project log

A trace of the work on this repository. Newest entry on top.

After every piece of work, the agent adds an entry before giving its final answer. That covers changes to files, decisions made by the user, checks and research with a result, and anything done outside the folder (commits, pushes, publishing). Answering a question without changing or deciding anything needs no entry.

- One entry per request, short: what was done, what the user decided and why, what is left open. Skip the parts that do not apply.
- Decisions are the user's. If the reason is not known, leave it out instead of guessing.
- Do not rewrite old entries. If something changes, add a new entry that says so.
- The PRD holds what is true now; the log holds how it got there. When a decision changes the PRD, update both.

---

## 2026-12-29: Project on GitHub

**Decided by the user**
- The code lives in the public repository `adamwaliszewski/hidden-guard`, so that test builds can be made from it.
- The project folder and package are called `hidden-guard` instead of `homeworld cell`.

**Done**
- First commit with the whole project, including `versions/0.1`. Earlier history does not exist.
- Every push to `main` that touches the game publishes a test build on GitHub Pages.
- Added `.gitattributes`, so `uruchom.bat` keeps the line endings Windows needs.
- Fixed the font in published builds: the build tool merged `font-stretch: 87%` into the `font` shorthand, where a percentage is not allowed, so browsers dropped the font. The two now sit in separate rules.
- Copied the project into a new folder, `hidden-guard`, because the old one was in use by open programs. Work continues in the new one.

**Open**
- The old folder `homeworld cell` can be deleted once nothing uses it.
- The repository has no licence for our own code, so others may look at it but not reuse it.

## 2026-12-29: Clean start as Hidden Guard

**Decided by the user**
- The game is called Hidden Guard and will be in Polish and English.
- Goal: raise awareness of how vaccination works, that it does not mean being infected with flu, and that it is worth doing because the body is then prepared.
- Story: helper drones inside the body, with operators such as the player completing missions that raise its resistance. Focus on flu vaccination.
- Gameplay: missions and tasks in different tissues, details to follow.
- Audience: school-age teenagers and adults in their 20s and 30s, not medical students. Realism matters, but so do spectacle, gameplay and simplification.
- Style: Homeworld and space opera combined with an organic inner world.
- All earlier decisions are dropped. The current builds are a proof of concept of the technology.
- Every piece of work leaves a trace in this log, which replaces `DECISIONS.md`.

**Done**
- Wrote the PRD from scratch and checked its main medical claims against CDC and Medycyna Praktyczna.
- Adjusted `CLAUDE.md`, `ARCHITECTURE.md`, `README.md` and `assets/README.md`.

**Open**
- The questions at the end of the PRD, above all the missions and the role of the drones.
- The proof of concept still calls itself "Cytoplasm" (title screen, `uruchom.bat`).
