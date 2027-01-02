// Pneumatic Pick-and-Place - two air slides and a parallel gripper on a column: out and back along +X, down and up,
// open and close. Each motion has one coil and a spring-return valve, and a switch at each end, so the program runs
// it as a sequence of coils and switches.
//
// By hand, or with no program, Use runs one cycle: down, grip, up, out, down, let go, up, back.
//
// The gripper holds cargo only once its jaws have closed, and only what stands between them. 'Part held' comes from
// the gripper really holding something, so a program can tell a missed pick.
//
// Frame: the origin is on the floor under the column. The gripper hangs at ARM in front of it with the slide back.
//
// This is the part's source. `npm run build-parts` writes behavior.ts and rig.json from it.

const ARM = 0.3 // from the column to the gripper with the slide back (m)
const COL = 0.08 // column width
const FINGER = 0.05 // finger length below the gripper body
const BODY_H = 0.06 // gripper body height
const HEAD = BODY_H + FINGER // from the lift's mounting face down to the fingertips
const TIP = 0.02 // the grip point is this far above the fingertips
const PAD = 0.004 // finger pad thickness
const AT_END = 0.002 // an end switch makes within this distance of the end (m)
const JAW_TIME = 0.1 // jaw travel, open to closed (s)

let x = 0 // slide travel (m)
let z = 0 // lift travel, down (m)
let jaw = 0 // 0 open .. 1 closed
let beat = -1 // the step of a hand cycle, -1 when none runs
let dwell = 0

// the hand cycle: [out, down, closed], in order
const CYCLE = [[0, 1, 0], [0, 1, 1], [0, 0, 1], [1, 0, 1], [1, 1, 1], [1, 1, 0], [1, 0, 0], [0, 0, 0]]

