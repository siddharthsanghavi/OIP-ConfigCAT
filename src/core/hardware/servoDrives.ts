// Which servo motor, gearhead and drive can move an axis (docs/servo-drives.md). Names no vendor: the products are packs.
// Everything is compared at the axis: newtons and m/s for a linear one, newton metres and rad/s for a table.

/** what a drive feeds a motor from. A 48 V motor and a mains one never share a drive. */
export type ServoSupply = 'dc48' | 'ac400'

export interface ServoMotor {
  id: string
  name: string
  /** `rotary` figures are Nm and rpm, the other two N and m/s */
  kind: 'rotary' | 'linear' | 'cylinder'
  supply: ServoSupply
  /** torque or force it can hold all day, and for a moment */
  rated: number
  peak: number
  /** the drive currents those take, A rms. None for a motor with its drive built in. */
  ratedA?: number
  peakA?: number
  maxSpeed: number
  /** rotor inertia, kg m² (rotary) */
  inertia?: number
  /** limits of a cylinder's own spindle */
  maxAccel?: number
  /** m. For a tubular motor, the longest rod made, which its travel has to stay under. */
  stroke?: number
  flange?: number
  /** It has no peak above `rated`, which is its holding torque, and it takes a stepper drive. */
  stepper?: boolean
  /** The drive is part of the motor, so there is none to choose. */
  builtIn?: boolean
  /** what else the maker asks for */
  note?: string
  /** rpm up to which a rotary motor gives `rated`, where the maker prints it apart from `maxSpeed` */
  ratedSpeed?: number
  /** the maker's name for the flange, or its size in mm */
  frame?: string | number
  source: string
}

/** An actuator sold with its motor and matched to one controller. Its maker rates it by the load it moves. */
export interface ActuatorSet {
  id: string
  name: string
  kind: 'linear' | 'cylinder' | 'table'
  controller: string
  /** how a program reaches the controller */
  link: 'ethercat' | 'iolink'
  /** kg, level and straight up. `lift` is null where the maker gives none. (linear, cylinder) */
  load?: number
  lift?: number | null
  /** kg m² it can turn, and how far round it goes, degrees (table) */
  inertia?: number
  turn?: number
  /** m/s and m/s², or rad/s and rad/s² for a table */
  maxSpeed: number
  maxAccel: number
  /** the longest one made, m, and the stroke past which it no longer reaches `maxSpeed` */
  stroke?: number
  fullSpeedStroke?: number
  flange?: number
  /** the load is for low speeds and falls as the speed rises */
  loadFalls?: boolean
  source: string
}

/** A guide, belt and pulleys sold without a motor. The motor, gearhead and drive are chosen apart from it. */
export interface BeltAxis {
  id: string
  name: string
  /** m the carriage moves in one turn of the pulley */
  feed: number
  /** N the belt can pull with, and N the carriage can carry */
  force: number
  load: number
  maxSpeed: number
  /** the longest travel in one piece, m. None where the maker prints none. */
  travel?: number
  /** N to get the carriage moving */
  friction?: number
  source: string
}

export interface Gearhead {
  id: string
  name: string
  ratio: number
  /** output torque, Nm */
  rated: number
  peak: number
  /** the motor flanges it is made for */
  frames: readonly (string | number)[]
  source: string
}

export interface ServoDrive {
  id: string
  name: string
  supply: ServoSupply
  /** for stepper motors, and only those */
  stepper?: boolean
  /** A rms a channel */
  ratedA: number
  /** null where the maker's product page gives none: the rated current is then the limit here */
  peakA: number | null
  source: string
}

/** The axis to move, as its part is set up. */
export type ServoAxis =
  | { kind: 'linear' | 'belt' | 'cylinder'; mass: number; speed: number; accel: number; /** 0 level .. 1 straight up */ rise: number; /** m a pulley turn (belt) */ feed: number; /** m */ stroke: number }
  | { kind: 'table'; mass: number; /** m */ radius: number; /** rad/s, rad/s² */ speed: number; accel: number }

export interface ServoSetup {
  motor: string
  /** '' for none */
  gear: string
  /** BUILT_IN for a motor or an actuator that comes with its own */
  drive: string
  /** the belt axis the motor turns, if one is chosen. `motor` is then '' until one is. */
  axis?: string
}

export interface ServoFit {
  unit: 'N' | 'Nm'
  /** to hold the load still, and to hold and accelerate it */
  need: { rated: number; peak: number }
  have: { rated: number; peak: number; speed: number }
  problems: string[]
  notes: string[]
}

const G = 9.81

