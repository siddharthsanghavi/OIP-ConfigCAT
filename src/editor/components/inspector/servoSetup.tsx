// Motor and Drive: the real servo products a servo axis is built with, and whether they can move it as it is set up
// (docs/servo-drives.md). It names vendors, so the unbranded build has an empty module in this one's place
// (scripts/lib/edition-plugin.mjs).
import type { ParamSpec, PartInstance } from '../../../core/types'
import { GEARHEADS, SERVO_DRIVES, SERVO_MOTORS } from '../../../core/hardware/packs/servoDrives'
import { checkServo, formatServoSetup, motorKindOf, parseServoSetup, servoAxisOf, suggestServo } from '../../../core/hardware/servoDrives'
import type { ServoSetup } from '../../../core/hardware/servoDrives'
import { defineMessages, t } from '../../../core/i18n'
import type { Update } from './shared'

const M = defineMessages('servoSetup', {
  title: 'Motor and Drive',
  motor: 'Motor',
  actuator: 'Cylinder',
  gear: 'Gearhead',
  drive: 'Drive',
  notChosen: 'Not chosen',
  noGear: 'None',
  accelerate: 'To speed up: needs {need} {unit}, has {have} {unit}',
  hold: 'To hold: needs {need} {unit}, has {have} {unit}',
  fits: 'The published figures fit this axis.',
  leftOut: 'Friction, gear losses and the gearhead\'s top input speed are not counted.',
  atRim: 'The moving mass is counted at the table\'s rim.',
})

const shown = (n: number): string => (n >= 100 ? n.toFixed(0) : n.toFixed(1))

function Pick({ name, label, value, none, options, onPick }: { name: string; label: string; value: string; none?: string; options: readonly { id: string; name: string }[]; onPick: (id: string) => void }) {
  return (
    <div className="prop-row" data-servo={name}>
      <label className="field">
        <span className="field-label">{label}</span>
        <span className="field-control">
          <select value={value} onChange={(e) => onPick(e.target.value)}>
            {none !== undefined && <option value="">{none}</option>}
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </span>
      </label>
    </div>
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
  const motors = SERVO_MOTORS.filter((m) => m.kind === kind)
  const setup = parseServoSetup(params.servoSetup)
  // a motor of another kind is left from before the axis's own Drive was changed
  const motor = motors.find((m) => m.id === setup?.motor)
  const gear = GEARHEADS.find((g) => g.id === setup?.gear) ?? null
  const drive = SERVO_DRIVES.find((d) => d.id === setup?.drive)

  const write = (next: ServoSetup | null, more: Record<string, number> = {}): void =>
    update('Set Motor and Drive', 'servoSetup', (p) => ({ ...p, params: { ...p.params, servoSetup: next ? formatServoSetup(next) : '', ...more } }) as PartInstance)
  const pickMotor = (id: string): void => {
    const picked = motors.find((m) => m.id === id)
    if (!picked) return write(null)
    // a cylinder comes in one size: the part takes its stroke and body, and is held to its speed and acceleration
    const sized: Record<string, number> = picked.kind === 'cylinder' ? { stroke: picked.stroke!, flange: picked.flange!, speed: Math.min(num('speed'), picked.maxSpeed), accel: Math.min(num('accel'), picked.maxAccel!) } : {}
    const as = axis.kind === 'cylinder' ? { ...axis, ...sized } : axis
    write(suggestServo(as, picked, GEARHEADS, SERVO_DRIVES), sized)
  }

  const fit = motor && drive ? checkServo(axis, motor, gear, drive) : null
  return (
    <section className="servo-setup" data-testid="servo-setup">
      <h4>{t(M.title)}</h4>
      <Pick name="motor" label={t(kind === 'cylinder' ? M.actuator : M.motor)} value={motor?.id ?? ''} none={t(M.notChosen)} options={motors} onPick={pickMotor} />
      {setup && motor && drive && fit && (
        <>
          {kind === 'rotary' && <Pick name="gear" label={t(M.gear)} value={gear?.id ?? ''} none={t(M.noGear)} options={GEARHEADS} onPick={(id) => write({ ...setup, gear: id })} />}
          <Pick name="drive" label={t(M.drive)} value={drive.id} options={SERVO_DRIVES} onPick={(id) => write({ ...setup, drive: id })} />
          <ul className="servo-setup-sums">
            <li>{t(M.accelerate, { need: shown(fit.need.peak), have: shown(fit.have.peak), unit: fit.unit })}</li>
            {fit.need.rated > 0.05 && <li>{t(M.hold, { need: shown(fit.need.rated), have: shown(fit.have.rated), unit: fit.unit })}</li>}
          </ul>
          {fit.problems.map((p) => (
            <p key={p} className="servo-setup-problem" role="alert">
              {p}
            </p>
          ))}
          {fit.problems.length === 0 && <p className="servo-setup-ok">{t(M.fits)}</p>}
          {fit.notes.map((n) => (
            <p key={n} className="inspector-hint">
              {n}
            </p>
          ))}
          <p className="inspector-hint">{axis.kind === 'table' ? `${t(M.atRim)} ${t(M.leftOut)}` : t(M.leftOut)}</p>
        </>
      )}
    </section>
  )
}
