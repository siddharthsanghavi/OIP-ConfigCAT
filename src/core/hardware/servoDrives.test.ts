import { describe, expect, it } from 'vitest'
import { GEARHEADS, SERVO_DRIVES, SERVO_MOTORS } from './packs/servoDrives'
import { BUILT_IN, checkServo, drivesFor, formatServoSetup, gearsFor, motorKindOf, parseServoSetup, servoAxisOf, suggestServo } from './servoDrives'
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
      if (m.stepper) expect(m.peak, m.id).toBe(m.rated)
      else expect(m.peak, m.id).toBeGreaterThan(m.rated)
      if (m.builtIn) expect([m.ratedA, m.peakA, drivesFor(m, SERVO_DRIVES).length], m.id).toEqual([undefined, undefined, 0])
      else {
        expect(m.peakA! > m.ratedA!, m.id).toBe(!m.stepper)
        expect(drivesFor(m, SERVO_DRIVES).some((d) => d.supply === m.supply && d.ratedA >= m.ratedA!), `a drive for ${m.id}`).toBe(true)
      }
      if (m.kind === 'rotary') {
        expect(m.inertia, m.id).toBeGreaterThan(0)
        expect(gearsFor(m, GEARHEADS).length, `a gearhead for ${m.id}`).toBeGreaterThan(0)
      }
    }
    for (const x of all) expect(x.source).toMatch(/^https:\/\/(www|infosys|download)\.beckhoff\.com\//)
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
    expect(s).toEqual({ motor: 'beckhoff-am8042-wf', gear: 'beckhoff-ag2250-ple60-10', drive: 'beckhoff-ax5106' })
    expect(checkServo(near, motor('am8042-wf'), gear('ag2250-ple60-10'), drive('ax5106')).problems).toEqual([])
    const huge = suggestServo({ ...near, mass: 2000 }, motor('am8042-wf'), GEARHEADS, SERVO_DRIVES)
    expect(huge.gear).toBe('beckhoff-ag3210-np045s-25')
    for (const m of SERVO_MOTORS.filter((x) => !x.builtIn)) expect(drive(suggestServo(push(), m, GEARHEADS, SERVO_DRIVES).drive.replace('beckhoff-', '')).supply).toBe(m.supply)
  })

  const table = (over = {}): ServoAxis => ({ kind: 'table', mass: 10, radius: 0.3, speed: Math.PI, accel: Math.PI, ...over })

  it('uses all of a motor with its drive built in, and suggests no drive', () => {
    const fit = checkServo(table(), motor('amp8042-f'), gear('ag3210-np035s-10'), null)
    expect(fit.have.rated).toBeCloseTo(31.5, 9)
    expect(fit.have.peak).toBe(162)
    expect(fit.problems).toEqual([])
    expect(fit.notes.join()).toContain('AMP8600')
    expect(suggestServo(table(), motor('ami8121-wj'), GEARHEADS, SERVO_DRIVES)).toEqual({ motor: 'beckhoff-ami8121-wj', gear: 'beckhoff-ag2250-ple60-10', drive: BUILT_IN })
  })

  it('gives a stepper a stepper drive and no more than its holding torque', () => {
    expect(drivesFor(motor('as2042'), SERVO_DRIVES).every((d) => d.stepper)).toBe(true)
    expect(drivesFor(motor('am8121-wj'), SERVO_DRIVES).some((d) => d.stepper)).toBe(false)
    const short = checkServo(table(), motor('as2042'), null, drive('el7041'))
    expect(short.have.rated).toBeCloseTo((6.4 * 5) / 5.6, 9)
    expect(short.have.peak).toBeCloseTo((6.4 * 5) / 5.6, 9)
    expect(short.notes.join()).toContain('torque curve')
    expect(short.notes.join()).toContain('not reached')
    expect(checkServo(table(), motor('as2042'), null, drive('el7047-fan')).have.peak).toBe(6.4)
    expect(suggestServo(table(), motor('as2042'), GEARHEADS, SERVO_DRIVES).drive).toBe('beckhoff-el7047-fan')
    expect(checkServo(table({ speed: 20 }), motor('as2042'), gear('ag2250-ple60-10'), drive('el7047-fan')).problems.join()).toContain('reaches 10.5 rad/s')
  })

  it('keeps the travel of a tubular motor under its longest rod', () => {
    const at = (stroke: number) => checkServo(push({ kind: 'linear', stroke, mass: 10 }), motor('aa2518-2h'), null, drive('ax8108'))
    expect(at(0.6).problems).toEqual([])
    expect(at(0.6).notes.join()).toContain('water cooling')
    expect(at(1).problems.join()).toContain('longest rod')
  })

  it('offers only gearheads made for the flange', () => {
    const ids = (m: string) => gearsFor(motor(m), GEARHEADS).map((g) => g.id)
    expect(ids('am8073-wq')).toEqual(['beckhoff-ag3210-np035s-10', 'beckhoff-ag3210-np045s-25'])
    expect(ids('as2021')).toEqual(['beckhoff-ag2250-ple60-10'])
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