/** the drive of a setup that has none to choose: a ready-made actuator, or a motor with its drive built in */
export const BUILT_IN = 'set'

/** The part's numeric and text params as an axis, or null for a part that is none. `rotationX` / `rotationZ` are its tilt. */
export function servoAxisOf(has: (key: string) => boolean, num: (key: string) => number, text: (key: string) => string, rotationX = 0, rotationZ = 0): ServoAxis | null {
  if (!has('servoSetup')) return null
  if (has('diameter')) return { kind: 'table', mass: num('movingMass'), radius: num('diameter') / 2, speed: (num('speed') * Math.PI) / 180, accel: (num('accel') * Math.PI) / 180 }
  const cylinder = has('stroke')
  return {
    kind: cylinder ? 'cylinder' : text('drive') === 'belt' ? 'belt' : 'linear',
    mass: num('movingMass'),
    speed: num('speed'),
    accel: num('accel'),
    rise: Math.abs(Math.sin(rotationZ) * Math.cos(rotationX)),
    feed: cylinder ? 0 : num('feed'),
    stroke: cylinder ? num('stroke') : has('travel') ? num('travel') : 0,
  }
}

export const motorKindOf = (axis: ServoAxis): ServoMotor['kind'] => (axis.kind === 'table' || axis.kind === 'belt' ? 'rotary' : axis.kind)

/** Ids start with the maker's name. A drive reads its own maker's encoders, so only products of one maker are paired. */
const makerOf = (x: { id: string }): string => x.id.slice(0, x.id.indexOf('-'))
export const drivesFor = (motor: ServoMotor, drives: readonly ServoDrive[]): ServoDrive[] => 
  motor.builtIn ? [] : drives.filter((d) => makerOf(d) === makerOf(motor) && !d.stepper === !motor.stepper)
export const gearsFor = (motor: ServoMotor, gears: readonly Gearhead[]): Gearhead[] =>
  motor.kind === 'rotary' ? gears.filter((g) => makerOf(g) === makerOf(motor) && motor.frame !== undefined && g.frames.includes(motor.frame)) : []

export const setKindOf = (axis: ServoAxis): ActuatorSet['kind'] => (axis.kind === 'belt' ? 'linear' : axis.kind)

const say = (n: number): string => (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2))

/** What the axis needs and what the chain can give, with what stops it working. Guide friction and gear losses are left out.
 *  `drive` is null for a motor with its own. */
