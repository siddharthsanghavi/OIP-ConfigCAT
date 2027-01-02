// Control Panels: lay out an enclosure to scale. The devices that can go in it are on the left, the drawing in the middle,
// and what is selected and what is wrong on the right. A device is clicked to go on the first rail with room, or dragged
// to where it belongs; on the drawing, devices, rails and ducts are dragged about. The rules of the layout are
// core/hardware/panel.ts and panelEdit.ts, and each change is one edit of the scene (SceneJSON.panels), so it undoes.
//
// The I/O modules give each channel its PLC address from where they stand, so the selected module lists its channels, each
// with the machine field in the scene that is wired to that address.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { canonicalAddress } from '../../../core/io/iecAddress'
import { matchesChord, resolveKeyAction } from '../../../core/keymap'
import { checkPanel, MAX_PANELS, PANEL_DEPTH_MM, PANEL_SIZE_MM, panelAddresses, panelPower, PLATE_MARGIN_MM, plateOf, sizeOf } from '../../../core/hardware/panel'
import type { Panel, PanelDevice } from '../../../core/hardware/panel'
import { DUCT_MM, freePlace, idMaker, newPanel, nextTag, placeDevice, removeItem, resizePanel, setDuct, setRail } from '../../../core/hardware/panelEdit'
import { GENERIC_PANEL_ITEMS } from '../../../core/hardware/panelItems'
import type { PanelItem, PanelItemGroup } from '../../../core/hardware/panelItems'
import { defineMessages, t, type MessageId } from '../../../core/i18n'
import { dialogHost, keyBelongsToTarget, windowOf } from '../../dialogHost'
import { connectionMachines } from '../../program/plcConnections'
import type { EditorState, EditorStore } from '../../store/store'
import { trapTab, useModalKeys } from '../inspector/menu'
import { CloseIcon } from '../toolbarIcons'
import { EDGE_PX, PanelDrawing, RULER_PX } from './PanelDrawing'
import type { PanelThing } from './PanelDrawing'

const M = defineMessages('controlPanels', {
  title: 'Control Panels',
  close: 'Close',
  done: 'Done',
  none: 'No control panel yet. Choose an enclosure size to start one. It comes with rails and wiring ducts, and you can change them.',
  readOnly: 'This project is open read-only, so panels cannot be changed here.',
  running: 'Stop the simulation to change a panel.',
  newPanel: 'New panel',
  panelName: 'Panel {n}',
  panel: 'Panel',
  size: '{width} × {height} × {depth} mm',
  devices: 'Devices',
  search: 'Search devices',
  noMatch: 'No device matches.',
  addHint: 'Click to add, or drag onto a rail. {size} mm.',
  rack: 'I/O rack',
  power: 'Power supplies',
  protection: 'Protection',
  switching: 'Switching',
  terminals: 'Terminals',
  drives: 'Drives',
  layout: 'Rails and ducts',
  addRail: 'Rail',
  addDuct: 'Wiring duct',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fit: 'Fit',
  realSize: '{percent}% of real size',
  noRoom: 'There is no rail with room for {name}.',
  noRailHere: '{name} goes on a rail with room for it.',
  noPlateHere: '{name} is screwed to the mounting plate, so drop it on the panel.',
  name: 'Name',
  tag: 'Designation',
  width: 'Width',
  height: 'Height',
  depth: 'Depth',
  length: 'Length',
  fromLeft: 'From left',
  fromTop: 'From top',
  centreFromTop: 'Centre from top',
  onRail: 'Along rail',
  rail: 'Rail',
  duct: 'Wiring duct',
  notListed: 'Not in the catalogue',
  itemSize: '{width} mm wide, {height} mm high, {depth} mm deep',
  remove: 'Remove',
  removePanel: 'Remove this panel',
  channels: 'Channels',
  channel: 'Channel',
  address: 'Address',
  usedBy: 'Wired to',
  safetyChannels: 'Its channels belong to the safety controller, so they have no address here.',
  noRackChannels: 'Put it in a rack to give its channels addresses.',
  checks: 'Checks',
  allGood: 'Everything fits, and the I/O racks are complete.',
  empty: 'Nothing on the plate yet. Add devices from the left.',
  deviceCount: { one: '{n} device', other: '{n} devices' },
  plate: 'Mounting plate {width} × {height} mm',
  load: '24 V: {demand} A of {supplied} A',
  loadNoSupply: '24 V: {demand} A needed, no supply in this panel',
  undoAddPanel: 'Add {name}',
  undoRemovePanel: 'Remove {name}',
  undoAdd: 'Add {name}',
  undoMove: 'Move {name}',
  undoRemove: 'Remove {name}',
  undoRename: 'Rename {name}',
  undoResize: 'Resize {name}',
})

