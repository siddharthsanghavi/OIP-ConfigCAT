// Servo Rotary Table: a round table turned by a servo motor through a gearhead under it. The origin is on the floor
// under the centre. Loads ride on it by friction or held by its clamp.
//
// By default each Execute turns it one station on. It can also take an angle in degrees or a setpoint streamed every
// scan (_shared/servoDevice.js). Positive is counter-clockwise seen from above.
//
// This is the part's source. `npm run build-parts` writes behavior.ts and rig.json.

// ---- from examples/parts/_shared/servoDevice.js ----
// A move reports busy for at least this long, so a program sees Done drop even for a move of no length.
const MIN_BUSY = 0.1

// The signals every one of these parts has. `o` gives the unit of the position tags and the words for it.
function servoTags(o) {
  return {
    enableTag: { type: 'tag', dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: 'Enable tag', group: 'Comms', desc: 'Powers the drive. Drop it and the axis stops where it is and abandons its move. Until a program drives it, or with it empty, the drive is always on.' },
    targetTag: { type: 'tag', dir: 'in', stType: 'REAL', default: '', label: 'Target tag', unit: o.unit, group: 'Comms', visibleWhen: { param: 'mode', is: ['position', 'follow'] }, desc: o.target },
    executeTag: { type: 'tag', dir: 'in', stType: 'BOOL', default: '', label: 'Execute tag', group: 'Comms', ...(o.executeWhen ? { visibleWhen: { param: 'mode', is: o.executeWhen } } : {}), desc: 'A false-to-true edge starts a move, so drop it and raise it again for each one. In follow mode, hold it true for as long as the axis should track the target.' },
    doneTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Done tag', group: 'Comms', desc: 'True while the axis is idle and ready for the next move. In follow mode: true while the axis sits on its setpoint.' },
    faultTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Fault tag', group: 'Comms', desc: 'True when the last move was refused (the drive not enabled) or ended at the end of the travel. The next move clears it.' },
    actualTag: { type: 'tag', dir: 'out', stType: 'REAL', default: '', label: 'Actual position tag', unit: o.unit, group: 'Comms', desc: 'Where the axis is now, every scan, in the same unit as the target.' },
  }
}

function servoState() {
  return { moving: false, busy: 0, fault: false, id: 0, followed: NaN }
}

// Power the drive from the Enable tag. Returns false while it is off, which abandons a move.
function powerServo(ctx, st, s) {
  const on = !ctx.tagDriven(ctx.params.enableTag) || ctx.readTag(ctx.params.enableTag)
  s.power(on)
  if (!on) st.moving = false
  return on
}

function startMove(st, s, target, move) {
  s.reset() // a fault clears on the next move (refused while the axis still brakes)
  st.id = s.moveAbsolute(target, move)
  st.moving = st.id > 0
  st.fault = !st.moving
  st.busy = 0
}

// Follow mode, one tick: `target` is this scan's setpoint in the joint's unit.
function followServo(ctx, st, s, target) {
  const P = ctx.params
  st.moving = false
  if (ctx.rising(P.executeTag)) {
    s.reset()
    st.fault = false
  }
  if (s.state === 'errorStop') st.fault = true
  else if (ctx.readTag(P.executeTag)) {
    if (s.follow(target) <= 0) st.fault = true
    st.followed = target
  } else if (s.state === 'continuous') s.halt()
}

// The end of a tick: see a move through and publish the signals. `actual` is the position in the tags' unit.
function finishServo(ctx, st, s, actual) {
  const P = ctx.params
  if (st.moving) {
    st.busy += ctx.dt
    if (s.state === 'errorStop') {
      st.moving = false
      st.fault = true
    } else if (st.busy >= MIN_BUSY && s.done(st.id)) st.moving = false
  }
  // the position read here is where the axis stood before this tick, so it is compared with the last setpoint
  const done = P.mode === 'follow' ? Math.abs(s.position - st.followed) <= 1e-6 : !st.moving
  if (P.doneTag) ctx.writeTag(P.doneTag, done)
  if (P.faultTag) ctx.writeTag(P.faultTag, st.fault)
  if (P.actualTag) ctx.writeNumber(P.actualTag, actual)
}

