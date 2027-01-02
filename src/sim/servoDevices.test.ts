import { describe, expect, it } from 'vitest'
import { rigJointsJson, type PartPackageGeometry } from '../core/parts/partPackage'
import { create, destroy, stepDirect, type BehaviorOutput } from './embeddedBehavior'

// The linear axis, the electric cylinder and the rotary table, driven the way a PLC drives them: tags in, tags out, one
// tick at a time. examples/projects/servo-station runs all three against a real box.

const RIGS = import.meta.glob('../../examples/parts/{linear-axis,electric-cylinder,rotary-table}/rig.json', { eager: true, import: 'default' }) as Record<string, { geometry: PartPackageGeometry }>
const SOURCES = import.meta.glob('../../examples/parts/{linear-axis,electric-cylinder,rotary-table}/behavior.ts', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>

const DT = 1 / 60
const TAGS = { enableTag: 'En', executeTag: 'Exe', targetTag: 'T', doneTag: 'Done', faultTag: 'Fault', actualTag: 'Act' }

class Device {
  private h: number
  tags: Record<string, number | boolean | string> = { Exe: false, En: true }
  out!: BehaviorOutput
  constructor(dir: string, private joint: string, params: Record<string, unknown>) {
    this.h = create(SOURCES[`../../examples/parts/${dir}/behavior.ts`]!, JSON.stringify({ ...TAGS, ...params }), rigJointsJson(RIGS[`../../examples/parts/${dir}/rig.json`]!.geometry))
    expect(this.h).toBeGreaterThan(0)
  }
  tick(n = 1): this {
    for (let i = 0; i < n; i++) {
      const out = stepDirect(this.h, { tags: { ...this.tags }, driven: { ...this.tags } }, DT)
      expect(out).not.toBeNull()
      this.out = out!
      Object.assign(this.tags, out!.tags)
    }
    return this
  }
  get at(): number { return this.out.joints[this.joint]! }
  /** pulse Execute and run until Done; the ticks it took */
  execute(cap = 2000): number {
    this.tags.Exe = true
    this.tick()
    this.tags.Exe = false
    let n = 1
    for (; n < cap && this.tags.Done !== true; n++) this.tick()
    return n
  }
  dispose() { destroy(this.h) }
}

describe('linear axis', () => {
  it('goes to a taught row in the time its speed and acceleration give', () => {
    const d = new Device('linear-axis', 'x', { commandTag: 'Cmd', speed: 1, accel: 2, positions: [[0], [0.8], [7]] }).tick()
    d.tags.Cmd = 1
    const ticks = d.execute()
    expect(d.at).toBe(0.8)
    expect(d.tags.Act).toBe(0.8)
    expect(Math.abs(ticks * DT - (0.8 / 1 + 1 / 2))).toBeLessThan(4 * DT) // distance / speed + speed / accel
    d.tags.Cmd = 2 // past the 1 m of travel
    d.execute()
    expect(d.at).toBe(1)
    expect(d.tags.Fault).toBe(false)
    d.tags.Cmd = 9
    d.execute()
    expect(d.at).toBe(1)
    d.dispose()
  })

  it('faults at the end of the travel on a target past it, and the next move clears that', () => {
    const d = new Device('linear-axis', 'x', { mode: 'position' }).tick()
    d.tags.T = 5
    d.execute()
    expect(d.tags.Fault).toBe(true)
    expect(d.at).toBeLessThanOrEqual(1)
    expect(d.at).toBeGreaterThan(0.9)
    d.tags.T = 0.25
    d.execute()
    expect(d.tags.Fault).toBe(false)
    expect(d.at).toBe(0.25)
    d.dispose()
  })

  it('stops dead when the enable drops, and refuses a move until it is back', () => {
    const d = new Device('linear-axis', 'x', { mode: 'position' }).tick()
    d.tags.T = 1
    d.tags.Exe = true
    d.tick(40)
    d.tags.Exe = false
    d.tags.En = false
    d.tick(2)
    const held = d.at
    expect(held).toBeGreaterThan(0.05)
    expect(d.tick(60).at).toBe(held)
    d.execute()
    expect(d.tags.Fault).toBe(true)
    expect(d.at).toBe(held)
    d.tags.En = true
    d.tick()
    d.execute()
    expect(d.at).toBe(1)
    expect(d.tags.Fault).toBe(false)
    d.dispose()
  })

  it('follows a streamed setpoint while Execute is held', () => {
    const d = new Device('linear-axis', 'x', { mode: 'follow' }).tick()
    d.tags.Exe = true
    for (let i = 1; i <= 60; i++) { d.tags.T = i / 120; d.tick() }
    expect(d.at).toBeCloseTo(0.5, 9)
    expect(d.tick(2).tags.Done).toBe(true)
    d.tags.Exe = false
    d.tags.T = 0.9
    expect(d.tick(30).at).toBeCloseTo(0.5, 9)
    d.dispose()
  })
})

describe('electric cylinder', () => {
  it('extends and retracts on one signal, and says when it is at each end', () => {
    const d = new Device('electric-cylinder', 'rod', { extendTag: 'Out', extendedTag: 'IsOut', retractedTag: 'IsIn', stroke: 0.2 })
    d.tags.Out = false
    d.tick(5)
    expect([d.at, d.tags.IsIn, d.tags.IsOut]).toEqual([0, true, false])
    d.tags.Out = true
    d.tick(30)
    expect([d.tags.IsIn, d.tags.IsOut]).toEqual([false, false])
    d.tick(60)
    expect([d.at, d.tags.IsIn, d.tags.IsOut]).toEqual([0.2, false, true])
    d.tags.Out = false
    d.tick(20)
    d.tags.Out = true // turned round half way
    d.tick(90)
    expect(d.at).toBe(0.2)
    d.tags.En = false
    d.tags.Out = false
    d.tick(60)
    expect(d.at).toBe(0.2)
    d.tags.En = true // it takes up the signal it has
    d.tick(90)
    expect(d.at).toBe(0)
    d.dispose()
  })

  it('goes out on the authored state with no program', () => {
    const d = new Device('electric-cylinder', 'rod', { enableTag: '', extended: true }).tick(120)
    expect(d.at).toBe(0.15)
    d.dispose()
  })
})

describe('rotary table', () => {
  it('indexes one station on each Execute, round through zero', () => {
    const d = new Device('rotary-table', 'turn', { stations: 4, stationTag: 'St' }).tick()
    const seen: number[] = []
    for (let i = 0; i < 5; i++) {
      d.execute()
      seen.push(d.tags.St as number)
      expect(Math.cos(d.at - ((i + 1) * Math.PI) / 2)).toBeCloseTo(1, 9)
    }
    expect(seen).toEqual([1, 2, 3, 0, 1])
    d.tags.En = false
    d.tick()
    d.execute()
    expect([d.tags.St, d.tags.Fault]).toEqual([1, true])
    d.dispose()
  })

  it('with one station turns all the way round', () => {
    const d = new Device('rotary-table', 'turn', { stations: 1, speed: 180, accel: 360 }).tick()
    const ticks = d.execute()
    expect(Math.abs(ticks * DT - 2.5)).toBeLessThan(5 * DT)
    expect(Math.cos(d.at)).toBeCloseTo(1, 9)
    d.dispose()
  })

  it('takes the short way to an angle, and follows one past a full turn', () => {
    const d = new Device('rotary-table', 'turn', { mode: 'position' }).tick()
    d.tags.T = 350
    expect(d.execute() * DT).toBeLessThan(0.6)
    expect(d.tags.Act).toBeCloseTo(350, 6)
    d.dispose()
    const f = new Device('rotary-table', 'turn', { mode: 'follow' }).tick()
    f.tags.Exe = true
    let last = 0
    for (let a = 2; a <= 400; a += 2) {
      f.tags.T = a
      f.tick()
      const moved = (((f.at - last) * 180) / Math.PI + 540) % 360 - 180
      expect(moved).toBeCloseTo(2, 6) // no jump back at 360
      last = f.at
    }
    f.dispose()
  })
})
