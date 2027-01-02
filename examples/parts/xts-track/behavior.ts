// XTS Track - a loop of linear motor modules with movers that each travel on their own: two straights and two 180 degree
// curves, lying flat, with a carrier plate on every mover. What sends the movers round is _shared/moverTrack.js.
//
// The modules' lengths and the loop's width are the published ones for the AT2000 and AT2050 modules. The movers run on
// Beckhoff's own rail, or on Hepco's GFX 1-Trak Lite (_shared/gfxGuide.js), which takes the same modules. The shapes are
// drawn here, not taken from a maker's model.
//
// This is the part's source. `npm run build-parts` writes behavior.ts (this script as the app ships it, with
// `manifest` / `rig()` left out) and rig.json (the manifest, with the rig compiled from rig()).

// ---- from examples/parts/_shared/axisMirror.js ----
const WINDOW = 0.1

const mirrorState = () => ({ seen: [], next: 0, last: NaN })

// One tick: `reading` in the part's own unit, or null while there is none yet. Returns where to show the axis, or null.
// `period` is what the position wraps at (a turn, a loop), 0 for an axis that does not wrap. The result is not wrapped.
function mirrorAxis(m, reading, period, dt) {
  if (reading === null || !Number.isFinite(reading)) return m.seen.length ? meanOf(m.seen) : null
  // a wrapping axis is taken the short way round, whether its controller wraps the position or counts on
  m.last = period > 0 && m.seen.length ? m.last + (reading - m.last - period * Math.round((reading - m.last) / period)) : reading
  const n = Math.max(1, Math.round(WINDOW / dt))
  if (!m.seen.length) for (let i = 0; i < n; i++) m.seen.push(m.last)
  m.seen[m.next % m.seen.length] = m.last
  m.next = (m.next + 1) % m.seen.length
  return meanOf(m.seen)
}

// The mean, taken about the first value, so a standing axis gives its position exactly.
function meanOf(seen) {
  let sum = 0
  for (let i = 1; i < seen.length; i++) sum += seen[i] - seen[0]
  return seen[0] + sum / seen.length
}

// A position tag in the part's unit: the axis's own reading less `zero`, over how many of its units make one of the
// part's. Null until the controller has answered. A negative `perUnit` is an axis that counts the other way.
function axisReading(ctx, tag, perUnit, zero) {
  return tag && ctx.tagKnown(tag) ? (ctx.readNumber(tag) - zero) / (perUnit || 1) : null
}

// ---- from examples/parts/_shared/moverTrack.js ----
const MODULE = 0.25 // a straight motor module's length
const MOVER_GAP = 0.002 // the least distance between two movers
const MAX_MOVERS = 12
const STATIONS = 6
const PLATE_T = 0.012 // the carrier plate, its top at y = 0
// the motor module lies flat: 39 mm thick and 96 mm deep, this far outside and inside the centre line
const MOTOR_TOP = -0.03, MOTOR_T = 0.039, OUT = 0.0198, IN = 0.0762
const SETTLED = 0.25 // seconds a mirrored mover stands before its product is let go
const WAKE = 0.6 //     seconds from Play until the movers set off: the drives coming on
const PARK = -40 //     where a mover the loop has no room for stands: under the floor

// ---- curves: { gauge, curve, modules, at(u) }. `gauge` is between the two straights, centre line to centre line, `curve`
// its length, and at(u) gives [along, across, turned] `u` metres into it.

