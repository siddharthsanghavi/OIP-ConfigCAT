// FOLLOWING A REAL AXIS, shared by the servo parts, the XTS track and the XPlanar table: a controller outside the app
// moves a real or simulated axis, and the part shows where that axis stands.
// scripts/build-parts.mjs joins this module into each part's behavior.ts, so every shipped part stands alone.
//
// The position arrives about every 20 ms, on a clock of its own, so some steps get no new value and some get a longer
// jump. Followed as it comes, that shakes a load off. The part shows the mean of the last WINDOW seconds instead: about
// half the window late, never past a position the axis had, and exactly on it once the axis stands.

const WINDOW = 0.1

export const mirrorState = () => ({ seen: [], next: 0, last: NaN })

// One tick: `reading` in the part's own unit, or null while there is none yet. Returns where to show the axis, or null.
// `period` is what the position wraps at (a turn, a loop), 0 for an axis that does not wrap. The result is not wrapped.
export function mirrorAxis(m, reading, period, dt) {
  if (reading === null || !Number.isFinite(reading)) return m.seen.length ? meanOf(m.seen) : null
  // a wrapping axis is taken the short way round, whether its controller wraps the position or counts on
  m.last = period > 0 && m.seen.length ? m.last + (reading - m.last - period * Math.round((reading - m.last) / period)) : reading
  const n = Math.max(1, Math.round(WINDOW / dt))
  if (!m.seen.length) for (let i = 0; i < n; i++) m.seen.push(m.last)
  m.seen[m.next % m.seen.length] = m.last
  m.next = (m.next + 1) % m.seen.length
  return meanOf(m.seen)
}

// The mean, taken about the first value, so a standing axis gives its position exactly.
function meanOf(seen) {
  let sum = 0
  for (let i = 1; i < seen.length; i++) sum += seen[i] - seen[0]
  return seen[0] + sum / seen.length
}

// A position tag in the part's unit: the axis's own reading less `zero`, over how many of its units make one of the
// part's. Null until the controller has answered. A negative `perUnit` is an axis that counts the other way.
export function axisReading(ctx, tag, perUnit, zero) {
  return tag && ctx.tagKnown(tag) ? (ctx.readNumber(tag) - zero) / (perUnit || 1) : null
}
