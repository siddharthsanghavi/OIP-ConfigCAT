// The generic hardware catalogue: what can be put on an I/O rack, described by what it does and not by whose part it is
// (docs/io-racks.md). A vendor's catalogue is a separate pack that adds modules of the same shape; nothing here names one.
//
// The sizes and electrical figures are ordinary values for 24 V DC rack I/O, to plan with. A real module's come from its
// data sheet.

/** What a terminal carries, which decides what it may be wired to (wiring.ts). */
export type TerminalRole = 'p24' | 'gnd' | 'pe' | 'ac' | 'di' | 'do' | 'ai' | 'ao' | 'agnd'

export interface Terminal {
  /** unique on the module: "1", "0V", "PE" */
  label: string
  role: TerminalRole
}

/**
 * `head`: connects the rack to the controller, and starts it. `io`: input or output channels. `feed`: starts a new field
 * power group. `supply`: a mains power supply beside the rack, not on its bus. `end`: closes the rack.
 */
export type ModuleKind = 'head' | 'io' | 'feed' | 'supply' | 'end'

export type Signal = 'di' | 'do' | 'ai' | 'ao'

export interface HardwareModule {
  id: string
  name: string
  kind: ModuleKind
  /** along the rail */
  widthMm: number
  /** across the rail, centred on it */
  heightMm: number
  /** out from the rail's face */
  depthMm: number
  /** io: what the channels are, and how many */
  signal?: Signal
  channels?: number
  /** a safety module: its channels are the safety controller's, so they get no address in the ordinary program */
  safety?: true
  /** current from the rack's internal bus: positive supplies it (a head), negative draws it */
  busMa: number
  /** worst-case current the module and its rated loads draw from the field power group, in amperes */
  fieldA: number
  /** supply: what it delivers at 24 V DC, in amperes */
  outputA?: number
  terminals: readonly Terminal[]
}

/** The front face and depth of a module on the rack's bus, in millimetres: one body size, so the modules line up. */
const RACK_BODY = { heightMm: 100, depthMm: 70 } as const

/** The most a rack's field power contacts carry, in amperes. */
export const FIELD_CONTACT_A = 10

const power: readonly Terminal[] = [
  { label: '24V', role: 'p24' },
  { label: '0V', role: 'gnd' },
  { label: 'PE', role: 'pe' },
]

const CHANNEL_WORD: Record<Signal, string> = { di: 'digital input', do: 'digital output', ai: 'analog input', ao: 'analog output' }

function ioModule(signal: Signal, channels: number, busMa: number, fieldA: number, safety = false): HardwareModule {
  const terminals: Terminal[] = Array.from({ length: channels }, (_, i) => ({ label: String(i + 1), role: signal }))
  if (signal === 'ai' || signal === 'ao') terminals.push({ label: 'AGND', role: 'agnd' })
  return {
    id: `${safety ? 'safe-' : ''}${signal}-${channels}`,
    name: `${channels}-channel ${safety ? 'safety ' : ''}${CHANNEL_WORD[signal]}`,
    kind: 'io',
    widthMm: channels > 8 ? 24 : 12,
    ...RACK_BODY,
    signal,
    channels,
    ...(safety ? { safety: true as const } : {}),
    busMa: -busMa,
    fieldA,
    terminals,
  }
}

function supply(outputA: number, widthMm: number): HardwareModule {
  return {
    id: `supply-24v-${outputA}a`,
    name: `24 V DC power supply, ${outputA} A`,
    kind: 'supply',
    widthMm,
    heightMm: 125,
    depthMm: 120,
    busMa: 0,
    fieldA: 0,
    outputA,
    terminals: [{ label: 'L', role: 'ac' }, { label: 'N', role: 'ac' }, { label: 'PE', role: 'pe' }, { label: '+', role: 'p24' }, { label: '-', role: 'gnd' }],
  }
}

export const GENERIC_MODULES: readonly HardwareModule[] = [
  { id: 'head', name: 'Rack head', kind: 'head', widthMm: 45, ...RACK_BODY, busMa: 2000, fieldA: 0, terminals: power },
  ioModule('di', 4, 90, 0.1),
  ioModule('di', 8, 90, 0.1),
  ioModule('di', 16, 100, 0.2),
  ioModule('do', 4, 100, 2),
  ioModule('do', 8, 110, 4),
  ioModule('do', 16, 140, 8),
  ioModule('ai', 2, 130, 0.1),
  ioModule('ai', 4, 130, 0.1),
  ioModule('ai', 8, 150, 0.1),
  ioModule('ao', 2, 140, 0.1),
  ioModule('ao', 4, 160, 0.2),
  ioModule('di', 4, 200, 0.2, true),
  ioModule('do', 4, 200, 2, true),
  { id: 'power-feed', name: '24 V DC power feed', kind: 'feed', widthMm: 12, ...RACK_BODY, busMa: 0, fieldA: 0, terminals: power },
  { id: 'end-cover', name: 'End cover', kind: 'end', widthMm: 8, ...RACK_BODY, busMa: 0, fieldA: 0, terminals: [] },
  supply(5, 40),
  supply(10, 60),
  supply(20, 90),
]

export type ModuleCatalogue = ReadonlyMap<string, HardwareModule>

/** A catalogue by id. A pack's modules are added to the generic ones; two with one id is a mistake in the pack. */
export function catalogueOf(...lists: readonly (readonly HardwareModule[])[]): ModuleCatalogue {
  const out = new Map<string, HardwareModule>()
  for (const m of lists.flat()) {
    if (out.has(m.id)) throw new Error(`two hardware modules have the id '${m.id}'`)
    out.set(m.id, m)
  }
  return out
}

export const GENERIC_CATALOGUE: ModuleCatalogue = catalogueOf(GENERIC_MODULES)
