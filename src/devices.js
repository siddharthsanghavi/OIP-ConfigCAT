// Controller / IPC catalogue.
//
// Coverage goal: every controller family that the emulated engineering tools
// actually support, at model granularity where the models differ in a way a
// programmer notices — memory, speed, I/O layout — rather than every catalogue
// variant of connector or coating.
//
// Each profile approximates what a trainee notices when moving between
// ecosystems: how tags are addressed, how fast a scan is, how much logic memory
// exists, and what the default I/O configuration looks like.
//
//   addressing: 'ecat'         -> %IX3.2 from the real process-image offset
//               'symbolic'     -> Rockwell (Local:1:I.Data.0)
//               'siemens'      -> %I0.0 / %Q0.0 / %IW64
//               'twincat'      -> %IX1.0 / %QW3.0 (EtherCAT terminal slots)
//               'codesys'      -> %IX0.0 / %QX0.0 / %IW0   (ABB, WAGO, B&R, Omron)
//               'domore'       -> X0 / Y0 / WX0            (AutomationDirect BRX)
//               'click'        -> X001 / Y001 / XD1        (AutomationDirect CLICK)
//               'productivity' -> purely symbolic tag names (AutomationDirect P-series)
//               'mitsubishi'   -> X0..XF hex / Y0.. / D100 (GX Works3)
//               'schneider'    -> %I0.1.0 topological      (Control Expert)
//
// `family` selects the IDE emulation skin in ides.js.

import { pdoAddress, variableName } from './ecat/model.js';

// -------------------------------------------------------------- perf classes --
// overheadUs   : fixed per-scan housekeeping (I/O scan, comms, HK)
// usPerElement : execution cost charged per evaluated element / statement
// memPerElement / memPerTag: how much logic memory one element costs. Modern
// tag-based controllers carry a lot of metadata per instruction; a word-oriented
// legacy PLC stores a rung element in a word or two, which is why a 1 KB
// MicroLogix 1000 really can hold a useful program.
const PERF = {
  ipc:    { overheadUs: 25,  usPerElement: 0.12, memPerElement: 96, memPerTag: 40 },
  fast:   { overheadUs: 60,  usPerElement: 0.28, memPerElement: 96, memPerTag: 40 },
  quick:  { overheadUs: 110, usPerElement: 0.5,  memPerElement: 96, memPerTag: 40 },
  mid:    { overheadUs: 190, usPerElement: 0.9,  memPerElement: 64, memPerTag: 32 },
  modest: { overheadUs: 300, usPerElement: 1.8,  memPerElement: 32, memPerTag: 16 },
  slow:   { overheadUs: 480, usPerElement: 3.0,  memPerElement: 12, memPerTag: 6 },
  crawl:  { overheadUs: 900, usPerElement: 6.0,  memPerElement: 8,  memPerTag: 4 },
};

const KB = 1024;
const MB = 1024 * 1024;

// ------------------------------------------------------------------- racks --
// A rack is [slot, catalogue name, type, points, extra]. Sharing templates
// across a family keeps the catalogue readable; models that genuinely differ in
// on-board I/O get their own.
const m = (slot, catalog, type, points, extra = {}) => ({ slot, catalog, type, points, ...extra });

