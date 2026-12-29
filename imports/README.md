# imports/

Two of Sid's projects, brought in with their history by `git subtree` so that their code can be ported into the app.
Nothing here is part of the app: the build, lint, typecheck, unit tests and the vendor-boundary test do not read this
folder, and nothing in `src/` may import from it.

| Folder | Source | Ref | What it is |
|---|---|---|---|
| `configcat/` | github.com/siddharthsanghavi/ConfigCAT | `main` at 6eda139 (v0.1.0) | React + Vite single-file app for laying out EtherCAT stations on DIN rails, wiring them, validating them and exporting a BOM, a wiring diagram and a device list |
| `plcsim/` | github.com/siddharthsanghavi/PLCsim | `main` at 1c86b31 | Plain-ES-module IEC 61131-3 practice simulator (LD, FBD, SFC, ST), with an EtherCAT edition that builds a process image from a ConfigCAT project |

Each folder keeps its own LICENSE and NOTICE. Its README, CLAUDE.md and HANDOFF.md describe it as its own repository,
so paths and commands in them are relative to that folder.

Code moves from here into `src/` by porting: TypeScript, the layer rules in eslint.config.js, i18n, and the vendor
boundary in AGENTS.md. Parts of PLCsim cannot cross that boundary at all (its vendor IDE skins, vendor instruction
mnemonics and per-vendor address dialects). A folder is deleted once what is wanted from it lives in `src/`.

To pull a later commit of either project:

```bash
git subtree pull --prefix=imports/configcat https://github.com/siddharthsanghavi/ConfigCAT main
git subtree pull --prefix=imports/plcsim https://github.com/siddharthsanghavi/PLCsim main
```
