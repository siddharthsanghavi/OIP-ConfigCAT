// A robot from ATRO modules (docs/atro-robots.md): the window where the modules are chosen, and the Inspector section that
// lists a robot's modules. The window makes a part of the project's own and sets one in the scene. It names a vendor, so
// the unbranded build has an empty module in this one's place (scripts/lib/edition-plugin.mjs).
import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ATRO_MODULES, ATRO_ROBOTS } from '../../core/hardware/packs/atro'
import { defineMessages, t } from '../../core/i18n'
import { idSegment } from '../../core/parts/productImport'
import { getPackage, hasPackage, registerPackage } from '../../core/parts/partRegistry'
import { armLines, armPart, armReach, armReadyPose, armRig, checkArm, parseArm } from '../../core/robot/modularArm'
import type { ArmModule, ArmModuleKind, ArmProblem, ArmProduct } from '../../core/robot/modularArm'
import { createSdkPart } from '../../core/scene/scene'
import type { PartInstance } from '../../core/types'
import { buildPackage } from '../../sim/buildPackage'
import { dialogHost } from '../dialogHost'
import type { EditorStore } from '../store/store'
import { trapTab, useModalKeys } from './inspector/menu'
import { CloseIcon } from './toolbarIcons'

const M = defineMessages('atroRobot', {
  title: 'Robot from ATRO Modules',
  intro: 'Modules are bolted together from the base up. Each motor module adds a joint.',
  estimate: 'The order codes are Beckhoff\'s. It publishes no dimensions, torques or speeds on its product pages, so sizes here are estimates, and nothing checks whether two modules fit each other directly or what the robot can carry.',
  close: 'Close',
  name: 'Name',
  defaultName: 'ATRO {joints}-Axis Robot',
  start: 'Start from',
  startRow: { one: '{count} joint', other: '{count} joints' },
  startOwn: 'These modules',
  module: 'Module {n}',
  length: 'Length of module {n} in mm',
  mount: 'Turn of module {n} on the face below it',
  near: 'Reversed',
  nearTitle: 'The module is put in end for end, so its joint is at the face it is bolted on by.',
  up: 'Move module {n} toward the base',
  down: 'Move module {n} toward the tool',
  remove: 'Remove module {n}',
  add: 'Add a module',
  kindBase: 'Base',
  kindTurnBase: 'Base with a motor',
  kindMotor: 'Motor, type L',
  kindAngle: 'Link, type L',
  kindStraight: 'Link, type I',
  kindFlange: 'Flange',
  summary: { one: '{count} joint. The flange reaches about {reach} m from the base.', other: '{count} joints. The flange reaches about {reach} m from the base.' },
  preview: 'The robot in its resting pose',
  make: 'Add to scene',
  replace: 'Replace this robot',
  undoAdd: 'Add robot',
  undoReplace: 'Change robot modules',
  unknown: 'Module {n} is not in the list.',
  first: 'The first module must be a base.',
  last: 'The last module must be a flange.',
  noJoint: 'There is no motor module, so nothing would move.',
  tooMany: 'There are more joints than a robot can have here.',
  baseInside: 'Module {n} is a base, which can only come first.',
  flangeInside: 'Module {n} is a flange, which can only come last.',
  grows: 'Module {n} is a larger size than the one below it.',
  lengthRange: 'Module {n} can be {min} to {max} mm long.',
  modules: 'Modules',
  change: 'Change modules…',
  lengthOf: '{name}, {mm} mm',
})

const KINDS: readonly [ArmModuleKind, (typeof M)[keyof typeof M]][] = [
  ['base', M.kindBase],
  ['turnBase', M.kindTurnBase],
  ['motor', M.kindMotor],
  ['angle', M.kindAngle],
  ['straight', M.kindStraight],
  ['flange', M.kindFlange],
]

const productOf = (m: ArmModule): ArmProduct | undefined => ATRO_MODULES.find((p) => p.id === m.product)

