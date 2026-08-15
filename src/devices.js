// Controller / IPC catalogue.
//
// Each profile approximates the behaviour a trainee actually notices when moving
// between ecosystems: how tags are addressed, how fast a scan is, how much logic
// memory exists, and what the default I/O configuration looks like.
//
//   addressing: 'symbolic'     -> Rockwell (Local:1:I.Data.0)
//               'siemens'      -> %I0.0 / %Q0.0 / %IW64
//               'twincat'      -> %IX1.0 / %QW3.0 (EtherCAT terminal slots)
//               'codesys'      -> %IX0.0 / %QX0.0 / %IW0   (ABB, WAGO, B&R, Omron)
//               'domore'       -> X0 / Y0 / WX0            (AutomationDirect BRX)
//               'click'        -> X001 / Y001 / XD1        (AutomationDirect CLICK)
//               'productivity' -> purely symbolic tag names (AutomationDirect P2000)
//               'mitsubishi'   -> X0..XF hex / Y0.. / D100 (GX Works3)
//               'schneider'    -> %I0.1.0 topological      (Control Expert)
//
// `family` selects the IDE emulation skin in ides.js.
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
    family: 'studio5000',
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
    family: 'studio5000',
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
    family: 'tiaportal',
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
    family: 'tiaportal',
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
    family: 'tiaportal',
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
    family: 'twincat',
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
    family: 'twincat',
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
  // ------------------------------------------------------------------ ABB ---
  {
    id: 'ac500pm5670',
    vendor: 'ABB',
    name: 'AC500 PM5670-2ETH',
    family: 'automationbuilder',
    addressing: 'codesys',
    kind: 'PLC',
    overheadUs: 140, usPerElement: 0.6, memBytes: 4 * 1024 * 1024,
    defaultPeriodMs: 10,
    modules: [
      { slot: 1, catalog: 'DI524',  type: 'DI', points: 16, base: 0 },
      { slot: 2, catalog: 'DO524',  type: 'DO', points: 16, base: 0 },
      { slot: 3, catalog: 'AI523',  type: 'AI', points: 8, base: 0, min: 0, max: 32767 },
      { slot: 4, catalog: 'AO523',  type: 'AO', points: 4, base: 0, min: 0, max: 32767 },
    ],
  },
  {
    id: 'ac500eco',
    vendor: 'ABB',
    name: 'AC500-eCo PM5032-T-ETH',
    family: 'automationbuilder',
    addressing: 'codesys',
    kind: 'PLC',
    overheadUs: 320, usPerElement: 2.4, memBytes: 128 * 1024,
    defaultPeriodMs: 20,
    modules: [
      { slot: 1, catalog: 'onboard DI', type: 'DI', points: 8, base: 0 },
      { slot: 2, catalog: 'onboard DO', type: 'DO', points: 6, base: 0 },
      { slot: 3, catalog: 'AI561',      type: 'AI', points: 4, base: 0, min: 0, max: 32767 },
    ],
  },
  // ------------------------------------------------------------------ B&R ---
  {
    id: 'brx20cp1586',
    vendor: 'B&R',
    name: 'X20 CP1586 (Automation Studio)',
    family: 'automationstudio',
    addressing: 'codesys',
    kind: 'PLC',
    overheadUs: 100, usPerElement: 0.45, memBytes: 2 * 1024 * 1024,
    defaultPeriodMs: 10,
    modules: [
      { slot: 1, catalog: 'X20DI9371', type: 'DI', points: 12, base: 0 },
      { slot: 2, catalog: 'X20DO9322', type: 'DO', points: 12, base: 0 },
      { slot: 3, catalog: 'X20AI4622', type: 'AI', points: 4, base: 0, min: 0, max: 32767 },
      { slot: 4, catalog: 'X20AO4622', type: 'AO', points: 4, base: 0, min: 0, max: 32767 },
    ],
  },
  {
    id: 'brapc910',
    vendor: 'B&R',
    name: 'Automation PC 910 (ARsim / IPC)',
    family: 'automationstudio',
    addressing: 'codesys',
    kind: 'IPC',
    overheadUs: 30, usPerElement: 0.14, memBytes: 32 * 1024 * 1024,
    defaultPeriodMs: 1,
    modules: [
      { slot: 1, catalog: 'X20DI9371', type: 'DI', points: 16, base: 0 },
      { slot: 2, catalog: 'X20DO9322', type: 'DO', points: 16, base: 0 },
      { slot: 3, catalog: 'X20AI4632', type: 'AI', points: 8, base: 0, min: 0, max: 32767 },
      { slot: 4, catalog: 'X20AO4632', type: 'AO', points: 8, base: 0, min: 0, max: 32767 },
    ],
  },
  // ----------------------------------------------------- AutomationDirect ---
  {
    id: 'p2550',
    vendor: 'AutomationDirect',
    name: 'Productivity2000 P2-550',
    family: 'productivity',
    addressing: 'productivity',
    kind: 'PLC',
    overheadUs: 400, usPerElement: 2.0, memBytes: 50 * 1024 * 1024,
    defaultPeriodMs: 20,
    modules: [
      { slot: 1, catalog: 'P2-16ND3',  type: 'DI', points: 16 },
      { slot: 2, catalog: 'P2-16TD1',  type: 'DO', points: 16 },
      { slot: 3, catalog: 'P2-08AD-1', type: 'AI', points: 8, min: 0, max: 65535 },
      { slot: 4, catalog: 'P2-08DA-1', type: 'AO', points: 8, min: 0, max: 65535 },
    ],
  },
  {
    id: 'brxdm1e',
    vendor: 'AutomationDirect',
    name: 'BRX DM1E-10ED13 (Do-more)',
    family: 'domore',
    addressing: 'domore',
    kind: 'PLC',
    overheadUs: 350, usPerElement: 2.6, memBytes: 65536,
    defaultPeriodMs: 20,
    modules: [
      { slot: 0, catalog: 'onboard DC in',  type: 'DI', points: 12, base: 0 },
      { slot: 0, catalog: 'onboard DC out', type: 'DO', points: 8, base: 0 },
      { slot: 1, catalog: 'BX-04AD-1',      type: 'AI', points: 4, base: 0, min: 0, max: 4095 },
    ],
  },
  {
    id: 'click12dre',
    vendor: 'AutomationDirect',
    name: 'CLICK PLUS C0-12DRE-2-D',
    family: 'click',
    addressing: 'click',
    kind: 'PLC',
    overheadUs: 900, usPerElement: 6.0, memBytes: 16384,
    defaultPeriodMs: 50,
    modules: [
      { slot: 0, catalog: 'onboard DC in',    type: 'DI', points: 8, base: 1 },
      { slot: 0, catalog: 'onboard relay out',type: 'DO', points: 6, base: 1 },
      { slot: 1, catalog: 'C0-04AD-1',        type: 'AI', points: 4, base: 1, min: 0, max: 4095 },
    ],
  },
  // ---------------------------------------------------------------- Omron ---
  {
    id: 'nx102',
    vendor: 'Omron',
    name: 'NX102-9000 (Sysmac Studio)',
    family: 'sysmac',
    addressing: 'codesys',
    kind: 'PLC',
    overheadUs: 110, usPerElement: 0.55, memBytes: 5 * 1024 * 1024,
    defaultPeriodMs: 4,
    modules: [
      { slot: 1, catalog: 'NX-ID5342', type: 'DI', points: 16, base: 0 },
      { slot: 2, catalog: 'NX-OD5256', type: 'DO', points: 16, base: 0 },
      { slot: 3, catalog: 'NX-AD3603', type: 'AI', points: 4, base: 0, min: 0, max: 32767 },
    ],
  },
  // ----------------------------------------------------------- Mitsubishi ---
  {
    id: 'iqr08',
    vendor: 'Mitsubishi Electric',
    name: 'MELSEC iQ-R R08CPU (GX Works3)',
    family: 'gxworks',
    addressing: 'mitsubishi',
    kind: 'PLC',
    overheadUs: 150, usPerElement: 0.7, memBytes: 320 * 1024,
    defaultPeriodMs: 10,
    modules: [
      { slot: 0, catalog: 'RX40C7',  type: 'DI', points: 16, base: 0 },
      { slot: 1, catalog: 'RY40NT5P',type: 'DO', points: 16, base: 0 },
      { slot: 2, catalog: 'R60AD4',  type: 'AI', points: 4, base: 100, min: 0, max: 32000 },
      { slot: 3, catalog: 'R60DA4',  type: 'AO', points: 4, base: 200, min: 0, max: 32000 },
    ],
  },
  // ------------------------------------------------------------ Schneider ---
  {
    id: 'm580',
    vendor: 'Schneider Electric',
    name: 'Modicon M580 BMEP582040 (Control Expert)',
    family: 'controlexpert',
    addressing: 'schneider',
    kind: 'PLC',
    overheadUs: 200, usPerElement: 0.9, memBytes: 8 * 1024 * 1024,
    defaultPeriodMs: 10,
    modules: [
      { slot: 1, catalog: 'BMXDDI1602', type: 'DI', points: 16, base: 1 },
      { slot: 2, catalog: 'BMXDDO1602', type: 'DO', points: 16, base: 2 },
      { slot: 3, catalog: 'BMXAMI0810', type: 'AI', points: 8, base: 3, min: 0, max: 10000 },
      { slot: 4, catalog: 'BMXAMO0210', type: 'AO', points: 2, base: 4, min: 0, max: 10000 },
    ],
  },
  // -------------------------------------------------------------- CODESYS ---
  // Vendor-neutral runtimes: the reference implementation that ABB, WAGO, B&R,
  // Omron, Schneider and many others OEM into their own toolchains.
  {
    id: 'codesyswin',
    vendor: 'CODESYS',
    name: 'CODESYS Control Win V3 (SoftPLC)',
    family: 'codesys',
    addressing: 'codesys',
    kind: 'IPC',
    overheadUs: 70, usPerElement: 0.3, memBytes: 64 * 1024 * 1024,
    defaultPeriodMs: 4,
    modules: [
      { slot: 0, catalog: 'Virtual DI', type: 'DI', points: 16, base: 0 },
      { slot: 0, catalog: 'Virtual DO', type: 'DO', points: 16, base: 0 },
      { slot: 1, catalog: 'Virtual AI', type: 'AI', points: 8, base: 0, min: 0, max: 32767 },
      { slot: 2, catalog: 'Virtual AO', type: 'AO', points: 8, base: 0, min: 0, max: 32767 },
    ],
  },
  {
    id: 'codesyspi',
    vendor: 'CODESYS',
    name: 'CODESYS Control for Raspberry Pi SL',
    family: 'codesys',
    addressing: 'codesys',
    kind: 'IPC',
    overheadUs: 420, usPerElement: 2.8, memBytes: 8 * 1024 * 1024,
    defaultPeriodMs: 20,
    modules: [
      { slot: 0, catalog: 'GPIO in',  type: 'DI', points: 12, base: 0 },
      { slot: 0, catalog: 'GPIO out', type: 'DO', points: 12, base: 0 },
      { slot: 1, catalog: 'MCP3008',  type: 'AI', points: 8, base: 0, min: 0, max: 1023 },
    ],
  },
  // ----------------------------------------------------------------- WAGO ---
  {
    id: 'pfc200',
    vendor: 'WAGO',
    name: 'PFC200 750-8212 (e!COCKPIT / CODESYS)',
    family: 'ecockpit',
    addressing: 'codesys',
    kind: 'IPC',
    overheadUs: 260, usPerElement: 1.4, memBytes: 1024 * 1024,
    defaultPeriodMs: 10,
    modules: [
      { slot: 1, catalog: '750-1405', type: 'DI', points: 16, base: 0 },
      { slot: 2, catalog: '750-1505', type: 'DO', points: 16, base: 0 },
      { slot: 3, catalog: '750-459',  type: 'AI', points: 4, base: 0, min: 0, max: 32767 },
    ],
  },
];

