// The links that speak one PLC vendor's protocol, beside the open ones in externalPlc.ts, which re-exports everything here:
//
//   ExternalPlcEipSession     a Logix controller's tags over EtherNet/IP, by name (core/io/eip.ts; libplctag)
//   ExternalPlcS7Session      an S7-1200/1500 CPU's memory over PUT/GET, at the scene's addresses
//                             (core/io/s7Io.ts, plc/link/s7Client.ts; editor/links/s7Link.ts, loaded on Play as a DeferredLink)
//   ExternalPlcSlmpSession    a MELSEC CPU's devices over SLMP, at the scene's addresses
//                             (core/io/slmpIo.ts, plc/link/slmpClient.ts; editor/links/slmpLink.ts, loaded on Play as a DeferredLink)
//   ExternalPlcAdsSession     a TwinCAT runtime's variables over ADS, by name (core/io/ads.ts; editor/links/adsLink.ts)
//
// The unbranded build has vendorLinks.none.ts in this module's place (scripts/lib/edition-plugin.mjs). A caller names
// anything here behind VENDOR_LINKS (core/edition.ts), apart from plannedVendorLink, which both files have.

import { bindEipPoint, cipTypeName, eipListingFailure, eipNothingAnswered, eipPointsFromTags, eipStatusMessage, eipTagNames, eipUnreachable, eipVariableGroups, fromEipValue, toEipValue } from '../../core/io/eip'
import type { EipBinding, EipPoint, EipTarget } from '../../core/io/eip'
import { adsPointsFromTags, adsRouteText, adsSymbolGroups, adsTagNames } from '../../core/io/ads'
import type { AdsBinding, AdsPoint } from '../../core/io/ads'
import { describeS7Point, s7ClientFromTags, s7DrivenTags, s7Endpoint } from '../../core/io/s7Io'
import type { S7ClientIo } from '../../core/io/s7Io'
import { describeSlmpPoint, slmpClientFromTags, slmpDrivenTags, slmpEndpoint } from '../../core/io/slmpIo'
import type { SlmpClientIo } from '../../core/io/slmpIo'
import type { PartInstance } from '../../core/types'
import { checkWiring } from '../../plc/wiring'
import type { ExternalPlcSettings, PlcLinkSettings } from '../store/storePrefs'
import { NamedLink, NOT_CONNECTED } from './clientLink'
import { DeferredLink } from './deferredLink'
import { adsEndpoint, eipEndpoint, EXTERNAL_PLC_OFF } from './externalPlcStatus'
import type { AdsHost, EipHost, ExternalPlcStatus, PlcIoHost, PlcTagList } from './externalPlcStatus'

/**
 * The table a scene makes for an S7 CPU: every %I, %Q and %M address, and every data block address, at its own bytes (core/io/s7Io.ts). Each
 * tag carries how many parts write it, which is what decides an M tag's direction.
 */
export function deriveS7Io(parts: readonly PartInstance[], settings: Pick<ExternalPlcSettings, 's7Host' | 's7Port' | 's7Rack' | 's7Slot'>): { io: S7ClientIo; problems: string[] } {
  const wiring = checkWiring(parts as Parameters<typeof checkWiring>[0])
  const tags = wiring.tags.map((t) => ({ name: t.name, type: t.type, writers: t.writers.length }))
  const derived = s7ClientFromTags({ host: settings.s7Host, port: settings.s7Port, rack: settings.s7Rack, slot: settings.s7Slot }, tags)
  const problems = wiring.problems.filter((p) => p.kind === 'address').map((p) => p.message)
  return { io: derived.io, problems: [...problems, ...derived.problems.map((p) => `${p.tag}: ${p.message}`)] }
}

/**
 * The table a scene makes for a MELSEC CPU over SLMP: every X, Y, M and D tag at its device (core/io/slmpIo.ts).
 * Each tag carries how many parts write it, which is what decides a Y, M or D tag's direction.
 */