const RACKS = {
  // ---- Beckhoff ----
  elSmall: [
    m(1, 'EL1809', 'DI', 16), m(2, 'EL2809', 'DO', 16),
    m(3, 'EL3064', 'AI', 4, { min: 0, max: 32767 }),
  ],
  el: [
    m(1, 'EL1809', 'DI', 16), m(2, 'EL2809', 'DO', 16),
    m(3, 'EL3064', 'AI', 4, { min: 0, max: 32767 }), m(4, 'EL4004', 'AO', 4, { min: 0, max: 32767 }),
  ],
  elBig: [
    m(1, 'EL1819 (fast)', 'DI', 16), m(2, 'EL2819 (fast)', 'DO', 16),
    m(3, 'EL3068', 'AI', 8, { min: 0, max: 32767 }), m(4, 'EL4008', 'AO', 8, { min: 0, max: 32767 }),
  ],
  // ---- ABB ----
  abb: [
    m(1, 'DI524', 'DI', 16, { base: 0 }), m(2, 'DO524', 'DO', 16, { base: 0 }),
    m(3, 'AI523', 'AI', 8, { base: 0, min: 0, max: 32767 }),
    m(4, 'AO523', 'AO', 4, { base: 0, min: 0, max: 32767 }),
  ],
  // ---- Omron ----
  nx: [
    m(1, 'NX-ID5342', 'DI', 16, { base: 0 }), m(2, 'NX-OD5256', 'DO', 16, { base: 0 }),
    m(3, 'NX-AD3603', 'AI', 4, { base: 0, min: 0, max: 32767 }),
  ],
  nxBig: [
    m(1, 'NX-ID5342', 'DI', 32, { base: 0 }), m(2, 'NX-OD5256', 'DO', 32, { base: 0 }),
    m(3, 'NX-AD3603', 'AI', 8, { base: 0, min: 0, max: 32767 }),
    m(4, 'NX-DA3603', 'AO', 4, { base: 0, min: 0, max: 32767 }),
  ],
  nx1p: [
    m(1, 'onboard DI', 'DI', 14, { base: 0 }), m(2, 'onboard DO', 'DO', 10, { base: 0 }),
    m(3, 'NX1W-ADB21', 'AI', 2, { base: 0, min: 0, max: 32767 }),
  ],
  // ---- Keyence ----
  kv: [
    m(0, 'KV-8000 built-in', 'DI', 16, { base: 0 }), m(0, 'KV-8000 built-in', 'DO', 16, { base: 500 }),
    m(1, 'KV-AD4V', 'AI', 4, { base: 0, min: 0, max: 4095 }),
  ],
  // ---- generic / virtual ----
  virtual: [
    m(0, 'Virtual DI', 'DI', 16, { base: 0 }), m(0, 'Virtual DO', 'DO', 16, { base: 0 }),
    m(1, 'Virtual AI', 'AI', 8, { base: 0, min: 0, max: 32767 }),
    m(2, 'Virtual AO', 'AO', 8, { base: 0, min: 0, max: 32767 }),
  ],
  gpio: [
    m(0, 'GPIO in', 'DI', 12, { base: 0 }), m(0, 'GPIO out', 'DO', 12, { base: 0 }),
    m(1, 'MCP3008', 'AI', 8, { base: 0, min: 0, max: 1023 }),
  ],
};

