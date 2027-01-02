// XPlanar Table: a table of square motor tiles with flat magnetic movers floating over it. A mover travels to any
// station on the table by itself, turns to the station's angle there, and never touches another one.
//
// The program's side is two whole numbers a mover: the station it should go to, and the station it stands at (0 while
// it travels). Everything between the two is the part's: the route, the braking, and who goes first.
//
// Traffic works on whole tiles. Every mover size fits inside one tile, so a mover holds the tile it stands on and
// claims the ones ahead of it before it drives onto them. Two movers can then never overlap, whatever their speed. A
// mover claims only as far ahead as it needs to brake, so it runs through a clear stretch without slowing.
//
// Or the movers only show where real ones stand ('control' = mirror): their PLC gives each position, and the routing and
// the traffic here are left out, since the real system does both.
//
// Tile and mover sizes, loads, the 2 m/s and the 10 m/s2 are Beckhoff's published ones (docs/xplanar-table.md). The shapes
// are drawn here, not taken from a maker's model.
//
// This is the part's source. `npm run build-parts` writes behavior.ts and rig.json from it.

import { axisReading, mirrorAxis, mirrorState } from '../_shared/axisMirror.js'

const TILE = 0.24
const TILE_H = 0.067
const MOVER_H = 0.012
const MAX_MOVERS = 8
const MAX_TILES = 16
// The sizes offered, in metres (x, z), with the load each is rated for.
const SIZES = [
  { value: '113x113', x: 0.113, z: 0.113, kg: 0.6 },
  { value: '115x155', x: 0.115, z: 0.155, kg: 0.8 },
  { value: '127x127', x: 0.127, z: 0.127, kg: 1 },
  { value: '155x155', x: 0.155, z: 0.155, kg: 1.8 },
  { value: '155x235', x: 0.155, z: 0.235, kg: 3 },
  { value: '235x235', x: 0.235, z: 0.235, kg: 4.5 },
]
const sizeOf = (v) => SIZES.find((s) => s.value === v) || SIZES[3]
const count = (v, max) => Math.max(1, Math.min(max, Math.round(v)))
const DEFAULT_STATIONS = [
  [1, 1, 1, 0],
  [2, 3, 1, 0],
  [3, 6, 1, 0],
  [4, 6, 4, 90],
  [5, 3, 4, 0],
  [6, 1, 4, 0],
]

const D2R = Math.PI / 180
const EPS = 1e-6
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]
const RETRY = 0.1 // s between route searches while a mover is held up
const STEP_ASIDE = 0.5 // s a mover that made way stays there, so the one it let through is gone before it returns
const BLOCKED_AFTER = 2 // s held up before the blocked tag says so
const SETTLED = 0.25 // s a mirrored mover stands before its load is let go
const PARK = -40 // where a mirrored mover with no position yet stands: under the floor
const TURN_COST = 1.5 // tiles a corner is worth: a mover stops on it
const BUSY_COST = 3 // tiles it is worth going round one that is on the move and about to clear

let nx = 0
let nz = 0
let own = [] // tile -> the mover holding it, or -1
let movers = null
let mirrors = null // mirror: what each mover last read, and how long it has stood

