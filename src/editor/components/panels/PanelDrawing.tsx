// A control panel drawn to scale: the enclosure, its mounting plate, ducts, rails and devices, with a ruler along the top
// and left. It only draws and says what was pressed; ControlPanelWindow.tsx decides what a press or a drag does.
// One SVG unit is one millimetre, so every size in here is the thing's own, except what is divided by `scale`, which
// stays the same size on screen at every zoom.

import type { PointerEvent as ReactPointerEvent, ReactElement, Ref } from 'react'
import { deviceRect, PLATE_MARGIN_MM, plateOf, RAIL_HEIGHT_MM } from '../../../core/hardware/panel'
import type { Panel, PanelDevice, Rect } from '../../../core/hardware/panel'
import type { PanelCatalogue, PanelItem } from '../../../core/hardware/panelItems'
import { defineMessages, t } from '../../../core/i18n'

const M = defineMessages('panelDrawing', {
  drawing: '{name}, drawn to scale',
  rail: 'Rail, {length} mm',
  duct: 'Wiring duct, {width} × {height} mm',
  device: '{tag} {name}',
  unknown: 'Not in the catalogue: {item}',
})

/** Screen pixels kept for the ruler, and on the two sides without one. */
export const RULER_PX = 28
export const EDGE_PX = 14

export type PanelThing = 'device' | 'rail' | 'duct'

interface Props {
  svgRef: Ref<SVGSVGElement>
  panel: Panel
  items: PanelCatalogue
  /** screen pixels per millimetre */
  scale: number
  selected: string | null
  /** ids with an error or a warning on them */
  marks: ReadonlyMap<string, 'error' | 'warning'>
  onPress: (kind: PanelThing, id: string, e: ReactPointerEvent) => void
  onFocusItem: (id: string) => void
  onPressEmpty: () => void
}

export function PanelDrawing({ svgRef, panel, items, scale, selected, marks, onPress, onFocusItem, onPressEmpty }: Props): ReactElement {
  const px = 1 / scale
  const plate = plateOf(panel)
  const left = RULER_PX * px
  const width = panel.widthMm + (RULER_PX + EDGE_PX) * px
  const height = panel.heightMm + (RULER_PX + EDGE_PX) * px
  const thing = (kind: PanelThing, id: string) => ({
    tabIndex: 0,
    'data-testid': `panel-${kind}`,
    'data-id': id,
    onPointerDown: (e: ReactPointerEvent) => {
      e.stopPropagation()
      onPress(kind, id, e)
    },
    onFocus: () => onFocusItem(id),
  })
  const state = (id: string): string => `${selected === id ? ' is-selected' : ''}${marks.has(id) ? ` is-${marks.get(id)}` : ''}`

  return (
    <svg
      ref={svgRef}
      className="panel-svg"
      width={width * scale}
      height={height * scale}
      viewBox={`${-left} ${-left} ${width} ${height}`}
      role="group"
      aria-label={t(M.drawing, { name: panel.name })}
      data-testid="panel-drawing"
      onPointerDown={onPressEmpty}
    >
      <Ruler lengthMm={panel.widthMm} px={px} />
      <Ruler lengthMm={panel.heightMm} px={px} down />
      <rect className="panel-enclosure" width={panel.widthMm} height={panel.heightMm} rx={4} />
      <g transform={`translate(${PLATE_MARGIN_MM} ${PLATE_MARGIN_MM})`}>
        <rect className="panel-plate" width={plate.w} height={plate.h} />
        {panel.ducts.map((d) => (
          <g key={d.id} className={`panel-duct${state(d.id)}`} {...thing('duct', d.id)}>
            <title>{t(M.duct, { width: d.widthMm, height: d.heightMm })}</title>
            <rect x={d.x} y={d.y} width={d.widthMm} height={d.heightMm} />
            <path d={ductSlots(d.x, d.y, d.widthMm, d.heightMm)} />
          </g>
        ))}
        {panel.rails.map((r) => (
          <g key={r.id} className={`panel-rail${state(r.id)}`} {...thing('rail', r.id)}>
            <title>{t(M.rail, { length: r.lengthMm })}</title>
            <rect x={r.x} y={r.y - RAIL_HEIGHT_MM / 2} width={r.lengthMm} height={RAIL_HEIGHT_MM} />
            <path d={`M${r.x} ${r.y - 12.5}h${r.lengthMm}M${r.x} ${r.y + 12.5}h${r.lengthMm}`} />
          </g>
        ))}
        {panel.devices.map((d) => {
          const item = items.get(d.item)
          return (
            <g key={d.id} className={`panel-device ${faceClass(item)}${state(d.id)}`} {...thing('device', d.id)}>
              <title>{item ? t(M.device, { tag: d.tag, name: item.name }).trim() : t(M.unknown, { item: d.item })}</title>
              <Face device={d} item={item} rect={deviceRect(panel, d, items)} px={px} />
            </g>
          )
        })}
      </g>
    </svg>
  )
}

