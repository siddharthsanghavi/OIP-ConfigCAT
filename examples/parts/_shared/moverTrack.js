// A LOOP OF LINEAR MOTOR MODULES WITH MOVERS, shared by the XTS track and the two GFX tracks: where a position on the
// loop is, and what sends each mover round it.
// scripts/build-parts.mjs joins this module into each part's behavior.ts, so every shipped part stands alone.
//
// The loop is two straights and two 180 degree curves, lying flat. The motor is in the track and a mover is a passive
// carriage, so every mover is an axis of its own. What decides where each one goes is the 'control' param:
//   stations  the part's own sequence: every mover stops at each station in turn, waits its dwell time and goes on when
//             the program releases it. It runs with no program at all.
//   run       every mover keeps going round, with no stops.
//   position  the program gives each mover a target position, and the track runs the move at the set speed and acceleration.
//   follow    the program plans the motion itself (an MC_MoveAbsolute per mover on its own AXIS_REF) and streams each
//             set position. A mover goes to it at once, up to the set speed.
//   mirror    each mover stands where a real one stands: its PLC gives the position (_shared/axisMirror.js). The real
//             movers keep themselves apart, so nothing here holds one back.
// In all the others a mover never runs into the one ahead: it stops short of where that one could stop.
//
// A POSITION is metres along the loop from the start of the front straight (+Z side, left end), counted in the direction
// of travel. It does not wrap: a mover that has gone once round stands one loop length further on, so a program sends
// a mover forward over the join by adding the loop length, and back by going down.

import { axisReading, mirrorAxis, mirrorState } from './axisMirror.js'

export const MODULE = 0.25 // a straight motor module's length
export const MOVER_GAP = 0.002 // the least distance between two movers
export const MAX_MOVERS = 12
export const STATIONS = 6
export const PLATE_T = 0.012 // the carrier plate, its top at y = 0
// the motor module lies flat: 39 mm thick and 96 mm deep, this far outside and inside the centre line
export const MOTOR_TOP = -0.03, MOTOR_T = 0.039, OUT = 0.0198, IN = 0.0762
const SETTLED = 0.25 // seconds a mirrored mover stands before its product is let go
const WAKE = 0.6 //     seconds from Play until the movers set off: the drives coming on
const PARK = -40 //     where a mover the loop has no room for stands: under the floor

// ---- curves: { gauge, curve, modules, at(u) }. `gauge` is between the two straights, centre line to centre line, `curve`
// its length, and at(u) gives [along, across, turned] `u` metres into it.

// The 500 mm 180 degree module. It is not an arc: its curvature ramps up over this share of its length, holds, and ramps
// down, so a mover enters it with no jolt. This share is the one that turns 180 degrees in 0.5 m and comes out 267 mm over.
// It reaches 0.175 m past the straight, and with the motor's edge the curve is then 0.195 m deep, as published (194.5 mm).
export function rampedCurve() {
  const CURVE = 0.5, RAMP = 0.17673381, SEGS = 96
  const PEAK = Math.PI / (CURVE * (1 - RAMP)) // the curvature it holds (1/m)
  const turned = (s) => {
    const ramp = RAMP * CURVE
    if (s < ramp) return (PEAK * s * s) / (2 * ramp)
    if (s > CURVE - ramp) return Math.PI - (PEAK * (CURVE - s) * (CURVE - s)) / (2 * ramp)
    return PEAK * (s - ramp / 2)
  }
  const bend = [[0, 0]] // [along, across] every CURVE / SEGS metres
  for (let i = 0; i < SEGS; i++) {
    const ds = CURVE / SEGS, a = turned((i + 0.5) * ds), at = bend[i]
    bend.push([at[0] + Math.cos(a) * ds, at[1] + Math.sin(a) * ds])
  }
  return {
    gauge: 0.267, curve: CURVE, modules: 1,
    at(u) {
      const k = (u / CURVE) * SEGS, i = Math.min(SEGS - 1, Math.floor(k)), f = k - i
      return [bend[i][0] + (bend[i + 1][0] - bend[i][0]) * f, bend[i][1] + (bend[i + 1][1] - bend[i][1]) * f, turned(u)]
    },
  }
}

