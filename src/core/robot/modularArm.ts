// A robot put together from modules: a base, motor modules that each add one joint, links between them and a flange. The
// list of modules is the whole description, and the rig, the joints, the look and the robot's params follow from it.
// The products (sizes, order codes) come from a pack (core/hardware/packs/), so nothing here names a vendor.
//
// Modules join face to face. Every module takes the one before it at its own origin and leaves along an axis:
// - a straight one leaves along +Y, the way it was entered
// - an angled one goes up +Y to its corner and leaves along +X, a quarter turn
// A module may be turned on the face it is bolted to (`mount`), which is what decides where the next one points. The
// next module's +Y runs along the axis this one leaves by.

import type { PackageManifest, PartMaterial, RigGeometry, RigLink } from '../parts/partPackage'
import { rigWorldPoses, qApply, type Vec3 } from '../rig/rigPose'
import type { RobotDecl, RobotJoint } from './robotController'
import { robotKinematicsOf, robotReadyPose } from './robotIk'
import { robotBehavior } from './robotPart'
import { FINGER_TRAVEL, ROBOT_FINGER_LINKS, ROBOT_TOOL_LAMP, ROBOT_TOOL_MATERIALS, TOOL_GRIP_Y } from './robotTools'

/**
 * - `base`: fixed to the floor, no joint
 * - `turnBase`: a base with the first joint in it, turning about the upright
 * - `motor`: an angled module with a joint at one of its two faces
 * - `angle`: an angled link, no joint; its length is the leg after the corner
 * - `straight`: a straight link
 * - `flange`: the end, which carries the tool
 */
export type ArmModuleKind = 'base' | 'turnBase' | 'motor' | 'angle' | 'straight' | 'flange'

export interface ArmProduct {
  id: string
  name: string
  kind: ArmModuleKind
  /** the maker's size step: a larger number is a larger module */
  size: number
  /** of the body (m) */
  radius: number
  /** from the face it is entered by to the corner, or to the far face of a module with none (m) */
  rise: number
  /** a motor's leg after the corner (m) */
  leg?: number
  /** a link comes in lengths (m): an angled one's is its leg after the corner */
  length?: { min: number; max: number; default: number }
}

export interface ArmModule {
  product: string
  /** m, a link's */
  length?: number
  /** degrees it is turned on the face it is bolted to */
  mount?: number
  /** a motor whose joint is at the face it is entered by, not the one it leaves by: the module put in end for end */
  nearJoint?: boolean
}

export type ArmProblem =
  | { code: 'unknown'; at: number; product: string }
  | { code: 'first' | 'last' | 'no-joint' | 'too-many-joints' }
  | { code: 'base-inside' | 'flange-inside' | 'grows'; at: number }
  | { code: 'length'; at: number; min: number; max: number }

export const MAX_ARM_JOINTS = 8

const isBase = (k: ArmModuleKind): boolean => k === 'base' || k === 'turnBase'
const hasJoint = (k: ArmModuleKind): boolean => k === 'turnBase' || k === 'motor'
const isAngled = (k: ArmModuleKind): boolean => k === 'motor' || k === 'angle'

/** What stops the modules from making a robot, in the order of the list. Empty when they do. */
export function checkArm(modules: readonly ArmModule[], products: readonly ArmProduct[]): ArmProblem[] {
  const out: ArmProblem[] = []
  const found = modules.map((m) => products.find((p) => p.id === m.product))
  const last = found.length - 1
  if (!found[0] || !isBase(found[0].kind)) out.push({ code: 'first' })
  if (last < 1 || found[last]?.kind !== 'flange') out.push({ code: 'last' })
  let size = Infinity
  found.forEach((p, at) => {
    if (!p) {
      out.push({ code: 'unknown', at, product: modules[at]!.product })
      return
    }
    if (at > 0 && isBase(p.kind)) out.push({ code: 'base-inside', at })
    if (at < last && p.kind === 'flange') out.push({ code: 'flange-inside', at })
    if (p.size > size) out.push({ code: 'grows', at })
    size = p.size
    const l = modules[at]!.length ?? p.length?.default
    if (p.length && !(l! >= p.length.min - 1e-9 && l! <= p.length.max + 1e-9)) out.push({ code: 'length', at, min: p.length.min, max: p.length.max })
  })
  const joints = found.filter((p) => p && hasJoint(p.kind)).length
  if (joints === 0) out.push({ code: 'no-joint' })
  if (joints > MAX_ARM_JOINTS) out.push({ code: 'too-many-joints' })
  return out
}

