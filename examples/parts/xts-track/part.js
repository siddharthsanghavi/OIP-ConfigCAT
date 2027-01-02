// XTS Track - a loop of linear motor modules with movers that each travel on their own: two straights and two 180 degree
// curves, lying flat, with a carrier plate on every mover.
//
// The motor is in the track and a mover is a passive carriage, so every mover is an axis of its own. What decides where
// each one goes is the 'control' param:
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
//
// The modules' lengths and the loop's width are the published ones for the AT2000 and AT2050 modules. The shapes are
// drawn here, not taken from a maker's model.
//
// This is the part's source. `npm run build-parts` writes behavior.ts (this script as the app ships it, with
// `manifest` / `rig()` left out) and rig.json (the manifest, with the rig compiled from rig()).

import { axisReading, mirrorAxis, mirrorState } from '../_shared/axisMirror.js'

const MODULE = 0.25 //       a straight motor module's length
const CURVE = 0.5 //         a 180 degree curve's length along the track
const GAUGE = 0.267 //       between the two straights, centre line to centre line
// The curve is not an arc: its curvature ramps up over this share of its length, holds, and ramps down, so a mover
// enters it with no jolt. This share is the one that turns 180 degrees in CURVE metres and comes out GAUGE metres over.
// It reaches 0.175 m past the straight, and with the motor's edge the curve is then 0.195 m deep, as published (194.5 mm).
const RAMP = 0.17673381
const REACH = 0.175043 //    how far the curve's centre line goes past the end of the straight
const SEGS = 96 //           pieces the curve is added up in

// Heights, down from the top of the carrier plate at y = 0
const PLATE_T = 0.012
const MOTOR_TOP = -0.03, MOTOR_T = 0.039 // the motor module lies flat: 39 mm thick
const OUT = 0.0198, IN = 0.0762 //          and 96 mm deep, this far outside and inside the centre line
const BASE_T = 0.012
const BASE_Y = -0.115 //     the machine plate the modules stand on
const MOVER_L = 0.07 //      a mover's own length
const MOVER_GAP = 0.002 //   the least distance between two movers
const MAX_MOVERS = 12
const STATIONS = 6
const SETTLED = 0.25 //      seconds a mirrored mover stands before its product is let go
const WAKE = 0.6 //          seconds from Play until the movers set off: the drives coming on
const PARK = -40 //          where a mover the loop has no room for stands: under the floor

const PEAK = Math.PI / (CURVE * (1 - RAMP)) // the curvature the curve holds (1/m)
const r8 = (n) => (Math.abs(n) < 1e-9 ? 0 : +n.toFixed(8))

// how far the track has turned `s` metres into a curve (rad)
function turned(s) {
  const ramp = RAMP * CURVE
  if (s < ramp) return (PEAK * s * s) / (2 * ramp)
  if (s > CURVE - ramp) return Math.PI - (PEAK * (CURVE - s) * (CURVE - s)) / (2 * ramp)
  return PEAK * (s - ramp / 2)
}
// the curve's centre line as [along, across] every CURVE / SEGS metres, from the end of the straight it leaves
const BEND = [[0, 0]]
for (let i = 0; i < SEGS; i++) {
  const ds = CURVE / SEGS, a = turned((i + 0.5) * ds), at = BEND[i]
  BEND.push([at[0] + Math.cos(a) * ds, at[1] + Math.sin(a) * ds])
}

const loopOf = (straight) => 2 * straight + 2 * CURVE
// the point `s` metres round the loop: { x, z, yaw }. The track runs along +X rotated by yaw about +Y, and the outside of
// the loop is at its +Z.
function pointAt(straight, s) {
  const half = straight + CURVE
  let u = s % (2 * half)
  if (u < 0) u += 2 * half
  const back = u >= half
  if (back) u -= half
  let x, z, yaw
  if (u <= straight) { x = u - straight / 2; z = GAUGE / 2; yaw = 0 }
  else {
    const k = ((u - straight) / CURVE) * SEGS, i = Math.min(SEGS - 1, Math.floor(k)), f = k - i
    x = straight / 2 + BEND[i][0] + (BEND[i + 1][0] - BEND[i][0]) * f
    z = GAUGE / 2 - (BEND[i][1] + (BEND[i + 1][1] - BEND[i][1]) * f)
    yaw = turned(u - straight)
  }
  // the second half of the loop is the first turned half way round
  return back ? { x: -x, z: -z, yaw: yaw + Math.PI } : { x, z, yaw }
}
// the same, `out` metres to the outside of the centre line
function besideAt(straight, s, out) {
  const p = pointAt(straight, s)
  return [p.x + Math.sin(p.yaw) * out, p.z + Math.cos(p.yaw) * out]
}
// centre to centre when two movers stand as close as they may
const pitchOf = (p) => Math.max(MOVER_L, p.plateLength) + MOVER_GAP
// the movers that fit with room for one more, so that they can still move
const fitting = (p) => Math.max(1, Math.min(p.movers, Math.floor(loopOf(p.straightLength) / pitchOf(p) + 1e-6) - 1))

