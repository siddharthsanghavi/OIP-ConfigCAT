// What makes a vite build (or dev server) the unbranded version of the app: docs/editions.md.
//
// src/core/edition.ts decides what the code says. This covers what code cannot: the HTML shell, the SDK reference and
// authoring guide the app carries as text, the files public/ copies, and the modules that stay out.

import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { extname, join } from 'node:path'

/** folders of examples/parts/ whose part is named after one vendor's product */
export const VENDOR_PARTS = ['atro-palletizer', 'atro-robot', 'gfx-tms', 'gfx-track', 'xplanar-table', 'xts-track']

/** public/ files of those parts: their catalog pictures */
export const VENDOR_FILES = VENDOR_PARTS.map((dir) => `thumbnails/pkg/oip.${dir}.webp`)

/** public/ files that belong to the project's own site, not to the editor. Paths from the output folder. */
export const SITE_ONLY = ['landing', 'guides', 'llms.txt', 'og-image.jpg', 'oip-icon.svg', 'oip-logo.svg', 'st-capabilities.json', 'sim-loop-poster.jpg', 'sim-loop.av1.mp4', 'sim-loop.mp4', 'sim-loop.webm']

/** repository text the app imports, where a product or vendor name is part of the prose */
const CARRIED_TEXT = /\/(docs\/part-authoring-guide\.md|packages\/part-sdk\/(global|index|manifest)\.d\.ts|packages\/part-sdk\/manifest\.schema\.json)(\?|$)/

/** the module that finds the first-party parts with import.meta.glob */
const PART_CATALOG = /\/src\/editor\/parts\/bundledPackageData\.ts(\?|$)/
const PART_GLOB = /import\.meta\.glob\(('\.\.\/\.\.\/\.\.\/examples\/parts\/\*\/[^']+')/g

/** The part catalog's source with the vendor parts left out of its globs. The folder names are keys in the built file,
 *  so an empty part would still leave the name there. Throws when the globs are no longer spelled as it expects. */
export function withoutVendorParts(source) {
  const skip = VENDOR_PARTS.map((dir) => `'!../../../examples/parts/${dir}/**'`).join(', ')
  let found = 0
  const out = source.replace(PART_GLOB, (_all, glob) => (found++, `import.meta.glob([${glob}, ${skip}]`))
  if (found !== 2) throw new Error('oip-edition: bundledPackageData.ts no longer has the two globs; update scripts/lib/edition-plugin.mjs')
  return out
}

const NO_DIALOG = '\0oip-edition:no-publish-dialog'
const NO_AIR = '\0oip-edition:no-air-setup'
const NO_SERVOS = '\0oip-edition:no-servo-setup'
const NO_DRIVES = '\0oip-edition:no-drive-setup'
const NO_MODULE_ROBOT = '\0oip-edition:no-module-robot'

const MIME = { '.svg': 'image/svg+xml', '.png': 'image/png', '.html': 'text/html', '.txt': 'text/plain' }

/** The app's name in place of the project's, and nothing that points at the project's site. */
export function neutralText(text, edition) {
  return text
    .replace(/\[([^\]]+)\]\(https:\/\/www\.openindustryproject\.org[^)]*\)/g, '$1')
    .replace(/https:\/\/www\.openindustryproject\.org\/part-sdk\//g, 'urn:part-sdk:')
    .replace(/SolidWorks and Inventor; Z for CATIA, NX, Creo, Solid Edge, Onshape and FreeCAD/g, 'some CAD programs and Z for others')
    .replace(/the Open Industry Project\b/g, edition.name)
    .replace(/Open Industry Project/g, edition.name)
    .replace(/ over ADS\b/g, ' over OPC UA')
    .replace(/\.oippart\b/g, edition.partExt)
    .replace(/\bOIP\b/g, edition.shortName)
}

/** app/index.html with this version's name and mark. Throws when the shell no longer has what it replaces. */
export function neutralShell(html, full, edition) {
  const swap = (from, to) => {
    if (!html.includes(from)) throw new Error(`oip-edition: app/index.html no longer has ${from}; update scripts/lib/edition-plugin.mjs`)
    html = html.replaceAll(from, to)
  }
  swap(`<title>${full.name}</title>`, `<title>${edition.name}</title>`)
  swap(`content="${full.shortName}"`, `content="${edition.shortName}"`)
  swap(`<link rel="canonical" href="${full.appUrl}" />`, '')
  swap(full.icon, edition.icon)
  swap(full.logo, edition.logo)
  return html
}

/** @returns {import('vite').Plugin} */
export function unbrandedEdition({ root, full, edition }) {
  const overlay = join(root, 'editions', 'unbranded', 'public')
  let outDir = ''
  return {
    name: 'oip-edition',
    enforce: 'pre',
    configResolved(c) {
      outDir = join(c.root, c.build.outDir)
    },
    // By the one spelling each is imported with. The constants in core/edition.ts drop the calls, but a lazily imported
    // module would still be written out as a file of its own.
    resolveId(source) {
      if (source === './vendorLinks') return join(root, 'src', 'editor', 'links', 'vendorLinks.none.ts')
      if (source === './components/PublishPartDialog') return NO_DIALOG
      if (source === './inspector/airSetup') return NO_AIR
      if (source === './inspector/servoSetup') return NO_SERVOS
      if (source === './inspector/driveSetup') return NO_DRIVES
      if (source === './AtroRobot') return NO_MODULE_ROBOT
      return null
    },
    load(id) {
      if (id === NO_AIR) return 'export const AirSetupSection = null'
      if (id === NO_SERVOS) return 'export const ServoSetupSection = null'
      if (PART_CATALOG.test(id.replaceAll('\\', '/'))) return withoutVendorParts(readFileSync(id.split('?')[0], 'utf8'))
      if (id === NO_MODULE_ROBOT) return 'export const AtroRobotDialog = null, AtroModulesSection = null'
      if (id === NO_DRIVES) return 'export const DriveSetupSection = null'
      return id === NO_DIALOG ? 'export const PublishPartDialog = null' : null
    },
    transform: {
      // after vite's own ?raw and JSON handling, on the module they made
      order: 'post',
      handler(code, id) {
        return CARRIED_TEXT.test(id.replaceAll('\\', '/')) ? { code: neutralText(code, edition), map: null } : null
      },
    },
    transformIndexHtml: { order: 'post', handler: (html, ctx) => (ctx.path.startsWith('/app/') ? neutralShell(html, full, edition) : html) },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent((req.url ?? '').split('?')[0])
        const file = join(overlay, path === '/' ? 'index.html' : path)
        if (!file.startsWith(overlay) || !extname(file) || !existsSync(file)) return next()
        res.setHeader('Content-Type', MIME[extname(file)] ?? 'application/octet-stream')
        res.end(readFileSync(file))
      })
    },
    // before the service worker's precache list is made from the folder (vite-plugin-pwa, closeBundle)
    writeBundle: {
      order: 'pre',
      sequential: true,
      handler() {
        for (const f of [...SITE_ONLY, ...VENDOR_FILES]) rmSync(join(outDir, f), { recursive: true, force: true })
        cpSync(overlay, outDir, { recursive: true })
      },
    },
  }
}