definePart({
  manifest: {
    id: 'oip.air-pick-and-place',
    name: 'Pneumatic Pick-and-Place',
    category: 'Equipment',
    materials: [
      { id: 'column', color: [0.1, 0.11, 0.12], metalness: 0.3, roughness: 0.55 },
      { id: 'body', color: [0.62, 0.64, 0.66], metalness: 0.5, roughness: 0.4 },
      { id: 'dark', color: [0.05, 0.055, 0.06], metalness: 0.2, roughness: 0.5 },
      { id: 'rail', color: [0.8, 0.81, 0.83], metalness: 0.9, roughness: 0.22 },
      { id: 'finger', color: [0.33, 0.35, 0.37], metalness: 0.6, roughness: 0.4 },
      { id: 'tube', color: [0.02, 0.16, 0.55], metalness: 0, roughness: 0.5 },
    ],
  },
  interactive: true,
  joints: ['slide', 'lift', 'jaw'],
  grippers: ['grip'],
  lamps: ['held'],
  params: {
    reach: { type: 'number', default: 0.2, min: 0.01, max: 0.6, step: 0.005, unit: 'm', label: 'Reach stroke', desc: 'How far the horizontal slide carries the gripper, from the pick to the place.' },
    lift: { type: 'number', default: 0.1, min: 0.01, max: 0.4, step: 0.005, unit: 'm', label: 'Lift stroke', desc: 'How far the gripper goes down to pick and place.' },
    gripHeight: { type: 'number', default: 0.9, min: 0.1, max: 3, step: 0.01, unit: 'm', label: 'Grip height', desc: 'Height of the grip point above the floor with the gripper down. Set it to the middle of the part, or a little below its top.' },
    partWidth: { type: 'number', default: 0.1, min: 0.005, max: 0.4, step: 0.005, unit: 'm', label: 'Part width', desc: 'Width of the part between the jaws. The fingers are made for it: they close to this width.' },
    jawStroke: { type: 'number', default: 0.0125, min: 0.001, max: 0.05, step: 0.0005, unit: 'm', label: 'Jaw stroke', desc: 'How far each jaw opens. It is the clearance on each side of the part, so how far off centre a part can arrive.' },
    slideSpeed: { type: 'number', default: 0.4, min: 0.01, max: 3, step: 0.01, unit: 'm/s', label: 'Slide speed', group: 'Motion', desc: 'Speed of the horizontal slide, both ways.' },
    liftSpeed: { type: 'number', default: 0.3, min: 0.01, max: 3, step: 0.01, unit: 'm/s', label: 'Lift speed', group: 'Motion', desc: 'Speed of the vertical slide, both ways.' },
    extendTag: { type: 'tag', dir: 'in', stType: 'BOOL', autoWhenDriven: true, default: '', label: 'Extend coil tag', group: 'Comms', desc: 'Sends the slide out to the place side while true, and back to the pick side when it drops.' },
    lowerTag: { type: 'tag', dir: 'in', stType: 'BOOL', autoWhenDriven: true, default: '', label: 'Lower coil tag', group: 'Comms', desc: 'Lowers the gripper while true, and lifts it when it drops.' },
    gripTag: { type: 'tag', dir: 'in', stType: 'BOOL', autoWhenDriven: true, default: '', label: 'Close gripper coil tag', group: 'Comms', desc: 'Closes the jaws while true. Hold it for the whole carry.' },
    airTag: { type: 'tag', dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: 'Air supply tag', group: 'Comms', desc: 'The valve that feeds air to the cell. While it is false every motion stops where it is, and the jaws keep what they hold. Until a program drives it, air is always on.' },
    extendedTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Extended switch tag', group: 'Comms', desc: 'True while the slide is all the way out.' },
    retractedTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Retracted switch tag', group: 'Comms', desc: 'True while the slide is all the way back.' },
    loweredTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Lowered switch tag', group: 'Comms', desc: 'True while the gripper is all the way down.' },
    raisedTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Raised switch tag', group: 'Comms', desc: 'True while the gripper is all the way up.' },
    openTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Gripper open switch tag', group: 'Comms', desc: 'True while the jaws are fully open.' },
    heldTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Part held tag', group: 'Comms', desc: 'True while the gripper holds a part. It stays false when the jaws close on nothing.' },
    airSetup: { type: 'string', default: '', hidden: true, label: 'Air hardware', desc: 'The products chosen for the slides and the gripper, by their ids in a catalogue.' },
  },
  rig(p) {
    const beamY = p.gripHeight + p.lift + 0.24 // the slide's centreline, clear above the lift body
    return {
      links: [
        { name: 'columnBody', hidden: true, shape: { kind: 'box', size: [COL, p.gripHeight + p.lift + 0.24, COL] }, offset: [0, beamY / 2, 0] },
        { name: 'carriage', shape: { kind: 'frame' }, offset: [ARM, beamY, 0] },
        { name: 'ram', parent: 'carriage', shape: { kind: 'frame' }, offset: [0, HEAD - TIP - 0.24, 0] },
        { name: 'grip', parent: 'ram', shape: { kind: 'frame' }, offset: [0, -HEAD + TIP, 0], grip: { zone: { size: [0.06, 0.06, p.partWidth] } } },
        { name: 'jawA', parent: 'ram', shape: { kind: 'frame' }, offset: [0, -BODY_H, p.partWidth / 2 + p.jawStroke] },
        { name: 'jawB', parent: 'ram', shape: { kind: 'frame' }, offset: [0, -BODY_H, -p.partWidth / 2 - p.jawStroke] },
        { name: 'held', parent: 'ram', shape: { kind: 'box', size: [0.004, 0.012, 0.012] }, collision: 'none', offset: [0.026, -0.02, 0], lamps: [{ emissive: [0.15, 0.85, 0.2], offColor: [0.03, 0.06, 0.03] }] },
      ],
      joints: [
        { name: 'slide', link: 'carriage', type: 'prismatic', axis: [1, 0, 0], min: 0, max: 0.6, maxParam: { param: 'reach' } },
        { name: 'lift', link: 'ram', type: 'prismatic', axis: [0, -1, 0], min: 0, max: 0.4, maxParam: { param: 'lift' } },
        { name: 'jaw', link: 'jawA', type: 'prismatic', axis: [0, 0, -1], min: 0, max: 0.05, maxParam: { param: 'jawStroke' } },
        { name: 'jawFollow', link: 'jawB', type: 'prismatic', axis: [0, 0, 1], min: 0, max: 0.05, mimic: { joint: 'jaw' }, cosmetic: true },
      ],
      bounds: {
        // the slide's rods run back past the column by the stroke, and the gripper out by it
        length: 2 * p.reach + ARM + 0.16,
        centerX: ARM / 2 - 0.02,
        width: Math.max(p.partWidth + 0.14, 0.2),
        top: p.gripHeight + p.lift * 2 + 0.45,
      },
    }
  },
  geometry(g, p) {
    const beamY = p.gripHeight + p.lift + 0.24
    const box = (size, at, b) => g.bevelBox(size, at, b === undefined ? 0.0015 : b)
    const rodLen = ARM + p.reach - 0.03 // through the fixed body and out the back by the stroke
    const jawW = p.partWidth / 2
    // the lift's body: as long as its stroke, standing up from the carriage
    const bodyTop = p.lift + 0.06
    const bodyBottom = -0.05
    const ramTop = 0.24 - HEAD + TIP // the carriage's centreline, in the ram's frame
    const jawBlock = Math.min(0.03, jawW + 0.012)
    const jaws = (s) => [
      // the jaw on the gripper, out to the finger when the part is wider than the body
      box([0.03, 0.014, jawBlock], [0, -0.007, s * (jawBlock / 2)], 0.001),
      box([0.024, FINGER - 0.012, 0.01], [0, -0.012 - (FINGER - 0.012) / 2, s * (PAD + 0.005)], 0.001),
    ]
    const pad = (s) => box([0.024, 0.032, PAD], [0, -FINGER + 0.017, s * (PAD / 2)], 0.0005)
    const ring = [[0.003, 0], [0.0021, 0.0021], [0, 0.003], [-0.0021, 0.0021], [-0.003, 0], [-0.0021, -0.0021], [0, -0.003], [0.0021, -0.0021]]
    const tube = (pts) => g.sweep(ring, pts, { caps: true, frame: 'transport' })
    // the air tube: out of the lift's top cap, over, and down into the bracket
    const loop = Array.from({ length: 13 }, (_, i) => [-0.02 + 0.02 * Math.cos((i * Math.PI) / 12), bodyTop + 0.01 + 0.04 * Math.sin((i * Math.PI) / 12), 0.02])
    loop.push([-0.04, 0.03, 0.02])
    const gripW = Math.max(0.07, Math.min(0.13, p.partWidth + 0.03))
    return [
      {
        desc: g.merge(
          box([0.2, 0.012, 0.2], [0, 0.006, 0]),
          box([COL, beamY - 0.012 + 0.035, COL], [0, (beamY + 0.035 + 0.012) / 2, 0], 0.003),
        ),
        material: 'column',
      },
      // the slide's fixed body, on the column
      { desc: box([0.2, 0.05, 0.07], [0.1 + COL / 2 - 0.02, beamY, COL / 2 + 0.035]), material: 'body' },
      // its moving table and rails, which reach from the body to the lift
      { desc: g.merge(...[-0.016, 0.016].map((dy) => g.cylinder(0.006, rodLen, [-rodLen / 2 - 0.03, dy, COL / 2 + 0.035], { axis: 'x', segments: 16 }))), material: 'rail', link: 'carriage' },
      {
        desc: g.merge(
          box([0.016, 0.07, 0.12], [-0.034, 0, 0.055]),
          box([0.05, bodyTop - bodyBottom, 0.06], [0, (bodyTop + bodyBottom) / 2, 0]),
        ),
        material: 'body', link: 'carriage',
      },
      { desc: g.merge(box([0.052, 0.01, 0.062], [0, bodyTop, 0]), box([0.052, 0.01, 0.062], [0, bodyBottom, 0])), material: 'dark', link: 'carriage' },
      { desc: tube(loop), material: 'tube', link: 'carriage' },
      // the lift's ram: two rods down to the gripper
      { desc: g.merge(...[-0.016, 0.016].map((dz) => g.cylinder(0.006, ramTop + p.lift, [0, (ramTop + p.lift) / 2, dz], { axis: 'y', segments: 16 }))), material: 'rail', link: 'ram' },
      { desc: box([0.05, 0.01, gripW], [0, -0.003, 0], 0.001), material: 'body', link: 'ram' },
      { desc: box([0.05, BODY_H - 0.008, gripW], [0, -0.008 - (BODY_H - 0.008) / 2, 0]), material: 'dark', link: 'ram' },
      { desc: g.merge(...jaws(1)), material: 'finger', link: 'jawA' },
      { desc: g.merge(...jaws(-1)), material: 'finger', link: 'jawB' },
      { desc: pad(1), material: 'dark', link: 'jawA' },
      { desc: pad(-1), material: 'dark', link: 'jawB' },
    ]
  },
  step(ctx) {
    const P = ctx.params
    const tags = [P.extendTag, P.lowerTag, P.gripTag]
    const auto = tags.some((t) => ctx.tagDriven(t))
    let cmd = [0, 0, 0]
    if (auto) {
      beat = -1
      cmd = tags.map((t) => (ctx.tagDriven(t) && ctx.readTag(t) ? 1 : 0))
      ctx.used() // a press while the program owns the unit does nothing
    } else {
      if (ctx.used() && beat < 0) { beat = 0; dwell = 0 }
      if (beat >= 0) cmd = CYCLE[beat]
    }
    const air = !ctx.tagDriven(P.airTag) || ctx.readTag(P.airTag)
    if (air) {
      x = ctx.approach(x, cmd[0] * P.reach, P.slideSpeed * ctx.dt)
      z = ctx.approach(z, cmd[1] * P.lift, P.liftSpeed * ctx.dt)
      jaw = ctx.approach(jaw, cmd[2], ctx.dt / JAW_TIME)
    }
    x = Math.min(x, P.reach)
    z = Math.min(z, P.lift)
    ctx.joints.slide = x
    ctx.joints.lift = z
    ctx.joints.jaw = jaw * P.jawStroke
    ctx.grips.grip = jaw >= 1
    const held = ctx.measured.grips.grip
    ctx.lamps.held = held
    if (beat >= 0 && x === cmd[0] * P.reach && z === cmd[1] * P.lift && jaw === cmd[2]) {
      dwell += ctx.dt
      if (dwell >= 0.1) {
        dwell = 0
        beat = beat + 1 < CYCLE.length ? beat + 1 : -1
      }
    }
    const out = (tag, v) => { if (tag) ctx.writeTag(tag, v) }
    out(P.extendedTag, x >= P.reach - AT_END)
    out(P.retractedTag, x <= AT_END)
    out(P.loweredTag, z >= P.lift - AT_END)
    out(P.raisedTag, z <= AT_END)
    out(P.openTag, jaw <= 0)
    out(P.heldTag, held)
  },
})
