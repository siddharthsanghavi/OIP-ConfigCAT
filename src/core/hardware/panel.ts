// A control panel drawn to scale (docs/control-panels.md): an enclosure, the rails and wiring ducts on its mounting plate,
// and the devices on them. Everything is in millimetres from the plate's top left corner, x to the right and y down.
// Pure data in, plain results out: the I/O racks and their addresses come from where the modules stand, and nothing here
// draws. Changing a layout is panelEdit.ts.

import { rackAddresses, checkRack } from './rack'
import type { ChannelAddress, Rack, RackProblem } from './rack'
import { UNKNOWN_ITEM_SIZE } from './panelItems'
import type { PanelCatalogue, PanelItem } from './panelItems'
import type { HardwareModule, ModuleCatalogue } from './modules'

export interface PanelRail {
  id: string
  /** its left end */
  x: number
  /** its centre line */
  y: number
  lengthMm: number
}

export interface PanelDuct {
  id: string
  x: number
  y: number
  widthMm: number
  heightMm: number
}

export interface PanelDevice {
  id: string
  /** an item id in the catalogue */
  item: string
  /** the designation, like KF1; empty for an item that has none */
  tag: string
  /** the rail it is on; absent for one screwed to the plate */
  rail?: string
  /** on a rail: from the rail's left end. On the plate: from the plate's left edge. */
  x: number
  /** on the plate: from its top edge. On a rail the rail gives the height, and this is 0. */
  y: number
}

