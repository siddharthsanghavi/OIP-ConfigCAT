import { describe, expect, it } from 'vitest'
import { GEARHEADS, SERVO_DRIVES, SERVO_MOTORS } from './packs/servoDrives'
import { checkServo, formatServoSetup, motorKindOf, parseServoSetup, servoAxisOf, suggestServo } from './servoDrives'
import type { ServoAxis } from './servoDrives'

const motor = (id: string) => SERVO_MOTORS.find((m) => m.id === `beckhoff-${id}`)!
const gear = (id: string) => GEARHEADS.find((m) => m.id === `beckhoff-${id}`)!
const drive = (id: string) => SERVO_DRIVES.find((m) => m.id === `beckhoff-${id}`)!
const push = (over: Partial<Exclude<ServoAxis, { kind: 'table' }>> = {}): ServoAxis => ({ kind: 'cylinder', mass: 100, speed: 0.25, accel: 2, rise: 0, feed: 0, stroke: 0.15, ...over })

describe('servo drives', () => {
  it('lists each product once, with figures that can be true', () => {
    const all = [...SERVO_MOTORS, ...GEARHEADS, ...SERVO_DRIVES]
    expect(new Set(all.map((x) => x.id)).size).toBe(all.length)
    for (const m of SERVO_MOTORS) {
      expect(m.peak, m.id).toBeGreaterThan(m.rated)
      expect(m.peakA, m.id).toBeGreaterThan(m.ratedA)
      expect(SERVO_DRIVES.some((d) => d.supply === m.supply && d.ratedA >= m.ratedA), `a drive for ${m.id}`).toBe(true)
      if (m.kind === 'rotary') expect(m.inertia, m.id).toBeGreaterThan(0)
    }
    for (const x of all) expect(x.source).toMatch(/^https:\/\/www\.beckhoff\.com\//)
  })

  it('works out the force to push, and to lift', () => {
    const level = checkServo(push(), motor('aa3023-2'), null, drive('ax8108'))
    expect(level.need).toEqual({ rated: 0, peak: 200 })
    expect(level.problems).toEqual([])
    const up = checkServo(push({ rise: 1, mass: 200 }), motor('aa3023-2'), null, drive('ax8108'))
    expect(up.need.rated).toBeCloseTo(1962, 6)
    expect(up.need.peak).toBeCloseTo(2362, 6)
    expect(up.problems).toHaveLength(1) // 1962 N to hold against 1400 N
    expect(up.problems[0]).toContain('Holding')
  })

  it('gives a motor only the part of its peak the drive has current for', () => {
    expect(checkServo(push(), motor('aa3123-2'), null, drive('elm7231-0010')).have.peak).toBeCloseTo(1300 + 4000 * (22 / 24), 6)
    const small = checkServo(push(), motor('aa3123-2'), null, drive('el7211-9014'))
    expect(small.have.rated).toBeCloseTo((1300 * 4.5) / 8, 6)
    expect(small.have.peak).toBeCloseTo(1300 + (4000 * 1) / 24, 6)
    // no published peak: the rated current is the limit
    const economy = checkServo(push(), motor('aa3033-2'), null, drive('ax1103-3'))
    expect(economy.have.peak).toBeCloseTo((3700 * 3.4) / 4.7, 6)
    expect(economy.notes.join()).toContain('no peak current')
  })

  it('carries torque and speed through the gearhead and the belt', () => {
    const table: ServoAxis = { kind: 'table', mass: 20, radius: 0.4, speed: Math.PI, accel: 2 * Math.PI }
    const t = checkServo(table, motor('am8042-wf'), gear('ag3210-np025s-25'), drive('ax8118'))
    expect(t.unit).toBe('Nm')
    expect(t.have.rated).toBe(50) // the gearhead's, below the motor's 92.5
    expect(t.have.peak).toBe(100)
    expect(t.have.speed).toBeCloseTo((5000 / 60 / 25) * 2 * Math.PI, 9)
    expect(t.need.peak).toBeCloseTo((20 * 0.16 + 1.98e-4 * 625) * 2 * Math.PI, 9)
    const belt = checkServo({ kind: 'belt', mass: 10, speed: 1, accel: 3, rise: 0, feed: 0.2, stroke: 0 }, motor('am8042-wf'), null, drive('ax8118'))
    expect(belt.have.rated).toBeCloseTo((3.7 * 2 * Math.PI) / 0.2, 9)
    expect(belt.have.speed).toBeCloseTo((5000 / 60) * 0.2, 9)
    // the rotor's inertia as a mass on the belt: J (2π / feed)²
    expect(belt.need.peak).toBeCloseTo((10 + 1.98e-4 * (2 * Math.PI / 0.2) ** 2) * 3, 9)
  })

  it('refuses a wrong supply, too much speed, acceleration or stroke', () => {
    const say = (a: ServoAxis, d = 'ax8108') => checkServo(a, motor('aa3023-2'), null, drive(d)).problems.join(' ')
    expect(say(push(), 'el7211-9014')).toContain('400 V AC')
    expect(say(push({ speed: 0.8 }))).toContain('0.80 m/s')
    expect(say(push({ accel: 15 }))).toContain('spindle')
    expect(say(push({ stroke: 0.3 }))).toContain('300 mm')
    expect(say(push({ mass: 5000 }))).toContain('Speeding up')
  })

  it('suggests the smallest set that fits, and the nearest where none does', () => {
    const near: ServoAxis = { kind: 'table', mass: 20, radius: 0.4, speed: Math.PI, accel: 2 * Math.PI }
    const s = suggestServo(near, motor('am8042-wf'), GEARHEADS, SERVO_DRIVES)
    expect(s).toEqual({ motor: 'beckhoff-am8042-wf', gear: 'beckhoff-ag2250-ple60-10', drive: 'beckhoff-ax1106-3' })
    expect(checkServo(near, motor('am8042-wf'), gear('ag2250-ple60-10'), drive('ax1106-3')).problems).toEqual([])
    const huge = suggestServo({ ...near, mass: 2000 }, motor('am8042-wf'), GEARHEADS, SERVO_DRIVES)
    expect(huge.gear).toBe('beckhoff-ag3210-np025s-25')
    for (const m of SERVO_MOTORS) expect(drive(suggestServo(push(), m, GEARHEADS, SERVO_DRIVES).drive.replace('beckhoff-', '')).supply).toBe(m.supply)
  })

  it('reads an axis off a part, its tilt included, and keeps a setup as text', () => {
    const read = (p: Record<string, number | string>, rx = 0, rz = 0) => servoAxisOf((k) => k in p, (k) => Number(p[k]), (k) => String(p[k]), rx, rz)
    expect(read({ speed: 1 })).toBeNull()
    expect(read({ servoSetup: '', diameter: 0.8, movingMass: 20, speed: 180, accel: 360 })).toEqual({ kind: 'table', mass: 20, radius: 0.4, speed: Math.PI, accel: 2 * Math.PI })
    const lin = { servoSetup: '', drive: 'belt', feed: 0.2, movingMass: 5, speed: 1, accel: 3 }
    expect(motorKindOf(read(lin)!)).toBe('rotary')
    expect(motorKindOf(read({ ...lin, drive: 'linear' })!)).toBe('linear')
    expect(read(lin, 0, Math.PI / 2)).toMatchObject({ rise: 1 })
    expect(read(lin, Math.PI / 2, 0)).toMatchObject({ rise: 0 }) // tipped on its side, still level along its travel
    const setup = { motor: 'a', gear: '', drive: 'b' }
    expect(parseServoSetup(formatServoSetup(setup))).toEqual(setup)
    for (const bad of ['', 'a', 'a/b', '/x/b', 3, undefined]) expect(parseServoSetup(bad)).toBeNull()
  })
})
