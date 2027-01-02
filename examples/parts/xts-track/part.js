// XTS Track - a loop of linear motor modules with movers that each travel on their own: two straights and two 180 degree
// curves, lying flat, with a carrier plate on every mover. What sends the movers round is _shared/moverTrack.js.
//
// The modules' lengths and the loop's width are the published ones for the AT2000 and AT2050 modules. The movers run on
// Beckhoff's own rail, or on Hepco's GFX 1-Trak Lite (_shared/gfxGuide.js), which takes the same modules. The shapes are
// drawn here, not taken from a maker's model.
//
// This is the part's source. `npm run build-parts` writes behavior.ts (this script as the app ships it, with
// `manifest` / `rig()` left out) and rig.json (the manifest, with the rig compiled from rig()).

import { addMover, boxAt, commsParams, fitting, loopOf, IN, MODULE, modulesOf, motionParams, MOTOR_T, MOTOR_TOP, MOVER_GAP, moverLink, moversParam, OUT, PLATE_T, poseMovers, rampedCurve, ring, runMovers, standParam, stationParams, STATIONS, trackState } from '../_shared/moverTrack.js'
import { drawGfxMover, drawGfxTrack, gfxLists, gfxMaterials, gfxParts, TRAK_MOVERS } from '../_shared/gfxGuide.js'

const TRACK = rampedCurve()
const BASE_T = 0.012
const BASE_Y = -0.115 //     the machine plate the modules stand on
const MOVER_L = 0.07 //      the length of a mover on Beckhoff's rail

const gfxOf = (p) => TRAK_MOVERS[p.guide] || null
// centre to centre when two movers stand as close as they may
const pitchOf = (p) => Math.max(gfxOf(p) ? gfxOf(p)[0] : MOVER_L, p.plateLength) + MOVER_GAP

const st = trackState()