/** The module list as the text a robot keeps of it: `product:length in mm:mount:n`, a space between two. */
export function formatArm(modules: readonly ArmModule[]): string {
  return modules.map((m) => [m.product, m.length === undefined ? '' : Math.round(m.length * 1000), m.mount || '', m.nearJoint ? 'n' : ''].join(':').replace(/:+$/, '')).join(' ')
}

/** {@link formatArm} read back, or null for a text that is none. */
export function parseArm(text: unknown): ArmModule[] | null {
  if (typeof text !== 'string' || text.trim() === '') return null
  const out: ArmModule[] = []
  for (const part of text.trim().split(/\s+/)) {
    const [product, length, mount, near, ...rest] = part.split(':')
    const mm = Number(length || 0)
    const deg = Number(mount || 0)
    if (!product || rest.length || !Number.isFinite(mm) || !Number.isFinite(deg) || (near && near !== 'n')) return null
    out.push({ product, ...(length ? { length: mm / 1000 } : {}), ...(deg ? { mount: deg } : {}), ...(near ? { nearJoint: true } : {}) })
  }
  return out
}

/** One module as the script draws it, on a link of its own. */
interface Piece {
  link: string
  kind: ArmModuleKind
  /** radius, rise, and the leg after the corner */
  r: number
  a: number
  b: number
  near: boolean
}

export interface ModularArm {
  geometry: RigGeometry
  decl: RobotDecl
  joints: RobotJoint[]
  /** the link at the flange's face, its +Y pointing out */
  flange: string
  pieces: Piece[]
}

const r6 = (n: number): number => (Math.abs(n) < 1e-9 ? 0 : +n.toFixed(6))
const S = Math.SQRT1_2
/** +Y onto +X: the next module after a corner */
const ROUND_CORNER: [number, number, number, number] = [0, 0, r6(-S), r6(S)]
/** the tool hangs along its frame's -Y, and the flange points along +Y */
const TOOL_DOWN: [number, number, number, number] = [0, 0, 1, 0]
const TURN = 2 * Math.PI
/** how far along the approach the tool picks (m) */
const GRIP_REACH = 0.2