// ----------------------------------------------------------------- catalogue --
// [ id, name, kind, ide(family), addressing, perf, memory, task period, rack ]
// EtherCAT masters only: every controller here can run an EtherCAT master,
// natively (Beckhoff, Omron NX/NJ/NY, CODESYS) or with its standard EtherCAT
// option (ABB AC500 + CM579-ETHCAT, Keyence KV-8000/7500 + KV-XH16EC).
const CATALOG = [
  // ===================================================== Studio 5000 (Rockwell)

  // ========================================================= TIA Portal (Siemens)

  // ======================================================== TwinCAT XAE (Beckhoff)
  ['cx7000', 'CX7000 Embedded PC (ARM)', 'PLC', 'twincat', 'twincat', 'modest', 512 * KB, 10, 'elSmall'],
  ['cx8190', 'CX8190 Embedded PC (ARM, Ethernet)', 'PLC', 'twincat', 'twincat', 'modest', 1 * MB, 10, 'elSmall'],
  ['cx9020', 'CX9020 Embedded PC (ARM Cortex-A8)', 'PLC', 'twincat', 'twincat', 'quick', 2 * MB, 10, 'el'],
  ['cx5120', 'CX5120 Embedded PC (Atom E3815)', 'IPC', 'twincat', 'twincat', 'quick', 8 * MB, 5, 'el'],
  ['cx5130', 'CX5130 Embedded PC (Atom E3827)', 'IPC', 'twincat', 'twincat', 'fast', 12 * MB, 2, 'el'],
  ['cx5140', 'CX5140 Embedded PC (TwinCAT 3)', 'IPC', 'twincat', 'twincat', 'fast', 16 * MB, 2, 'el'],
  ['cx2020', 'CX2020 Embedded PC (Celeron)', 'IPC', 'twincat', 'twincat', 'fast', 32 * MB, 2, 'elBig'],
  ['cx2042', 'CX2042 Embedded PC (Core i7 quad)', 'IPC', 'twincat', 'twincat', 'ipc', 64 * MB, 1, 'elBig'],
  ['cx2062', 'CX2062 Embedded PC (Xeon, isolated cores)', 'IPC', 'twincat', 'twincat', 'ipc', 128 * MB, 1, 'elBig'],
  ['c6015', 'C6015 Ultra-compact IPC', 'IPC', 'twincat', 'twincat', 'fast', 16 * MB, 2, 'el'],
  ['c6017', 'C6017 Ultra-compact IPC', 'IPC', 'twincat', 'twincat', 'fast', 24 * MB, 2, 'el'],
  ['c6030', 'C6030 Ultra-compact IPC (Core i7)', 'IPC', 'twincat', 'twincat', 'ipc', 64 * MB, 1, 'elBig'],
  ['c6032', 'C6032 Ultra-compact IPC (modular)', 'IPC', 'twincat', 'twincat', 'ipc', 64 * MB, 1, 'elBig'],
  ['c6930', 'C6930 Control Cabinet IPC (isolated core)', 'IPC', 'twincat', 'twincat', 'ipc', 64 * MB, 1, 'elBig'],
  ['c6950', 'C6950 Control Cabinet IPC (Xeon)', 'IPC', 'twincat', 'twincat', 'ipc', 128 * MB, 1, 'elBig'],
  ['cp3921', 'CP3921 Multi-touch Panel PC', 'IPC', 'twincat', 'twincat', 'fast', 32 * MB, 2, 'el'],

  // ==================================================== Automation Builder (ABB)
  ['ac500pm5630', 'AC500 PM5630-2ETH', 'PLC', 'automationbuilder', 'codesys', 'quick', 1 * MB, 10, 'abb'],
  ['ac500pm5650', 'AC500 PM5650-2ETH', 'PLC', 'automationbuilder', 'codesys', 'quick', 2 * MB, 10, 'abb'],
  ['ac500pm5670', 'AC500 PM5670-2ETH', 'PLC', 'automationbuilder', 'codesys', 'quick', 4 * MB, 10, 'abb'],
  ['ac500pm5675', 'AC500 PM5675-2ETH (safety capable)', 'PLC', 'automationbuilder', 'codesys', 'fast', 8 * MB, 5, 'abb'],
  ['ac500pm573', 'AC500 V2 PM573-ETH', 'PLC', 'automationbuilder', 'codesys', 'modest', 512 * KB, 20, 'abb'],
  ['ac500pm583', 'AC500 V2 PM583-ETH', 'PLC', 'automationbuilder', 'codesys', 'modest', 1 * MB, 20, 'abb'],
  ['ac500pm590', 'AC500 V2 PM590-ETH', 'PLC', 'automationbuilder', 'codesys', 'quick', 4 * MB, 10, 'abb'],
  ['ac500xc', 'AC500-XC PM5670-2ETH-XC (extreme conditions)', 'PLC', 'automationbuilder', 'codesys', 'quick', 4 * MB, 10, 'abb'],

  // ==================================================== Automation Studio (B&R)

  // ==================================== Productivity Suite (AutomationDirect)

  // ========================================= Do-more Designer (AutomationDirect)

  // ================================================ CLICK (AutomationDirect)

  // ==================================================== Sysmac Studio (Omron)
  ['nx1p2', 'NX1P2-9024DT (machine controller)', 'PLC', 'sysmac', 'codesys', 'modest', 1500 * KB, 10, 'nx1p'],
  ['nx102', 'NX102-9000 (Sysmac Studio)', 'PLC', 'sysmac', 'codesys', 'quick', 5 * MB, 4, 'nx'],
  ['nx502', 'NX502-1300 (mid-range machine controller)', 'PLC', 'sysmac', 'codesys', 'fast', 10 * MB, 2, 'nxBig'],
  ['nx701', 'NX701-1720 (high-end motion)', 'PLC', 'sysmac', 'codesys', 'fast', 80 * MB, 1, 'nxBig'],
  ['nj101', 'NJ101-9000 (entry machine controller)', 'PLC', 'sysmac', 'codesys', 'modest', 3 * MB, 10, 'nx'],
  ['nj301', 'NJ301-1200 (mid machine controller)', 'PLC', 'sysmac', 'codesys', 'quick', 5 * MB, 4, 'nx'],
  ['nj501', 'NJ501-1500 (motion controller)', 'PLC', 'sysmac', 'codesys', 'fast', 20 * MB, 2, 'nxBig'],
  ['ny512', 'NY512 Industrial Box PC (Sysmac IPC)', 'IPC', 'sysmac', 'codesys', 'ipc', 32 * MB, 1, 'nxBig'],
  ['ny532', 'NY532 Industrial Panel PC (Sysmac IPC)', 'IPC', 'sysmac', 'codesys', 'ipc', 32 * MB, 1, 'nxBig'],

  // ================================================ GX Works3 (Mitsubishi)

  // =============================================== Control Expert (Schneider)

  // ======================================================== e!COCKPIT (WAGO)

  // ================================================ RSLogix 500 (Rockwell)

  // =================================================== RSLogix 5 (Rockwell)

  // ========================== Connected Components Workbench (Micro800)

  // ================================================ GX Works2 (Mitsubishi)

  // ================================================ CX-Programmer (Omron)

  // ============================= EcoStruxure Machine Expert (Schneider)

  // ============================== PLCnext Engineer (Phoenix Contact)

  // ================================= PAC Machine Edition (Emerson / GE)

  // ============================================== XG5000 (LS Electric)

  // ================================================ KV STUDIO (Keyence)
  ['kv8000', 'KV-8000', 'PLC', 'kvstudio', 'keyence', 'fast', 1024 * KB, 2, 'kv'],
  ['kv7500', 'KV-7500', 'PLC', 'kvstudio', 'keyence', 'quick', 512 * KB, 5, 'kv'],

  // ================================================= ISPSoft (Delta)

  // ==================================================== WindLDR (IDEC)

  // ================================================ FPWIN GR7 (Panasonic)

  // ================================================ UniLogic (Unitronics)

  // ========================================= LOGO! Soft Comfort (Siemens)

  // ========================================================= CODESYS V3
  ['codesyswin', 'CODESYS Control Win V3 (SoftPLC)', 'IPC', 'codesys', 'codesys', 'fast', 64 * MB, 4, 'virtual'],
  ['codesysrte', 'CODESYS Control RTE V3 (real-time kernel)', 'IPC', 'codesys', 'codesys', 'ipc', 64 * MB, 1, 'virtual'],
  ['codesyslinux', 'CODESYS Control for Linux SL', 'IPC', 'codesys', 'codesys', 'fast', 64 * MB, 4, 'virtual'],
  ['codesyspi', 'CODESYS Control for Raspberry Pi SL', 'IPC', 'codesys', 'codesys', 'slow', 8 * MB, 20, 'gpio'],
  ['codesysbbb', 'CODESYS Control for BeagleBone SL', 'IPC', 'codesys', 'codesys', 'slow', 4 * MB, 20, 'gpio'],
  ['codesysplcnext', 'CODESYS Control for PLCnext SL', 'PLC', 'codesys', 'codesys', 'modest', 8 * MB, 10, 'virtual'],
  ['codesysiot2000', 'CODESYS Control for IOT2000 SL', 'IPC', 'codesys', 'codesys', 'modest', 4 * MB, 20, 'virtual'],
  ['codesysarm64', 'CODESYS Control for Linux ARM64 SL', 'IPC', 'codesys', 'codesys', 'quick', 16 * MB, 10, 'virtual'],
];

