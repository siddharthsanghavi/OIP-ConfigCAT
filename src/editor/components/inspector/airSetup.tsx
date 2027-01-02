// Air hardware: which cylinders, slides, gripper or valve terminal a pneumatic part is built with (docs/pneumatics.md).
// Choosing a size sets the part's bore, rod or jaw stroke, and this says what it can push and hold, and what it is set to
// do that the maker does not list. It names vendors, so the unbranded build has an empty module in this one's place
// (scripts/lib/edition-plugin.mjs).
import type { ReactNode } from 'react'
import type { ParamSpec, PartInstance } from '../../../core/types'
import { CYLINDERS, GRIPPERS, VALVE_TERMINALS } from '../../../core/hardware/packs/pneumatics'
import {
  airPerCycle, checkCylinder, checkGripper, cylinderForce, formatAirSetup, GRIP_FRICTION, GRIP_SAFETY, gripForce, gripLoad, parseAirSetup, sizeKey, terminalShortfall,
} from '../../../core/hardware/pneumatics'
import type { AirProblem, AirSetup, CylinderSeries, GripperSeries } from '../../../core/hardware/pneumatics'
import { defineMessages, t } from '../../../core/i18n'
import type { Update } from './shared'

const M = defineMessages('airSetup', {
  title: 'Air Hardware',
  undo: 'Set Air Hardware',
  none: 'Not chosen',
  cylinder: 'Cylinder',
  slide: 'Horizontal slide',
  lift: 'Vertical slide',
  grip: 'Gripper',
  terminal: 'Valve terminal',
  size: 'Size',
  pressure: 'Air pressure',
  bore: 'Bore {bore} mm',
  sized: 'Size {size}',
  force: 'Pushes {out} N and pulls {in} N in theory. Uses {air} l of air a cycle, without the tubes.',
  hold: 'Closes with {force} N, which holds about {kg} kg by friction (pads {friction}, safety factor {safety}).',
  stroke: 'The stroke is set to {asked} mm. This size is listed from {min} to {max} mm.',
  speed: 'A speed is set to {asked} m/s. This series is listed from {min} to {max} m/s.',
  tooMuch: 'The air is at {asked} bar. This series takes up to {max} bar.',
  outside: 'The air is at {asked} bar. This series works from {min} to {max} bar.',
  changed: 'The bore, rod or jaw stroke below is no longer this size\'s. Pick the size again to set it.',
  bus: '{coils} coils over {fieldbus}. Station 1 is bits 0 and 1 of the coil word, station 2 bits 2 and 3.',
  stations: 'It takes {max} stations, and this manifold has {asked}.',
  coils: 'Its connection switches {max} coils, and {asked} two-coil stations need {needed}.',
  sources: 'Figures: {source}',
})

type Params = Record<string, unknown>

const num = (params: Params, specs: readonly ParamSpec[], key: string): number => {
  const spec = specs.find((s) => s.key === key)
  const v = params[key] ?? (spec && 'default' in spec ? spec.default : 0)
  return typeof v === 'number' ? v : 0
}

