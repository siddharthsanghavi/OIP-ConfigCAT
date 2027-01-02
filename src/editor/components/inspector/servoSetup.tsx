// Motor and Drive: the real servo products a servo axis is built with, and whether they can move it as it is set up
// (docs/servo-drives.md). It names vendors, so the unbranded build has an empty module in this one's place
// (scripts/lib/edition-plugin.mjs).
import type { ParamSpec, PartInstance } from '../../../core/types'
import { BELT_AXES } from '../../../core/hardware/packs/beltAxes'
import { ACTUATOR_SETS, MORE_DRIVES, MORE_GEARHEADS, MORE_MOTORS } from '../../../core/hardware/packs/electricActuators'
import { GEARHEADS, SERVO_DRIVES, SERVO_MOTORS } from '../../../core/hardware/packs/servoDrives'
import { BUILT_IN, checkActuator, checkBeltAxis, checkServo, drivesFor, formatServoSetup, gearsFor, motorKindOf, parseServoSetup, servoAxisOf, setKindOf, setupOfActuator, suggestServo } from '../../../core/hardware/servoDrives'
import type { ServoSetup } from '../../../core/hardware/servoDrives'
import { defineMessages, t } from '../../../core/i18n'
import type { Update } from './shared'

const MOTORS = [...SERVO_MOTORS, ...MORE_MOTORS]
const GEARS = [...GEARHEADS, ...MORE_GEARHEADS]
const DRIVES = [...SERVO_DRIVES, ...MORE_DRIVES]

const M = defineMessages('servoSetup', {
  title: 'Motor and Drive',
  motor: 'Motor',
  actuator: 'Cylinder',
  belt: 'Guide and belt',
  beltMoves: 'Carries up to {load} N, and its belt pulls up to {force} N',
  gear: 'Gearhead',
  drive: 'Drive',
  notChosen: 'Not chosen',
  noGear: 'None',
  accelerate: 'To speed up: needs {need} {unit}, has {have} {unit}',
  hold: 'To hold: needs {need} {unit}, has {have} {unit}',
  fits: 'The published figures fit this axis.',
  builtIn: 'The drive is built into the motor.',
  leftOut: 'Friction, gear losses and the gearhead\'s top input speed are not counted.',
  sets: 'Actuators with their own controller',
  motors: 'Motors',
  moves: 'Moves up to {load} kg level, with its {controller}',
  lifts: 'Moves up to {lift} kg when it is not level',
  turns: 'Turns up to {inertia} kg m², with its {controller}',
  setLeftOut: 'The maker\'s load needs a guide beside the rod.',
  atRim: 'The moving mass is counted at the table\'s rim.',
})

const shown = (n: number): string => (n >= 100 ? n.toFixed(0) : n.toFixed(1))

const rows = (list: readonly { id: string; name: string }[]) =>
  list.map((o) => (
    <option key={o.id} value={o.id}>
      {o.name}
    </option>
  ))

function Pick({ name, label, value, none, options, sets = [], onPick }: { name: string; label: string; value: string; none?: string; options: readonly { id: string; name: string }[]; sets?: readonly { id: string; name: string }[]; onPick: (id: string) => void }) {
  return (
    <div className="prop-row" data-servo={name}>
      <label className="field">
        <span className="field-label">{label}</span>
        <span className="field-control">
          <select value={value} onChange={(e) => onPick(e.target.value)}>
            {none !== undefined && <option value="">{none}</option>}
            {sets.length > 0 ? (
              <>
                <optgroup label={t(M.motors)}>{rows(options)}</optgroup>
                <optgroup label={t(M.sets)}>{rows(sets)}</optgroup>
              </>
            ) : (
              rows(options)
            )}
          </select>
        </span>
      </label>
    </div>
  )
}

function Verdict({ problems, notes }: { problems: readonly string[]; notes: readonly string[] }) {
  return (
    <>
      {problems.map((p) => (
        <p key={p} className="servo-setup-problem" role="alert">
          {p}
        </p>
      ))}
      {problems.length === 0 && <p className="servo-setup-ok">{t(M.fits)}</p>}
      {notes.map((n) => (
        <p key={n} className="inspector-hint">
          {n}
        </p>
      ))}
    </>
  )
}

