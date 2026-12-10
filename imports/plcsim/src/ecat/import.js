// Import an EtherCAT configuration produced by an external configurator.
//
// The canonical shape is documented in docs/ethercat-import.md, but exporters
// disagree about spelling, so this normaliser accepts a range of common key
// names and shapes and reports exactly what it understood. If your configurator
// uses names this does not recognise, add them to the alias tables below (or
// supply an adapter function to importNetwork) rather than reshaping your export.

import { resolvePart } from './parts.js';

const ALIASES = {
  slaves: ['slaves', 'devices', 'nodes', 'terminals', 'modules', 'slaveList', 'items'],
  name: ['name', 'title', 'label', 'deviceName', 'type', 'productName', 'description', 'id'],
  position: ['position', 'pos', 'index', 'address', 'addr', 'autoIncAddress', 'ring', 'order'],
  alias: ['alias', 'aliasAddress', 'configuredAddress', 'stationAlias'],
  vendorId: ['vendorId', 'vendor_id', 'vendorID', 'vid', 'vendor'],
  productCode: ['productCode', 'product_code', 'productId', 'pid', 'product'],
  revision: ['revision', 'revisionNumber', 'rev', 'revisionNo'],
  txPdos: ['txPdos', 'txPdo', 'tx', 'inputs', 'inputPdos', 'txPDOs', 'inputPdo'],
  rxPdos: ['rxPdos', 'rxPdo', 'rx', 'outputs', 'outputPdos', 'rxPDOs', 'outputPdo'],
  entries: ['entries', 'entry', 'variables', 'vars', 'objects', 'items', 'signals'],
  index: ['index', 'idx', 'objectIndex', 'obj', 'address'],
  subindex: ['subindex', 'subIndex', 'sub', 'subIdx', 'subindexNumber'],
  bitLength: ['bitLength', 'bitLen', 'bits', 'bitSize', 'length', 'size', 'width'],
  dataType: ['type', 'dataType', 'datatype', 'dtype', 'iecType'],
  cycleTime: ['cycleTimeUs', 'cycleTime', 'cycle_us', 'cycle', 'taskCycleUs', 'cycleTimeMs'],
  master: ['master', 'masterName', 'controller', 'device'],
  network: ['network', 'config', 'configuration', 'ethercat', 'bus', 'project'],
  dc: ['dc', 'distributedClocks', 'useDc', 'dcEnabled'],
};

/** First present value among a set of candidate keys. */
function pick(obj, keys, fallback) {
  if (!obj || typeof obj !== 'object') return fallback;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  }
  // case-insensitive second pass
  const lower = new Map(Object.keys(obj).map((k) => [k.toLowerCase(), k]));
  for (const k of keys) {
    const hit = lower.get(k.toLowerCase());
    if (hit !== undefined && obj[hit] !== undefined && obj[hit] !== null && obj[hit] !== '') return obj[hit];
  }
  return fallback;
}

/** Accept 0x1A00, "0x1A00", "1A00h", 6656, "#x1A00". */
export function parseIndex(v) {
  if (typeof v === 'number') return v;
  if (v === undefined || v === null) return undefined;
  const s = String(v).trim();
  if (/^0x[0-9a-f]+$/i.test(s)) return parseInt(s.slice(2), 16);
  if (/^#x[0-9a-f]+$/i.test(s)) return parseInt(s.slice(2), 16);
  if (/^[0-9a-f]+h$/i.test(s)) return parseInt(s.slice(0, -1), 16);
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (/^[0-9a-f]{4}$/i.test(s)) return parseInt(s, 16);
  return undefined;
}

const asArray = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : v ? [v] : []);

function normEntry(raw, report) {
  if (raw === null || typeof raw !== 'object') return null;
  const index = parseIndex(pick(raw, ALIASES.index));
  const bitLength = Number(pick(raw, ALIASES.bitLength, 0)) || 0;
  if (!bitLength) {
    report.warnings.push(`entry "${pick(raw, ALIASES.name, '?')}" has no bit length — skipped`);
    return null;
  }
  return {
    index,
    subindex: Number(pick(raw, ALIASES.subindex, 0)) || 0,
    name: String(pick(raw, ALIASES.name, '')),
    bitLength,
    type: pick(raw, ALIASES.dataType),
  };
}

