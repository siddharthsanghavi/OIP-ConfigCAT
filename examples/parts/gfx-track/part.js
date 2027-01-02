// GFX PRT2 Track - a loop of XTS motor modules on Hepco's PRT2 ring guide: an oval with 637 mm curves, or a full ring when
// the straights are left out. Wider than the XTS Track, for heavier movers. What sends the movers round is
// _shared/moverTrack.js, and the movers are in _shared/gfxGuide.js.
//
// A half circle is four 45 degree modules of 637 mm diameter, as the GFX catalogue lists them. The shapes are drawn here,
// not taken from a maker's model.
//
// This is the part's source. `npm run build-parts` writes behavior.ts and rig.json.

import { addMover, boxAt, commsParams, fitting, loopOf, modulesOf, motionParams, MOTOR_TOP, MOVER_GAP, moverLink, moversParam, poseMovers, ringCurve, runMovers, standParam, stationParams, STATIONS, trackState } from '../_shared/moverTrack.js'
import { drawGfxMover, drawGfxTrack, gfxLists, gfxMaterials, gfxMoverParam, gfxParts, RING_MOVERS } from '../_shared/gfxGuide.js'

const TRACK = ringCurve(0.637, 4)
const BASE_T = 0.015
const BASE_Y = -0.115 //   the machine plate the track stands on
const POST = 0.16 //       how far past the straights the posts stand

const moverOf = (p) => RING_MOVERS[p.mover] || RING_MOVERS.m34
const pitchOf = (p) => Math.max(moverOf(p)[0], p.plateLength) + MOVER_GAP

const st = trackState()

definePart({
  manifest: { id: 'oip.gfx-track', name: 'GFX PRT2 Track', category: 'Equipment', materials: gfxMaterials() },
  rig(p) {
    const postH = p.standHeight + BASE_Y - BASE_T
    const post = (name, side) => ({ name, shape: { kind: 'box', size: [0.1, postH, 0.4] }, offset: [side * (p.straightLength / 2 + POST), -p.standHeight + postH / 2, 0], finish: 'frame' })
    const foot = (name, side) => ({ name, shape: { kind: 'box', size: [0.24, 0.012, 0.6] }, offset: [side * (p.straightLength / 2 + POST), -p.standHeight + 0.006, 0], finish: 'frame' })
    return {
      links: [
        moverLink(p, TRACK.gauge),
        { name: 'base', shape: { kind: 'box', size: [p.straightLength + 0.76, BASE_T, 0.76] }, offset: [0, BASE_Y - BASE_T / 2, 0], finish: 'frame' },
        post('postA', -1), post('postB', 1), foot('footA', -1), foot('footB', 1),
      ],
      joints: [],
      bounds: { length: p.straightLength + 0.637 + 2 * p.plateWidth, width: 0.637 + 2 * p.plateWidth, top: 0.01, bottom: -p.standHeight },
    }
  },
  params: {
    straightLength: { type: 'number', default: 1, min: 0, max: 10, step: 0.25, label: 'Straight length (m)', group: 'Size', desc: 'Length of each of the two straights, in 250 mm motor modules. 0 makes a full ring. The loop is twice this plus 2 m for the two curves.' },
    mover: gfxMoverParam(RING_MOVERS, 'm34'),
    movers: moversParam(5),
    plateLength: { type: 'number', default: 0.16, min: 0.06, max: 0.5, step: 0.01, label: 'Carrier length (m)', group: 'Size', desc: 'Length of the carrier plate along the track. A plate longer than its mover keeps the movers further apart.' },
    plateWidth: { type: 'number', default: 0.16, min: 0.09, max: 0.5, step: 0.01, label: 'Carrier width (m)', group: 'Size', desc: 'Width of the carrier plate, measured outward from the centre line of the track.' },
    plateColor: { type: 'color', default: '#c8ccd2', label: 'Carrier color', desc: 'Color of the carrier plates.' },
    ...motionParams(true),
    ...stationParams([[0.25, 1], [0.75, 1], [2.5, 1]], false),
    standHeight: standParam,
    ...commsParams(true),
  },
  geometry(g, p) {
    const S = p.straightLength, still = gfxLists(), mover = gfxLists(), modules = modulesOf(TRACK, S)
    drawGfxTrack(g, still, TRACK, S, modules, moverOf(p)[1])
    drawGfxMover(g, mover, moverOf(p), p.plateWidth)
    for (const [from, to] of modules) still.dark.push(boxAt(g, TRACK, S, (from + to) / 2, -0.02, [0.06, 0.02, 0.09], BASE_Y + 0.0075))
    if (p.control === 'stations') for (const row of (p.stations || []).slice(0, STATIONS)) still.mark.push(boxAt(g, TRACK, S, row[0], -0.06, [0.012, 0.004, 0.024], MOTOR_TOP + 0.0015))
    return [...gfxParts(g, still), ...gfxParts(g, mover, 'mover')]
  },
  step(ctx) {
    const p = ctx.params, loop = loopOf(TRACK, p.straightLength), pitch = pitchOf(p)
    if (st.pos.length === 0) for (let i = 0, n = fitting(p, loop, pitch); i < n; i++) addMover(st, (i * loop) / n, 1)
    poseMovers(ctx, st, runMovers(ctx, st, { loop, pitch }), TRACK, 'mover')
  },
})
