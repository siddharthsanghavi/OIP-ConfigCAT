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
import { SimWorld } from './world'

// The XPlanar Table (examples/parts/xplanar-table): movers that find their own way over a table of tiles. What it has to
// get right: every mover sent somewhere arrives, no two ever overlap on the way, and a load goes with its mover.

const Jolt = await initJolt()
const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const TILE = 240
const H = 0.9

function load(dir: string): ReturnType<typeof buildPackage> {
  const at = join(repo, 'examples', 'parts', dir)
  return buildPackage(JSON.parse(readFileSync(join(at, 'rig.json'), 'utf8')) as PackageManifest, readFileSync(join(at, 'behavior.ts'), 'utf8'))
}

describe('XPlanar Table', () => {
  let world: SimWorld | null = null
  afterEach(() => {
    world?.dispose()
    world = null
    clearPackages()
  })

  const names = (stem: string): Record<string, string> => Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`${stem}${i + 1}Tag`, `${stem}${i + 1}`]))

  function table(params: Record<string, unknown>, boxes: [x: number, z: number][] = []): SimWorld {
    const motor = load('xplanar-table')
    const box = load('box')
    const res = validateScene({
      version: SCENE_VERSION,
      packages: [motor, box],
      parts: [
        { id: 'pm', type: 'part', packageId: motor.id, position: [0, H, 0], rotationY: 0, params: { standHeight: H, cycle: false, ...names('go'), ...names('at'), ...names('x'), ...names('y'), blockedTag: 'Blocked', ...params, ...(params['stations'] ? { stations: (params['stations'] as number[][]).map((r, i) => [i + 1, ...r]) } : {}) } },
        ...boxes.map(([x, z], i) => ({ id: `b${i}`, type: 'part' as const, packageId: box.id, position: [x, H + 0.065, z], rotationY: 0, params: { length: 0.1, width: 0.1, height: 0.1 } })),
      ],
    })
    if (!res.ok) throw new Error(`scene invalid: ${res.errors.join('; ')}`)
    return new SimWorld(Jolt, res.scene)
  }
  const tags = (w: SimWorld): Record<string, number | boolean> => (w.frame().tags?.['pm'] ?? {}) as Record<string, number | boolean>
  const at = (w: SimWorld, i: number): [number, number] => [Number(tags(w)[`x${i}`]), Number(tags(w)[`y${i}`])]
  const run = (w: SimWorld, s: number, each?: () => void): void => { for (let i = 0; i < Math.round(s * 60); i++) { w.step(); each?.() } }
  const go = (w: SimWorld, to: number[]): void => {
    w.setBehaviorDrivenTags(to.map((_, i) => `go${i + 1}`))
    w.setBehaviorInputTags(Object.fromEntries(to.map((s, i) => [`go${i + 1}`, s])))
  }
  /** the least room left between any two movers, in mm: below 0 they overlap. Square movers, standing square */
  const room = (w: SimWorld, n: number, size: number): number => {
    let least = Infinity
    for (let a = 1; a <= n; a++) for (let b = a + 1; b <= n; b++) {
      const [ax, ay] = at(w, a)
      const [bx, by] = at(w, b)
      least = Math.min(least, Math.max(Math.abs(ax - bx), Math.abs(ay - by)) - size)
    }
    return least
  }

  it('stands each mover on its station, and sends one to another at the speed and acceleration set', () => {
    world = table({ tilesX: 10, tilesY: 2, movers: 1, speed: 2, accel: 10, stations: [[1, 1, 0], [10, 1, 0]] })
    run(world, 0.5)
    expect(at(world, 1)[0]).toBeCloseTo(TILE / 2, 6)
    expect(at(world, 1)[1]).toBeCloseTo(TILE / 2, 6)
    expect(tags(world)['at1']).toBe(1)
    go(world, [2])
    let top = 0
    let took = 0
    let last = at(world, 1)[0]
    for (let i = 0; i < 180 && tags(world)['at1'] !== 2; i++) {
      world.step()
      const x = at(world, 1)[0]
      top = Math.max(top, (x - last) * 60 / 1000)
      last = x
      took += 1 / 60
    }
    expect(at(world, 1)[0]).toBeCloseTo(9.5 * TILE, 3)
    expect(top).toBeCloseTo(2, 2)
    // 2.16 m at 2 m/s and 10 m/s2 takes 1.28 s: it ran through without slowing at the tiles between
    expect(took).toBeGreaterThan(1.25)
    expect(took).toBeLessThan(1.45)
  })

  it('brings every mover home through heavy traffic without two ever touching', () => {
    // stations along two edges of a table four tiles deep: a mover at its station never walls another one off
    const stations = [[1, 1, 0], [4, 1, 0], [1, 4, 0], [4, 4, 0], [2, 1, 0], [3, 4, 0], [2, 4, 0], [3, 1, 0]]
    world = table({ tilesX: 4, tilesY: 4, movers: 8, moverSize: '235x235', speed: 2, accel: 10, stations })
    run(world, 0.2)
    let seed = 7
    const pick = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n) }
    for (let round = 0; round < 60; round++) {
      const to = [1, 2, 3, 4, 5, 6, 7, 8]
      for (let i = 7; i > 0; i--) { const j = pick(i + 1); [to[i], to[j]] = [to[j]!, to[i]!] }
      go(world, to)
      let least = Infinity
      const there = (): boolean => to.every((s, i) => tags(world!)[`at${i + 1}`] === s)
      let s = 0
      for (; s < 60 && !there(); s += 1 / 60) { world.step(); least = Math.min(least, room(world, 8, 235)) }
      expect(there(), `round ${round}: sent ${to.join()}, at ${to.map((_, i) => tags(world!)[`at${i + 1}`]).join()}, on ${to.map((_, i) => at(world!, i + 1).map((v) => (v / TILE + 0.5).toFixed(2)).join('/')).join(' ')}`).toBe(true)
      expect(least, `round ${round}`).toBeGreaterThanOrEqual(4.99)
    }
  })

  it('swaps two movers that want each other\'s place', () => {
    world = table({ tilesX: 5, tilesY: 2, movers: 2, stations: [[1, 1, 0], [5, 1, 0]] })
    run(world, 0.2)
    go(world, [2, 1])
    run(world, 8)
    expect([tags(world)['at1'], tags(world)['at2']]).toEqual([2, 1])
  })

  it('waits for a station that is taken, says it is blocked, and goes when it clears', () => {
    world = table({ tilesX: 5, tilesY: 2, movers: 2, stations: [[1, 1, 0], [5, 1, 0], [5, 2, 0]] })
    run(world, 0.2)
    go(world, [2, 2])
    run(world, 5)
    expect(tags(world)).toMatchObject({ at1: 0, at2: 2, Blocked: true })
    go(world, [2, 3])
    run(world, 5)
    expect(tags(world)).toMatchObject({ at1: 2, at2: 3, Blocked: false })
  })

  it('turns a wide mover only once its neighbours are clear', () => {
    world = table({ tilesX: 3, tilesY: 3, movers: 2, moverSize: '235x235', stations: [[1, 1, 0], [3, 3, 0], [2, 2, 45]] })
    run(world, 0.2)
    go(world, [3, 2])
    run(world, 6)
    expect(tags(world), 'the other stands at its station, in the corner it would swing over').toMatchObject({ at1: 0, at2: 2, Blocked: true })
  })

  it('turns a wide mover on the way when the movers beside its station leave no room there', () => {
    world = table({ tilesX: 5, tilesY: 5, movers: 3, moverSize: '155x235', stations: [[1, 5, 0], [3, 5, 0], [5, 1, 0], [2, 5, 90]] })
    run(world, 0.2)
    go(world, [1, 2, 4])
    run(world, 10)
    expect(tags(world)).toMatchObject({ at1: 1, at2: 2, at3: 4, Blocked: false })
  })

  it('brakes and holds while not enabled, and carries on after', () => {
    world = table({ tilesX: 10, tilesY: 2, movers: 1, enableTag: 'En', stations: [[1, 1, 0], [10, 1, 0]] })
    world.setBehaviorDrivenTags(['go1', 'En'])
    world.setBehaviorInputTags({ go1: 2, En: true })
    run(world, 1)
    world.setBehaviorInputTags({ go1: 2, En: false })
    run(world, 0.5)
    const held = at(world, 1)[0]
    run(world, 1)
    expect(at(world, 1)[0]).toBe(held)
    expect(held).toBeLessThan(9 * TILE)
    world.setBehaviorInputTags({ go1: 2, En: true })
    run(world, 4)
    expect(tags(world)['at1']).toBe(2)
  })

  it('carries a load with the mover, round a corner at full acceleration, and sets it free at the station', () => {
    world = table({ movers: 1, speed: 2, accel: 10, stations: [[1, 1, 0], [6, 4, 90]] }, [[-0.6, -0.36]])
    run(world, 0.5)
    const y0 = world.frame().positions[1]!
    go(world, [2])
    run(world, 5)
    const [x, y, z] = world.frame().positions
    expect(tags(world)['at1']).toBe(2)
    expect(x).toBeCloseTo(0.6, 2)
    expect(z).toBeCloseTo(0.36, 2)
    expect(y).toBeCloseTo(y0, 2)
  })

  it('leaves a load behind when it is not held and the mover pulls away too hard', () => {
    world = table({ movers: 1, speed: 2, accel: 10, holdLoad: false, stations: [[1, 1, 0], [6, 4, 90]] }, [[-0.6, -0.36]])
    run(world, 0.5)
    go(world, [2])
    run(world, 5)
    expect(Math.hypot(world.frame().positions[0]! - 0.6, world.frame().positions[2]! - 0.36)).toBeGreaterThan(0.03)
  })

  it('goes round the stations by itself when no program drives it', () => {
    world = table({ cycle: true, dwell: 0.5 })
    const seen = new Set<unknown>()
    run(world, 40, () => seen.add(tags(world!)['at1']))
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('shows real movers where their PLC says they stand, with what they carry, and none before it has answered', () => {
    const w = (world = table({ control: 'mirror', movers: 2, zeroX: 100, ...names('posX'), ...names('posY'), ...names('posC') }, [[-0.6, 0.36]]))
    w.setBehaviorDrivenTags(['posX1', 'posY1', 'posC1', 'posX2', 'posY2', 'posC2'])
    const mover = (i: number): { position: number[]; rotation: number[] } => w.frame().subPoses!['pm']!['mover155x155']!.instances![i] as never
    run(w, 0.1)
    expect(mover(0).position[1]).toBeLessThan(-10)
    // from tile 1, 1 at the front left, 1 m along X and 0.5 m along Y at 0.5 m/s, turning a quarter with it
    for (let i = 0; i <= 120; i++) {
      const k = i / 120
      w.setBehaviorInputTags({ posX1: 220 + 1000 * k, posY1: 120 + 500 * k, posC1: 350 + 90 * k - (350 + 90 * k >= 360 ? 360 : 0) })
      w.step()
    }
    run(w, 1)
    const m = mover(0)
    expect(m.position[0]).toBeCloseTo(1.12 - 0.72, 6)
    expect(m.position[2]).toBeCloseTo(0.48 - 0.62, 6) // Y runs away from the front, which is +Z
    expect(Math.sin(m.rotation[1]!)).toBeCloseTo(Math.sin((80 * Math.PI) / 180), 6)
    const [x, , z] = w.frame().positions
    expect(x).toBeCloseTo(m.position[0]!, 2) // the box came along
    expect(z).toBeCloseTo(m.position[2]!, 2)
    expect(mover(1).position[1]).toBeLessThan(-10)
  })
})
