// Servo Rotary Table: a round table turned by a servo motor through a gearhead under it. The origin is on the floor
// under the centre. Loads ride on it by friction or held by its clamp.
//
// By default each Execute turns it one station on. It can also take an angle in degrees or a setpoint streamed every
// scan (_shared/servoDevice.js). Positive is counter-clockwise seen from above.
//
// This is the part's source. `npm run build-parts` writes behavior.ts and rig.json.

import { drawMotor, finishServo, followServo, MIRROR_MODE, mirrorServo, powerServo, servoMaterials, servoParts, servoState, servoTags, startMove } from '../_shared/servoDevice.js'

const TURN = +(2 * Math.PI).toFixed(8)
const D2R = Math.PI / 180
const DISC = 0.03
const HOUSING = 0.07 // the bearing housing under the disc

const st = servoState()
let station = 0
let clamp = false

const wrap = (rad) => ((rad % TURN) + TURN) % TURN

definePart({
  manifest: {
    id: 'oip.rotary-table',
    name: 'Servo Rotary Table',
    category: 'Equipment',
    materials: servoMaterials(),
  },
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
      desc: 'How the program drives the table. Index: each Execute turns it one station on. Target: write an angle and pulse Execute; it goes the short way round. Follow setpoints: hold Execute and stream the angle every scan. Show a real axis: the table stands where an axis on a PLC stands.',
      options: [
        { value: 'index', label: 'Index one station (table plans the move)' },
        { value: 'position', label: 'Move to an angle (table plans the move)' },
        { value: 'follow', label: 'Follow PLC setpoints (PLC plans the motion)' },
        MIRROR_MODE,
      ],
    },
    ...servoTags({ modes: ['index', 'position', 'follow'], unit: '°', per: 360, each: 'turn', target: 'The angle to turn to, in degrees. An angle past a full turn counts round again.' }),
    stationTag: { type: 'tag', dir: 'out', stType: 'INT', default: '', label: 'Station tag', group: 'Comms', visibleWhen: { param: 'mode', is: 'index' }, desc: 'Which station the table is at or turning to, counting from 0.' },
    clampTag: { type: 'tag', dir: 'in', stType: 'BOOL', default: '', label: 'Clamp tag', group: 'Comms', desc: 'Hold or release what stands on the table, for as long as it is true.' },
    servoSetup: { type: 'string', default: '', hidden: true, label: 'Motor and drive' },
  },
  rig(p) {
    return {
      links: [
        { name: 'base', hidden: true, shape: { kind: 'box', size: [p.diameter * 0.6, p.height - DISC - 0.005, p.diameter * 0.6] }, offset: [0, (p.height - DISC - 0.005) / 2, 0] },
        { name: 'disc', shape: { kind: 'frame' }, offset: [0, p.height, 0] },
        { name: 'discPlate', parent: 'disc', hidden: true, shape: { kind: 'cylinder', radius: p.diameter / 2, height: DISC }, offset: [0, -DISC / 2, 0] },
        {
          name: 'clamp', parent: 'disc', shape: { kind: 'frame' }, offset: [0, 0, 0],
          grip: { zone: { size: [0.8, 0.6, 0.8], offset: [0, 0.3, 0], sizeParams: [{ axis: 0, param: 'diameter' }, { axis: 2, param: 'diameter' }] } },
        },
      ],
      joints: [{ name: 'turn', link: 'disc', type: 'revolute', axis: [0, 1, 0], min: 0, max: TURN, servo: { maxVelocity: 31.5, maxAccel: 126, modulo: TURN } }],
      bounds: { length: p.diameter, width: p.diameter, top: p.height },
    }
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
    if (P.mode === 'mirror') mirrorServo(ctx, st, s, { unit: TURN, turn: TURN })
    else if (P.mode === 'follow') followServo(ctx, st, s, wrap(ctx.readNumber(P.targetTag) * D2R))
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
