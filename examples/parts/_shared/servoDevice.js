// One SERVO AXIS under PLC control, shared by the linear axis, the electric cylinder and the rotary table: the signals
// it has in common with the gantry, the handshake, and the servo motor they are drawn with.
// scripts/build-parts.mjs joins this module into each part's behavior.ts, so every shipped part stands alone.
//
// Three ways of moving live here; a part adds its own and hands over the target it picked:
//  - a MOVE: a rising Execute sends the axis to a target, Done reads true while it is idle.
//  - FOLLOW: while Execute is held the axis tracks the target tag every scan, as a drive follows a motion controller
//    (an MC_MoveAbsolute on the program's own AXIS_REF).
//  - MIRROR: the axis stands where an axis of a controller outside the app stands, and commands nothing.

import { axisReading, mirrorAxis, mirrorState } from './axisMirror.js'

// A move reports busy for at least this long, so a program sees Done drop even for a move of no length.
export const MIN_BUSY = 0.1

// The option of the Mode param that mirrors an axis, and the fields it needs. `o.per` is how many of the axis's units make
// one `o.each`, as most controllers are set up.
export const MIRROR_MODE = { value: 'mirror', label: 'Show a real axis (its PLC gives the position)' }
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
export function servoTags(o) {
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

export function servoState() {
  return { moving: false, busy: 0, fault: false, id: 0, followed: NaN, mirror: mirrorState() }
}

// Power the drive from the Enable tag. Returns false while it is off, which abandons a move.
export function powerServo(ctx, st, s) {
  const on = !ctx.tagDriven(ctx.params.enableTag) || ctx.readTag(ctx.params.enableTag)
  s.power(on)
  if (!on) st.moving = false
  return on
}

export function startMove(st, s, target, move) {
  s.reset() // a fault clears on the next move (refused while the axis still brakes)
  st.id = s.moveAbsolute(target, move)
  st.moving = st.id > 0
  st.fault = !st.moving
  st.busy = 0
}

// Follow mode, one tick: `target` is this scan's setpoint in the joint's unit.
export function followServo(ctx, st, s, target) {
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
export function mirrorServo(ctx, st, s, o) {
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
export function finishServo(ctx, st, s, actual) {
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

// The look: bare aluminium, a dark motor, ground steel, and a pale tooling plate.
export function servoMaterials() {
  return [
    { id: 'alu', color: [0.52, 0.54, 0.56], metalness: 0.35, roughness: 0.45 },
    { id: 'dark', color: [0.022, 0.024, 0.028], metalness: 0.2, roughness: 0.55 },
    { id: 'steel', color: [0.62, 0.63, 0.65], metalness: 0.7, roughness: 0.28 },
    { id: 'plate', color: [0.74, 0.76, 0.78], metalness: 0.25, roughness: 0.5 },
  ]
}

// A servo motor whose shaft end is at `at`, its body running from there along `axis` ('x', 'y' or 'z') in direction
// `dir`. `gear` is the length of a planetary gearhead in front of it, 0 for none. Pushes onto the material lists.
export function drawMotor(g, out, at, axis, dir, size, length, gear) {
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

export function servoParts(g, out, link) {
  return Object.keys(out).filter((id) => out[id].length).map((id) => ({ desc: g.merge.apply(g, out[id]), material: id, ...(link ? { link } : {}) }))
}