const colOf = (c) => c % nx
const rowOf = (c) => Math.floor(c / nx)
const xOf = (c) => (colOf(c) - (nx - 1) / 2) * TILE
const zOf = (c) => (rowOf(c) - (nz - 1) / 2) * TILE
// the tile next to `c` in direction d, or -1 off the table
const next = (c, d) => {
  const x = colOf(c) + DIRS[d][0]
  const z = rowOf(c) + DIRS[d][1]
  return x < 0 || z < 0 || x >= nx || z >= nz ? -1 : z * nx + x
}
// the row of the station with this number
const stationOf = (stations, n) => stations.find((r) => Math.round(r[0]) === n)
// the tile a station stands on, or -1 when it is not on the table
const tileOf = (row) => {
  if (!row) return -1
  const x = Math.round(row[1]) - 1
  const z = Math.round(row[2]) - 1
  return x < 0 || z < 0 || x >= nx || z >= nz ? -1 : z * nx + x
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const isSquare = (a) => Math.abs(wrap(a * 4)) < 1e-4 // a multiple of 90 degrees

const free = (c, m) => own[c] === -1 || own[c] === m.i
const moving = (m) => m.end !== m.c
// standing where it was sent: nothing may push it off, since a machine may be working on its load
const settled = (m) => m.goal > 0 && m.at === m.goal

// The cheapest route from a tile to a goal test, counted in tiles and corners. `cost(c)` is what entering a tile costs,
// or -1 for one it may not enter. Returns the tiles after `from`, or null.
function route(from, dir, isGoal, cost) {
  const n = nx * nz
  const best = new Array(n * 4).fill(Infinity)
  const came = new Array(n * 4).fill(-1)
  const done = new Array(n * 4).fill(false)
  const open = []
  for (let d = 0; d < 4; d++) { best[from * 4 + d] = d === dir ? 0 : TURN_COST; open.push(from * 4 + d) }
  while (open.length) {
    let k = 0
    for (let i = 1; i < open.length; i++) if (best[open[i]] < best[open[k]]) k = i
    const s = open[k]
    open[k] = open[open.length - 1]
    open.pop()
    if (done[s]) continue
    done[s] = true
    const c = s >> 2
    const d = s & 3
    if (c !== from && isGoal(c)) {
      const path = []
      for (let at = s; at >> 2 !== from; at = came[at]) path.push(at >> 2)
      return path.reverse()
    }
    for (let e = 0; e < 4; e++) {
      const to = next(c, e)
      if (to < 0) continue
      const w = cost(to)
      if (w < 0) continue
      const t = best[s] + 1 + w + (e === d ? 0 : TURN_COST)
      const q = to * 4 + e
      if (t < best[q]) { best[q] = t; came[q] = s; open.push(q) }
    }
  }
  return null
}

// Ask a standing mover to make way for `by`: to the nearest clear tile outside `keep`. One standing at its station, or
// sent off before `by`, stays. When it is boxed in, whoever stands in its way out is asked in turn.
function makeWay(e, by, keep, depth) {
  if (moving(e) || settled(e) || e.path.length || e.turning || e.order < by.order || e === by) return
  const clear = route(e.c, e.dir, (c) => !keep[c], (c) => (free(c, e) ? (keep[c] ? 1 : 0) : -1))
  if (clear) { e.path = clear; e.aside = true; return }
  if (depth <= 0) return
  // the way out leads through others: ask the first of them, and keep the tiles up to it clear as well
  const out = route(e.c, e.dir, (c) => !keep[c] && own[c] === -1, (c) => {
    if (free(c, e)) return keep[c] ? 1 : 0
    const o = movers[own[c]]
    return settled(o) || o.order < by.order ? -1 : BUSY_COST
  })
  if (!out) return
  const wider = keep.slice()
  wider[e.c] = true
  for (const c of out) {
    wider[c] = true
    if (free(c, e)) continue
    if (own[c] !== by.i) { makeWay(movers[own[c]], by, wider, depth - 1); return }
    // the one asking stands in the only way out (the two want each other's tiles): it steps back first
    for (const k of out) wider[k] = true
    const back = route(by.c, by.dir, (k) => !wider[k], (k) => (free(k, by) ? (wider[k] ? 1 : 0) : -1))
    if (back) { by.path = back; by.aside = true }
    return
  }
}

// The tiles around `c` that are on the table, `c` among them
function around(c) {
  const out = []
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      const cx = colOf(c) + x
      const cz = rowOf(c) + z
      if (cx >= 0 && cz >= 0 && cx < nx && cz < nz) out.push(cz * nx + cx)
    }
  }
  return out
}

