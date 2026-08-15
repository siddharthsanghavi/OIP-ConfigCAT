// Controller / IPC catalogue.
//
// Each profile approximates the behaviour a trainee actually notices when moving
// between ecosystems: how tags are addressed, how fast a scan is, how much logic
// memory exists, and what the default I/O configuration looks like.
//
//   addressing: 'symbolic'  -> Rockwell style (Local:1:I.Data.0, plain tag names)
//               'siemens'   -> %I0.0 / %Q0.0 / %MW10, IEC types
//               'twincat'   -> %I* / %Q* auto-linked, PROGRAM/VAR style
//
// overheadUs   : fixed per-scan housekeeping (I/O scan, comms, HK) in microseconds
// usPerElement : execution cost charged per evaluated ladder element / ST statement
// memBytes     : logic memory budget; the compiler charges each element

export const DEVICES = [
  // ------------------------------------------------------------- Rockwell ---
  {
    id: 'l83e',
    vendor: 'Rockwell Automation',
    name: 'ControlLogix 5580 (1756-L83E)',
    family: 'Studio 5000 Logix Designer',
    addressing: 'symbolic',
    kind: 'PLC',
    overheadUs: 180, usPerElement: 0.9, memBytes: 10 * 1024 * 1024,
    defaultPeriodMs: 10,
    modules: [
      { slot: 1, catalog: '1756-IB16',  type: 'DI', points: 16 },
      { slot: 2, catalog: '1756-OB16E', type: 'DO', points: 16 },
      { slot: 3, catalog: '1756-IF8',   type: 'AI', points: 8, min: 0, max: 32767 },
      { slot: 4, catalog: '1756-OF8',   type: 'AO', points: 8, min: 0, max: 32767 },
    ],
  },
  {
    id: 'l306er',
    vendor: 'Rockwell Automation',
    name: 'CompactLogix 5380 (5069-L306ER)',
    family: 'Studio 5000 Logix Designer',
    addressing: 'symbolic',
    kind: 'PLC',
    overheadUs: 260, usPerElement: 1.6, memBytes: 600 * 1024,
    defaultPeriodMs: 20,
    modules: [
      { slot: 1, catalog: '5069-IB16',  type: 'DI', points: 16 },
      { slot: 2, catalog: '5069-OB16',  type: 'DO', points: 16 },
      { slot: 3, catalog: '5069-IF8',   type: 'AI', points: 8, min: 0, max: 32767 },
    ],
  },
  // -------------------------------------------------------------- Siemens ---
  {
    id: 's71214',
    vendor: 'Siemens',
    name: 'SIMATIC S7-1200 (CPU 1214C DC/DC/DC)',
    family: 'TIA Portal',
    addressing: 'siemens',
    kind: 'PLC',
    overheadUs: 300, usPerElement: 2.2, memBytes: 100 * 1024,
    defaultPeriodMs: 20,
    modules: [
      { slot: 1, catalog: 'DI 14x24VDC', type: 'DI', points: 14, base: 0 },
      { slot: 1, catalog: 'DQ 10x24VDC', type: 'DO', points: 10, base: 0 },
      { slot: 1, catalog: 'AI 2x10bit',  type: 'AI', points: 2, base: 64, min: 0, max: 27648 },
    ],
  },
  {
    id: 's71516',
    vendor: 'Siemens',
    name: 'SIMATIC S7-1500 (CPU 1516-3 PN/DP)',
    family: 'TIA Portal',
    addressing: 'siemens',
    kind: 'PLC',
    overheadUs: 120, usPerElement: 0.5, memBytes: 5 * 1024 * 1024,
    defaultPeriodMs: 10,
    modules: [
      { slot: 2, catalog: 'DI 32x24VDC HF', type: 'DI', points: 32, base: 0 },
      { slot: 3, catalog: 'DQ 32x24VDC HF', type: 'DO', points: 32, base: 0 },
      { slot: 4, catalog: 'AI 8xU/I HS',    type: 'AI', points: 8, base: 64, min: 0, max: 27648 },
      { slot: 5, catalog: 'AQ 4xU/I ST',    type: 'AO', points: 4, base: 64, min: 0, max: 27648 },
    ],
  },
  {
    id: 'et200sp',
    vendor: 'Siemens',
    name: 'SIMATIC ET 200SP Open Controller (CPU 1515SP PC2)',
    family: 'TIA Portal',
    addressing: 'siemens',
    kind: 'IPC',
    overheadUs: 90, usPerElement: 0.35, memBytes: 8 * 1024 * 1024,
    defaultPeriodMs: 5,
    modules: [
      { slot: 1, catalog: 'DI 16x24VDC ST', type: 'DI', points: 16, base: 0 },
      { slot: 2, catalog: 'DQ 16x24VDC ST', type: 'DO', points: 16, base: 0 },
      { slot: 3, catalog: 'AI 4xU/I 2-wire',type: 'AI', points: 4, base: 64, min: 0, max: 27648 },
    ],
  },
  // ------------------------------------------------------------- Beckhoff ---
  {
    id: 'cx5140',
    vendor: 'Beckhoff',
    name: 'CX5140 Embedded PC (TwinCAT 3)',
    family: 'TwinCAT XAE',
    addressing: 'twincat',
    kind: 'IPC',
    overheadUs: 60, usPerElement: 0.3, memBytes: 16 * 1024 * 1024,
    defaultPeriodMs: 2,
    modules: [
      { slot: 1, catalog: 'EL1809', type: 'DI', points: 16 },
      { slot: 2, catalog: 'EL2809', type: 'DO', points: 16 },
      { slot: 3, catalog: 'EL3064', type: 'AI', points: 4, min: 0, max: 32767 },
      { slot: 4, catalog: 'EL4004', type: 'AO', points: 4, min: 0, max: 32767 },
    ],
  },
  {
    id: 'c6930',
    vendor: 'Beckhoff',
    name: 'C6930 Control Cabinet IPC (TwinCAT 3, isolated core)',
    family: 'TwinCAT XAE',
    addressing: 'twincat',
    kind: 'IPC',
    overheadUs: 25, usPerElement: 0.12, memBytes: 64 * 1024 * 1024,
    defaultPeriodMs: 1,
    modules: [
      { slot: 1, catalog: 'EL1809', type: 'DI', points: 16 },
      { slot: 2, catalog: 'EL2809', type: 'DO', points: 16 },
      { slot: 3, catalog: 'EL3068', type: 'AI', points: 8, min: 0, max: 32767 },
      { slot: 4, catalog: 'EL4008', type: 'AO', points: 8, min: 0, max: 32767 },
    ],
  },
];