function problemText(p: ArmProblem): string {
  switch (p.code) {
    case 'unknown': return t(M.unknown, { n: p.at + 1 })
    case 'first': return t(M.first)
    case 'last': return t(M.last)
    case 'no-joint': return t(M.noJoint)
    case 'too-many-joints': return t(M.tooMany)
    case 'base-inside': return t(M.baseInside, { n: p.at + 1 })
    case 'flange-inside': return t(M.flangeInside, { n: p.at + 1 })
    case 'grows': return t(M.grows, { n: p.at + 1 })
    case 'length': return t(M.lengthRange, { n: p.at + 1, min: Math.round(p.min * 1000), max: Math.round(p.max * 1000) })
  }
}

/** params that belong to a joint count: a robot with another one starts without them */
const PER_JOINT = ['waypoints', 'waypointNames', 'blendWaypoints', 'jobs', 'jobNames', 'jointSpeeds', 'jointAccels']

/** Make the part and set one in the scene, in the place of `replace` if given, as one undo step. Returns its package id. */
export function addAtroRobot(store: EditorStore, name: string, modules: readonly ArmModule[], replace?: PartInstance): string {
  const stem = `user.${idSegment(name)}`
  let id = stem
  for (let n = 2; hasPackage(id); n++) id = `${stem}-${n}`
  const part = armPart({ id, name, category: 'Equipment' }, modules, ATRO_MODULES)
  const pkg = buildPackage(part.manifest, part.behavior)
  registerPackage(pkg)
  store.addUserPackage(pkg)
  const scene = store.getState().scene
  if (replace) {
    const before = getPackage((replace as { packageId?: string }).packageId ?? '')
    const joints = (p: typeof pkg | undefined): number => (p?.params.waypoints as { arity?: number } | undefined)?.arity ?? 0
    const fresh = createSdkPart(pkg, replace.id, replace.position, replace.rotationY, { placed: true })
    // the taught poses go along when the joints are still as many, but the resting pose is the new arm's own
    const drop = new Set(['modules', 'pose', ...(joints(before) === joints(pkg) ? [] : PER_JOINT)])
    const kept = Object.fromEntries(Object.entries(replace.params ?? {}).filter(([k]) => !drop.has(k) && k in pkg.params))
    const next = { ...replace, ...fresh, params: { ...fresh.params, ...kept } } as PartInstance
    store.commit(t(M.undoReplace), { ...scene, parts: scene.parts.map((p) => (p.id === replace.id ? next : p)) })
    return id
  }
  const taken = new Set(scene.parts.map((p) => p.id))
  let partId = 'robot'
  for (let n = 2; taken.has(partId); n++) partId = `robot-${n}`
  // beside everything that stands in the scene
  const x = scene.parts.length ? Math.max(...scene.parts.map((p) => p.position[0])) + 2 : 0
  store.commit(t(M.undoAdd), { ...scene, parts: [...scene.parts, createSdkPart(pkg, partId, [x, 0, 0], 0, { placed: true })] })
  store.setState({ selectedIds: [partId] })
  return id
}

/** The arm at rest, seen from the front and a little above. */
function Preview({ lines }: { lines: ReturnType<typeof armLines> }) {
  const c = Math.cos(0.6)
  const s = Math.sin(0.6)
  const flat = lines
    .map((l) => ({ ...l, depth: l.points.reduce((d, [x, , z]) => d + (z * c - x * s), 0) / l.points.length, at: l.points.map(([x, y, z]) => [x * c + z * s, -y * 0.95 + (z * c - x * s) * 0.3] as const) }))
    .sort((a, b) => a.depth - b.depth)
  const xs = flat.flatMap((l) => l.at.map((p) => p[0]))
  const ys = flat.flatMap((l) => l.at.map((p) => p[1]))
  const pad = 0.12
  const box = [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) - Math.min(...xs) + 2 * pad, Math.max(...ys) - Math.min(...ys) + 2 * pad]
  return (
    <svg className="arm-preview" viewBox={box.join(' ')} role="img" aria-label={t(M.preview)}>
      {flat.map((l, i) => {
        const points = l.at.map((p) => p.join(',')).join(' ')
        return (
          <g key={i} className={`arm-${l.kind}`} strokeLinejoin="round" strokeLinecap="butt" fill="none">
            <polyline className="arm-edge" points={points} strokeWidth={2 * l.radius + 0.012} />
            <polyline points={points} strokeWidth={2 * l.radius} />
          </g>
        )
      })}
    </svg>
  )
}