/** The rig of a module list that {@link checkArm} passes. */
export function armRig(modules: readonly ArmModule[], products: readonly ArmProduct[]): ModularArm {
  const links: RigLink[] = []
  const joints: RobotJoint[] = []
  const rigJoints: RigGeometry['joints'] = []
  const pieces: Piece[] = []
  let parent: string | undefined
  const add = (name: string, offset: Vec3, quat?: readonly [number, number, number, number], extra: Partial<RigLink> = {}, under = parent): string => {
    links.push({ name, shape: { kind: 'frame' }, offset: offset.map(r6) as Vec3, ...(under ? { parent: under } : {}), ...(quat ? { quat: [...quat] } : {}), ...extra } as RigLink)
    return name
  }
  const joint = (offset: Vec3, quat?: readonly [number, number, number, number]): void => {
    const name = `j${joints.length + 1}`
    parent = add(`axis${joints.length + 1}`, offset, quat)
    rigJoints.push({ name, link: parent, type: 'revolute', axis: [0, 1, 0], min: r6(-TURN), max: r6(TURN) })
    joints.push({ name, type: 'revolute', min: r6(-TURN), max: r6(TURN) })
  }
  const solid = (name: string, size: Vec3, offset: Vec3): void => {
    add(name, offset, undefined, { collision: { box: size.map(r6) as Vec3 } })
  }
  modules.forEach((m, i) => {
    const p = products.find((x) => x.id === m.product)!
    const near = p.kind === 'motor' && m.nearJoint === true
    if (near) joint([0, 0, 0])
    const half = ((m.mount ?? 0) * Math.PI) / 360
    const name = `module${i + 1}`
    parent = add(name, [0, 0, 0], m.mount ? [0, r6(Math.sin(half)), 0, r6(Math.cos(half))] : undefined)
    const r = p.radius
    const length = m.length ?? p.length?.default ?? 0
    const a = p.kind === 'straight' ? length : p.rise
    const b = p.kind === 'angle' ? length : (p.leg ?? 0)
    pieces.push({ link: name, kind: p.kind, r: r6(r), a: r6(a), b: r6(b), near })
    solid(`${name}Body`, [2 * r, a, 2 * r], [0, a / 2, 0])
    if (isAngled(p.kind)) solid(`${name}Leg`, [b + r, 2 * r, 2 * r], [(b - r) / 2, a, 0])
    const out: Vec3 = isAngled(p.kind) ? [b, a, 0] : [0, a, 0]
    const turn = isAngled(p.kind) ? ROUND_CORNER : undefined
    if (hasJoint(p.kind) && !near) joint(out, turn)
    else parent = add(p.kind === 'flange' ? 'flange' : `${name}End`, out, turn)
  })
  const [fingerA, fingerB] = ROBOT_FINGER_LINKS
  const flange = parent!
  // the tool as every robot of the app carries it: its frame, the grip zone, and the clamp's two fingers
  const mount = add('toolMount', [0, 0, 0], TOOL_DOWN)
  add(
    'gripper',
    [0, -TOOL_GRIP_Y, 0],
    undefined,
    { grip: { zone: { size: [0.16, GRIP_REACH, 0.16], sizeParams: [{ axis: 0, param: 'toolSizeX' }, { axis: 2, param: 'toolSizeZ' }] } } },
    mount,
  )
  add(fingerA, [0, 0, 0], undefined, {}, mount)
  add(fingerB, [0, 0, 0], undefined, {}, mount)
  rigJoints.push(
    { name: 'toolGrip', link: fingerA, type: 'prismatic', axis: [1, 0, 0], min: -FINGER_TRAVEL, max: FINGER_TRAVEL, cosmetic: true },
    { name: 'toolGrip2', link: fingerB, type: 'prismatic', axis: [-1, 0, 0], min: -FINGER_TRAVEL, max: FINGER_TRAVEL, mimic: { joint: 'toolGrip' } },
  )
  return {
    geometry: { kind: 'rig', links, joints: rigJoints, posable: true } as RigGeometry,
    decl: { joints: joints.map((j) => j.name), gripper: 'gripper', lamp: ROBOT_TOOL_LAMP, tool: mount, gripJoint: { name: 'toolGrip', open: FINGER_TRAVEL, closed: -FINGER_TRAVEL } },
    joints,
    flange,
    pieces,
  }
}

/** The pose the robot rests in, native units by joint: the tool over the floor in front of it, pointing down, where the
 *  arm can. One that cannot stays as its modules are bolted together. */
export function armReadyPose(arm: ModularArm): Record<string, number> {
  const kin = robotKinematicsOf(arm.geometry, arm.decl)
  return (kin && robotReadyPose(kin)) ?? Object.fromEntries(arm.joints.map((j) => [j.name, 0]))
}

/** The middle line of each module at a pose, in the part's frame: its faces, and its corner if it has one. */
export function armLines(arm: ModularArm, pose: Readonly<Record<string, number>>): { kind: ArmModuleKind; radius: number; points: Vec3[] }[] {
  const at = rigWorldPoses(arm.geometry, pose)
  return arm.pieces.map((p) => {
    const w = at.get(p.link)!
    const to = (v: Vec3): Vec3 => {
      const q = qApply(w.quat, v)
      return [w.pos[0] + q[0], w.pos[1] + q[1], w.pos[2] + q[2]]
    }
    return { kind: p.kind, radius: p.r, points: [to([0, 0, 0]), to([0, p.a, 0]), ...(isAngled(p.kind) ? [to([p.b, p.a, 0])] : [])] }
  })
}

/** How far from the upright through the base the flange gets (m), found by stretching the arm out joint by joint from
 *  several starts. The tool is not counted. */
