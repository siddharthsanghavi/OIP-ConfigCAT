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

// ---- from examples/parts/_shared/conveyorUnits.js ----
/** metres per second in one foot per minute */
const FPM_MS = 0.00508

/** `{ group }` to spread into a param, or nothing when there is no group */
const paramGroup = (group) => (group ? { group } : {})

/** Spread into the part's own m/s `speed` and `speedTag` params: shown only while the PLC speaks metres per second. */
const METRIC_ONLY = { visibleWhen: { param: 'fpmUnits', is: false } }

/** Params to stand BEFORE the part's own `speed`: the unit switch, and the speed in the other unit. */
function speedUnitParams(speedMs) {
  return {
    fpmUnits: { type: 'boolean', default: true, whenAbsent: false, imperialUnits: true, label: 'PLC speed in FPM', desc: 'The unit the PLC commands this conveyor in. On: feet per minute. Off: metres per second. The speed tag is a REAL either way, so switching changes what its value means and never how the program declares it. Set by the scene Units (Scene Properties), which switch every conveyor together, so the Inspector does not show it. A conveyor saved before this switch existed is in metres per second.' },
    speedFpm: { type: 'number', default: Math.round(speedMs / FPM_MS), min: -600, max: 600, step: 1, unit: 'FPM', label: 'Speed', visibleWhen: { param: 'fpmUnits', is: true }, desc: 'Surface speed in feet per minute. Negative runs it backwards. A program can command this through the FPM speed tag below.' },
  }
}

/** The param to stand right AFTER the part's own `speedTag`: the same setpoint, in FPM. */
function speedFpmTagParam(group) {
  return {
    speedFpmTag: { type: 'tag', dir: 'in', stType: 'REAL', setpointFor: 'speedFpm', default: '', label: 'Speed tag', ...paramGroup(group), visibleWhen: { param: 'fpmUnits', is: true }, desc: 'The program commands surface speed here in feet per minute, replacing the Speed field above, which then shows the live value read-only. Once BOUND this takes over even if no program writes it, so an unwritten tag holds the conveyor at 0.' },
  }
}

/** In step(): the Inspector readout of whichever speed field is in use. `v` is the effective m/s. */
function reportSpeed(ctx, fpm, v) {
  if (fpm) ctx.report('speedFpm', Math.round(v / FPM_MS)); else ctx.report('speed', v)
}

// ---- from examples/parts/_shared/conveyorFriction.js ----
/** The `friction` param, with the surface's default grip against a carton. */
function frictionParam(carton) {
  return {
    friction: { type: 'number', default: carton, min: 0, step: 0.01, label: 'Friction', desc: 'Grip between the running surface and a standard carton, the figure a belt datasheet quotes. A smooth PVC belt is about 0.4, a rough-top incline belt about 0.9 and a low-friction plastic modular belt about 0.2, made for product to slide while it accumulates. Bare steel rollers are about 0.4. Other cargo grips by its own friction against the same surface.' },
  }
}

// ---- from examples/parts/_shared/rollerBed.js ----
/** the drive-band urethane (a warm amber, matte) as a package material: linear RGB of #d9772b */

// The roller's profile, [radius, z] from the axle out to the tube, in the template's native units (radius 0.12):
// the hub face, the chamfered bearing housing, the rim, and the tube.
const ROLLER_PROFILE = [[0, 0.938], [0.0689, 0.938], [0.0718, 0.9362], [0.0787, 0.9199], [0.1072, 0.9199], [0.1072, 0.9351], [0.1092, 0.9371], [0.118, 0.9371], [0.12, 0.9351]]
const ROLLER_TEMPLATE_R = 0.12, ROLLER_TEMPLATE_BODY = 2 * 0.9371 // tube radius, and the rim-to-rim length a body is fitted by
// a roller shorter than this is a sliver at a clipped corner: dropped rather than drawn
const ROLLER_SLIVER = 0.02
// Drive-band proportions as fractions of the ROLLER RADIUS, so every roller class keeps one look: on a 24 mm roller a
// 4.8 mm cord (the common 3/16" round band) in grooves 20 and 38 mm in from the bed edge.
const BAND_CORD_PER_R = 1 / 5, BAND_INSET_PER_R = 5 / 6, BAND_SPACING_PER_R = 3 / 4