function normPdo(raw, report) {
  // a PDO may be {index, name, entries:[...]} or just a bare list of entries
  if (Array.isArray(raw)) {
    return { index: undefined, name: '', entries: raw.map((e) => normEntry(e, report)).filter(Boolean) };
  }
  const entries = asArray(pick(raw, ALIASES.entries, []));
  return {
    index: parseIndex(pick(raw, ALIASES.index)),
    name: String(pick(raw, ALIASES.name, '')),
    entries: entries.map((e) => normEntry(e, report)).filter(Boolean),
  };
}

function normPdoList(raw, report) {
  const list = asArray(raw);
  if (!list.length) return [];
  // a flat list of entries (they have bit lengths) rather than a list of PDOs
  const looksFlat = list.every((x) => x && typeof x === 'object'
    && pick(x, ALIASES.bitLength) !== undefined
    && pick(x, ALIASES.entries) === undefined);
  if (looksFlat) {
    return [{ index: undefined, name: '', entries: list.map((e) => normEntry(e, report)).filter(Boolean) }];
  }
  return list.map((p) => normPdo(p, report)).filter((p) => p.entries.length);
}

function normSlave(raw, i, report) {
  const name = String(pick(raw, ALIASES.name, `Slave_${i}`));
  const slave = {
    position: Number(pick(raw, ALIASES.position, i)),
    name,
    alias: Number(pick(raw, ALIASES.alias, 0)) || 0,
    vendorId: parseIndex(pick(raw, ALIASES.vendorId)),
    productCode: parseIndex(pick(raw, ALIASES.productCode)),
    revision: parseIndex(pick(raw, ALIASES.revision)),
    txPdos: normPdoList(pick(raw, ALIASES.txPdos, []), report),
    rxPdos: normPdoList(pick(raw, ALIASES.rxPdos, []), report),
  };
  if (!slave.txPdos.length && !slave.rxPdos.length) {
    report.notes.push(`"${name}" has no process data (coupler or junction?) — kept in the topology`);
  }
  return slave;
}

// ---------------------------------------------------------------------------
// Sid's EtherCAT Configurator
//
// Its project files carry only `catId` per placed part, so channel counts come
// from parts.js: your overrides, then a catalogue, then the part number itself.
// Rail order is E-bus order, which is exactly the EtherCAT ring order.
// ---------------------------------------------------------------------------
export const CONFIGCAT_TAG = 'sids-ethercat-configurator';

let CONFIGCAT_PARTS = {};
let PART_OVERRIDES = {};

/** Supply a catalogue: generated map, or one extracted from the built app. */
export function setConfigCatCatalog(catalog) {
  CONFIGCAT_PARTS = catalog?.parts || catalog || {};
}

export function setPartOverrides(overrides) {
  PART_OVERRIDES = overrides || {};
}

export const catalogSize = () => Object.keys(CONFIGCAT_PARTS).length;

export const isConfigCatDoc = (d) =>
  !!d && typeof d === 'object'
  && (d.app === CONFIGCAT_TAG || (Array.isArray(d.rails) && d.rails.some((r) => Array.isArray(r?.items))));

/** Build PDOs for one placed part from its resolved process-data spec. */
function pdosForPart(part, catId) {
  const ch = Number(part?.ch) || 0;
  const io = part?.io;
  if (!io || !ch) return { txPdos: [], rxPdos: [] };

  const digital = io === 'di' || io === 'do';
  const input = io === 'di' || io === 'ai';
  const bits = digital ? 1 : 16;
  const base = input ? 0x6000 : 0x7000;
  const sub = digital ? 0x01 : 0x11;
  const label = { di: 'Input', do: 'Output', ai: 'AI Value', ao: 'AO Value' }[io];

  const pdo = {
    index: input ? 0x1A00 : 0x1600,
    name: `${catId} Channel 1..${ch}`,
    entries: Array.from({ length: ch }, (_, i) => ({
      index: base + i * 0x10,
      subindex: sub,
      name: `${label} ${i + 1}`,
      bitLength: bits,
      type: digital ? 'BOOL' : 'INT',
    })),
  };
  return input ? { txPdos: [pdo], rxPdos: [] } : { txPdos: [], rxPdos: [pdo] };
}