const pos = [], v = [] //    each mover's position (m, not wrapped) and speed (m/s, + in the direction of travel)
const stood = [] //          stations: how long it has stood at its station (s), -1 while on its way
const aim = [] //            stations: the position of the station it is going to
const done = [] //           it stands where it was going
const mirror = [] //         mirror: each mover's readings
const still = [] //          mirror: how long it has stood (s)
let ran = 0 //               sim seconds since Play

// the fastest a mover may go this tick and still brake to rest within `room` metres
function speedWithin(room, accel, dt) {
  return room <= 0 ? 0 : accel * (Math.sqrt(dt * dt + (2 * room) / accel) - dt)
}

const nth = (count, make) => Object.assign({}, ...Array.from({ length: count }, (_, i) => make(i + 1)))
const stationsOnly = { visibleWhen: { param: 'control', is: 'stations' } }
const byProgram = { visibleWhen: { param: 'control', is: ['position', 'follow'] } }
const reported = { visibleWhen: { param: 'control', is: ['position', 'follow', 'mirror'] } }
const mirrored = { visibleWhen: { param: 'control', is: 'mirror' } }

definePart({
  manifest: {
    id: 'oip.xts-track',
    name: 'XTS Track',
    category: 'Equipment',
    materials: [
      { id: 'motor', color: [0.035, 0.037, 0.042], metalness: 0.35, roughness: 0.5 },
      { id: 'rail', color: [0.55, 0.56, 0.58], metalness: 0.9, roughness: 0.3 },
      { id: 'body', color: [0.42, 0.43, 0.45], metalness: 0.75, roughness: 0.42 },
      { id: 'dark', color: [0.011, 0.012, 0.014], metalness: 0.1, roughness: 0.6 },
      { id: 'mark', color: [0.9, 0.32, 0.01], metalness: 0, roughness: 0.55 },
    ],
  },
  rig(p) {
    const postH = p.standHeight + BASE_Y - BASE_T
    const post = (name, side) => ({ name, shape: { kind: 'box', size: [0.1, postH, 0.16] }, offset: [side * (p.straightLength / 2), -p.standHeight + postH / 2, 0], finish: 'frame' })
    const foot = (name, side) => ({ name, shape: { kind: 'box', size: [0.24, 0.012, 0.3] }, offset: [side * (p.straightLength / 2), -p.standHeight + 0.006, 0], finish: 'frame' })
    return {
      links: [
        // the plate is what cargo stands on, and the rest of the mover hangs from it (geometry(), link: 'mover')
        {
          name: 'mover',
          shape: { kind: 'box', size: [p.plateLength, PLATE_T, p.plateWidth] },
          offset: [-p.straightLength / 2, -PLATE_T / 2, r8(GAUGE / 2) + p.plateWidth / 2],
          colorParam: 'plateColor',
          array: { count: 'movers', step: [0.08, 0, 0], posable: true },
          grip: { zone: { size: [p.plateLength, 0.4, p.plateWidth], offset: [0, PLATE_T / 2 + 0.2, 0] } }, // what stands on the plate has its centre over it
        },
        { name: 'base', shape: { kind: 'box', size: [p.straightLength + 0.42, BASE_T, 0.36] }, offset: [0, BASE_Y - BASE_T / 2, 0], finish: 'frame' },
        post('postA', -1), post('postB', 1), foot('footA', -1), foot('footB', 1),
      ],
      joints: [],
      bounds: { length: p.straightLength + 0.6, width: 2 * p.plateWidth + 0.27, top: 0.01, bottom: -p.standHeight },
    }
  },
  params: {
    straightLength: { type: 'number', default: 1, min: 0.25, max: 10, step: 0.25, label: 'Straight length (m)', group: 'Size', desc: 'Length of each of the two straights, in 250 mm motor modules. The loop is twice this plus 1 m for the two curves.' },
    movers: { type: 'number', default: 5, min: 1, max: MAX_MOVERS, step: 1, label: 'Movers', group: 'Size', desc: 'How many movers run on the loop, spread evenly when the run starts. Movers the loop has no room for are left out.' },
    plateLength: { type: 'number', default: 0.1, min: 0.05, max: 0.4, step: 0.01, label: 'Carrier length (m)', group: 'Size', desc: 'Length of the carrier plate along the track. A plate longer than the 70 mm mover keeps the movers further apart.' },
    plateWidth: { type: 'number', default: 0.12, min: 0.05, max: 0.4, step: 0.01, label: 'Carrier width (m)', group: 'Size', desc: 'Width of the carrier plate, measured outward from the centre line of the track.' },
    plateColor: { type: 'color', default: '#c8ccd2', label: 'Carrier color', desc: 'Color of the carrier plates.' },
    control: { type: 'enum', default: 'stations', label: 'Control', group: 'Motion', options: [{ value: 'stations', label: 'Stations (runs on its own)' }, { value: 'run', label: 'Keep moving (no stops)' }, { value: 'position', label: 'Target position for each mover' }, { value: 'follow', label: 'Follow PLC setpoints (PLC plans the motion)' }, { value: 'mirror', label: 'Show real movers (their PLC gives the positions)' }], desc: 'Who decides where each mover goes. Stations: every mover stops at each station in turn. Keep moving: they go round without stopping. Target position: the program writes where each mover should be and the track makes the move. Follow: the program streams each mover\'s set position every scan. Show real movers: each stands where a mover of a real or simulated track stands, and nothing is commanded.' },
    speed: { type: 'number', unit: 'm/s', default: 1, min: 0, max: 4, step: 0.05, label: 'Speed', group: 'Motion', desc: 'The fastest a mover travels. 4 m/s is the published limit of the motor modules.' },
    accel: { type: 'number', unit: 'm/s²', default: 10, min: 0.5, max: 98, step: 0.5, label: 'Acceleration', group: 'Motion', desc: 'How hard a mover speeds up and brakes. 98 m/s² (10 g) is the published limit with an empty mover, and a heavy load allows less. When following setpoints the program sets this itself.' },
    hold: { type: 'boolean', default: true, label: 'Hold the product', group: 'Motion', desc: 'Grip what stands on a carrier while its mover travels or queues, as a fixture does, and let go when it stands at a station or on its target. Off, the product rides on friction alone and can slide off.' },
    axisScale: { type: 'number', default: 1000, min: -1e7, max: 1e7, step: 1, label: 'Axis units per metre', group: 'Motion', ...mirrored, desc: 'How far a real mover\'s own position counts for one metre. A negative number is a track that counts the other way round.' },
    axisZero: { type: 'number', default: 0, min: -1e7, max: 1e7, step: 1, label: 'Axis position at the start of the front straight', group: 'Motion', ...mirrored, desc: 'What a real mover\'s own position reads where this track counts from.' },
    stations: { type: 'numberList', columns: ['position m', 'dwell s'], arity: 2, default: [[0.25, 1], [0.75, 1], [2, 1]], label: 'Stations', group: 'Stations', ...stationsOnly, desc: 'Where the movers stop, in metres from the start of the front straight, and how long each one waits there. Only the first six rows are used.' },
    ...nth(STATIONS, (n) => ({
      [`present${n}Tag`]: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: `Station ${n} present tag`, group: 'Stations', ...stationsOnly, desc: 'True while a mover stands at this station.' },
      [`mover${n}Tag`]: { type: 'tag', dir: 'out', stType: 'INT', default: '', label: `Station ${n} mover tag`, group: 'Stations', ...stationsOnly, desc: 'The number of the mover standing at this station, from 1, and 0 when there is none.' },
      [`release${n}Tag`]: { type: 'tag', dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: `Station ${n} release tag`, group: 'Stations', ...stationsOnly, desc: 'The mover at this station leaves once its dwell time is over and the program holds this true. Until a program drives it, the dwell time alone decides.' },
    })),
    standHeight: { type: 'number', default: 0.9, min: 0.3, max: 3, step: 0.01, rest: 'surfaceBelow', label: 'Stand height (m)', desc: 'Height of the carrier plates above whatever is beneath, which sets the length of the posts. The host fills it in when the track is dropped.' },
    speedTag: { type: 'tag', dir: 'in', stType: 'REAL', setpointFor: 'speed', default: '', label: 'Speed tag', unit: 'm/s', group: 'Comms', desc: 'The program sets the speed limit here, replacing the Speed field. Once bound it takes over even if no program drives it, and an undriven tag reads 0.' },
    enableTag: { type: 'tag', dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: 'Enable tag (movers run while true)', group: 'Comms', desc: 'While a program holds this false every mover brakes and stands. Each carries on where it was going when it comes back. Until a program drives it, the track is enabled.' },
    movingTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Moving tag (any mover moving)', group: 'Comms', desc: 'True while at least one mover is moving.' },
    loopTag: { type: 'tag', dir: 'out', stType: 'REAL', default: '', label: 'Loop length tag', unit: 'm', group: 'Comms', desc: 'The length of the whole loop. Add it to a position to send a mover there by going once more round.' },
    ...nth(MAX_MOVERS, (n) => ({
      [`target${n}Tag`]: { type: 'tag', dir: 'in', stType: 'REAL', default: '', label: `Mover ${n} target tag`, unit: 'm', group: 'Movers', ...byProgram, desc: 'Where this mover should be, in metres along the loop. Positions do not wrap, so one loop length more is the same place after another lap. The mover stands still until a program drives this tag.' },
      [`axis${n}Tag`]: { type: 'tag', dir: 'in', stType: 'REAL', holdOnLoss: true, default: '', label: `Mover ${n} axis position tag`, group: 'Movers', ...mirrored, desc: 'Where the real mover stands, by its name on the PLC. It may wrap at the loop\'s length or count on. The mover is not shown until the PLC has answered, and stays where it is when the PLC goes away.' },
      [`actual${n}Tag`]: { type: 'tag', dir: 'out', stType: 'REAL', default: '', label: `Mover ${n} position tag`, unit: 'm', group: 'Movers', ...reported, desc: 'Where this mover is, counted the same way as its target. Write it back to the target to hold the mover where it is.' },
    })),
  },
  geometry(g, p) {
    const S = p.straightLength, out = []
    const y1 = MOTOR_TOP, y0 = MOTOR_TOP - MOTOR_T
    // the outline of the track between two positions, from `inner` inside to `outer` outside the centre line, as the
    // (x, z) polygon extrude() raises
    const strip = (from, to, inner, outer, pieces) => {
      const a = [], b = []
      for (let i = 0; i <= pieces; i++) {
        const s = from + ((to - from) * i) / pieces
        a.push(besideAt(S, s, outer))
        b.push(besideAt(S, s, -inner))
      }
      return a.concat(b.reverse())
    }
    const ring = (inner, outer, lo, hi, bevel, gap) => {
      const made = []
      const n = Math.max(1, Math.round(S / MODULE)), half = S + CURVE
      for (let h = 0; h < 2; h++) {
        // a hairline between modules shows where one ends and the next begins
        for (let i = 0; i < n; i++) made.push(g.extrude(strip(h * half + (i * S) / n + gap, h * half + ((i + 1) * S) / n - gap, inner, outer, 1), lo, hi, { axis: 'y', bevel }))
        made.push(g.extrude(strip(h * half + S + gap, h * half + half - gap, inner, outer, 32), lo, hi, { axis: 'y', bevel }))
      }
      return g.merge.apply(g, made)
    }
    out.push({ desc: ring(IN, OUT, y0, y1, 0.0015, 0.0006), material: 'motor' })
    // the guide rail along the outer edge, which the movers' rollers run on
    out.push({ desc: ring(-OUT, OUT + 0.008, (y0 + y1) / 2 - 0.009, (y0 + y1) / 2 + 0.009, 0.001, 0), material: 'rail' })
    // the brackets the modules stand on, two to a module
    const feet = []
    for (let s = MODULE / 4; s < loopOf(S); s += MODULE / 2) {
      const at = pointAt(S, s), c = besideAt(S, s, -0.045)
      feet.push(g.transform(g.box([0.03, y0 - BASE_Y, 0.03], [0, 0, 0]), { rotate: [0, Math.sin(at.yaw / 2), 0, Math.cos(at.yaw / 2)], translate: [c[0], (y0 + BASE_Y) / 2, c[1]] }))
    }
    out.push({ desc: g.merge.apply(g, feet), material: 'dark' })
    // a marker on the motor at each station
    if (p.control === 'stations') {
      const marks = (p.stations || []).slice(0, STATIONS).map((row) => {
        const at = pointAt(S, row[0]), c = besideAt(S, row[0], -0.06)
        return g.transform(g.box([0.012, 0.004, 0.024], [0, 0, 0]), { rotate: [0, Math.sin(at.yaw / 2), 0, Math.cos(at.yaw / 2)], translate: [c[0], y1 + 0.0015, c[1]] })
      })
      if (marks.length) out.push({ desc: g.merge.apply(g, marks), material: 'mark' })
    }

    // One mover, in the carrier plate's frame: the centre line is half a plate width in from the plate's middle. The body
    // hangs outside the rail, and a magnet plate reaches in over the motor and another under it. They narrow inward, as
    // the track does on a curve.
    const line = -p.plateWidth / 2, up = PLATE_T / 2 // from the plate's frame to the part's: z + line, y + up
    const L = MOVER_L / 2
    const slab = (lo, hi) => g.extrude([[-L, line + 0.05], [L, line + 0.05], [L, line + 0.01], [L - 0.014, line - 0.036], [-L + 0.014, line - 0.036], [-L, line + 0.01]], lo + up, hi + up, { axis: 'y', bevel: 0.0008 })
    out.push({ desc: g.merge(slab(y1 + 0.003, -PLATE_T + 0.0005), slab(y0 - 0.014, y0 - 0.003)), material: 'dark', link: 'mover' })
    out.push({ desc: g.bevelBox([MOVER_L, -PLATE_T - (y0 - 0.014), 0.02], [0, (-PLATE_T + y0 - 0.014) / 2 + up, line + 0.041], 0.002), material: 'body', link: 'mover' })
    return out
  },
  step(ctx) {
    const p = ctx.params, dt = ctx.dt, A = p.accel
    const loop = loopOf(p.straightLength), pitch = pitchOf(p), n = fitting(p)
    if (pos.length === 0) for (let i = 0; i < n; i++) { pos.push((i * loop) / n); v.push(0); mirror.push(mirrorState()); still.push(0); stood.push(-1); aim.push(NaN); done.push(false) }
    const limit = Math.max(0, p.speedTag ? ctx.readNumber(p.speedTag) : p.speed)
    const enabled = !ctx.tagDriven(p.enableTag) || ctx.readTag(p.enableTag)
    const awake = ran >= WAKE && enabled
    ran += dt

    const byStation = p.control === 'stations' || p.control === 'run' // 'run' is a loop with no stations on it
    const at = p.control === 'stations' ? (p.stations || []).slice(0, STATIONS).map((row) => ((row[0] % loop) + loop) % loop) : []
    // the next station from `from` on, as a position; standing on one counts only when `here`
    const nextStop = (from, here) => {
      let best = Infinity
      for (const s of at) {
        let d = (((s - from) % loop) + loop) % loop
        if (d > loop - 1e-5) d = 0 // rounding: it stands on it
        if (d < 1e-5) d = here ? 0 : loop
        best = Math.min(best, d)
      }
      return from + best
    }
    const stationHere = (i) => at.findIndex((s) => { const d = (((s - pos[i]) % loop) + loop) % loop; return d < 1e-5 || d > loop - 1e-5 })

    // Last mover first: each has only its neighbours' present state to keep clear of, and the one ahead has already moved.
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
      // where the neighbours could stop, less the room between two movers
      const ahead = i === n - 1 ? 0 : i + 1, behind = i === 0 ? n - 1 : i - 1
      const top = pos[ahead] + (i === n - 1 ? loop : 0) - pitch, bottom = pos[behind] - (i === 0 ? loop : 0) + pitch
      const topStop = top + (v[ahead] * Math.abs(v[ahead])) / (2 * A), bottomStop = bottom + (v[behind] * Math.abs(v[behind])) / (2 * A)
      let goal = pos[i], go = awake
      if (byStation) {
        if (Number.isNaN(aim[i])) aim[i] = nextStop(pos[i], true)
        if (stood[i] >= 0 && awake) {
          const k = stationHere(i), release = p[`release${k + 1}Tag`]
          stood[i] += dt
          if (stood[i] > p.stations[k][1] && (!ctx.tagDriven(release) || ctx.readTag(release))) { stood[i] = -1; aim[i] = nextStop(pos[i], false) }
        }
        goal = aim[i]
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
      if (byStation && stood[i] < 0 && done[i] && awake) stood[i] = 0
    }

    let moving = false
    for (let i = 0; i < ctx.arrayCount('mover'); i++) {
      if (i >= n || (mirroring && mirror[i].seen.length === 0)) { ctx.setSubPose('mover', { position: [0, PARK - i, 0] }, i); continue }
      const c = pointAt(p.straightLength, pos[i]), o = p.plateWidth / 2
      ctx.setSubPose('mover', { position: [c.x + Math.sin(c.yaw) * o, -PLATE_T / 2, c.z + Math.cos(c.yaw) * o], rotation: [0, c.yaw, 0] }, i)
      if (v[i] !== 0) moving = true
      // closed from the first tick, so that what stands on a carrier at Play is taken along to where the run starts
      ctx.setGrip('mover', p.hold && !(ran > WAKE && (byStation ? stood[i] >= 0 : done[i])), i)
      const actual = p[`actual${i + 1}Tag`]
      if (!byStation && actual) ctx.writeNumber(actual, pos[i])
    }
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
  },
})