/** A tick every 10 mm where there is room, a longer one every 50, and a number every 100 or more. */
function Ruler({ lengthMm, px, down }: { lengthMm: number; px: number; down?: boolean }): ReactElement {
  const minor = 10 / px >= 5 ? 10 : 50
  const every = [100, 200, 500, 1000].find((n) => n / px >= 34) ?? 1000
  let ticks = ''
  const labels: number[] = []
  for (let mm = 0; mm <= lengthMm; mm += minor) {
    const long = mm % 50 === 0 ? 8 : 4
    ticks += down ? `M${-3 * px} ${mm}h${-long * px}` : `M${mm} ${-3 * px}v${-long * px}`
    if (mm % every === 0) labels.push(mm)
  }
  return (
    <g className="panel-ruler" aria-hidden="true">
      <path d={ticks} />
      {labels.map((mm) => (
        <text key={mm} fontSize={9 * px} transform={down ? `translate(${-14 * px} ${mm}) rotate(-90)` : `translate(${mm} ${-14 * px})`}>
          {mm}
        </text>
      ))}
    </g>
  )
}

/** The slots a duct's wires leave by, every 12.5 mm on its long sides. */
function ductSlots(x: number, y: number, w: number, h: number): string {
  let d = ''
  if (w >= h) for (let at = 6; at < w; at += 12.5) d += `M${x + at} ${y}v${h * 0.22}M${x + at} ${y + h}v${-h * 0.22}`
  else for (let at = 6; at < h; at += 12.5) d += `M${x} ${y + at}h${w * 0.22}M${x + w} ${y + at}h${-w * 0.22}`
  return d
}

function faceClass(item: PanelItem | undefined): string {
  if (!item) return 'face-unknown'
  const m = item.module
  if (m?.safety) return 'face-safety'
  if (m?.signal) return `face-${m.signal}`
  return m ? `face-${m.kind}` : `face-${item.group}`
}

/** What a module's front says it is: DI 8, AO 2. */
const codeOf = (item: PanelItem | undefined): string => (item?.module?.signal ? `${item.module.signal.toUpperCase()} ${item.module.channels}` : '')

/** Where a device's wires go in, as dots across the top and bottom of its front. */
function poles(item: PanelItem | undefined): { top: number; bottom: number } {
  const m = item?.module
  if (m?.kind === 'supply') return { top: 3, bottom: 2 }
  if (m) return { top: 0, bottom: 0 }
  const n = Number(/-(\d)p$/.exec(item?.id ?? '')?.[1] ?? 0) || (item?.group === 'switching' || item?.group === 'protection' ? 3 : 0)
  const fit = Math.min(n, Math.max(1, Math.floor((item?.widthMm ?? 0) / 7)))
  return n === 0 ? { top: 0, bottom: 0 } : { top: fit, bottom: fit }
}

/** A device's front: its outline, a band in its signal's colour, what its kind shows, and its designation. */
function Face({ device, item, rect: { x, y, w, h }, px }: { device: PanelDevice; item: PanelItem | undefined; rect: Rect; px: number }): ReactElement {
  const channels = item?.module?.channels ?? 0
  const terminals = item?.group === 'terminals'
  const { top, bottom } = poles(item)
  const code = codeOf(item)
  const font = 10 * px
  const upright = w >= (device.tag.length * 6.5 + 4) * px
  const shown = device.tag !== '' && (upright || w >= 8.5 * px)
  const both = code !== '' && !upright && h >= (code.length + device.tag.length + 4) * 6.5 * px
  const columns = channels > 8 ? 2 : 1
  const perColumn = channels / columns
  // channels are marked down the upper part of the module, the names below them
  const marksTo = channels > 0 ? 0.45 : 0
  return (
    <>
      <rect className="panel-body" x={x} y={y} width={w} height={h} rx={1} />
      {item?.group === 'rack' && <rect className="panel-band" x={x} y={y} width={w} height={6} />}
      {terminals && <path className="panel-detail" d={Array.from({ length: Math.round(w / 5.2) - 1 }, (_, i) => `M${x + (i + 1) * 5.2} ${y}v${h}`).join('')} />}
      {channels > 0 &&
        Array.from({ length: channels }, (_, i) => (
          <circle
            key={i}
            className="panel-point"
            cx={x + (w * (Math.floor(i / perColumn) * 2 + 1)) / (columns * 2)}
            cy={y + 11 + ((i % perColumn) + 0.5) * ((h * marksTo - 8) / perColumn)}
            r={1.5}
          />
        ))}
      {dots(x, y + 8, w, top)}
      {dots(x, y + h - 8, w, bottom)}
      {(item?.group === 'protection' || item?.id === 'main-switch-3p') && <rect className="panel-toggle" x={x + w / 2 - Math.min(5, w / 4)} y={y + h * 0.24} width={Math.min(10, w / 2)} height={12} rx={1} />}
      {item?.group === 'drives' && <rect className="panel-screen" x={x + w * 0.2} y={y + h * 0.14} width={w * 0.6} height={h * 0.16} rx={2} />}
      {shown &&
        (upright ? (
          <text className="panel-tag" fontSize={font} x={x + w / 2} y={y + h * (channels > 0 ? 0.68 : terminals ? 0.5 : 0.68)}>
            {device.tag}
          </text>
        ) : (
          <text className="panel-tag" fontSize={font} transform={`translate(${x + w / 2} ${y + h * (both ? 0.84 : (1 + marksTo) / 2 + (terminals ? 0 : 0.08))}) rotate(-90)`}>
            {device.tag}
          </text>
        ))}
      {both && shown && (
        <text className="panel-code" fontSize={8 * px} transform={`translate(${x + w / 2} ${y + h * 0.58}) rotate(-90)`}>
          {code}
        </text>
      )}
    </>
  )
}

const dots = (x: number, y: number, w: number, n: number): ReactElement[] => Array.from({ length: n }, (_, i) => <circle key={`${y}:${i}`} className="panel-screw" cx={x + (w * (i + 0.5)) / n} cy={y} r={2} />)
