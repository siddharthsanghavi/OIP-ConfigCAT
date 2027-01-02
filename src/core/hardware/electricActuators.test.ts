import { describe, expect, it } from 'vitest'
import { ACTUATOR_SETS, MORE_DRIVES, MORE_GEARHEADS, MORE_MOTORS } from './packs/electricActuators'
import { GEARHEADS, SERVO_DRIVES, SERVO_MOTORS } from './packs/servoDrives'
import { BUILT_IN, checkActuator, checkServo, drivesFor, gearsFor, suggestServo } from './servoDrives'
import type { ServoAxis } from './servoDrives'

const set = (id: string) => ACTUATOR_SETS.find((s) => s.id === id)!
const axis = (over: Partial<Exclude<ServoAxis, { kind: 'table' }>> = {}): ServoAxis => ({ kind: 'cylinder', mass: 10, speed: 0.2, accel: 2, rise: 0, feed: 0, stroke: 0.15, ...over })
const motors = [...SERVO_MOTORS, ...MORE_MOTORS], gears = [...GEARHEADS, ...MORE_GEARHEADS], drives = [...SERVO_DRIVES, ...MORE_DRIVES]

describe('electric actuators', () => {
  it('lists each product once, with figures that can be true', () => {
    const all = [...ACTUATOR_SETS, ...motors, ...gears, ...drives]
    expect(new Set(all.map((x) => x.id)).size).toBe(all.length)
    for (const s of ACTUATOR_SETS) {
      expect(s.id).not.toContain('/')
      expect(s.maxSpeed, s.id).toBeGreaterThan(0)
      if (s.kind === 'table') expect(s.inertia, s.id).toBeGreaterThan(0)
      else {
        expect(s.load, s.id).toBeGreaterThan(s.lift ?? 0)
        expect(s.stroke, s.id).toBeGreaterThan(0)
      }
    }
  })

  it('checks load, slope, speed, acceleration and stroke', () => {
    const ley = set('smc-ley25-12')
    const say = (a: ServoAxis, s = ley) => checkActuator(a, s).problems.join(' ')
    expect(say(axis())).toBe('')
    expect(say(axis({ mass: 20 }))).toBe('')
    expect(say(axis({ mass: 21 }))).toContain('moves 20.0 kg level')
    expect(say(axis({ rise: 0.5 }))).toContain('moves 8.00 kg when it is not level')
    expect(say(axis({ speed: 0.6 }))).toContain('0.60 m/s')
    expect(say(axis({ accel: 4 }))).toContain('4.00 m/s²')
    expect(say(axis({ stroke: 0.5 }))).toContain('longest one made is 400 mm')
    expect(say(axis({ kind: 'linear', mass: 1, rise: 1 }), set('festo-elgs-tb-60'))).toContain('no published load')
  })

  it('says what a slider loses on a long stroke, and how an actuator is reached', () => {
    const notes = (stroke: number) => checkActuator(axis({ kind: 'linear', stroke }), set('smc-lefs25e-12')).notes
    expect(notes(0.45).join()).not.toContain('450 mm')
    expect(notes(0.45).join()).toContain('falls as the speed rises')
    expect(notes(0.5).join()).toContain('450 mm')
    expect(checkActuator(axis(), set('festo-epcs-60-12p')).notes.join()).toContain('IO-Link master')
  })

  it('counts a table load at the rim', () => {
    const table = (mass: number): ServoAxis => ({ kind: 'table', mass, radius: 0.15, speed: 3, accel: 6 })
    expect(checkActuator(table(5), set('smc-ler50ek')).problems).toEqual([]) // 0.1125 of 0.13
    expect(checkActuator(table(6), set('smc-ler50ek')).problems.join()).toContain('0.135 kg m²')
    expect(checkActuator(table(5), set('smc-ler50ek')).notes.join()).toContain('320°')
  })

  it('pairs a motor only with its own maker and flange', () => {
    const table: ServoAxis = { kind: 'table', mass: 10, radius: 0.4, speed: Math.PI, accel: Math.PI }
    for (const m of motors) {
      const maker = m.id.split('-')[0]!
      expect(drivesFor(m, drives).every((d) => d.id.startsWith(maker)), m.id).toBe(true)
      if (m.kind !== 'rotary') continue
      const fitting = gearsFor(m, gears)
      expect(fitting.length, m.id).toBeGreaterThan(0)
      expect(fitting.every((g) => g.id.startsWith(maker) && g.frames.includes(m.frame!)), m.id).toBe(true)
      const s = suggestServo(table, m, gears, drives)
      expect(m.builtIn ? s.drive === BUILT_IN : s.drive.startsWith(maker), m.id).toBe(true)
      if (s.gear) expect(s.gear.startsWith(maker), m.id).toBe(true)
    }
    const m = MORE_MOTORS[2]!
    const s = suggestServo(table, m, gears, drives)
    expect(checkServo(table, m, gears.find((g) => g.id === s.gear) ?? null, drives.find((d) => d.id === s.drive)!).problems).toEqual([])
  })

  it('notes a speed above the one the torque is given for', () => {
    const m = MORE_MOTORS[0]!, d = MORE_DRIVES[2]!
    const belt = (speed: number): ServoAxis => ({ kind: 'belt', mass: 5, speed, accel: 1, rise: 0, feed: 0.1, stroke: 1 })
    expect(checkServo(belt(4.9), m, null, d).notes.join()).not.toContain('3000 rpm') // 2940 rpm
    expect(checkServo(belt(5.1), m, null, d).notes.join()).toContain('3000 rpm')
  })
})
