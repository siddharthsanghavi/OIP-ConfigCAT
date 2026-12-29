// Changing a control panel's layout (panel.ts): each function takes the panel and returns the next one, or null when there
// is no room or nothing to change. Devices on a rail never end up on top of each other: one dropped between two that touch
// pushes the ones to its right along, and one taken out of a touching run closes the run up, so a rack stays one rack.

import { devicesOn, PANEL_DEPTH_MM, PANEL_SIZE_MM, plateOf, RAIL_HEIGHT_MM, roundMm, sizeOf } from './panel'
import type { Panel, PanelDevice, PanelDuct, PanelRail } from './panel'
import type { PanelCatalogue } from './panelItems'

/** Dropped this close to a neighbour, or to the rail's end, a device goes against it. */
const SNAP_MM = 8
const TOUCH_MM = 0.05
export const DUCT_MM = 40
/** One row of the starting layout: a duct, then this much for a rail and the devices on it. */
const MIN_ROW_MM = 175
const RAIL_INSET_MM = 10

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v))

/** Every id in use, so a new one is unique through all the scene's panels. */
const idsOf = (panels: readonly Panel[]): Set<string> => new Set(panels.flatMap((p) => [p.id, ...p.rails.map((r) => r.id), ...p.ducts.map((d) => d.id), ...p.devices.map((d) => d.id)]))

/** The next free id for each prefix asked for, over every panel in the scene. */
export function idMaker(panels: readonly Panel[]): (prefix: string) => string {
  const used = idsOf(panels)
  return (prefix) => {
    let n = 1
    while (used.has(`${prefix}${n}`)) n++
    used.add(`${prefix}${n}`)
    return `${prefix}${n}`
  }
}

/** The next free designation with these letters, over every panel in the scene: KF1, KF2. */
export function nextTag(panels: readonly Panel[], letters: string): string {
  if (letters === '') return ''
  const used = new Set(panels.flatMap((p) => p.devices.map((d) => d.tag.toLowerCase())))
  let n = 1
  while (used.has(`${letters}${n}`.toLowerCase())) n++
  return `${letters}${n}`
}

/** A new enclosure with ducts round its plate and between its rows, and a rail in each row. */
export function newPanel(panels: readonly Panel[], name: string, size: Pick<Panel, 'widthMm' | 'heightMm' | 'depthMm'>): Panel {
  const id = idMaker(panels)
  const { w, h } = plateOf(size)
  const rows = Math.max(1, Math.floor((h - DUCT_MM) / (MIN_ROW_MM + DUCT_MM)))
  const pitch = (h - DUCT_MM) / rows
  const across = w - 2 * DUCT_MM
  return {
    id: id('panel'),
    name,
    ...size,
    ducts: [
      { id: id('duct'), x: 0, y: 0, widthMm: DUCT_MM, heightMm: h },
      { id: id('duct'), x: w - DUCT_MM, y: 0, widthMm: DUCT_MM, heightMm: h },
      ...Array.from({ length: rows + 1 }, (_, i): PanelDuct => ({ id: id('duct'), x: DUCT_MM, y: roundMm(i * pitch), widthMm: across, heightMm: DUCT_MM })),
    ],
    rails: Array.from({ length: rows }, (_, i): PanelRail => ({ id: id('rail'), x: DUCT_MM + RAIL_INSET_MM, y: roundMm(i * pitch + (DUCT_MM + pitch) / 2), lengthMm: across - 2 * RAIL_INSET_MM })),
    devices: [],
  }
}

/** The enclosure's size changed, held to what an enclosure can be. The layout stays where it is: checkPanel says what no longer fits. */
export function resizePanel(panel: Panel, size: Partial<Pick<Panel, 'widthMm' | 'heightMm' | 'depthMm'>>): Panel {
  return {
    ...panel,
    widthMm: clamp(roundMm(size.widthMm ?? panel.widthMm), PANEL_SIZE_MM.min, PANEL_SIZE_MM.max),
    heightMm: clamp(roundMm(size.heightMm ?? panel.heightMm), PANEL_SIZE_MM.min, PANEL_SIZE_MM.max),
    depthMm: clamp(roundMm(size.depthMm ?? panel.depthMm), PANEL_DEPTH_MM.min, PANEL_DEPTH_MM.max),
  }
}

