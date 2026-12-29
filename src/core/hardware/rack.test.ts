import { describe, expect, it } from 'vitest'
import { canonicalAddress } from '../io/iecAddress'
import { catalogueOf, GENERIC_CATALOGUE, GENERIC_MODULES } from './modules'
import { checkRack, rackAddresses, rackWidthMm } from './rack'
import type { Rack } from './rack'
import { checkWire } from './wiring'

const rack = (...modules: string[]): Rack => ({ name: 'R1', slots: modules.map((module, i) => ({ id: `${i}`, module })) })
const addresses = (r: Rack | Rack[], base = {}): string[] => rackAddresses([r].flat(), GENERIC_CATALOGUE, base).map((a) => a.address)
const messages = (r: Rack): string[] => checkRack(r, GENERIC_CATALOGUE).map((p) => `${p.level}: ${p.message}`)

describe('rack addresses', () => {
  it('numbers each area from the order on the rail', () => {
    expect(addresses(rack('head', 'di-4', 'do-4', 'ai-2', 'ao-2', 'end-cover'))).toEqual([
      '%IX0.0', '%IX0.1', '%IX0.2', '%IX0.3', '%QX0.0', '%QX0.1', '%QX0.2', '%QX0.3', '%IW0', '%IW1', '%QW0', '%QW1',
    ])
  })

  it('starts each digital module on a new byte, and carries sixteen channels over two', () => {
    const got = addresses(rack('head', 'di-4', 'di-16', 'di-8'))
    expect(got[4]).toBe('%IX1.0')
    expect(got[12]).toBe('%IX2.0')
    expect(got[19]).toBe('%IX2.7')
    expect(got[20]).toBe('%IX3.0')
  })

  it('numbers a second rack after the first, from the base it is given', () => {
    expect(addresses([rack('head', 'di-8'), rack('head', 'di-4')], { inputByte: 100 })[8]).toBe('%IX101.0')
  })

  it('gives a safety module no address, and moves nothing for it', () => {
    expect(addresses(rack('head', 'safe-di-4', 'di-4'))).toEqual(['%IX0.0', '%IX0.1', '%IX0.2', '%IX0.3'])
  })

  it('gives every channel in the catalogue one address of its own, spelled as the engine spells it', () => {
    const got = addresses(rack('head', ...GENERIC_MODULES.filter((m) => m.kind === 'io').map((m) => m.id)))
    expect(new Set(got).size).toBe(got.length)
    expect(got.map(canonicalAddress)).toEqual(got)
    expect(got).toHaveLength(GENERIC_MODULES.reduce((n, m) => n + (m.safety ? 0 : (m.channels ?? 0)), 0))
  })
})

describe('rack checks', () => {
  it('passes a rack that would work', () => {
    expect(messages(rack('supply-24v-10a', 'head', 'di-16', 'do-8', 'ai-4', 'end-cover'))).toEqual([])
  })

  it('wants a head first, one head, and nothing after the end cover', () => {
    expect(messages(rack('di-4', 'end-cover'))[0]).toContain('must start with a head')
    expect(messages(rack('head', 'head', 'end-cover'))).toEqual([expect.stringContaining('second head')])
    expect(messages(rack('head', 'end-cover', 'di-4'))).toEqual([expect.stringContaining('after the end cover')])
    expect(messages(rack('head', 'di-4'))).toEqual(['warning: The rack has no end cover.'])
  })

  it('says where the internal bus runs out', () => {
    // 2000 mA from the head, 150 mA each: the fourteenth is 100 mA over
    const r = rack('head', ...Array<string>(14).fill('ai-8'), 'end-cover')
    expect(checkRack(r, GENERIC_CATALOGUE)).toEqual([{ level: 'error', slot: '14', message: expect.stringContaining('100 mA short') as string }])
  })

  it('checks each field power group on its own, so a feed clears an overload', () => {
    expect(messages(rack('head', 'do-16', 'do-8', 'end-cover'))).toEqual([expect.stringContaining('12 A together')])
    expect(messages(rack('head', 'do-16', 'power-feed', 'do-8', 'end-cover'))).toEqual([])
  })

  it('compares the supplies with everything they feed', () => {
    expect(messages(rack('supply-24v-5a', 'head', 'do-16', 'end-cover'))).toEqual(['warning: The rack can draw 8 A, and its power supplies deliver 5 A.'])
  })

  it('names a module that is not in the catalogue, and an id used twice', () => {
    const got = checkRack({ name: 'R', slots: [{ id: 'a', module: 'head' }, { id: 'a', module: 'nope' }] }, GENERIC_CATALOGUE)
    expect(got.filter((p) => p.level === 'error').map((p) => p.message)).toEqual(["Two modules have the id 'a'.", expect.stringContaining("'nope' is not in the catalogue")])
  })

  it('adds up the rail', () => {
    expect(rackWidthMm(rack('head', 'di-8', 'di-16', 'end-cover'), GENERIC_CATALOGUE)).toBe(45 + 12 + 24 + 8)
  })

  it('refuses a pack that reuses an id', () => {
    expect(() => catalogueOf(GENERIC_MODULES, [GENERIC_MODULES[0]!])).toThrow("'head'")
  })
})

describe('wires', () => {
  it('reads the same from either end', () => {
    expect(checkWire('p24', 'gnd')?.level).toBe('error')
    expect(checkWire('gnd', 'p24')).toEqual(checkWire('p24', 'gnd'))
  })

  it('lets a sensor feed an input and a supply feed a rail', () => {
    expect(checkWire('p24', 'di')).toBeNull()
    expect(checkWire('p24', 'p24')).toBeNull()
    expect(checkWire('do', 'di')).toBeNull()
  })
})