export function deriveSlmpIo(parts: readonly PartInstance[], settings: Pick<ExternalPlcSettings, 'slmpHost' | 'slmpPort'>): { io: SlmpClientIo; problems: string[] } {
  const wiring = checkWiring(parts as Parameters<typeof checkWiring>[0])
  const tags = wiring.tags.map((t) => ({ name: t.name, type: t.type, writers: t.writers.length }))
  const derived = slmpClientFromTags({ host: settings.slmpHost, port: settings.slmpPort }, tags)
  const problems = wiring.problems.filter((p) => p.kind === 'address').map((p) => p.message)
  return { io: derived.io, problems: [...problems, ...derived.problems.map((p) => `${p.tag}: ${p.message}`)] }
}

/** The tags a scene carries over EtherNet/IP: every tag a part is wired to by name, written or read by the controller. */
export function deriveEipPoints(parts: readonly PartInstance[]): { points: EipPoint[]; problems: string[] } {
  const wiring = checkWiring(parts as Parameters<typeof checkWiring>[0])
  return eipPointsFromTags(wiring.tags)
}

/** "Eye  written to the PLC  BOOL": an EtherNet/IP point, with the controller's own type once it has answered. */
export function describeEipPoint(p: EipPoint | EipBinding): string {
  const type = 'cip' in p ? `${cipTypeName(p.cip)}${p.bit ? ' bit' : ''}` : p.type
  return `${p.tag}  ${p.dir === 'toPlc' ? 'written to the PLC' : 'read from the PLC'}${type ? `  ${type}` : ''}`
}

/** The tags a scene carries over ADS: every tag a part is wired to by name, written or read by the PLC. */
export function deriveAdsPoints(parts: readonly PartInstance[]): { points: AdsPoint[]; problems: string[] } {
  const wiring = checkWiring(parts as Parameters<typeof checkWiring>[0])
  return adsPointsFromTags(wiring.tags)
}

/** "MAIN.Eye  written to the PLC  BOOL": an ADS point, with the runtime's own type once it has answered. */
export function describeAdsPoint(p: AdsPoint | AdsBinding): string {
  const type = 'typeName' in p ? p.typeName : p.type
  return `${p.tag}  ${p.dir === 'toPlc' ? 'written to the PLC' : 'read from the PLC'}${type ? `  ${type}` : ''}`
}

/** What Play would carry over one of these protocols, or null when the mode is not one; `w` applies Watch only to the points. */
export function plannedVendorLink(
  parts: readonly PartInstance[],
  settings: PlcLinkSettings,
  w: <P extends { dir: 'toPlc' | 'fromPlc' }>(points: P[]) => P[],
): { points: string[]; problems: string[] } | null {
  if (settings.mode === 'ads') {
    const { points, problems } = deriveAdsPoints(parts)
    return { points: w(points).map(describeAdsPoint), problems }
  }
  if (settings.mode === 'eip') {
    const { points, problems } = deriveEipPoints(parts)
    return { points: w(points).map(describeEipPoint), problems }
  }
  if (settings.mode === 's7') {
    const { io, problems } = deriveS7Io(parts, settings)
    return { points: w(io.points).map(describeS7Point), problems }
  }
  if (settings.mode === 'slmp') {
    const { io, problems } = deriveSlmpIo(parts, settings)
    return { points: w(io.points).map(describeSlmpPoint), problems }
  }
  return null
}

/**
 * Open, list the runtime's symbol table once and let go: the tag picker's read of a TwinCAT PLC while no run holds the
 * link. It uses the default controller's own link, so a run that starts meanwhile replaces it (the shell closes the
 * old one on open); `mayClose` is asked before closing, so this never closes the run's link.
 */
export async function readAdsTagList(host: AdsHost, netId: string, port: number, mayClose: () => boolean): Promise<PlcTagList> {
  const endpoint = adsEndpoint(netId, port)
  const failed = (error: string): PlcTagList => ({ protocol: 'ads', endpoint, from: [], state: 'failed', names: [], groups: [], variables: [], truncated: false, error })
  if (!host.symbols) return failed("this version of the desktop app cannot list a PLC's tags")
  const opened = await host.open({ netId, port })
  if (opened.error) return failed(opened.error)
  try {
    const r = await host.symbols()
    if (r.error) return failed(r.error)
    if (r.code) return failed(adsRouteText(r.code, opened.localNetId ?? ''))
    return { protocol: 'ads', endpoint, from: [], state: 'ready', names: adsTagNames(r.symbols ?? []), groups: adsSymbolGroups(r.symbols ?? []), variables: [], truncated: false, error: null }
  } finally {
    if (mayClose()) await host.close()
  }
}

