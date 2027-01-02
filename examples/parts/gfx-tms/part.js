// GFX TMS Track - two ovals of XTS motor modules on Hepco's 1-Trak Lite guide, one above the other, and the transfer slide
// of Hepco's track management system between them: a ball screw lifts one straight module, with a mover on it, from one
// loop to the other. What sends the movers round is _shared/moverTrack.js, and the movers are in _shared/gfxGuide.js.
//
// The slide carries the middle module of the back straight. While it is at one loop, the other has a gap there, and its
// movers wait short of the gap. Before the slide leaves a loop, movers that cannot stop in time go on over it, and the
// ones behind wait. A position means the same place on both loops, so a mover keeps its position as it changes level.
//
// Hepco publishes the slide's fastest cycle (0.4 s) and that loops can be stacked. The arrangement here, one slide on the
// back straight, is our own. The shapes are drawn here too, not taken from a maker's model.
//
// This is the part's source. `npm run build-parts` writes behavior.ts and rig.json.

import { addMover, boxAt, commsParams, loopOf, MODULE, modulesOf, motionParams, MOTOR_TOP, MOVER_GAP, moverLink, moversParam, pointAt, poseMovers, rampedCurve, runMovers, speedWithin, standParam, stationParams, STATIONS, trackState, wrapped } from '../_shared/moverTrack.js'
import { drawGfxMover, drawGfxTrack, gfxLists, gfxMaterials, gfxMoverParam, gfxParts, TRAK_MOVERS } from '../_shared/gfxGuide.js'

const TRACK = rampedCurve()
const BASE_T = 0.012
const BASE_Y = -0.115 //   the plate a loop stands on, below its carriers
const BASE_W = 0.36
const INSIDE = 0.045 //    the upper plate is open behind this, where the slide passes
const SPARE = 0.003 //     between a waiting mover and what the slide carries past it

const moverOf = (p) => TRAK_MOVERS[p.mover] || TRAK_MOVERS.c34
const pitchOf = (p) => Math.max(moverOf(p)[0], p.plateLength) + MOVER_GAP
// the module the slide carries, counted along the back straight, and the position of its middle
const sliding = (p) => Math.floor(Math.round(p.straightLength / MODULE) / 2)
const middleOf = (p) => loopOf(TRACK, p.straightLength) / 2 + (sliding(p) + 0.5) * MODULE
// how far a mover's middle stays from the slide's while the slide may move
const clearOf = (p) => Math.max(MODULE / 2 + Math.max(moverOf(p)[0], p.plateLength) / 2, pitchOf(p)) + SPARE

const st = trackState()
// the slide: where it is (0 the lower loop, 1 the upper) and how fast (1/s), the level it stands at or is going to, whether
// it is about to leave, and the mover it takes along
const sl = { at: 0, v: 0, level: 1, leaving: false, going: false, rider: -1 }