// A servo motor whose shaft end is at `at`, its body running from there along `axis` ('x', 'y' or 'z') in direction
// `dir`. `gear` is the length of a planetary gearhead in front of it, 0 for none. Pushes onto the material lists.
function drawMotor(g, out, at, axis, dir, size, length, gear) {
  const k = axis === 'x' ? 0 : axis === 'y' ? 1 : 2
  const block = (list, from, to, across, bevel) => {
    const c = at.slice(), s = [across, across, across]
    c[k] += (dir * (from + to)) / 2
    s[k] = to - from
    list.push(g.bevelBox(s, c, bevel))
  }
  if (gear > 0) {
    const a = at[k] + dir * 0.008, b = at[k] + dir * (gear + 0.002)
    const lo = Math.min(a, b), hi = Math.max(a, b), c = at.slice()
    c[k] = 0
    block(out.alu, 0, 0.01, size, 0.002)
    out.steel.push(g.lathe([[0, lo], [size * 0.47, lo], [size * 0.47, hi], [0, hi]], { axis, center: c, segments: 24 }))
  }
  block(out.alu, gear, gear + 0.012, size, 0.002)
  block(out.dark, gear + 0.012, gear + length - 0.03, size * 0.94, size * 0.09)
  block(out.dark, gear + length - 0.029, gear + length, size * 0.86, size * 0.07)
  // the one connector, on a side face near the back
  const side = (k + 1) % 3
  const c = at.slice(), s = [0.026, 0.026, 0.026]
  c[k] += dir * (gear + length - 0.05)
  c[side] += size * 0.47 + 0.014
  s[side] = 0.032
  out.steel.push(g.bevelBox(s, c, 0.005))
}

function servoParts(g, out, link) {
  return Object.keys(out).filter((id) => out[id].length).map((id) => ({ desc: g.merge.apply(g, out[id]), material: id, ...(link ? { link } : {}) }))
}

const TURN = +(2 * Math.PI).toFixed(8)
const D2R = Math.PI / 180
const DISC = 0.03
const HOUSING = 0.07 // the bearing housing under the disc

const st = servoState()
let station = 0
let clamp = false

const wrap = (rad) => ((rad % TURN) + TURN) % TURN