export function armReach(arm: ModularArm): number {
  const names = arm.joints.map((j) => j.name)
  const out = (pose: Record<string, number>): number => {
    const p = rigWorldPoses(arm.geometry, pose).get(arm.flange)!.pos
    return Math.hypot(p[0], p[2])
  }
  let best = 0
  for (let s = 0; s < 6; s++) {
    const pose = Object.fromEntries(names.map((n, i) => [n, ((s * (i + 1) * 2.4) % TURN) - Math.PI]))
    let far = out(pose)
    for (let step = 0.8; step > 0.005; ) {
      let moved = false
      for (const n of names) {
        for (const d of [step, -step]) {
          const q = { ...pose, [n]: pose[n]! + d }
          const f = out(q)
          if (f > far + 1e-9) {
            far = f
            pose[n] = q[n]!
            moved = true
          }
        }
      }
      if (!moved) step /= 2
    }
    best = Math.max(best, far)
  }
  return best
}

export const ARM_MATERIALS: PartMaterial[] = [
  { id: 'armShell', color: [0.72, 0.73, 0.74], metalness: 0.1, roughness: 0.42 },
  { id: 'armMetal', color: [0.4, 0.41, 0.43], metalness: 0.85, roughness: 0.38 },
  { id: 'armDark', color: [0.025, 0.026, 0.028], metalness: 0.1, roughness: 0.55 },
  { id: 'armRing', color: [0.02, 0.35, 0.09], metalness: 0, roughness: 0.35 },
]

// How a robot's script draws its modules, from the PIECES written above it. Each is drawn in its own frame: entered at
// the origin along +Y, left along +X after a corner at height a.
const DRAW = `
// a turned piece along +Y from y0 to y1, its edges eased, and the same laid along +X at height y
const turned = (g, r, y0, y1, e = 0.004) => g.lathe([[0, y0], [r - e, y0], [r, y0 + e], [r, y1 - e], [r - e, y1], [0, y1]], { segments: 40 })
const laid = (g, desc, y) => g.transform(desc, { rotate: [0, 0, -Math.SQRT1_2, Math.SQRT1_2], translate: [0, y, 0] })
const circle = (r) => Array.from({ length: 32 }, (_, i) => [r * Math.cos((i * Math.PI) / 16), r * Math.sin((i * Math.PI) / 16)])
const bolts = (g, n, at, r, y0, y1) => Array.from({ length: n }, (_, i) => g.lathe([[0, y0], [r, y0], [r, y1], [0, y1]], { segments: 6, smooth: false, center: [at * Math.cos((2 * Math.PI * (i + 0.5)) / n), 0, at * Math.sin((2 * Math.PI * (i + 0.5)) / n)] }))
const COLLAR = 0.014 // the clamping ring at a face
const LIGHT = 0.006 // the status light round a joint

function drawModule(g, p) {
  const { kind, r, a, b, near } = p
  const shell = []
  const metal = []
  const dark = []
  const ring = []
  if (kind === 'base' || kind === 'turnBase') {
    metal.push(turned(g, r * 1.55, 0, 0.018))
    dark.push(...bolts(g, 8, r * 1.33, 0.006, 0.018, 0.025))
    shell.push(g.lathe([[0, 0.018], [r * 1.16, 0.018], [r * 1.08, 0.04], [r, a * 0.6], [r, a - COLLAR], [0, a - COLLAR]], { segments: 40 }))
    // the plug for supply and data
    dark.push(g.bevelBox([0.03, 0.04, 0.05], [-r * 1.1 - 0.008, 0.045, 0], 0.004))
    metal.push(turned(g, r * 0.96, a - COLLAR, a, 0.002))
    if (kind === 'turnBase') ring.push(turned(g, r * 1.015, a - COLLAR - LIGHT, a - COLLAR, 0.001))
  } else if (kind === 'motor') {
    // the housing lies along the joint's axis, the joint at its far end, and a neck runs from the other face to it
    const [housing, neck] = near ? [a, b] : [b, a]
    const onHousing = near
      ? (d) => g.transform(d, { rotate: [0, 0, 1, 0], translate: [0, a, 0] })
      : (d) => laid(g, d, a)
    const onNeck = near ? (d) => g.transform(d, { rotate: [0, 0, Math.SQRT1_2, Math.SQRT1_2], translate: [b, a, 0] }) : (d) => d
    const light = housing - COLLAR - LIGHT
    shell.push(onHousing(turned(g, r * 1.04, -r * 0.9, light, 0.006)), onNeck(turned(g, r * 0.94, COLLAR, neck, 0.002)))
    dark.push(onHousing(g.lathe([[0, -r * 1.12], [r * 0.7, -r * 1.12], [r * 0.98, -r * 0.98], [r * 0.98, -r * 0.9], [0, -r * 0.9]], { segments: 40 })))
    ring.push(onHousing(turned(g, r * 1.055, light, light + LIGHT, 0.001)))
    metal.push(onHousing(turned(g, r * 0.96, light + LIGHT, housing, 0.002)), onNeck(turned(g, r, 0, COLLAR, 0.002)))
  } else if (kind === 'angle') {
    metal.push(turned(g, r, 0, COLLAR, 0.002), laid(g, turned(g, r, b - COLLAR, b, 0.002), a))
    shell.push(g.sweep(circle(r * 0.9), g.fillet([[0, COLLAR / 2, 0], [0, a, 0], [b - COLLAR / 2, a, 0]], Math.min(a, b) * 0.85, 10), { caps: true, frame: 'transport' }))
  } else if (kind === 'straight') {
    metal.push(turned(g, r, 0, COLLAR, 0.002), turned(g, r, a - COLLAR, a, 0.002))
    shell.push(turned(g, r * 0.9, COLLAR, a - COLLAR, 0.002))
  } else {
    metal.push(turned(g, r, 0, a, 0.002))
    dark.push(...bolts(g, 4, r * 0.62, 0.003, a, a + 0.002))
  }
  const out = []
  const put = (list, material) => { if (list.length) out.push({ desc: g.merge(...list), material, link: p.link }) }
  put(shell, 'armShell')
  put(metal, 'armMetal')
  put(dark, 'armDark')
  put(ring, 'armRing')
  return out
}
`

