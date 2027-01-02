import { describe, expect, it } from 'vitest'
import { BELT_AXES } from './packs/beltAxes'
import { checkBeltAxis, formatServoSetup, parseServoSetup } from './servoDrives'

const unit = (id: string) => BELT_AXES.find((b) => b.id === id)!
const axis = (over = {}) => ({ kind: 'belt' as const, mass: 20, speed: 2, accel: 5, rise: 0, feed: 0.135, stroke: 2, ...over })

describe('belt axes', () => {
  it('lists each once, with figures a part can be set to', () => {
    expect(new Set(BELT_AXES.map((b) => b.id)).size).toBe(BELT_AXES.length)
    for (const b of BELT_AXES) {
      expect(b.id).not.toContain('/')
      // the limits of the Linear Servo Axis's own fields
      expect(b.feed, b.id).toBeGreaterThanOrEqual(0.01)
      expect(b.feed, b.id).toBeLessThanOrEqual(1)
      expect(b.maxSpeed, b.id).toBeLessThanOrEqual(12)
      expect(b.travel ?? 1, b.id).toBeLessThanOrEqual(10)
    }
  })

  it('checks the belt, the carriage, speed, travel and pulley', () => {
    const say = (over = {}) => checkBeltAxis(axis(over), unit('hepco-dls3')).problems.join(' ')
    expect(say()).toBe('')
    expect(say({ accel: 26.7 })).toBe('') // 534 N and 25 N of friction, of 560 N
    expect(say({ accel: 26.8 })).toContain('560 N')
    expect(say({ rise: 1, mass: 40, accel: 5 })).toContain('pulls the belt with 617 N')
    expect(say({ mass: 164, accel: 1 })).toContain('takes 1600 N')
    expect(say({ speed: 6.1 })).toContain('6.00 m/s')
    expect(say({ stroke: 7.9 })).toContain('7826 mm')
    expect(say({ feed: 0.2 })).toContain('135 mm a turn')
    expect(checkBeltAxis(axis({ feed: 0.4, stroke: 9 }), unit('hepco-hdls-64'))).toMatchObject({ problems: [], notes: [expect.stringContaining('no longest travel'), expect.any(String)] })
  })

  it('is kept beside the motor, and alone until one is chosen', () => {
    for (const s of [{ motor: 'm', gear: '', drive: 'd' }, { motor: 'm', gear: 'g', drive: 'd', axis: 'a' }, { motor: '', gear: '', drive: '', axis: 'a' }]) expect(parseServoSetup(formatServoSetup(s))).toEqual(s)
    for (const bad of ['', '//', '///', 'm//', 'm///a', 'm/g/d/a/x', null, 3]) expect(parseServoSetup(bad)).toBeNull()
  })
})
