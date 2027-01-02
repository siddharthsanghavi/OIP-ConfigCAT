# Editions

The repository builds two versions of the app from the same code.

| | Full | Unbranded |
|---|---|---|
| Build | `npm run build` → `dist/` | `npm run build:unbranded` → `dist-unbranded/` |
| Dev server | `npm run dev` | `OIP_EDITION=unbranded npm run dev` |
| Name | Open Industry Project | "Workbench", a placeholder |
| Pages | landing, editor, guides, PLC language page | the editor; `/` opens it |
| Parts | all | all but those named after one vendor's product (the XTS Track, the GFX tracks, the XPlanar Table, the ATRO robots) |
| PLC links | all | Modbus TCP, OPC UA, MQTT |
| Sharing | the project's server | off until a server is set in Settings, or `VITE_COLLAB_URL` at build time |
| Part libraries | the project's, and any added | any added |
| Publishing a part, Open in Desktop App | yes | no |
| Saves projects and parts as | `.oip`, `.oippart` | `.simproj`, `.simpart` |

Each version opens the files the other saves. A project whose PLC uses a link the unbranded version does not have opens
with the setting kept, and Play says why nothing is connected.

The desktop app packages the full version only. The unbranded version needs a shell of its own (name, icon, installer
id, update address) before it can be packaged. Until then it runs in a browser, where no PLC link can open a socket.

## How it works

- [src/core/edition.ts](../src/core/edition.ts) holds what differs: names, addresses, extensions, and the constants
  `UNBRANDED`, `VENDOR_LINKS` and `PUBLISHING`. `vite.config.ts` sets `__EDITION__` from `OIP_EDITION`. The minifier folds
  the constants, so code behind them is absent from the build and not only hidden.
- [scripts/lib/edition-plugin.mjs](../scripts/lib/edition-plugin.mjs) covers what a constant cannot reach: the HTML shell,
  the authoring guide and SDK text the app carries, the files of `public/` that belong to the project's site, and the
  modules left out. It also lists the parts left out (`VENDOR_PARTS`). [vendorLinks.ts](../src/editor/links/vendorLinks.ts) holds every link that speaks one vendor's
  protocol, and `vendorLinks.none.ts` takes its place.
- [editions/unbranded/public/](../editions/unbranded/public) holds the unbranded version's own static files. They are laid
  over `public/`. After a change to the mark, run
  `npm run pwa-icons -- editions/unbranded/public/app-icon.svg editions/unbranded/public`.

## The check

`npm run check-brand` reads the built files for a product, project or vendor name, and fails on one. `build:unbranded` ends
with it, and CI runs that. The names and the few allowed identifiers are at the top of
[scripts/check-brand.mjs](../scripts/check-brand.mjs).

Some things keep an original name on purpose:

- `LICENSE`, `THIRD_PARTY_NOTICES.md` and `THIRD_PARTY_LICENSES.txt` ship with the build. The licences require it.
- `oip.` part ids, `oip-web/` storage keys and `@oip/part-sdk` are identifiers. Changing them would stop projects opening
  in both versions. A part's id shows in the part editor.
- The names of the open-source tools a program is exported for (OpenPLC, MATIEC) say what the export is for.

## Changing the placeholder name

Change `name` and `shortName` in `UNBRANDED_EDITION`, and the name in `editions/unbranded/public/` (`index.html`,
`404.html`, `app-logo.svg`).
