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

// The pneumatic parts (docs/pneumatics.md): what each valve does when its coils drop, that the cylinder really moves
// cargo, and that the pick-and-place carries a part by its jaws and says so only when it holds one.

const Jolt = await initJolt()
const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

function load(dir: string): ReturnType<typeof buildPackage> {
  const at = join(repo, 'examples', 'parts', dir)
  return buildPackage(JSON.parse(readFileSync(join(at, 'rig.json'), 'utf8')) as PackageManifest, readFileSync(join(at, 'behavior.ts'), 'utf8'))
}

interface Box { at: [number, number, number]; size: [number, number, number] }

describe('pneumatic parts', () => {
  let world: SimWorld | null = null
  afterEach(() => {
    world?.dispose()
    world = null
    clearPackages()
  })

  function scene(dir: string, y: number, params: Record<string, unknown>, boxes: Box[] = []): SimWorld {
    const part = load(dir)
    const box = load('box')
    const res = validateScene({
      version: SCENE_VERSION,
      packages: [part, box],
      parts: [
        { id: 'unit', type: 'part', packageId: part.id, position: [0, y, 0], rotationY: 0, params },
        ...boxes.map((b, i) => ({ id: `b${i}`, type: 'part' as const, packageId: box.id, position: b.at, rotationY: 0, params: { length: b.size[0], height: b.size[1], width: b.size[2], mass: 1 } })),
      ],
    })
    if (!res.ok) throw new Error(`scene invalid: ${res.errors.join('; ')}`)
    world = new SimWorld(Jolt, res.scene)
    return world
  }
  const run = (s: number): void => { for (let i = 0; i < Math.round(s * 60); i++) world!.step() }
  const tags = (): Record<string, unknown> => world!.frame().tags?.['unit'] ?? {}
  const set = (v: Record<string, boolean | number>): void => world!.setBehaviorInputTags(v)
  const at = (i: number): number[] => Array.from(world!.frame().positions.slice(i * 3, i * 3 + 3))

  const CYL = { stroke: 0.3, extendSpeed: 0.5, retractSpeed: 0.5, extendTag: 'Out', retractTag: 'Back', airTag: 'Air', extendedTag: 'IsOut', retractedTag: 'IsIn' }

  it('pushes a case the length of its stroke, and its switches make at the ends', () => {
    // the plate's face is at z = 0, and the case stands 5 cm ahead of it
    scene('air-cylinder', 0.1, CYL, [{ at: [0, 0.1, -0.15], size: [0.2, 0.2, 0.2] }])
    world!.setBehaviorDrivenTags(['Out'])
    set({ Out: false })
    run(0.5)
    expect(tags()).toMatchObject({ IsOut: false, IsIn: true })
    expect(at(0)[2]).toBeCloseTo(-0.15, 2)
    set({ Out: true })
    run(0.3)
    expect(tags(), 'mid stroke').toMatchObject({ IsOut: false, IsIn: false })
    run(0.7)
    expect(tags()).toMatchObject({ IsOut: true, IsIn: false })
    expect(at(0)[2]).toBeLessThan(-0.39)
    expect(at(0)[2]).toBeGreaterThan(-0.55)
    set({ Out: false })
    run(1)
    expect(tags(), 'the spring brings it home').toMatchObject({ IsOut: false, IsIn: true })
  })

  it('holds its last position on a two-coil valve, and ignores both coils together', () => {
    scene('air-cylinder', 1, { ...CYL, valve: 'double' })
    world!.setBehaviorDrivenTags(['Out', 'Back'])
    set({ Out: true, Back: false })
    run(0.1)
    set({ Out: false, Back: false })
    run(1)
    expect(tags(), 'a pulse is enough').toMatchObject({ IsOut: true })
    set({ Out: true, Back: true })
    run(1)
    expect(tags()).toMatchObject({ IsOut: true })
    set({ Out: false, Back: true })
    run(1)
    expect(tags()).toMatchObject({ IsIn: true })
  })

  it('stops between the ends on a closed-centre valve, and with the air off', () => {
    scene('air-cylinder', 1, { ...CYL, valve: 'centre' })
    world!.setBehaviorDrivenTags(['Out', 'Back', 'Air'])
    set({ Out: true, Back: false, Air: true })
    run(0.3)
    set({ Out: false, Back: false, Air: true })
    run(1)
    expect(tags()).toMatchObject({ IsOut: false, IsIn: false })
    set({ Out: true, Back: false, Air: false })
    run(1)
    expect(tags(), 'no air').toMatchObject({ IsOut: false, IsIn: false })
    set({ Out: true, Back: false, Air: true })
    run(1)
    expect(tags()).toMatchObject({ IsOut: true })
  })

  // the gripper hangs 0.3 m in front of the column, and the floor is the pick and the place
  const ARM = {
    reach: 0.2, lift: 0.1, gripHeight: 0.1, partWidth: 0.1, extendTag: 'Ext', lowerTag: 'Low', gripTag: 'Grip',
    extendedTag: 'IsExt', retractedTag: 'IsRet', loweredTag: 'IsLow', raisedTag: 'IsUp', openTag: 'IsOpen', heldTag: 'Held',
  }
  const PART: Box = { at: [0.3, 0.075, 0], size: [0.1, 0.15, 0.1] }

  it('carries a part from the pick to the place', () => {
    scene('air-pick-and-place', 0, ARM, [PART])
    world!.setBehaviorDrivenTags(['Ext', 'Low', 'Grip'])
    set({ Ext: false, Low: true, Grip: false })
    run(0.6)
    expect(tags()).toMatchObject({ IsLow: true, IsRet: true, IsOpen: true, Held: false })
    set({ Ext: false, Low: true, Grip: true })
    run(0.3)
    expect(tags()).toMatchObject({ Held: true, IsOpen: false })
    set({ Ext: false, Low: false, Grip: true })
    run(0.6)
    expect(tags()).toMatchObject({ IsUp: true })
    expect(at(0)[1]).toBeCloseTo(0.175, 2)
    set({ Ext: true, Low: false, Grip: true })
    run(0.8)
    expect(tags()).toMatchObject({ IsExt: true })
    set({ Ext: true, Low: true, Grip: true })
    run(0.6)
    set({ Ext: true, Low: true, Grip: false })
    run(0.3)
    expect(tags()).toMatchObject({ Held: false, IsOpen: true })
    set({ Ext: false, Low: false, Grip: false })
    run(1)
    expect(at(0)[0]).toBeCloseTo(0.5, 2)
    expect(at(0)[1]).toBeCloseTo(0.075, 2)
  })

  it('reports no part when the jaws close on nothing', () => {
    scene('air-pick-and-place', 0, ARM, [{ ...PART, at: [0.3, 0.075, 0.4] }])
    world!.setBehaviorDrivenTags(['Ext', 'Low', 'Grip'])
    set({ Ext: false, Low: true, Grip: true })
    run(1)
    expect(tags()).toMatchObject({ IsLow: true, IsOpen: false, Held: false })
  })

  it('lights the manifold lamp of each bit in the coil word, the top bit too', () => {
    scene('valve-manifold', 1, { stations: 16, coilTag: 'Coils' })
    world!.setBehaviorDrivenTags(['Coils'])
    const lit = (): string[] => Object.entries(world!.frame().lamps?.['unit'] ?? {}).filter(([, on]) => on).map(([k]) => k).sort()
    set({ Coils: 0b100101 })
    run(0.1)
    expect(lit()).toEqual(['coil0', 'coil2', 'coil5'])
    set({ Coils: -2147483648 })
    run(0.1)
    expect(lit()).toEqual(['coil31'])
  })
})