// Ask everyone standing on the tiles around a mover to leave them
function clearAround(m) {
  const near = around(m.c)
  const keep = new Array(nx * nz).fill(false)
  for (const c of near) keep[c] = true
  for (const c of near) if (!free(c, m)) makeWay(movers[own[c]], m, keep, MAX_MOVERS)
}

// Turn on the spot toward `to`, asking whoever is in the way to move when `ask` is set. A mover wider across its corners than a tile swings over its neighbours, so it takes
// those tiles first and keeps them until it stands square again. True once it is there.
function turn(m, to, size, rate, dt, ask) {
  const left = wrap(to - m.angle)
  if (Math.abs(left) < 1e-4) { m.angle = wrap(to); m.turning = false; return true }
  if (Math.hypot(size.x, size.z) > TILE) {
    const near = around(m.c)
    if (!near.every((c) => free(c, m))) {
      if (ask && m.retry <= 0) {
        m.retry = RETRY
        clearAround(m)
      }
      return false
    }
    for (const c of near) own[c] = m.i
  }
  m.turning = true
  m.angle = wrap(m.angle + Math.max(-rate * dt, Math.min(rate * dt, left)))
  return false
}

// A standing mover with somewhere to go: find its way, or clear it. One that has `turning` to do first and no room
// here goes by way of the nearest tile with room.
function plan(m, goal, turning) {
  // round whoever is standing; through whoever is moving, at a price, since they will be gone
  const cost = (c) => (free(c, m) ? 0 : moving(movers[own[c]]) ? BUSY_COST : -1)
  if (turning) {
    const room = route(m.c, m.dir, (c) => around(c).every((k) => free(k, m)), cost)
    if (room) { m.path = room; return }
    if (m.c === goal) { clearAround(m); return }
  }
  m.path = route(m.c, m.dir, (c) => c === goal, cost) || []
  if (m.path.length) return
  const pushable = (c) => (free(c, m) ? 0 : settled(movers[own[c]]) ? -1 : BUSY_COST)
  const through = route(m.c, m.dir, (c) => c === goal, pushable)
  if (!through) return
  const keep = new Array(nx * nz).fill(false)
  keep[m.c] = true
  for (const c of through) keep[c] = true
  for (const c of through) {
    if (free(c, m)) continue
    makeWay(movers[own[c]], m, keep, MAX_MOVERS)
    break
  }
}

// Claim the next tile of the route if it lies straight on (or the mover stands still) and nobody holds it.
function claim(m) {
  if (!m.path.length) return false
  const to = m.path[0]
  let d = 0
  while (d < 4 && next(m.end, d) !== to) d++
  if (d === 4) { m.path = []; return false }
  if ((moving(m) && d !== m.dir) || !free(to, m)) return false
  m.dir = d
  m.end = to
  own[to] = m.i
  m.path.shift()
  return true
}

// Mirror: every mover where its real one stands. The real system's Y runs to the left of its X seen from above, and its
// C turns from X toward Y, so Y runs toward -Z here.
function mirrorMovers(ctx, link) {
  const p = ctx.params
  const dt = ctx.dt
  if (!mirrors) mirrors = Array.from({ length: ctx.arrayCount(link) }, () => ({ x: mirrorState(), y: mirrorState(), c: mirrorState(), at: null, still: 0 }))
  const w = count(p.tilesX, MAX_TILES) * TILE
  const d = count(p.tilesY, MAX_TILES) * TILE
  mirrors.forEach((m, i) => {
    const n = i + 1
    const x = mirrorAxis(m.x, axisReading(ctx, p['posX' + n + 'Tag'], 1000, p.zeroX), 0, dt)
    const y = mirrorAxis(m.y, axisReading(ctx, p['posY' + n + 'Tag'], 1000, p.zeroY), 0, dt)
    const c = mirrorAxis(m.c, axisReading(ctx, p['posC' + n + 'Tag'], 1 / D2R, 0), 2 * Math.PI, dt) || 0
    if (x === null || y === null) { ctx.setSubPose(link, { position: [0, PARK - i, 0] }, i); return }
    const at = [x, y, c]
    const stands = m.at !== null && at.every((v, k) => Math.abs(v - m.at[k]) < 1e-4 * dt)
    m.at = at
    m.still = stands ? m.still + dt : 0
    ctx.setSubPose(link, { position: [x - w / 2, p.flyHeight + MOVER_H / 2, d / 2 - y], rotation: [0, c, 0] }, i)
    ctx.setGrip(link, p.holdLoad && m.still < SETTLED, i)
  })
}

