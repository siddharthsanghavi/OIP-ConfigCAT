// HEPCO GFX guides and movers for a loop of XTS motor modules (_shared/moverTrack.js): which movers are made, and how the
// V rail and a mover's wheels are drawn. The lengths, payloads and wheel sizes are from the GFX catalogue. The shapes are
// drawn here, not taken from a maker's model.
// scripts/build-parts.mjs joins this module into each part's behavior.ts, so every shipped part stands alone.

import { IN, MOTOR_T, MOTOR_TOP, OUT, PLATE_T, ring } from './moverTrack.js'

// id: [length over the buffers (m), wheel diameter (m), typical payload (kg), wheels, name]
export const TRAK_MOVERS = {
  c25: [0.063, 0.025, 1.6, 3, 'C25'],
  s25: [0.083, 0.025, 1.6, 3, 'S25'],
  c34: [0.081, 0.034, 2.7, 3, 'C34'],
  m34: [0.091, 0.034, 2.7, 3, 'M34'],
}
export const RING_MOVERS = {
  c25: [0.0612, 0.025, 1.6, 4, 'C25'],
  m34: [0.089, 0.034, 3.2, 4, 'M34'],
  'sm34-10p': [0.1092, 0.034, 7, 4, 'SM34-10P Strong Mover'],
  'm40-10p': [0.111, 0.04, 8.2, 4, 'M40-10P'],
  'sm40-10p': [0.1092, 0.04, 15, 4, 'SM40-10P Strong Mover'],
}

export const moverOptions = (movers) => Object.keys(movers).map((id) => ({ value: id, label: `${movers[id][4]} (up to ${movers[id][2]} kg)` }))
export const gfxMoverParam = (movers, value) => ({ type: 'enum', default: value, label: 'Mover', group: 'Size', options: moverOptions(movers), desc: 'The Hepco mover. The weight is the typical payload its catalogue gives, and a product heavier than that is not stopped here. Its length sets how close two movers may stand.' })

const RAIL_W = 0.014
// how far outside the centre line the rail's middle is: a wheel fits between it and the motor
const railAt = (wheel) => OUT + 0.003 + wheel + RAIL_W / 2
const LOW = MOTOR_TOP - MOTOR_T // the motor's underside

export const gfxMaterials = () => [
  { id: 'motor', color: [0.035, 0.037, 0.042], metalness: 0.35, roughness: 0.5 },
  { id: 'rail', color: [0.62, 0.63, 0.65], metalness: 0.9, roughness: 0.24 },
  { id: 'alu', color: [0.52, 0.54, 0.56], metalness: 0.35, roughness: 0.45 },
  { id: 'dark', color: [0.011, 0.012, 0.014], metalness: 0.1, roughness: 0.6 },
  { id: 'mark', color: [0.9, 0.32, 0.01], metalness: 0, roughness: 0.55 },
]

/** The motors, the V rail and the support they stand on, along `modules`. Adds to the lists of `out`. */
export function drawGfxTrack(g, out, track, straight, modules, wheel) {
  const r = railAt(wheel), along = (inner, outer, lo, hi, bevel, gap) => ring(g, track, straight, modules, inner, outer, lo, hi, bevel, gap)
  out.motor.push(along(IN, OUT, LOW, MOTOR_TOP, 0.0015, 0.0006))
  out.rail.push(along(-(r - RAIL_W / 2), r + RAIL_W / 2, -0.036, -0.028, 0.0028, 0.0002))
  out.alu.push(along(-(r - 0.005), r + 0.005, LOW - 0.03, -0.035, 0, 0.0002), along(IN - 0.004, r + 0.012, LOW - 0.032, LOW - 0.018, 0.001, 0.0002))
}

/** One mover, in its carrier plate's frame: wheels either side of the rail, and a magnet plate over and under the motor.
 *  The magnet plates narrow inward, as the track does on a curve. */
export function drawGfxMover(g, out, mover, plateWidth) {
  const [length, wheel, , wheels] = mover
  const line = -plateWidth / 2, up = PLATE_T / 2 // from the plate's frame to the part's: z + line, y + up
  const r = railAt(wheel), L = Math.min(length, 0.1) / 2
  const slab = (lo, hi) => g.extrude([[-L, line + OUT + 0.014], [L, line + OUT + 0.014], [L, line + 0.01], [L - 0.014, line - 0.036], [-L + 0.014, line - 0.036], [-L, line + 0.01]], lo + up, hi + up, { axis: 'y', bevel: 0.0008 })
  const web = MOTOR_TOP + 0.004 - (LOW - 0.014)
  out.dark.push(slab(MOTOR_TOP + 0.003, -PLATE_T + 0.0005), slab(LOW - 0.014, LOW - 0.003), g.box([0.014, web, 0.012], [0, (MOTOR_TOP + 0.004 + LOW - 0.014) / 2 + up, line + OUT + 0.0085]))
  const x = length / 2 - wheel / 2 - 0.002, side = RAIL_W / 2 + wheel / 2 - 0.002
  // three wheels: two outside the rail and one inside, which is the one that lets a mover round a tightening curve
  const at = wheels === 4 ? [[-x, 1], [x, 1], [-x, -1], [x, -1]] : [[-x, 1], [x, 1], [x * 0.55, -1]]
  for (const [dx, s] of at) {
    const R = wheel / 2, mid = -0.032 + up
    out.rail.push(g.lathe([[0, mid - 0.006], [R, mid - 0.006], [R - 0.003, mid], [R, mid + 0.006], [0, mid + 0.006]], { axis: 'y', center: [dx, 0, line + r + s * side], segments: 20 }))
    out.dark.push(g.lathe([[0, mid + 0.006], [R * 0.45, mid + 0.006], [R * 0.45, -PLATE_T + up + 0.0005], [0, -PLATE_T + up + 0.0005]], { axis: 'y', center: [dx, 0, line + r + s * side], segments: 12 }))
  }
}

export const gfxLists = () => ({ motor: [], rail: [], alu: [], dark: [], mark: [] })
export const gfxParts = (g, out, link) => Object.keys(out).filter((id) => out[id].length).map((id) => ({ desc: g.merge.apply(g, out[id]), material: id, ...(link ? { link } : {}) }))