definePart({
  manifest: {
    id: 'oip.xts-track',
    name: 'XTS Track',
    category: 'Equipment',
    materials: [...gfxMaterials(), { id: 'body', color: [0.42, 0.43, 0.45], metalness: 0.75, roughness: 0.42 }],
  },
  rig(p) {
    const postH = p.standHeight + BASE_Y - BASE_T
    const post = (name, side) => ({ name, shape: { kind: 'box', size: [0.1, postH, 0.16] }, offset: [side * (p.straightLength / 2), -p.standHeight + postH / 2, 0], finish: 'frame' })
    const foot = (name, side) => ({ name, shape: { kind: 'box', size: [0.24, 0.012, 0.3] }, offset: [side * (p.straightLength / 2), -p.standHeight + 0.006, 0], finish: 'frame' })
    return {
      links: [
        moverLink(p, TRACK.gauge),
        { name: 'base', shape: { kind: 'box', size: [p.straightLength + 0.42, BASE_T, 0.36] }, offset: [0, BASE_Y - BASE_T / 2, 0], finish: 'frame' },
        post('postA', -1), post('postB', 1), foot('footA', -1), foot('footB', 1),
      ],
      joints: [],
      bounds: { length: p.straightLength + 0.6, width: 2 * p.plateWidth + 0.27, top: 0.01, bottom: -p.standHeight },
    }
  },
  params: {
    straightLength: { type: 'number', default: 1, min: 0.25, max: 10, step: 0.25, label: 'Straight length (m)', group: 'Size', desc: 'Length of each of the two straights, in 250 mm motor modules. The loop is twice this plus 1 m for the two curves.' },
    guide: { type: 'enum', default: 'beckhoff', label: 'Guide rail and mover', group: 'Size', options: [{ value: 'beckhoff', label: 'Beckhoff rail, 70 mm mover' }, ...Object.keys(TRAK_MOVERS).map((id) => ({ value: id, label: `Hepco GFX 1-Trak Lite, ${TRAK_MOVERS[id][4]} (up to ${TRAK_MOVERS[id][2]} kg)` }))], desc: 'What the movers run on. The motor modules are the same. A Hepco mover\'s weight is the typical payload its catalogue gives, and a heavier product is not stopped here. The mover\'s length sets how close two may stand.' },
    movers: moversParam(5),
    plateLength: { type: 'number', default: 0.1, min: 0.05, max: 0.4, step: 0.01, label: 'Carrier length (m)', group: 'Size', desc: 'Length of the carrier plate along the track. A plate longer than its mover keeps the movers further apart.' },
    plateWidth: { type: 'number', default: 0.12, min: 0.05, max: 0.4, step: 0.01, label: 'Carrier width (m)', group: 'Size', desc: 'Width of the carrier plate, measured outward from the centre line of the track.' },
    plateColor: { type: 'color', default: '#c8ccd2', label: 'Carrier color', desc: 'Color of the carrier plates.' },
    ...motionParams(true),
    ...stationParams([[0.25, 1], [0.75, 1], [2, 1]], false),
    standHeight: standParam,
    ...commsParams(true),
  },
  geometry(g, p) {
    const S = p.straightLength, still = { ...gfxLists(), body: [] }, mover = { ...gfxLists(), body: [] }
    const y1 = MOTOR_TOP, y0 = MOTOR_TOP - MOTOR_T, modules = modulesOf(TRACK, S), gfx = gfxOf(p)
    if (gfx) {
      drawGfxTrack(g, still, TRACK, S, modules, gfx[1])
      drawGfxMover(g, mover, gfx, p.plateWidth)
    } else {
      still.motor.push(ring(g, TRACK, S, modules, IN, OUT, y0, y1, 0.0015, 0.0006))
      // the guide rail along the outer edge, which the movers' rollers run on
      still.rail.push(ring(g, TRACK, S, modules, -OUT, OUT + 0.008, (y0 + y1) / 2 - 0.009, (y0 + y1) / 2 + 0.009, 0.001, 0))
      // One mover, in the carrier plate's frame: the centre line is half a plate width in from the plate's middle. The body
      // hangs outside the rail, and a magnet plate reaches in over the motor and another under it. They narrow inward, as
      // the track does on a curve.
      const line = -p.plateWidth / 2, up = PLATE_T / 2 // from the plate's frame to the part's: z + line, y + up
      const L = MOVER_L / 2
      const slab = (lo, hi) => g.extrude([[-L, line + 0.05], [L, line + 0.05], [L, line + 0.01], [L - 0.014, line - 0.036], [-L + 0.014, line - 0.036], [-L, line + 0.01]], lo + up, hi + up, { axis: 'y', bevel: 0.0008 })
      mover.dark.push(slab(y1 + 0.003, -PLATE_T + 0.0005), slab(y0 - 0.014, y0 - 0.003))
      mover.body.push(g.bevelBox([MOVER_L, -PLATE_T - (y0 - 0.014), 0.02], [0, (-PLATE_T + y0 - 0.014) / 2 + up, line + 0.041], 0.002))
    }
    // the brackets the modules stand on, two to a module
    for (let s = MODULE / 4; s < loopOf(TRACK, S); s += MODULE / 2) still.dark.push(boxAt(g, TRACK, S, s, -0.045, [0.03, y0 - BASE_Y, 0.03], (y0 + BASE_Y) / 2))
    // a marker on the motor at each station
    if (p.control === 'stations') for (const row of (p.stations || []).slice(0, STATIONS)) still.mark.push(boxAt(g, TRACK, S, row[0], -0.06, [0.012, 0.004, 0.024], y1 + 0.0015))
    return [...gfxParts(g, still), ...gfxParts(g, mover, 'mover')]
  },
  step(ctx) {
    const p = ctx.params, loop = loopOf(TRACK, p.straightLength), pitch = pitchOf(p)
    if (st.pos.length === 0) for (let i = 0, n = fitting(p, loop, pitch); i < n; i++) addMover(st, (i * loop) / n, 1)
    poseMovers(ctx, st, runMovers(ctx, st, { loop, pitch }), TRACK, 'mover')
  },
})