/** Convert a configurator document into the canonical network shape. */
export function fromConfigCat(doc, report) {
  report.source = "Sid's EtherCAT Configurator";
  const slaves = [];
  const unknown = new Set();
  const inferred = new Set();
  const overridden = new Set();
  let masterName = 'EtherCAT master';

  const rails = Array.isArray(doc.rails) ? doc.rails : [];
  for (const rail of rails) {
    for (const item of (Array.isArray(rail?.items) ? rail.items : [])) {
      const catId = item?.catId;
      if (!catId) continue;
      // overrides -> catalogue -> part-number inference, so a part the
      // catalogue has never heard of still lands with sane process data
      const part = resolvePart(catId, CONFIGCAT_PARTS, PART_OVERRIDES);
      if (part.origin === 'unknown') unknown.add(catId);
      else if (part.origin === 'inferred' && part.io) inferred.add(`${catId} (${part.io.toUpperCase()}×${part.ch})`);
      else if (part.origin === 'override') overridden.add(catId);
      // an embedded PC or industrial PC on the rail is the master, not a slave
      if (part && (part.fn === 'epc' || part.fn === 'ipc' || part.fn === 'pc')) {
        masterName = `${catId} — ${part.name || ''}`.trim();
        continue;
      }
      const { txPdos, rxPdos } = pdosForPart(part, catId);
      slaves.push({
        position: slaves.length,
        name: catId,
        description: part?.name || '',
        alias: Number(item.idNum) || 0,
        origin: part.origin,
        vendorId: 0x00000002,          // Beckhoff, the only vendor with E-bus terminals here
        productCode: undefined,
        revision: undefined,
        txPdos,
        rxPdos,
      });
    }
  }

  const free = Array.isArray(doc.free) ? doc.free.length : 0;
  if (free) report.notes.push(`${free} free-standing components are not on the E-bus — not imported`);
  if (unknown.size) {
    report.warnings.push(
      `${unknown.size} part(s) could not be resolved at all (${[...unknown].slice(0, 5).join(', ')}`
      + `${unknown.size > 5 ? ', …' : ''}) — imported with no process data. `
      + 'Set their channels by hand in the PDO panel, or load a catalogue.',
    );
  }
  if (inferred.size) {
    report.notes.push(
      `${inferred.size} part(s) read from the part number rather than a catalogue: `
      + `${[...inferred].slice(0, 6).join(', ')}${inferred.size > 6 ? ', …' : ''}`,
    );
  }
  if (overridden.size) {
    report.notes.push(`${overridden.size} part(s) using your manual channel overrides`);
  }
  if (rails.length > 1) {
    report.notes.push(`${rails.length} rails concatenated in order into one ring`);
  }

  return {
    name: doc.name || 'ConfigCAT project',
    master: masterName,
    cycleTimeUs: 1000,
    dc: true,
    slaves,
  };
}

/**
 * Normalise an arbitrary configurator export into the canonical network shape.
 * @param {object|string} raw  parsed JSON or JSON text
 * @param {function} [adapter] optional pre-processor: (raw) => raw'
 * @returns {{network: object, report: object}}
 */