export interface Panel {
  id: string
  name: string
  /** the enclosure's outside */
  widthMm: number
  heightMm: number
  depthMm: number
  rails: readonly PanelRail[]
  ducts: readonly PanelDuct[]
  devices: readonly PanelDevice[]
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** The enclosure is this much larger than its mounting plate, on each side. */
export const PLATE_MARGIN_MM = 25
/** From the enclosure's back to the plate's face. */
export const PLATE_SETBACK_MM = 20
/** A 35 mm top-hat rail: how tall it is, and how far it stands off the plate. */
export const RAIL_HEIGHT_MM = 35
export const RAIL_DEPTH_MM = 7.5
/** Room to bring wires from a duct to a device above or below it. A planning value of ours, not a standard's. */
export const WIRING_GAP_MM = 20
/** Two modules closer than this touch: positions are kept to a tenth of a millimetre. */
const TOUCH_MM = 0.05

export const MAX_PANELS = 32
const MAX_PANEL_ITEMS = 1000
export const PANEL_SIZE_MM = { min: 150, max: 4000 } as const
export const PANEL_DEPTH_MM = { min: 80, max: 1000 } as const

export const roundMm = (v: number): number => Math.round(v * 10) / 10

export const plateOf = (p: Pick<Panel, 'widthMm' | 'heightMm'>): { w: number; h: number } => ({ w: p.widthMm - 2 * PLATE_MARGIN_MM, h: p.heightMm - 2 * PLATE_MARGIN_MM })

export const sizeOf = (d: Pick<PanelDevice, 'item'>, items: PanelCatalogue): { widthMm: number; heightMm: number; depthMm: number } => items.get(d.item) ?? UNKNOWN_ITEM_SIZE

/** Where a device stands on the plate. */
export function deviceRect(panel: Pick<Panel, 'rails'>, d: PanelDevice, items: PanelCatalogue): Rect {
  const { widthMm: w, heightMm: h } = sizeOf(d, items)
  const rail = d.rail === undefined ? undefined : panel.rails.find((r) => r.id === d.rail)
  return rail ? { x: rail.x + d.x, y: rail.y - h / 2, w, h } : { x: d.x, y: d.y, w, h }
}

/** A rail's devices from left to right. */
export const devicesOn = (panel: Pick<Panel, 'devices'>, railId: string): PanelDevice[] => panel.devices.filter((d) => d.rail === railId).sort((a, b) => a.x - b.x)

const railsInOrder = (panel: Panel): PanelRail[] => [...panel.rails].sort((a, b) => a.y - b.y || a.x - b.x)

/**
 * The panel's I/O racks, rails from top to bottom and each from left to right. A rack is a run of modules that touch,
 * because the internal bus passes through their sides: a gap, or a device that is not a module, ends it, and a head starts
 * the next. Power supplies stand beside a rack and are in none.
 */
export function panelRacks(panel: Panel, items: PanelCatalogue): Rack[] {
  const racks: { name: string; slots: { id: string; module: string }[] }[] = []
  for (const rail of railsInOrder(panel)) {
    let end: number | null = null
    for (const d of devicesOn(panel, rail.id)) {
      const module = items.get(d.item)?.module
      if (!module || module.kind === 'supply') {
        end = null
        continue
      }
      if (end === null || d.x - end > TOUCH_MM || module.kind === 'head') racks.push({ name: d.tag, slots: [] })
      racks[racks.length - 1]!.slots.push({ id: d.id, module: d.item })
      end = d.x + module.widthMm
    }
  }
  return racks
}

const modulesOf = (items: PanelCatalogue): ModuleCatalogue => new Map([...items].flatMap(([id, i]) => (i.module ? [[id, i.module] as const] : [])))

/** Every channel's address by device, numbered through all the scene's panels in order (rack.ts rackAddresses). */
export function panelAddresses(panels: readonly Panel[], items: PanelCatalogue): Map<string, ChannelAddress[]> {
  const out = new Map<string, ChannelAddress[]>()
  for (const a of rackAddresses(panels.flatMap((p) => panelRacks(p, items)), modulesOf(items))) {
    const list = out.get(a.slot)
    if (list) list.push(a)
    else out.set(a.slot, [a])
  }
  return out
}

/** The 24 V the panel's supplies deliver and what its modules can draw, in amperes. */
export function panelPower(panel: Panel, items: PanelCatalogue): { suppliedA: number; demandA: number } {
  const modules: HardwareModule[] = panel.devices.flatMap((d) => items.get(d.item)?.module ?? [])
  return {
    suppliedA: modules.reduce((sum, m) => sum + (m.outputA ?? 0), 0),
    demandA: Math.round(modules.reduce((sum, m) => sum + m.fieldA, 0) * 10) / 10,
  }
}

export interface PanelProblem {
  level: RackProblem['level']
  message: string
  /** the device, rail or duct it is about, when it is about one */
  item?: string
}

const overlaps = (a: Rect, b: Rect): boolean => a.x + a.w - b.x > TOUCH_MM && b.x + b.w - a.x > TOUCH_MM && a.y + a.h - b.y > TOUCH_MM && b.y + b.h - a.y > TOUCH_MM
const inside = (r: Rect, w: number, h: number): boolean => r.x >= -TOUCH_MM && r.y >= -TOUCH_MM && r.x + r.w <= w + TOUCH_MM && r.y + r.h <= h + TOUCH_MM

/** What a message calls a device: its designation, or its kind when it has none. */
const called = (d: PanelDevice, item: PanelItem | undefined): string => d.tag || (item?.name ?? d.item)

/** What would stop the panel being built or working: whether everything fits, then its racks, then its 24 V. */
export function checkPanel(panel: Panel, items: PanelCatalogue): PanelProblem[] {
  const out: PanelProblem[] = []
  const add = (level: PanelProblem['level'], message: string, item?: string): void => void out.push({ level, message, ...(item === undefined ? {} : { item }) })
  const plate = plateOf(panel)
  const rails = new Map(panel.rails.map((r) => [r.id, r]))

  for (const r of panel.rails) {
    if (!inside({ x: r.x, y: r.y - RAIL_HEIGHT_MM / 2, w: r.lengthMm, h: RAIL_HEIGHT_MM }, plate.w, plate.h)) add('error', 'A rail runs off the mounting plate.', r.id)
  }
  for (const d of panel.ducts) if (!inside({ x: d.x, y: d.y, w: d.widthMm, h: d.heightMm }, plate.w, plate.h)) add('error', 'A wiring duct runs off the mounting plate.', d.id)

  const placed = panel.devices.map((device) => ({ device, item: items.get(device.item), rect: deviceRect(panel, device, items) }))
  const tags = new Map<string, string>()
  for (const { device, item, rect } of placed) {
    const name = called(device, item)
    if (!item) {
      add('warning', `'${device.item}' is not in the catalogue, so its size is a guess and it is left out of the checks.`, device.id)
      continue
    }
    const key = device.tag.toLowerCase()
    if (key !== '') {
      if (tags.has(key)) add('warning', `Two devices are called ${device.tag}.`, device.id)
      tags.set(key, device.id)
    }
    const rail = device.rail === undefined ? undefined : rails.get(device.rail)
    if (rail && (device.x < -TOUCH_MM || device.x + rect.w > rail.lengthMm + TOUCH_MM)) add('error', `${name} hangs off the end of its rail.`, device.id)
    else if (!inside(rect, plate.w, plate.h)) add('error', `${name} is off the mounting plate.`, device.id)
    const over = item.depthMm + (rail ? RAIL_DEPTH_MM : 0) + PLATE_SETBACK_MM - panel.depthMm
    if (over > 0) add('error', `${name} is ${roundMm(over)} mm too deep for the enclosure, so the door would not close.`, device.id)
    let nearest = Infinity
    for (const duct of panel.ducts) {
      const at: Rect = { x: duct.x, y: duct.y, w: duct.widthMm, h: duct.heightMm }
      if (overlaps(rect, at)) add('error', `${name} is on top of a wiring duct.`, device.id)
      else if (overlaps({ ...rect, y: rect.y - WIRING_GAP_MM, h: rect.h + 2 * WIRING_GAP_MM }, at)) {
        nearest = Math.min(nearest, Math.max(at.y - (rect.y + rect.h), rect.y - (at.y + at.h), 0))
      }
    }
    if (nearest < Infinity) add('warning', `${name} is ${roundMm(nearest)} mm from a wiring duct. Leave ${WIRING_GAP_MM} mm to bring wires in.`, device.id)
    if (!rail && panel.rails.some((r) => overlaps(rect, { x: r.x, y: r.y - RAIL_HEIGHT_MM / 2, w: r.lengthMm, h: RAIL_HEIGHT_MM }))) {
      add('error', `${name} is over a rail, so it cannot be screwed flat to the plate. Shorten or move the rail.`, device.id)
    }
  }
  // sorted by their left edge, so each is compared only with the ones that start before it ends
  const byX = placed.filter((p) => p.item).sort((a, b) => a.rect.x - b.rect.x)
  byX.forEach((a, i) => {
    for (let j = i + 1; j < byX.length && byX[j]!.rect.x < a.rect.x + a.rect.w; j++) {
      const b = byX[j]!
      if (overlaps(a.rect, b.rect)) add('error', `${called(a.device, a.item)} and ${called(b.device, b.item)} are in the same place.`, b.device.id)
    }
  })

  const modules = modulesOf(items)
  for (const rack of panelRacks(panel, items)) {
    for (const { slot, ...p } of checkRack(rack, modules)) add(p.level, p.message, slot)
  }
  const { suppliedA, demandA } = panelPower(panel, items)
  if (suppliedA > 0 && demandA > suppliedA) add('warning', `The modules can draw ${demandA} A, and the panel's 24 V supplies deliver ${suppliedA} A.`)
  return out
}

// ── Reading a saved panel ──────────────────────────────────────────────────────────────────────────

const record = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})
const num = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, roundMm(v))) : null)
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')
const FAR = PANEL_SIZE_MM.max

