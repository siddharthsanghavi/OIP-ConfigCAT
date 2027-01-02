// Is the unbranded build unbranded? Reads the built files (dist-unbranded/, or a folder given as the argument) for a
// product, project or vendor name that a person could read in the app, in its text or in a file's name.
//
//   npm run build:unbranded     builds, then runs this
//   npm run check-brand         runs this on the last build
//
// What is not a leak, and is skipped:
//   - the licence files: the licences require the original names to stay in them
//   - ALLOWED below: identifiers a program reads and no one is shown. Changing one would stop this version opening the
//     other's projects.
// The `oip.` part ids, `oip-web/` storage keys and `@oip/part-sdk` are identifiers too; the word rules do not match them.
/* global process, console */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const LICENCE_FILES = new Set(['LICENSE', 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_LICENSES.txt'])
const TEXT = /\.(js|mjs|css|html|json|webmanifest|svg|txt|xml|md)$|(^|\/)_(headers|redirects)$/

export const NAMES = [
  // this project and the ones it was made from
  /Open[ -]?Industry/i,
  /\bOIP\b/,
  /(?<![\w\])])\.oip(part)?\b/,
  /Config ?CAT\b/i,
  /\bPLC ?sim\b/i,
  // the fieldbus the other version adds
  /EtherCAT/i,
  /\bCoE\b|\bFSoE\b/,
  // vendors, their products and the protocols only they speak
  /Beckhoff|TwinCAT|TcAdsDll|XPlanar|\bXTS\b|\bATRO\b/i,
  // servo products by their order codes
  /\b(AA25|AA3[01]|AL8[01]|AM8[01]|AMI81|AMP8[0-8]|AS20|ASI81|AX5[12]|AX8[12]|AX1[12])\d\d\b|\bAG(2250|3210)\b|\bEL70\d\d\b|\bELM?72\d\d\b/,
  /\b(EPCS|ELGS|EMMT|EMGA|CMMT|JXCE1|LE[FY]S?\d\d|LER\d\d)\b|\bLE(FS|R)\d\dE/,
  /\bADS\b|\bAMS (port|Net)/,
  /Siemens|SIMATIC|TIA Portal|S7-\d|\bS7 (CPU|PUT|link|uses)|PUT\/GET/,
  /Rockwell|Allen.Bradley|(Control|Compact|Studio|RS)Logix|\bLogix\b|Micro800|Studio 5000|EtherNet\/IP/,
  /Mitsubishi|MELSEC|GX ?Works|\bSLMP\b/,
  /CODESYS|Omron|Sysmac|Keyence|Schneider|Phoenix Contact|\bWAGO\b|Bosch|B&R Automation|\bFanuc\b|\bKUKA\b|\bFesto\b/,
  /\bSMC [A-Z]|\b(DSNU|DGSL|DHPS|VTUG|CTEU|MHZ2|EX260)\b/,
  /Interroll|MultiControl|RollerDrive\b|Pulseroller|Senergy|\bEP7402/i,
  /\bHepco|\bGFX (TMS|PRT2|1-Trak)|\bPRT2\b/i,
  /SolidWorks|CATIA|Autodesk|Onshape|Ignition\b/,
]

export const ALLOWED = [
  // the namespaces an imported PLCopen file may use, as the format's own identifiers (plc/ladder/ladderXml.ts, exchange/importXml.ts)
  'http://www.openindustryproject.org/plcopenxml',
  // the other version's file extensions, which this one opens (core/edition.ts)
  /\[[`'"]\.simproj[`'"],\s*[`'"]\.oip[`'"]\]/g,
  /\[[`'"]\.simpart[`'"],\s*[`'"]\.oippart[`'"]\]/g,
  // how a part library names its files (core/parts/partLibrary.ts)
  /endsWith\([`'"]\.oippart[`'"]\)/g,
  'file must be a .oippart path inside the library',
]

/** Every name found in `text`, with the words around it. */
export function namesIn(text) {
  for (const a of ALLOWED) text = text.replaceAll(a, ' ')
  const found = []
  for (const re of NAMES) {
    for (const m of text.matchAll(new RegExp(re.source, `${re.flags}g`))) {
      found.push({ name: m[0], near: text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).replace(/\s+/g, ' ') })
    }
  }
  return found
}

function* filesIn(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const at = join(dir, e.name)
    if (e.isDirectory()) yield* filesIn(at)
    else yield at
  }
}

export function leaksIn(dir) {
  const leaks = []
  for (const at of filesIn(dir)) {
    const file = relative(dir, at).replaceAll('\\', '/')
    if (LICENCE_FILES.has(file)) continue
    // a chunk is named after its module, and its hash is random letters: only the part before the hash is a name
    for (const f of namesIn(file.replace(/-[\w-]{8}(?=\.\w+$)/, ''))) leaks.push({ file, ...f, near: '(the file name)' })
    if (TEXT.test(file)) for (const f of namesIn(readFileSync(at, 'utf8'))) leaks.push({ file, ...f })
  }
  return leaks
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2] ?? join(fileURLToPath(new URL('..', import.meta.url)), 'dist-unbranded')
  if (!existsSync(join(dir, 'app', 'index.html'))) {
    console.error(`${dir} holds no build: run npm run build:unbranded first`)
    process.exit(2)
  }
  const leaks = leaksIn(dir)
  for (const l of leaks) console.error(`${l.file}: ${l.name}   ...${l.near}...`)
  if (leaks.length > 0) {
    console.error(`\n${leaks.length} name(s) left in the unbranded build. Read the name from src/core/edition.ts, or put the code behind VENDOR_LINKS (docs/editions.md).`)
    process.exit(1)
  }
  console.log('No product or vendor name in the unbranded build.')
}
