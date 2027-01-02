// Motor rollers and the drive cards that run them: how fast a roller carries, and whether a card can run it
// (docs/roller-drives.md). Pure data in, plain results out. Nothing here names a vendor; a vendor's rollers and cards are
// a pack of the same shape.

/**
 * How a card and a roller talk.
 * `phases`: the card commutates the motor and drives its three phases, so the roller has no electronics of its own.
 * `analog`: the roller has its own motor controller, and takes a direction and a speed voltage.
 * `canopen`: the roller has its own motor controller, on a CANopen bus.
 */
export type RollerInterface = 'phases' | 'analog' | 'canopen'

/** One gearing of a roller as its maker lists it, with its surface speeds in m/s. */
export interface SpeedCode {
  code: string
  min: number
  max: number
}

export interface MotorRoller {
  id: string
  name: string
  interface: RollerInterface
  diameterMm: number
  /** supply voltages it is made for, V DC */
  volts: readonly number[]
  /** rated current by supply voltage, in amperes */
  ratedA: Readonly<Record<number, number>>
  /** the motor's speed range, and the gear ratios it is sold with; null when the maker's data was not found */
  motorRpm: readonly [min: number, max: number] | null
  gears: readonly number[]
  /** the maker's own speed table, where it publishes one: a row for each speed code the roller is ordered with */
  codes?: readonly SpeedCode[]
  /** where the figures are from */
  source: string
}

export interface DriveCard {
  id: string
  name: string
  interface: RollerInterface
  /** motor rollers one card runs, which is also the zones it controls */
  channels: number
  /** motor supply voltages it takes, V DC */
  volts: readonly number[]
  /** the most a channel carries without a break, in amperes, by supply voltage */
  channelA: Readonly<Record<number, number>>
  /** fieldbuses it speaks to the controller */
  fieldbuses: readonly string[]
  /** what the card's own settings and signals are called, for the person who sets it up; absent when not found */
  setup?: {
    /** the card setting for each way the conveyor is run (the part's `control` and `release`) */
    modes: { plc: string; train: string; singulated: string }
    /** the names of a channel's signals: start and stop (left out where the speed does it), the speed, and the photo-eyes */
    run?: string
    speed: string
    eyes: string
  }
  source: string
}

export interface PairingProblem {
  level: 'error' | 'warning'
  message: string
}

/** The slowest and fastest a roller carries with one of its gear ratios, in m/s at its surface; null without its data. */
export function rollerSpeedRange(roller: MotorRoller, gear: number): { min: number; max: number } | null {
  if (!roller.motorRpm || !roller.gears.includes(gear)) return null
  const at = (rpm: number): number => ((rpm / gear) * Math.PI * (roller.diameterMm / 1000)) / 60
  return { min: at(roller.motorRpm[0]), max: at(roller.motorRpm[1]) }
}

const list = (v: readonly number[]): string => `${v.join(' or ')} V`

/** What stops `card` running `roller` at `volts`. Empty means nothing found, not that either maker has approved the pair. */
export function checkDrivePairing(roller: MotorRoller, card: DriveCard, volts: number): PairingProblem[] {
  const out: PairingProblem[] = []
  if (roller.interface !== card.interface) {
    const message =
      card.interface === 'phases'
        ? `${card.name} drives the motor's phases itself, and ${roller.name} has a motor controller built in.`
        : roller.interface === 'phases'
          ? `${roller.name} has no motor controller of its own, and ${card.name} needs one in the roller.`
          : `${card.name} controls rollers over ${card.interface === 'analog' ? 'analog signals' : 'CANopen'}, and ${roller.name} takes ${roller.interface === 'analog' ? 'analog signals' : 'CANopen'}.`
    out.push({ level: 'error', message })
  }
  if (!roller.volts.includes(volts)) out.push({ level: 'error', message: `${roller.name} runs on ${list(roller.volts)}, not ${volts} V.` })
  if (!card.volts.includes(volts)) out.push({ level: 'error', message: `${card.name} supplies ${list(card.volts)}, not ${volts} V.` })
  const rated = roller.ratedA[volts]
  const channel = card.channelA[volts]
  if (channel !== undefined && rated !== undefined && rated > channel) {
    out.push({ level: 'error', message: `${roller.name} is rated ${rated} A at ${volts} V, more than the ${channel} A a channel of ${card.name} carries.` })
  }
  return out
}

/** The gearings to offer for a roller: the maker's table, or one worked out for each gear ratio. */
export function speedCodesOf(roller: MotorRoller): SpeedCode[] {
  if (roller.codes) return [...roller.codes]
  return roller.gears.flatMap((gear) => {
    const range = rollerSpeedRange(roller, gear)
    return range ? [{ code: `${gear}:1`, ...range }] : []
  })
}

/** The rollers and cards chosen for one conveyor, by their ids in a catalogue. */
export interface DriveSetup {
  roller: string
  code: string
  volts: number
  card: string
}

/** A setup as a part keeps it, in one string: `roller/code/volts/card`. */
export const formatDriveSetup = (s: DriveSetup): string => [s.roller, s.code, s.volts, s.card].join('/')

/** Reads what {@link formatDriveSetup} wrote; null for no setup, or for text that is not one. */
export function parseDriveSetup(text: unknown): DriveSetup | null {
  if (typeof text !== 'string') return null
  const [roller, code, volts, card, ...more] = text.split('/')
  const v = Number(volts)
  return roller && code && card && more.length === 0 && Number.isFinite(v) && v > 0 ? { roller, code, volts: v, card } : null
}

/** Which card and channel, both counted from 1, runs each zone when the cards are filled in order along the bed. */
export const zoneChannels = (zones: number, card: DriveCard): { zone: number; card: number; channel: number }[] =>
  Array.from({ length: zones }, (_, i) => ({ zone: i + 1, card: Math.floor(i / card.channels) + 1, channel: (i % card.channels) + 1 }))

/**
 * The setup to start from when a roller is picked: the slowest gearing that still reaches `speed` (it pulls the hardest),
 * and the first card with nothing against it. `fastest` is the most the conveyor can be set to, in m/s.
 */
export function suggestDriveSetup(roller: MotorRoller, cards: readonly DriveCard[], speed: number, fastest: number): DriveSetup | null {
  const codes = speedCodesOf(roller).filter((c) => c.max <= fastest).sort((a, b) => a.max - b.max)
  const code = codes.find((c) => c.max >= speed) ?? codes[codes.length - 1]
  if (!code) return null
  for (const volts of roller.volts) {
    const card = cards.find((c) => checkDrivePairing(roller, c, volts).length === 0)
    if (card) return { roller: roller.id, code: code.code, volts, card: card.id }
  }
  return null
}
