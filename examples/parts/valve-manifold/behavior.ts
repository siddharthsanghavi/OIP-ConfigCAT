// Valve Manifold - a row of solenoid valves on one base with a fieldbus head, as it sits in a machine: one air feed,
// two outlets and two coils a station, and a lamp for each coil.
//
// The program sends the whole row as one number, a bit a coil, the way a fieldbus valve terminal takes it: station 1
// is bits 0 and 1 (coil A, coil B), station 2 is bits 2 and 3, and so on. The lamps show the coils that are on. The
// manifold does not feed the cylinders: each cylinder has its own coil tags, which the program sets from the same logic.
//
// Frame: the origin is under the middle of the head. The stations run from it along +X and the outlets face +Z.
//
// This is the part's source. `npm run build-parts` writes behavior.ts and rig.json from it.

const MAX = 16 // stations; two coils each fill the 32 bits of the word
const PITCH = 0.0125 // station width (m)
const HEAD = 0.045 // fieldbus head length
const END = 0.012 // end plate length
const DEPTH = 0.07
const BASE_H = 0.025
const VALVE_H = 0.045
const LAMPS = Array.from({ length: MAX * 2 }, (_, i) => 'coil' + i)

definePart({
  lamps: LAMPS,
  params: {
    stations: { type: 'number', default: 8, min: 2, max: MAX, step: 1, label: 'Stations', desc: 'How many valves are on the base. Each has two coils, so 16 stations fill the 32 bits of the coil word.' },
    coils: { type: 'number', default: 0, min: 0, max: 4294967295, step: 1, label: 'Coils on', group: 'Start state', desc: 'Which coils are on, one bit each: station 1 is bits 0 and 1, station 2 bits 2 and 3. A program driving the tag below replaces this value.' },
    coilTag: { type: 'tag', dir: 'in', stType: 'DINT', autoWhenDriven: true, setpointFor: 'coils', default: '', label: 'Coil word tag', group: 'Comms', desc: 'The program writes all the coils here as one number, a bit a coil, as it would to a fieldbus valve terminal.' },
    airSetup: { type: 'string', default: '', hidden: true, label: 'Air hardware', desc: 'The product chosen for this manifold, by its id in a catalogue.' },
  },
  geometry(g, p) {
    const n = Math.round(p.stations)
    const len = HEAD + END + n * PITCH
    const x0 = -HEAD / 2
    const end = x0 + len
    const base = [g.bevelBox([n * PITCH + END, BASE_H, DEPTH], [x0 + HEAD + (n * PITCH + END) / 2, BASE_H / 2, 0], 0.001), g.bevelBox([END, BASE_H + 0.02, DEPTH], [end - END / 2, (BASE_H + 0.02) / 2, 0], 0.001)]
    const valves = [], ports = [], rings = []
    for (let i = 0; i < n; i++) {
      const x = x0 + HEAD + (i + 0.5) * PITCH
      valves.push(g.bevelBox([PITCH - 0.001, VALVE_H, DEPTH - 0.01], [x, BASE_H + VALVE_H / 2, -0.005], 0.001))
      for (const y of [0.0075, 0.0185]) {
        ports.push(g.cylinder(0.0045, 0.012, [x, y, DEPTH / 2 + 0.005], { axis: 'z', segments: 12 }))
        rings.push(g.cylinder(0.0038, 0.003, [x, y, DEPTH / 2 + 0.0122], { axis: 'z', segments: 12 }))
      }
    }
    ports.push(g.cylinder(0.008, 0.02, [end, 0.02, 0], { axis: 'x', segments: 16 })) // the air feed
    const head = [g.bevelBox([HEAD - 0.001, BASE_H + VALVE_H, DEPTH], [x0 + HEAD / 2, (BASE_H + VALVE_H) / 2, 0], 0.002)]
    // the head's round connectors: fieldbus in, fieldbus out, power
    for (const [dx, y] of [[-0.011, 0.05], [0.011, 0.05], [0, 0.024]]) ports.push(g.cylinder(0.007, 0.012, [x0 + HEAD / 2 + dx, y, DEPTH / 2 + 0.005], { axis: 'z', segments: 20 }))
    return [
      { desc: g.merge(...base), material: 'base' },
      { desc: g.merge(...valves), material: 'valve' },
      { desc: g.merge(...head), material: 'head' },
      { desc: g.merge(...ports), material: 'brass' },
      { desc: g.merge(...rings), material: 'ring' },
    ]
  },
  react(ctx) {
    const n = Math.round(ctx.params.stations) * 2
    const auto = ctx.tagDriven(ctx.params.coilTag)
    const word = Math.round(auto ? ctx.readNumber(ctx.params.coilTag) : ctx.params.coils)
    ctx.report('coils', word >>> 0) // bit 31 makes a DINT negative
    for (let i = 0; i < LAMPS.length; i++) ctx.lamps[LAMPS[i]] = i < n && ((word >>> i) & 1) === 1
  },
})
