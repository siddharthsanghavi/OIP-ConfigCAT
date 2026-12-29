// An I/O rack: modules in the order they sit on the rail, the address each channel gets from that order, and whether the
// rack would work (docs/io-racks.md). Pure data in, plain results out: no scene, no program, no drawing.

import { FIELD_CONTACT_A } from './modules'
import type { HardwareModule, ModuleCatalogue, Signal } from './modules'

export interface RackSlot {
  /** unique in the rack; wires name a module by it */
  id: string
  /** a module id in the catalogue */
  module: string
}

export interface Rack {
  name: string
  /** left to right on the rail */
  slots: readonly RackSlot[]
}

export interface RackProblem {
  level: 'error' | 'warning'
  message: string
  /** the slot it is about, when it is about one */
  slot?: string
}

export interface ChannelAddress {
  slot: string
  /** counted from 1, as the terminal is labelled */
  channel: number
  signal: Signal
  /** a canonical IEC address: %IX0.0, %QW3 */
  address: string
}

/** Where each area's numbering starts: a byte for bits, a word for analog channels. */
export interface AddressBase {
  inputByte: number
  outputByte: number
  inputWord: number
  outputWord: number
}

const FROM_ZERO: AddressBase = { inputByte: 0, outputByte: 0, inputWord: 0, outputWord: 0 }

const slotsOf = (rack: Rack, catalogue: ModuleCatalogue): { slot: RackSlot; module: HardwareModule }[] =>
  rack.slots.flatMap((slot) => {
    const module = catalogue.get(slot.module)
    return module ? [{ slot, module }] : []
  })

/**
 * Every channel's address, from the rack's order. Racks are numbered one after another, so several on one controller
 * never share a point.
 *
 * Digital modules each start on a new byte: a module of four uses half of its byte and the next starts on the one after,
 * so changing one module's channel count within a byte moves no other module. Analog channels take one word each.
 * Bits and words are numbered apart, as the simulator and a Modbus link keep them (plc/ioAssign.ts): %IX0.0 and %IW0 are
 * two points. A controller that maps both onto the same bytes needs an `inputWord` past the bytes the bits use.
 */
export function rackAddresses(racks: readonly Rack[], catalogue: ModuleCatalogue, base: Partial<AddressBase> = {}): ChannelAddress[] {
  const next = { ...FROM_ZERO, ...base }
  const out: ChannelAddress[] = []
  for (const { slot, module } of racks.flatMap((r) => slotsOf(r, catalogue))) {
    const { signal, channels } = module
    if (module.kind !== 'io' || module.safety || !signal || !channels) continue
    if (signal === 'di' || signal === 'do') {
      const key = signal === 'di' ? 'inputByte' : 'outputByte'
      for (let i = 0; i < channels; i++) out.push({ slot: slot.id, channel: i + 1, signal, address: `%${signal === 'di' ? 'I' : 'Q'}X${next[key] + (i >> 3)}.${i & 7}` })
      next[key] += Math.ceil(channels / 8)
    } else {
      const key = signal === 'ai' ? 'inputWord' : 'outputWord'
      for (let i = 0; i < channels; i++) out.push({ slot: slot.id, channel: i + 1, signal, address: `%${signal === 'ai' ? 'I' : 'Q'}W${next[key] + i}` })
      next[key] += channels
    }
  }
  return out
}

/** The rail the rack takes, in millimetres. */
export function rackWidthMm(rack: Rack, catalogue: ModuleCatalogue): number {
  return slotsOf(rack, catalogue).reduce((sum, { module }) => sum + module.widthMm, 0)
}

const amps = (a: number): string => `${Number(a.toFixed(1))} A`

/**
 * What would stop the rack working. The order on the rail is checked first, then the internal bus supply along the rack,
 * then each field power group against the contacts' rating, then the power supplies against the whole demand.
 */
export function checkRack(rack: Rack, catalogue: ModuleCatalogue): RackProblem[] {
  const out: RackProblem[] = []
  const add = (level: RackProblem['level'], message: string, slot?: string): void => void out.push({ level, message, ...(slot === undefined ? {} : { slot }) })

  const seen = new Set<string>()
  for (const s of rack.slots) {
    if (seen.has(s.id)) add('error', `Two modules have the id '${s.id}'.`, s.id)
    seen.add(s.id)
    if (!catalogue.has(s.module)) add('error', `'${s.module}' is not in the catalogue, so it has no address and is left out of the checks.`, s.id)
  }

  const all = slotsOf(rack, catalogue)
  const bus = all.filter(({ module }) => module.kind !== 'supply')
  const first = bus[0]
  if (!first) return out

  if (first.module.kind !== 'head') add('error', `The rack must start with a head. It starts with ${first.module.name}.`, first.slot.id)
  for (const { slot, module } of bus.slice(1)) if (module.kind === 'head') add('error', 'A second head starts a rack of its own. Move it, and what follows it, to another rack.', slot.id)
  const end = bus.findIndex(({ module }) => module.kind === 'end')
  if (end === -1) add('warning', 'The rack has no end cover.', bus[bus.length - 1]!.slot.id)
  else for (const { slot, module } of bus.slice(end + 1)) add('error', `${module.name} is after the end cover, so nothing connects it.`, slot.id)

  let left = 0
  for (const { slot, module } of bus) {
    left += module.busMa
    if (left < 0) {
      add('error', `The internal bus runs out of current at ${module.name}: ${-left} mA short. Move modules to a second rack.`, slot.id)
      break
    }
  }

  let group: { slot: string; name: string; load: number } | null = null
  const closeGroup = (): void => {
    if (group && group.load > FIELD_CONTACT_A) {
      add('warning', `The modules after ${group.name} can draw ${amps(group.load)} together, more than the ${FIELD_CONTACT_A} A the power contacts carry. Put a power feed between them.`, group.slot)
    }
  }
  for (const { slot, module } of bus) {
    if (module.kind === 'head' || module.kind === 'feed') {
      closeGroup()
      group = { slot: slot.id, name: module.name, load: 0 }
    } else if (group) group.load += module.fieldA
  }
  closeGroup()

  const supplied = all.reduce((sum, { module }) => sum + (module.outputA ?? 0), 0)
  const demand = bus.reduce((sum, { module }) => sum + module.fieldA, 0)
  if (supplied > 0 && demand > supplied) add('warning', `The rack can draw ${amps(demand)}, and its power supplies deliver ${amps(supplied)}.`)
  return out
}
