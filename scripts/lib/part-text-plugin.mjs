// Stores the text that several part scripts share once in the built app.
//
// The app carries every first-party behavior.ts as text (src/editor/parts/bundledPackageData.ts), in the first-frame
// JS. Each one is a whole program with the SDK and _shared helpers written into it, so the same blocks repeat from part
// to part: about a quarter of 1 MB. A build keeps a repeated block in one module and writes each script as the blocks
// joined together. The text the app reads is the file's, character for character, which the build checks.
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const SHARED = '\0oip-part-text'
const BEHAVIOR = /\/examples\/parts\/([^/]+)\/behavior\.ts\?raw$/
/** a shorter repeated block costs as much to join as it saves */
const MIN_BLOCK = 120

/** Cuts texts into blocks so that a block in two texts is the same block. Two lines stay together only where each is
 *  always followed, and always preceded, by the other.
 *  @param {Record<string, string>} texts
 *  @returns {{ shared: string[], parts: Record<string, (number | string)[]> }} a number is an index into `shared` */
export function shareBlocks(texts) {
  const next = new Map(), prev = new Map()
  const note = (map, line, other) => {
    if (!map.has(line)) map.set(line, other)
    else if (map.get(line) !== other) map.set(line, null)
  }
  const files = Object.entries(texts).map(([name, text]) => [name, text.split(/(?<=\n)/)])
  for (const [, lines] of files)
    for (let i = 0; i < lines.length; i++) {
      note(next, lines[i], lines[i + 1] ?? '')
      note(prev, lines[i], lines[i - 1] ?? '')
    }
  const uses = new Map()
  const cut = files.map(([name, lines]) => {
    const blocks = []
    let from = 0
    for (let i = 1; i <= lines.length; i++) {
      if (i < lines.length && next.get(lines[i - 1]) === lines[i] && prev.get(lines[i]) === lines[i - 1]) continue
      const block = lines.slice(from, i).join('')
      uses.set(block, (uses.get(block) ?? 0) + 1)
      blocks.push(block)
      from = i
    }
    return [name, blocks]
  })
  const shared = [...uses].filter(([block, n]) => n > 1 && block.length >= MIN_BLOCK).map(([block]) => block)
  const index = new Map(shared.map((block, i) => [block, i]))
  const parts = {}
  for (const [name, blocks] of cut) {
    const out = []
    for (const block of blocks) {
      const at = index.get(block)
      if (at !== undefined) out.push(at)
      else if (typeof out.at(-1) === 'string') out[out.length - 1] += block
      else out.push(block)
    }
    if (out.map((b) => (typeof b === 'number' ? shared[b] : b)).join('') !== texts[name]) throw new Error(`oip-part-text: ${name} does not join back to its own text`)
    parts[name] = out
  }
  return { shared, parts }
}

/** @returns {import('vite').Plugin} */
export function partText(root) {
  let cut = null
  const read = () => {
    const dir = join(root, 'examples', 'parts')
    const texts = {}
    for (const name of readdirSync(dir).sort()) {
      const file = join(dir, name, 'behavior.ts')
      if (existsSync(file)) texts[name] = readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
    }
    return shareBlocks(texts)
  }
  return {
    name: 'oip-part-text',
    apply: 'build',
    enforce: 'pre',
    buildStart() {
      cut = null
    },
    resolveId: (source) => (source === SHARED ? SHARED : null),
    load(id) {
      // one export a block, so a block only a left-out part uses is dropped from the build
      if (id === SHARED) return (cut ??= read()).shared.map((block, i) => `export const b${i} = ${JSON.stringify(block)}`).join('\n')
      const name = BEHAVIOR.exec(id.replaceAll('\\', '/'))?.[1]
      const blocks = name && (cut ??= read()).parts[name]
      if (!blocks) return null
      const used = [...new Set(blocks.filter((b) => typeof b === 'number'))]
      const text = blocks.map((b) => (typeof b === 'number' ? `b${b}` : JSON.stringify(b))).join(', ')
      return `import { ${used.map((i) => `b${i}`).join(', ')} } from ${JSON.stringify(SHARED)}\nexport default /* @__PURE__ */ [${text}].join('')`
    },
  }
}
