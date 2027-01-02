import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EDITION, FULL_EDITION, PART_EXTENSIONS, PROJECT_EXTENSIONS, PUBLISHING, UNBRANDED_EDITION, VENDOR_LINKS } from '../core/edition'
import { toPlcopenXml } from '../plc/exchange/export'
import { importPlcopenXml } from '../plc/exchange/importXml'
import { linkRefusal } from './links/externalPlc'
import { plannedVendorLink } from './links/vendorLinks.none'

// @ts-expect-error - a plain .mjs build helper, untyped
const { neutralShell, neutralText, withoutVendorParts, VENDOR_PARTS } = (await import('../../scripts/lib/edition-plugin.mjs')) as {
  neutralShell: (html: string, full: typeof FULL_EDITION, edition: typeof FULL_EDITION) => string
  neutralText: (text: string, edition: typeof FULL_EDITION) => string
  withoutVendorParts: (source: string) => string
  VENDOR_PARTS: string[]
}
// @ts-expect-error - a plain .mjs script, untyped
const { namesIn } = (await import('../../scripts/check-brand.mjs')) as { namesIn: (text: string) => { name: string }[] }

const read = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

// The unbranded build itself is checked by `npm run build:unbranded`. These hold what that check and the build rest on.
describe('editions', () => {
  it('is the full version outside a vite build that says otherwise', () => {
    expect(EDITION).toBe(FULL_EDITION)
    expect([VENDOR_LINKS, PUBLISHING]).toEqual([true, true])
    expect(linkRefusal({ mode: 'ads', watch: false })).toBeNull()
  })

  it('names nobody in the unbranded version', () => {
    expect(namesIn(JSON.stringify(UNBRANDED_EDITION))).toEqual([])
  })

  it('opens what the other version saved', () => {
    for (const e of [FULL_EDITION, UNBRANDED_EDITION]) {
      expect(PROJECT_EXTENSIONS).toContain(e.projectExt)
      expect(PART_EXTENSIONS).toContain(e.partExt)
    }
  })

  it('reads a program either version exported, with what only our own addData carries', () => {
    const xml = toPlcopenXml('FUNCTION_BLOCK FINAL Belt\nMETHOD Bump : INT\nBump := 1;\nEND_METHOD\nEND_FUNCTION_BLOCK\nVAR b : Belt; END_VAR\nb();')
    const other = xml.replaceAll(FULL_EDITION.xmlNamespace, UNBRANDED_EDITION.xmlNamespace)
    expect(other).not.toBe(xml)
    expect(importPlcopenXml(other)).toEqual(importPlcopenXml(xml))
    expect(importPlcopenXml(other).source).toContain('METHOD Bump : INT')
  })

  it('takes the names out of the page shell and the text the app carries', () => {
    expect(namesIn(neutralShell(read('app/index.html'), FULL_EDITION, UNBRANDED_EDITION).replace(/<!--[\s\S]*?-->/g, ''))).toEqual([])
    for (const f of ['docs/part-authoring-guide.md', 'packages/part-sdk/manifest.schema.json', 'packages/part-sdk/manifest.d.ts', 'packages/part-sdk/global.d.ts', 'packages/part-sdk/index.d.ts']) {
      expect(namesIn(neutralText(read(f), UNBRANDED_EDITION)), f).toEqual([])
    }
  })

  it('leaves out every part named after a vendor product, and only those', () => {
    const catalog = withoutVendorParts(read('src/editor/parts/bundledPackageData.ts'))
    for (const dir of readdirSync(new URL('../../examples/parts', import.meta.url)).filter((d) => d !== '_shared')) {
      const files = ['rig.json', 'behavior.ts'].map((f) => read(`examples/parts/${dir}/${f}`))
      const named = files.some((text) => namesIn(text).length > 0)
      expect(VENDOR_PARTS.includes(dir), dir).toBe(named)
      expect(catalog.split(`'!../../../examples/parts/${dir}/**'`).length - 1, dir).toBe(named ? 2 : 0)
    }
  })

  it('has a stand-in for the vendor links that plans nothing', () => {
    expect(plannedVendorLink()).toBeNull()
  })
})

describe('the leftover-name check', () => {
  it('finds a name in the words a person reads', () => {
    for (const bad of ['Open Industry Project', 'www.openindustryproject.org', 'an OIP part', 'Export Project (.oip)', 'ConfigCAT', 'EtherCAT', 'TwinCAT', 'an S7-1200', 'over ADS', 'EtherNet/IP', 'SLMP']) {
      expect(namesIn(bad), bad).not.toEqual([])
    }
  })

  it('leaves the identifiers a program reads', () => {
    for (const fine of ["'oip-web/appearance'", 'oip.box', '@oip/part-sdk', 'window.__oip', 'file.oip.slice()', "mode === 's7'", 'Modbus TCP', 'OPC UA', 'PLCopen XML']) expect(namesIn(fine), fine).toEqual([])
  })
})
