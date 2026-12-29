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

// The Zoned Roller Conveyor (examples/parts/zoned-roller-conveyor): four zones that run and stop alone. What it has to
// get right: a queue forms one load a zone without touching, a release lets it go, and with PLC control a zone runs
// only while its own tag does.

const Jolt = await initJolt()
const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const H = 0.8
const LEN = 3
const BOX = 0.4

function load(dir: string): ReturnType<typeof buildPackage> {
  const at = join(repo, 'examples', 'parts', dir)
  return buildPackage(JSON.parse(readFileSync(join(at, 'rig.json'), 'utf8')) as PackageManifest, readFileSync(join(at, 'behavior.ts'), 'utf8'))
}

describe('Zoned Roller Conveyor', () => {
  let world: SimWorld | null = null
  afterEach(() => {
    world?.dispose()
    world = null
    clearPackages()
  })

  function bed(params: Record<string, unknown>, boxes: number[]): SimWorld {
    const conv = load('zoned-roller-conveyor')
    const box = load('box')
    const res = validateScene({
      version: SCENE_VERSION,
      packages: [conv, box],
      parts: [
        { id: 'bed', type: 'part', packageId: conv.id, position: [0, H, 0], rotationY: 0, params: { length: LEN, standHeight: H, fpmUnits: false, speed: 0.6, ...params } },
        ...boxes.map((x, i) => ({ id: `b${i}`, type: 'part' as const, packageId: box.id, position: [x, H + 0.101, 0], rotationY: 0, params: { length: BOX, width: 0.3, height: 0.2 } })),
      ],
    })
    if (!res.ok) throw new Error(`scene invalid: ${res.errors.join('; ')}`)
    return new SimWorld(Jolt, res.scene)
  }
  const run = (w: SimWorld, s: number): void => { for (let i = 0; i < s * 60; i++) w.step() }
  const xOf = (w: SimWorld, i: number): number => w.frame().positions[i * 3]!
  const eyeAt = (zone: number): number => -LEN / 2 + zone * (LEN / 4) - 0.15

  it('queues one load a zone, none touching, and holds them until released', () => {
    world = bed({ releaseTag: 'Rel', fullTag: 'Full', runningTag: 'Moving' }, [0.3, -0.5, -1.3])
    world.setBehaviorDrivenTags(['Rel'])
    world.setBehaviorInputTags({ Rel: false })
    let full = false
    for (let i = 0; i < 8 * 60; i++) { world.step(); full ||= world.frame().tags?.['bed']?.['Full'] === true }
    for (let i = 0; i < 3; i++) {
      // stopped with its nose just past its zone's eye
      expect(xOf(world, i) + BOX / 2 - eyeAt(4 - i), `load ${i}`).toBeGreaterThan(0)
      expect(xOf(world, i) + BOX / 2 - eyeAt(4 - i), `load ${i}`).toBeLessThan(0.12)
    }
    for (let i = 1; i < 3; i++) expect(xOf(world, i - 1) - xOf(world, i) - BOX, 'gap').toBeGreaterThan(0.2)
    expect(world.frame().tags?.['bed']).toMatchObject({ Full: false })
    expect(full, 'the last load covered the infeed eye on its way in').toBe(true)
    const held = xOf(world, 2)
    run(world, 2)
    expect(xOf(world, 2)).toBeCloseTo(held, 3)
    world.setBehaviorInputTags({ Rel: true })
    run(world, 2)
    expect(xOf(world, 0)).toBeGreaterThan(LEN / 2)
    expect(xOf(world, 2)).toBeGreaterThan(held + 0.8)
    expect(world.frame().tags?.['bed']).toMatchObject({ Moving: true })
  })

  it('sets a singulated queue off one load at a time, a train all at once', () => {
    const second = (release: string): number => {
      const w = bed({ releaseTag: 'Rel', release }, [0.2, -0.3])
      w.setBehaviorDrivenTags(['Rel'])
      w.setBehaviorInputTags({ Rel: false })
      run(w, 6)
      const from = xOf(w, 1)
      w.setBehaviorInputTags({ Rel: true })
      run(w, 0.5)
      const moved = xOf(w, 1) - from
      w.dispose()
      clearPackages()
      return moved
    }
    expect(second('train')).toBeGreaterThan(0.15)
    expect(second('singulated')).toBeLessThan(0.01)
  })

  it('with PLC control runs a zone only while its own tag does, and publishes the eyes', () => {
    world = bed({ control: 'plc', run1Tag: 'R1', run2Tag: 'R2', eye1Tag: 'E1', eye2Tag: 'E2' }, [-1.3])
    run(world, 1)
    expect(xOf(world, 0)).toBeCloseTo(-1.3, 2)
    world.setBehaviorDrivenTags(['R1', 'R2'])
    world.setBehaviorInputTags({ R1: true, R2: false })
    run(world, 0.5)
    expect(world.frame().tags?.['bed']).toMatchObject({ E1: true, E2: false })
    run(world, 4)
    const waits = xOf(world, 0) // over the joint into zone 2, whose motor is off
    expect(waits).toBeLessThan(-0.4)
    world.setBehaviorInputTags({ R1: true, R2: true })
    run(world, 0.8)
    expect(xOf(world, 0)).toBeGreaterThan(waits + 0.3)
    expect(world.frame().tags?.['bed']).toMatchObject({ E2: true })
  })

  it('holds the commanded speed to the range the motor roller can turn', () => {
    const went = (speed: number): number => {
      const w = bed({ speed, minSpeed: 0.1, maxSpeed: 0.5 }, [-1.2])
      run(w, 1)
      const x0 = xOf(w, 0)
      run(w, 2)
      const v = (xOf(w, 0) - x0) / 2
      w.dispose()
      clearPackages()
      return v
    }
    expect(went(2)).toBeCloseTo(0.5, 1)
    expect(went(0.02)).toBeCloseTo(0.1, 1)
    expect(went(0)).toBeCloseTo(0, 2)
  })
})
