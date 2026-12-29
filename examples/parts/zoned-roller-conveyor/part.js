// Zoned Roller Conveyor - a bed of motor-driven rollers in four zones, run by one four-channel drive card or two
// two-channel ones. Each zone has a motor roller, which turns the zone's other rollers through bands, and a photo-eye at
// its discharge end. A zone is a conveying deck of its own, so each runs and stops alone (ctx.setSurfaceSpeed with a
// speed a deck).
//
// Who decides which zones run is the 'control' param:
//   zones  the card's own zero-pressure accumulation, from the four eyes. The program only gates and releases it.
//   plc    the card is input and output only: the program reads each eye and runs each zone.
//
// This is the part's source. `npm run build-parts` writes behavior.ts (this script as the app ships it, with the
// _shared/ modules it imports joined in and `manifest` / `rig()` left out) and rig.json (the manifest, with the
// rig compiled from rig()).

import { FPM_MS, METRIC_ONLY, reportSpeed, speedFpmTagParam, speedUnitParams } from '../_shared/conveyorUnits.js'
import { frictionParam } from '../_shared/conveyorFriction.js'
import { rollerBandMaterial, rollerBed } from '../_shared/rollerBed.js'
import { frameHeightParam } from '../_shared/rollerFrame.js'
import { guardHeightParam } from '../_shared/guardHeight.js'

const N = 4 //               zones
const R = 0.025, PITCH = 0.075 // a 50 mm roller, and the roller spacing
const WALL = 0.01 //         side frame thickness; the numbers down to LIP_T are the Roller Conveyor's, so the two butt flush
const FLW = 0.02 //          frame flange width
const FLT = 0.005 //         frame flange thickness
const RAIL_TOP = -0.005 //   rail top, just under the roller tops at y = 0
const GUARD_T = 0.005 //     guard thickness
const LIP_W = 0.02 //        guard top return
const LIP_T = 0.005
const EYE_Y = 0.04 //        beam height over the roller tops, low so a tote or a thin carton is seen
const EYE_BACK = 0.15 //     each eye's distance back from its zone's end: room for a load to stop in after it is seen

const v = [0, 0, 0, 0] //    what each zone's motor is doing (m/s): its command, through the ramp
const transit = [0, 0, 0, 0] // singulated release: seconds left for the load that left zone i's eye to reach the next eye
const lastEye = [false, false, false, false]
let started = false

const zoneTag = (n, dir, label, desc, more) => ({ type: 'tag', dir, stType: 'BOOL', default: '', label: `Zone ${n} ${label}`, group: 'Zones', desc, ...more })
const eyeTag = (n) => zoneTag(n, 'out', 'eye tag', 'True while this zone\'s photo-eye sees a load. Zone 1 is the infeed and zone 4 the discharge.')
const zoneRunTag = (n) => zoneTag(n, 'in', 'run tag', 'Runs this zone\'s motor roller while the program holds it true. With PLC control, a zone whose tag no program drives stands still.', { visibleWhen: { param: 'control', is: 'plc' } })