// the tube: the profile walked from the -Z hub to the +Z hub, turned about Z. Axle = local Z, centred.
function rollerTemplate(g) {
  var walk = []
  for (var i = 0; i < ROLLER_PROFILE.length; i++) walk.push([ROLLER_PROFILE[i][0], -ROLLER_PROFILE[i][1]])
  for (var k = ROLLER_PROFILE.length - 1; k >= 0; k--) walk.push([ROLLER_PROFILE[k][0], ROLLER_PROFILE[k][1]])
  return g.lathe(walk, { axis: 'z', segments: 18, startAngle: Math.PI / 18 })
}
// A TAPERED tube, for a curve: the same profile with every radius scaled from `fIn` at the -Z hub to `fOut` at the +Z
// hub (fractions of the template radius), so the tube is a cone and its hubs keep their proportions.
function taperedTemplate(g, fIn, fOut) {
  var zMax = ROLLER_PROFILE[0][1]
  function at(rad, z) { return [rad * (fIn + (fOut - fIn) * (z + zMax) / (2 * zMax)), z] }
  var walk = []
  for (var i = 0; i < ROLLER_PROFILE.length; i++) walk.push(at(ROLLER_PROFILE[i][0], -ROLLER_PROFILE[i][1]))
  for (var k = ROLLER_PROFILE.length - 1; k >= 0; k--) walk.push(at(ROLLER_PROFILE[k][0], ROLLER_PROFILE[k][1]))
  return g.lathe(walk, { axis: 'z', segments: 18, startAngle: Math.PI / 18 })
}
// an axle stub: a capped unit cylinder along Z, centred
function stubTemplate(g) {
  return g.lathe([[0, -0.5], [1, -0.5], [1, 0.5], [0, 0.5]], { axis: 'z', segments: 16 })
}
// a drive band's half-ring: a torus of loop radius lr and cord radius t over the -X half of the XY plane (the side of
// a roller facing AWAY from the neighbour the band runs to). Axle = local Z.
function bandArcTemplate(g, lr, t) {
  var s = g.surface(), T = 10, N = 6, rows = []
  for (var i = 0; i <= T; i++) {
    var u = Math.PI * i / T, row = []
    for (var j = 0; j < N; j++) {
      var v = 2 * Math.PI * j / N, rr = lr + t * Math.cos(v)
      row.push(s.vertex(-rr * Math.sin(u), rr * Math.cos(u), t * Math.sin(v)))
    }
    rows.push(row)
  }
  for (var a = 0; a < T; a++) for (var b = 0; b < N; b++) s.quad(rows[a][b], rows[a + 1][b], rows[a + 1][(b + 1) % N], rows[a][(b + 1) % N])
  return s.build()
}
// a band's straight run: an open unit cylinder along X (its ends bury in the half-rings)
function bandStrandTemplate(g) {
  return g.lathe([[1, -0.5], [1, 0.5]], { axis: 'x', segments: 6 })
}
function yawQuat(yaw) { return [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] }

// Where the bands go, from the rollers in bed order ({x, z, yaw, length}). A groove sits on the line
// z = side * (zWall - inset) (or one spacing further in); pair k uses the first groove when k is even, the second when
// odd, as a two-groove roller does. The band runs in the plane across the axles, so its far end is the near groove
// point projected onto the next roller's axle. A pair is skipped when a groove point falls off its (clipped) roller,
// when the two rollers aren't parallel, or when the gap is a dropped roller wide (over 1.5x the tightest pair).
function layoutRollerBands(rollers, bands, fullAxle, radius) {
  var side = bands.side || 1
  var zWall = typeof bands.zWall === 'number' ? bands.zWall : fullAxle / 2
  var cord = typeof bands.cord === 'number' ? bands.cord : radius * BAND_CORD_PER_R
  var inset = typeof bands.inset === 'number' ? bands.inset : radius * BAND_INSET_PER_R
  var spacing = typeof bands.spacing === 'number' ? bands.spacing : radius * BAND_SPACING_PER_R
  var grooves = [side * (zWall - inset), side * (zWall - inset - spacing)]
  var out = [], minSpan = Infinity
  for (var k = 0; k + 1 < rollers.length; k++) {
    var a = rollers[k], b = rollers[k + 1]
    if (Math.abs(a.yaw - b.yaw) > 1e-4) continue
    var sin = Math.sin(a.yaw), cos = Math.cos(a.yaw)
    if (Math.abs(cos) < 1e-3) continue // an axle along the flow has no wall to measure a groove from
    var zg = grooves[k % 2]
    var ta = (zg - a.z) / cos
    if (Math.abs(ta) > a.length / 2 - cord) continue
    var px = a.x + ta * sin, pz = zg
    var d = (b.x - px) * cos - (b.z - pz) * sin // across to b's axle, along the axle normal (cos, -sin)
    if (Math.abs(d) < 1e-4) continue
    var qx = px + d * cos, qz = pz - d * sin
    var tb = (qx - b.x) * sin + (qz - b.z) * cos
    if (Math.abs(tb) > b.length / 2 - cord) continue
    minSpan = Math.min(minSpan, Math.abs(d))
    out.push({ px: px, pz: pz, qx: qx, qz: qz, span: Math.abs(d) })
  }
  return { cord: cord, bands: out.filter(function (b) { return b.span <= minSpan * 1.5 }) }
}

