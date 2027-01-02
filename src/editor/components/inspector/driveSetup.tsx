// Rollers and cards: which motor rollers and drive cards a zoned conveyor is built with (docs/roller-drives.md). A choice
// sets the conveyor's speed range and the cards drawn on it, and this lists what runs each zone. It names vendors, so the
// unbranded build has an empty module in this one's place (scripts/lib/edition-plugin.mjs).
import type { ReactNode } from 'react'
import type { ParamSpec, PartInstance } from '../../../core/types'
import { DRIVE_CARDS, MOTOR_ROLLERS } from '../../../core/hardware/packs/rollerDrives'
import { checkDrivePairing, formatDriveSetup, parseDriveSetup, speedCodesOf, suggestDriveSetup, zoneChannels } from '../../../core/hardware/rollerDrives'
import type { DriveSetup } from '../../../core/hardware/rollerDrives'
import { defineMessages, t } from '../../../core/i18n'
import type { Update } from './shared'

const M = defineMessages('driveSetup', {
  title: 'Rollers and Cards',
  roller: 'Motor roller',
  none: 'Not chosen',
  code: 'Speed code',
  codeRow: '{code}: {min} to {max} m/s',
  volts: 'Motor supply',
  card: 'Drive card',
  fits: 'The published figures agree: {rated} A rated a roller, {channel} A a channel. Confirm the roller and its cable with both makers.',
  cards: { one: '{count} card for {zones} zones', other: '{count} cards for {zones} zones' },
  zone: 'Zone {zone}: card {card}, channel {channel}',
  mode: 'Card setting: {mode}',
  run: 'Run: {name}',
  speed: 'Speed: {name}',
  eyes: 'Photo-eyes: {name}',
  changed: 'The speed limits under Drive are not this roller\'s. Pick the speed code again to set them.',
})

const num = (params: Record<string, unknown>, all: readonly ParamSpec[], key: string): number => {
  const spec = all.find((s) => s.key === key)
  const v = params[key] ?? (spec && 'default' in spec ? spec.default : 0)
  return typeof v === 'number' ? v : 0
}

const text = (params: Record<string, unknown>, all: readonly ParamSpec[], key: string): string => {
  const spec = all.find((s) => s.key === key)
  const v = params[key] ?? (spec && 'default' in spec ? spec.default : '')
  return typeof v === 'string' ? v : ''
}

function Row({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  return (
    <div className="prop-row" data-drive={name}>
      <label className="field">
        <span className="field-label">{label}</span>
        <span className="field-control">{children}</span>
      </label>
    </div>
  )
}

/** For one selected part that keeps a drive setup (a hidden `driveSetup` param). `specs` is every param it has. */
export function DriveSetupSection({ part, specs, update }: { part: PartInstance; specs: readonly ParamSpec[]; update: Update }) {
  const params = (part.params ?? {}) as Record<string, unknown>
  const setup = parseDriveSetup(params.driveSetup)
  const roller = setup ? MOTOR_ROLLERS.find((r) => r.id === setup.roller) : undefined
  const card = setup ? DRIVE_CARDS.find((c) => c.id === setup.card) : undefined
  const limit = specs.find((s) => s.key === 'maxSpeed')
  const fastest = limit?.kind === 'number' ? limit.max : Infinity
  const codes = roller ? speedCodesOf(roller).filter((c) => c.max <= fastest) : []
  const code = codes.find((c) => c.code === setup?.code)

  const write = (next: DriveSetup | null): void => {
    const speeds = next ? speedCodesOf(MOTOR_ROLLERS.find((r) => r.id === next.roller)!).find((c) => c.code === next.code) : undefined
    const channels = next ? DRIVE_CARDS.find((c) => c.id === next.card)!.channels : 0
    update('Set Rollers and Cards', 'driveSetup', (p) => ({
      ...p,
      params: {
        ...p.params,
        driveSetup: next ? formatDriveSetup(next) : '',
        ...(speeds ? { minSpeed: Number(speeds.min.toFixed(2)), maxSpeed: Number(speeds.max.toFixed(2)) } : {}),
        ...(next ? { cards: channels === 2 ? 'two2' : 'one4' } : {}),
      },
    }) as PartInstance)
  }
  const pickRoller = (id: string): void => {
    const picked = MOTOR_ROLLERS.find((r) => r.id === id)
    write(picked ? suggestDriveSetup(picked, DRIVE_CARDS, num(params, specs, 'speed'), fastest) : null)
  }

  const problems = setup && roller && card ? checkDrivePairing(roller, card, setup.volts) : []
  const zones = specs.filter((s) => /^eye\d+Tag$/.test(s.key)).length
  const map = card ? zoneChannels(zones, card) : []
  const mode = card?.setup?.modes[text(params, specs, 'control') === 'plc' ? 'plc' : text(params, specs, 'release') === 'singulated' ? 'singulated' : 'train']
  const changed = !!code && (Math.abs(num(params, specs, 'minSpeed') - code.min) > 0.006 || Math.abs(num(params, specs, 'maxSpeed') - code.max) > 0.006)

  return (
    <section className="drive-setup" data-testid="drive-setup">
      <h4>{t(M.title)}</h4>
      <Row name="roller" label={t(M.roller)}>
        <select value={roller?.id ?? ''} onChange={(e) => pickRoller(e.target.value)}>
          <option value="">{t(M.none)}</option>
          {MOTOR_ROLLERS.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </Row>
      {setup && roller && card && (
        <>
          <Row name="code" label={t(M.code)}>
            {/* an empty first value after a hand edit, so picking the same code again is a change */}
            <select value={changed ? '' : setup.code} onChange={(e) => write({ ...setup, code: e.target.value })}>
              {changed && (
                <option value="" disabled>
                  {setup.code}
                </option>
              )}
              {codes.map((c) => (
                <option key={c.code} value={c.code}>
                  {t(M.codeRow, { code: c.code, min: c.min.toFixed(2), max: c.max.toFixed(2) })}
                </option>
              ))}
            </select>
          </Row>
          {roller.volts.length > 1 && (
            <Row name="volts" label={t(M.volts)}>
              <select value={setup.volts} onChange={(e) => write({ ...setup, volts: Number(e.target.value) })}>
                {roller.volts.map((v) => (
                  <option key={v} value={v}>
                    {`${v} V`}
                  </option>
                ))}
              </select>
            </Row>
          )}
          <Row name="card" label={t(M.card)}>
            <select value={setup.card} onChange={(e) => write({ ...setup, card: e.target.value })}>
              {DRIVE_CARDS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Row>
          {changed && <p className="drive-setup-problem">{t(M.changed)}</p>}
          {problems.map((p) => (
            <p key={p.message} className="drive-setup-problem" role="alert">
              {p.message}
            </p>
          ))}
          {problems.length === 0 && (
            <>
              <p className="inspector-hint">{t(M.fits, { rated: roller.ratedA[setup.volts] ?? 0, channel: card.channelA[setup.volts] ?? 0 })}</p>
              <p className="inspector-hint">{t(M.cards, { count: Math.ceil(zones / card.channels), zones })}</p>
              <ul className="drive-setup-map">
                {map.map((z) => (
                  <li key={z.zone}>{t(M.zone, { zone: z.zone, card: z.card, channel: z.channel })}</li>
                ))}
                {card.setup && mode && (
                  <>
                    <li>{t(M.mode, { mode })}</li>
                    <li>{t(M.eyes, { name: card.setup.eyes })}</li>
                    {card.setup.run && <li>{t(M.run, { name: card.setup.run })}</li>}
                    <li>{t(M.speed, { name: card.setup.speed })}</li>
                  </>
                )}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