// half a circle, made of `modules` curved modules
export function ringCurve(diameter, modules) {
  const r = diameter / 2
  return { gauge: diameter, curve: Math.PI * r, modules, at: (u) => [Math.sin(u / r) * r, r - Math.cos(u / r) * r, u / r] }
}

export const loopOf = (track, straight) => 2 * (straight + track.curve)
// the point `s` metres round the loop: { x, z, yaw }. The track runs along +X rotated by yaw about +Y, and the outside of
// the loop is at its +Z.
export function pointAt(track, straight, s) {
  const half = straight + track.curve
  let u = s % (2 * half)
  if (u < 0) u += 2 * half
  const back = u >= half
  if (back) u -= half
  let x, z, yaw
  if (u <= straight) { x = u - straight / 2; z = track.gauge / 2; yaw = 0 }
  else {
    const c = track.at(u - straight)
    x = straight / 2 + c[0]
    z = track.gauge / 2 - c[1]
    yaw = c[2]
  }
  // the second half of the loop is the first turned half way round
  return back ? { x: -x, z: -z, yaw: yaw + Math.PI } : { x, z, yaw }
}
// the same, `out` metres to the outside of the centre line
export function besideAt(track, straight, s, out) {
  const p = pointAt(track, straight, s)
  return [p.x + Math.sin(p.yaw) * out, p.z + Math.cos(p.yaw) * out]
}
// what holds on a wrapped loop: `s` brought into 0 .. loop
export const wrapped = (s, loop) => ((s % loop) + loop) % loop

// the movers that fit with room for one more, so that they can still move
export const fitting = (p, loop, pitch) => Math.max(1, Math.min(p.movers, Math.floor(loop / pitch + 1e-6) - 1))

// the fastest a mover may go this tick and still brake to rest within `room` metres
export function speedWithin(room, accel, dt) {
  return room <= 0 ? 0 : accel * (Math.sqrt(dt * dt + (2 * room) / accel) - dt)
}

// ---- params

const nth = (count, make) => Object.assign({}, ...Array.from({ length: count }, (_, i) => make(i + 1)))
const stationsOnly = { visibleWhen: { param: 'control', is: 'stations' } }
const mirrored = { visibleWhen: { param: 'control', is: 'mirror' } }

export const moversParam = (value) => ({ type: 'number', default: value, min: 1, max: MAX_MOVERS, step: 1, label: 'Movers', group: 'Size', desc: 'How many movers run on the loop, spread evenly when the run starts. Movers the loop has no room for are left out.' })

const MIRROR_OPTION = { value: 'mirror', label: 'Show real movers (their PLC gives the positions)' }
export function motionParams(mirror) {
  return {
    control: { type: 'enum', default: 'stations', label: 'Control', group: 'Motion', options: [{ value: 'stations', label: 'Stations (runs on its own)' }, { value: 'run', label: 'Keep moving (no stops)' }, { value: 'position', label: 'Target position for each mover' }, { value: 'follow', label: 'Follow PLC setpoints (PLC plans the motion)' }, ...(mirror ? [MIRROR_OPTION] : [])], desc: 'Who decides where each mover goes. Stations: every mover stops at each station in turn. Keep moving: they go round without stopping. Target position: the program writes where each mover should be and the track makes the move. Follow: the program streams each mover\'s set position every scan.' + (mirror ? ' Show real movers: each stands where a mover of a real or simulated track stands, and nothing is commanded.' : '') },
    speed: { type: 'number', unit: 'm/s', default: 1, min: 0, max: 4, step: 0.05, label: 'Speed', group: 'Motion', desc: 'The fastest a mover travels. 4 m/s is the published limit of the motor modules.' },
    accel: { type: 'number', unit: 'm/s²', default: 10, min: 0.5, max: 98, step: 0.5, label: 'Acceleration', group: 'Motion', desc: 'How hard a mover speeds up and brakes. 98 m/s² (10 g) is the published limit with an empty mover, and a heavy load allows less. When following setpoints the program sets this itself.' },
    hold: { type: 'boolean', default: true, label: 'Hold the product', group: 'Motion', desc: 'Grip what stands on a carrier while its mover travels or queues, as a fixture does, and let go when it stands at a station or on its target. Off, the product rides on friction alone and can slide off.' },
    ...(mirror ? {
      axisScale: { type: 'number', default: 1000, min: -1e7, max: 1e7, step: 1, label: 'Axis units per metre', group: 'Motion', ...mirrored, desc: 'How far a real mover\'s own position counts for one metre. A negative number is a track that counts the other way round.' },
      axisZero: { type: 'number', default: 0, min: -1e7, max: 1e7, step: 1, label: 'Axis position at the start of the front straight', group: 'Motion', ...mirrored, desc: 'What a real mover\'s own position reads where this track counts from.' },
    } : {}),
  }
}

