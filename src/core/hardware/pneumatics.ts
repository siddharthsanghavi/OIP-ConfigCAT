// Air hardware: how hard a cylinder pushes, how much air it uses, what a gripper can hold, and whether a product fits
// what a part is set to do (docs/pneumatics.md). Pure data in, plain results out. Nothing here names a vendor; a vendor's
// products are a pack of the same shape.

/** One size of a cylinder or slide. Lengths in mm. */
export interface CylinderSize {
  bore: number
  rod: number
  /** pistons working side by side; 1 when left out */
  pistons?: number
  /** the strokes the maker lists, shortest and longest */
  stroke: readonly [min: number, max: number]
  /** the maker's name for the size, where it is not the bore */
  label?: string
}

export interface CylinderSeries {
  id: string
  name: string
  kind: 'cylinder' | 'slide'
  sizes: readonly CylinderSize[]
  /** the highest air pressure it takes, in bar; left out when not found */
  maxBar?: number
  /** the piston speeds it is made for, in m/s; left out when not found */
  speed?: readonly [min: number, max: number]
  source: string
}

export interface GripperSize {
  label: string
  /** how far each jaw moves, mm */
  jawStroke: number
  /** both jaws' closing force together, in newtons, at the series' `atBar` */
  force: number
}

export interface GripperSeries {
  id: string
  name: string
  sizes: readonly GripperSize[]
  /** the pressure `force` is given at */
  atBar: number
  bar: readonly [min: number, max: number]
  source: string
}

export interface ValveTerminal {
  id: string
  name: string
  /** the most valves, and the most coils its fieldbus connection switches */
  stations: number
  coils: number
  fieldbus: string
  source: string
}

/** Air at normal conditions, in bar absolute. */
const ATMOSPHERE = 1.013
const area = (mm: number): number => (Math.PI / 4) * mm * mm

/** Theoretical push and pull in newtons: pressure times piston area, less the rod's on the way back. No friction. */
export function cylinderForce(size: CylinderSize, bar: number): { out: number; in: number } {
  const n = (size.pistons ?? 1) * bar * 0.1 // 1 bar is 0.1 N/mm²
  return { out: n * area(size.bore), in: n * (area(size.bore) - area(size.rod)) }
}

/** Air for one stroke out and back, in litres at normal conditions. Leaves out the tubes, which it has to fill too. */
export function airPerCycle(size: CylinderSize, strokeMm: number, bar: number): number {
  const swept = (size.pistons ?? 1) * (2 * area(size.bore) - area(size.rod)) * strokeMm * 1e-6
  return (swept * (bar + ATMOSPHERE)) / ATMOSPHERE
}

/** Pad friction and the safety factor {@link gripLoad} assumes. */
export const GRIP_FRICTION = 0.2
export const GRIP_SAFETY = 4

/** The closing force at `bar`, taken as proportional to pressure. */
export const gripForce = (size: GripperSize, series: GripperSeries, bar: number): number => (size.force * bar) / series.atBar

/** The heaviest part, in kg, that friction alone holds at that force, with the friction and safety factor above. */
export const gripLoad = (force: number): number => (force * GRIP_FRICTION) / (GRIP_SAFETY * 9.81)

/** What a part asks of a cylinder: its stroke in m and its speeds in m/s. */
export interface CylinderDuty {
  stroke: number
  speeds: readonly number[]
  bar: number
}

export type AirProblem =
  | { kind: 'stroke'; min: number; max: number; asked: number }
  | { kind: 'speed'; min: number; max: number; asked: number }
  | { kind: 'pressure'; min: number; max: number; asked: number }

const EPS = 1e-6

/** What stops a cylinder doing what it is set to do. Empty means nothing found against the listed figures. */
export function checkCylinder(series: CylinderSeries, size: CylinderSize, duty: CylinderDuty): AirProblem[] {
  const out: AirProblem[] = []
  const mm = duty.stroke * 1000
  const [min, max] = size.stroke
  if (mm < min - EPS || mm > max + EPS) out.push({ kind: 'stroke', min, max, asked: mm })
  if (series.speed) {
    const [slow, fast] = series.speed
    const bad = duty.speeds.find((v) => v < slow - EPS || v > fast + EPS)
    if (bad !== undefined) out.push({ kind: 'speed', min: slow, max: fast, asked: bad })
  }
  if (series.maxBar !== undefined && duty.bar > series.maxBar + EPS) out.push({ kind: 'pressure', min: 0, max: series.maxBar, asked: duty.bar })
  return out
}

export function checkGripper(series: GripperSeries, bar: number): AirProblem[] {
  const [min, max] = series.bar
  return bar < min - EPS || bar > max + EPS ? [{ kind: 'pressure', min, max, asked: bar }] : []
}

/** How many stations a terminal has too few of, and how many coils its connection cannot switch; zeros when it fits. */
export const terminalShortfall = (t: ValveTerminal, stations: number): { stations: number; coils: number } => ({
  stations: Math.max(0, stations - t.stations),
  coils: Math.max(0, stations * 2 - t.coils),
})

/** The products chosen for one part: a `series/size` for each place it has, and the supply pressure. */
export interface AirSetup {
  bar: number
  picks: Readonly<Record<string, { series: string; size: string }>>
}

export const DEFAULT_BAR = 6

/** A setup as a part keeps it, in one string: `bar=6;cylinder=series/size`. Empty when nothing is chosen. */
export function formatAirSetup(s: AirSetup): string {
  const picks = Object.entries(s.picks).map(([slot, p]) => `${slot}=${p.series}/${p.size}`)
  return picks.length ? [`bar=${s.bar}`, ...picks].join(';') : ''
}

/** Reads what {@link formatAirSetup} wrote. Anything that is not one is left out. */
export function parseAirSetup(text: unknown): AirSetup {
  const picks: Record<string, { series: string; size: string }> = {}
  let bar = DEFAULT_BAR
  for (const item of typeof text === 'string' ? text.split(';') : []) {
    const [slot, value, ...more] = item.split('=')
    if (!slot || !value || more.length) continue
    if (slot === 'bar') {
      const v = Number(value)
      if (v > 0 && Number.isFinite(v)) bar = v
      continue
    }
    const [series, size, ...rest] = value.split('/')
    if (series && size && !rest.length && /^[a-z]+$/.test(slot)) picks[slot] = { series, size }
  }
  return { bar, picks }
}

export const sizeKey = (s: CylinderSize | GripperSize): string => s.label ?? String((s as CylinderSize).bore)
