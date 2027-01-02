// Linear Servo Axis: a table on a guide rail, moved by one servo. The origin is on the floor under the middle of the
// beam; the table runs along +X from 0 to `travel`, and loads ride on it by friction or held by its clamp.
//
// 'mode' picks who decides where it goes: a row of the taught positions, a target in metres, or a setpoint streamed
// every scan (_shared/servoDevice.js has the handshake). `drive` changes what is drawn: a linear motor's magnet way
// between the rails, or a belt with a servo motor and gearhead at the end.
//
// This is the part's source. `npm run build-parts` writes behavior.ts and rig.json.

import { drawMotor, finishServo, followServo, MIRROR_MODE, mirrorServo, powerServo, servoMaterials, servoParts, servoState, servoTags, startMove } from '../_shared/servoDevice.js'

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
  manifest: {
    id: 'oip.linear-axis',
    name: 'Linear Servo Axis',
    category: 'Equipment',
    materials: servoMaterials(),
  },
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
      desc: 'How the program drives the axis. Taught positions: set the command tag to a row and pulse Execute. Target: write a position and pulse Execute. Follow setpoints: hold Execute and stream the position every scan, for a program that runs its own motion control. Show a real axis: the table stands where an axis on a PLC stands.',
      options: [
        { value: 'positions', label: 'Taught positions (axis plans the move)' },
        { value: 'position', label: 'Move to a target (axis plans the move)' },
        { value: 'follow', label: 'Follow PLC setpoints (PLC plans the motion)' },
        MIRROR_MODE,
      ],
    },
    commandTag: { type: 'tag', dir: 'in', stType: 'INT', default: '', label: 'Command tag (row of the positions)', group: 'Comms', visibleWhen: { param: 'mode', is: 'positions' }, desc: 'Which row of the positions to move to, counting from 0. Set it before pulsing Execute. A row that does not exist is ignored.' },
    ...servoTags({ modes: ['positions', 'position', 'follow'], unit: 'm', per: 1000, each: 'metre', target: 'Where to move, in metres from the start of the travel. A move past the travel stops at its end and raises Fault. In follow mode the axis waits at the end instead.' }),
    clampTag: { type: 'tag', dir: 'in', stType: 'BOOL', default: '', label: 'Clamp tag', group: 'Comms', desc: 'Hold or release what stands on the table, for as long as it is true.' },
    positions: { type: 'numberList', columns: ['x m'], arity: 1, default: DEFAULT_POSITIONS, visibleWhen: { param: 'mode', is: 'positions' }, label: 'Positions', group: 'Motion', desc: 'Taught positions in metres from the start of the travel, one a row. A row past the travel stops at its end.' },
    servoSetup: { type: 'string', default: '', hidden: true, label: 'Motor and drive' },
  },
  rig(p) {
    const length = p.travel + p.tableLength + 2 * END
    const legH = p.height - STACK
    const leg = (name, side) => ({ name, shape: { kind: 'box', size: [0.08, legH, BEAM_W] }, offset: [side * (length / 2 - LEG_IN), legH / 2, 0], hidden: true })
    return {
      links: [
        { name: 'beam', hidden: true, shape: { kind: 'box', size: [length, BEAM_H, BEAM_W] }, offset: [0, legH + BEAM_H / 2, 0] },
        leg('legA', -1),
        leg('legB', 1),
        { name: 'carriage', shape: { kind: 'frame' }, offset: [-p.travel / 2, p.height, 0] },
        { name: 'table', parent: 'carriage', hidden: true, shape: { kind: 'box', size: [p.tableLength, PLATE, p.tableWidth] }, offset: [0, -PLATE / 2, 0] },
        {
          name: 'clamp', parent: 'carriage', shape: { kind: 'frame' }, offset: [0, 0, 0],
          grip: { zone: { size: [0.3, 0.6, 0.3], offset: [0, 0.3, 0], sizeParams: [{ axis: 0, param: 'tableLength' }, { axis: 2, param: 'tableWidth' }] } },
        },
      ],
      joints: [{ name: 'x', link: 'carriage', type: 'prismatic', axis: [1, 0, 0], min: 0, max: 10, maxParam: { param: 'travel' }, servo: { maxVelocity: 12, maxAccel: 100 } }],
      bounds: { length, width: p.tableWidth, top: p.height },
    }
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
    if (P.mode === 'mirror') mirrorServo(ctx, st, s, { unit: 1, min: 0, max: P.travel })
    else if (P.mode === 'follow') followServo(ctx, st, s, ctx.readNumber(P.targetTag))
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
