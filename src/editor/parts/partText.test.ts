// The build stores the text part scripts share once (scripts/lib/part-text-plugin.mjs). These pin that the scripts come
// back as they were.
import { describe, expect, it } from 'vitest'

type Cut = { shared: string[]; parts: Record<string, (number | string)[]> }
// @ts-expect-error - a plain .mjs build helper, untyped
const { shareBlocks } = (await import('../../../scripts/lib/part-text-plugin.mjs')) as { shareBlocks: (texts: Record<string, string>) => Cut }

const BEHAVIORS = import.meta.glob('../../../examples/parts/*/behavior.ts', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>
const joined = (cut: Cut, name: string) => cut.parts[name]!.map((b) => (typeof b === 'number' ? cut.shared[b] : b)).join('')

describe('shared part text', () => {
  it('gives every first-party script back as it was, in clearly less text', () => {
    const cut = shareBlocks(BEHAVIORS)
    for (const [name, text] of Object.entries(BEHAVIORS)) expect(joined(cut, name) === text, name).toBe(true)
    const before = Object.values(BEHAVIORS).join('').length
    const after = cut.shared.join('').length + Object.values(cut.parts).flat().filter((b) => typeof b === 'string').join('').length
    expect(after).toBeLessThan(before * 0.85)
  })

  it('keeps line ends, repeats inside one text, and a text that is all shared', () => {
    const block = `${'const a = 1 // '.padEnd(90, 'x')}\n${'const b = 2 // '.padEnd(90, 'y')}\n`
    const texts = { one: `${block}one\n\n\n${block}`, two: block, three: `three\r\n${block}no end`, four: '' }
    const cut = shareBlocks(texts)
    expect(cut.shared).toEqual([block])
    expect(cut.parts.two).toEqual([0])
    for (const [name, text] of Object.entries(texts)) expect(joined(cut, name)).toBe(text)
  })
})
