import { describe, expect, it } from 'vitest'
import { ATRO_MODULES, ATRO_ROBOTS, ATRO_SOURCE } from '../core/hardware/packs/atro'
import { armPart, armReach, armRig, checkArm, formatArm, parseArm } from '../core/robot/modularArm'
import { validatePart } from './validatePart'

const HEADER = '// Written from the module list in src/core/hardware/packs/atro.ts: change that, then run\n// `npx vitest run src/sim/atroRobot.test.ts --update` and `npm run parts:record`.\n//\n'

/** The robots the catalog ships ready made, in examples/parts/. */
const ATRO_PARTS = [
  { folder: 'atro-robot', id: 'oip.atro-robot', name: 'ATRO 6-Axis Robot', joints: 6 },
  { folder: 'atro-palletizer', id: 'oip.atro-palletizer', name: 'ATRO Palletizing Robot', joints: 5 },
] as const

describe('ATRO robots', () => {
  it('lists each module once', () => {
    expect(new Set(ATRO_MODULES.map((m) => m.id)).size).toBe(ATRO_MODULES.length)
    expect(ATRO_SOURCE).toMatch(/^https:\/\/www\.beckhoff\.com\//)
  })

  it.each(ATRO_ROBOTS.map((r) => [r.joints, r.modules] as const))('puts together a robot of %i joints that loads as a part', (joints, modules) => {
    expect(checkArm(modules, ATRO_MODULES)).toEqual([])
    const arm = armRig(modules, ATRO_MODULES)
    expect(arm.joints).toHaveLength(joints)
    // what was announced for the system: 0.6 to 1.3 m
    const reach = armReach(arm)
    expect(reach).toBeGreaterThan(0.6)
    expect(reach).toBeLessThan(1.3)
    const part = armPart({ id: 'user.arm', name: 'arm' }, modules, ATRO_MODULES)
    const built = validatePart(part.manifest, part.behavior)
    expect(built.diagnostics).toEqual([])
    expect(built.ok).toBe(true)
  })

  it('refuses a list that is not an arm', () => {
    const modules = ATRO_ROBOTS[0]!.modules
    expect(checkArm([], ATRO_MODULES)).not.toEqual([])
    expect(checkArm(modules.slice(1), ATRO_MODULES)).not.toEqual([])
    expect(checkArm(modules.slice(0, -1), ATRO_MODULES)).not.toEqual([])
    expect(checkArm([...modules].reverse(), ATRO_MODULES)).not.toEqual([])
  })

  it.each(ATRO_ROBOTS)('reads a module list back from the text a part keeps', ({ modules }) => {
    expect(parseArm(formatArm(modules))).toEqual(modules)
  })

  it.each(ATRO_PARTS)('ships $folder as its modules make it', async ({ folder, id, name, joints }) => {
    const part = armPart({ id, name, category: 'Equipment' }, ATRO_ROBOTS.find((r) => r.joints === joints)!.modules, ATRO_MODULES)
    await expect(JSON.stringify(part.manifest, null, 2) + '\n').toMatchFileSnapshot(`../../examples/parts/${folder}/rig.json`)
    await expect(HEADER + part.behavior).toMatchFileSnapshot(`../../examples/parts/${folder}/behavior.ts`)
  })
})