const mirrored = { visibleWhen: { param: 'control', is: 'mirror' } }
const sent = { visibleWhen: { param: 'control', is: 'stations' } }
const moverParams = {}
for (let i = 1; i <= MAX_MOVERS; i++) {
  const group = 'Comms/Mover ' + i
  moverParams['go' + i + 'Tag'] = { type: 'tag', dir: 'in', stType: 'INT', default: '', label: 'Mover ' + i + ' go to station tag', group, ...sent, desc: 'The number of the station to travel to. The mover sets off when the number changes. 0, or a number with no station on the table, leaves it where it was last sent.' }
  moverParams['at' + i + 'Tag'] = { type: 'tag', dir: 'out', stType: 'INT', default: '', label: 'Mover ' + i + ' at station tag', group, ...sent, desc: 'The number of the station it stands at, turned to that station\'s angle. 0 while it travels. It has arrived when this equals the number it was sent.' }
  moverParams['x' + i + 'Tag'] = { type: 'tag', dir: 'out', stType: 'REAL', unit: 'mm', default: '', label: 'Mover ' + i + ' X tag', group, ...sent, desc: 'Its centre along the table, measured from the outer corner of tile 1, 1.' }
  moverParams['y' + i + 'Tag'] = { type: 'tag', dir: 'out', stType: 'REAL', unit: 'mm', default: '', label: 'Mover ' + i + ' Y tag', group, ...sent, desc: 'Its centre across the table, measured from the outer corner of tile 1, 1.' }
  for (const [k, what] of [['X', 'X position, in millimetres'], ['Y', 'Y position, in millimetres'], ['C', 'turn about the vertical (C), in degrees']]) {
    moverParams['pos' + k + i + 'Tag'] = { type: 'tag', dir: 'in', stType: 'REAL', holdOnLoss: true, unit: k === 'C' ? '°' : 'mm', default: '', label: 'Mover ' + i + ' real ' + k + ' tag', group, ...mirrored, desc: 'The real mover\'s ' + what + ', by its name on the PLC. ' + (k === 'C' ? 'Leave it empty for a mover that does not turn.' : 'The mover is not shown until the PLC has answered for X and Y, and stays where it is when the PLC goes away.') }
  }
}