// Vendor is a property of the engineering tool, so it is derived rather than
// repeated on every row. (Kept local to avoid importing ides.js into the
// device layer, which the runtime also loads.)
const IDE_VENDOR = {
  studio5000: 'Rockwell Automation',
  tiaportal: 'Siemens',
  twincat: 'Beckhoff',
  automationbuilder: 'ABB',
  automationstudio: 'B&R',
  productivity: 'AutomationDirect',
  domore: 'AutomationDirect',
  click: 'AutomationDirect',
  sysmac: 'Omron',
  gxworks: 'Mitsubishi Electric',
  controlexpert: 'Schneider Electric',
  ecockpit: 'WAGO',
  codesys: 'CODESYS Group',
  rslogix500: 'Rockwell Automation',
  rslogix5: 'Rockwell Automation',
  ccw: 'Rockwell Automation',
  gxworks2: 'Mitsubishi Electric',
  cxprogrammer: 'Omron',
  machineexpert: 'Schneider Electric',
  plcnext: 'Phoenix Contact',
  pacme: 'Emerson',
  xg5000: 'LS Electric',
  kvstudio: 'Keyence',
  ispsoft: 'Delta Electronics',
  windldr: 'IDEC',
  fpwin: 'Panasonic',
  unilogic: 'Unitronics',
  logosoft: 'Siemens',
};

export const DEVICES = CATALOG.map(
  ([id, name, kind, family, addressing, perf, memBytes, defaultPeriodMs, rack]) => ({
    id,
    name,
    kind,
    family,
    addressing,
    vendor: IDE_VENDOR[family] || 'Unknown',
    memBytes,
    defaultPeriodMs,
    ...PERF[perf],
    modules: RACKS[rack],
  }),
);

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

/** Devices grouped by the engineering tool that programs them. */
export function devicesByIde() {
  const g = new Map();
  for (const d of DEVICES) {
    if (!g.has(d.family)) g.set(d.family, []);
    g.get(d.family).push(d);
  }
  return g;
}