/**
 * The scene's panels from untrusted JSON, with what was repaired said in `repairs`. An entry that cannot be read is
 * dropped. An item the catalogue lacks is kept: it may come from a pack this build does not have. Undefined when there
 * is none.
 */
export function validatePanels(raw: unknown, repairs: string[]): Panel[] | undefined {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw)) {
    repairs.push('panels is not a list, so it is ignored')
    return undefined
  }
  // every id is unique through all the panels: an address is looked up by its device's id alone
  const ids = new Set<string>()
  const claim = (id: unknown): string | null => {
    if (typeof id !== 'string' || id === '' || id.length > 64 || ids.has(id)) return null
    ids.add(id)
    return id
  }
  const list = <T>(v: unknown, at: string, read: (o: Record<string, unknown>, id: string) => T | null): T[] => {
    if (!Array.isArray(v)) return []
    const out: T[] = []
    v.forEach((r: unknown, i) => {
      const o = record(r)
      const id = out.length < MAX_PANEL_ITEMS ? claim(o.id) : null
      const got = id === null ? null : read(o, id)
      if (got === null) repairs.push(`${at}[${i}] cannot be read, so it is dropped`)
      else out.push(got)
    })
    return out
  }
  const out: Panel[] = []
  raw.forEach((r: unknown, i) => {
    const o = record(r)
    const at = `panels[${i}]`
    const widthMm = num(o.widthMm, PANEL_SIZE_MM.min, PANEL_SIZE_MM.max)
    const heightMm = num(o.heightMm, PANEL_SIZE_MM.min, PANEL_SIZE_MM.max)
    const depthMm = num(o.depthMm, PANEL_DEPTH_MM.min, PANEL_DEPTH_MM.max)
    const id = out.length < MAX_PANELS && widthMm !== null && heightMm !== null && depthMm !== null ? claim(o.id) : null
    if (id === null) return repairs.push(`${at} cannot be read, so it is dropped`)
    const rails = list(o.rails, `${at}.rails`, (v, rid): PanelRail | null => {
      const [x, y, lengthMm] = [num(v.x, -FAR, FAR), num(v.y, -FAR, FAR), num(v.lengthMm, 1, FAR)]
      return x === null || y === null || lengthMm === null ? null : { id: rid, x, y, lengthMm }
    })
    const ducts = list(o.ducts, `${at}.ducts`, (v, did): PanelDuct | null => {
      const [x, y, w, h] = [num(v.x, -FAR, FAR), num(v.y, -FAR, FAR), num(v.widthMm, 1, FAR), num(v.heightMm, 1, FAR)]
      return x === null || y === null || w === null || h === null ? null : { id: did, x, y, widthMm: w, heightMm: h }
    })
    const devices = list(o.devices, `${at}.devices`, (v, did): PanelDevice | null => {
      const [x, y, item] = [num(v.x, -FAR, FAR), num(v.y ?? 0, -FAR, FAR), text(v.item, 128)]
      if (x === null || y === null || item === '') return null
      if (v.rail !== undefined && !rails.some((q) => q.id === v.rail)) return null
      return { id: did, item, tag: text(v.tag, 32), ...(v.rail !== undefined ? { rail: v.rail as string } : {}), x, y }
    })
    out.push({ id, name: text(o.name, 80) || `Panel ${out.length + 1}`, widthMm: widthMm!, heightMm: heightMm!, depthMm: depthMm!, rails, ducts, devices })
  })
  return out.length > 0 ? out : undefined
}