definePart({
  servos: ['turn'],
  grippers: ['clamp'],
  params: {
    diameter: { type: 'number', default: 0.8, min: 0.3, max: 3, step: 0.05, label: 'Diameter (m)', desc: 'Size of the round table.' },
    height: { type: 'number', default: 0.8, min: 0.45, max: 2, step: 0.01, label: 'Table height (m)', desc: 'Top of the table above the floor.' },
    stations: { type: 'number', default: 4, min: 1, max: 24, step: 1, label: 'Stations', desc: 'How many equal steps make a full turn. Each is marked on the table.' },
    movingMass: { type: 'number', default: 20, min: 0.1, max: 2000, step: 0.1, label: 'Moving mass (kg)', group: 'Motion', desc: 'Table, fixtures and loads together. It is used to size the motor, and does not change how the table moves.' },
    speed: { type: 'number', default: 180, min: 1, max: 1800, step: 1, label: 'Speed (°/s)', group: 'Motion', desc: 'Top speed of a move. In follow mode the program\'s setpoints set the speed.' },
    accel: { type: 'number', default: 360, min: 1, max: 7200, step: 1, label: 'Acceleration (°/s²)', group: 'Motion', desc: 'How hard the table speeds up and brakes. A load that is not clamped slides when this is more than friction can hold.' },
    clampOn: { type: 'boolean', default: false, label: 'Clamp closed', group: 'Start state', desc: 'Hold what stands on the table. A clamp tag takes over once one is named.' },
    mode: {
      type: 'enum', default: 'index', label: 'Mode', group: 'Comms',
      desc: 'How the program drives the table. Index: each Execute turns it one station on. Target: write an angle and pulse Execute; it goes the short way round. Follow setpoints: hold Execute and stream the angle every scan.',
      options: [
        { value: 'index', label: 'Index one station (table plans the move)' },
        { value: 'position', label: 'Move to an angle (table plans the move)' },
        { value: 'follow', label: 'Follow PLC setpoints (PLC plans the motion)' },
      ],
    },
    ...servoTags({ unit: '°', target: 'The angle to turn to, in degrees. An angle past a full turn counts round again.' }),
    stationTag: { type: 'tag', dir: 'out', stType: 'INT', default: '', label: 'Station tag', group: 'Comms', visibleWhen: { param: 'mode', is: 'index' }, desc: 'Which station the table is at or turning to, counting from 0.' },
    clampTag: { type: 'tag', dir: 'in', stType: 'BOOL', default: '', label: 'Clamp tag', group: 'Comms', desc: 'Hold or release what stands on the table, for as long as it is true.' },
    servoSetup: { type: 'string', default: '', hidden: true, label: 'Motor and drive' },
  },
  geometry(g, p) {
    const R = p.diameter / 2, under = p.height - DISC
    const still = { alu: [], dark: [], steel: [] }, moving = { plate: [], dark: [], steel: [] }
    const ring = (r, from, to, seg) => g.lathe([[0, from], [r, from], [r, to], [0, to]], { axis: 'y', segments: seg })
    still.dark.push(ring(Math.min(R * 0.55, 0.3), under - HOUSING, under - 0.004, 40))
    // a welded frame: four legs, a top plate and a low tie on each side
    const w = p.diameter * 0.6, leg = 0.05, plateY = under - HOUSING
    still.alu.push(g.bevelBox([w, 0.016, w], [0, plateY - 0.0075, 0], 0.003))
    const legH = plateY - 0.014
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      still.alu.push(g.bevelBox([leg, legH, leg], [sx * (w - leg) / 2, legH / 2, sz * (w - leg) / 2], 0.003))
      still.dark.push(g.bevelBox([leg + 0.03, 0.01, leg + 0.03], [sx * (w - leg) / 2, 0.005, sz * (w - leg) / 2], 0.002))
    }
    for (const s of [-1, 1]) {
      still.alu.push(g.box([w - 2 * leg + 0.002, 0.04, 0.03], [0, 0.09, s * (w - leg) / 2]))
      still.alu.push(g.box([0.03, 0.04, w - 2 * leg + 0.002], [s * (w - leg) / 2, 0.09, 0]))
    }
    drawMotor(g, still, [0, plateY - 0.015, 0], 'y', -1, 0.078, 0.14, 0.08)
    // the table, a ring cut in it, and a mark at each station (station 0's is longer)
    moving.plate.push(g.lathe([[0, -DISC], [R - 0.003, -DISC], [R, -DISC + 0.003], [R, -0.003], [R - 0.003, 0], [0, 0]], { axis: 'y', segments: 72 }))
    moving.dark.push(g.lathe([[0, 0], [Math.min(0.05, R * 0.2), 0], [Math.min(0.05, R * 0.2), 0.002], [0, 0.002]], { axis: 'y', segments: 32 }))
    const n = Math.round(p.stations)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI, len = i === 0 ? R * 0.3 : R * 0.14
      const c = Math.cos(a), s = Math.sin(a), h = 0.006, y = 0.0008
      const at = (r, side) => [r * c + side * h * s, y, -r * s + side * h * c]
      const sb = g.surface()
      const q = [at(R - 0.01 - len, 1), at(R - 0.01, 1), at(R - 0.01, -1), at(R - 0.01 - len, -1)].map((v) => sb.vertex(v[0], v[1], v[2]))
      sb.quad(q[0], q[1], q[2], q[3])
      moving.dark.push(sb.build())
    }
    return [...servoParts(g, still), ...servoParts(g, moving, 'disc')]
  },
  init(ctx) {
    clamp = ctx.params.clampOn === true
  },
  step(ctx) {
    const P = ctx.params, s = ctx.servos.turn
    const on = powerServo(ctx, st, s)
    const move = { velocity: P.speed * D2R, accel: P.accel * D2R }
    const n = Math.max(1, Math.round(P.stations))
    if (P.mode === 'follow') followServo(ctx, st, s, wrap(ctx.readNumber(P.targetTag) * D2R))
    else if (ctx.rising(P.executeTag) && !st.moving) {
      if (P.mode === 'position') startMove(st, s, wrap(ctx.readNumber(P.targetTag) * D2R), move)
      else if (!on) startMove(st, s, s.position, move) // refused: the drive is off, and the station stays
      else if (n === 1) {
        // one station: a whole turn, which an absolute target cannot ask for
        s.reset()
        st.id = s.moveRelative(TURN, move)
        st.moving = st.id > 0
        st.fault = !st.moving
        st.busy = 0
      } else {
        station = (station + 1) % n
        startMove(st, s, (station / n) * TURN, { ...move, direction: 'positive' })
      }
    }
    clamp = P.clampTag ? ctx.readTag(P.clampTag) : P.clampOn === true
    ctx.grips.clamp = clamp
    if (P.stationTag) ctx.writeNumber(P.stationTag, station)
    finishServo(ctx, st, s, s.position / D2R)
  },
})
