import type { TagValue } from '../../plc/types'
import type { ExternalPlcLink, ExternalPlcStatus } from './externalPlcStatus'

/**
 * A link whose code loads on Play rather than with the app: the S7 session (editor/links/s7Link.ts) and the protocol under
 * it are a lazy chunk, since most people never connect to an S7 CPU. What the controller needs at once - the
 * tags the PLC drives, and a status to show - is known from the table without it. Until the code has loaded,
 * the parts' tags are kept for the session's first write and the PLC drives nothing.
 */
export class DeferredLink implements ExternalPlcLink {
  private inner: ExternalPlcLink | null = null
  private closed = false
  private failed: string | null = null
  private readonly latest: Record<string, TagValue> = {}

  constructor(
    readonly driven: string[],
    private readonly load: () => Promise<ExternalPlcLink>,
    /** the status to show while the code loads */
    private readonly before: ExternalPlcStatus,
  ) {}

  async start(initial: Readonly<Record<string, TagValue>>): Promise<void> {
    Object.assign(this.latest, initial)
    let link: ExternalPlcLink
    try {
      link = await this.load()
    } catch (e) {
      this.failed = `could not load the link: ${e instanceof Error ? e.message : String(e)}`
      return
    }
    if (this.closed) return
    this.inner = link
    await link.start(this.latest)
  }

  exchange(simTags: Readonly<Record<string, TagValue>>): Record<string, number | boolean | string> | null {
    if (this.inner) return this.inner.exchange(simTags)
    Object.assign(this.latest, simTags)
    return null
  }

  async stop(): Promise<void> {
    this.closed = true
    await this.inner?.stop()
  }

  status(): ExternalPlcStatus {
    if (this.inner) return this.inner.status()
    if (this.failed) return { ...this.before, state: 'failed', error: this.failed }
    return { ...this.before, state: this.closed ? 'off' : 'starting' }
  }
}
