// What can stand in a control panel: the rack modules (modules.ts) and the devices around them, each with the size it
// takes on the mounting plate (docs/control-panels.md). Like the modules, the generic list names no vendor, and its sizes
// are ordinary ones to plan with, not a data sheet's.

import { catalogueOf, GENERIC_MODULES } from './modules'
import type { HardwareModule, ModuleCatalogue } from './modules'

export type PanelItemGroup = 'rack' | 'power' | 'protection' | 'switching' | 'terminals' | 'drives'

export interface PanelItem {
  id: string
  name: string
  group: PanelItemGroup
  /** `rail`: clips onto a 35 mm rail, centred on it. `plate`: screwed to the plate anywhere. */
  mount: 'rail' | 'plate'
  widthMm: number
  heightMm: number
  /** out from the rail's face, or from the plate for a plate-mounted item */
  depthMm: number
  /** the letters its designation starts with, by what the device does (IEC 81346-2); none for an item that gets no tag */
  letters: string
  /** the rack module it is, when it is one */
  module?: HardwareModule
}

const LETTERS: Record<HardwareModule['kind'], string> = { head: 'KF', io: 'KF', feed: 'KF', supply: 'TB', end: '' }

function itemOf(module: HardwareModule): PanelItem {
  const { id, name, widthMm, heightMm, depthMm } = module
  return { id, name, group: module.kind === 'supply' ? 'power' : 'rack', mount: 'rail', widthMm, heightMm, depthMm, letters: LETTERS[module.kind], module }
}

function device(id: string, name: string, group: PanelItemGroup, letters: string, size: readonly [number, number, number], mount: PanelItem['mount'] = 'rail'): PanelItem {
  return { id, name, group, mount, widthMm: size[0], heightMm: size[1], depthMm: size[2], letters }
}

export const GENERIC_DEVICES: readonly PanelItem[] = [
  device('main-switch-3p', 'Main switch, 3-pole', 'switching', 'QB', [54, 90, 75]),
  device('contactor-3p', 'Contactor, 3-pole', 'switching', 'QA', [45, 80, 85]),
  device('relay-1co', 'Interface relay', 'switching', 'KF', [6.2, 90, 75]),
  device('safety-relay', 'Safety relay', 'switching', 'KF', [22.5, 100, 115]),
  device('breaker-1p', 'Circuit breaker, 1-pole', 'protection', 'FC', [18, 85, 70]),
  device('breaker-3p', 'Circuit breaker, 3-pole', 'protection', 'FC', [54, 85, 70]),
  device('motor-breaker', 'Motor protection breaker', 'protection', 'FC', [45, 90, 80]),
  device('residual-breaker-4p', 'Residual current breaker, 4-pole', 'protection', 'FB', [72, 85, 70]),
  device('terminals-10', 'Terminals, 10-way', 'terminals', 'XD', [52, 50, 45]),
  device('terminals-20', 'Terminals, 20-way', 'terminals', 'XD', [104, 50, 45]),
  device('earth-terminals-5', 'Earth terminals, 5-way', 'terminals', 'XE', [26, 50, 45]),
  device('drive-0k75', 'Variable speed drive, 0.75 kW', 'drives', 'TA', [75, 160, 140], 'plate'),
  device('drive-4k', 'Variable speed drive, 4 kW', 'drives', 'TA', [110, 240, 175], 'plate'),
]

export type PanelCatalogue = ReadonlyMap<string, PanelItem>

/** Every item a panel can hold, by id: a module catalogue's modules, then the other devices. An id used twice is a mistake. */
export function panelCatalogueOf(modules: ModuleCatalogue, ...devices: readonly (readonly PanelItem[])[]): PanelCatalogue {
  const out = new Map<string, PanelItem>([...modules.values()].map((m) => [m.id, itemOf(m)]))
  for (const d of devices.flat()) {
    if (out.has(d.id)) throw new Error(`two panel items have the id '${d.id}'`)
    out.set(d.id, d)
  }
  return out
}

export const GENERIC_PANEL_ITEMS: PanelCatalogue = panelCatalogueOf(catalogueOf(GENERIC_MODULES), GENERIC_DEVICES)

/** Drawn and placed for an item the catalogue does not have (one from a pack this build lacks), so it keeps its place. */
export const UNKNOWN_ITEM_SIZE = { widthMm: 12, heightMm: 100, depthMm: 0 } as const
