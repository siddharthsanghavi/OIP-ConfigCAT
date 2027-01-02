import { describe, expect, it } from 'vitest'
import { airPerCycle, checkCylinder, checkGripper, cylinderForce, formatAirSetup, gripForce, gripLoad, parseAirSetup, sizeKey, terminalShortfall } from './pneumatics'
import { CYLINDERS, GRIPPERS, VALVE_TERMINALS } from './packs/pneumatics'

const series = (id: string) => CYLINDERS.find((s) => s.id === id)!

// Forces as the makers print them, [size, out, in] in newtons. They check the bores and the rods of the pack: a wrong
// rod moves the pull force by several percent.
const PUBLISHED: [id: string, bar: number, rows: [string, number, number][]][] = [
  ['festo-dsnu', 6, [['8', 30, 23], ['10', 47, 40], ['12', 68, 51], ['16', 121, 104], ['20', 189, 158], ['25', 295, 247]]],
  ['festo-adn-s', 6, [['12', 68, 51], ['16', 121, 90], ['20', 188, 141], ['25', 295, 247], ['32', 483, 415], ['40', 754, 686], ['50', 1178, 1057], ['63', 1870, 1750]]],
  ['festo-dgsl', 6, [['4', 17, 13], ['6', 30, 23], ['8', 47, 40], ['10', 68, 51], ['12', 121, 104], ['16', 188, 158], ['20', 295, 247], ['25', 483, 415]]],
  ['smc-cj2', 5, [['10', 39.3, 33], ['16', 101, 90.5]]],
  ['smc-cm2', 5, [['20', 157, 132], ['25', 246, 206], ['32', 402, 346], ['40', 630, 550]]],
  ['smc-cq2', 5, [['12', 57, 42], ['16', 101, 75], ['20', 157, 118], ['25', 245, 189], ['32', 402, 302], ['40', 628, 528], ['50', 982, 825], ['63', 1560, 1400], ['80', 2510, 2270], ['100', 3930, 3570]]],
  ['smc-mxs', 5, [['6', 29, 21], ['8', 51, 38], ['12', 113, 85], ['16', 201, 151], ['20', 314, 236], ['25', 491, 378]]],
]

describe('air hardware', () => {
  it('gives every size the force its maker publishes', () => {
    expect(PUBLISHED.map(([id]) => id).sort()).toEqual(CYLINDERS.map((s) => s.id).sort())
    for (const [id, bar, rows] of PUBLISHED) {
      expect(rows.map((r) => r[0]), id).toEqual(series(id).sizes.map(sizeKey))
      for (const [key, out, back] of rows) {
        const f = cylinderForce(series(id).sizes.find((s) => sizeKey(s) === key)!, bar)
        // small sizes are printed to the nearest newton
        expect(Math.abs(f.out - out), `${id} ${key} out ${f.out}`).toBeLessThan(Math.max(0.8, out * 0.01))
        expect(Math.abs(f.in - back), `${id} ${key} in ${f.in}`).toBeLessThan(Math.max(0.8, back * 0.01))
      }
    }
  })

  it('works out the air for a cycle', () => {
    // bore 32, rod 12, 100 mm: 80.4 cm³ out and 69.1 cm³ back, at 7.013 bar absolute
    expect(airPerCycle({ bore: 32, rod: 12, stroke: [5, 500] }, 100, 6)).toBeCloseTo((0.08042 + 0.06912) * (7.013 / 1.013), 3)
  })

  it('finds a stroke, a speed and a pressure outside the listed range', () => {
    const cq2 = series('smc-cq2')
    const size = cq2.sizes.find((s) => s.bore === 32)!
    expect(checkCylinder(cq2, size, { stroke: 0.1, speeds: [0.3, 0.3], bar: 6 })).toEqual([])
    expect(checkCylinder(cq2, size, { stroke: 0.2, speeds: [0.3, 0.8], bar: 6 }).map((p) => p.kind)).toEqual(['stroke', 'speed'])
    const mxs = series('smc-mxs')
    expect(checkCylinder(mxs, mxs.sizes[0]!, { stroke: 0.05, speeds: [], bar: 8 }).map((p) => p.kind)).toEqual(['pressure'])
    expect(checkGripper(GRIPPERS[0]!, 1).length).toBe(1)
    expect(checkGripper(GRIPPERS[0]!, 6)).toEqual([])
  })

  it('scales a gripper with pressure, and holds a small fraction of its force', () => {
    const mhz2 = GRIPPERS.find((s) => s.id === 'smc-mhz2')!
    const size = mhz2.sizes.find((s) => s.label === '16')!
    expect(gripForce(size, mhz2, 5)).toBe(68)
    expect(size.jawStroke).toBe(3)
    expect(gripLoad(gripForce(size, mhz2, 5))).toBeCloseTo(0.347, 2)
  })

  it('counts the coils a fieldbus connection can switch', () => {
    const t = (id: string) => VALVE_TERMINALS.find((v) => v.id === id)!
    expect(terminalShortfall(t('smc-sy-sec1'), 16)).toEqual({ stations: 0, coils: 0 })
    expect(terminalShortfall(t('smc-sy-sec3'), 16)).toEqual({ stations: 0, coils: 16 })
  })

  it('reads back the setup it wrote, and nothing else', () => {
    const s = { bar: 5, picks: { slide: { series: 'smc-mxs', size: '16' }, grip: { series: 'festo-dhps', size: '20' } } }
    expect(parseAirSetup(formatAirSetup(s))).toEqual(s)
    expect(formatAirSetup({ bar: 5, picks: {} })).toBe('')
    expect(parseAirSetup('x;bar=-1;slide=a/b/c;grip=')).toEqual({ bar: 6, picks: {} })
  })
})
