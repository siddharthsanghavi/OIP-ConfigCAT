// Linear Servo Axis: a table on a guide rail, moved by one servo. The origin is on the floor under the middle of the
// beam; the table runs along +X from 0 to `travel`, and loads ride on it by friction or held by its clamp.
//
// 'mode' picks who decides where it goes: a row of the taught positions, a target in metres, or a setpoint streamed
// every scan (_shared/servoDevice.js has the handshake). `drive` changes what is drawn: a linear motor's magnet way
// between the rails, or a belt with a servo motor and gearhead at the end.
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

const r8 = (n) => +n.toFixed(8)
const BEAM_H = 0.08
const BEAM_W = 0.16
const RISE = 0.03 // the guide blocks between the beam and the table
const PLATE = 0.02
const STACK = r8(BEAM_H + RISE + PLATE) // beam underside to table top
const END = 0.06 // beam past the table at each end of the travel
const LEG_IN = 0.1 // leg centre from the beam's end
const DEFAULT_POSITIONS = [[0], [0.5], [1]]

const st = servoState()
let clamp = false

definePart({
  servos: ['x'],
  grippers: ['clamp'],
  params: {
    travel: { type: 'number', default: 1, min: 0.1, max: 10, step: 0.05, label: 'Travel (m)', desc: 'How far the table can move. The beam is as long as the travel and the table together.' },
    tableLength: { type: 'number', default: 0.3, min: 0.1, max: 1.5, step: 0.05, label: 'Table length (m)', desc: 'Size of the moving table along the axis.' },
    tableWidth: { type: 'number', default: 0.3, min: 0.1, max: 1.5, step: 0.05, label: 'Table width (m)', desc: 'Size of the moving table across the axis.' },
    height: { type: 'number', default: 0.8, min: 0.15, max: 3, step: 0.01, label: 'Table height (m)', desc: 'Top of the table above the floor. Set it level with the conveyor or table the axis hands loads to.' },
    drive: {
      type: 'enum', default: 'linear', label: 'Drive', group: 'Motion',
      desc: 'What moves the table. It changes how the axis is drawn, and which motors can be chosen for it.',
      options: [
        { value: 'linear', label: 'Linear motor' },
        { value: 'belt', label: 'Servo motor and belt' },
      ],
    },
    feed: { type: 'number', default: 0.2, min: 0.01, max: 1, step: 0.01, label: 'Belt travel per pulley turn (m)', group: 'Motion', visibleWhen: { param: 'drive', is: 'belt' }, desc: 'The pulley\'s circumference. It is used to size the motor, and does not change how the axis moves.' },
    movingMass: { type: 'number', default: 10, min: 0.1, max: 2000, step: 0.1, label: 'Moving mass (kg)', group: 'Motion', desc: 'Table, fixture and heaviest load together. It is used to size the motor, and does not change how the axis moves.' },
    speed: { type: 'number', default: 1, min: 0.01, max: 12, step: 0.01, label: 'Speed (m/s)', group: 'Motion', desc: 'Top speed of a move. In follow mode the program\'s setpoints set the speed.' },
    accel: { type: 'number', default: 3, min: 0.1, max: 100, step: 0.1, label: 'Acceleration (m/s²)', group: 'Motion', desc: 'How hard the axis speeds up and brakes. A load that is not clamped slides when this is more than friction can hold.' },
    clampOn: { type: 'boolean', default: false, label: 'Clamp closed', group: 'Start state', desc: 'Hold what stands on the table. A clamp tag takes over once one is named.' },
    mode: {
      type: 'enum', default: 'positions', label: 'Mode', group: 'Comms',
      desc: 'How the program drives the axis. Taught positions: set the command tag to a row and pulse Execute. Target: write a position and pulse Execute. Follow setpoints: hold Execute and stream the position every scan, for a program that runs its own motion control.',
      options: [
        { value: 'positions', label: 'Taught positions (axis plans the move)' },
        { value: 'position', label: 'Move to a target (axis plans the move)' },
        { value: 'follow', label: 'Follow PLC setpoints (PLC plans the motion)' },
      ],
    },
    commandTag: { type: 'tag', dir: 'in', stType: 'INT', default: '', label: 'Command tag (row of the positions)', group: 'Comms', visibleWhen: { param: 'mode', is: 'positions' }, desc: 'Which row of the positions to move to, counting from 0. Set it before pulsing Execute. A row that does not exist is ignored.' },
    ...servoTags({ unit: 'm', target: 'Where to move, in metres from the start of the travel. A move past the travel stops at its end and raises Fault. In follow mode the axis waits at the end instead.' }),
    clampTag: { type: 'tag', dir: 'in', stType: 'BOOL', default: '', label: 'Clamp tag', group: 'Comms', desc: 'Hold or release what stands on the table, for as long as it is true.' },
    positions: { type: 'numberList', columns: ['x m'], arity: 1, default: DEFAULT_POSITIONS, visibleWhen: { param: 'mode', is: 'positions' }, label: 'Positions', group: 'Motion', desc: 'Taught positions in metres from the start of the travel, one a row. A row past the travel stops at its end.' },
    servoSetup: { type: 'string', default: '', hidden: true, label: 'Motor and drive' },
  },
  geometry(g, p) {
    const length = p.travel + p.tableLength + 2 * END
    const y0 = p.height - STACK, top = y0 + BEAM_H
    const still = { alu: [], dark: [], steel: [] }, moving = { plate: [], dark: [], steel: [] }
    still.alu.push(g.bevelBox([length - 0.02, BEAM_H, BEAM_W], [0, y0 + BEAM_H / 2, 0], 0.004))
    for (const s of [-1, 1]) {
      still.dark.push(g.bevelBox([0.01, BEAM_H + 0.004, BEAM_W + 0.004], [s * (length / 2 - 0.005), y0 + BEAM_H / 2, 0], 0.002))
      still.steel.push(g.bevelBox([length - 0.04, 0.014, 0.016], [0, top + 0.006, s * 0.058], 0.002)) // guide rail
      still.dark.push(g.box([length - 0.03, 0.012, 0.004], [0, y0 + 0.05, s * (BEAM_W / 2 + 0.0005)])) // the profile's slot
      if (y0 > 0.03) {
        still.alu.push(g.bevelBox([0.08, y0 + 0.002, BEAM_W - 0.02], [s * (length / 2 - LEG_IN), y0 / 2 + 0.001, 0], 0.003))
        still.dark.push(g.bevelBox([0.14, 0.012, BEAM_W + 0.06], [s * (length / 2 - LEG_IN), 0.006, 0], 0.002))
      }
      still.dark.push(g.bevelBox([0.02, 0.02, 0.1], [s * (length / 2 - 0.02), top + 0.01, 0], 0.003)) // end buffer
    }
    if (p.drive === 'belt') {
      still.dark.push(g.box([length - 0.05, 0.006, 0.05], [0, top + 0.003, 0]))
      drawMotor(g, still, [length / 2 - 0.06, y0 + BEAM_H / 2, BEAM_W / 2], 'z', 1, 0.078, 0.14, 0.07)
    } else {
      // the magnet plates, laid end to end, and the coil unit the table carries over them
      const n = Math.max(1, Math.min(60, Math.round((length - 0.06) / 0.144)))
      const pitch = (length - 0.06) / n
      for (let i = 0; i < n; i++) still.steel.push(g.bevelBox([pitch - 0.002, 0.007, 0.07], [(i - (n - 1) / 2) * pitch, top + 0.0025, 0], 0.001))
      moving.dark.push(g.bevelBox([Math.max(0.06, p.tableLength - 0.06), 0.02, 0.074], [0, -PLATE - 0.0095, 0], 0.003))
    }
    moving.plate.push(g.bevelBox([p.tableLength, PLATE, p.tableWidth], [0, -PLATE / 2, 0], 0.002))
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) moving.steel.push(g.bevelBox([0.05, 0.022, 0.034], [sx * Math.max(0.026, p.tableLength / 2 - 0.035), -PLATE - 0.0105, sz * 0.058], 0.003))
    return [...servoParts(g, still), ...servoParts(g, moving, 'carriage')]
  },
  init(ctx) {
    clamp = ctx.params.clampOn === true
  },
  step(ctx) {
    const P = ctx.params, s = ctx.servos.x
    powerServo(ctx, st, s)
    if (P.mode === 'follow') followServo(ctx, st, s, ctx.readNumber(P.targetTag))
    else if (ctx.rising(P.executeTag) && !st.moving) {
      let target = null
      if (P.mode === 'position') target = ctx.readNumber(P.targetTag)
      else {
        const row = P.positions[Math.round(ctx.readNumber(P.commandTag))]
        if (row) target = ctx.clamp(row[0], 0, P.travel)
      }
      if (target !== null) startMove(st, s, target, { velocity: P.speed, accel: P.accel })
    }
    clamp = P.clampTag ? ctx.readTag(P.clampTag) : P.clampOn === true
    ctx.grips.clamp = clamp
    finishServo(ctx, st, s, s.position)
  },
})