/** Human-readable address for point `i` of a module, in the device's dialect. */
export function pointAddress(dev, mod, i) {
  const base = mod.base || 0;

  if (dev.addressing === 'ecat') {
    // Offsets are computed by the process-image packer, not by slot arithmetic
    const v = mod.vars?.[i];
    return v ? pdoAddress(v) : '%IX0.0';
  }

  if (dev.addressing === 'ab_slc') {
    // SLC 500 / MicroLogix data files: I:slot/bit, O:slot/bit, analog word I:slot.word
    if (mod.type === 'DI') return `I:${mod.slot}/${i}`;
    if (mod.type === 'DO') return `O:${mod.slot}/${i}`;
    return mod.type === 'AI' ? `I:${mod.slot}.${i}` : `O:${mod.slot}.${i}`;
  }
  if (dev.addressing === 'ab_plc5') {
    // PLC-5 is octal, and the rack/group/bit is baked into the address
    const oct = (n) => n.toString(8).padStart(2, '0');
    const word = oct(mod.slot);
    if (mod.type === 'DI') return `I:${word}${oct(Math.floor(i / 16))}/${oct(i % 16)}`;
    if (mod.type === 'DO') return `O:${word}${oct(Math.floor(i / 16))}/${oct(i % 16)}`;
    return `N${mod.type === 'AI' ? 7 : 9}:${i}`; // block-transferred into an integer file
  }
  if (dev.addressing === 'micro800') {
    // Connected Components Workbench exposes embedded I/O as reserved variables
    const k = { DI: 'DI', DO: 'DO', AI: 'AI', AO: 'AO' }[mod.type];
    return `_IO_EM_${k}_${String(i).padStart(2, '0')}`;
  }
  if (dev.addressing === 'omron_cio') {
    // CX-Programmer: CIO word.bit, inputs from word 0, outputs from word 100
    if (mod.type === 'DI') return `${base + Math.floor(i / 16)}.${String(i % 16).padStart(2, '0')}`;
    if (mod.type === 'DO') return `${base + 100 + Math.floor(i / 16)}.${String(i % 16).padStart(2, '0')}`;
    return `D${base + i}`;
  }
  if (dev.addressing === 'ge') {
    // Emerson / GE PACSystems reference addresses are 1-based and zero-padded
    const n = String(base + i + 1).padStart(5, '0');
    if (mod.type === 'DI') return `%I${n}`;
    if (mod.type === 'DO') return `%Q${n}`;
    return `%A${mod.type === 'AI' ? 'I' : 'Q'}${String(base + i + 1).padStart(4, '0')}`;
  }
  if (dev.addressing === 'lsis') {
    // LS Electric XGI: %IX base.slot.bit
    if (mod.type === 'DI') return `%IX0.${mod.slot}.${i}`;
    if (mod.type === 'DO') return `%QX0.${mod.slot}.${i}`;
    return mod.type === 'AI' ? `%IW0.${mod.slot}.${i}` : `%QW0.${mod.slot}.${i}`;
  }
  if (dev.addressing === 'keyence') {
    // KV relays are decimal channel+bit; analog lives in DM
    if (mod.type === 'DI') return `R${String(base + i).padStart(3, '0')}`;
    if (mod.type === 'DO') return `R${String(base + 500 + i).padStart(3, '0')}`;
    return `DM${base + i}`;
  }
  if (dev.addressing === 'delta') {
    const oct = (n) => n.toString(8);
    if (mod.type === 'DI') return `X${oct(base + i)}`;
    if (mod.type === 'DO') return `Y${oct(base + i)}`;
    return `D${base + i}`;
  }
  if (dev.addressing === 'idec') {
    if (mod.type === 'DI') return `I${base + i}`;
    if (mod.type === 'DO') return `Q${base + i}`;
    return `D${base + i}`;
  }
  if (dev.addressing === 'panasonic') {
    if (mod.type === 'DI') return `X${base + i}`;
    if (mod.type === 'DO') return `Y${base + i}`;
    return mod.type === 'AI' ? `WX${base + i}` : `WY${base + i}`;
  }
  if (dev.addressing === 'unitronics') {
    const k = { DI: 'I', DO: 'O', AI: 'AI', AO: 'AO' }[mod.type];
    return `${k} ${base + i}`;
  }
  if (dev.addressing === 'logo') {
    // LOGO! terminals are numbered from 1
    const k = { DI: 'I', DO: 'Q', AI: 'AI', AO: 'AQ' }[mod.type];
    return `${k}${base + i + 1}`;
  }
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
  if (dev.addressing === 'ecat' && mod.vars?.[i]) return variableName(mod.vars[i]);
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