// `rows` are the default stations, with a level in the third column when `levels` is set
export function stationParams(rows, levels) {
  return {
    stations: { type: 'numberList', columns: levels ? ['position m', 'dwell s', 'level'] : ['position m', 'dwell s'], arity: levels ? 3 : 2, default: rows, label: 'Stations', group: 'Stations', ...stationsOnly, desc: 'Where the movers stop, in metres from the start of the front straight, and how long each one waits there. Only the first six rows are used.' + (levels ? ' The level is 1 or 2. A station on the transfer slide is left out.' : '') },
    ...nth(STATIONS, (n) => ({
      [`present${n}Tag`]: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: `Station ${n} present tag`, group: 'Stations', ...stationsOnly, desc: 'True while a mover stands at this station.' },
      [`mover${n}Tag`]: { type: 'tag', dir: 'out', stType: 'INT', default: '', label: `Station ${n} mover tag`, group: 'Stations', ...stationsOnly, desc: 'The number of the mover standing at this station, from 1, and 0 when there is none.' },
      [`release${n}Tag`]: { type: 'tag', dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: `Station ${n} release tag`, group: 'Stations', ...stationsOnly, desc: 'The mover at this station leaves once its dwell time is over and the program holds this true. Until a program drives it, the dwell time alone decides.' },
    })),
  }
}

export const standParam = { type: 'number', default: 0.9, min: 0.3, max: 3, step: 0.01, rest: 'surfaceBelow', label: 'Stand height (m)', desc: 'Height of the carrier plates above whatever is beneath, which sets the length of the posts. The host fills it in when the track is dropped.' }

export function commsParams(mirror) {
  const byProgram = { visibleWhen: { param: 'control', is: ['position', 'follow'] } }
  const reported = { visibleWhen: { param: 'control', is: mirror ? ['position', 'follow', 'mirror'] : ['position', 'follow'] } }
  return {
    speedTag: { type: 'tag', dir: 'in', stType: 'REAL', setpointFor: 'speed', default: '', label: 'Speed tag', unit: 'm/s', group: 'Comms', desc: 'The program sets the speed limit here, replacing the Speed field. Once bound it takes over even if no program drives it, and an undriven tag reads 0.' },
    enableTag: { type: 'tag', dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: 'Enable tag (movers run while true)', group: 'Comms', desc: 'While a program holds this false every mover brakes and stands. Each carries on where it was going when it comes back. Until a program drives it, the track is enabled.' },
    movingTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Moving tag (any mover moving)', group: 'Comms', desc: 'True while at least one mover is moving.' },
    loopTag: { type: 'tag', dir: 'out', stType: 'REAL', default: '', label: 'Loop length tag', unit: 'm', group: 'Comms', desc: 'The length of the whole loop. Add it to a position to send a mover there by going once more round.' },
    ...nth(MAX_MOVERS, (n) => ({
      [`target${n}Tag`]: { type: 'tag', dir: 'in', stType: 'REAL', default: '', label: `Mover ${n} target tag`, unit: 'm', group: 'Movers', ...byProgram, desc: 'Where this mover should be, in metres along the loop. Positions do not wrap, so one loop length more is the same place after another lap. The mover stands still until a program drives this tag.' },
      ...(mirror ? { [`axis${n}Tag`]: { type: 'tag', dir: 'in', stType: 'REAL', holdOnLoss: true, default: '', label: `Mover ${n} axis position tag`, group: 'Movers', ...mirrored, desc: 'Where the real mover stands, by its name on the PLC. It may wrap at the loop\'s length or count on. The mover is not shown until the PLC has answered, and stays where it is when the PLC goes away.' } } : {}),
      [`actual${n}Tag`]: { type: 'tag', dir: 'out', stType: 'REAL', default: '', label: `Mover ${n} position tag`, unit: 'm', group: 'Movers', ...reported, desc: 'Where this mover is, counted the same way as its target. Write it back to the target to hold the mover where it is.' },
    })),
  }
}

