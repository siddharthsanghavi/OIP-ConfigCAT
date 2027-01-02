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

// The XTS Track (examples/parts/xts-track): movers that each travel on their own round one loop. What it has to get
// right: the loop closes, no mover ever runs into another whatever it is told, a station holds its mover until the dwell
// and the release are both there, and what stands on a carrier goes with it round the curve.

const Jolt = await initJolt()
const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const H = 0.9
const LOOP = 3 // the default track: two 1 m straights and two 0.5 m curves
const DT = 1 / 60

function load(dir: string): ReturnType<typeof buildPackage> {
  const at = join(repo, 'examples', 'parts', dir)
  return buildPackage(JSON.parse(readFileSync(join(at, 'rig.json'), 'utf8')) as PackageManifest, readFileSync(join(at, 'behavior.ts'), 'utf8'))
}

describe('XTS Track', () => {
  let world: SimWorld | null = null
  afterEach(() => {
    world?.dispose()
    world = null
    clearPackages()
  })

  /** the track at the origin, with a 0.1 m box at each of `boxes` (x, z) on carrier height */
  function track(params: Record<string, unknown>, boxes: [number, number][] = []): SimWorld {
    const pkg = load('xts-track')
    const box = load('box')
    const res = validateScene({
      version: SCENE_VERSION,
      packages: [pkg, box],
      parts: [
        { id: 'xts', type: 'part', packageId: pkg.id, position: [0, H, 0], rotationY: 0, params: { standHeight: H, ...params } },
        ...boxes.map(([x, z], i) => ({ id: `b${i}`, type: 'part' as const, packageId: box.id, position: [x, H + 0.051, z], rotationY: 0, params: { length: 0.1, width: 0.1, height: 0.1, mass: 1 } })),
      ],
    })
    if (!res.ok) throw new Error(`scene invalid: ${res.errors.join('; ')}`)
    return new SimWorld(Jolt, res.scene)
  }
  const held = (w: SimWorld): number => (w as unknown as { holders: Map<number, unknown> }).holders.size
  const tags = (w: SimWorld): Record<string, unknown> => w.frame().tags?.['xts'] ?? {}
  const actuals = (n: number): Record<string, string> => Object.assign({}, ...Array.from({ length: n }, (_, i) => ({ [`target${i + 1}Tag`]: `T${i + 1}`, [`actual${i + 1}Tag`]: `A${i + 1}` })))
  const positions = (w: SimWorld, n: number): number[] => Array.from({ length: n }, (_, i) => tags(w)[`A${i + 1}`] as number)
  const command = (w: SimWorld, targets: number[], more: Record<string, boolean | number> = {}): void => w.setBehaviorInputTags({ ...Object.fromEntries(targets.map((t, i) => [`T${i + 1}`, t])), ...more })
  /** centre of each mover's plate, part frame, by the sub poses the run reports */
  const plates = (w: SimWorld): { x: number; z: number; yaw: number }[] => {
    const inst = w.frame().subPoses?.['xts']?.['mover']?.instances ?? []
    return inst.map((p) => ({ x: p!.position![0]!, z: p!.position![2]!, yaw: p!.rotation![1]! }))
  }

  it('draws the motor modules, the rail and the movers', () => {
    const h = create(load('xts-track').behavior)
    const drawn = geometry(h)
    expect(error()).toBe('')
    const parts = JSON.parse(drawn) as { material?: string; link?: string }[]
    destroy(h)
    expect(new Set(parts.map((p) => p.material))).toEqual(new Set(['motor', 'rail', 'dark', 'mark', 'body']))
    expect(parts.filter((p) => p.link === 'mover').length).toBe(2)
  })

  it('closes the loop: a mover travels it in even steps, back to where it started', () => {
    world = track({ movers: 1, control: 'follow', plateWidth: 0.05, speed: 4, ...actuals(1) })
    world.setBehaviorDrivenTags(['T1'])
    for (let i = 0; i < 60; i++) { command(world, [0]); world.step() }
    const start = plates(world)[0]!
    // the centre line under the plate's middle, which is where the track's length is measured
    const line = (p: { x: number; z: number; yaw: number }): [number, number] => [p.x - Math.sin(p.yaw) * 0.025, p.z - Math.cos(p.yaw) * 0.025]
    let at = line(start), widest = 0, furthest = 0
    for (let i = 1; i <= 300; i++) {
      command(world, [(i * LOOP) / 300])
      world.step()
      const p = line(plates(world)[0]!)
      expect(Math.hypot(p[0] - at[0], p[1] - at[1]), `step ${i}`).toBeCloseTo(LOOP / 300, 4)
      at = p
      widest = Math.max(widest, Math.abs(p[1]))
      furthest = Math.max(furthest, Math.abs(p[0]))
    }
    const end = plates(world)[0]!
    expect(end.x).toBeCloseTo(start.x, 6)
    expect(end.z).toBeCloseTo(start.z, 6)
    // the published size of a curve module: 267 mm between the straights, 194.5 mm deep to the motor's edge
    expect(widest * 2).toBeCloseTo(0.267, 4)
    expect(furthest - 0.5 + 0.0198).toBeCloseTo(0.1945, 3)
  })

  it('moves to a target within the speed and acceleration it is given, without overshoot', () => {
    world = track({ movers: 1, control: 'position', speed: 1, accel: 5, ...actuals(1) })
    world.setBehaviorDrivenTags(['T1'])
    command(world, [0])
    for (let i = 0; i < 60; i++) world.step()
    command(world, [1.2])
    let last = 0, lastV = 0, top = 0, ticks = 0
    for (let i = 0; i < 180; i++) {
      world.step()
      const x = positions(world, 1)[0]!, v = (x - last) / DT
      expect(x).toBeLessThanOrEqual(1.2 + 1e-9)
      expect(Math.abs(v - lastV) / DT).toBeLessThanOrEqual(5 + 1e-6)
      if (x < 1.2 - 1e-4) ticks++
      top = Math.max(top, v)
      last = x
      lastV = v
    }
    expect(last).toBeCloseTo(1.2, 6)
    expect(top).toBeCloseTo(1, 6)
    expect(ticks * DT).toBeGreaterThan(1.39) // 1.2 m at 1 m/s plus 0.2 s of ramps
    expect(ticks * DT).toBeLessThan(1.5)
  })

  it.each(['position', 'follow'])('keeps every mover clear of the next, whatever the targets say (%s)', (control) => {
    const N = 6
    world = track({ movers: N, control, speed: 3, accel: 20, plateLength: 0.1, ...actuals(N) })
    world.setBehaviorDrivenTags(Array.from({ length: N }, (_, i) => `T${i + 1}`))
    let seed = 7
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
    let targets = Array.from({ length: N }, () => 0)
    let closest = Infinity, travelled = 0
    let was = Array.from({ length: N }, (_, i) => (i * LOOP) / N)
    for (let i = 0; i < 60 * 40; i++) {
      if (i % 40 === 0) targets = targets.map(() => random() * 8 - 4) // crossing each other, and both ways
      command(world, targets)
      world.step()
      const at = positions(world, N)
      for (let k = 0; k < N; k++) closest = Math.min(closest, (k === N - 1 ? at[0]! + LOOP : at[k + 1]!) - at[k]!)
      travelled += Math.abs(at[0]! - was[0]!)
      was = at
    }
    expect(travelled, 'they did move').toBeGreaterThan(5)
    expect(closest, 'and met').toBeLessThan(0.103)
    expect(closest).toBeGreaterThanOrEqual(0.102 - 1e-9) // the 0.1 m carrier and 2 mm
  })

  it('holds a mover at a station until its dwell is over and the program releases it, and queues the rest', () => {
    world = track({ movers: 3, stations: [[0.5, 0.5]], present1Tag: 'P', mover1Tag: 'M', release1Tag: 'R', movingTag: 'Moving' })
    world.setBehaviorDrivenTags(['R'])
    world.setBehaviorInputTags({ R: false })
    for (let i = 0; i < 60 * 8; i++) world.step()
    // mover 1 started at 0, nearest the station; the others stand behind it, 0.102 m apart
    expect(tags(world)).toMatchObject({ P: true, M: 1, Moving: false })
    const x = plates(world).map((p) => p.x)
    expect(x[0]).toBeCloseTo(0, 5)
    expect(x[2]).toBeCloseTo(-0.102, 3)
    expect(x[1]).toBeCloseTo(-0.204, 3)
    world.setBehaviorInputTags({ R: true })
    world.step(); world.step()
    world.setBehaviorInputTags({ R: false })
    for (let i = 0; i < 60; i++) world.step()
    expect(tags(world)).toMatchObject({ P: true, M: 3 })
  })

  it('a released mover with no room to leave goes as soon as there is, and does not wait its dwell again', () => {
    // two stations one mover apart: the first mover's way is blocked by the one standing at the second
    world = track({ movers: 2, stations: [[0.5, 1], [0.602, 1]], present1Tag: 'P1', mover1Tag: 'M1', present2Tag: 'P2', mover2Tag: 'M2', release2Tag: 'R2' })
    world.setBehaviorDrivenTags(['R2'])
    world.setBehaviorInputTags({ R2: false })
    for (let i = 0; i < 60 * 12; i++) world.step()
    expect(tags(world)).toMatchObject({ M2: 1 })
    world.setBehaviorInputTags({ R2: true })
    for (let i = 0; i < 30; i++) world.step()
    expect(tags(world)).toMatchObject({ M2: 2 })
  })

  it('carries a product round the curve to the other side, and lets go of it at the station', () => {
    // plate middles: z = 0.1335 + 0.06; the mover starts at the left end of the front straight
    world = track({ movers: 1, speed: 2, stations: [[2, 30]], present1Tag: 'P' }, [[-0.5, 0.1935]])
    for (let i = 0; i < 60; i++) world.step()
    expect(held(world), 'gripped on the way').toBe(1)
    for (let i = 0; i < 60 * 3; i++) world.step()
    expect(tags(world)).toMatchObject({ P: true })
    const p = world.frame().positions
    expect(p[0]).toBeCloseTo(0, 2)
    expect(p[2]).toBeCloseTo(-0.1935, 2)
    expect(p[1]).toBeCloseTo(H + 0.05, 2)
    expect(held(world), 'let go of at the station').toBe(0)
  })

  it('stops every mover while the enable tag is false, and carries on after', () => {
    world = track({ movers: 2, control: 'run', enableTag: 'En', movingTag: 'Moving' })
    world.setBehaviorDrivenTags(['En'])
    world.setBehaviorInputTags({ En: true })
    for (let i = 0; i < 90; i++) world.step()
    expect(tags(world)).toMatchObject({ Moving: true })
    world.setBehaviorInputTags({ En: false })
    for (let i = 0; i < 30; i++) world.step()
    expect(tags(world)).toMatchObject({ Moving: false })
    world.setBehaviorInputTags({ En: true })
    for (let i = 0; i < 30; i++) world.step()
    expect(tags(world)).toMatchObject({ Moving: true })
  })

  it('leaves out the movers a short loop has no room for', () => {
    world = track({ straightLength: 0.25, movers: 12, plateLength: 0.2, control: 'run' })
    for (let i = 0; i < 60; i++) world.step()
    const inst = world.frame().subPoses!['xts']!['mover']!.instances!
    expect(inst.filter((p) => p!.position![1]! > -1).length).toBe(6) // 1.5 m holds seven at 0.202 m, less one to move
  })

  it('shows real movers where their PLC says they stand, through the join of the loop, and none before it has answered', () => {
    const names = { axis1Tag: 'R1', axis2Tag: 'R2', axis3Tag: 'R3', actual1Tag: 'A1' }
    const w = (world = track({ control: 'mirror', movers: 3, ...names }))
    w.setBehaviorDrivenTags(['R1', 'R2', 'R3'])
    for (let i = 0; i < 30; i++) w.step()
    const at = (i: number): number[] => w.frame().subPoses!['xts']!['mover']!.instances![i]!.position!
    for (let i = 0; i < 3; i++) expect(at(i)[1]).toBeLessThan(-10)
    // mover 1 wraps at the loop's 3000 mm, mover 2 counts on past it; the third has no reading
    let last = NaN
    for (let i = 0; i < 120; i++) {
      const mm = 2600 + i * 10
      w.setBehaviorInputTags({ R1: mm % 3000, R2: mm + 2500 })
      w.step()
      const a = tags(w).A1 as number
      if (i > 0) expect(a - last).toBeGreaterThanOrEqual(-1e-9)
      if (i > 0) expect(a - last).toBeLessThan(0.011)
      last = a
    }
    for (let i = 0; i < 20; i++) w.step()
    expect(((tags(w).A1 as number) % LOOP)).toBeCloseTo(3.79 - 3, 9)
    expect(at(0)[0]).toBeCloseTo(0.79 - 0.5, 6) // on the front straight, which starts at x = -0.5
    expect(at(2)[1]).toBeLessThan(-10)
  })
})