definePart({
  manifest: {
    id: 'oip.xplanar-table',
    name: 'XPlanar Table',
    category: 'Equipment',
    materials: [
      { id: 'tile', color: [0.035, 0.037, 0.042], metalness: 0.2, roughness: 0.35 },
      { id: 'housing', color: [0.3, 0.31, 0.33], metalness: 0.8, roughness: 0.45 },
      { id: 'frame', color: [0.42, 0.43, 0.45], metalness: 0.7, roughness: 0.5 },
      { id: 'foot', color: [0.03, 0.03, 0.03], metalness: 0, roughness: 0.8 },
      { id: 'mover', color: [0.62, 0.64, 0.67], metalness: 0.75, roughness: 0.38 },
      { id: 'bumper', color: [0.02, 0.02, 0.022], metalness: 0, roughness: 0.7 },
    ],
  },
  rig(p) {
    const w = p.tilesX * TILE
    const d = p.tilesY * TILE
    return {
      links: [
        // the tiles, as one solid: a load set down beside a mover lies on them
        { name: 'table', hidden: true, shape: { kind: 'box', size: [w, TILE_H, d] }, offset: [0, -TILE_H / 2, 0] },
        // one row of movers per size, and only the chosen size's row exists, so a mover is solid at its real size.
        // At rest the row stands along the table; the behavior puts each on its tile from the first step.
        ...SIZES.map((size) => ({
          name: 'mover' + size.value,
          shape: { kind: 'frame' },
          offset: [0, 0.002 + MOVER_H / 2, 0],
          collision: { box: [size.x, MOVER_H, size.z] },
          friction: 1,
          showParam: 'moverSize=' + size.value,
          array: { count: 'movers', step: [TILE, 0, 0], centered: true, posable: true },
          // the product nest: what stands on the mover is held while it travels
          grip: { zone: { size: [size.x, 0.4, size.z], offset: [0, 0.2 + MOVER_H / 2, 0] } },
        })),
      ],
      joints: [],
      bounds: { length: w, width: d, top: 0.05, bottom: -p.standHeight },
    }
  },
  params: {
    tilesX: { type: 'number', default: 6, min: 1, max: MAX_TILES, step: 1, label: 'Tiles along', group: 'Size', desc: 'Number of 240 x 240 mm motor tiles along the table.' },
    tilesY: { type: 'number', default: 4, min: 1, max: MAX_TILES, step: 1, label: 'Tiles across', group: 'Size', desc: 'Number of 240 x 240 mm motor tiles across the table. Movers can pass each other only where the table is at least two tiles wide.' },
    standHeight: { type: 'number', unit: 'm', default: 0.9, min: 0.1, max: 2.5, step: 0.01, label: 'Stand height', rest: 'surfaceBelow', desc: 'Height of the tile surface above the floor.' },
    movers: { type: 'number', default: 4, min: 1, max: MAX_MOVERS, step: 1, label: 'Movers', desc: 'How many movers run on the table. Each starts on the station with its own number. Leave at least one tile free, or none of them can move.' },
    moverSize: { type: 'enum', default: '155x155', options: SIZES.map((s) => ({ value: s.value, label: s.x * 1000 + ' x ' + s.z * 1000 + ' mm, ' + s.kg + ' kg load' })), label: 'Mover size', desc: 'Size of every mover, with the load it is rated for. The load is not checked. The two largest sizes turn only while the tiles around them are clear, and keep those tiles to themselves while they stand at an angle that is not a multiple of 90 degrees.' },
    control: {
      type: 'enum', default: 'stations', label: 'Control', group: 'Motion',
      desc: 'Who decides where the movers go. Stations: the program names a station and the table finds the way. Show real movers: each stands where a mover of a real or simulated table stands, and nothing is commanded.',
      options: [
        { value: 'stations', label: 'Go to stations' },
        { value: 'mirror', label: 'Show real movers (their PLC gives the positions)' },
      ],
    },
    zeroX: { type: 'number', unit: 'mm', default: 0, min: -1e6, max: 1e6, step: 1, label: 'X at the corner', group: 'Motion', ...mirrored, desc: 'What a real mover\'s X reads at the corner of the table it is counted from: the left end, at the front. X runs along the table from there, and Y away from the front.' },
    zeroY: { type: 'number', unit: 'mm', default: 0, min: -1e6, max: 1e6, step: 1, label: 'Y at the corner', group: 'Motion', ...mirrored, desc: 'What a real mover\'s Y reads at that corner.' },
    speed: { type: 'number', ...sent, unit: 'm/s', default: 1, min: 0.05, max: 2, step: 0.05, label: 'Speed', group: 'Motion', desc: 'Top speed of every mover.' },
    accel: { type: 'number', ...sent, unit: 'm/s²', default: 5, min: 0.5, max: 10, step: 0.5, label: 'Acceleration', group: 'Motion', desc: 'How hard movers speed up and brake. A mover stops on each corner of its route, so this sets much of the travel time on a small table.' },
    turnSpeed: { type: 'number', ...sent, unit: '°/s', default: 180, min: 10, max: 720, step: 10, label: 'Turn speed', group: 'Motion', desc: 'How fast a mover turns to the angle of its station, after it has arrived.' },
    flyHeight: { type: 'number', unit: 'm', default: 0.002, min: 0.001, max: 0.005, step: 0.0005, label: 'Flying height', group: 'Motion', desc: 'The gap a mover floats above the tiles.' },
    holdLoad: { type: 'boolean', default: true, label: 'Hold the load while travelling', desc: 'Movers carry a nest that holds the load from setting off until arrival. Off, the load only rests on the mover and slides when it speeds up too hard.' },
    stations: { type: 'numberList', ...sent, columns: ['station', 'tile along', 'tile across', '°'], arity: 4, default: DEFAULT_STATIONS, label: 'Stations', group: 'Motion', desc: 'The places movers are sent to: the number a program sends a mover to it by (1 or more), the tile, counted from 1, and the angle to stand at.' },
    cycle: { type: 'boolean', ...sent, default: true, label: 'Run by itself', desc: 'Movers no program drives go round the stations in order. Off, they wait where they start.' },
    dwell: { type: 'number', unit: 's', default: 1, min: 0, max: 60, step: 0.5, label: 'Stop time', visibleWhen: { param: 'cycle', is: true }, desc: 'How long a mover running by itself stands at each station.' },
    enableTag: { type: 'tag', ...sent, dir: 'in', stType: 'BOOL', onlyWhenDriven: true, default: '', label: 'Enable tag', group: 'Comms', desc: 'Movers travel only while this is true. Drop it and they brake and hold their place, and carry on when it comes back. Until a program drives it, they are enabled.' },
    blockedTag: { type: 'tag', ...sent, dir: 'out', stType: 'BOOL', default: '', label: 'Blocked tag', group: 'Comms', desc: 'True while a mover has been unable to go on for more than two seconds, usually because another one stands on its station or across the only way there.' },
    ...moverParams,
  },
  geometry(g, p) {
    const w = p.tilesX * TILE
    const d = p.tilesY * TILE
    const size = sizeOf(p.moverSize)
    const link = 'mover' + size.value
    const at = []
    for (let x = 0; x < p.tilesX; x++) for (let z = 0; z < p.tilesY; z++) at.push({ position: [(x - (p.tilesX - 1) / 2) * TILE, 0, (z - (p.tilesY - 1) / 2) * TILE] })
    const box = (sx, sy, sz, x, y, z) => g.box([sx, sy, sz], [x, y, z])
    const under = -TILE_H
    const rail = 0.06
    const frame = []
    const feet = []
    const legTop = under - rail
    for (const s of [-1, 1]) {
      frame.push(box(w, rail, rail, 0, under - rail / 2, s * (d / 2 - rail / 2)))
      if (d > 2 * rail) frame.push(box(rail, rail, d - 2 * rail, s * (w / 2 - rail / 2), under - rail / 2, 0))
    }
    const bays = Math.max(1, Math.ceil(w / 1.5))
    if (p.standHeight + legTop > 0.03) {
      for (let i = 0; i <= bays; i++) {
        const x = -w / 2 + rail / 2 + ((w - rail) * i) / bays
        for (const s of [-1, 1]) {
          const z = s * (d / 2 - rail / 2)
          frame.push(box(rail, p.standHeight + legTop - 0.02, rail, x, (legTop - p.standHeight + 0.02) / 2, z))
          feet.push(box(0.09, 0.02, 0.09, x, -p.standHeight + 0.01, z))
        }
      }
    }
    const out = [
      // 1 mm joints between the tiles
      { desc: g.box([TILE - 0.001, 0.003, TILE - 0.001], [0, -0.0015, 0]), material: 'tile', instances: at },
      { desc: g.box([TILE - 0.003, TILE_H - 0.003, TILE - 0.003], [0, -(TILE_H + 0.003) / 2, 0]), material: 'housing', instances: at },
      { desc: g.merge(...frame), material: 'frame' },
      // the mover: a plate in a bumper frame
      { desc: g.bevelBox([size.x - 0.008, MOVER_H, size.z - 0.008], [0, 0, 0], 0.001), material: 'mover', link },
      { desc: g.bevelBox([size.x, MOVER_H - 0.003, size.z], [0, -0.0005, 0], 0.002), material: 'bumper', link },
    ]
    if (feet.length) out.push({ desc: g.merge(...feet), material: 'foot' })
    return out
  },
  step(ctx) {
    const p = ctx.params
    const stations = p.stations
    const dt = ctx.dt
    const size = sizeOf(p.moverSize)
    const link = 'mover' + size.value
    if (p.control === 'mirror') { mirrorMovers(ctx, link); return }
    if (!movers) {
      nx = count(p.tilesX, MAX_TILES)
      nz = count(p.tilesY, MAX_TILES)
      own = new Array(nx * nz).fill(-1)
      movers = []
      const n = Math.min(ctx.arrayCount(link), nx * nz)
      for (let i = 0; i < n; i++) {
        // on the station with its number, else on the first tile nobody has
        const mine = stationOf(stations, i + 1)
        let c = tileOf(mine)
        const home = c >= 0 && own[c] === -1
        if (!home) c = own.indexOf(-1)
        own[c] = i
        movers.push({ i, c, end: c, x: xOf(c), z: zOf(c), v: 0, dir: 0, angle: home ? wrap((mine[3] || 0) * D2R) : 0, goal: home ? i + 1 : 0, at: home ? i + 1 : 0, sent: 0, order: Infinity, path: [], aside: false, turning: false, retry: 0, wait: 0, rest: 0 })
      }
    }
    const enabled = !ctx.tagDriven(p.enableTag) || ctx.readTag(p.enableTag) === true
    const accel = Math.max(0.1, p.accel)
    const rate = Math.max(1, p.turnSpeed) * D2R

    const send = (m, station) => {
      if (station === m.goal || tileOf(stationOf(stations, station)) < 0) return
      m.goal = station
      m.at = 0
      m.order = ctx.simTime + m.i * 1e-4 // first sent goes first
      if (!m.aside) m.path = [] // the tiles already claimed are driven out, then it looks for the new way
      m.wait = 0
      m.retry = 0
    }

    // where each is to go
    for (const m of movers) {
      const tag = p['go' + (m.i + 1) + 'Tag']
      if (ctx.tagDriven(tag)) {
        const to = Math.round(ctx.readNumber(tag))
        if (to !== m.sent) { m.sent = to; send(m, to) }
      } else if (p.cycle && enabled && stations.length > 1) {
        if (m.goal === 0) send(m, Math.round(stations[0][0]))
        else if (settled(m)) {
          m.rest += dt
          if (m.rest >= p.dwell) { m.rest = 0; send(m, Math.round(stations[(stations.indexOf(stationOf(stations, m.goal)) + 1) % stations.length][0])) }
        }
      }
    }

    // who goes first: the one sent first. It claims its tiles and clears its way before the others look at theirs
    const turns = movers.slice().sort((a, b) => a.order - b.order || a.i - b.i)
    let blocked = false
    for (const m of turns) {
      if (!enabled) {
        // brake where it is, still holding the tiles it had claimed
        m.v = Math.max(0, m.v - accel * dt)
      } else {
        m.retry -= dt
        const station = stationOf(stations, m.goal)
        const goal = m.goal > 0 ? tileOf(station) : -1
        const angle = goal >= 0 ? (station[3] || 0) * D2R : 0
        if (!moving(m) && !settled(m)) {
          if (m.aside && !m.path.length) { m.aside = false; m.retry = STEP_ASIDE }
          const wide = Math.hypot(size.x, size.z) > TILE
          // a wide mover whose station's angle is square turns to it wherever there is room on the way, since the
          // movers at the stations beside its own may leave none there
          const early = wide && !m.aside && goal >= 0 && isSquare(angle) && Math.abs(wrap(angle - m.angle)) > 1e-4
          if (goal >= 0 && m.c === goal && !m.path.length && !(early && !m.turning && around(m.c).some((c) => !free(c, m)))) {
            if (turn(m, angle, size, rate, dt, true)) { m.at = m.goal; m.order = Infinity }
          } else if (m.aside || goal >= 0) {
            if (early) turn(m, angle, size, rate, dt, false)
            // a mover too wide to travel at an angle stands square first
            const square = wide ? Math.round(m.angle / (Math.PI / 2)) * (Math.PI / 2) : m.angle
            if (!(early && m.turning) && turn(m, square, size, rate, dt, true)) {
              if (!m.aside && m.retry <= 0) { m.retry = RETRY; plan(m, goal, early) }
              // making way with the tile it was to take now taken: it is asked again, or goes on its own way
              if (!claim(m) && m.aside) { m.aside = false; m.path = [] }
            }
          }
        }
        if (moving(m)) {
          let left = Math.abs(xOf(m.end) - m.x) + Math.abs(zOf(m.end) - m.z)
          // claim on while the claimed stretch is too short to keep the speed up
          while (left < ((m.v + accel * dt) * (m.v + accel * dt)) / (2 * accel) + 2 * m.v * dt && claim(m)) left += TILE
          m.v = Math.min(m.v + accel * dt, p.speed, Math.sqrt(2 * accel * left))
        }
        const held = goal >= 0 && !settled(m) && !moving(m) && !m.turning
        m.wait = held ? m.wait + dt : 0
        if (m.wait > BLOCKED_AFTER) blocked = true
      }
      if (moving(m)) {
        const left = Math.abs(xOf(m.end) - m.x) + Math.abs(zOf(m.end) - m.z)
        const go = Math.min(m.v * dt, left)
        m.x += DIRS[m.dir][0] * go
        m.z += DIRS[m.dir][1] * go
        if (left - go < EPS) { m.c = m.end; m.x = xOf(m.c); m.z = zOf(m.c); m.v = 0 }
      }
    }

    // let go of the tiles each has driven off. One standing at an angle too wide for its tile keeps its neighbours
    for (const m of movers) {
      if (m.turning || (!moving(m) && Math.hypot(size.x, size.z) > TILE && !isSquare(m.angle))) continue
      const clear = (TILE + Math.max(size.x, size.z)) / 2
      for (let c = 0; c < own.length; c++) {
        if (own[c] !== m.i || c === m.c && !moving(m)) continue
        const dx = xOf(c) - m.x
        const dz = zOf(c) - m.z
        const ahead = moving(m) && dx * DIRS[m.dir][0] + dz * DIRS[m.dir][1] > 0 && Math.abs(dx * DIRS[m.dir][1]) + Math.abs(dz * DIRS[m.dir][0]) < EPS
        if (!ahead && Math.max(Math.abs(dx), Math.abs(dz)) >= clear) own[c] = -1
      }
    }

    for (const m of movers) {
      const n = m.i + 1
      ctx.setSubPose(link, { position: [m.x, p.flyHeight + MOVER_H / 2, m.z], rotation: [0, -m.angle, 0] }, m.i)
      ctx.setGrip(link, p.holdLoad && (moving(m) || m.turning || (m.goal > 0 && !settled(m))), m.i)
      if (p['at' + n + 'Tag']) ctx.writeNumber(p['at' + n + 'Tag'], m.at)
      if (p['x' + n + 'Tag']) ctx.writeNumber(p['x' + n + 'Tag'], (m.x + (nx * TILE) / 2) * 1000)
      if (p['y' + n + 'Tag']) ctx.writeNumber(p['y' + n + 'Tag'], (m.z + (nz * TILE) / 2) * 1000)
    }
    if (p.blockedTag) ctx.writeTag(p.blockedTag, blocked)
  },
})
