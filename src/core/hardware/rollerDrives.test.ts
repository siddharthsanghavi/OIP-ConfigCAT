import { describe, expect, it } from 'vitest'
import { DRIVE_CARDS, MOTOR_ROLLERS } from './packs/rollerDrives'
import { checkDrivePairing, rollerSpeedRange } from './rollerDrives'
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
})
