// Electric Cylinder: a servo motor and a spindle in one body, pushing a plate on a rod. The origin is on the floor under
// the body's front face; the rod runs out along +X from 0 to `stroke`. Only the rod and the plate touch a load.
//
// By default one BOOL extends and retracts it, like an air cylinder, with a signal at each end. It can also take a
// target in metres or a setpoint streamed every scan (_shared/servoDevice.js).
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

// ---- from examples/parts/_shared/servoDevice.js ----
// A move reports busy for at least this long, so a program sees Done drop even for a move of no length.
const MIN_BUSY = 0.1

// The option of the Mode param that mirrors an axis, and the fields it needs. `o.per` is how many of the axis's units make
// one `o.each`, as most controllers are set up.
const MIRROR_MODE = { value: 'mirror', label: 'Show a real axis (its PLC gives the position)' }
const mirrored = { visibleWhen: { param: 'mode', is: 'mirror' } }
function mirrorParams(o) {
  return {
    axisTag: { type: 'tag', dir: 'in', stType: 'REAL', holdOnLoss: true, default: '', label: 'Axis position tag', group: 'Comms', ...mirrored, desc: 'Where the axis stands, by its name on the PLC. The part only reads it and never commands the axis. It waits until the PLC answers, and stays where it is when the PLC goes away.' },
    axisScale: { type: 'number', default: o.per, min: -1e7, max: 1e7, step: 1, label: `Axis units per ${o.each}`, group: 'Comms', ...mirrored, desc: `How far the axis's own position counts for one ${o.each}. A negative number is an axis that counts the other way.` },
    axisZero: { type: 'number', default: 0, min: -1e7, max: 1e7, step: 1, label: 'Axis position at zero', group: 'Comms', ...mirrored, desc: `What the axis's own position reads when the part is at 0.` },
  }
}

// The signals every one of these parts has. `o.modes` are the modes that command the axis, and the rest of `o` gives
// the unit of the position tags and the words for it.
function servoTags(o) {
  const commanded = { visibleWhen: { param: 'mode', is: o.modes } }
  return {
    enableTag: { type: 'tag', dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: 'Enable tag', group: 'Comms', ...commanded, desc: 'Powers the drive. Drop it and the axis stops where it is and abandons its move. Until a program drives it, or with it empty, the drive is always on.' },
    targetTag: { type: 'tag', dir: 'in', stType: 'REAL', default: '', label: 'Target tag', unit: o.unit, group: 'Comms', visibleWhen: { param: 'mode', is: ['position', 'follow'] }, desc: o.target },
    executeTag: { type: 'tag', dir: 'in', stType: 'BOOL', default: '', label: 'Execute tag', group: 'Comms', visibleWhen: { param: 'mode', is: o.executeWhen || o.modes }, desc: 'A false-to-true edge starts a move, so drop it and raise it again for each one. In follow mode, hold it true for as long as the axis should track the target.' },
    doneTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Done tag', group: 'Comms', desc: 'True while the axis is idle and ready for the next move. In follow mode, and showing a real axis: true while it sits on the position it was given.' },
    faultTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Fault tag', group: 'Comms', desc: 'True when the last move was refused (the drive not enabled) or ended at the end of the travel. The next move clears it. Showing a real axis: true while that axis stands past the end of this one.' },
    actualTag: { type: 'tag', dir: 'out', stType: 'REAL', default: '', label: 'Actual position tag', unit: o.unit, group: 'Comms', desc: 'Where the axis is now, every scan, in the same unit as the target.' },
    ...mirrorParams(o),
  }
}

