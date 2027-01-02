import { describe, expect, it } from 'vitest'
import { checkPanel, deviceRect, devicesOn, panelAddresses, panelPower, panelRacks, plateOf, validatePanels } from './panel'
import type { Panel, PanelDevice } from './panel'
import { freePlace, idMaker, newPanel, nextTag, placeDevice, removeItem, resizePanel, setDuct, setRail } from './panelEdit'
import { GENERIC_PANEL_ITEMS as items, panelCatalogueOf } from './panelItems'
import { GENERIC_CATALOGUE } from './modules'

const SIZE = { widthMm: 600, heightMm: 800, depthMm: 250 }
const empty = (): Panel => newPanel([], 'Panel 1', SIZE)

/** The panel with items added one after another, on `rail` or the first with room. */
function filled(panel: Panel, ids: readonly string[], rail?: string): Panel {
  for (const item of ids) {
    const device: PanelDevice = { id: idMaker([panel])('d'), item, tag: nextTag([panel], items.get(item)!.letters), x: 0, y: 0 }
    const next = placeDevice(panel, device, freePlace(panel, item, items, rail)!, items)
    if (!next) throw new Error(`no room for ${item}`)
    panel = next
  }
  return panel
}
const onRail = (p: Panel, rail = 0): [string, number][] => devicesOn(p, p.rails[rail]!.id).map((d) => [d.item, d.x])
const move = (p: Panel, id: string, x: number, rail = 0): Panel => placeDevice(p, p.devices.find((d) => d.id === id)!, { rail: p.rails[rail]!.id, x }, items)!
const problems = (p: Panel): string[] => checkPanel(p, items).map((q) => `${q.level}: ${q.message}`)

const RACK = ['head', 'di-8', 'do-8', 'end-cover']

describe('a new panel', () => {
  it('has a plate smaller than the enclosure, rows of rails between ducts, and nothing wrong with it', () => {
    const p = empty()
    expect(plateOf(p)).toEqual({ w: 550, h: 750 })
    expect(p.rails).toHaveLength(3)
    expect(p.ducts).toHaveLength(6)
    expect(problems(p)).toEqual([])
  })

  it('has room in every row for the tallest thing a rail takes, at every offered size', () => {
    for (const [w, h, d] of [[400, 500, 200], [600, 600, 250], [600, 800, 250], [800, 1000, 300], [800, 1200, 300]] as const) {
      let p = newPanel([], 'P', { widthMm: w, heightMm: h, depthMm: d })
      for (const r of p.rails) p = filled(p, ['supply-24v-5a'], r.id)
      expect(problems(p), `${w} x ${h}`).toEqual([])
    }
  })
})

