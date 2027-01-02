// Air Cylinder - a pneumatic cylinder with a push plate on its rod, for stops, pushers, clamps and lifts.
//
// The valve decides what the coils do, as on a real machine:
//  - single: one coil. On extends, off lets the valve's spring send the cylinder home.
//  - double: two coils and no spring. A pulse on either is enough, and the cylinder keeps going with both off.
//    With both on the valve stays where it was.
//  - centre: two coils with a closed centre. The cylinder moves only while one coil is on, and stops with both off.
// With the air supply tag off nothing moves. Two end-position switches report to the program.
//
// Frame: local -Z is the way the rod extends, as on the Diverter. The origin is the plate's front face with the rod
// in, at the plate's middle height, so the face stays put whatever the stroke and bore. The body grows back along +Z.
//
// The plate is moved, not pushed: cargo cannot stall it. The force a bore gives is worked out outside the part
// (src/core/hardware/pneumatics.ts).
//
// This is the part's source. `npm run build-parts` writes behavior.ts and rig.json from it.

const PLATE = 0.01 // plate thickness
const NECK = 0.03 // rod showing between the plate and the front cap with the rod in
const ENDS = 0.09 // barrel length on top of the stroke: both caps and the piston
const TAIL = 0.05 // the air tubes run this far past the back cap
const AT_END = 0.002 // an end switch makes within this distance of the end (m)
const STAND_DEFAULT = 0.9

let pos = null // rod travel (m); seeded from 'extended' on the first step
let want = 0 // -1 in, 0 hold, 1 out: what the valve is doing
let lastExtended // adopt the Inspector 'extended' toggle whenever it changes
let hand = false // the last hand command, for Use