/** The same for a Logix controller over EtherNet/IP: its tags and each program's, as libplctag lists them. */
export async function readEipTagList(host: EipHost, target: EipTarget, mayClose: () => boolean): Promise<PlcTagList> {
  const endpoint = eipEndpoint(target)
  const failed = (error: string): PlcTagList => ({ protocol: 'eip', endpoint, from: [], state: 'failed', names: [], groups: [], variables: [], truncated: false, error })
  if (!host.tags) return failed("this version of the desktop app cannot list a PLC's tags")
  const opened = await host.open({ ...target })
  if (opened.error) return failed(opened.error)
  try {
    const r = await host.tags()
    if (r.error) return failed(r.error)
    if (r.status !== 'ok') return failed(eipListingFailure(r.status ?? 'no status', target.path))
    return { protocol: 'eip', endpoint, from: [], state: 'ready', names: eipTagNames(r.tags ?? []), groups: eipVariableGroups(r.tags ?? []), variables: [], truncated: false, error: null }
  } finally {
    if (mayClose()) await host.close()
  }
}
/**
 * One run's link to a Logix controller over EtherNet/IP: say where it is, ask it for each scene tag once (which is
 * how it says what type it holds), then one cycle every {@link CLIENT_POLL_MS} - write what the parts publish, read
 * what the PLC drives - for as long as the run lasts. Retries, the watchdog and the status read as the other clients'.
 *
 * There is no connection to lose as such: libplctag opens the session, and reopens it, on its own. A controller that
 * stops answering shows as every request of a cycle timing out, which the link takes as the connection being gone:
 * the watchdog trips, and the tags are asked for anew a second later, since a controller that was re-downloaded may
 * hold different ones. Like OPC UA's, this watchdog cannot see a controller in Program mode: its tags still answer,
 * with whatever the program left in them.
 */
export class ExternalPlcEipSession extends NamedLink<EipPoint, EipBinding> {
  private opened = false

  constructor(
    private readonly host: EipHost,
    readonly target: EipTarget,
    points: readonly EipPoint[],
    problems: string[],
    onChange: () => void,
    now: () => number = () => Date.now(),
  ) {
    super(points, problems, onChange, now)
  }

  private get endpoint(): string {
    return eipEndpoint(this.target)
  }

  protected isOpen(): boolean {
    return this.opened
  }

  protected async open(): Promise<'up' | 'retry' | 'failed'> {
    const { error } = await this.host.open({ ...this.target })
    if (this.closed) return 'failed'
    if (error) {
      // no library, an address the shell refused, a connection the user did not allow: retrying changes none of them
      this.state = 'failed'
      this.error = error
      this.onChange()
      return 'failed'
    }
    this.opened = true
    return 'up'
  }

  /** Ask the controller for every tag once. False when it could not be reached (the link then retries). */
  protected async bind(): Promise<boolean> {
    const r = this.points.length === 0 ? { error: '', tags: [] } : await this.host.bind({ tags: this.points.map((p) => ({ name: p.tag, bit: p.bit })) })
    if (this.closed) return false
    if (r.error || !r.tags) {
      // the shell holds no link for this window any more: say where the controller is again
      if (r.error === NOT_CONNECTED) this.opened = false
      return this.bindFailed(r.error || 'the desktop shell did not answer')
    }
    if (r.tags.length > 0 && r.tags.every((t) => eipUnreachable(t.status))) {
      return this.bindFailed(`nothing answered (${r.tags[0]!.status}): check the address, the path, the controller family, and that the controller is on`)
    }
    // every tag refused the way a wrong path also refuses: one sentence about the path, not a missing tag per line.
    // Retried like silence, since a controller being downloaded answers so too
    const none = eipNothingAnswered(this.points.map((p) => p.tag), r.tags.map((t) => t.status), this.target.path)
    if (none) return this.bindFailed(none)
    const bindings: EipBinding[] = []
    const problems: string[] = []
    this.points.forEach((p, i) => {
      const t = r.tags![i]
      if (!t || t.status !== 'ok' || t.cip === null) {
        problems.push(eipStatusMessage(p.tag, t?.status ?? 'no answer'))
        return
      }
      const b = bindEipPoint(p, t.cip)
      if ('error' in b) problems.push(b.error)
      else bindings.push(b.binding)
    })
    this.bound(bindings, problems)
    return true
  }