export const getDevice = (id) => DEVICES.find((d) => d.id === id) || DEVICES[0];

/** Devices grouped by vendor, for <optgroup> menus. */
export function devicesByVendor() {
  const g = new Map();
  for (const d of DEVICES) {
    if (!g.has(d.vendor)) g.set(d.vendor, []);
    g.get(d.vendor).push(d);
  }
  return g;
}

/** Human-readable address for point `i` of a module, in the device's dialect. */
export function pointAddress(dev, mod, i) {
  const base = mod.base || 0;

  if (dev.addressing === 'codesys') {
    // CODESYS-derived tools address the process image byte.bit / word
    if (mod.type === 'DI') return `%IX${base + Math.floor(i / 8)}.${i % 8}`;
    if (mod.type === 'DO') return `%QX${base + Math.floor(i / 8)}.${i % 8}`;
    if (mod.type === 'AI') return `%IW${base + mod.slot * 8 + i}`;
    return `%QW${base + mod.slot * 8 + i}`;
  }
  if (dev.addressing === 'domore') {
    if (mod.type === 'DI') return `X${base + i}`;
    if (mod.type === 'DO') return `Y${base + i}`;
    return mod.type === 'AI' ? `WX${base + i}` : `WY${base + i}`;
  }
  if (dev.addressing === 'click') {
    const n = String(base + i).padStart(3, '0');
    if (mod.type === 'DI') return `X${n}`;
    if (mod.type === 'DO') return `Y${n}`;
    return mod.type === 'AI' ? `XD${base + i}` : `YD${base + i}`;
  }
  if (dev.addressing === 'productivity') {
    // Productivity Suite has no numeric I/O addresses — points carry structured names
    const kind = { DI: 'DI', DO: 'DO', AI: 'AI', AO: 'AO' }[mod.type];
    return `${kind}-${mod.slot}.${String(i + 1).padStart(2, '0')}`;
  }
  if (dev.addressing === 'mitsubishi') {
    const hex = (n) => n.toString(16).toUpperCase();
    if (mod.type === 'DI') return `X${hex(base + mod.slot * 16 + i)}`;
    if (mod.type === 'DO') return `Y${hex(base + mod.slot * 16 + i)}`;
    return `D${base + i}`; // analog data registers
  }
  if (dev.addressing === 'schneider') {
    const r = `0.${base}.${i}`;
    if (mod.type === 'DI') return `%I${r}`;
    if (mod.type === 'DO') return `%Q${r}`;
    return mod.type === 'AI' ? `%IW${r}` : `%QW${r}`;
  }
  if (dev.addressing === 'siemens') {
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