// A roller bed as MeshParts: the tubes (spinning), their axle stubs (spinning with them) and, on a powered bed, the
// drive bands (static - an even band looks the same moving or still, and a static bank merges across every bed).
//   rollers  [{x, z, yaw, length}] in bed order: part-local centre, yaw about +Y (axle = local +Z yawed), body length
//   o.radius the tube radius, which also sets the no-slip spin rate (speed / radius)
//   o.y      the axle height in the frame the parts are drawn in
//   o.link   the rig link to hang them on (optional)
//   o.stub   { radius, length, protrude }: two shafts per roller, centred protrude past each (clipped) end
//   o.bands  a band spec ({ zWall, inset, spacing, cord, side }, all optional) - omit for an unpowered bed
//   o.fullAxle the unclipped axle length the bands measure the bed edge from (default the first roller's length)
//   o.dropSlivers  skip rollers of length <= ROLLER_SLIVER
//   o.bandMaterial the package material id the bands are drawn in (default 'band')
//   o.speed  the reported value (ctx.report) that turns the rollers, m/s at the tube surface (default 'speed')
//   o.taper  { inner, outer }: the tube radius at its -Z and +Z ends, for a curve's rollers (every roller the same
//            length). `radius` is then the radius at mid length. Each axle tips down toward its thick end by the
//            cone's half angle, so the top of every tube lies in the conveying plane; the stubs follow the axle
// A positive speed turns the tubes the way that carries cargo toward +X on a bed whose axles run along Z: about -Z.
function rollerBed(g, rollers, o) {
  var R = o.radius, y = o.y || 0
  var sxy = R / ROLLER_TEMPLATE_R
  var spin = { axis: [0, 0, -1], radius: R }
  if (o.speed) spin.speed = o.speed
  var bodies = [], stubs = [], drawn = []
  var taper = o.taper && rollers.length ? o.taper : null
  // the cone's half angle, which is also how far the axle tips: sin and cos of half of it, for the quaternion
  var tilt = taper ? Math.atan2(taper.outer - taper.inner, Math.max(0.01, rollers[0].length)) : 0
  var sh = Math.sin(tilt / 2), ch = Math.cos(tilt / 2), drop = Math.sin(tilt), flat = Math.cos(tilt)
  for (var i = 0; i < rollers.length; i++) {
    var r = rollers[i]
    if (o.dropSlivers && r.length <= ROLLER_SLIVER) continue
    drawn.push(r)
    var q = yawQuat(r.yaw)
    // yaw, then the tip about the roller's own X: the +Z (thick) end goes down
    if (taper) q = [q[3] * sh, q[1] * ch, -q[1] * sh, q[3] * ch]
    bodies.push({ position: [r.x, y, r.z], quaternion: q, scale: [sxy, sxy, Math.max(0.01, r.length) / ROLLER_TEMPLATE_BODY] })
    if (o.stub) {
      var ax = Math.sin(r.yaw), az = Math.cos(r.yaw), so = r.length / 2 + o.stub.protrude
      var ss = [o.stub.radius, o.stub.radius, o.stub.length]
      stubs.push({ position: [r.x + ax * so * flat, y - so * drop, r.z + az * so * flat], quaternion: q, scale: ss })
      stubs.push({ position: [r.x - ax * so * flat, y + so * drop, r.z - az * so * flat], quaternion: q, scale: ss })
    }
  }
  var tube = taper ? taperedTemplate(g, taper.inner / R, taper.outer / R) : rollerTemplate(g)
  var out = [{ desc: tube, finish: 'roller', instances: bodies, spin: spin }]
  if (o.stub) out.push({ desc: stubTemplate(g), finish: 'roller', instances: stubs, spin: spin, castShadow: false })
  if (o.bands) {
    var full = typeof o.fullAxle === 'number' ? o.fullAxle : (rollers.length ? rollers[0].length : 0)
    var laid = layoutRollerBands(drawn, o.bands, full, R)
    var cord = laid.cord, lr = R + cord * 0.4 // seated on the tube: the cord's inner edge just under the facet flats
    var arcs = [], strands = []
    for (var b = 0; b < laid.bands.length; b++) {
      var bd = laid.bands[b]
      var yaw = Math.atan2(-(bd.qz - bd.pz), bd.qx - bd.px) // band frame: local X toward q, local Z the axle
      arcs.push({ position: [bd.qx, y, bd.qz], quaternion: yawQuat(yaw + Math.PI) })
      arcs.push({ position: [bd.px, y, bd.pz], quaternion: yawQuat(yaw) })
      var mx = (bd.px + bd.qx) / 2, mz = (bd.pz + bd.qz) / 2, sc = [bd.span, cord / 2, cord / 2]
      strands.push({ position: [mx, y + lr, mz], quaternion: yawQuat(yaw), scale: sc })
      strands.push({ position: [mx, y - lr, mz], quaternion: yawQuat(yaw), scale: sc })
    }
    // finish 'mesh' says plainly what they are: a finish-less submesh of a CONVEYING function part is read as its belt
    // fabric, which would draw the bands in the belt weave
    var bm = o.bandMaterial || 'band'
    out.push({ desc: bandArcTemplate(g, lr, cord / 2), finish: 'mesh', material: bm, instances: arcs, castShadow: false })
    out.push({ desc: bandStrandTemplate(g), finish: 'mesh', material: bm, instances: strands, castShadow: false })
  }
  if (o.link) for (var m = 0; m < out.length; m++) out[m].link = o.link
  return out
}