definePart({
  manifest: {
    id: 'oip.zoned-roller-conveyor',
    name: 'Zoned Roller Conveyor',
    category: 'Equipment',
    conveyor: { bed: 'straight', surface: 'roller', speedParam: 'speed', frictionParam: 'friction' },
    materials: [
      rollerBandMaterial('band'),
      { id: 'dark', color: [0.011, 0.012, 0.014], metalness: 0.1, roughness: 0.6 }, // eyes, the drive card, the motor cables
    ],
  },
  rig(p) {
    const zAt = (side, inset) => side * (p.width / 2 + inset)
    const wallY = RAIL_TOP - p.frameHeight / 2
    const GUARD_H = p.guardHeight
    const links = []
    // a hidden deck a zone, end to end: what cargo rides on. The rollers are geometry().
    for (let i = 0; i < N; i++) links.push({ name: `deck${i + 1}`, shape: { kind: 'box', size: [p.length / N, 0.04, p.width] }, offset: [(i - (N - 1) / 2) * (p.length / N), -0.02, 0], conveys: true, hidden: true })
    for (let i = 0; i < N; i++) links.push({ name: `eye${i + 1}`, shape: { kind: 'frame' }, offset: [(i + 1 - N / 2) * (p.length / N) - EYE_BACK, EYE_Y, -p.width / 2], beam: { range: 0.6, rangeParam: 'width', showParam: 'showBeam' } })
    return {
      links: links.concat([
        // where the rollers go: the pitch grid the host shares between butted beds, handed to geometry() as ctx.deltas
        { name: 'roller', shape: { kind: 'frame' }, offset: [0, -R, 0], array: { distribute: { axis: 0, spanParam: 'length', maxSpacing: PITCH, worldPhase: true } } },
        { name: 'wallL', shape: { kind: 'box', size: [p.length, p.frameHeight, WALL] }, offset: [0, wallY, zAt(-1, WALL / 2)], finish: 'frame', sideRail: 'left', bed: true },
        { name: 'wallR', shape: { kind: 'box', size: [p.length, p.frameHeight, WALL] }, offset: [0, wallY, zAt(1, WALL / 2)], finish: 'frame', sideRail: 'right', bed: true },
        // no collision: the flange top is level with the conveying plane, and would stop cargo squared against it
        { name: 'flangeL', shape: { kind: 'box', size: [p.length, FLT, WALL + FLW] }, offset: [0, RAIL_TOP + FLT / 2, zAt(-1, (WALL + FLW) / 2)], finish: 'frame', sideRail: 'left', bed: true, collision: 'none' },
        { name: 'flangeR', shape: { kind: 'box', size: [p.length, FLT, WALL + FLW] }, offset: [0, RAIL_TOP + FLT / 2, zAt(1, (WALL + FLW) / 2)], finish: 'frame', sideRail: 'right', bed: true, collision: 'none' },
        { name: 'guardL', shape: { kind: 'box', size: [p.length, GUARD_H + FLT, GUARD_T] }, offset: [0, (GUARD_H - FLT) / 2, zAt(-1, WALL + GUARD_T / 2)], finish: 'guard', sideGuard: 'left', showParam: 'leftGuard' },
        { name: 'guardR', shape: { kind: 'box', size: [p.length, GUARD_H + FLT, GUARD_T] }, offset: [0, (GUARD_H - FLT) / 2, zAt(1, WALL + GUARD_T / 2)], finish: 'guard', sideGuard: 'right', showParam: 'rightGuard' },
        { name: 'lipL', shape: { kind: 'box', size: [p.length, LIP_T, LIP_W] }, offset: [0, GUARD_H - LIP_T / 2, zAt(-1, WALL + GUARD_T + LIP_W / 2)], finish: 'guard', sideGuard: 'left', showParam: 'leftGuard', collision: 'none' },
        { name: 'lipR', shape: { kind: 'box', size: [p.length, LIP_T, LIP_W] }, offset: [0, GUARD_H - LIP_T / 2, zAt(1, WALL + GUARD_T + LIP_W / 2)], finish: 'guard', sideGuard: 'right', showParam: 'rightGuard', collision: 'none' },
        { name: 'legs', shape: { kind: 'leg', spanParam: 'length', widthParam: 'width', standParam: 'standHeight', frameDepth: p.frameHeight - RAIL_TOP }, offset: [0, -p.standHeight, 0] },
      ]),
      joints: [],
      bounds: { length: 3, width: 0.68, top: 0.25 },
    }
  },
  params: {
    length: { type: 'number', default: 3, min: 1.6, max: 12, step: 0.1, label: 'Length (m)', handle: { kind: 'face', axis: 'x' }, group: 'Size', desc: 'Bed length along travel, shared equally by the four zones. A zone has to be longer than the longest load plus the gap wanted between loads. For more zones, butt another bed to this one.' },
    width: { type: 'number', default: 0.6, min: 0.2, max: 1.5, step: 0.05, label: 'Width (m)', handle: { kind: 'face', axis: 'z' }, group: 'Size', desc: 'Bed width across travel, between the side frames.' },
    ...frameHeightParam('Size'),
    ...speedUnitParams(0.6),
    speed: { type: 'number', unit: 'm/s', ...METRIC_ONLY, default: 0.6, min: 0, max: 3, step: 0.05, label: 'Speed', desc: 'Surface speed of a running zone. It is held to the drive\'s own range, set under Drive.' },
    maxSpeed: { type: 'number', unit: 'm/s', default: 1, min: 0.05, max: 3, step: 0.01, label: 'Fastest speed', group: 'Drive', desc: 'The fastest the motor roller turns with the gearing it was ordered with. A higher command runs at this speed.' },
    minSpeed: { type: 'number', unit: 'm/s', default: 0.04, min: 0, max: 1, step: 0.01, label: 'Slowest speed', group: 'Drive', desc: 'The slowest the motor roller runs. A command below it, other than 0, runs at this speed.' },
    accel: { type: 'number', unit: 'm/s²', default: 4, min: 0.2, max: 15, step: 0.1, label: 'Acceleration', group: 'Drive', desc: 'How fast a zone gets up to speed and stops. A load runs on past its eye while the zone stops, by the speed squared over twice this figure.' },
    cards: { type: 'enum', default: 'one4', label: 'Drive cards', group: 'Drive', options: [{ value: 'one4', label: 'One, four channels' }, { value: 'two2', label: 'Two, two channels each' }], desc: 'The cards drawn under the left frame. Two-channel cards run two zones each. This is looks only: the zones run the same.' },
    driveSetup: { type: 'string', default: '', label: 'Drive setup', group: 'Drive', hidden: true, desc: 'Which rollers and cards the bed was set up with, by catalogue id. The app writes it, and the part does not read it.' },
    ...frictionParam(0.42),
    control: { type: 'enum', default: 'zones', label: 'Zone control', group: 'Zones', options: [{ value: 'zones', label: 'Drive card (zero pressure)' }, { value: 'plc', label: 'PLC runs each zone' }], desc: 'Who decides which zones run. Drive card: a zone holding a load stops while the zone ahead is full, so loads queue without touching. PLC: the program reads the eye tags and drives the run tags.' },
    release: { type: 'enum', default: 'train', label: 'Release', group: 'Zones', visibleWhen: { param: 'control', is: 'zones' }, options: [{ value: 'train', label: 'Train' }, { value: 'singulated', label: 'Singulated' }], desc: 'How a queue sets off. Train: every load starts when the one ahead starts. Singulated: a load waits until the one ahead has reached and left the next eye, which leaves a gap about a zone long.' },
    eye1Tag: eyeTag(1), eye2Tag: eyeTag(2), eye3Tag: eyeTag(3), eye4Tag: eyeTag(4),
    run1Tag: zoneRunTag(1), run2Tag: zoneRunTag(2), run3Tag: zoneRunTag(3), run4Tag: zoneRunTag(4),
    showBeam: { type: 'boolean', default: false, label: 'Show beams', group: 'Zones', desc: 'Draw each zone\'s photo-eye beam across the bed.' },
    leftGuard: { type: 'boolean', default: true, label: 'Left guard', group: 'Guards', desc: 'Guard wall down the left side, looking along travel. It is a real barrier: turned off, cargo can leave the bed sideways.' },
    rightGuard: { type: 'boolean', default: true, label: 'Right guard', group: 'Guards', desc: 'Guard wall down the right side, looking along travel. It is a real barrier: turned off, cargo can leave the bed sideways.' },
    ...guardHeightParam('Guards'),
    guardOpenings: { type: 'numberList', columns: ['start m', 'end m', 'side ±1/0'], arity: 3, default: [], label: 'Guard openings', group: 'Guards', desc: 'Gaps cut in the guard wall, measured along the bed from the tail. Side -1 is left, +1 is right, 0 cuts both. Press G with the bed selected to drag them in the viewport.' },
    standHeight: { type: 'number', default: 0.8, min: 0.1, max: 3, step: 0.01, rest: 'surfaceBelow', label: 'Stand height (m)', desc: 'Height of the roller tops above whatever is beneath, which sets the leg length. The host fills it in when the bed is dropped or snapped.' },
    speedTag: { type: 'tag', ...METRIC_ONLY, dir: 'in', stType: 'REAL', setpointFor: 'speed', default: '', label: 'Speed tag', group: 'Comms', desc: 'The program commands the speed of running zones here, replacing the Speed field. Once bound it takes over even if no program drives it, and an undriven tag reads 0.' },
    ...speedFpmTagParam('Comms'),
    runTag: { type: 'tag', dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: 'Run tag (zones may run while true)', group: 'Comms', desc: 'Start and stop for the whole bed. While a program holds it false every zone stands still, whichever control is set. Until a program drives it, the bed runs.' },
    releaseTag: { type: 'tag', dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: 'Release tag (discharge runs while true)', group: 'Comms', visibleWhen: { param: 'control', is: 'zones' }, desc: 'The discharge zone lets its load go only while the program holds this true. Until a program drives it, the discharge zone always releases.' },
    fullTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Full tag (infeed eye covered)', group: 'Comms', desc: 'True while the first zone\'s eye is covered: the last load has not cleared it, or the queue has backed up to it. To chain two beds, release the upstream one only while this is false.' },
    runningTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Running tag (any zone moving)', group: 'Comms', desc: 'True while at least one zone is moving.' },
  },
  geometry(g, p, ctx) {
    var L = p.length, W = p.width, zone = L / N, axle = W - 0.004
    // the host's grid, or a centred one when there is none (a headless call)
    var xs = []
    if (ctx && ctx.deltas && ctx.deltas.length) for (var d = 0; d < ctx.deltas.length; d++) xs.push(ctx.deltas[d][0])
    else for (var n = Math.floor((L - 2 * R) / PITCH) + 1, k = 0; k < n; k++) xs.push((k - (n - 1) / 2) * PITCH)
    var out = []
    // a bed a zone: the bands stop at the zone's ends, and its rollers turn at its own reported speed
    for (var i = 0; i < N; i++) {
      var rollers = []
      for (var j = 0; j < xs.length; j++) if (Math.max(0, Math.min(N - 1, Math.floor((xs[j] + L / 2) / zone))) === i) rollers.push({ x: xs[j], z: 0, yaw: 0, length: axle })
      out = out.concat(rollerBed(g, rollers, { radius: R, y: 0, link: 'roller', stub: { radius: R * 0.34, length: 0.045, protrude: 0.0095 }, bands: {}, fullAxle: axle, speed: 'zone' + (i + 1) }))
    }
    // the eyes and reflectors on the side frames, the drive card under the left frame, and a cable to each zone's motor
    var dark = [], box = function (x0, x1, y0, y1, z0, z1) { dark.push(g.bevelBox([x1 - x0, y1 - y0, z1 - z0], [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], 0.002)) }
    var side = -W / 2 - WALL, cardY = RAIL_TOP - Math.min(p.frameHeight, 0.17) * 0.55
    for (var e = 0; e < N; e++) {
      var x = (e + 1 - N / 2) * zone - EYE_BACK
      box(x - 0.012, x + 0.012, EYE_Y - 0.018, EYE_Y + 0.018, side - 0.04, -W / 2 - 0.001)
      box(x - 0.018, x + 0.018, EYE_Y - 0.018, EYE_Y + 0.018, W / 2 + 0.001, W / 2 + WALL + GUARD_T + 0.004)
      var mx = (e + 0.5 - N / 2) * zone
      box(mx - 0.012, mx + 0.012, -R - 0.012, -R + 0.012, side - 0.016, side) // the motor roller's cable gland
      box(mx - 0.004, mx + 0.004, cardY, -R, side - 0.012, side - 0.004)
    }
    box(-1.5 * zone, 1.5 * zone, cardY - 0.004, cardY + 0.004, side - 0.012, side - 0.004) // the cable run
    var at = p.cards === 'two2' ? [-zone, zone] : [0] // each card in the middle of the zones it runs
    for (var c = 0; c < at.length; c++) box(at[c] - 0.0925, at[c] + 0.0925, cardY - 0.035, cardY + 0.035, side - 0.045, side)
    out.push({ desc: g.merge.apply(g, dark), material: 'dark' })
    return out
  },
  react(ctx) {
    const p = ctx.params
    const fpm = p.fpmUnits === true
    const setpointTag = fpm ? p.speedFpmTag : p.speedTag
    const asked = Math.max(0, (setpointTag ? ctx.readNumber(setpointTag) : fpm ? p.speedFpm : p.speed) * (fpm ? FPM_MS : 1))
    const speed = asked > 0 ? Math.min(p.maxSpeed, Math.max(p.minSpeed, asked)) : 0
    const enabled = !ctx.tagDriven(p.runTag) || ctx.readTag(p.runTag)

    const eye = []
    for (let i = 0; i < N; i++) {
      eye.push(ctx.sense(`eye${i + 1}`).hit)
      const tag = p[`eye${i + 1}Tag`]
      if (tag) ctx.writeTag(tag, eye[i])
    }
    if (p.fullTag) ctx.writeTag(p.fullTag, eye[0])

    const run = [false, false, false, false]
    let waiting = false // a load is between two eyes, and its time is being counted
    if (p.control === 'plc') {
      for (let i = 0; i < N; i++) { const tag = p[`run${i + 1}Tag`]; run[i] = !!tag && ctx.tagDriven(tag) && ctx.readTag(tag) }
    } else {
      // A zone runs unless its eye holds a load that may not go on. The discharge zone's load goes when released. Train:
      // the others' go unless the load at the next eye is standing. Singulated: they go once nothing is at the next eye or
      // on its way to it. A load lifted off between two eyes never arrives, so its zone is free again after three times
      // the time the trip takes.
      const single = p.release === 'singulated'
      for (let i = 0; i < N - 1; i++) {
        if (!single || eye[i + 1]) transit[i] = 0
        else if (lastEye[i] && !eye[i] && speed > 0) transit[i] = 3 * (p.length / N) / speed
        else if (transit[i] > 0 && v[i + 1] > 0) transit[i] = Math.max(0, transit[i] - ctx.dt)
        if (transit[i] > 0) waiting = true
      }
      run[N - 1] = !eye[N - 1] || !ctx.tagDriven(p.releaseTag) || ctx.readTag(p.releaseTag)
      for (let i = N - 2; i >= 0; i--) run[i] = !eye[i] || (single ? !eye[i + 1] && transit[i] === 0 : !eye[i + 1] || run[i + 1])
    }
    for (let i = 0; i < N; i++) lastEye[i] = eye[i]

    let ramping = false, moving = false, fastest = 0
    for (let i = 0; i < N; i++) {
      const want = enabled && run[i] ? speed : 0
      // a bed no program gates is already running at Play; every later change ramps
      v[i] = started || ctx.tagDriven(p.runTag) || setpointTag ? ctx.approach(v[i], want, p.accel * ctx.dt) : want
      if (v[i] !== want) ramping = true
      if (v[i] > 0) moving = true
      fastest = Math.max(fastest, v[i])
      ctx.report(`zone${i + 1}`, v[i])
    }
    started = true
    ctx.setSurfaceSpeed(v.slice())
    reportSpeed(ctx, fpm, fastest)
    if (fpm) ctx.report('speed', fastest)
    if (p.runningTag) ctx.writeTag(p.runningTag, moving)
    if (ramping || waiting) ctx.again()
  },
})
