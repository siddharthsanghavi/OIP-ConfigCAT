// Resolving a part number to process data without the configurator's help.
//
// A configurator project references parts by catalogue id alone, so something
// has to say how many channels an EL1809 has. Three sources, in priority order:
//
//   1. overrides  — what you typed in the PDO panel, persisted locally
//   2. catalogue  — a map generated from, or extracted from, the configurator
//   3. inference  — the part number itself
//
// (3) is the interesting one: Beckhoff terminal numbering is regular enough to
// read directly, so a brand-new terminal the catalogue has never heard of still
// imports with the right process data. Anything inferred is marked as such and
// shown differently, because a guess presented as fact is worse than a gap.

const OVERRIDE_KEY = 'plcsim-ecat-overrides-v1';
const CATALOG_KEY = 'plcsim-ecat-catalog-v1';

// ---------------------------------------------------------------- inference --
const FAMILY_IO = { 1: 'di', 2: 'do', 3: 'ai', 4: 'ao' };

/**
 * Read process data out of a Beckhoff-style part number.
 * Handles EL/ES/EJ/EM (E-bus), EP/EQ/ER (IP67), KL/KS (K-bus) and the
 * EK/CU/EL9xxx system parts that carry no process data.
 */
export function inferPart(rawId) {
  const id = String(rawId || '').trim().toUpperCase();
  // embedded and industrial PCs head the station: they are the master
  if (/^(CX|C[0-9]|IPC|CP[0-9])/.test(id)) {
    return { io: null, ch: 0, fn: 'epc', inferred: true, confidence: 'high', why: 'embedded / industrial PC' };
  }

  const m = /^([A-Z]{2})(\d{4})(?:-(\d{4}))?/.exec(id);
  if (!m) return null;
  const [, prefix, digits] = m;

  // couplers, junctions, extensions, power feeds and end caps: no process data
  if (['EK', 'CU', 'EB', 'ZS', 'ZB'].includes(prefix)) {
    return { io: null, ch: 0, inferred: true, confidence: 'high', why: `${prefix} — infrastructure` };
  }
  if (!['EL', 'ES', 'EJ', 'EM', 'EP', 'EQ', 'ER', 'KL', 'KS'].includes(prefix)) return null;

  const family = Number(digits[0]);
  if (family === 9) {
    return { io: null, ch: 0, inferred: true, confidence: 'high', why: 'x9xxx — system terminal' };
  }
  const io = FAMILY_IO[family];
  if (!io) {
    // 5xxx encoder, 6xxx communication, 7xxx drives, 8xxx special: real process
    // data, but its shape is not derivable from the number
    return {
      io: null, ch: 0, inferred: true, confidence: 'low',
      why: `${digits[0]}xxx — process data not derivable from the part number`,
    };
  }

  // channel count: an 8 in the second digit is the high-density 16-channel form,
  // otherwise the last digit carries the count
  const second = Number(digits[1]);
  const last = Number(digits[3]);
  let ch;
  let confidence = 'high';
  if (second === 8) ch = 16;
  else if ([1, 2, 4, 8].includes(last)) ch = last;
  else if (last === 6) { ch = 6; confidence = 'low'; }
  else if (last === 5) { ch = 5; confidence = 'low'; }
  else if (last === 3) { ch = 3; confidence = 'low'; }
  else { ch = family <= 2 ? 4 : 2; confidence = 'low'; }

  return {
    io, ch, inferred: true, confidence,
    why: `${prefix}${digits} — ${io.toUpperCase()}, ${ch} channels from the part number`,
  };
}

// ----------------------------------------------------- catalogue extraction --
/**
 * Pull the catalogue out of the configurator's built single-file HTML.
 *
 * The Vite build inlines the catalogue as object literals and does not rename
 * object keys, so the records survive minification and can be read straight
 * out of the bundle. This is the closest thing to a live feed: whatever build
 * of the configurator you have is exactly what PLCSIM will resolve against.
 */
export function extractCatalogFromHtml(text) {
  const parts = {};
  const start = /\{\s*id\s*:\s*"([^"]+)"/g;
  let m;
  while ((m = start.exec(text))) {
    // Records contain nested objects (pinout maps, variant lists), so the
    // record has to be brace-matched rather than read up to the first '}'.
    const body = matchBraces(text, m.index);
    if (!body) continue;
    const id = m[1];
    const io = /\bio\s*:\s*"(di|do|ai|ao)"/.exec(body);
    const ch = /\bch\s*:\s*(\d+)/.exec(body);
    const name = /\bname\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(body);
    const fn = /\bfn\s*:\s*"([^"]*)"/.exec(body);
    if (!io && !ch && !fn) continue;         // not a catalogue record
    const entry = {};
    if (name) entry.name = name[1];
    if (io) entry.io = io[1];
    if (ch) entry.ch = Number(ch[1]);
    if (fn) entry.fn = fn[1];
    if (!parts[id] || entry.io) parts[id] = entry;
  }
  return parts;
}

/** Slice one balanced {...} starting at `from`, ignoring braces inside strings. */
function matchBraces(text, from, limit = 6000) {
  let depth = 0;
  let inStr = false;
  let quote = '';
  let escaped = false;
  const end = Math.min(text.length, from + limit);
  for (let i = from; i < end; i++) {
    const c = text[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === quote) inStr = false;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { inStr = true; quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return text.slice(from, i + 1);
    }
  }
  return null;
}

// ------------------------------------------------------------ local storage --
export function loadStoredCatalog() {
  try {
    const raw = localStorage.getItem(CATALOG_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function storeCatalog(parts, source) {
  try {
    localStorage.setItem(CATALOG_KEY, JSON.stringify({ source, savedAt: Date.now(), parts }));
    return true;
  } catch { return false; }
}

export function loadOverrides() {
  try {
    const raw = localStorage.getItem(OVERRIDE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

export function saveOverride(partId, spec) {
  const all = loadOverrides();
  if (spec === null) delete all[partId];
  else all[partId] = spec;
  try { localStorage.setItem(OVERRIDE_KEY, JSON.stringify(all)); } catch { /* quota */ }
  return all;
}

/**
 * Resolve one part id against overrides, then the catalogue, then inference.
 * Always returns an object with {io, ch, name, origin} — never undefined.
 */
export function resolvePart(partId, catalog, overrides) {
  const base = String(partId || '');
  const o = overrides?.[base];
  if (o) return { ...o, origin: 'override' };

  const direct = catalog?.[base];
  if (direct && (direct.io || direct.fn)) return { ...direct, origin: 'catalog' };

  // variants (EP6224-0002) fall back to the base part number
  const stripped = base.replace(/-\d{4}$/, '');
  const viaBase = catalog?.[stripped];
  if (viaBase && (viaBase.io || viaBase.fn)) {
    return { ...viaBase, origin: 'catalog-base', variantOf: stripped };
  }

  const guess = inferPart(base);
  if (guess) return { ...guess, origin: 'inferred' };
  return { io: null, ch: 0, origin: 'unknown' };
}