// ---- from examples/parts/_shared/rollerFrame.js ----
/** The roller beds' `frameHeight` param: the side frame channel's height (deck-side top 5 mm under the
 *  conveying plane, as on every bed). Same meaning and default as the belt's `height`, whose frame wall is that deep,
 *  so a roller bed set to a belt's Frame height meets its frame flush. A geometry()-tier bed reads its frame bottom
 *  through frameBottom(); a rig bed tracks it with sizeParams / offsetParams / leg frameDepthParam.
 *  Same range as the belt's, so every Frame height has a roller bed that matches it; on a shallow frame the legs'
 *  mounting brackets shorten to stay under the deck (legPieces' frameDepth, _shared/legs.js). */
function frameHeightParam(group) {
  return {
    frameHeight: { type: 'number', default: 0.17, min: 0.1, max: 0.6, step: 0.01, label: 'Frame height (m)', ...(group ? { group } : {}), desc: 'Depth of the side frame channel below the rollers. Set it to the Frame height of the conveyor this bed butts against so the two frames line up at the joint. The legs shorten or lengthen to meet the frame bottom; the deck height does not move.' },
  }
}

/** The frame bottom's y (negative, below the deck) for a geometry()-tier bed.
 *  Rounded to the micrometre exactly as the belt's is, so at the default it is the literal -0.175 the pooled rail
 *  template is shared by value with (0.17 + 0.005 is 0.17500000000000002 in binary). */

// ---- from examples/parts/_shared/guardHeight.js ----
/** the guard height every conveyor had before it was a setting (core GUARD_HEIGHT), and the default */
const GUARD_HEIGHT = 0.15
/** A photo eye seated on a guard stands this far above the conveying surface (its housing is 0.16 m tall, seated
 *  0.02 m below the surface, plus 5 mm). A guard lower than this has its top return left off where an eye stands, or
 *  the return would pass through the eye's housing. */

function guardHeightParam(group) {
  return {
    guardHeight: { type: 'number', default: GUARD_HEIGHT, min: 0.06, max: 0.5, step: 0.01, label: 'Guard height (m)', ...(group ? { group } : {}), desc: 'How far the side guards stand above the conveying surface. Lower them to see and reach a small product, raise them for tall cartons on a fast line. Each conveyor keeps its own height, so two that meet with different heights show a step at the joint. A photo eye mounted on a guard looks across 0.08 m above the surface: over a guard lower than that, through a hole in a taller one.' },
  }
}

/** The guard height at these params, rounded to a tenth of a millimetre so the default is the literal 0.15 the pooled
 *  guard templates are shared by. */

/** The underside of the guard's 5 mm top return, rounded so the default is the literal 0.145. */

const N = 4 //               zones
const R = 0.025, PITCH = 0.075 // a 50 mm roller, and the roller spacing
const WALL = 0.01 //         side frame thickness; the numbers down to LIP_T are the Roller Conveyor's, so the two butt flush
const RAIL_TOP = -0.005 //   rail top, just under the roller tops at y = 0
const GUARD_T = 0.005 //     guard thickness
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