function servoState() {
  return { moving: false, busy: 0, fault: false, id: 0, followed: NaN, mirror: mirrorState() }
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

// Mirror mode, one tick. `unit` is one of the axis's `each` in the joint's unit, `min` and `max` the joint's ends, or
// `turn` what it wraps at.
function mirrorServo(ctx, st, s, o) {
  const P = ctx.params
  st.moving = false
  s.power(true) // whether the real drive is on shows in its position
  const read = axisReading(ctx, P.axisTag, P.axisScale, P.axisZero)
  const at = mirrorAxis(st.mirror, read === null ? null : read * o.unit, o.turn || 0, ctx.dt)
  if (at === null) return
  st.fault = !o.turn && (at < o.min - 1e-6 || at > o.max + 1e-6)
  st.followed = o.turn ? ((at % o.turn) + o.turn) % o.turn : ctx.clamp(at, o.min, o.max)
  s.follow(st.followed)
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
  const done = P.mode === 'follow' || P.mode === 'mirror' ? Math.abs(s.position - st.followed) <= 1e-6 : !st.moving
  if (P.doneTag) ctx.writeTag(P.doneTag, done)
  if (P.faultTag) ctx.writeTag(P.faultTag, st.fault)
  if (P.actualTag) ctx.writeNumber(P.actualTag, actual)
}

function servoParts(g, out, link) {
  return Object.keys(out).filter((id) => out[id].length).map((id) => ({ desc: g.merge.apply(g, out[id]), material: id, ...(link ? { link } : {}) }))
}

const BACK = 0.16 // body length past the stroke: the motor and its bearings
const NOSE = 0.038 // the rod that shows when it is retracted
const PLATE = 0.02
const ROD_R = 0.012
const ROD_IN = 0.05 // rod left inside the body at full stroke
const AT_END = 0.0005 // how near an end of the stroke counts as there

const st = servoState()
let extended = null // runtime state: the 'extended' param, a Use, or the extend tag
let lastExtended
let sent = null // the end the axis was last sent to

definePart({
  interactive: true,
  useParam: 'extended',
  servos: ['rod'],
  params: {
    stroke: { type: 'number', default: 0.15, min: 0.02, max: 1.5, step: 0.01, label: 'Stroke (m)', desc: 'How far the rod comes out. The body grows with it.' },
    flange: { type: 'number', default: 0.058, min: 0.04, max: 0.12, step: 0.001, label: 'Body size (m)', desc: 'Width and height of the square body.' },
    height: { type: 'number', default: 0.9, min: 0.06, max: 3, step: 0.01, label: 'Rod height (m)', desc: 'Centre of the rod above the floor. Set it at about half the height of the load it pushes.' },
    plateWidth: { type: 'number', default: 0.2, min: 0.06, max: 1.5, step: 0.01, label: 'Plate width (m)', desc: 'Width of the plate on the end of the rod.' },
    plateHeight: { type: 'number', default: 0.1, min: 0.04, max: 1, step: 0.01, label: 'Plate height (m)', desc: 'Height of the plate on the end of the rod. Keep its lower edge clear of the surface the load slides on.' },
    extended: { type: 'boolean', default: false, label: 'Extended', group: 'Start state', desc: 'Send the rod out. Use changes it by hand. While a program drives the extend tag, the program owns it.' },
    movingMass: { type: 'number', default: 10, min: 0.1, max: 2000, step: 0.1, label: 'Moving mass (kg)', group: 'Motion', desc: 'Plate, fixture and heaviest load together. It is used to size the cylinder, and does not change how it moves.' },
    speed: { type: 'number', default: 0.25, min: 0.01, max: 2, step: 0.01, label: 'Speed (m/s)', group: 'Motion', desc: 'Top speed of a move. In follow mode the program\'s setpoints set the speed.' },
    accel: { type: 'number', default: 2, min: 0.1, max: 20, step: 0.1, label: 'Acceleration (m/s²)', group: 'Motion', desc: 'How hard the rod speeds up and brakes. A load it pushes runs on when it brakes hard.' },
    mode: {
      type: 'enum', default: 'extend', label: 'Mode', group: 'Comms',
      desc: 'How the program drives the cylinder. Extend and retract: one signal, like an air cylinder. Target: write a position and pulse Execute. Follow setpoints: hold Execute and stream the position every scan. Show a real axis: the rod stands where an axis on a PLC stands.',
      options: [
        { value: 'extend', label: 'Extend and retract (one signal)' },
        { value: 'position', label: 'Move to a target (cylinder plans the move)' },
        { value: 'follow', label: 'Follow PLC setpoints (PLC plans the motion)' },
        MIRROR_MODE,
      ],
    },
    extendTag: { type: 'tag', dir: 'in', stType: 'BOOL', autoWhenDriven: true, default: '', label: 'Extend tag', group: 'Comms', visibleWhen: { param: 'mode', is: 'extend' }, desc: 'True sends the rod out, false brings it back.' },
    ...servoTags({ modes: ['extend', 'position', 'follow'], unit: 'm', per: 1000, each: 'metre', executeWhen: ['position', 'follow'], target: 'How far out to send the rod, in metres. A move past the stroke stops at its end and raises Fault. In follow mode the rod waits at the end instead.' }),
    extendedTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Extended tag', group: 'Comms', desc: 'True while the rod is fully out.' },
    retractedTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Retracted tag', group: 'Comms', desc: 'True while the rod is fully in.' },
    servoSetup: { type: 'string', default: '', hidden: true, label: 'Motor and drive' },
  },
  geometry(g, p) {
    const body = p.stroke + BACK, f = p.flange, y = p.height
    const still = { alu: [], dark: [], steel: [] }, moving = { steel: [], plate: [], dark: [] }
    const motor = BACK - 0.03
    still.alu.push(g.bevelBox([0.02, f, f], [-0.01, y, 0], 0.002)) // front flange
    still.alu.push(g.bevelBox([body - motor - 0.022, f * 0.94, f * 0.94], [-(body - motor + 0.018) / 2, y, 0], 0.003)) // spindle tube
    still.dark.push(g.bevelBox([motor - 0.002, f * 0.98, f * 0.98], [-body + motor / 2, y, 0], 0.004)) // motor
    still.steel.push(g.bevelBox([0.028, 0.032, 0.026], [-body + 0.04, y + f * 0.49 + 0.014, 0], 0.005)) // connector
    still.steel.push(g.lathe([[ROD_R + 0.001, 0], [ROD_R + 0.008, 0], [ROD_R + 0.008, 0.008], [ROD_R + 0.001, 0.008]], { axis: 'x', center: [0, y, 0], segments: 20 })) // rod seal
    for (const sy of [-1, 1]) for (const sz of [-1, 1]) still.dark.push(g.lathe([[0, -0.001], [0.0045, -0.001], [0.0045, 0.004], [0, 0.004]], { axis: 'x', center: [0, y + sy * f * 0.38, sz * f * 0.38], segments: 6, smooth: false }))
    // a saddle under the body, and a post to the floor when there is room for one
    const under = y - f / 2
    if (under > 0.03) {
      still.alu.push(g.bevelBox([0.1, 0.012, f + 0.03], [-0.08, under - 0.005, 0], 0.002))
      if (under > 0.05) {
        still.alu.push(g.bevelBox([0.07, under - 0.02, 0.07], [-0.08, (under - 0.002) / 2, 0], 0.003))
        still.dark.push(g.bevelBox([0.16, 0.012, 0.16], [-0.08, 0.006, 0], 0.002))
      }
    }
    const rod = p.stroke + NOSE + ROD_IN
    moving.steel.push(g.lathe([[0, NOSE - rod], [ROD_R, NOSE - rod], [ROD_R, NOSE + 0.001], [0, NOSE + 0.001]], { axis: 'x', segments: 24 }))
    moving.dark.push(g.lathe([[0, NOSE - 0.014], [0.019, NOSE - 0.014], [0.019, NOSE - 0.003], [0, NOSE - 0.003]], { axis: 'x', segments: 6, smooth: false }))
    moving.plate.push(g.bevelBox([PLATE, p.plateHeight, p.plateWidth], [NOSE + PLATE / 2, 0, 0], 0.003))
    return [...servoParts(g, still), ...servoParts(g, moving, 'rod')]
  },
  step(ctx) {
    const P = ctx.params, s = ctx.servos.rod
    const on = powerServo(ctx, st, s)
    const move = { velocity: P.speed, accel: P.accel }
    if (P.mode === 'extend') {
      if (P.extended !== lastExtended) { extended = P.extended; lastExtended = P.extended }
      if (ctx.used()) extended = !extended
      if (ctx.tagDriven(P.extendTag)) extended = ctx.readTag(P.extendTag)
      ctx.report('extended', extended)
      const end = extended ? P.stroke : 0
      if (!on) sent = null // it moves again once the drive is back
      else if (end !== sent && (end !== s.position || sent !== null)) {
        startMove(st, s, end, move)
        sent = end
      }
    } else {
      sent = null
      if (P.mode === 'mirror') mirrorServo(ctx, st, s, { unit: 1, min: 0, max: P.stroke })
      else if (P.mode === 'follow') followServo(ctx, st, s, ctx.readNumber(P.targetTag))
      else if (ctx.rising(P.executeTag) && !st.moving) startMove(st, s, ctx.readNumber(P.targetTag), move)
    }
    if (P.extendedTag) ctx.writeTag(P.extendedTag, s.position >= P.stroke - AT_END)
    if (P.retractedTag) ctx.writeTag(P.retractedTag, s.position <= AT_END)
    finishServo(ctx, st, s, s.position)
  },
})