export function checkServo(axis: ServoAxis, motor: ServoMotor, gear: Gearhead | null, drive: ServoDrive | null): ServoFit {
  const unit = axis.kind === 'table' ? 'Nm' : 'N'
  const speedUnit = axis.kind === 'table' ? 'rad/s' : 'm/s'
  const problems: string[] = []
  const notes: string[] = []
  const ratio = gear?.ratio ?? 1

  // the drive's current sets how much of the motor there is, the force going with the current
  const ratedA = motor.ratedA ?? 0
  const peakA = motor.peakA ?? ratedA
  const drivePeakA = drive ? (drive.peakA ?? drive.ratedA) : Infinity
  const rated = motor.rated * (drive && drive.ratedA < ratedA ? drive.ratedA / ratedA : 1)
  const peak = drivePeakA >= peakA ? motor.peak : drivePeakA <= ratedA ? rated : motor.rated + ((motor.peak - motor.rated) * (drivePeakA - ratedA)) / (peakA - ratedA)

  // from the motor shaft to the axis
  const perTurn = axis.kind === 'belt' ? (2 * Math.PI) / axis.feed : 1
  const rotary = motor.kind === 'rotary'
  const geared = (t: number, cap: number | undefined): number => (rotary ? Math.min(t * ratio, cap ?? Infinity) * perTurn : t)
  const have = {
    rated: geared(rated, gear?.rated),
    peak: geared(peak, gear?.peak),
    speed: rotary ? (motor.maxSpeed * 2 * Math.PI) / 60 / ratio / perTurn : motor.maxSpeed,
  }

  const rotor = rotary ? (motor.inertia ?? 0) * ratio * ratio * perTurn * perTurn : 0
  // a table's load is counted at the rim, the worst place for it
  const inertia = (axis.kind === 'table' ? axis.mass * axis.radius * axis.radius : axis.mass) + rotor
  const hold = axis.kind === 'table' ? 0 : axis.mass * G * axis.rise
  const need = { rated: hold, peak: hold + inertia * axis.accel }

  if (drive && motor.supply !== drive.supply) problems.push(`${motor.name} runs on ${motor.supply === 'dc48' ? '48 V DC' : '400 V AC'}, and ${drive.name} supplies ${drive.supply === 'dc48' ? '48 V DC' : '400 V AC'}.`)
  if (need.peak > have.peak) problems.push(`Speeding up takes ${say(need.peak)} ${unit}, and this set gives ${say(have.peak)} ${unit} at most. Lower the acceleration or choose a larger set.`)
  if (need.rated > have.rated) problems.push(`Holding the load takes ${say(need.rated)} ${unit}, and this set can hold ${say(have.rated)} ${unit} without overheating.`)
  if (axis.speed > have.speed * 1.0001) problems.push(`The speed is set to ${say(axis.speed)} ${speedUnit}, and this set reaches ${say(have.speed)} ${speedUnit}.`)
  if (motor.maxAccel && axis.accel > motor.maxAccel) problems.push(`The acceleration is set to ${say(axis.accel)} m/s², and the spindle is made for ${say(motor.maxAccel)} m/s².`)
  if (motor.stroke && axis.kind === 'cylinder' && axis.stroke > motor.stroke + 1e-9) problems.push(`The stroke is set to ${say(axis.stroke * 1000)} mm, and this cylinder has ${say(motor.stroke * 1000)} mm.`)
  if (motor.stroke && axis.kind === 'linear' && axis.stroke >= motor.stroke) problems.push(`The travel is set to ${say(axis.stroke * 1000)} mm, and the longest rod made for this motor is ${say(motor.stroke * 1000)} mm.`)

  if (motor.note) notes.push(motor.note)
  if (motor.stepper) notes.push('Only the holding torque is counted. A stepper gives less the faster it turns, so check the maker\'s torque curve at this speed.')
  if (!drive || motor.supply === drive.supply) {
    if (drive && motor.stepper) {
      if (drive.ratedA < ratedA) notes.push(`The motor is rated ${ratedA} A, and the drive gives ${drive.ratedA} A, so its full holding torque is not reached.`)
    } else if (drive && drive.peakA === null) notes.push(`The product page for ${drive.name} gives no peak current, so only its rated ${drive.ratedA} A is counted.`)
    else if (drive && drivePeakA < peakA) notes.push(`The motor can take ${peakA} A for a moment, and the drive gives ${drive.peakA} A, so the motor's full peak is not reached.`)
    if (motor.ratedSpeed && axis.speed > (have.speed * motor.ratedSpeed) / motor.maxSpeed) notes.push(`This speed turns the motor faster than ${motor.ratedSpeed} rpm, the speed its torque is given for. It gives less above that.`)
    if (need.peak <= have.peak && need.peak > have.rated) notes.push('Speeding up takes more than the set can give all day. Check how often it moves.')
  }
  return { unit, need, have, problems, notes }
}

/** What stops a ready-made actuator moving this axis, by the limits its maker prints. */
export function checkActuator(axis: ServoAxis, set: ActuatorSet): { problems: string[]; notes: string[] } {
  const problems: string[] = []
  const notes: string[] = []
  const table = axis.kind === 'table'
  const speedUnit = table ? 'rad/s' : 'm/s'
  if (table) {
    // counted at the rim, as checkServo does
    const inertia = axis.mass * axis.radius * axis.radius
    if (inertia > (set.inertia ?? 0)) problems.push(`The table's inertia is ${+inertia.toPrecision(3)} kg m² with the moving mass at its rim, and this actuator turns ${set.inertia ?? 0} kg m².`)
    if (set.turn) notes.push(`This actuator turns ${set.turn}° and then has to turn back. The simulated table turns on without end.`)
  } else {
    // a maker rates level and upright only, so any slope counts as upright
    const sloped = axis.rise > 0.01
    const limit = sloped ? set.lift : set.load
    if (limit === null || limit === undefined) problems.push(`${set.name} has no published load for an axis that is not level.`)
    else if (axis.mass > limit) problems.push(`The moving mass is ${say(axis.mass)} kg, and this actuator moves ${say(limit)} kg ${sloped ? 'when it is not level' : 'level'}.`)
    if (set.stroke && axis.stroke > set.stroke + 1e-9) problems.push(`The stroke is set to ${say(axis.stroke * 1000)} mm, and the longest one made is ${say(set.stroke * 1000)} mm.`)
    if (set.fullSpeedStroke && axis.stroke > set.fullSpeedStroke + 1e-9) notes.push(`Past a stroke of ${say(set.fullSpeedStroke * 1000)} mm it no longer reaches its top speed. Check the catalogue for this length.`)
  }
  if (axis.speed > set.maxSpeed * 1.0001) problems.push(`The speed is set to ${say(axis.speed)} ${speedUnit}, and this actuator reaches ${say(set.maxSpeed)} ${speedUnit}.`)
  if (axis.accel > set.maxAccel * 1.0001) problems.push(`The acceleration is set to ${say(axis.accel)} ${speedUnit}², and this actuator allows ${say(set.maxAccel)} ${speedUnit}².`)
  if (set.loadFalls) notes.push('The load it can move falls as the speed rises. Check the maker\'s speed and load graph.')
  if (set.link === 'iolink') notes.push('It is controlled over IO-Link or digital signals, so an EtherCAT line needs an IO-Link master.')
  return { problems, notes }
}

