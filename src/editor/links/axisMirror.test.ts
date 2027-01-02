import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rigJointsJson } from '../../core/parts/partPackage'
import type { PartPackageGeometry } from '../../core/parts/partPackage'
import { ExternalPlcAdsSession } from './adsLink'
import type { AdsHost } from './externalPlc'
import type { AdsPoint } from '../../core/io/ads'
import { create, destroy, stepDirect } from '../../sim/embeddedBehavior'
import type { BehaviorOutput } from '../../sim/embeddedBehavior'

// Parts that show where a real axis stands (examples/parts/_shared/axisMirror.js), fed the way a run feeds them: a
// stand-in TwinCAT moves the axes on its own clock, the real ADS session reads them every 20 ms, and the part steps at
// 60 Hz with whatever had arrived. No TwinCAT takes part, so this proves the app's side only.

const STEP = 1000 / 60
const LAG = 0.1 // s: the smoothing's window, which is the most a position may be late by, with the poll's 20 ms

/** A stand-in runtime: each named axis is a function of the seconds since Play. */
function runtime(axes: Record<string, (t: number) => number>) {
  const t0 = Date.now()
  const ctl = { down: false }
  const host: AdsHost = {
    open: async () => ({ error: '', localNetId: '10.0.0.5.1.1' }),
    bind: async ({ tags }) => ({ error: '', tags: tags.map((t) => (ctl.down ? { code: 0x7 } : t.name in axes ? { code: 0, adsType: 5, size: 8, typeName: 'LREAL' } : { code: 0x710 })) }),
    exchange: async ({ reads }) => ({ error: '', writes: [], reads: reads.map((r) => (ctl.down ? { value: null, status: 0x745 } : { value: axes[r]!((Date.now() - t0) / 1000), status: 0 })) }),
    close: async () => {},
  }
  return { host, ctl }
}

/** distance covered by a move of `d` at speed v and acceleration a, t seconds in */
function profile(d: number, v: number, a: number): (t: number) => number {
  const ramp = v / a, cruise = d / v - ramp
  return (t) => {
    if (t <= 0) return 0
    if (t < ramp) return (a * t * t) / 2
    if (t < ramp + cruise) return (v * ramp) / 2 + v * (t - ramp)
    const left = Math.max(0, 2 * ramp + cruise - t)
    return d - (a * left * left) / 2
  }
}

class Rig {
  private h: number
  private tags: Record<string, number | boolean | string> = {}
  private driven: Record<string, boolean> = {}
  readonly link: ExternalPlcAdsSession
  out!: BehaviorOutput
  constructor(dir: string, params: Record<string, unknown>, host: AdsHost, names: string[]) {
    const at = join(process.cwd(), 'examples', 'parts', dir)
    const rig = JSON.parse(readFileSync(join(at, 'rig.json'), 'utf8')) as { geometry: PartPackageGeometry }
    this.h = create(readFileSync(join(at, 'behavior.ts'), 'utf8'), JSON.stringify(params), rigJointsJson(rig.geometry))
    expect(this.h).toBeGreaterThan(0)
    const points: AdsPoint[] = names.map((tag) => ({ tag, dir: 'fromPlc', type: 'REAL', hold: true }))
    this.link = new ExternalPlcAdsSession(host, '', 851, points, [], () => {})
    for (const n of names) this.driven[n] = true
  }
  async step(): Promise<void> {
    await vi.advanceTimersByTimeAsync(STEP)
    this.tags = this.link.exchange({}) ?? this.tags
    this.out = stepDirect(this.h, { tags: this.tags, driven: this.driven }, 1 / 60)!
    expect(this.out).not.toBeNull()
  }
  dispose(): void {
    destroy(this.h)
  }
}

describe('a part showing a real axis', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('goes along with the axis, evenly, and stands exactly where it stands', async () => {
    const AXIS = 'MAIN.Axis.NcToPlc.ActPos'
    const real = profile(800, 500, 2000) // mm
    const plc = runtime({ [AXIS]: (t) => 100 + real(t - 0.5) })
    const d = new Rig('linear-axis', { mode: 'mirror', axisTag: AXIS, axisZero: 50, actualTag: 'Act', faultTag: 'Fault', doneTag: 'Done' }, plc.host, [AXIS])
    void d.link.start({})
    await vi.advanceTimersByTimeAsync(0)
    const speeds: number[] = []
    let was = NaN
    for (let i = 0; i < 180; i++) {
      await d.step()
      const t = ((i + 1) * STEP) / 1000
      const x = d.out.joints.x!
      const truth = (s: number): number => (50 + real(s - 0.5)) / 1000
      // never ahead of the axis, and never further behind than the window and a poll
      expect(x).toBeLessThanOrEqual(truth(t) + 1e-9)
      if (i > 2) expect(x).toBeGreaterThanOrEqual(truth(t - LAG - 0.04) - 1e-9)
      if (t > 0.9 && t < 2) speeds.push((x - was) * 60)
      was = x
    }
    // at a steady 0.5 m/s it moves steadily too, though a reading comes on only some of the steps
    for (const v of speeds) expect(Math.abs(v - 0.5)).toBeLessThan(0.06)
    expect(d.out.joints.x).toBeCloseTo(0.85, 9)
    expect(d.out.tags.Act).toBeCloseTo(0.85, 9)
    expect(d.out.tags.Fault).toBe(false)
    expect(d.out.tags.Done).toBe(true)
    d.dispose()
  })

  it('waits for the PLC, and stays where it is when the PLC goes away', async () => {
    const plc = runtime({ 'GVL.X': () => 400 })
    plc.ctl.down = true
    const d = new Rig('linear-axis', { mode: 'mirror', axisTag: 'GVL.X', actualTag: 'Act' }, plc.host, ['GVL.X'])
    void d.link.start({})
    for (let i = 0; i < 90; i++) await d.step()
    expect(d.out.joints.x ?? 0).toBe(0)
    plc.ctl.down = false
    for (let i = 0; i < 120; i++) await d.step()
    expect(d.out.joints.x).toBeCloseTo(0.4, 9)
    plc.ctl.down = true
    for (let i = 0; i < 180; i++) await d.step()
    expect(d.link.status().stale).toBe(true)
    expect(d.out.joints.x).toBeCloseTo(0.4, 9)
    d.dispose()
  })

  it('stops at its own end and says so when the axis stands past it', async () => {
    const d = new Rig('electric-cylinder', { mode: 'mirror', axisTag: 'GVL.X', stroke: 0.15, faultTag: 'Fault' }, runtime({ 'GVL.X': () => 200 }).host, ['GVL.X'])
    void d.link.start({})
    for (let i = 0; i < 60; i++) await d.step()
    expect(d.out.joints.rod).toBeCloseTo(0.15, 9)
    expect(d.out.tags.Fault).toBe(true)
    d.dispose()
  })

  it('turns on through the end of a turn, whichever way the axis wraps', async () => {
    const d = new Rig('rotary-table', { mode: 'mirror', axisTag: 'GVL.A' }, runtime({ 'GVL.A': (t) => (300 + 90 * t) % 360 }).host, ['GVL.A'])
    void d.link.start({})
    await d.step()
    const TURN = 2 * Math.PI
    let was = NaN
    for (let i = 0; i < 120; i++) {
      await d.step()
      const a = d.out.joints.turn!
      if (i > 30) {
        const moved = (((a - was) % TURN) + TURN) % TURN
        expect(moved).toBeGreaterThan(0)
        expect(moved).toBeLessThan(0.05) // 90 degrees a second is 0.026 a step
      }
      was = a
    }
    d.dispose()
  })
})