definePart({
  manifest: {
    id: 'oip.air-cylinder',
    name: 'Air Cylinder',
    category: 'Equipment',
    snap: { mounts: [{ at: [0, 0, 0.04], accepts: 'conveyorGuard', face: 'out', yOffset: 0.1, outwardOffset: 0.05, opens: true }] },
    materials: [
      { id: 'barrel', color: [0.62, 0.64, 0.66], metalness: 0.6, roughness: 0.38 },
      { id: 'cap', color: [0.33, 0.35, 0.37], metalness: 0.5, roughness: 0.5 },
      { id: 'rod', color: [0.8, 0.81, 0.83], metalness: 0.9, roughness: 0.2 },
      { id: 'plate', color: [0.55, 0.56, 0.58], metalness: 0.4, roughness: 0.45 },
      { id: 'pad', color: [0.012, 0.012, 0.013], metalness: 0, roughness: 0.85 },
      { id: 'tube', color: [0.02, 0.16, 0.55], metalness: 0, roughness: 0.5 },
      { id: 'stand', color: [0.1, 0.11, 0.12], metalness: 0.3, roughness: 0.55 },
    ],
  },
  interactive: true,
  useParam: 'extended',
  joints: ['rod'],
  lamps: ['outLed', 'inLed'],
  params: {
    bore: { type: 'number', default: 32, min: 6, max: 100, step: 1, unit: 'mm', label: 'Bore', desc: 'Piston diameter. It sets how hard the cylinder pushes at a given air pressure, and how thick the body is.' },
    rodDiameter: { type: 'number', default: 12, min: 2, max: 40, step: 1, unit: 'mm', label: 'Rod diameter', desc: 'The rod takes up part of the piston on its side, so the cylinder pulls with less force than it pushes.' },
    stroke: { type: 'number', default: 0.2, min: 0.005, max: 1, step: 0.005, unit: 'm', label: 'Stroke', desc: 'How far the rod travels. The body is as long as the stroke plus its end caps, so a longer stroke makes a longer machine.' },
    plateWidth: { type: 'number', default: 0.16, min: 0.02, max: 1, step: 0.01, unit: 'm', label: 'Plate width', desc: 'Width of the push plate on the rod end, across the direction of travel.' },
    plateHeight: { type: 'number', default: 0.1, min: 0.02, max: 0.6, step: 0.01, unit: 'm', label: 'Plate height', desc: 'Height of the push plate, centred on the rod.' },
    stand: { type: 'boolean', default: true, label: 'Stand', desc: 'Draw a post from the cylinder down to the floor. Turn it off when the cylinder is fixed to another machine or turned to point up or down.' },
    standHeight: { type: 'number', default: STAND_DEFAULT, min: 0.05, max: 4, step: 0.01, unit: 'm', rest: 'surfaceBelow', label: 'Stand height', visibleWhen: { param: 'stand', is: true }, desc: 'From the rod down to whatever the stand is on. Set when the cylinder is dropped or snapped.' },
    extendSpeed: { type: 'number', default: 0.3, min: 0.01, max: 3, step: 0.01, unit: 'm/s', label: 'Extend speed', group: 'Motion', desc: 'Rod speed on the way out, as set on the flow control at the cylinder.' },
    retractSpeed: { type: 'number', default: 0.3, min: 0.01, max: 3, step: 0.01, unit: 'm/s', label: 'Retract speed', group: 'Motion', desc: 'Rod speed on the way back.' },
    extended: { type: 'boolean', default: false, label: 'Extended', group: 'Start state', desc: 'Start with the rod out. Use moves it by hand. While a program drives the coil tags, the program owns it.' },
    valve: {
      type: 'enum', default: 'single', label: 'Valve', group: 'Comms',
      desc: 'The valve that feeds the cylinder, which decides what the coil tags do and what happens when they drop.',
      options: [
        { value: 'single', label: 'One coil, spring return' },
        { value: 'double', label: 'Two coils, holds its last position' },
        { value: 'centre', label: 'Two coils, closed centre' },
      ],
    },
    extendTag: { type: 'tag', dir: 'in', stType: 'BOOL', autoWhenDriven: true, default: '', label: 'Extend coil tag', group: 'Comms', desc: 'The coil that sends the rod out. With a one-coil valve the rod comes back when it drops.' },
    retractTag: { type: 'tag', dir: 'in', stType: 'BOOL', autoWhenDriven: true, default: '', label: 'Retract coil tag', group: 'Comms', visibleWhen: { param: 'valve', is: ['double', 'centre'] }, desc: 'The coil that brings the rod back.' },
    airTag: { type: 'tag', dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: 'Air supply tag', group: 'Comms', desc: 'The valve that feeds air to the cell. While it is false the cylinder stops where it is. Until a program drives it, air is always on.' },
    extendedTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Extended switch tag', group: 'Comms', desc: 'True while the rod is all the way out.' },
    retractedTag: { type: 'tag', dir: 'out', stType: 'BOOL', default: '', label: 'Retracted switch tag', group: 'Comms', desc: 'True while the rod is all the way in.' },
    airSetup: { type: 'string', default: '', hidden: true, label: 'Air hardware', desc: 'The product chosen for this cylinder, by its id in a catalogue.' },
  },
  rig(p) {
    const bodyLen = p.stroke + ENDS
    return {
      links: [
        // the plate and rod, drawn by geometry(); the plate is the solid that meets cargo
        { name: 'plate', shape: { kind: 'frame' }, offset: [0, 0, 0] },
        { name: 'plateBody', parent: 'plate', hidden: true, shape: { kind: 'box', size: [p.plateWidth, p.plateHeight, PLATE] }, offset: [0, 0, PLATE / 2] },
        { name: 'barrelBody', hidden: true, shape: { kind: 'box', size: [p.bore * 0.0013 + 0.006, p.bore * 0.0013 + 0.006, bodyLen] }, offset: [0, 0, PLATE + NECK + bodyLen / 2] },
        { name: 'outLed', shape: { kind: 'box', size: [0.006, 0.003, 0.006] }, collision: 'none', offset: [0, p.bore * 0.00065 + 0.0115, PLATE + NECK + 0.045], lamps: [{ emissive: [1, 0.55, 0.05], offColor: [0.06, 0.04, 0.01] }] },
        { name: 'inLed', shape: { kind: 'box', size: [0.006, 0.003, 0.006] }, collision: 'none', offset: [0, p.bore * 0.00065 + 0.0115, PLATE + NECK + bodyLen - 0.045], lamps: [{ emissive: [1, 0.55, 0.05], offColor: [0.06, 0.04, 0.01] }] },
      ],
      joints: [{ name: 'rod', link: 'plate', type: 'prismatic', axis: [0, 0, -1], min: 0, max: 1, maxParam: { param: 'stroke' } }],
      bounds: {
        length: Math.max(p.plateWidth, 0.14),
        width: p.stroke + PLATE + NECK + ENDS + TAIL,
        centerZ: (p.stroke + PLATE + NECK + ENDS + TAIL) / 2,
        top: Math.max(0.1, p.plateHeight / 2),
        bottom: -p.standHeight,
      },
    }
  },
  geometry(g, p) {
    const S = p.stroke
    const half = p.bore * 0.00065 + 0.003 // half the body's width
    const rodR = Math.min(p.rodDiameter / 2000, half * 0.6)
    const front = PLATE + NECK
    const len = S + ENDS
    const back = front + len
    const capLen = 0.028
    const zlathe = (r, a, b, y) => g.lathe([[0, a], [r, a], [r, b], [0, b]], { axis: 'z', center: [0, y || 0, 0], segments: 28 })
    const caps = [
      g.bevelBox([half * 2, half * 2, capLen], [0, 0, front + capLen / 2], 0.0015),
      g.bevelBox([half * 2, half * 2, capLen], [0, 0, back - capLen / 2], 0.0015),
      zlathe(Math.min(half * 0.75, rodR * 1.9), front - 0.008, front + 0.002),
    ]
    const barrel = [zlathe(half * 0.92, front + capLen - 0.001, back - capLen + 0.001)]
    // the push-in fittings and the tube from each port, run back along the body
    const fit = half + 0.012
    const fittings = [], tubes = []
    for (const z of [front + capLen / 2, back - capLen / 2]) {
      fittings.push(g.cylinder(0.005, 0.016, [half * 0.5, half + 0.006, z], { axis: 'y', segments: 14 }))
      tubes.push(g.sweep([[0.003, 0], [0.0021, 0.0021], [0, 0.003], [-0.0021, 0.0021], [-0.003, 0], [-0.0021, -0.0021], [0, -0.003], [0.0021, -0.0021]],
        [[half * 0.5, fit, z], [half * 0.5, fit + 0.014, z + 0.004], [half * 0.5, fit + 0.02, z + 0.016], [half * 0.5, fit + 0.02, back + TAIL]], { caps: true, frame: 'transport' }))
    }
    // the two end-position switches; their lamps are rig links
    const sw = [front + 0.045, back - 0.045].map((z) => g.bevelBox([0.01, 0.008, 0.024], [0, half + 0.003, z], 0.001))
    const rod = [zlathe(rodR, PLATE - 0.001, front + 0.02 + S)]
    const pw = p.plateWidth, ph = p.plateHeight
    const out = [
      { desc: g.merge(...caps, ...fittings), material: 'cap' },
      { desc: g.merge(...barrel), material: 'barrel' },
      { desc: g.merge(...tubes), material: 'tube' },
      { desc: g.merge(...sw), material: 'pad' },
      { desc: g.merge(...rod), material: 'rod', link: 'plate' },
      { desc: g.bevelBox([pw, ph, PLATE * 0.6], [0, 0, PLATE * 0.7], 0.001), material: 'plate', link: 'plate' },
      { desc: g.bevelBox([pw * 0.96, ph * 0.96, PLATE * 0.42], [0, 0, PLATE * 0.21], 0.001), material: 'pad', link: 'plate' },
    ]
    if (p.stand) {
      const mid = front + len / 2
      const floor = -p.standHeight
      out.push({
        desc: g.merge(
          g.bevelBox([Math.max(half * 2.6, 0.06), 0.01, Math.min(len * 0.8, 0.3)], [0, -half - 0.005, mid], 0.001),
          g.bevelBox([0.05, Math.max(0.01, -half - 0.01 - floor - 0.01), 0.05], [0, (-half - 0.01 + floor + 0.01) / 2, mid], 0.002),
          g.bevelBox([0.14, 0.01, 0.14], [0, floor + 0.005, mid], 0.001),
        ),
        material: 'stand',
      })
    }
    return out
  },
  step(ctx) {
    const P = ctx.params
    const S = P.stroke
    const twoCoils = P.valve !== 'single'
    if (P.extended !== lastExtended) {
      hand = lastExtended = P.extended
      want = hand ? 1 : -1
      if (pos === null) pos = hand ? S : 0
    }
    if (ctx.used()) {
      hand = !hand
      want = hand ? 1 : -1
    }
    // the coils rule while a program drives either of them; a hand press is then undone the same tick
    const outDriven = ctx.tagDriven(P.extendTag)
    const inDriven = twoCoils && ctx.tagDriven(P.retractTag)
    if (outDriven || inDriven) {
      const a = outDriven && ctx.readTag(P.extendTag)
      const b = inDriven && ctx.readTag(P.retractTag)
      if (!twoCoils) want = a ? 1 : -1
      else if (P.valve === 'centre') want = a === b ? 0 : a ? 1 : -1
      else if (a !== b) want = a ? 1 : -1
      if (want !== 0) hand = want > 0
    }
    const air = !ctx.tagDriven(P.airTag) || ctx.readTag(P.airTag)
    pos = ctx.clamp(pos, 0, S) // the stroke can be edited while the preview runs
    if (air && want > 0) pos = ctx.approach(pos, S, P.extendSpeed * ctx.dt)
    if (air && want < 0) pos = ctx.approach(pos, 0, P.retractSpeed * ctx.dt)
    ctx.joints.rod = pos
    ctx.report('extended', hand)
    const atOut = pos >= S - AT_END
    const atIn = pos <= AT_END
    ctx.lamps.outLed = atOut
    ctx.lamps.inLed = atIn
    if (P.extendedTag) ctx.writeTag(P.extendedTag, atOut)
    if (P.retractedTag) ctx.writeTag(P.retractedTag, atIn)
  },
})