// ---- running the movers

export const trackState = () => ({
  pos: [], v: [], //  each mover's position (m, not wrapped) and speed (m/s, + in the direction of travel)
  level: [], //       which of the loops above each other it is on. The GFX TMS has two, the others one.
  stood: [], //       stations: how long it has stood at its station (s), -1 while on its way
  aim: [], //         stations: the position it is going to, NaN to look for the next station
  done: [], //        it stands where it was going
  mirror: [], //      mirror: each mover's readings
  still: [], //       mirror: how long it has stood (s)
  ran: 0, //          sim seconds since Play
})

export function addMover(st, at, level) {
  st.pos.push(at); st.v.push(0); st.level.push(level); st.stood.push(-1); st.aim.push(NaN); st.done.push(false); st.mirror.push(mirrorState()); st.still.push(0)
}

/** One tick of every mover. `o` has the `loop` length and the `pitch` between two movers. For a track with a gap in it,
 *  `o.gate(i)` gives the [bottom, top] positions mover `i` may not pass, `o.hold(i)` is a position it goes to ahead of
 *  its stations, and `o.rider` is the mover that is being carried and may not move. */
export function runMovers(ctx, st, o) {
  const p = ctx.params, dt = ctx.dt, A = p.accel, { loop, pitch } = o
  const { pos, v, level, stood, aim, done, mirror, still } = st, n = pos.length
  const limit = Math.max(0, p.speedTag ? ctx.readNumber(p.speedTag) : p.speed)
  const enabled = !ctx.tagDriven(p.enableTag) || ctx.readTag(p.enableTag)
  const awake = st.ran >= WAKE && enabled
  st.ran += dt

  const byStation = p.control === 'stations' || p.control === 'run' // 'run' is a loop with no stations on it
  const at = p.control === 'stations' ? (p.stations || []).slice(0, STATIONS).map((row) => ({ s: wrapped(row[0], loop), level: row.length > 2 ? row[2] : 1 })) : []
  if (o.reachable) for (const k of at) if (!o.reachable(k.s)) k.level = 0
  // the next station from `from` on, as a position; standing on one counts only when `here`
  const nextStop = (from, lvl, here) => {
    let best = Infinity
    for (const k of at) {
      if (k.level !== lvl) continue
      let d = wrapped(k.s - from, loop)
      if (d > loop - 1e-5) d = 0 // rounding: it stands on it
      if (d < 1e-5) d = here ? 0 : loop
      best = Math.min(best, d)
    }
    return from + best
  }
  const stationHere = (i) => at.findIndex((k) => { const d = wrapped(k.s - pos[i], loop); return k.level === level[i] && (d < 1e-5 || d > loop - 1e-5) })

  const mirroring = p.control === 'mirror'
  for (let i = n - 1; mirroring && i >= 0; i--) {
    const first = mirror[i].seen.length === 0
    const to = mirrorAxis(mirror[i], axisReading(ctx, p[`axis${i + 1}Tag`], p.axisScale, p.axisZero), loop, dt)
    if (to === null) continue
    v[i] = first ? 0 : (to - pos[i]) / dt
    pos[i] = to
    if (Math.abs(v[i]) < 1e-4) v[i] = 0
    still[i] = v[i] === 0 ? still[i] + dt : 0
    done[i] = still[i] >= SETTLED
  }
  for (let i = n - 1; !mirroring && i >= 0; i--) {
    if (o.rider === i) { v[i] = 0; continue }
    // where the neighbours on the same loop could stop, less the room between two movers
    let ahead = -1, behind = -1, toAhead = loop, toBehind = loop
    for (let j = 0; j < n; j++) {
      if (j === i || level[j] !== level[i]) continue
      const d = wrapped(pos[j] - pos[i], loop)
      if (d < toAhead) { toAhead = d; ahead = j }
      if (loop - d < toBehind) { toBehind = loop - d; behind = j }
    }
    let top = pos[i] + toAhead - pitch, bottom = pos[i] - toBehind + pitch
    let topStop = ahead < 0 ? Infinity : top + (v[ahead] * Math.abs(v[ahead])) / (2 * A), bottomStop = behind < 0 ? -Infinity : bottom + (v[behind] * Math.abs(v[behind])) / (2 * A)
    if (ahead < 0) { top = Infinity; bottom = -Infinity }
    const gate = o.gate ? o.gate(i) : null
    if (gate) {
      bottom = Math.max(bottom, gate[0]); bottomStop = Math.max(bottomStop, gate[0])
      top = Math.min(top, gate[1]); topStop = Math.min(topStop, gate[1])
    }
    let goal = pos[i], go = awake
    if (byStation) {
      if (Number.isNaN(aim[i])) aim[i] = nextStop(pos[i], level[i], true)
      if (stood[i] >= 0 && awake) {
        const k = stationHere(i), release = p[`release${k + 1}Tag`]
        stood[i] += dt
        if (k < 0 || (stood[i] > p.stations[k][1] && (!ctx.tagDriven(release) || ctx.readTag(release)))) { stood[i] = -1; aim[i] = nextStop(pos[i], level[i], false) }
      }
      const held = o.hold ? o.hold(i) : null
      goal = held === null ? aim[i] : Math.min(aim[i], held)
    } else {
      const target = p[`target${i + 1}Tag`]
      if (ctx.tagDriven(target)) { const t = ctx.readNumber(target); if (Number.isFinite(t)) goal = t } else go = false
    }

    if (p.control === 'follow') {
      // the profile is the program's: onto the set position in one tick, short of a neighbour and inside the speed limit
      const want = go ? Math.min(top, Math.max(bottom, goal)) : pos[i]
      const moved = ctx.clamp(want - pos[i], -limit * dt, limit * dt)
      v[i] = moved / dt
      pos[i] += moved
    } else {
      const room = Math.min(goal, topStop) - pos[i], back = pos[i] - Math.max(goal, bottomStop)
      const want = !go ? 0 : goal > pos[i] ? Math.min(limit, speedWithin(room, A, dt)) : goal < pos[i] ? -Math.min(limit, speedWithin(back, A, dt)) : 0
      v[i] = ctx.approach(v[i], want, A * dt)
      pos[i] += v[i] * dt
      if (Math.abs(goal - pos[i]) < 1e-7 && go) pos[i] = goal
    }
    if (Math.abs(v[i]) < 1e-6) v[i] = 0
    done[i] = v[i] === 0 && Math.abs(goal - pos[i]) < 1e-5
    if (byStation && stood[i] < 0 && done[i] && awake && goal === aim[i]) stood[i] = 0
  }

  let moving = false
  for (let i = 0; i < n; i++) if (v[i] !== 0) moving = true
  if (!byStation) for (let i = 0; i < n; i++) if (p[`actual${i + 1}Tag`] && (!mirroring || mirror[i].seen.length)) ctx.writeNumber(p[`actual${i + 1}Tag`], pos[i])
  if (p.control === 'stations') {
    for (let k = 0; k < STATIONS; k++) {
      let here = 0
      for (let i = 0; i < n; i++) if (stood[i] >= 0 && stationHere(i) === k) here = i + 1
      if (p[`present${k + 1}Tag`]) ctx.writeTag(p[`present${k + 1}Tag`], here > 0)
      if (p[`mover${k + 1}Tag`]) ctx.writeNumber(p[`mover${k + 1}Tag`], here)
    }
  }
  ctx.report('speed', enabled ? limit : 0)
  if (p.movingTag) ctx.writeTag(p.movingTag, moving)
  if (p.loopTag) ctx.writeNumber(p.loopTag, loop)
  // closed from the first tick, so that what stands on a carrier at Play is taken along to where the run starts
  const holds = (i) => p.hold && !(st.ran > WAKE && o.rider !== i && (byStation ? stood[i] >= 0 : done[i]))
  return { enabled, awake, holds, shown: (i) => i < n && !(mirroring && mirror[i].seen.length === 0) }
}