export function AtroRobotDialog({ store, initial, replace, onClose }: { store: EditorStore; initial?: readonly ArmModule[]; replace?: PartInstance; onClose: () => void }) {
  const [modules, setModules] = useState<readonly ArmModule[]>(initial ?? ATRO_ROBOTS.find((r) => r.joints === 6)!.modules)
  const [typed, setTyped] = useState<string | null>(null)
  const [host] = useState(dialogHost)
  const dialogRef = useRef<HTMLDivElement>(null)
  useModalKeys(onClose, (e) => {
    if (dialogRef.current) trapTab(dialogRef.current, e)
  })
  const problems = useMemo(() => checkArm(modules, ATRO_MODULES), [modules])
  const arm = useMemo(() => {
    if (problems.length) return null
    const rig = armRig(modules, ATRO_MODULES)
    return { joints: rig.joints.length, reach: armReach(rig), lines: armLines(rig, armReadyPose(rig)) }
  }, [modules, problems])
  const name = typed ?? t(M.defaultName, { joints: modules.filter((m) => ['motor', 'turnBase'].includes(productOf(m)?.kind ?? '')).length })

  const change = (at: number, patch: Partial<ArmModule>): void => setModules(modules.map((m, i) => (i === at ? { ...m, ...patch } : m)))
  const pick = (at: number, product: string): void => {
    const to = ATRO_MODULES.find((p) => p.id === product)!
    const { mount, length, nearJoint } = modules[at]!
    setModules(modules.map((m, i) => (i === at ? { product, ...(mount ? { mount } : {}), ...(to.length && length ? { length } : {}), ...(to.kind === 'motor' && nearJoint ? { nearJoint } : {}) } : m)))
  }
  const swap = (a: number, b: number): void => setModules(modules.map((m, i) => (i === a ? modules[b]! : i === b ? modules[a]! : m)))
  // a new module goes under the flange, in the size of the one it is bolted on
  const add = (): void => {
    const at = productOf(modules.at(-1) ?? { product: '' })?.kind === 'flange' ? modules.length - 1 : modules.length
    const size = productOf(modules[at - 1] ?? { product: '' })?.size ?? 3
    const product = ATRO_MODULES.find((p) => p.kind === 'motor' && p.size <= size && p.size >= Math.min(size, 4))!.id
    setModules([...modules.slice(0, at), { product }, ...modules.slice(at)])
  }
  const make = (): void => {
    if (!arm || !name.trim()) return
    addAtroRobot(store, name.trim(), modules, replace)
    onClose()
  }
  const preset = ATRO_ROBOTS.findIndex((r) => r.modules === modules)

  return createPortal(
    <div className="author-backdrop" onPointerDown={onClose}>
      <div ref={dialogRef} className="author-dialog arm-dialog" role="dialog" aria-label={t(M.title)} data-testid="arm-dialog" onPointerDown={(e) => e.stopPropagation()}>
        <div className="author-head">
          <h2>{t(M.title)}</h2>
          <button className="author-close" title={t(M.close)} aria-label={t(M.close)} onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        <p className="author-intro">{t(M.intro)}</p>
        <div className="arm-top">
          <label>
            {t(M.name)}
            <input value={name} data-testid="atro-name" onChange={(e) => setTyped(e.target.value)} />
          </label>
          <label>
            {t(M.start)}
            <select value={preset} data-testid="atro-start" onChange={(e) => setModules(ATRO_ROBOTS[Number(e.target.value)]!.modules)}>
              {preset < 0 && (
                <option value={-1} disabled>
                  {t(M.startOwn)}
                </option>
              )}
              {ATRO_ROBOTS.map((r, i) => (
                <option key={r.joints} value={i}>
                  {t(M.startRow, { count: r.joints })}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="arm-body">
          <div>
            <ol className="arm-modules">
              {modules.map((m, i) => {
                const p = productOf(m)
                const n = i + 1
                return (
                  <li key={i}>
                    <select value={m.product} aria-label={t(M.module, { n })} onChange={(e) => pick(i, e.target.value)}>
                      {!p && <option value={m.product}>{m.product}</option>}
                      {KINDS.map(([kind, label]) => (
                        <optgroup key={kind} label={t(label)}>
                          {ATRO_MODULES.filter((x) => x.kind === kind).map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.name}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    {p?.length && (
                      <input
                        type="number"
                        step={10}
                        min={Math.round(p.length.min * 1000)}
                        max={Math.round(p.length.max * 1000)}
                        aria-label={t(M.length, { n })}
                        title={t(M.length, { n })}
                        value={Math.round((m.length ?? p.length.default) * 1000)}
                        onChange={(e) => change(i, { length: Number(e.target.value) / 1000 })}
                      />
                    )}
                    {i > 0 && p && p.kind !== 'flange' && p.kind !== 'straight' && (
                      <select className="atro-mount" value={m.mount ?? 0} aria-label={t(M.mount, { n })} title={t(M.mount, { n })} onChange={(e) => change(i, { mount: Number(e.target.value) })}>
                        {[0, 90, 180, 270].map((d) => (
                          <option key={d} value={d}>
                            {`${d}°`}
                          </option>
                        ))}
                      </select>
                    )}
                    {p?.kind === 'motor' && (
                      <label title={t(M.nearTitle)}>
                        <input type="checkbox" checked={m.nearJoint ?? false} onChange={(e) => change(i, { nearJoint: e.target.checked })} />
                        {t(M.near)}
                      </label>
                    )}
                    <span className="arm-row-buttons">
                      <button disabled={i === 0} aria-label={t(M.up, { n })} title={t(M.up, { n })} onClick={() => swap(i, i - 1)}>↑</button>
                      <button disabled={i === modules.length - 1} aria-label={t(M.down, { n })} title={t(M.down, { n })} onClick={() => swap(i, i + 1)}>↓</button>
                      <button aria-label={t(M.remove, { n })} title={t(M.remove, { n })} onClick={() => setModules(modules.filter((_, k) => k !== i))}>×</button>
                    </span>
                  </li>
                )
              })}
            </ol>
            <button data-testid="atro-add" onClick={add}>
              {t(M.add)}
            </button>
          </div>
          {arm && <Preview lines={arm.lines} />}
        </div>
        {problems.map((p) => (
          <p key={problemText(p)} className="drive-setup-problem" role="alert">
            {problemText(p)}
          </p>
        ))}
        {arm && <p data-testid="atro-summary">{t(M.summary, { count: arm.joints, reach: arm.reach.toFixed(2) })}</p>}
        <p className="inspector-hint">{t(M.estimate)}</p>
        <div className="robot-options-foot">
          <button data-testid="atro-make" disabled={!arm || !name.trim()} onClick={make}>
            {t(replace ? M.replace : M.make)}
          </button>
        </div>
      </div>
    </div>,
    host,
  )
}

/** The module list a robot part was made from, or null for a part that is none of these. */
function modulesOf(part: PartInstance): ArmModule[] | null {
  const spec = getPackage((part as { packageId?: string }).packageId ?? '')?.params.modules as { default?: unknown } | undefined
  return parseArm(spec?.default)
}

/** For one selected robot made from modules (its part has a `modules` param): what it is built of, bottom up. */
export function AtroModulesSection({ part, store, readOnly }: { part: PartInstance; store: EditorStore; readOnly: boolean }) {
  const [open, setOpen] = useState(false)
  const modules = modulesOf(part)
  if (!modules) return null
  return (
    <section className="drive-setup" data-testid="arm-modules">
      <h4>{t(M.modules)}</h4>
      <ol className="drive-setup-map">
        {modules.map((m, i) => {
          const name = productOf(m)?.name ?? m.product
          return <li key={i}>{m.length ? t(M.lengthOf, { name, mm: Math.round(m.length * 1000) }) : name}</li>
        })}
      </ol>
      <button disabled={readOnly} data-testid="atro-change" onClick={() => setOpen(true)}>
        {t(M.change)}
      </button>
      {open && <AtroRobotDialog store={store} initial={modules} replace={part} onClose={() => setOpen(false)} />}
    </section>
  )
}
