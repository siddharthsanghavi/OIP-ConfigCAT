import { describe, expect, it } from 'vitest'
import { DRIVE_CARDS, MOTOR_ROLLERS } from './packs/rollerDrives'
import { checkDrivePairing, formatDriveSetup, parseDriveSetup, rollerSpeedRange, speedCodesOf, suggestDriveSetup, zoneChannels } from './rollerDrives'
import type { DriveCard, MotorRoller } from './rollerDrives'

const roller = (id: string): MotorRoller => MOTOR_ROLLERS.find((r) => r.id === id)!
const card = (id: string): DriveCard => DRIVE_CARDS.find((c) => c.id === id)!
const errors = (r: string, c: string, v: number): string[] => checkDrivePairing(roller(r), card(c), v).map((p) => p.message)

describe('roller drives', () => {
  it('has each id once, and a rated current for each voltage a roller runs on', () => {
    const ids = [...MOTOR_ROLLERS, ...DRIVE_CARDS].map((x) => x.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const r of MOTOR_ROLLERS) for (const v of r.volts) expect(r.ratedA[v], `${r.id} at ${v} V`).toBeGreaterThan(0)
  })

  it('gives the speeds in the maker\'s own table', () => {
    const table: [number, number, number][] = [[9, 0.09, 2.01], [13, 0.06, 1.39], [18, 0.04, 1.0], [21, 0.04, 0.86], [30, 0.03, 0.6], [42, 0.02, 0.43], [49, 0.02, 0.37], [78, 0.01, 0.23], [108, 0.01, 0.17]]
    for (const [gear, min, max] of table) {
      const got = rollerSpeedRange(roller('interroll-ec5000-ai-35w'), gear)!
      expect(got.max, `${gear}:1`).toBeCloseTo(max, 2)
      expect(Math.abs(got.min - min), `${gear}:1`).toBeLessThan(0.01)
    }
    expect(rollerSpeedRange(roller('interroll-ec5000-ai-35w'), 10)).toBeNull()
    expect(rollerSpeedRange(roller('pulseroller-senergy-ai-48'), 9)).toBeNull()
  })

  it('refuses a roller with its own controller on a card that drives the phases', () => {
    expect(errors('interroll-ec5000-ai-35w', 'beckhoff-ep7402-0057', 24)).toEqual(['Beckhoff EP7402-0057 drives the motor\'s phases itself, and Interroll RollerDrive EC5000 AI 35 W has a motor controller built in.'])
    expect(errors('pulseroller-senergy-ai-24-eco', 'interroll-multicontrol-ai', 24)).toHaveLength(1)
    expect(errors('interroll-ec5000-bi-35w', 'interroll-multicontrol-ai', 24)).toHaveLength(1)
  })

  it('passes the pairs that fit', () => {
    expect(errors('interroll-ec5000-ai-50w', 'interroll-multicontrol-ai', 48)).toEqual([])
    expect(errors('interroll-ec5000-bi-20w', 'interroll-multicontrol-bi', 24)).toEqual([])
    expect(errors('pulseroller-senergy-ai-24-boost', 'beckhoff-ep7402-0057', 24)).toEqual([])
    expect(errors('pulseroller-senergy-ai-48', 'beckhoff-ep7402-0167', 48)).toEqual([])
  })

  it('checks the voltage and the current', () => {
    expect(errors('pulseroller-senergy-ai-48', 'beckhoff-ep7402-0057', 48)).toHaveLength(1)
    expect(errors('pulseroller-senergy-ai-48', 'beckhoff-ep7402-0167', 24)).toHaveLength(1)
    expect(checkDrivePairing({ ...roller('pulseroller-senergy-ai-24-boost'), ratedA: { 24: 4 } }, card('beckhoff-ep7402-0057'), 24)).toHaveLength(1)
  })

  it('offers a gearing for every roller, slowest to fastest', () => {
    for (const r of MOTOR_ROLLERS) {
      const codes = speedCodesOf(r)
      expect(codes.length, r.id).toBeGreaterThan(0)
      for (const c of codes) expect(c.max, `${r.id} ${c.code}`).toBeGreaterThan(c.min)
      expect(new Set(codes.map((c) => c.code)).size).toBe(codes.length)
    }
  })

  it('suggests a pair that fits, with the slowest gearing that reaches the speed', () => {
    expect(suggestDriveSetup(roller('pulseroller-senergy-ai-24-eco'), DRIVE_CARDS, 0.6, 3)).toEqual({ roller: 'pulseroller-senergy-ai-24-eco', code: '35', volts: 24, card: 'beckhoff-ep7402-0057' })
    expect(suggestDriveSetup(roller('pulseroller-senergy-ai-48'), DRIVE_CARDS, 0.6, 3)).toMatchObject({ code: '35', volts: 48, card: 'beckhoff-ep7402-0167' })
    expect(suggestDriveSetup(roller('interroll-ec5000-ai-35w'), DRIVE_CARDS, 0.6, 3)).toMatchObject({ card: 'interroll-multicontrol-ai' })
    // faster than any: the fastest there is, within what the conveyor can be set to
    expect(suggestDriveSetup(roller('pulseroller-senergy-ai-24-eco'), DRIVE_CARDS, 9, 3)).toMatchObject({ code: '125' })
  })

  it('reads back the setup it writes, and nothing else', () => {
    const setup = { roller: 'a', code: '9:1', volts: 24, card: 'b' }
    expect(parseDriveSetup(formatDriveSetup(setup))).toEqual(setup)
    for (const bad of ['', 'a/b', 'a/b/x/c', 'a/b/24/c/d', '/b/24/c', 7, undefined]) expect(parseDriveSetup(bad)).toBeNull()
  })

  it('fills two-channel cards in order along the bed', () => {
    expect(zoneChannels(4, card('beckhoff-ep7402-0057')).map((z) => [z.card, z.channel])).toEqual([[1, 1], [1, 2], [2, 1], [2, 2]])
    expect(zoneChannels(4, card('interroll-multicontrol-ai')).map((z) => [z.card, z.channel])).toEqual([[1, 1], [1, 2], [1, 3], [1, 4]])
  })

  it('knows what every card carries at each voltage it takes', () => {
    for (const c of DRIVE_CARDS) for (const v of c.volts) expect(c.channelA[v], `${c.id} at ${v} V`).toBeGreaterThan(0)
    // the same roller, over the limit at one voltage only
    const heavy = { ...roller('interroll-ec5000-ai-50w'), ratedA: { 24: 3.4, 48: 1.9 } }
    expect(checkDrivePairing(heavy, card('interroll-multicontrol-ai'), 24)).toEqual([])
    expect(checkDrivePairing(heavy, card('interroll-multicontrol-ai'), 48)).toHaveLength(1)
  })
})