/** Stand every carrier plate of the array `link` where its mover is. `heightOf(i)` is how far above the lowest loop. */
export function poseMovers(ctx, st, run, track, link, heightOf) {
  const p = ctx.params, o = p.plateWidth / 2
  for (let i = 0; i < ctx.arrayCount(link); i++) {
    if (!run.shown(i)) { ctx.setSubPose(link, { position: [0, PARK - i, 0] }, i); continue }
    const c = pointAt(track, p.straightLength, st.pos[i])
    ctx.setSubPose(link, { position: [c.x + Math.sin(c.yaw) * o, (heightOf ? heightOf(i) : 0) - PLATE_T / 2, c.z + Math.cos(c.yaw) * o], rotation: [0, c.yaw, 0] }, i)
    ctx.setGrip(link, run.holds(i), i)
  }
}

// ---- drawing

/** The mover array: the plate is what cargo stands on, and the rest of a mover hangs from it (geometry(), link). */
export function moverLink(p, gauge) {
  return {
    name: 'mover',
    shape: { kind: 'box', size: [p.plateLength, PLATE_T, p.plateWidth] },
    offset: [-p.straightLength / 2, -PLATE_T / 2, +(gauge / 2).toFixed(8) + p.plateWidth / 2],
    colorParam: 'plateColor',
    array: { count: 'movers', step: [0.08, 0, 0], posable: true },
    grip: { zone: { size: [p.plateLength, 0.4, p.plateWidth], offset: [0, PLATE_T / 2 + 0.2, 0] } }, // what stands on the plate has its centre over it
  }
}