/** What stops a belt axis without its motor moving this axis, by the limits its maker prints. */
export function checkBeltAxis(axis: Exclude<ServoAxis, { kind: 'table' }>, unit: BeltAxis): { problems: string[]; notes: string[] } {
  const problems: string[] = []
  const notes: string[] = []
  const weight = axis.mass * G
  const pull = weight * axis.rise + axis.mass * axis.accel + (unit.friction ?? 0)
  if (pull > unit.force) problems.push(`Speeding up pulls the belt with ${say(pull)} N, and ${unit.name} is made for ${say(unit.force)} N. Lower the acceleration or choose a larger one.`)
  if (weight > unit.load) problems.push(`The moving mass weighs ${say(weight)} N, and the carriage of ${unit.name} takes ${say(unit.load)} N.`)
  if (axis.speed > unit.maxSpeed * 1.0001) problems.push(`The speed is set to ${say(axis.speed)} m/s, and ${unit.name} is made for ${say(unit.maxSpeed)} m/s.`)
  if (unit.travel && axis.stroke > unit.travel + 1e-9) problems.push(`The travel is set to ${say(axis.stroke * 1000)} mm, and ${unit.name} reaches ${say(unit.travel * 1000)} mm in one piece.`)
  if (Math.abs(axis.feed - unit.feed) > 1e-6) problems.push(`Belt travel per pulley turn is set to ${+(axis.feed * 1000).toFixed(1)} mm, and ${unit.name} moves ${+(unit.feed * 1000).toFixed(1)} mm a turn.`)
  if (!unit.travel) notes.push(`The catalogue gives no longest travel for ${unit.name}.`)
  notes.push('A load that is not over the middle of the carriage also tips it. Check the catalogue\'s moment loads, and how the motor or gearhead is mounted.')
  return { problems, notes }
}

/** The smallest gearhead and drive that run this motor on this axis, or the ones with the least against them. */
export function suggestServo(axis: ServoAxis, motor: ServoMotor, gears: readonly Gearhead[], drives: readonly ServoDrive[]): ServoSetup {
  const gearing: (Gearhead | null)[] = motor.kind === 'rotary' ? [null, ...gearsFor(motor, gears).sort((a, b) => a.ratio - b.ratio || a.rated - b.rated)] : [null]
  const bySize: (ServoDrive | null)[] = motor.builtIn ? [null] : drivesFor(motor, drives).filter((d) => d.supply === motor.supply).sort((a, b) => a.ratedA - b.ratedA)
  let best: { setup: ServoSetup; against: number } | null = null
  for (const drive of bySize) {
    for (const gear of gearing) {
      const fit = checkServo(axis, motor, gear, drive)
      // a short fall in force is ranked by how short it is, so the largest set wins where none is enough
      const against = fit.problems.length * 1000 + (fit.problems.length ? Math.min(999, fit.need.peak / fit.have.peak) : 0) + (drive && drive.ratedA < (motor.ratedA ?? 0) ? 0.5 : 0)
      if (!best || against < best.against) best = { setup: { motor: motor.id, gear: gear?.id ?? '', drive: drive?.id ?? BUILT_IN }, against }
    }
  }
  return best?.setup ?? { motor: motor.id, gear: '', drive: drives[0]!.id }
}

export const setupOfActuator = (set: ActuatorSet): ServoSetup => ({ motor: set.id, gear: '', drive: BUILT_IN })

export const formatServoSetup = (s: ServoSetup): string => `${s.motor}/${s.gear}/${s.drive}${s.axis ? `/${s.axis}` : ''}`

export function parseServoSetup(text: unknown): ServoSetup | null {
  const [motor = '', gear = '', drive = '', axis = '', ...rest] = typeof text === 'string' ? text.split('/') : []
  return rest.length === 0 && ((motor && drive) || (axis && !motor && !drive)) ? { motor, gear, drive, ...(axis ? { axis } : {}) } : null
}