export const getDevice = (id) => DEVICES.find((d) => d.id === id) || DEVICES[0];

/** Human-readable address for point `i` of a module, in the device's dialect. */
export function pointAddress(dev, mod, i) {
  if (dev.addressing === 'siemens') {
    const base = mod.base || 0;
    if (mod.type === 'DI') return `%I${base + Math.floor(i / 8)}.${i % 8}`;
    if (mod.type === 'DO') return `%Q${base + Math.floor(i / 8)}.${i % 8}`;
    if (mod.type === 'AI') return `%IW${base + i * 2}`;
    return `%QW${base + i * 2}`;
  }
  if (dev.addressing === 'twincat') {
    const d = mod.type === 'DI' || mod.type === 'AI' ? 'I' : 'Q';
    if (mod.type === 'DI' || mod.type === 'DO') return `%${d}X${mod.slot}.${i}`;
    return `%${d}W${mod.slot}.${i}`;
  }
  // Rockwell
  const d = mod.type === 'DI' || mod.type === 'AI' ? 'I' : 'O';
  return `Local:${mod.slot}:${d}.Data${mod.type[0] === 'A' ? `[${i}]` : `.${i}`}`;
}

/** Suggested symbolic tag name for a point (what you'd alias the address to). */
export function pointTagName(dev, mod, i) {
  const p = { DI: 'DI', DO: 'DO', AI: 'AI', AO: 'AO' }[mod.type];
  return `${p}_${mod.slot}_${i}`;
}

/** Flatten a device's modules into a list of I/O point descriptors. */
export function ioPoints(dev) {
  const out = [];
  for (const mod of dev.modules) {
    for (let i = 0; i < mod.points; i++) {
      out.push({
        mod,
        index: i,
        dir: mod.type === 'DI' || mod.type === 'AI' ? 'in' : 'out',
        analog: mod.type === 'AI' || mod.type === 'AO',
        address: pointAddress(dev, mod, i),
        tag: pointTagName(dev, mod, i),
      });
    }
  }
  return out;
}