definePart({
  manifest: { id: 'oip.gfx-tms', name: 'GFX TMS Track', category: 'Equipment', materials: gfxMaterials() },
  rig(p) {
    const postH = p.standHeight + BASE_Y - BASE_T, half = p.straightLength / 2
    const post = (name, side) => ({ name, shape: { kind: 'box', size: [0.1, postH, 0.16] }, offset: [side * half, -p.standHeight + postH / 2, 0], finish: 'frame' })
    const foot = (name, side) => ({ name, shape: { kind: 'box', size: [0.24, 0.012, 0.36] }, offset: [side * half, -p.standHeight + 0.006, 0], finish: 'frame' })
    const inner = (name, side) => ({ name, shape: { kind: 'box', size: [0.05, p.levelHeight - BASE_T, 0.06] }, offset: [side * (half + 0.03), BASE_Y + (p.levelHeight - BASE_T) / 2, 0], finish: 'frame' })
    return {
      links: [
        moverLink(p, TRACK.gauge),
        { name: 'slide', shape: { kind: 'frame' }, offset: [0, 0, 0] },
        { name: 'base', shape: { kind: 'box', size: [p.straightLength + 0.42, BASE_T, BASE_W] }, offset: [0, BASE_Y - BASE_T / 2, 0], finish: 'frame' },
        { name: 'upperBase', shape: { kind: 'box', size: [p.straightLength + 0.42, BASE_T, BASE_W / 2 - INSIDE] }, offset: [0, p.levelHeight + BASE_Y - BASE_T / 2, (BASE_W / 2 + INSIDE) / 2], finish: 'frame' },
        post('postA', -1), post('postB', 1), foot('footA', -1), foot('footB', 1), inner('innerA', -1), inner('innerB', 1),
      ],
      joints: [],
      bounds: { length: p.straightLength + 0.6, width: 2 * p.plateWidth + 0.27, top: p.levelHeight + 0.01, bottom: -p.standHeight },
    }
  },
  params: {
    straightLength: { type: 'number', default: 1, min: 0.5, max: 10, step: 0.25, label: 'Straight length (m)', group: 'Size', desc: 'Length of each straight, in 250 mm motor modules. Each loop is twice this plus 1 m for its two curves.' },
    levelHeight: { type: 'number', default: 0.4, min: 0.25, max: 1, step: 0.01, label: 'Height between the loops (m)', group: 'Size', desc: 'How far the upper loop is above the lower one. A product on the lower loop has 13 cm less than this above its carrier.' },
    mover: gfxMoverParam(TRAK_MOVERS, 'c34'),
    movers: moversParam(6),
    plateLength: { type: 'number', default: 0.1, min: 0.05, max: 0.24, step: 0.01, label: 'Carrier length (m)', group: 'Size', desc: 'Length of the carrier plate along the track. It has to fit on the 250 mm module that changes level.' },
    plateWidth: { type: 'number', default: 0.13, min: 0.09, max: 0.4, step: 0.01, label: 'Carrier width (m)', group: 'Size', desc: 'Width of the carrier plate, measured outward from the centre line of the track.' },
    plateColor: { type: 'color', default: '#c8ccd2', label: 'Carrier color', desc: 'Color of the carrier plates.' },
    ...motionParams(false),
    transfer: { type: 'enum', default: 'auto', label: 'Transfer slide', group: 'Transfer', options: [{ value: 'auto', label: 'Swaps movers on its own' }, { value: 'program', label: 'Goes where the program says' }], desc: 'On its own, the slide takes the next mover that arrives to the other loop, then brings one back. That needs the movers on stations or moving without stops: with targets, it takes a mover that stands on it.' },
    transferTime: { type: 'number', unit: 's', default: 1, min: 0.4, max: 10, step: 0.1, label: 'Transfer time', group: 'Transfer', desc: 'How long the slide takes from one loop to the other. 0.4 s is the fastest cycle Hepco publishes, without saying for what stroke or load.' },
    levelTag: { type: 'tag', dir: 'in', stType: 'INT', default: '', label: 'Slide level tag (1 lower, 2 upper)', group: 'Transfer', visibleWhen: { param: 'transfer', is: 'program' }, desc: 'The loop the slide should be at. Change it to send the slide there. Any other number leaves it where it is.' },
    carryTag: { type: 'tag', dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: 'Take a mover along tag', group: 'Transfer', visibleWhen: { param: 'transfer', is: 'program' }, desc: 'True: the slide waits for a mover and takes it along. False: it waits until it is empty and goes without one. Until a program drives it, the slide takes a mover along. It waits while the other loop is full.' },
    slideTag: { type: 'tag', dir: 'out', stType: 'INT', default: '', label: 'Slide at level tag', group: 'Transfer', desc: 'The loop the slide stands at, 1 or 2, and 0 while it moves.' },
    riderTag: { type: 'tag', dir: 'out', stType: 'INT', default: '', label: 'Mover on the slide tag', group: 'Transfer', desc: 'The number of the mover on the slide, from 1, and 0 when it is empty.' },
    upperTag: { type: 'tag', dir: 'out', stType: 'INT', default: '', label: 'Movers on the upper loop tag', group: 'Transfer', desc: 'How many movers are on the upper loop. One on its way up is counted once it has arrived.' },
    ...stationParams([[0.5, 1, 1], [0.5, 1, 2]], true),
    standHeight: standParam,
    ...commsParams(false),
  },
  geometry(g, p) {
    const S = p.straightLength, H = p.levelHeight, still = gfxLists(), slide = gfxLists(), mover = gfxLists()
    const all = modulesOf(TRACK, S), n = Math.round(S / MODULE), on = n + TRACK.modules + sliding(p) // the slide's module
    const wheel = moverOf(p)[1], fixed = all.filter((_, i) => i !== on)
    const loop = gfxLists()
    drawGfxTrack(g, loop, TRACK, S, fixed, wheel)
    if (p.control === 'stations') {
      const marks = { 1: loop.mark, 2: [] }
      for (const row of (p.stations || []).slice(0, STATIONS)) if (marks[row[2]]) marks[row[2]].push(boxAt(g, TRACK, S, row[0], -0.06, [0.012, 0.004, 0.024], MOTOR_TOP + 0.0015 + (row[2] === 2 ? H : 0)))
      still.mark.push(...marks[1], ...marks[2])
      loop.mark.length = 0
    }
    for (const [from, to] of fixed) loop.dark.push(boxAt(g, TRACK, S, (from + to) / 2, -0.03, [0.06, 0.016, 0.06], BASE_Y + 0.006))
    for (const id of Object.keys(loop)) for (const d of loop[id]) still[id].push(d, g.transform(d, { translate: [0, H, 0] }))

    drawGfxTrack(g, slide, TRACK, S, [all[on]], wheel)
    drawGfxMover(g, mover, moverOf(p), p.plateWidth)

    // the upper plate behind the front half, left and right of where the slide passes
    const at = pointAt(TRACK, S, middleOf(p)), open = Math.max(MODULE, p.plateLength) / 2 + 0.02, end = S / 2 + 0.21
    for (const [x0, x1] of [[-end, at.x - open], [at.x + open, end]]) if (x1 - x0 > 0.02) still.alu.push(g.box([x1 - x0, BASE_T, BASE_W / 2 + INSIDE], [(x0 + x1) / 2, H + BASE_Y - BASE_T / 2, (INSIDE - BASE_W / 2) / 2]))
    // the ball screw's column between the straights, its motor under the lower plate, and the carriage that holds the module
    const low = BASE_Y, high = H - 0.02
    still.alu.push(g.bevelBox([0.08, high - low, 0.03], [at.x, (low + high) / 2, 0.018], 0.002))
    still.rail.push(g.lathe([[0, low], [0.007, low], [0.007, high - 0.012], [0, high - 0.012]], { axis: 'y', center: [at.x, 0, -0.01], segments: 16 }))
    for (const s of [-1, 1]) still.rail.push(g.box([0.01, high - low - 0.02, 0.008], [at.x + s * 0.028, (low + high) / 2, 0.0]))
    still.dark.push(g.bevelBox([0.08, 0.012, 0.05], [at.x, high - 0.006, 0.005], 0.002), g.bevelBox([0.07, 0.16, 0.07], [at.x, low - BASE_T - 0.08, 0], 0.005))
    slide.dark.push(g.bevelBox([0.072, 0.07, 0.022], [at.x, -0.066, -0.016], 0.002))
    slide.alu.push(g.bevelBox([0.1, 0.012, 0.075], [at.x, -0.093, -0.0605], 0.002))
    return [...gfxParts(g, still), ...gfxParts(g, slide, 'slide'), ...gfxParts(g, mover, 'mover')]
  },
  step(ctx) {
    const p = ctx.params, dt = ctx.dt, A = p.accel
    const loop = loopOf(TRACK, p.straightLength), pitch = pitchOf(p), middle = middleOf(p), clear = clearOf(p)
    const room = loop - 2 * clear, most = Math.max(1, Math.floor(room / pitch + 1e-6)) // movers a loop holds clear of the slide
    const byStation = p.control === 'stations' || p.control === 'run'
    if (st.pos.length === 0) {
      // half on each loop, clear of the slide, with room left for one to change over
      const n = Math.max(1, Math.min(p.movers, 2 * most - 1)), lower = Math.ceil(n / 2)
      for (let i = 0; i < n; i++) {
        const up = i >= lower, k = up ? i - lower : i
        addMover(st, wrapped(middle + clear + (k * room) / (up ? n - lower : lower), loop), up ? 2 : 1)
      }
    }
    const n = st.pos.length
    // how far mover i is before the slide's middle (+) or past it (-)
    const before = (i) => { const d = wrapped(middle - st.pos[i], loop); return d > loop / 2 ? d - loop : d }
    // it is too close to stop short of the slide
    const late = (i) => st.v[i] > 0 && before(i) >= clear && speedWithin(before(i) - clear, A, dt) < st.v[i] - A * dt - 1e-9
    const onIt = (i) => st.level[i] === sl.level && Math.abs(before(i)) < clear - 1e-7
    const other = sl.level === 1 ? 2 : 1

    // ---- should the slide leave, and with which mover
    const driven = p.transfer === 'program' && ctx.tagDriven(p.levelTag)
    const wanted = driven ? Math.round(ctx.readNumber(p.levelTag)) : 0
    const alone = p.transfer === 'program' && ctx.tagDriven(p.carryTag) && !ctx.readTag(p.carryTag)
    if (!sl.going) {
      const leave = (p.transfer === 'auto' || wanted === other) && st.ran > 0
      if (!leave || alone) sl.rider = -1
      sl.leaving = false
      if (leave && alone) sl.leaving = true
      else if (leave) {
        const full = st.level.filter((l) => l === other).length >= most
        if (full) sl.rider = -1
        else if (sl.rider < 0) {
          let best = Infinity
          for (let i = 0; i < n; i++) {
            if (st.level[i] !== sl.level) continue
            const d = before(i)
            if (byStation ? d >= clear - 1e-7 && !late(i) : st.v[i] === 0 && Math.abs(d) < 0.005) {
              if (Math.abs(d) < best) { best = Math.abs(d); sl.rider = i }
            }
          }
          // the next mover may be more than half a loop away
          if (byStation && sl.rider < 0) for (let i = 0; i < n; i++) {
            const d = wrapped(middle - st.pos[i], loop)
            if (st.level[i] === sl.level && d >= clear && d < best && !onIt(i)) { best = d; sl.rider = i }
          }
        }
        // with targets, the program may take the mover off again before the slide has left
        if (!byStation && sl.rider >= 0 && Math.abs(before(sl.rider)) >= 0.005) sl.rider = -1
        sl.leaving = sl.rider >= 0
      }
    }
    const rider = sl.rider
    // with targets, a mover standing in the middle of the slide has it to itself, so that the program can send it off
    const standing = byStation || sl.going ? -1 : st.pos.findIndex((_, i) => st.level[i] === sl.level && st.v[i] === 0 && Math.abs(before(i)) < 0.005)
    // a mover goes onto the slide only while the slide stands at its loop and is not about to leave
    const gate = (i) => {
      const here = st.level[i] === sl.level && !sl.going
      if (here && ((!sl.leaving && (standing < 0 || i === standing)) || i === rider || onIt(i) || late(i))) return null
      const d = wrapped(middle - st.pos[i], loop)
      // rounding can leave a waiting mover a hair past the line: it is still before the slide
      const ahead = d < clear - 1e-6 ? d + loop : d
      return [st.pos[i] + ahead + clear - loop, st.pos[i] + ahead - clear]
    }
    const hold = (i) => (i === rider ? st.pos[i] + Math.max(0, wrapped(middle - st.pos[i] + 1e-7, loop) - 1e-7) : null)
    const run = runMovers(ctx, st, { loop, pitch, gate, hold, rider: sl.going ? rider : -1, reachable: (s) => { const d = wrapped(middle - s, loop); return d >= clear && d <= loop - clear } })

    // ---- the slide itself: away once nothing else is on it
    if (!sl.going && sl.leaving && run.awake) {
      let free = rider < 0 || (st.v[rider] === 0 && Math.abs(before(rider)) < 0.005)
      for (let i = 0; i < n && free; i++) if (i !== rider && (onIt(i) || (st.level[i] === sl.level && late(i)))) free = false
      if (free) { sl.going = true; sl.level = other }
    }
    if (sl.going) {
      // half the time speeding up and half braking, which is how the set time becomes an acceleration
      const a = 4 / (p.transferTime * p.transferTime), to = sl.level - 1, left = Math.abs(to - sl.at), way = to > sl.at ? 1 : -1
      const want = run.enabled ? speedWithin(left, a, dt) * way : 0
      sl.v = ctx.approach(sl.v, want, a * dt)
      sl.at += sl.v * dt
      if (Math.abs(to - sl.at) < 1e-6) {
        sl.at = to; sl.v = 0; sl.going = false; sl.leaving = false
        if (rider >= 0) { st.level[rider] = sl.level; st.aim[rider] = NaN; st.stood[rider] = -1 }
        sl.rider = -1
      }
    }

    const H = p.levelHeight
    ctx.setSubPose('slide', { position: [0, sl.at * H, 0] })
    poseMovers(ctx, st, run, TRACK, 'mover', (i) => (sl.going && i === rider ? sl.at * H : (st.level[i] - 1) * H))
    if (p.slideTag) ctx.writeNumber(p.slideTag, sl.going ? 0 : sl.level)
    if (p.riderTag) {
      let on = sl.going ? rider : -1, best = MODULE / 2
      if (!sl.going) for (let i = 0; i < n; i++) if (st.level[i] === sl.level && Math.abs(before(i)) < best) { best = Math.abs(before(i)); on = i }
      ctx.writeNumber(p.riderTag, on + 1)
    }
    if (p.upperTag) ctx.writeNumber(p.upperTag, st.level.filter((l) => l === 2).length)
  },
})