describe('devices on a rail', () => {
  it('stand side by side at their own widths', () => {
    expect(onRail(filled(empty(), RACK))).toEqual([['head', 0], ['di-8', 45], ['do-8', 57], ['end-cover', 69]])
  })

  it('go on the next rail when one is full', () => {
    const p = filled(empty(), Array<string>(6).fill('supply-24v-20a'))
    expect(onRail(p)).toHaveLength(5)
    expect(onRail(p, 1)).toHaveLength(1)
  })

  it('let one in between two that touch, and push the rest along', () => {
    const p = filled(empty(), RACK)
    const got = placeDevice(p, { id: 'new', item: 'ai-4', tag: 'KF9', x: 0, y: 0 }, { rail: p.rails[0]!.id, x: 42 }, items)!
    expect(onRail(got)).toEqual([['head', 0], ['ai-4', 45], ['di-8', 57], ['do-8', 69], ['end-cover', 81]])
  })

  it('go right between two that touch, however wide they are', () => {
    const p = filled(empty(), ['supply-24v-20a', 'supply-24v-20a'])
    const got = placeDevice(p, { id: 'new', item: 'breaker-1p', tag: '', x: 0, y: 0 }, { rail: p.rails[0]!.id, x: 115 }, items)!
    expect(onRail(got)).toEqual([['supply-24v-20a', 0], ['breaker-1p', 90], ['supply-24v-20a', 108]])
  })

  it('close up when one is taken out, and change places when one is dragged past another', () => {
    const p = filled(empty(), RACK)
    expect(onRail(removeItem(p, 'd2', items))).toEqual([['head', 0], ['do-8', 45], ['end-cover', 57]])
    expect(onRail(move(p, 'd2', 60))).toEqual([['head', 0], ['do-8', 45], ['di-8', 57], ['end-cover', 69]])
  })

  it('snap against a neighbour, and otherwise stay where they are put', () => {
    const p = filled(empty(), ['breaker-1p', 'breaker-1p'])
    expect(onRail(move(p, 'd2', 24))[1]).toEqual(['breaker-1p', 18])
    expect(onRail(move(p, 'd2', 60))[1]).toEqual(['breaker-1p', 60])
    expect(onRail(move(p, 'd2', 5000))[1]).toEqual(['breaker-1p', p.rails[0]!.lengthMm - 18])
  })

  it('go exactly where a typed position says, and leave the run they were in open', () => {
    const p = filled(empty(), RACK)
    const got = placeDevice(p, p.devices[1]!, { rail: p.rails[0]!.id, x: 47 }, items, true)!
    expect(onRail(got)).toEqual([['head', 0], ['di-8', 47], ['do-8', 59], ['end-cover', 71]])
  })

  it('never overlap, wherever they are dropped', () => {
    let p = filled(empty(), ['supply-24v-10a', ...RACK, 'terminals-20', 'breaker-3p', 'relay-1co', 'relay-1co'], 'rail1')
    for (let i = 0; i < 400; i++) {
      const d = p.devices[(i * 7) % p.devices.length]!
      p = placeDevice(p, d, { rail: p.rails[i % 11 === 0 ? 1 : 0]!.id, x: (i * 137) % 470 }, items) ?? p
      expect(checkPanel(p, items).filter((q) => /same place|hangs off/.test(q.message))).toEqual([])
    }
  })

  it('refuse a full rail and the bare plate', () => {
    const p = filled(empty(), Array<string>(5).fill('supply-24v-20a'))
    expect(placeDevice(p, { id: 'x', item: 'supply-24v-20a', tag: '', x: 0, y: 0 }, { rail: p.rails[0]!.id, x: 0 }, items)).toBeNull()
    expect(placeDevice(p, { id: 'x', item: 'head', tag: '', x: 0, y: 0 }, { x: 10, y: 10 }, items)).toBeNull()
    expect(placeDevice(p, { id: 'x', item: 'drive-4k', tag: '', x: 0, y: 0 }, { rail: p.rails[0]!.id, x: 0 }, items)).toBeNull()
  })
})

describe('racks and addresses from the layout', () => {
  it('make a rack of modules that touch, and end it at a gap or another device', () => {
    const p = filled(empty(), ['supply-24v-10a', ...RACK, 'breaker-1p', 'head', 'di-4', 'end-cover'])
    expect(panelRacks(p, items).map((r) => r.slots.map((s) => s.module))).toEqual([RACK, ['head', 'di-4', 'end-cover']])
    const gap = { ...p, devices: p.devices.map((d) => (d.id === 'd4' || d.id === 'd5' ? { ...d, x: d.x + 1 } : d)) }
    expect(problems(gap)).toContainEqual(expect.stringContaining('must start with a head. It starts with 8-channel digital output'))
  })

  it('number the channels from the top rail down, and on into the next panel', () => {
    let a = empty()
    a = filled(a, ['head', 'di-4', 'end-cover'], a.rails[1]!.id)
    a = filled(a, ['head', 'di-16', 'end-cover'], a.rails[0]!.id)
    const b = filled(newPanel([a], 'Panel 2', SIZE), [])
    const c = placeDevice(b, { id: 'h2', item: 'head', tag: '', x: 0, y: 0 }, { rail: b.rails[0]!.id, x: 0 }, items)!
    const d = placeDevice(c, { id: 'i2', item: 'di-4', tag: '', x: 0, y: 0 }, { rail: b.rails[0]!.id, x: 45 }, items)!
    const got = panelAddresses([a, d], items)
    expect(got.get('d5')![0]!.address).toBe('%IX0.0')
    expect(got.get('d2')![0]!.address).toBe('%IX2.0')
    expect(got.get('i2')![0]!.address).toBe('%IX3.0')
  })
})