function Row({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  return (
    <div className="prop-row" data-air={name}>
      <label className="field">
        <span className="field-label">{label}</span>
        <span className="field-control">{children}</span>
      </label>
    </div>
  )
}

/** A place on the part that takes a product: which of the part's params the product sets, and which it is checked with. */
interface Slot {
  key: 'cylinder' | 'slide' | 'lift' | 'grip'
  series: readonly (CylinderSeries | GripperSeries)[]
  stroke?: string
  speeds?: readonly string[]
}

const ofKind = (kind: 'cylinder' | 'slide'): CylinderSeries[] => CYLINDERS.filter((s) => s.kind === kind)
const CYLINDER_SLOTS: readonly Slot[] = [{ key: 'cylinder', series: ofKind('cylinder'), stroke: 'stroke', speeds: ['extendSpeed', 'retractSpeed'] }]
const ARM_SLOTS: readonly Slot[] = [
  { key: 'slide', series: ofKind('slide'), stroke: 'reach', speeds: ['slideSpeed'] },
  { key: 'lift', series: ofKind('slide'), stroke: 'lift', speeds: ['liftSpeed'] },
  { key: 'grip', series: GRIPPERS },
]

const isGripper = (s: CylinderSeries | GripperSeries): s is GripperSeries => 'atBar' in s
const n = (v: number, digits = 3): string => String(Number(v.toPrecision(digits)))

const say = (p: AirProblem): string => {
  const v = { asked: n(p.asked), min: n(p.min), max: n(p.max) }
  return p.kind === 'stroke' ? t(M.stroke, v) : p.kind === 'speed' ? t(M.speed, v) : p.min > 0 ? t(M.outside, v) : t(M.tooMuch, v)
}

/** What choosing a size sets on the part: a cylinder's bore and rod, a gripper's jaw stroke, nothing for a slide. */
function sizeParams(slot: Slot, seriesId: string, key: string): Record<string, number> {
  const series = slot.series.find((s) => s.id === seriesId)
  if (!series) return {}
  if (isGripper(series)) {
    const size = series.sizes.find((s) => sizeKey(s) === key)
    return size ? { jawStroke: size.jawStroke / 1000 } : {}
  }
  const size = series.sizes.find((s) => sizeKey(s) === key)
  return size && slot.key === 'cylinder' ? { bore: size.bore, rodDiameter: size.rod } : {}
}

function SlotRows({ slot, setup, params, specs, write }: { slot: Slot; setup: AirSetup; params: Params; specs: readonly ParamSpec[]; write: (next: AirSetup, set?: Record<string, number>) => void }) {
  const pick = setup.picks[slot.key]
  const series = slot.series.find((s) => s.id === pick?.series)
  const choose = (seriesId: string, size: string): void => write({ ...setup, picks: { ...setup.picks, [slot.key]: { series: seriesId, size } } }, sizeParams(slot, seriesId, size))
  const pickSeries = (id: string): void => {
    const next = slot.series.find((s) => s.id === id)
    if (!next) {
      const { [slot.key]: _, ...picks } = setup.picks
      write({ ...setup, picks })
      return
    }
    // start from the size nearest the one the part has
    const mine = isGripper(next) ? num(params, specs, 'jawStroke') * 1000 : slot.key === 'cylinder' ? num(params, specs, 'bore') : 16
    const have = (s: (typeof next.sizes)[number]): number => ('jawStroke' in s ? s.jawStroke : s.bore)
    const nearest = [...next.sizes].sort((a, b) => Math.abs(have(a) - mine) - Math.abs(have(b) - mine))[0]!
    choose(id, sizeKey(nearest))
  }

  const facts: string[] = []
  let problems: AirProblem[] = []
  if (series && pick) {
    if (isGripper(series)) {
      const size = series.sizes.find((s) => sizeKey(s) === pick.size)
      if (size) {
        const force = gripForce(size, series, setup.bar)
        facts.push(t(M.hold, { force: n(force), kg: n(gripLoad(force), 2), friction: GRIP_FRICTION, safety: GRIP_SAFETY }))
        problems = checkGripper(series, setup.bar)
      }
    } else {
      const size = series.sizes.find((s) => sizeKey(s) === pick.size)
      if (size) {
        const stroke = num(params, specs, slot.stroke!)
        const f = cylinderForce(size, setup.bar)
        facts.push(t(M.force, { out: n(f.out), in: n(f.in), air: n(airPerCycle(size, stroke * 1000, setup.bar), 2) }))
        problems = checkCylinder(series, size, { stroke, speeds: slot.speeds!.map((k) => num(params, specs, k)), bar: setup.bar })
      }
    }
  }
  const changed = !!pick && Object.entries(sizeParams(slot, pick.series, pick.size)).some(([k, v]) => Math.abs(num(params, specs, k) - v) > 1e-6)

  return (
    <div className="air-setup-slot">
      <Row name={slot.key} label={t(M[slot.key])}>
        <select value={series?.id ?? ''} onChange={(e) => pickSeries(e.target.value)}>
          <option value="">{t(M.none)}</option>
          {slot.series.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Row>
      {series && pick && (
        <>
          <Row name={`${slot.key}-size`} label={t(M.size)}>
            {/* an empty first value after a hand edit, so picking the same size again is a change */}
            <select value={changed ? '' : pick.size} onChange={(e) => choose(series.id, e.target.value)}>
              {changed && (
                <option value="" disabled>
                  {pick.size}
                </option>
              )}
              {series.sizes.map((s) => (
                <option key={sizeKey(s)} value={sizeKey(s)}>
                  {s.label === undefined ? t(M.bore, { bore: sizeKey(s) }) : t(M.sized, { size: s.label })}
                </option>
              ))}
            </select>
          </Row>
          {changed && <p className="air-setup-problem">{t(M.changed)}</p>}
          {problems.map((p) => (
            <p key={p.kind} className="air-setup-problem" role="alert">
              {say(p)}
            </p>
          ))}
          {facts.map((f) => (
            <p key={f} className="inspector-hint">
              {f}
            </p>
          ))}
          <p className="inspector-hint">{t(M.sources, { source: series.source })}</p>
        </>
      )}
    </div>
  )
}

/** For one selected part that keeps an air setup (a hidden `airSetup` param). `specs` is every param it has. */
export function AirSetupSection({ part, specs, update }: { part: PartInstance; specs: readonly ParamSpec[]; update: Update }) {
  const params = (part.params ?? {}) as Params
  const setup = parseAirSetup(params.airSetup)
  const has = (key: string): boolean => specs.some((s) => s.key === key)
  const write = (next: AirSetup, set: Record<string, number> = {}): void =>
    update(t(M.undo), 'airSetup', (p) => ({ ...p, params: { ...p.params, ...set, airSetup: formatAirSetup(next) } }) as PartInstance)

  const slots = has('bore') ? CYLINDER_SLOTS : has('jawStroke') ? ARM_SLOTS : []
  const stations = num(params, specs, 'stations')
  const terminal = has('stations') ? VALVE_TERMINALS.find((v) => v.id === setup.picks.terminal?.series) : undefined
  const short = terminal && terminalShortfall(terminal, stations)

  return (
    <section className="air-setup" data-testid="air-setup">
      <h4>{t(M.title)}</h4>
      {slots.map((slot) => (
        <SlotRows key={slot.key} slot={slot} setup={setup} params={params} specs={specs} write={write} />
      ))}
      {slots.length > 0 && Object.keys(setup.picks).length > 0 && (
        <Row name="bar" label={t(M.pressure)}>
          <select value={setup.bar} onChange={(e) => write({ ...setup, bar: Number(e.target.value) })}>
            {[...new Set([2, 3, 4, 5, 6, 7, 8, setup.bar])].sort((a, b) => a - b).map((v) => (
              <option key={v} value={v}>
                {`${v} bar` /* i18n-ok: a unit */}
              </option>
            ))}
          </select>
        </Row>
      )}
      {has('stations') && (
        <Row name="terminal" label={t(M.terminal)}>
          <select value={terminal?.id ?? ''} onChange={(e) => write({ ...setup, picks: e.target.value ? { terminal: { series: e.target.value, size: 'std' } } : {} })}>
            <option value="">{t(M.none)}</option>
            {VALVE_TERMINALS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </Row>
      )}
      {terminal && short && (
        <>
          {short.stations > 0 && <p className="air-setup-problem" role="alert">{t(M.stations, { max: terminal.stations, asked: stations })}</p>}
          {short.coils > 0 && <p className="air-setup-problem" role="alert">{t(M.coils, { max: terminal.coils, asked: stations, needed: stations * 2 })}</p>}
          <p className="inspector-hint">{t(M.bus, { coils: terminal.coils, fieldbus: terminal.fieldbus })}</p>
          <p className="inspector-hint">{t(M.sources, { source: terminal.source })}</p>
        </>
      )}
    </section>
  )
}