const GROUPS: readonly (readonly [PanelItemGroup, MessageId])[] = [
  ['rack', M.rack],
  ['power', M.power],
  ['protection', M.protection],
  ['switching', M.switching],
  ['terminals', M.terminals],
  ['drives', M.drives],
]

/** Common enclosure sizes, width by height by depth; any other is typed in once the panel is there. */
const SIZES = [
  [400, 500, 200],
  [600, 600, 250],
  [600, 800, 250],
  [800, 1000, 300],
  [800, 1200, 300],
] as const

const items = GENERIC_PANEL_ITEMS
/** How far the pointer moves before a press is a drag, in screen pixels. */
const DRAG_PX = 4
/** How far from a rail's centre line a device still drops onto it. */
const RAIL_REACH_MM = 110
const PX_PER_REAL_MM = 96 / 25.4
const NO_PANELS: readonly Panel[] = []

/** The change a drag makes, asked again at each move and once more, of the panel as it then is, when it is let go. */
type Change = (panel: Panel) => Panel | null

export function ControlPanelWindow({ store, state, onClose }: { store: EditorStore; state: EditorState; onClose: () => void }): ReactElement {
  const dialogRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [host] = useState(dialogHost)
  const panels: readonly Panel[] = state.scene.panels ?? NO_PANELS
  const [panelId, setPanelId] = useState<string | null>(null)
  const saved = panels.find((p) => p.id === panelId) ?? panels[0] ?? null
  const [selected, setSelected] = useState<string | null>(null)
  const [preview, setPreview] = useState<Panel | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [size, setSize] = useState(2)
  const [filter, setFilter] = useState('')
  const [zoom, setZoom] = useState<number | null>(null)
  const cancelDrag = useRef<(() => void) | null>(null)
  const locked = state.readOnly || state.running
  const panel = preview ?? saved

  // undo stops at the panels as they were when the window opened: a step before that is an edit of the 3D scene, which
  // is out of sight behind this window
  const opened = useRef(state.scene.panels)
  const undone = useRef(0)

  useEffect(() => dialogRef.current?.focus(), [])
  useEffect(() => () => cancelDrag.current?.(), [])

  const { ref: viewRef, fit } = useFitScale(panel)
  const scale = zoom ?? fit

  const addresses = useMemo(() => panelAddresses(panels, items), [panels])
  const problems = useMemo(() => (saved ? checkPanel(saved, items) : []), [saved])
  const marks = useMemo(() => {
    const out = new Map<string, 'error' | 'warning'>()
    for (const p of problems) if (p.item !== undefined && out.get(p.item) !== 'error') out.set(p.item, p.level)
    return out
  }, [problems])
  const wiredTo = useMemo(() => {
    const out = new Map<string, string[]>()
    for (const m of connectionMachines(state.scene.parts, null)) {
      for (const f of m.fields) {
        const address = f.variable === '' ? null : canonicalAddress(f.variable)
        if (address) out.set(address, [...(out.get(address) ?? []), `${m.name}: ${f.label}`])
      }
    }
    return out
  }, [state.scene.parts])

  const commitPanels = (label: string, next: readonly Panel[], coalesceKey?: string): void => {
    const { panels: _old, ...scene } = store.getState().scene
    undone.current = 0
    setNote(null)
    store.commit(label, next.length > 0 ? { ...scene, panels: [...next] } : scene, coalesceKey === undefined ? undefined : { coalesceKey })
  }

  /** Change the shown panel as one edit; false when the change could not be made. */
  const edit = (label: string, change: Change, coalesceKey?: string): boolean => {
    const s = store.getState()
    const all = s.scene.panels ?? NO_PANELS
    const now = all.find((p) => p.id === saved?.id)
    if (!now || s.readOnly || s.running) return false
    const next = change(now)
    if (!next) return false
    if (JSON.stringify(next) !== JSON.stringify(now)) commitPanels(label, all.map((p) => (p === now ? next : p)), coalesceKey)
    return true
  }

  const addPanel = (): void => {
    if (locked || panels.length >= MAX_PANELS) return
    const [widthMm, heightMm, depthMm] = SIZES[size]!
    const names = new Set(panels.map((p) => p.name))
    let n = 1
    while (names.has(t(M.panelName, { n }))) n++
    const made = newPanel(panels, t(M.panelName, { n }), { widthMm, heightMm, depthMm })
    commitPanels(t(M.undoAddPanel, { name: made.name }), [...panels, made])
    setPanelId(made.id)
    setSelected(null)
    setZoom(null)
  }

  const removePanel = (): void => {
    if (!saved || locked) return
    commitPanels(t(M.undoRemovePanel, { name: saved.name }), panels.filter((p) => p.id !== saved.id))
    setPanelId(null)
    setSelected(null)
  }

  const newDevice = (item: PanelItem): PanelDevice => {
    const all = store.getState().scene.panels ?? NO_PANELS
    return { id: idMaker(all)('d'), item: item.id, tag: nextTag(all, item.letters), x: 0, y: 0 }
  }

  const addItem = (item: PanelItem): void => {
    if (!saved || locked) return
    // beside what is selected, on the same rail, when there is room there
    const rail = saved.devices.find((d) => d.id === selected)?.rail ?? selected ?? undefined
    const device = newDevice(item)
    const done = edit(t(M.undoAdd, { name: item.name }), (p) => {
      const place = freePlace(p, item.id, items, rail)
      return place && placeDevice(p, device, place, items)
    })
    if (done) setSelected(device.id)
    else setNote(t(M.noRoom, { name: item.name }))
  }

  const addThing = (kind: 'rail' | 'duct'): void => {
    if (!saved || locked) return
    const id = idMaker(panels)(kind)
    const plate = plateOf(saved)
    const added = edit(t(M.undoAdd, { name: t(kind === 'rail' ? M.rail : M.duct) }), (p) =>
      kind === 'rail'
        ? setRail({ ...p, rails: [...p.rails, { id, x: DUCT_MM, y: plate.h / 2, lengthMm: plate.w / 2 }] }, id, {})
        : setDuct({ ...p, ducts: [...p.ducts, { id, x: DUCT_MM, y: plate.h / 2, widthMm: plate.w / 2, heightMm: DUCT_MM }] }, id, {}),
    )
    if (added) setSelected(id)
  }

  const remove = (): void => {
    if (!saved || !selected || locked) return
    if (edit(t(M.undoRemove, { name: nameOf(saved, selected) }), (p) => removeItem(p, selected, items))) setSelected(null)
  }

  /** Where the pointer is on the plate, in millimetres; null when it is off the drawing. */
  const pointOnPlate = (e: { clientX: number; clientY: number }): { x: number; y: number } | null => {
    const r = svgRef.current?.getBoundingClientRect()
    const v = viewRef.current?.getBoundingClientRect()
    if (!r || !v || e.clientX < v.left || e.clientX > v.right || e.clientY < v.top || e.clientY > v.bottom) return null
    return { x: (e.clientX - r.left - RULER_PX) / scale - PLATE_MARGIN_MM, y: (e.clientY - r.top - RULER_PX) / scale - PLATE_MARGIN_MM }
  }

  /** The change that drops `device` with the pointer at `at`, holding it `grab` in from its top left corner. */
  const dropAt = (device: PanelDevice, at: { x: number; y: number }, grab: { x: number; y: number }): Change => (p) => {
    const onPlate = items.get(device.item)?.mount === 'plate' || (!items.has(device.item) && device.rail === undefined)
    if (onPlate) return placeDevice(p, device, { x: at.x - grab.x, y: at.y - grab.y }, items)
    const middle = at.y - grab.y + sizeOf(device, items).heightMm / 2
    const near = p.rails.filter((r) => Math.abs(r.y - middle) <= RAIL_REACH_MM && at.x >= r.x - 60 && at.x <= r.x + r.lengthMm + 60).sort((a, b) => Math.abs(a.y - middle) - Math.abs(b.y - middle))[0]
    return near ? placeDevice(p, device, { rail: near.id, x: at.x - grab.x - near.x }, items) : null
  }

  /** Follow the pointer until it is let go, showing what `changeAt` would do. `onDrop` gets the last change, or null when it never moved. */
  const drag = (e: ReactPointerEvent, changeAt: (at: { x: number; y: number }) => Change, onDrop: (change: Change | null, moved: boolean) => void): void => {
    if (e.button !== 0) return
    cancelDrag.current?.()
    const win = windowOf(e.currentTarget as Element)
    const from = { x: e.clientX, y: e.clientY }
    const base = saved
    let moved = false
    let change: Change | null = null
    const onMove = (m: PointerEvent): void => {
      if (!moved && Math.hypot(m.clientX - from.x, m.clientY - from.y) < DRAG_PX) return
      moved = true
      const at = pointOnPlate(m)
      change = at && changeAt(at)
      setPreview((base && change?.(base)) || null)
    }
    const stop = (): void => {
      win.removeEventListener('pointermove', onMove)
      win.removeEventListener('pointerup', onUp)
      win.removeEventListener('pointercancel', stop)
      cancelDrag.current = null
      setPreview(null)
    }
    const onUp = (u: PointerEvent): void => {
      onMove(u)
      stop()
      onDrop(change, moved)
    }
    win.addEventListener('pointermove', onMove)
    win.addEventListener('pointerup', onUp)
    win.addEventListener('pointercancel', stop)
    cancelDrag.current = stop
  }

  const pressThing = (kind: PanelThing, id: string, e: ReactPointerEvent): void => {
    setSelected(id)
    const start = pointOnPlate(e)
    if (!saved || locked || !start) return
    if (kind === 'device') {
      const device = saved.devices.find((d) => d.id === id)
      if (!device) return
      const rail = saved.rails.find((r) => r.id === device.rail)
      const corner = rail ? { x: rail.x + device.x, y: rail.y - sizeOf(device, items).heightMm / 2 } : device
      const grab = { x: start.x - corner.x, y: start.y - corner.y }
      drag(e, (at) => dropAt(device, at, grab), (change, moved) => {
        if (moved && !(change && edit(t(M.undoMove, { name: nameOf(saved, id) }), change))) setNote(t(M.noRailHere, { name: nameOf(saved, id) }))
      })
      return
    }
    const thing = kind === 'rail' ? saved.rails.find((r) => r.id === id) : saved.ducts.find((d) => d.id === id)
    if (!thing) return
    const to5 = (v: number): number => Math.round(v / 5) * 5
    const set = kind === 'rail' ? setRail : setDuct
    drag(e, (at) => (p) => set(p, id, { x: to5(thing.x + at.x - start.x), y: to5(thing.y + at.y - start.y) }), (change, moved) => {
      if (moved && change) edit(t(M.undoMove, { name: nameOf(saved, id) }), change)
    })
  }

  const pressCard = (item: PanelItem, e: ReactPointerEvent): void => {
    if (!saved || locked) return
    const device = newDevice(item)
    drag(e, (at) => dropAt(device, at, { x: item.widthMm / 2, y: item.heightMm / 2 }), (change, moved) => {
      if (!moved) return // a click, which the button's own onClick answers
      if (change && edit(t(M.undoAdd, { name: item.name }), change)) setSelected(device.id)
      else setNote(t(item.mount === 'rail' ? M.noRailHere : M.noPlateHere, { name: item.name }))
    })
  }

  const nudge = (dx: number, dy: number): void => {
    if (!saved || !selected) return
    const label = t(M.undoMove, { name: nameOf(saved, selected) })
    edit(label, (p) => {
      const d = p.devices.find((q) => q.id === selected)
      if (d) return d.rail === undefined ? placeDevice(p, d, { x: d.x + dx, y: d.y + dy }, items, true) : dx === 0 ? null : placeDevice(p, d, { rail: d.rail, x: d.x + dx }, items, true)
      const r = p.rails.find((q) => q.id === selected)
      if (r) return setRail(p, r.id, { x: r.x + dx, y: r.y + dy })
      const u = p.ducts.find((q) => q.id === selected)
      return u ? setDuct(p, u.id, { x: u.x + dx, y: u.y + dy }) : null
    }, `panel-nudge:${selected}`)
  }

  useModalKeys(
    () => (cancelDrag.current ? cancelDrag.current() : onClose()),
    (e) => {
      if (dialogRef.current) trapTab(dialogRef.current, e)
      if (keyBelongsToTarget(e) || locked) return
      const action = resolveKeyAction(e, 'editor')
      if (action === 'edit.undo') {
        if (store.getState().scene.panels !== opened.current) {
          undone.current++
          store.undo()
        }
      } else if (action === 'edit.redo') {
        if (undone.current > 0) {
          undone.current--
          store.redo()
        }
      } else if (action === 'edit.delete') remove()
      else {
        const arrow = ARROWS.find(([key]) => matchesChord(key, e))
        if (!arrow || !selected) return
        nudge(arrow[1], arrow[2])
      }
      e.preventDefault()
    },
  )

  const want = filter.trim().toLowerCase()
  const found = [...items.values()].filter((i) => i.name.toLowerCase().includes(want))
  const sizePicker = (
    <>
      <select value={size} onChange={(e) => setSize(Number(e.target.value))} disabled={locked} aria-label={t(M.newPanel)} data-testid="panel-size">
        {SIZES.map(([width, height, depth], i) => (
          <option key={i} value={i}>
            {t(M.size, { width, height, depth })}
          </option>
        ))}
      </select>
      <button className="ctl-btn" onClick={addPanel} disabled={locked || panels.length >= MAX_PANELS} data-testid="panel-new">
        {t(M.newPanel)}
      </button>
    </>
  )

  return createPortal(
    <div className="author-backdrop" onClick={(e) => e.stopPropagation()}>
      <div ref={dialogRef} tabIndex={-1} className="author-dialog panel-dialog" role="dialog" aria-label={t(M.title)} data-testid="control-panels">
        <div className="author-head">
          <h2>{t(M.title)}</h2>
          <div className="panel-bar">
            {saved && (
              <select value={saved.id} onChange={(e) => { setPanelId(e.target.value); setSelected(null); setZoom(null) }} aria-label={t(M.panel)} data-testid="panel-pick">
                {panels.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            {saved && sizePicker}
          </div>
          <button className="author-close" title={t(M.close)} aria-label={t(M.close)} onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        {locked && <div className="ctl-banner panel-locked">{t(state.readOnly ? M.readOnly : M.running)}</div>}
        {!saved || !panel ? (
          <div className="panel-none">
            <p>{t(M.none)}</p>
            <div className="panel-bar">{sizePicker}</div>
          </div>
        ) : (
          <div className="panel-columns">
            <section className="panel-side" aria-label={t(M.devices)}>
              <input type="search" className="getparts-search" placeholder={t(M.search)} aria-label={t(M.search)} value={filter} onChange={(e) => setFilter(e.target.value)} data-testid="panel-search" />
              <div className="panel-list">
                {GROUPS.map(([group, label]) => {
                  const list = found.filter((i) => i.group === group)
                  return list.length === 0 ? null : (
                    <div key={group}>
                      <div className="getparts-section">{t(label)}</div>
                      {list.map((i) => (
                        <button
                          key={i.id}
                          className="panel-card"
                          disabled={locked}
                          title={t(M.addHint, { size: `${i.widthMm} × ${i.heightMm} × ${i.depthMm}` })}
                          onPointerDown={(e) => pressCard(i, e)}
                          onClick={() => addItem(i)}
                          data-testid="panel-card"
                          data-item={i.id}
                        >
                          <span>{i.name}</span>
                          <span className="ctl-dim">{i.widthMm}</span>
                        </button>
                      ))}
                    </div>
                  )
                })}
                {found.length === 0 && <div className="ctl-dim">{t(M.noMatch)}</div>}
                <div className="getparts-section">{t(M.layout)}</div>
                <button className="panel-card" disabled={locked} onClick={() => addThing('rail')} data-testid="panel-add-rail">
                  {t(M.addRail)}
                </button>
                <button className="panel-card" disabled={locked} onClick={() => addThing('duct')} data-testid="panel-add-duct">
                  {t(M.addDuct)}
                </button>
              </div>
            </section>
            <section className="panel-middle">
              <div className="panel-view" ref={viewRef}>
                <PanelDrawing svgRef={svgRef} panel={panel} items={items} scale={scale} selected={selected} marks={marks} onPress={pressThing} onFocusItem={setSelected} onPressEmpty={() => setSelected(null)} />
              </div>
              <div className="panel-zoom">
                <button className="ctl-btn" onClick={() => setZoom(Math.max(0.1, scale / 1.25))} title={t(M.zoomOut)} aria-label={t(M.zoomOut)}>
                  −
                </button>
                <button className="ctl-btn" onClick={() => setZoom(Math.min(12, scale * 1.25))} title={t(M.zoomIn)} aria-label={t(M.zoomIn)} data-testid="panel-zoom-in">
                  +
                </button>
                <button className="ctl-btn" onClick={() => setZoom(null)} data-testid="panel-fit">
                  {t(M.fit)}
                </button>
                <span className="ctl-dim">{t(M.realSize, { percent: Math.round((scale / PX_PER_REAL_MM) * 100) })}</span>
                <span className="panel-note ctl-warn" role="status" data-testid="panel-note">
                  {note}
                </span>
              </div>
            </section>
            <section className="panel-side">
              <Details panel={saved} selected={selected} locked={locked} edit={edit} onRemove={remove} onRemovePanel={removePanel} addresses={addresses} wiredTo={wiredTo} />
              <div className="getparts-section">{t(M.checks)}</div>
              <div className="panel-checks" data-testid="panel-checks">
                {problems.length === 0 && <div className="ctl-dim">{t(saved.devices.length === 0 ? M.empty : M.allGood)}</div>}
                {problems.map((p, i) => (
                  <button key={i} className={`panel-check is-${p.level}`} onClick={() => p.item !== undefined && setSelected(p.item)} data-testid="panel-problem">
                    {p.message}
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}
        <div className="props-foot">
          <button className="props-ok" onClick={onClose} data-testid="panel-done">
            {t(M.done)}
          </button>
        </div>
      </div>
    </div>,
    host,
  )
}

const ARROWS = [
  ['ArrowLeft', -1, 0],
  ['ArrowRight', 1, 0],
  ['ArrowUp', 0, -1],
  ['ArrowDown', 0, 1],
] as const

/** What an edit and a note call one of the panel's things. */
function nameOf(panel: Panel, id: string): string {
  const d = panel.devices.find((q) => q.id === id)
  if (d) return d.tag || (items.get(d.item)?.name ?? d.item)
  return t(panel.rails.some((r) => r.id === id) ? M.rail : M.duct)
}

/** The scale that shows the whole enclosure in its pane, kept up to date with the pane's size. */
function useFitScale(panel: Pick<Panel, 'widthMm' | 'heightMm'> | null): { ref: React.RefObject<HTMLDivElement | null>; fit: number } {
  const ref = useRef<HTMLDivElement>(null)
  const [pane, setPane] = useState({ w: 600, h: 600 })
  const shown = panel !== null
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = (): void => setPane({ w: el.clientWidth, h: el.clientHeight })
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [shown])
  const room = RULER_PX + EDGE_PX + 2
  return { ref, fit: panel ? Math.max(0.05, Math.min((pane.w - room) / panel.widthMm, (pane.h - room) / panel.heightMm)) : 1 }
}

/** A field that commits when it is left or Enter is pressed, and shows what was kept. */
function Field({ label, value, unit, min, max, disabled, testid, onCommit }: { label: string; value: string | number; unit?: string; min?: number; max?: number; disabled: boolean; testid: string; onCommit: (v: string) => void }): ReactElement {
  const input = useRef<HTMLInputElement>(null)
  return (
    <form
      className="panel-field"
      onSubmit={(e) => {
        e.preventDefault()
        input.current?.blur()
      }}
    >
      <label>
        <span>{label}</span>
        <input
          key={value}
          ref={input}
          type={typeof value === 'number' ? 'number' : 'text'}
          step="any"
          min={min}
          max={max}
          defaultValue={value}
          disabled={disabled}
          onBlur={(e) => {
            const v = e.target.value.trim()
            e.target.value = String(value)
            if (v !== String(value) && (typeof value === 'string' || (v !== '' && Number.isFinite(Number(v))))) onCommit(v)
          }}
          data-testid={testid}
        />
        <span className="ctl-dim">{unit}</span>
      </label>
    </form>
  )
}

function Details({ panel, selected, locked, edit, onRemove, onRemovePanel, addresses, wiredTo }: {
  panel: Panel
  selected: string | null
  locked: boolean
  edit: (label: string, change: Change) => boolean
  onRemove: () => void
  onRemovePanel: () => void
  addresses: ReturnType<typeof panelAddresses>
  wiredTo: ReadonlyMap<string, readonly string[]>
}): ReactElement {
  const mm = 'mm' // i18n-ok: a unit
  const removeButton = (
    <button className="ctl-btn" onClick={onRemove} disabled={locked} data-testid="panel-remove">
      {t(M.remove)}
    </button>
  )
  const number = (label: string, value: number, testid: string, name: string, change: (v: number) => Change, range: { min?: number; max?: number } = {}): ReactElement => (
    <Field label={label} value={value} unit={mm} disabled={locked} testid={testid} {...range} onCommit={(v) => edit(name, change(Number(v)))} />
  )

  const device = panel.devices.find((d) => d.id === selected)
  if (device) {
    const item = items.get(device.item)
    const name = nameOf(panel, device.id)
    const channels = addresses.get(device.id) ?? []
    const move = t(M.undoMove, { name })
    return (
      <div className="panel-details" data-testid="panel-details" key={device.id}>
        <h3>{item?.name ?? t(M.notListed)}</h3>
        <div className="ctl-dim">{item ? t(M.itemSize, { width: item.widthMm, height: item.heightMm, depth: item.depthMm }) : device.item}</div>
        <Field label={t(M.tag)} value={device.tag} disabled={locked} testid="panel-tag" onCommit={(v) => edit(t(M.undoRename, { name }), (p) => ({ ...p, devices: p.devices.map((d) => (d.id === device.id ? { ...d, tag: v.slice(0, 32) } : d)) }))} />
        {device.rail !== undefined ? (
          number(t(M.onRail), device.x, 'panel-x', move, (x) => (p) => placeDevice(p, device, { rail: device.rail!, x }, items, true))
        ) : (
          <>
            {number(t(M.fromLeft), device.x, 'panel-x', move, (x) => (p) => placeDevice(p, device, { x, y: device.y }, items, true))}
            {number(t(M.fromTop), device.y, 'panel-y', move, (y) => (p) => placeDevice(p, device, { x: device.x, y }, items, true))}
          </>
        )}
        {removeButton}
        {item?.module?.channels !== undefined && (
          <>
            <div className="getparts-section">{t(M.channels)}</div>
            {channels.length === 0 ? (
              <div className="ctl-dim">{t(item.module.safety ? M.safetyChannels : M.noRackChannels)}</div>
            ) : (
              <table className="panel-channels" data-testid="panel-channels">
                <thead>
                  <tr>
                    <th aria-label={t(M.channel)}>#</th>
                    <th>{t(M.address)}</th>
                    <th>{t(M.usedBy)}</th>
                  </tr>
                </thead>
                <tbody>
                  {channels.map((c) => (
                    <tr key={c.channel}>
                      <td>{c.channel}</td>
                      <td>{c.address}</td>
                      <td>{wiredTo.get(c.address)?.join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>
    )
  }

  const rail = panel.rails.find((r) => r.id === selected)
  if (rail) {
    const [move, resize] = [t(M.undoMove, { name: t(M.rail) }), t(M.undoResize, { name: t(M.rail) })]
    return (
      <div className="panel-details" data-testid="panel-details" key={rail.id}>
        <h3>{t(M.rail)}</h3>
        {number(t(M.length), rail.lengthMm, 'panel-length', resize, (lengthMm) => (p) => setRail(p, rail.id, { lengthMm }))}
        {number(t(M.fromLeft), rail.x, 'panel-x', move, (x) => (p) => setRail(p, rail.id, { x }))}
        {number(t(M.centreFromTop), rail.y, 'panel-y', move, (y) => (p) => setRail(p, rail.id, { y }))}
        {removeButton}
      </div>
    )
  }

  const duct = panel.ducts.find((d) => d.id === selected)
  if (duct) {
    const [move, resize] = [t(M.undoMove, { name: t(M.duct) }), t(M.undoResize, { name: t(M.duct) })]
    return (
      <div className="panel-details" data-testid="panel-details" key={duct.id}>
        <h3>{t(M.duct)}</h3>
        {number(t(M.width), duct.widthMm, 'panel-width', resize, (widthMm) => (p) => setDuct(p, duct.id, { widthMm }))}
        {number(t(M.height), duct.heightMm, 'panel-height', resize, (heightMm) => (p) => setDuct(p, duct.id, { heightMm }))}
        {number(t(M.fromLeft), duct.x, 'panel-x', move, (x) => (p) => setDuct(p, duct.id, { x }))}
        {number(t(M.fromTop), duct.y, 'panel-y', move, (y) => (p) => setDuct(p, duct.id, { y }))}
        {removeButton}
      </div>
    )
  }

  const plate = plateOf(panel)
  const power = panelPower(panel, items)
  const resize = t(M.undoResize, { name: panel.name })
  return (
    <div className="panel-details" data-testid="panel-details" key={panel.id}>
      <h3>{panel.name}</h3>
      <Field label={t(M.name)} value={panel.name} disabled={locked} testid="panel-name" onCommit={(v) => v !== '' && edit(t(M.undoRename, { name: panel.name }), (p) => ({ ...p, name: v.slice(0, 80) }))} />
      {number(t(M.width), panel.widthMm, 'panel-width', resize, (widthMm) => (p) => resizePanel(p, { widthMm }), PANEL_SIZE_MM)}
      {number(t(M.height), panel.heightMm, 'panel-height', resize, (heightMm) => (p) => resizePanel(p, { heightMm }), PANEL_SIZE_MM)}
      {number(t(M.depth), panel.depthMm, 'panel-depth', resize, (depthMm) => (p) => resizePanel(p, { depthMm }), PANEL_DEPTH_MM)}
      <div className="ctl-dim">{t(M.plate, { width: plate.w, height: plate.h })}</div>
      <div className="ctl-dim">{t(M.deviceCount, { count: panel.devices.length, n: panel.devices.length })}</div>
      {(power.demandA > 0 || power.suppliedA > 0) && <div className="ctl-dim" data-testid="panel-load">{power.suppliedA > 0 ? t(M.load, { demand: power.demandA, supplied: power.suppliedA }) : t(M.loadNoSupply, { demand: power.demandA })}</div>}
      <button className="ctl-btn" onClick={onRemovePanel} disabled={locked} data-testid="panel-remove-panel">
        {t(M.removePanel)}
      </button>
    </div>
  )
}