describe('panel checks', () => {
  it('pass a panel that could be built', () => {
    const p = filled(empty(), ['main-switch-3p', 'breaker-3p', 'supply-24v-10a', ...RACK, 'terminals-20'])
    expect(problems(p)).toEqual([])
    expect(panelPower(p, items)).toEqual({ suppliedA: 10, demandA: 4.1 })
  })

  it('say what is too deep, off the plate or off its rail', () => {
    const p = filled(empty(), ['supply-24v-10a'])
    expect(problems(resizePanel(p, { depthMm: 140 }))).toEqual(['error: TB1 is 7.5 mm too deep for the enclosure, so the door would not close.'])
    expect(problems(resizePanel(p, { heightMm: 400 }))).toEqual(expect.arrayContaining([expect.stringContaining('A rail runs off'), expect.stringContaining('A wiring duct runs off')]))
    expect(problems(setRail(p, p.rails[0]!.id, { lengthMm: 50 }))).toEqual(['error: TB1 hangs off the end of its rail.'])
  })

  it('say what is on a duct, near one, or in the same place', () => {
    const p = filled(empty(), ['drive-4k', 'head', 'end-cover'])
    expect(problems(p)).toEqual(expect.arrayContaining([expect.stringContaining('TA1 is on top of a wiring duct'), expect.stringContaining('are in the same place')]))
    expect(problems(filled(newPanel([], 'P', SIZE), ['drive-4k'])).filter((q) => q.includes('over a rail'))).toHaveLength(1)
    const near = filled(empty(), ['head', 'end-cover'])
    expect(problems(setRail(near, near.rails[0]!.id, { y: 100 }))[0]).toBe('warning: KF1 is 10 mm from a wiring duct. Leave 20 mm to bring wires in.')
    expect(problems(setDuct(near, near.ducts[2]!.id, { y: 60 })).join()).toContain('on top of a wiring duct')
  })

  it('say when a designation is used twice or the 24 V runs short', () => {
    const p = filled(empty(), ['supply-24v-5a', 'head', 'do-16', 'end-cover'])
    expect(problems(p)).toEqual(["warning: The modules can draw 8 A, and the panel's 24 V supplies deliver 5 A."])
    expect(problems({ ...p, devices: p.devices.map((d) => ({ ...d, tag: d.tag && 'A1' })) })).toContain('warning: Two devices are called A1.')
  })
})

describe('rails and ducts', () => {
  it('move on the plate only, and a rail takes its devices with it', () => {
    const p = filled(empty(), ['head'])
    const got = setRail(p, p.rails[0]!.id, { x: -50, y: 400 })
    expect(got.rails[0]).toMatchObject({ x: 0, y: 400 })
    expect(deviceRect(got, got.devices[0]!, items)).toEqual({ x: 0, y: 350, w: 45, h: 100 })
    expect(removeItem(p, p.rails[0]!.id, items).devices).toEqual([])
  })
})

describe('reading saved panels', () => {
  it('gives back what was saved', () => {
    const repairs: string[] = []
    const p = [filled(empty(), ['drive-0k75', ...RACK])]
    expect(validatePanels(JSON.parse(JSON.stringify(p)), repairs)).toEqual(p)
    expect(repairs).toEqual([])
  })

  it('drops what it cannot read and says so, and keeps an item it does not know', () => {
    const repairs: string[] = []
    const p = filled(empty(), ['head'])
    const raw = { ...p, devices: [...p.devices, { id: 'pack', item: 'other-pack:module', tag: 'KF7', rail: 'rail1', x: 45, y: 0 }, { id: 'lost', item: 'head', rail: 'nope', x: 0 }, { id: 'd1', item: 'head', x: 0 }, 7] }
    const got = validatePanels([raw, { id: 'x' }, null], repairs)!
    expect(got).toHaveLength(1)
    expect(got[0]!.devices.map((d) => d.id)).toEqual(['d1', 'pack'])
    expect(repairs).toHaveLength(5)
    expect(problems(got[0]!)).toContainEqual(expect.stringContaining("'other-pack:module' is not in the catalogue"))
    expect(onRail(move(got[0]!, 'pack', 100))[1]).toEqual(['other-pack:module', 100])
    expect(validatePanels('no', [])).toBeUndefined()
    expect(validatePanels(undefined, [])).toBeUndefined()
  })
})

it('a pack cannot reuse an item id', () => {
  expect(() => panelCatalogueOf(GENERIC_CATALOGUE, [items.get('head')!])).toThrow("'head'")
})
