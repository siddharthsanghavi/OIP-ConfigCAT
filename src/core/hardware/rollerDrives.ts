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
  /** the most a channel carries without a break, in amperes; null when the maker's data was not found */
  channelA: number | null
  /** fieldbuses it speaks to the controller */
  fieldbuses: readonly string[]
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
  if (card.channelA !== null && rated !== undefined && rated > card.channelA) {
    out.push({ level: 'error', message: `${roller.name} is rated ${rated} A at ${volts} V, more than the ${card.channelA} A a channel of ${card.name} carries.` })
  }
  return out
}
