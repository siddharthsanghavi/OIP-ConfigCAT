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

const moverOptions = (movers) => Object.keys(movers).map((id) => ({ value: id, label: `${movers[id][4]} (up to ${movers[id][2]} kg)` }))
const gfxMoverParam = (movers, value) => ({ type: 'enum', default: value, label: 'Mover', group: 'Size', options: moverOptions(movers), desc: 'The Hepco mover. The weight is the typical payload its catalogue gives, and a product heavier than that is not stopped here. Its length sets how close two movers may stand.' })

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