export function importNetwork(raw, adapter) {
  const report = { warnings: [], notes: [], source: 'unknown', slaveCount: 0, entryCount: 0 };
  let data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (adapter) data = adapter(data);
  if (!data || typeof data !== 'object') throw new Error('configuration is not a JSON object');

  // A configurator project is a different shape entirely — rails of catalogue
  // parts rather than slaves with PDOs — so it gets its own path.
  if (isConfigCatDoc(data)) {
    const network = fromConfigCat(data, report);
    report.slaveCount = network.slaves.length;
    report.entryCount = network.slaves.reduce(
      (a, s) => a + [...s.txPdos, ...s.rxPdos].reduce((b, p) => b + p.entries.length, 0), 0,
    );
    if (!report.slaveCount) report.warnings.push('the project contains no rail-mounted parts');
    return { network, report };
  }

  // the network may be at the root or nested under a wrapper key
  let root = data;
  for (const key of ALIASES.network) {
    const nested = data[key];
    if (nested && typeof nested === 'object' && pick(nested, ALIASES.slaves)) {
      root = nested;
      report.source = `nested under "${key}"`;
      break;
    }
  }

  let slavesRaw = pick(root, ALIASES.slaves);
  if (!slavesRaw && Array.isArray(data)) {
    slavesRaw = data;             // a bare array of slaves
    root = {};
    report.source = 'bare slave array';
  }
  if (!slavesRaw) {
    throw new Error(
      'no slave list found — expected one of: ' + ALIASES.slaves.join(', '),
    );
  }

  const slaves = asArray(slavesRaw).map((s, i) => normSlave(s, i, report));
  slaves.sort((a, b) => a.position - b.position);
  slaves.forEach((s, i) => { s.position = i; });   // renumber to ring order

  let cycle = Number(pick(root, ALIASES.cycleTime, 1000)) || 1000;
  // a value like 1, 2, 4 is far more likely to be milliseconds than microseconds
  if (cycle > 0 && cycle < 50) { cycle *= 1000; report.notes.push(`cycle time read as ${cycle / 1000} ms`); }

  const network = {
    name: String(pick(root, ALIASES.name, 'Imported network')),
    master: String(pick(root, ALIASES.master, 'EtherCAT master')),
    cycleTimeUs: cycle,
    dc: !!pick(root, ALIASES.dc, true),
    slaves,
  };

  report.slaveCount = slaves.length;
  report.entryCount = slaves.reduce(
    (a, s) => a + [...s.txPdos, ...s.rxPdos].reduce((b, p) => b + p.entries.length, 0), 0,
  );
  if (!report.entryCount) {
    report.warnings.push('no PDO entries were found — check the entry/bit-length key names');
  }
  return { network, report };
}

/** A small, valid example of the canonical shape (also used by the demo). */
export const EXAMPLE_CONFIG = {
  name: 'Line_1_EtherCAT',
  master: 'TwinCAT 3 (CX5140)',
  cycleTimeUs: 1000,
  dc: true,
  slaves: [
    { name: 'EK1100', position: 0, vendorId: '0x00000002', productCode: '0x044C2C52', txPdos: [], rxPdos: [] },
    {
      name: 'EL1809', position: 1, vendorId: '0x00000002', productCode: '0x07113052',
      txPdos: [{
        index: '0x1A00', name: 'Channel 1..16',
        entries: Array.from({ length: 16 }, (_, i) => ({
          index: `0x${(0x6000 + i * 0x10).toString(16)}`, subindex: 1,
          name: `Input ${i + 1}`, bitLength: 1, type: 'BOOL',
        })),
      }],
      rxPdos: [],
    },
    {
      name: 'EL2809', position: 2, vendorId: '0x00000002', productCode: '0x0AF93052',
      txPdos: [],
      rxPdos: [{
        index: '0x1600', name: 'Channel 1..16',
        entries: Array.from({ length: 16 }, (_, i) => ({
          index: `0x${(0x7000 + i * 0x10).toString(16)}`, subindex: 1,
          name: `Output ${i + 1}`, bitLength: 1, type: 'BOOL',
        })),
      }],
    },
    {
      name: 'EL3064', position: 3, vendorId: '0x00000002', productCode: '0x0BF83052',
      txPdos: [{
        index: '0x1A00', name: 'AI Standard Channel 1..4',
        entries: Array.from({ length: 4 }, (_, i) => ({
          index: `0x${(0x6000 + i * 0x10).toString(16)}`, subindex: 0x11,
          name: `AI Value ${i + 1}`, bitLength: 16, type: 'INT',
        })),
      }],
      rxPdos: [],
    },
    {
      name: 'EL4004', position: 4, vendorId: '0x00000002', productCode: '0x0FA43052',
      txPdos: [],
      rxPdos: [{
        index: '0x1600', name: 'AO Outputs Channel 1..4',
        entries: Array.from({ length: 4 }, (_, i) => ({
          index: `0x${(0x7000 + i * 0x10).toString(16)}`, subindex: 0x11,
          name: `AO Value ${i + 1}`, bitLength: 16, type: 'INT',
        })),
      }],
    },
  ],
};
