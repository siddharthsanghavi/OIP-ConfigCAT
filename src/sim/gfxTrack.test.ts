/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import initJolt from 'jolt-physics'
import { afterEach, describe, expect, it } from 'vitest'
import { clearPackages } from '../core/parts/partRegistry'
import { validateScene } from '../core/scene/scene'
import { SCENE_VERSION } from '../core/types'
import { buildPackage } from './buildPackage'
import type { PackageManifest } from './buildPackage'
import { create, destroy, error, geometry } from './embeddedBehavior'
import { SimWorld } from './world'

// The GFX tracks (examples/parts/gfx-track, gfx-tms). The movers are run by the XTS Track's code, which xtsTrack.test.ts
// covers. Here: the 637 mm loop closes, and the transfer slide never leaves a loop with a mover half on it, never lets one
// run into the gap, and takes the product along.

const Jolt = await initJolt()
const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const H = 0.9
const UP = 0.4 // the height between the loops, by default

function load(dir: string): ReturnType<typeof buildPackage> {
  const at = join(repo, 'examples', 'parts', dir)
  return buildPackage(JSON.parse(readFileSync(join(at, 'rig.json'), 'utf8')) as PackageManifest, readFileSync(join(at, 'behavior.ts'), 'utf8'))
}

describe('GFX tracks', () => {
  let world: SimWorld | null = null
  afterEach(() => {
    world?.dispose()
    world = null
    clearPackages()
  })

  function track(dir: string, params: Record<string, unknown>, boxes: [number, number, number][] = []): SimWorld {
    const pkg = load(dir), box = load('box')
    const res = validateScene({
      version: SCENE_VERSION,
      packages: [pkg, box],
      parts: [
        { id: 'gfx', type: 'part', packageId: pkg.id, position: [0, H, 0], rotationY: 0, params: { standHeight: H, ...params } },
        ...boxes.map(([x, y, z], i) => ({ id: `b${i}`, type: 'part' as const, packageId: box.id, position: [x, H + y + 0.041, z], rotationY: 0, params: { length: 0.08, width: 0.08, height: 0.08, mass: 1 } })),
      ],
    })
    if (!res.ok) throw new Error(`scene invalid: ${res.errors.join('; ')}`)
    const w = new SimWorld(Jolt, res.scene)
    w.step() // the first poses
    return w
  }
  const tags = (w: SimWorld): Record<string, unknown> => w.frame().tags?.['gfx'] ?? {}
  const sub = (w: SimWorld): NonNullable<ReturnType<SimWorld['frame']>['subPoses']>[string] => w.frame().subPoses!['gfx']!
  /** the centre line under each mover's plate, and its height above the lower loop */
  const movers = (w: SimWorld, width: number): { x: number; y: number; z: number }[] =>
    sub(w)['mover']!.instances!.map((m) => {
      const [x, y, z] = m!.position!, yaw = m!.rotation![1]!
      return { x: x! - (Math.sin(yaw) * width) / 2, y: y! + 0.006, z: z! - (Math.cos(yaw) * width) / 2 }
    }).filter((m) => m.y > -1)
  const slideAt = (w: SimWorld): number => sub(w)['slide']!.position![1]!

  it.each(['gfx-track', 'gfx-tms', 'xts-track'])('draws the rail, the motors and a mover with wheels (%s)', (dir) => {
    const h = create(load(dir).behavior)
    const parts = JSON.parse(geometry(h, JSON.stringify(dir === 'xts-track' ? { guide: 'm34' } : {}))) as { material?: string; link?: string }[]
    expect(error()).toBe('')
    destroy(h)
    expect(new Set(parts.filter((p) => !p.link).map((p) => p.material))).toEqual(new Set(['motor', 'rail', 'alu', 'dark', 'mark']))
    expect(new Set(parts.filter((p) => p.link === 'mover').map((p) => p.material))).toEqual(new Set(['rail', 'dark']))
  })

  it.each([0, 1])('closes the 637 mm loop, with straights of %s m', (straightLength) => {
    const loop = 2 * straightLength + Math.PI * 0.637
    const w = (world = track('gfx-track', { straightLength, movers: 1, control: 'follow', speed: 4, target1Tag: 'T', loopTag: 'L' }))
    w.setBehaviorDrivenTags(['T'])
    w.setBehaviorInputTags({ T: 0 })
    for (let i = 0; i < 60; i++) w.step()
    const start = movers(w, 0.16)[0]!
    let at = start, widest = 0, furthest = 0
    for (let i = 1; i <= 240; i++) {
      w.setBehaviorInputTags({ T: (i * loop) / 240 })
      w.step()
      const p = movers(w, 0.16)[0]!
      expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeCloseTo(loop / 240, 4)
      at = p
      widest = Math.max(widest, Math.abs(p.z))
      furthest = Math.max(furthest, Math.abs(p.x))
    }
    expect(at.x).toBeCloseTo(start.x, 5)
    expect(at.z).toBeCloseTo(start.z, 5)
    expect(widest * 2).toBeCloseTo(0.637, 3)
    expect((furthest - straightLength / 2) * 2).toBeCloseTo(0.637, 3)
    expect(tags(w).L).toBeCloseTo(loop, 5)
  })

  // the slide carries the third of four modules of the back straight: x from -0.25 to 0
  const SLIDE = { x: -0.125, half: 0.125 }
  const PITCH = 0.102, CLEAR = 0.125 + 0.05 + 0.003

  it.each([
    ['stations', 6, 1], ['run', 6, 2], ['run', 1, 1], ['run', 12, 4], ['stations', 12, 0.4],
  ] as const)('never moves with a mover half on it, or lets one into the gap (%s, %s movers, %s m/s)', (control, count, speed) => {
    const w = (world = track('gfx-tms', { control, movers: count, speed, accel: 20, upperTag: 'U', riderTag: 'R', slideTag: 'S' }))
    let trips = 0, was = 0, before = movers(w, 0.13)
    const upper = new Set<number>(), rode = new Set<number>()
    for (let i = 0; i < 60 * 60; i++) {
      w.step()
      const y = slideAt(w), all = movers(w, 0.13), still = y === was && (y === 0 || Math.abs(y - UP) < 1e-9)
      if (still) expect(tags(w).S).toBe(y === 0 ? 1 : 2)
      else if (y > 1e-6 && y < UP - 1e-6) expect(tags(w).S).toBe(0)
      const closeBy = all.map((m, k) => ({ ...m, k, d: m.z < 0 ? Math.abs(m.x - SLIDE.x) : 9 })).filter((m) => m.d < CLEAR - 1e-4)
      const between = all.filter((m) => m.y > 1e-6 && m.y < UP - 1e-6)
      if (!still) {
        // one mover at most near the slide, in the middle of it and at its height
        expect(closeBy.length, `t ${i}`).toBeLessThanOrEqual(1)
        for (const m of closeBy) {
          expect(m.y).toBeCloseTo(y, 6)
          expect(m.d).toBeLessThan(0.005)
          rode.add(m.k)
        }
      } else for (const m of closeBy) expect(m.y, `t ${i}: in the gap`).toBeCloseTo(y, 6)
      expect(between.length).toBeLessThanOrEqual(1)
      for (let a = 0; a < all.length; a++) {
        if (Math.abs(all[a]!.y - UP) < 1e-6) upper.add(a)
        expect(Math.hypot(all[a]!.x - before[a]!.x, all[a]!.z - before[a]!.z)).toBeLessThan(Math.max(4, speed) / 60 + 1e-6)
        for (let b = 0; b < a; b++) if (Math.abs(all[a]!.y - all[b]!.y) < 0.05 && all[a]!.z * all[b]!.z > 0 && Math.abs(all[a]!.x) < 0.5 && Math.abs(all[b]!.x) < 0.5) expect(Math.abs(all[a]!.x - all[b]!.x), `t ${i}: ${a} and ${b}`).toBeGreaterThan(PITCH - 1e-6)
      }
      before = all
      if (y === was ? false : y === 0 || Math.abs(y - UP) < 1e-9) trips++
      was = y
    }
    expect(trips).toBeGreaterThan(5)
    expect(rode.size).toBeGreaterThanOrEqual(Math.min(count, 2))
    expect(upper.size).toBeGreaterThan(0)
  })

  it('takes a product up with its mover, and the set time to do it', () => {
    // one mover, which starts past the slide on the lower loop
    const w = (world = track('gfx-tms', { control: 'run', movers: 1, transferTime: 0.8, upperTag: 'U' }, [[-0.303, 0, -0.1985]]))
    let moving = 0
    for (let i = 0; i < 60 * 12 && tags(w).U !== 1; i++) {
      const y = slideAt(w)
      w.step()
      if (slideAt(w) !== y) moving++
    }
    expect(tags(w).U).toBe(1)
    expect(moving / 60).toBeGreaterThan(0.75)
    expect(moving / 60).toBeLessThan(0.9)
    const p = w.frame().positions, m = movers(w, 0.13)[0]!
    expect(p[1]).toBeCloseTo(H + UP + 0.04, 2)
    expect(Math.hypot(p[0]! - m.x, p[2]! - m.z)).toBeLessThan(0.08)
  })

  it('goes where the program says: empty, or with the mover that arrives', () => {
    const w = (world = track('gfx-tms', { control: 'run', movers: 4, transfer: 'program', levelTag: 'L', carryTag: 'C', slideTag: 'S', upperTag: 'U', riderTag: 'R' }))
    const run = (input: Record<string, number | boolean>, seconds: number): Record<string, unknown> => {
      w.setBehaviorInputTags(input)
      for (let i = 0; i < 60 * seconds; i++) w.step()
      return tags(w)
    }
    w.setBehaviorDrivenTags(['L', 'C'])
    expect(run({ L: 1, C: false }, 5)).toMatchObject({ S: 1, U: 2 })
    expect(run({ L: 2, C: false }, 8)).toMatchObject({ S: 2, U: 2 })
    expect(run({ L: 1, C: true }, 8)).toMatchObject({ S: 1, U: 1 })
    expect(run({ L: 7, C: true }, 4)).toMatchObject({ S: 1, U: 1 })
    expect(run({ L: 2, C: true }, 8)).toMatchObject({ S: 2, U: 2 })
  })

  it('takes a mover the program has sent onto the slide, and the mover keeps its position', () => {
    const w = (world = track('gfx-tms', { control: 'position', movers: 2, transfer: 'program', levelTag: 'L', slideTag: 'S', upperTag: 'U', riderTag: 'R', target1Tag: 'T1', target2Tag: 'T2', actual1Tag: 'A1' }))
    w.setBehaviorDrivenTags(['L', 'T1', 'T2'])
    const middle = 1.5 + 0.625, inputs: Record<string, number> = {}
    const go = (input: Record<string, number>, seconds: number): Record<string, unknown> => {
      w.setBehaviorInputTags(Object.assign(inputs, input))
      for (let i = 0; i < 60 * seconds; i++) w.step()
      return tags(w)
    }
    // mover 2 is on the upper loop, and waits before the gap it is sent across
    expect(go({ L: 1, T1: 1, T2: 3 + 2.5 }, 5)).toMatchObject({ S: 1, U: 1, R: 0 })
    expect(go({ L: 2 }, 3)).toMatchObject({ S: 1 }) // no mover on the slide yet
    expect(go({ T1: middle }, 4)).toMatchObject({ S: 2, U: 2, R: 1 })
    expect(tags(w).A1).toBeCloseTo(middle, 6)
    expect(go({ T1: 3 }, 4)).toMatchObject({ S: 2, U: 2 })
    expect(tags(w).A1).toBeCloseTo(3, 6)
  })

  it('stops the slide and the movers while the enable tag is false', () => {
    const w = (world = track('gfx-tms', { control: 'run', movers: 3, transferTime: 4, enableTag: 'E', slideTag: 'S' }))
    w.setBehaviorDrivenTags(['E'])
    w.setBehaviorInputTags({ E: true })
    for (let i = 0; i < 60 * 20 && !(slideAt(w) > 0.1 && slideAt(w) < 0.3); i++) w.step()
    expect(tags(w).S).toBe(0)
    w.setBehaviorInputTags({ E: false })
    for (let i = 0; i < 90; i++) w.step()
    const y = slideAt(w)
    for (let i = 0; i < 30; i++) w.step()
    expect(slideAt(w)).toBe(y)
    w.setBehaviorInputTags({ E: true })
    for (let i = 0; i < 60 * 4; i++) w.step()
    expect(slideAt(w)).toBeGreaterThan(y)
  })
})