export interface ArmPartInfo {
  id: string
  name: string
  category?: string
}

/** A robot part from its modules: the manifest and the behavior script, as a part folder or the part builder takes them. */
export function armPart(info: ArmPartInfo, modules: readonly ArmModule[], products: readonly ArmProduct[]): { manifest: PackageManifest; behavior: string } {
  const problems = checkArm(modules, products)
  if (problems.length) throw new Error(`these modules do not make a robot: ${problems.map((p) => p.code).join(', ')}`)
  const arm = armRig(modules, products)
  const ready = armReadyPose(arm)
  // the footprint, at rest
  let length = 0
  let width = 0
  let top = 0
  for (const l of armLines(arm, ready))
    for (const [x, y, z] of l.points) {
      length = Math.max(length, 2 * (Math.abs(x) + l.radius))
      width = Math.max(width, 2 * (Math.abs(z) + l.radius))
      top = Math.max(top, y + l.radius)
    }
  arm.geometry.bounds = { length: +length.toFixed(2), width: +width.toFixed(2), top: +top.toFixed(2) }
  const behavior = robotBehavior(info.name, arm.decl, arm.joints, {
    tools: true,
    ready,
    defaults: { speed: 90, accel: 360, tool: arm.joints.length < 3 ? 'none' : 'vacuum', toolSizeX: 0.16, toolSizeZ: 0.16, cupPitchX: 0.08, cupPitchZ: 0.08, cupMarginX: 0.03, cupMarginZ: 0.03 },
    params: { modules: { type: 'string', default: formatArm(modules), hidden: true, label: 'Modules' } },
    geometry: {
      setup: `const PIECES = [\n${arm.pieces.map((p) => `  ${JSON.stringify(p)},`).join('\n')}\n]\n${DRAW}`,
      body: `return PIECES.flatMap((p) => drawModule(g, p))`,
    },
  })
  return {
    manifest: { ...info, geometry: arm.geometry, materials: [...ARM_MATERIALS, ...ROBOT_TOOL_MATERIALS] } as PackageManifest,
    behavior,
  }
}