// The 500 mm 180 degree module. It is not an arc: its curvature ramps up over this share of its length, holds, and ramps
// down, so a mover enters it with no jolt. This share is the one that turns 180 degrees in 0.5 m and comes out 267 mm over.
// It reaches 0.175 m past the straight, and with the motor's edge the curve is then 0.195 m deep, as published (194.5 mm).
function rampedCurve() {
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

const loopOf = (track, straight) => 2 * (straight + track.curve)
// the point `s` metres round the loop: { x, z, yaw }. The track runs along +X rotated by yaw about +Y, and the outside of
// the loop is at its +Z.
function pointAt(track, straight, s) {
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
function besideAt(track, straight, s, out) {
  const p = pointAt(track, straight, s)
  return [p.x + Math.sin(p.yaw) * out, p.z + Math.cos(p.yaw) * out]
}
// what holds on a wrapped loop: `s` brought into 0 .. loop
const wrapped = (s, loop) => ((s % loop) + loop) % loop

// the movers that fit with room for one more, so that they can still move
const fitting = (p, loop, pitch) => Math.max(1, Math.min(p.movers, Math.floor(loop / pitch + 1e-6) - 1))

// the fastest a mover may go this tick and still brake to rest within `room` metres
function speedWithin(room, accel, dt) {
  return room <= 0 ? 0 : accel * (Math.sqrt(dt * dt + (2 * room) / accel) - dt)
}

// ---- params

const nth = (count, make) => Object.assign({}, ...Array.from({ length: count }, (_, i) => make(i + 1)))
const stationsOnly = { visibleWhen: { param: 'control', is: 'stations' } }
const mirrored = { visibleWhen: { param: 'control', is: 'mirror' } }

const moversParam = (value) => ({ type: 'number', default: value, min: 1, max: MAX_MOVERS, step: 1, label: 'Movers', group: 'Size', desc: 'How many movers run on the loop, spread evenly when the run starts. Movers the loop has no room for are left out.' })

const MIRROR_OPTION = { value: 'mirror', label: 'Show real movers (their PLC gives the positions)' }
function motionParams(mirror) {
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
function stationParams(rows, levels) {
  return {
    stations: { type: 'numberList', columns: levels ? ['position m', 'dwell s', 'level'] : ['position m', 'dwell s'], arity: levels ? 3 : 2, default: rows, label: 'Stations', group: 'Stations', ...stationsOnly, desc: 'Where the movers stop, in metres from the start of the front straight, and how long each one waits there. Only the first six rows are used.' + (levels ? ' The level is 1 or 2. A station on the transfer slide is left out.' : '') },
    ...nth(STATIONS, (n) => ({
      [`present${n}Tag`]: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: `Station ${n} present tag`, group: 'Stations', ...stationsOnly, desc: 'True while a mover stands at this station.' },
      [`mover${n}Tag`]: { type: 'tag', dir: 'out', stType: 'INT', default: '', label: `Station ${n} mover tag`, group: 'Stations', ...stationsOnly, desc: 'The number of the mover standing at this station, from 1, and 0 when there is none.' },
      [`release${n}Tag`]: { type: 'tag', dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: `Station ${n} release tag`, group: 'Stations', ...stationsOnly, desc: 'The mover at this station leaves once its dwell time is over and the program holds this true. Until a program drives it, the dwell time alone decides.' },
    })),
  }
}

const standParam = { type: 'number', default: 0.9, min: 0.3, max: 3, step: 0.01, rest: 'surfaceBelow', label: 'Stand height (m)', desc: 'Height of the carrier plates above whatever is beneath, which sets the length of the posts. The host fills it in when the track is dropped.' }

function commsParams(mirror) {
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

const trackState = () => ({
  pos: [], v: [], //  each mover's position (m, not wrapped) and speed (m/s, + in the direction of travel)
  level: [], //       which of the loops above each other it is on. The GFX TMS has two, the others one.
  stood: [], //       stations: how long it has stood at its station (s), -1 while on its way
  aim: [], //         stations: the position it is going to, NaN to look for the next station
  done: [], //        it stands where it was going
  mirror: [], //      mirror: each mover's readings
  still: [], //       mirror: how long it has stood (s)
  ran: 0, //          sim seconds since Play
})

function addMover(st, at, level) {
  st.pos.push(at); st.v.push(0); st.level.push(level); st.stood.push(-1); st.aim.push(NaN); st.done.push(false); st.mirror.push(mirrorState()); st.still.push(0)
}

/** One tick of every mover. `o` has the `loop` length and the `pitch` between two movers. For a track with a gap in it,
 *  `o.gate(i)` gives the [bottom, top] positions mover `i` may not pass, `o.hold(i)` is a position it goes to ahead of
 *  its stations, and `o.rider` is the mover that is being carried and may not move. */
function runMovers(ctx, st, o) {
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
function poseMovers(ctx, st, run, track, link, heightOf) {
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

/** The track between two positions, from `inner` inside to `outer` outside the centre line, raised from `lo` to `hi`. */
function strip(g, track, straight, from, to, inner, outer, lo, hi, bevel, pieces) {
  const a = [], b = []
  for (let i = 0; i <= pieces; i++) {
    const s = from + ((to - from) * i) / pieces
    a.push(besideAt(track, straight, s, outer))
    b.push(besideAt(track, straight, s, -inner))
  }
  return g.extrude(a.concat(b.reverse()), lo, hi, { axis: 'y', bevel })
}

/** Every motor module's [from, to, pieces] round the loop. */
function modulesOf(track, straight) {
  const out = [], n = Math.round(straight / MODULE), half = straight + track.curve
  for (let h = 0; h < 2; h++) {
    for (let i = 0; i < n; i++) out.push([h * half + (i * straight) / n, h * half + ((i + 1) * straight) / n, 1])
    for (let i = 0; i < track.modules; i++) out.push([h * half + straight + (i * track.curve) / track.modules, h * half + straight + ((i + 1) * track.curve) / track.modules, 32 / track.modules])
  }
  return out
}

/** The same section all along `modules`. `gap` is a hairline that shows where one ends and the next begins. */
const ring = (g, track, straight, modules, inner, outer, lo, hi, bevel, gap) =>
  g.merge.apply(g, modules.map((m) => strip(g, track, straight, m[0] + gap, m[1] - gap, inner, outer, lo, hi, bevel, m[2])))

/** A box of `size` beside the track at `s`, `out` outside the centre line, turned with it. */
function boxAt(g, track, straight, s, out, size, y) {
  const at = pointAt(track, straight, s), c = besideAt(track, straight, s, out)
  return g.transform(g.box(size, [0, 0, 0]), { rotate: [0, Math.sin(at.yaw / 2), 0, Math.cos(at.yaw / 2)], translate: [c[0], y, c[1]] })
}

// ---- from examples/parts/_shared/gfxGuide.js ----
// id: [length over the buffers (m), wheel diameter (m), typical payload (kg), wheels, name]
const TRAK_MOVERS = {
  c25: [0.063, 0.025, 1.6, 3, 'C25'],
  s25: [0.083, 0.025, 1.6, 3, 'S25'],
  c34: [0.081, 0.034, 2.7, 3, 'C34'],
  m34: [0.091, 0.034, 2.7, 3, 'M34'],
}

const RAIL_W = 0.014
// how far outside the centre line the rail's middle is: a wheel fits between it and the motor
const railAt = (wheel) => OUT + 0.003 + wheel + RAIL_W / 2
const LOW = MOTOR_TOP - MOTOR_T // the motor's underside

/** The motors, the V rail and the support they stand on, along `modules`. Adds to the lists of `out`. */
function drawGfxTrack(g, out, track, straight, modules, wheel) {
  const r = railAt(wheel), along = (inner, outer, lo, hi, bevel, gap) => ring(g, track, straight, modules, inner, outer, lo, hi, bevel, gap)
  out.motor.push(along(IN, OUT, LOW, MOTOR_TOP, 0.0015, 0.0006))
  out.rail.push(along(-(r - RAIL_W / 2), r + RAIL_W / 2, -0.036, -0.028, 0.0028, 0.0002))
  out.alu.push(along(-(r - 0.005), r + 0.005, LOW - 0.03, -0.035, 0, 0.0002), along(IN - 0.004, r + 0.012, LOW - 0.032, LOW - 0.018, 0.001, 0.0002))
}

/** One mover, in its carrier plate's frame: wheels either side of the rail, and a magnet plate over and under the motor.
 *  The magnet plates narrow inward, as the track does on a curve. */
function drawGfxMover(g, out, mover, plateWidth) {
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

const gfxLists = () => ({ motor: [], rail: [], alu: [], dark: [], mark: [] })
const gfxParts = (g, out, link) => Object.keys(out).filter((id) => out[id].length).map((id) => ({ desc: g.merge.apply(g, out[id]), material: id, ...(link ? { link } : {}) }))

const TRACK = rampedCurve()
const BASE_Y = -0.115 //     the machine plate the modules stand on
const MOVER_L = 0.07 //      the length of a mover on Beckhoff's rail

const gfxOf = (p) => TRAK_MOVERS[p.guide] || null
// centre to centre when two movers stand as close as they may
const pitchOf = (p) => Math.max(gfxOf(p) ? gfxOf(p)[0] : MOVER_L, p.plateLength) + MOVER_GAP

const st = trackState()

definePart({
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