/** For one selected part that keeps a servo setup (a hidden `servoSetup` param). `specs` is every param it has. */
export function ServoSetupSection({ part, specs, update }: { part: PartInstance; specs: readonly ParamSpec[]; update: Update }) {
  const params = (part.params ?? {}) as Record<string, unknown>
  const valueOf = (key: string): unknown => {
    const spec = specs.find((s) => s.key === key)
    return params[key] ?? (spec && 'default' in spec ? spec.default : undefined)
  }
  const num = (key: string): number => Number(valueOf(key) ?? 0)
  const axis = servoAxisOf((key) => specs.some((s) => s.key === key), num, (key) => String(valueOf(key) ?? ''), part.rotationX, part.rotationZ)
  if (!axis) return null

  const kind = motorKindOf(axis)
  const sets = ACTUATOR_SETS.filter((a) => a.kind === setKindOf(axis))
  const motors = MOTORS.filter((m) => m.kind === kind)
  const setup = parseServoSetup(params.servoSetup)
  // a motor of another kind is left from before the axis's own Drive was changed
  const motor = motors.find((m) => m.id === setup?.motor)
  const set = setup?.drive === BUILT_IN ? sets.find((a) => a.id === setup.motor) : undefined
  const gears = motor ? gearsFor(motor, GEARS) : []
  const drives = motor ? drivesFor(motor, DRIVES) : []
  const gear = gears.find((g) => g.id === setup?.gear) ?? null
  const drive = drives.find((d) => d.id === setup?.drive)

  const unit = axis.kind === 'belt' && !set ? BELT_AXES.find((b) => b.id === setup?.axis) : undefined
  const unitFit = unit && axis.kind === 'belt' ? checkBeltAxis(axis, unit) : null

  const write = (next: ServoSetup | null, more: Record<string, number> = {}): void =>
    update('Set Motor and Drive', 'servoSetup', (p) => ({ ...p, params: { ...p.params, servoSetup: next ? formatServoSetup(next) : '', ...more } }) as PartInstance)
  // the part is held to what the actuator allows. Its load is left as it is, and checked.
  const pickSet = (id: string): void => {
    const picked = sets.find((a) => a.id === id)!
    const sized: Record<string, number> = {}
    const inPart = axis.kind === 'table' ? 180 / Math.PI : 1 // a table's speed is kept in degrees
    sized.speed = Math.min(num('speed'), Math.floor(picked.maxSpeed * inPart * 1000 + 1e-6) / 1000)
    sized.accel = Math.min(num('accel'), Math.floor(picked.maxAccel * inPart * 1000 + 1e-6) / 1000)
    const travel = axis.kind === 'cylinder' ? 'stroke' : 'travel'
    if (picked.stroke) sized[travel] = Math.min(num(travel), picked.stroke)
    if (picked.flange) sized.flange = picked.flange
    write(setupOfActuator(picked), sized)
  }
  const pickMotor = (id: string): void => {
    if (sets.some((a) => a.id === id)) return pickSet(id)
    const picked = motors.find((m) => m.id === id)
    if (!picked) return write(unit ? { motor: '', gear: '', drive: '', axis: unit.id } : null)
    // a cylinder comes in one size: the part takes its stroke and body, and is held to its speed and acceleration
    const sized: Record<string, number> = picked.kind === 'cylinder' ? { stroke: picked.stroke!, flange: picked.flange!, speed: Math.min(num('speed'), picked.maxSpeed), accel: Math.min(num('accel'), picked.maxAccel!) } : {}
    const as = axis.kind === 'cylinder' ? { ...axis, ...sized } : axis
    write({ ...suggestServo(as, picked, GEARS, DRIVES), ...(unit ? { axis: unit.id } : {}) }, sized)
  }
  // a belt axis fixes the pulley, so the gearhead and drive of a motor already chosen are looked for again
  const pickUnit = (id: string): void => {
    const picked = BELT_AXES.find((b) => b.id === id)
    if (!picked) return write(motor && setup ? { motor: setup.motor, gear: setup.gear, drive: setup.drive } : null)
    if (axis.kind !== 'belt') return
    const sized: Record<string, number> = { feed: picked.feed, speed: Math.min(num('speed'), picked.maxSpeed) }
    if (picked.travel) sized.travel = Math.min(num('travel'), picked.travel)
    const chain = motor ? suggestServo({ ...axis, feed: picked.feed, speed: sized.speed! }, motor, GEARS, DRIVES) : { motor: '', gear: '', drive: '' }
    write({ ...chain, axis: picked.id }, sized)
  }

  const fit = motor && (drive || motor.builtIn) ? checkServo(axis, motor, gear, drive ?? null) : null
  const setFit = set ? checkActuator(axis, set) : null
  return (
    <section className="servo-setup" data-testid="servo-setup">
      <h4>{t(M.title)}</h4>
      {axis.kind === 'belt' && !set && <Pick name="axis" label={t(M.belt)} value={unit?.id ?? ''} none={t(M.notChosen)} options={BELT_AXES} onPick={pickUnit} />}
      {unit && unitFit && (
        <>
          <ul className="servo-setup-sums">
            <li>{t(M.beltMoves, { load: unit.load, force: unit.force })}</li>
          </ul>
          <Verdict {...unitFit} />
        </>
      )}
      <Pick name="motor" label={t(kind === 'cylinder' ? M.actuator : M.motor)} value={set?.id ?? motor?.id ?? ''} none={t(M.notChosen)} options={motors} sets={sets} onPick={pickMotor} />
      {setup && motor && fit && (
        <>
          {kind === 'rotary' && <Pick name="gear" label={t(M.gear)} value={gear?.id ?? ''} none={t(M.noGear)} options={gears} onPick={(id) => write({ ...setup, gear: id })} />}
          {drive && <Pick name="drive" label={t(M.drive)} value={drive.id} options={drives} onPick={(id) => write({ ...setup, drive: id })} />}
          {motor.builtIn && <p className="inspector-hint">{t(M.builtIn)}</p>}
          <ul className="servo-setup-sums">
            <li>{t(M.accelerate, { need: shown(fit.need.peak), have: shown(fit.have.peak), unit: fit.unit })}</li>
            {fit.need.rated > 0.05 && <li>{t(M.hold, { need: shown(fit.need.rated), have: shown(fit.have.rated), unit: fit.unit })}</li>}
          </ul>
          <Verdict {...fit} />
          <p className="inspector-hint">{axis.kind === 'table' ? `${t(M.atRim)} ${t(M.leftOut)}` : t(M.leftOut)}</p>
        </>
      )}
      {set && setFit && (
        <>
          <ul className="servo-setup-sums">
            {set.inertia !== undefined && <li>{t(M.turns, { inertia: set.inertia, controller: set.controller })}</li>}
            {set.load !== undefined && <li>{t(M.moves, { load: set.load, controller: set.controller })}</li>}
            {set.lift && <li>{t(M.lifts, { lift: set.lift })}</li>}
          </ul>
          <Verdict {...setFit} />
          {axis.kind !== 'linear' && axis.kind !== 'belt' && <p className="inspector-hint">{t(axis.kind === 'table' ? M.atRim : M.setLeftOut)}</p>}
        </>
      )}
    </section>
  )
}