  protected async cycle(writing: EipBinding[], reading: EipBinding[]): Promise<void> {
    const r = await this.host.exchange({
      writes: writing.map((b) => ({ name: b.tag, value: toEipValue(b, this.sim[b.tag]) })),
      reads: reading.map((b) => b.tag),
    })
    if (this.closed) return
    if (r.error) {
      if (r.error === NOT_CONNECTED) {
        this.opened = false
        this.dropped('the connection to the PLC was lost')
      } else this.setError(r.error)
      return
    }
    const statuses = [...(r.writes ?? []), ...(r.reads ?? []).map((x) => x.status)]
    if (statuses.length > 0 && statuses.every(eipUnreachable)) {
      this.dropped(`the controller stopped answering (${statuses[0]})`)
      return
    }
    const bad = (tag: string, status: string | undefined, what: string): string | null => (status !== undefined && status !== 'ok' ? `${eipStatusMessage(tag, status)} (on ${what})` : null)
    this.cycled(
      [...writing.map((b, i) => [b.tag, bad(b.tag, r.writes?.[i], 'write')] as const), ...reading.map((b, i) => [b.tag, bad(b.tag, r.reads?.[i]?.status, 'read')] as const)],
      reading.flatMap((b, i) => {
        const got = r.reads?.[i]
        return got && got.status === 'ok' ? [[b.tag, fromEipValue(b, got.value)] as const] : []
      }),
    )
  }

  /** A bit member is off as false, whatever its integer's type. */
  protected offValue(p: EipPoint): boolean | number {
    return p.type === 'BOOL' || p.type === null || p.bit ? false : 0
  }

  protected async shutdown(): Promise<void> {
    await this.host.close()
  }

  status(): ExternalPlcStatus {
    const bound = this.bindings
    return this.namedStatus({
      mode: 'eip',
      endpoint: this.endpoint,
      // libplctag holds the session open itself, so a controller that goes quiet "stopped answering" rather than closed anything
      masters: this.opened && !this.closed ? [this.endpoint] : [],
      points: this.points.map((p) => describeEipPoint(bound?.find((b) => b.tag === p.tag) ?? p)),
    })
  }
}

/** One run's link to an S7 CPU: the S7 session, loaded when the run starts (editor/links/s7Link.ts). */
export function s7Link(host: PlcIoHost, io: S7ClientIo, problems: string[], onChange: () => void): DeferredLink {
  const driven = s7DrivenTags(io)
  return new DeferredLink(driven, async () => new (await import('./s7Link')).ExternalPlcS7Session(host, io, problems, onChange), {
    ...EXTERNAL_PLC_OFF,
    mode: 's7',
    state: 'starting',
    endpoint: s7Endpoint(io),
    driven,
    points: io.points.map(describeS7Point),
    problems,
  })
}

/** One run's link to a MELSEC CPU: the SLMP session, loaded when the run starts (editor/links/slmpLink.ts). */
export function slmpLink(host: PlcIoHost, io: SlmpClientIo, problems: string[], onChange: () => void): DeferredLink {
  const driven = slmpDrivenTags(io)
  return new DeferredLink(driven, async () => new (await import('./slmpLink')).ExternalPlcSlmpSession(host, io, problems, onChange), {
    ...EXTERNAL_PLC_OFF,
    mode: 'slmp',
    state: 'starting',
    endpoint: slmpEndpoint(io),
    driven,
    points: io.points.map(describeSlmpPoint),
    problems,
  })
}

/** One run's link to a TwinCAT runtime: the ADS session, loaded when the run starts (editor/links/adsLink.ts). */
export function adsLink(host: AdsHost, netId: string, port: number, points: readonly AdsPoint[], problems: string[], onChange: () => void): DeferredLink {
  const driven = points.filter((p) => p.dir === 'fromPlc').map((p) => p.tag)
  return new DeferredLink(driven, async () => new (await import('./adsLink')).ExternalPlcAdsSession(host, netId, port, points, problems, onChange), {
    ...EXTERNAL_PLC_OFF,
    mode: 'ads',
    state: 'starting',
    endpoint: adsEndpoint(netId, port),
    driven,
    points: points.map(describeAdsPoint),
    problems,
  })
}