interface Span {
  id: string
  x: number
  w: number
}

/**
 * Where a device `w` wide goes on a rail when dropped at `want`, and what it pushes along; null when the rail is full.
 * `seen` is the others as they stood on screen, before the run the device left closed up: which ones it was dropped past
 * is read from there.
 */
function fit(others: readonly Span[], railMm: number, w: number, want: number, snap: boolean, seen = others): { x: number; moved: Map<string, number> } | null {
  const at = clamp(want, 0, Math.max(0, railMm - w))
  const mid = at + w / 2
  const left = others.slice(0, seen.filter((o) => o.x + o.w / 2 < mid).length)
  const right = others.slice(left.length)
  const after = left.length > 0 ? left[left.length - 1]!.x + left[left.length - 1]!.w : 0
  const before = right.length > 0 ? right[0]!.x : railMm
  let x = Math.max(at, after)
  // dropped where two neighbours touch, it goes in between them, however wide they are
  const between = left.length > 0 && right.length > 0 && before - after <= TOUCH_MM
  if (snap && (between || x - after <= SNAP_MM)) x = after
  else if (snap && Math.abs(before - (x + w)) <= SNAP_MM && before - w >= after) x = before - w
  const moved = new Map<string, number>()
  let end = x + w
  for (const o of right) {
    if (o.x >= end - TOUCH_MM) break
    moved.set(o.id, end)
    end += o.w
  }
  if (end <= railMm + TOUCH_MM) return { x, moved }
  // no room to push: the nearest gap that is wide enough
  let best: number | null = null
  let from = 0
  for (const o of [...others, { id: '', x: railMm, w: 0 }]) {
    if (o.x - from >= w - TOUCH_MM) {
      const near = clamp(at, from, Math.max(from, o.x - w))
      if (best === null || Math.abs(near - at) < Math.abs(best - at)) best = near
    }
    from = Math.max(from, o.x + o.w)
  }
  return best === null ? null : { x: best, moved: new Map() }
}

const spansOn = (panel: Panel, rail: string, items: PanelCatalogue): Span[] => devicesOn(panel, rail).map((d) => ({ id: d.id, x: d.x, w: sizeOf(d, items).widthMm }))

/** The panel without a device, with the touching run it stood in closed up behind it. */
function without(panel: Panel, id: string, items: PanelCatalogue): Panel {
  const gone = panel.devices.find((d) => d.id === id)
  const devices = panel.devices.filter((d) => d.id !== id)
  if (!gone || gone.rail === undefined) return { ...panel, devices }
  const width = sizeOf(gone, items).widthMm
  const run = spansOn(panel, gone.rail, items)
  const at = run.findIndex((s) => s.id === id)
  const back = new Set<string>()
  // only a run that touches on both sides closes up: the first device taken away leaves the rest where they stand
  const prev = run[at - 1]
  if (prev && gone.x - (prev.x + prev.w) <= TOUCH_MM) {
    let end = gone.x + width
    for (const s of run.slice(at + 1)) {
      if (s.x - end > TOUCH_MM) break
      back.add(s.id)
      end = s.x + s.w
    }
  }
  return { ...panel, devices: devices.map((d) => (back.has(d.id) ? { ...d, x: roundMm(d.x - width) } : d)) }
}

/** Where a device is put: a rail and how far along it, or a point on the plate. Both name the device's left edge. */
export type Place = { rail: string; x: number } | { x: number; y: number }

/**
 * `device` put at `place`: a new one, or one of the panel's moved. On a rail it is snapped against a neighbour, and pushes
 * along what is in its way. `exact` puts it at the position given, for a typed one: nothing snaps, and the run it leaves
 * stays open. Null when it does not mount there, or the rail has no room.
 */