/** The track between two positions, from `inner` inside to `outer` outside the centre line, raised from `lo` to `hi`. */
export function strip(g, track, straight, from, to, inner, outer, lo, hi, bevel, pieces) {
  const a = [], b = []
  for (let i = 0; i <= pieces; i++) {
    const s = from + ((to - from) * i) / pieces
    a.push(besideAt(track, straight, s, outer))
    b.push(besideAt(track, straight, s, -inner))
  }
  return g.extrude(a.concat(b.reverse()), lo, hi, { axis: 'y', bevel })
}

/** Every motor module's [from, to, pieces] round the loop. */
export function modulesOf(track, straight) {
  const out = [], n = Math.round(straight / MODULE), half = straight + track.curve
  for (let h = 0; h < 2; h++) {
    for (let i = 0; i < n; i++) out.push([h * half + (i * straight) / n, h * half + ((i + 1) * straight) / n, 1])
    for (let i = 0; i < track.modules; i++) out.push([h * half + straight + (i * track.curve) / track.modules, h * half + straight + ((i + 1) * track.curve) / track.modules, 32 / track.modules])
  }
  return out
}

/** The same section all along `modules`. `gap` is a hairline that shows where one ends and the next begins. */
export const ring = (g, track, straight, modules, inner, outer, lo, hi, bevel, gap) =>
  g.merge.apply(g, modules.map((m) => strip(g, track, straight, m[0] + gap, m[1] - gap, inner, outer, lo, hi, bevel, m[2])))

/** A box of `size` beside the track at `s`, `out` outside the centre line, turned with it. */
export function boxAt(g, track, straight, s, out, size, y) {
  const at = pointAt(track, straight, s), c = besideAt(track, straight, s, out)
  return g.transform(g.box(size, [0, 0, 0]), { rotate: [0, Math.sin(at.yaw / 2), 0, Math.cos(at.yaw / 2)], translate: [c[0], y, c[1]] })
}