export function placeDevice(panel: Panel, device: PanelDevice, place: Place, items: PanelCatalogue, exact = false): Panel | null {
  const item = items.get(device.item)
  const { widthMm: w, heightMm: h } = sizeOf(device, items)
  const rest = exact ? { ...panel, devices: panel.devices.filter((d) => d.id !== device.id) } : without(panel, device.id, items)
  if (!('rail' in place)) {
    // an unknown item goes back only where it says it was
    if (item ? item.mount !== 'plate' : device.rail !== undefined) return null
    const plate = plateOf(panel)
    const { rail: _rail, ...free } = device
    const at = { ...free, x: roundMm(clamp(place.x, 0, Math.max(0, plate.w - w))), y: roundMm(clamp(place.y, 0, Math.max(0, plate.h - h))) }
    return { ...rest, devices: [...rest.devices, at] }
  }
  const rail = panel.rails.find((r) => r.id === place.rail)
  if (!rail || (item ? item.mount !== 'rail' : device.rail === undefined)) return null
  const got = fit(spansOn(rest, rail.id, items), rail.lengthMm, w, place.x, !exact, spansOn(panel, rail.id, items).filter((s) => s.id !== device.id))
  if (!got) return null
  return {
    ...rest,
    devices: [
      ...rest.devices.map((d) => (got.moved.has(d.id) ? { ...d, x: roundMm(got.moved.get(d.id)!) } : d)),
      { ...device, rail: rail.id, x: roundMm(got.x), y: 0 },
    ],
  }
}

/**
 * Where a new device goes when none is chosen: after the last device on `rail`, or else on the first rail that has room at
 * its end or in a gap. A plate-mounted one goes to the top left, inside the ducts.
 */
export function freePlace(panel: Panel, itemId: string, items: PanelCatalogue, rail?: string): Place | null {
  const item = items.get(itemId)
  if (!item) return null
  if (item.mount === 'plate') return { x: DUCT_MM + RAIL_INSET_MM, y: DUCT_MM + RAIL_INSET_MM }
  const order = [...panel.rails].sort((a, b) => Number(b.id === rail) - Number(a.id === rail) || a.y - b.y)
  for (const r of order) {
    const on = spansOn(panel, r.id, items)
    const last = on[on.length - 1]
    const x = last ? last.x + last.w : 0
    if (fit(on, r.lengthMm, item.widthMm, x, true)) return { rail: r.id, x }
  }
  return null
}

/** Take a device, a rail with everything on it, or a duct out of the panel. */
export function removeItem(panel: Panel, id: string, items: PanelCatalogue): Panel {
  if (panel.devices.some((d) => d.id === id)) return without(panel, id, items)
  return { ...panel, rails: panel.rails.filter((r) => r.id !== id), ducts: panel.ducts.filter((d) => d.id !== id), devices: panel.devices.filter((d) => d.rail !== id) }
}

/** Move or resize a rail, kept on the plate. The devices on it go with it. */
export function setRail(panel: Panel, id: string, patch: Partial<Omit<PanelRail, 'id'>>): Panel {
  const plate = plateOf(panel)
  return {
    ...panel,
    rails: panel.rails.map((r) => {
      if (r.id !== id) return r
      const lengthMm = clamp(roundMm(patch.lengthMm ?? r.lengthMm), RAIL_HEIGHT_MM, plate.w)
      const half = RAIL_HEIGHT_MM / 2
      return { id, lengthMm, x: roundMm(clamp(patch.x ?? r.x, 0, plate.w - lengthMm)), y: roundMm(clamp(patch.y ?? r.y, half, plate.h - half)) }
    }),
  }
}

/** Move or resize a duct, kept on the plate. */
export function setDuct(panel: Panel, id: string, patch: Partial<Omit<PanelDuct, 'id'>>): Panel {
  const plate = plateOf(panel)
  return {
    ...panel,
    ducts: panel.ducts.map((d) => {
      if (d.id !== id) return d
      const widthMm = clamp(roundMm(patch.widthMm ?? d.widthMm), 10, plate.w)
      const heightMm = clamp(roundMm(patch.heightMm ?? d.heightMm), 10, plate.h)
      return { id, widthMm, heightMm, x: roundMm(clamp(patch.x ?? d.x, 0, plate.w - widthMm)), y: roundMm(clamp(patch.y ?? d.y, 0, plate.h - heightMm)) }
    }),
  }
}
