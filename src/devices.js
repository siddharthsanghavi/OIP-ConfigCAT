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
  // ---- Rockwell ----
  cl1756: [
    m(1, '1756-IB16', 'DI', 16), m(2, '1756-OB16E', 'DO', 16),
    m(3, '1756-IF8', 'AI', 8, { min: 0, max: 32767 }), m(4, '1756-OF8', 'AO', 8, { min: 0, max: 32767 }),
  ],
  cl1756Big: [
    m(1, '1756-IB32', 'DI', 32), m(2, '1756-OB32', 'DO', 32),
    m(3, '1756-IF16', 'AI', 16, { min: 0, max: 32767 }), m(4, '1756-OF8', 'AO', 8, { min: 0, max: 32767 }),
  ],
  cpx5069: [
    m(1, '5069-IB16', 'DI', 16), m(2, '5069-OB16', 'DO', 16),
    m(3, '5069-IF8', 'AI', 8, { min: 0, max: 32767 }),
  ],
  cpx5069Big: [
    m(1, '5069-IB16', 'DI', 32), m(2, '5069-OB16', 'DO', 32),
    m(3, '5069-IF8', 'AI', 8, { min: 0, max: 32767 }), m(4, '5069-OF8', 'AO', 8, { min: 0, max: 32767 }),
  ],
  cpx1769: [
    m(1, '1769-IQ16', 'DI', 16), m(2, '1769-OB16', 'DO', 16),
    m(3, '1769-IF4', 'AI', 4, { min: 0, max: 32767 }),
  ],
  cpx1769Small: [
    m(1, '1769-IQ16 (embedded)', 'DI', 16), m(2, '1769-OB16 (embedded)', 'DO', 16),
  ],
  // ---- Siemens ----
  s71200small: [
    m(1, 'DI 6x24VDC', 'DI', 6, { base: 0 }), m(1, 'DQ 4x24VDC', 'DO', 4, { base: 0 }),
    m(1, 'AI 2x10bit', 'AI', 2, { base: 64, min: 0, max: 27648 }),
  ],
  s71200: [
    m(1, 'DI 14x24VDC', 'DI', 14, { base: 0 }), m(1, 'DQ 10x24VDC', 'DO', 10, { base: 0 }),
    m(1, 'AI 2x10bit', 'AI', 2, { base: 64, min: 0, max: 27648 }),
  ],
  s71200big: [
    m(1, 'DI 14x24VDC', 'DI', 14, { base: 0 }), m(1, 'DQ 10x24VDC', 'DO', 10, { base: 0 }),
    m(1, 'AI 2x10bit', 'AI', 2, { base: 64, min: 0, max: 27648 }),
    m(1, 'AQ 2x14bit', 'AO', 2, { base: 80, min: 0, max: 27648 }),
  ],
  s71500: [
    m(2, 'DI 32x24VDC HF', 'DI', 32, { base: 0 }), m(3, 'DQ 32x24VDC HF', 'DO', 32, { base: 0 }),
    m(4, 'AI 8xU/I HS', 'AI', 8, { base: 64, min: 0, max: 27648 }),
    m(5, 'AQ 4xU/I ST', 'AO', 4, { base: 64, min: 0, max: 27648 }),
  ],
  s71500small: [
    m(2, 'DI 16x24VDC HF', 'DI', 16, { base: 0 }), m(3, 'DQ 16x24VDC HF', 'DO', 16, { base: 0 }),
    m(4, 'AI 8xU/I HS', 'AI', 8, { base: 64, min: 0, max: 27648 }),
  ],
  et200sp: [
    m(1, 'DI 16x24VDC ST', 'DI', 16, { base: 0 }), m(2, 'DQ 16x24VDC ST', 'DO', 16, { base: 0 }),
    m(3, 'AI 4xU/I 2-wire', 'AI', 4, { base: 64, min: 0, max: 27648 }),
  ],
  s7300: [
    m(4, 'SM321 DI32', 'DI', 32, { base: 0 }), m(5, 'SM322 DO32', 'DO', 32, { base: 0 }),
    m(6, 'SM331 AI8', 'AI', 8, { base: 256, min: 0, max: 27648 }),
    m(7, 'SM332 AO4', 'AO', 4, { base: 256, min: 0, max: 27648 }),
  ],
  s7400: [
    m(4, 'SM421 DI32', 'DI', 32, { base: 0 }), m(5, 'SM422 DO32', 'DO', 32, { base: 0 }),
    m(6, 'SM431 AI16', 'AI', 16, { base: 512, min: 0, max: 27648 }),
    m(7, 'SM432 AO8', 'AO', 8, { base: 512, min: 0, max: 27648 }),
  ],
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
  abbEco: [
    m(1, 'onboard DI', 'DI', 8, { base: 0 }), m(2, 'onboard DO', 'DO', 6, { base: 0 }),
    m(3, 'AI561', 'AI', 4, { base: 0, min: 0, max: 32767 }),
  ],
  // ---- B&R ----
  x20: [
    m(1, 'X20DI9371', 'DI', 12, { base: 0 }), m(2, 'X20DO9322', 'DO', 12, { base: 0 }),
    m(3, 'X20AI4622', 'AI', 4, { base: 0, min: 0, max: 32767 }),
    m(4, 'X20AO4622', 'AO', 4, { base: 0, min: 0, max: 32767 }),
  ],
  x20Big: [
    m(1, 'X20DI9371', 'DI', 16, { base: 0 }), m(2, 'X20DO9322', 'DO', 16, { base: 0 }),
    m(3, 'X20AI4632', 'AI', 8, { base: 0, min: 0, max: 32767 }),
    m(4, 'X20AO4632', 'AO', 8, { base: 0, min: 0, max: 32767 }),
  ],
  x90: [
    m(1, 'X90 DI', 'DI', 12, { base: 0 }), m(2, 'X90 DO', 'DO', 12, { base: 0 }),
    m(3, 'X90 AI', 'AI', 4, { base: 0, min: 0, max: 32767 }),
  ],
  // ---- AutomationDirect ----
  p1000: [
    m(1, 'P1-16ND3', 'DI', 16), m(2, 'P1-16TR', 'DO', 16),
    m(3, 'P1-04AD', 'AI', 4, { min: 0, max: 65535 }),
  ],
  p2000: [
    m(1, 'P2-16ND3', 'DI', 16), m(2, 'P2-16TD1', 'DO', 16),
    m(3, 'P2-08AD-1', 'AI', 8, { min: 0, max: 65535 }),
    m(4, 'P2-08DA-1', 'AO', 8, { min: 0, max: 65535 }),
  ],
  p3000: [
    m(1, 'P3-16ND3', 'DI', 16), m(2, 'P3-16TD1', 'DO', 16),
    m(3, 'P3-08AD-1', 'AI', 8, { min: 0, max: 65535 }),
    m(4, 'P3-08DA-1', 'AO', 8, { min: 0, max: 65535 }),
  ],
  brxSmall: [
    m(0, 'onboard DC in', 'DI', 6, { base: 0 }), m(0, 'onboard DC out', 'DO', 4, { base: 0 }),
  ],
  brx: [
    m(0, 'onboard DC in', 'DI', 12, { base: 0 }), m(0, 'onboard DC out', 'DO', 8, { base: 0 }),
    m(1, 'BX-04AD-1', 'AI', 4, { base: 0, min: 0, max: 4095 }),
  ],
  brxBig: [
    m(0, 'onboard DC in', 'DI', 20, { base: 0 }), m(0, 'onboard DC out', 'DO', 16, { base: 0 }),
    m(1, 'BX-08AD-1', 'AI', 8, { base: 0, min: 0, max: 4095 }),
    m(2, 'BX-04DA-1', 'AO', 4, { base: 0, min: 0, max: 4095 }),
  ],
  dl205: [
    m(0, 'D2-16ND3-2', 'DI', 16, { base: 0 }), m(0, 'D2-16TD1-2', 'DO', 16, { base: 0 }),
    m(1, 'F2-04AD-1', 'AI', 4, { base: 0, min: 0, max: 4095 }),
  ],
  terminator: [
    m(0, 'T1K-16ND3', 'DI', 16, { base: 0 }), m(0, 'T1K-16TD1', 'DO', 16, { base: 0 }),
    m(1, 'T1F-08AD-1', 'AI', 8, { base: 0, min: 0, max: 4095 }),
  ],
  clickNano: [
    m(0, 'onboard DC in', 'DI', 4, { base: 1 }), m(0, 'onboard DC out', 'DO', 4, { base: 1 }),
  ],
  click: [
    m(0, 'onboard DC in', 'DI', 8, { base: 1 }), m(0, 'onboard relay out', 'DO', 6, { base: 1 }),
  ],
  clickPlus: [
    m(0, 'onboard DC in', 'DI', 8, { base: 1 }), m(0, 'onboard relay out', 'DO', 6, { base: 1 }),
    m(1, 'C0-04AD-1', 'AI', 4, { base: 1, min: 0, max: 4095 }),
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
  // ---- Mitsubishi ----
  melsecR: [
    m(0, 'RX40C7', 'DI', 16, { base: 0 }), m(1, 'RY40NT5P', 'DO', 16, { base: 0 }),
    m(2, 'R60AD4', 'AI', 4, { base: 100, min: 0, max: 32000 }),
    m(3, 'R60DA4', 'AO', 4, { base: 200, min: 0, max: 32000 }),
  ],
  melsecRBig: [
    m(0, 'RX41C4', 'DI', 32, { base: 0 }), m(1, 'RY41NT2P', 'DO', 32, { base: 0 }),
    m(2, 'R60ADH4', 'AI', 8, { base: 100, min: 0, max: 32000 }),
    m(3, 'R60DA8', 'AO', 8, { base: 200, min: 0, max: 32000 }),
  ],
  melsecF: [
    m(0, 'FX5U onboard in', 'DI', 16, { base: 0 }), m(1, 'FX5U onboard out', 'DO', 16, { base: 0 }),
    m(2, 'FX5U onboard AI', 'AI', 2, { base: 100, min: 0, max: 4000 }),
  ],
  melsecQ: [
    m(0, 'QX41 DI', 'DI', 32, { base: 0 }), m(1, 'QY41P DO', 'DO', 32, { base: 0 }),
    m(2, 'Q64AD', 'AI', 4, { base: 100, min: 0, max: 4000 }),
  ],
  // ---- Schneider ----
  bmxBig: [
    m(1, 'BMXDDI1602', 'DI', 16, { base: 1 }), m(2, 'BMXDDO1602', 'DO', 16, { base: 2 }),
    m(3, 'BMXAMI0810', 'AI', 8, { base: 3, min: 0, max: 10000 }),
    m(4, 'BMXAMO0210', 'AO', 2, { base: 4, min: 0, max: 10000 }),
  ],
  bmx: [
    m(1, 'BMXDDI1602', 'DI', 16, { base: 1 }), m(2, 'BMXDDO1602', 'DO', 16, { base: 2 }),
    m(3, 'BMXAMI0410', 'AI', 4, { base: 3, min: 0, max: 10000 }),
  ],
  quantum: [
    m(1, '140DDI35300', 'DI', 32, { base: 1 }), m(2, '140DDO35300', 'DO', 32, { base: 2 }),
    m(3, '140ACI04000', 'AI', 8, { base: 3, min: 0, max: 10000 }),
  ],
  // ---- WAGO ----
  wago: [
    m(1, '750-1405', 'DI', 16, { base: 0 }), m(2, '750-1505', 'DO', 16, { base: 0 }),
    m(3, '750-459', 'AI', 4, { base: 0, min: 0, max: 32767 }),
  ],
  wagoBig: [
    m(1, '750-1405', 'DI', 32, { base: 0 }), m(2, '750-1505', 'DO', 32, { base: 0 }),
    m(3, '750-459', 'AI', 8, { base: 0, min: 0, max: 32767 }),
    m(4, '750-559', 'AO', 4, { base: 0, min: 0, max: 32767 }),
  ],
  // ---- Rockwell legacy (RSLogix 500 / RSLogix 5) ----
  slc: [
    m(1, '1746-IB16', 'DI', 16), m(2, '1746-OB16', 'DO', 16),
    m(3, '1746-NI4', 'AI', 4, { min: 0, max: 31208 }), m(4, '1746-NO4I', 'AO', 4, { min: 0, max: 31208 }),
  ],
  slcSmall: [
    m(1, '1746-IB8', 'DI', 8), m(2, '1746-OB8', 'DO', 8),
  ],
  micrologix: [
    m(0, 'embedded DC in', 'DI', 10, { base: 0 }), m(0, 'embedded relay out', 'DO', 6, { base: 0 }),
    m(1, '1762-IF4', 'AI', 4, { base: 0, min: 0, max: 32767 }),
  ],
  micrologixSmall: [
    m(0, 'embedded DC in', 'DI', 6, { base: 0 }), m(0, 'embedded relay out', 'DO', 4, { base: 0 }),
  ],
  plc5: [
    m(1, '1771-IBD', 'DI', 16), m(2, '1771-OBD', 'DO', 16),
    m(3, '1771-IFE', 'AI', 8, { min: 0, max: 4095 }), m(4, '1771-OFE', 'AO', 4, { min: 0, max: 4095 }),
  ],
  // ---- Micro800 (CCW) ----
  micro800: [
    m(0, 'embedded DI', 'DI', 12, { base: 0 }), m(0, 'embedded DO', 'DO', 8, { base: 0 }),
    m(1, 'embedded AI', 'AI', 4, { base: 0, min: 0, max: 65535 }),
  ],
  micro800Small: [
    m(0, 'embedded DI', 'DI', 6, { base: 0 }), m(0, 'embedded DO', 'DO', 4, { base: 0 }),
  ],
  // ---- Omron CX-Programmer ----
  omronCj: [
    m(1, 'CJ1W-ID211', 'DI', 16, { base: 0 }), m(2, 'CJ1W-OD211', 'DO', 16, { base: 0 }),
    m(3, 'CJ1W-AD081', 'AI', 8, { base: 0, min: 0, max: 4000 }),
    m(4, 'CJ1W-DA041', 'AO', 4, { base: 0, min: 0, max: 4000 }),
  ],
  omronCp: [
    m(0, 'built-in DI', 'DI', 12, { base: 0 }), m(0, 'built-in DO', 'DO', 8, { base: 0 }),
    m(1, 'CP1W-AD041', 'AI', 4, { base: 0, min: 0, max: 6000 }),
  ],
  // ---- Emerson PACSystems ----
  pac: [
    m(1, 'IC694MDL660', 'DI', 32, { base: 0 }), m(2, 'IC694MDL940', 'DO', 16, { base: 0 }),
    m(3, 'IC694ALG223', 'AI', 8, { base: 0, min: 0, max: 32767 }),
    m(4, 'IC694ALG392', 'AO', 8, { base: 0, min: 0, max: 32767 }),
  ],
  // ---- LS Electric ----
  lsxgb: [
    m(1, 'XBE-DC08A', 'DI', 16, { base: 0 }), m(2, 'XBE-TN08A', 'DO', 16, { base: 0 }),
    m(3, 'XBF-AD04A', 'AI', 4, { base: 0, min: 0, max: 16000 }),
  ],
  // ---- Keyence ----
  kv: [
    m(0, 'KV-8000 built-in', 'DI', 16, { base: 0 }), m(0, 'KV-8000 built-in', 'DO', 16, { base: 500 }),
    m(1, 'KV-AD4V', 'AI', 4, { base: 0, min: 0, max: 4095 }),
  ],
  // ---- Delta ----
  delta: [
    m(0, 'built-in DI', 'DI', 16, { base: 0 }), m(0, 'built-in DO', 'DO', 16, { base: 0 }),
    m(1, 'AS04AD-A', 'AI', 4, { base: 0, min: 0, max: 32000 }),
  ],
  deltaSmall: [
    m(0, 'built-in DI', 'DI', 8, { base: 0 }), m(0, 'built-in DO', 'DO', 6, { base: 0 }),
  ],
  // ---- IDEC ----
  idec: [
    m(0, 'FC6A built-in in', 'DI', 16, { base: 0 }), m(0, 'FC6A built-in out', 'DO', 12, { base: 0 }),
    m(1, 'FC6A-J4A1', 'AI', 4, { base: 0, min: 0, max: 4095 }),
  ],
  // ---- Panasonic ----
  fp: [
    m(0, 'FP built-in in', 'DI', 16, { base: 0 }), m(0, 'FP built-in out', 'DO', 12, { base: 0 }),
    m(1, 'FP0R-A21', 'AI', 2, { base: 2, min: 0, max: 4000 }),
  ],
  // ---- Unitronics ----
  unistream: [
    m(0, 'UIS-WCB1 DI', 'DI', 16, { base: 0 }), m(0, 'UIS-WCB1 DO', 'DO', 16, { base: 0 }),
    m(1, 'UIA-0402N', 'AI', 4, { base: 0, min: 0, max: 16383 }),
  ],
  // ---- Siemens LOGO! ----
  logo: [
    m(0, 'LOGO! inputs', 'DI', 8, { base: 0 }), m(0, 'LOGO! outputs', 'DO', 4, { base: 0 }),
    m(1, 'LOGO! AI', 'AI', 4, { base: 0, min: 0, max: 1000 }),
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
const CATALOG = [
  // ===================================================== Studio 5000 (Rockwell)
  ['l81e', 'ControlLogix 5580 (1756-L81E)', 'PLC', 'studio5000', 'symbolic', 'mid', 3 * MB, 10, 'cl1756'],
  ['l82e', 'ControlLogix 5580 (1756-L82E)', 'PLC', 'studio5000', 'symbolic', 'mid', 5 * MB, 10, 'cl1756'],
  ['l83e', 'ControlLogix 5580 (1756-L83E)', 'PLC', 'studio5000', 'symbolic', 'mid', 10 * MB, 10, 'cl1756'],
  ['l84e', 'ControlLogix 5580 (1756-L84E)', 'PLC', 'studio5000', 'symbolic', 'quick', 20 * MB, 10, 'cl1756Big'],
  ['l85e', 'ControlLogix 5580 (1756-L85E)', 'PLC', 'studio5000', 'symbolic', 'quick', 40 * MB, 5, 'cl1756Big'],
  ['l8sp', 'GuardLogix 5580 (1756-L8xES safety)', 'PLC', 'studio5000', 'symbolic', 'mid', 10 * MB, 10, 'cl1756'],
  ['l71', 'ControlLogix 5570 (1756-L71)', 'PLC', 'studio5000', 'symbolic', 'modest', 2 * MB, 20, 'cl1756'],
  ['l73', 'ControlLogix 5570 (1756-L73)', 'PLC', 'studio5000', 'symbolic', 'modest', 8 * MB, 20, 'cl1756'],
  ['l75', 'ControlLogix 5570 (1756-L75)', 'PLC', 'studio5000', 'symbolic', 'mid', 32 * MB, 10, 'cl1756Big'],
  ['l306er', 'CompactLogix 5380 (5069-L306ER)', 'PLC', 'studio5000', 'symbolic', 'modest', 600 * KB, 20, 'cpx5069'],
  ['l320er', 'CompactLogix 5380 (5069-L320ER)', 'PLC', 'studio5000', 'symbolic', 'modest', 2 * MB, 20, 'cpx5069'],
  ['l340er', 'CompactLogix 5380 (5069-L340ER)', 'PLC', 'studio5000', 'symbolic', 'mid', 4 * MB, 10, 'cpx5069Big'],
  ['l350erm', 'CompactLogix 5380 (5069-L350ERM)', 'PLC', 'studio5000', 'symbolic', 'mid', 5 * MB, 10, 'cpx5069Big'],
  ['l380erm', 'Compact GuardLogix 5380 (5069-L380ERMS)', 'PLC', 'studio5000', 'symbolic', 'mid', 8 * MB, 10, 'cpx5069Big'],
  ['l460erm', 'CompactLogix 5480 (5069-L460ERM, Win10 IoT)', 'IPC', 'studio5000', 'symbolic', 'fast', 10 * MB, 5, 'cpx5069Big'],
  ['l16er', 'CompactLogix 5370 (1769-L16ER)', 'PLC', 'studio5000', 'symbolic', 'slow', 384 * KB, 30, 'cpx1769Small'],
  ['l24er', 'CompactLogix 5370 (1769-L24ER)', 'PLC', 'studio5000', 'symbolic', 'slow', 750 * KB, 30, 'cpx1769Small'],
  ['l30er', 'CompactLogix 5370 (1769-L30ER)', 'PLC', 'studio5000', 'symbolic', 'modest', 1 * MB, 20, 'cpx1769'],
  ['l33er', 'CompactLogix 5370 (1769-L33ER)', 'PLC', 'studio5000', 'symbolic', 'modest', 2 * MB, 20, 'cpx1769'],
  ['l36erm', 'CompactLogix 5370 (1769-L36ERM)', 'PLC', 'studio5000', 'symbolic', 'modest', 3 * MB, 20, 'cpx1769'],
  ['softlogix', 'SoftLogix 5800 (1789-L60 soft controller)', 'IPC', 'studio5000', 'symbolic', 'ipc', 32 * MB, 5, 'virtual'],
  ['versaview5400', 'VersaView 5400 IPC (SoftLogix host)', 'IPC', 'studio5000', 'symbolic', 'ipc', 64 * MB, 2, 'virtual'],

  // ========================================================= TIA Portal (Siemens)
  ['s71211', 'SIMATIC S7-1200 (CPU 1211C DC/DC/DC)', 'PLC', 'tiaportal', 'siemens', 'slow', 50 * KB, 30, 's71200small'],
  ['s71212', 'SIMATIC S7-1200 (CPU 1212C DC/DC/DC)', 'PLC', 'tiaportal', 'siemens', 'slow', 75 * KB, 30, 's71200small'],
  ['s71214', 'SIMATIC S7-1200 (CPU 1214C DC/DC/DC)', 'PLC', 'tiaportal', 'siemens', 'modest', 100 * KB, 20, 's71200'],
  ['s71215', 'SIMATIC S7-1200 (CPU 1215C DC/DC/DC)', 'PLC', 'tiaportal', 'siemens', 'modest', 125 * KB, 20, 's71200big'],
  ['s71217', 'SIMATIC S7-1200 (CPU 1217C DC/DC/DC)', 'PLC', 'tiaportal', 'siemens', 'modest', 150 * KB, 20, 's71200big'],
  ['s71212f', 'SIMATIC S7-1200F (CPU 1212FC safety)', 'PLC', 'tiaportal', 'siemens', 'slow', 100 * KB, 30, 's71200small'],
  ['s71511', 'SIMATIC S7-1500 (CPU 1511-1 PN)', 'PLC', 'tiaportal', 'siemens', 'quick', 1150 * KB, 10, 's71500small'],
  ['s71513', 'SIMATIC S7-1500 (CPU 1513-1 PN)', 'PLC', 'tiaportal', 'siemens', 'quick', 1800 * KB, 10, 's71500small'],
  ['s71515', 'SIMATIC S7-1500 (CPU 1515-2 PN)', 'PLC', 'tiaportal', 'siemens', 'quick', 3 * MB, 10, 's71500'],
  ['s71516', 'SIMATIC S7-1500 (CPU 1516-3 PN/DP)', 'PLC', 'tiaportal', 'siemens', 'quick', 5 * MB, 10, 's71500'],
  ['s71517', 'SIMATIC S7-1500 (CPU 1517-3 PN/DP)', 'PLC', 'tiaportal', 'siemens', 'fast', 8 * MB, 5, 's71500'],
  ['s71518', 'SIMATIC S7-1500 (CPU 1518-4 PN/DP)', 'PLC', 'tiaportal', 'siemens', 'fast', 20 * MB, 2, 's71500'],
  ['s71511c', 'SIMATIC S7-1500 (CPU 1511C-1 PN compact)', 'PLC', 'tiaportal', 'siemens', 'quick', 1175 * KB, 10, 's71200big'],
  ['s71512c', 'SIMATIC S7-1500 (CPU 1512C-1 PN compact)', 'PLC', 'tiaportal', 'siemens', 'quick', 1450 * KB, 10, 's71200big'],
  ['s71516f', 'SIMATIC S7-1500F (CPU 1516F-3 PN/DP safety)', 'PLC', 'tiaportal', 'siemens', 'quick', 5 * MB, 10, 's71500'],
  ['s71517t', 'SIMATIC S7-1500T (CPU 1517T-3 PN/DP motion)', 'PLC', 'tiaportal', 'siemens', 'fast', 8 * MB, 4, 's71500'],
  ['s71510sp', 'SIMATIC ET 200SP (CPU 1510SP-1 PN)', 'PLC', 'tiaportal', 'siemens', 'modest', 100 * KB, 20, 'et200sp'],
  ['s71512sp', 'SIMATIC ET 200SP (CPU 1512SP-1 PN)', 'PLC', 'tiaportal', 'siemens', 'quick', 200 * KB, 10, 'et200sp'],
  ['et200sp', 'SIMATIC ET 200SP Open Controller (CPU 1515SP PC2)', 'IPC', 'tiaportal', 'siemens', 'fast', 8 * MB, 5, 'et200sp'],
  ['s71513pro', 'SIMATIC ET 200pro (CPU 1513pro-2 PN)', 'PLC', 'tiaportal', 'siemens', 'quick', 1800 * KB, 10, 'et200sp'],
  ['s71507s', 'SIMATIC S7-1500 Software Controller (CPU 1507S)', 'IPC', 'tiaportal', 'siemens', 'ipc', 20 * MB, 2, 'virtual'],
  ['ipc427e', 'SIMATIC IPC427E (microbox, 1507S host)', 'IPC', 'tiaportal', 'siemens', 'ipc', 32 * MB, 2, 'virtual'],
  ['ipc677e', 'SIMATIC IPC677E (panel PC, 1507S host)', 'IPC', 'tiaportal', 'siemens', 'ipc', 32 * MB, 2, 'virtual'],
  ['ipc847e', 'SIMATIC IPC847E (rack PC, 1507S host)', 'IPC', 'tiaportal', 'siemens', 'ipc', 64 * MB, 1, 'virtual'],
  ['s7315', 'SIMATIC S7-300 (CPU 315-2 PN/DP)', 'PLC', 'tiaportal', 'siemens', 'slow', 256 * KB, 30, 's7300'],
  ['s7317', 'SIMATIC S7-300 (CPU 317-2 PN/DP)', 'PLC', 'tiaportal', 'siemens', 'modest', 1 * MB, 20, 's7300'],
  ['s7319', 'SIMATIC S7-300 (CPU 319-3 PN/DP)', 'PLC', 'tiaportal', 'siemens', 'modest', 2 * MB, 20, 's7300'],
  ['s7414', 'SIMATIC S7-400 (CPU 414-3 PN/DP)', 'PLC', 'tiaportal', 'siemens', 'mid', 4 * MB, 10, 's7400'],
  ['s7416', 'SIMATIC S7-400 (CPU 416-3 PN/DP)', 'PLC', 'tiaportal', 'siemens', 'quick', 16 * MB, 10, 's7400'],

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
  ['ac500eco12', 'AC500-eCo PM5012-T-ETH', 'PLC', 'automationbuilder', 'codesys', 'crawl', 64 * KB, 50, 'abbEco'],
  ['ac500eco', 'AC500-eCo PM5032-T-ETH', 'PLC', 'automationbuilder', 'codesys', 'modest', 128 * KB, 20, 'abbEco'],
  ['ac500eco52', 'AC500-eCo PM5052-T-ETH', 'PLC', 'automationbuilder', 'codesys', 'modest', 512 * KB, 20, 'abbEco'],
  ['ac500eco72', 'AC500-eCo PM5072-T-2ETHW', 'PLC', 'automationbuilder', 'codesys', 'quick', 1 * MB, 10, 'abbEco'],
  ['ac500pm5630', 'AC500 PM5630-2ETH', 'PLC', 'automationbuilder', 'codesys', 'quick', 1 * MB, 10, 'abb'],
  ['ac500pm5650', 'AC500 PM5650-2ETH', 'PLC', 'automationbuilder', 'codesys', 'quick', 2 * MB, 10, 'abb'],
  ['ac500pm5670', 'AC500 PM5670-2ETH', 'PLC', 'automationbuilder', 'codesys', 'quick', 4 * MB, 10, 'abb'],
  ['ac500pm5675', 'AC500 PM5675-2ETH (safety capable)', 'PLC', 'automationbuilder', 'codesys', 'fast', 8 * MB, 5, 'abb'],
  ['ac500pm573', 'AC500 V2 PM573-ETH', 'PLC', 'automationbuilder', 'codesys', 'modest', 512 * KB, 20, 'abb'],
  ['ac500pm583', 'AC500 V2 PM583-ETH', 'PLC', 'automationbuilder', 'codesys', 'modest', 1 * MB, 20, 'abb'],
  ['ac500pm590', 'AC500 V2 PM590-ETH', 'PLC', 'automationbuilder', 'codesys', 'quick', 4 * MB, 10, 'abb'],
  ['ac500xc', 'AC500-XC PM5670-2ETH-XC (extreme conditions)', 'PLC', 'automationbuilder', 'codesys', 'quick', 4 * MB, 10, 'abb'],

  // ==================================================== Automation Studio (B&R)
  ['brx20cp0484', 'X20 CP0484 (Celeron 400)', 'PLC', 'automationstudio', 'codesys', 'modest', 512 * KB, 20, 'x20'],
  ['brx20cp1301', 'X20 CP1301 (ARM)', 'PLC', 'automationstudio', 'codesys', 'modest', 1 * MB, 20, 'x20'],
  ['brx20cp1381', 'X20 CP1381 (ARM, Ethernet POWERLINK)', 'PLC', 'automationstudio', 'codesys', 'quick', 2 * MB, 10, 'x20'],
  ['brx20cp1584', 'X20 CP1584 (Atom)', 'PLC', 'automationstudio', 'codesys', 'quick', 2 * MB, 10, 'x20'],
  ['brx20cp1586', 'X20 CP1586 (Automation Studio)', 'PLC', 'automationstudio', 'codesys', 'quick', 2 * MB, 10, 'x20'],
  ['brx20cp3586', 'X20 CP3586 (Atom dual core)', 'PLC', 'automationstudio', 'codesys', 'fast', 4 * MB, 5, 'x20Big'],
  ['brx90', 'X90 Mobile Controller (CP172)', 'PLC', 'automationstudio', 'codesys', 'quick', 2 * MB, 10, 'x90'],
  ['brapc910', 'Automation PC 910 (ARsim / IPC)', 'IPC', 'automationstudio', 'codesys', 'ipc', 32 * MB, 1, 'x20Big'],
  ['brapc2100', 'Automation PC 2100 (Atom)', 'IPC', 'automationstudio', 'codesys', 'fast', 16 * MB, 2, 'x20Big'],
  ['brapc3100', 'Automation PC 3100 (Core i)', 'IPC', 'automationstudio', 'codesys', 'ipc', 64 * MB, 1, 'x20Big'],
  ['brppc2100', 'Panel PC 2100 (multi-touch)', 'IPC', 'automationstudio', 'codesys', 'fast', 16 * MB, 2, 'x20Big'],
  ['brppc900', 'Panel PC 900', 'IPC', 'automationstudio', 'codesys', 'fast', 16 * MB, 2, 'x20'],

  // ==================================== Productivity Suite (AutomationDirect)
  ['p1540', 'Productivity1000 P1-540', 'PLC', 'productivity', 'productivity', 'slow', 20 * MB, 30, 'p1000'],
  ['p1550', 'Productivity1000 P1-550', 'PLC', 'productivity', 'productivity', 'modest', 20 * MB, 20, 'p1000'],
  ['p2550', 'Productivity2000 P2-550', 'PLC', 'productivity', 'productivity', 'modest', 50 * MB, 20, 'p2000'],
  ['p2622', 'Productivity2000 P2-622', 'PLC', 'productivity', 'productivity', 'quick', 50 * MB, 10, 'p2000'],
  ['p3530', 'Productivity3000 P3-530', 'PLC', 'productivity', 'productivity', 'modest', 50 * MB, 20, 'p3000'],
  ['p3550e', 'Productivity3000 P3-550E', 'PLC', 'productivity', 'productivity', 'quick', 50 * MB, 10, 'p3000'],
  ['p3622', 'Productivity3000 P3-622', 'PLC', 'productivity', 'productivity', 'quick', 50 * MB, 10, 'p3000'],

  // ========================================= Do-more Designer (AutomationDirect)
  ['brxdm1', 'BRX DM1-10ER (Do-more, no Ethernet)', 'PLC', 'domore', 'domore', 'slow', 32 * KB, 30, 'brxSmall'],
  ['brxdm1e', 'BRX DM1E-10ED13 (Do-more)', 'PLC', 'domore', 'domore', 'modest', 64 * KB, 20, 'brx'],
  ['brxdm1e18', 'BRX DM1E-18ED13 (Do-more)', 'PLC', 'domore', 'domore', 'modest', 64 * KB, 20, 'brx'],
  ['brxdm1e36', 'BRX DM1E-36ED13 (Do-more)', 'PLC', 'domore', 'domore', 'modest', 128 * KB, 20, 'brxBig'],
  ['brxdm1eX', 'BRX DM1E-36ER (relay out)', 'PLC', 'domore', 'domore', 'modest', 128 * KB, 20, 'brxBig'],
  ['h2dm1e', 'H2-DM1E (DL205 base, Do-more)', 'PLC', 'domore', 'domore', 'modest', 128 * KB, 20, 'dl205'],
  ['t1hdm1e', 'T1H-DM1E (Terminator I/O, Do-more)', 'PLC', 'domore', 'domore', 'modest', 128 * KB, 20, 'terminator'],
  ['domoresim', 'Do-more Simulator (PC)', 'IPC', 'domore', 'domore', 'ipc', 8 * MB, 10, 'virtual'],

  // ================================================ CLICK (AutomationDirect)
  ['click00dd1', 'CLICK C0-00DD1-D (basic)', 'PLC', 'click', 'click', 'crawl', 8 * KB, 50, 'clickNano'],
  ['click01dd1', 'CLICK C0-01DD1-D (standard)', 'PLC', 'click', 'click', 'crawl', 8 * KB, 50, 'click'],
  ['click02dd1', 'CLICK C0-02DD1-D (analog)', 'PLC', 'click', 'click', 'crawl', 16 * KB, 50, 'clickPlus'],
  ['click10dd1e', 'CLICK C0-10DD1E-D (Ethernet)', 'PLC', 'click', 'click', 'crawl', 16 * KB, 50, 'click'],
  ['click11dre', 'CLICK C0-11DRE-D (Ethernet, relay)', 'PLC', 'click', 'click', 'crawl', 16 * KB, 50, 'click'],
  ['click12dre', 'CLICK PLUS C0-12DRE-2-D', 'PLC', 'click', 'click', 'crawl', 16 * KB, 50, 'clickPlus'],
  ['click2cpu', 'CLICK PLUS C2-01CPU', 'PLC', 'click', 'click', 'slow', 32 * KB, 30, 'clickPlus'],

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
  ['iqr04', 'MELSEC iQ-R R04CPU', 'PLC', 'gxworks', 'mitsubishi', 'mid', 160 * KB, 10, 'melsecR'],
  ['iqr08', 'MELSEC iQ-R R08CPU (GX Works3)', 'PLC', 'gxworks', 'mitsubishi', 'mid', 320 * KB, 10, 'melsecR'],
  ['iqr16', 'MELSEC iQ-R R16CPU', 'PLC', 'gxworks', 'mitsubishi', 'quick', 640 * KB, 10, 'melsecR'],
  ['iqr32', 'MELSEC iQ-R R32CPU', 'PLC', 'gxworks', 'mitsubishi', 'quick', 1280 * KB, 5, 'melsecRBig'],
  ['iqr120', 'MELSEC iQ-R R120CPU', 'PLC', 'gxworks', 'mitsubishi', 'fast', 5 * MB, 5, 'melsecRBig'],
  ['iqr08sf', 'MELSEC iQ-R R08SFCPU (safety)', 'PLC', 'gxworks', 'mitsubishi', 'mid', 320 * KB, 10, 'melsecR'],
  ['fx5u', 'MELSEC iQ-F FX5U-32MT', 'PLC', 'gxworks', 'mitsubishi', 'modest', 64 * KB, 20, 'melsecF'],
  ['fx5uc', 'MELSEC iQ-F FX5UC-32MT', 'PLC', 'gxworks', 'mitsubishi', 'modest', 64 * KB, 20, 'melsecF'],
  ['fx5uj', 'MELSEC iQ-F FX5UJ-24MT', 'PLC', 'gxworks', 'mitsubishi', 'slow', 24 * KB, 30, 'melsecF'],
  ['q06udv', 'MELSEC-Q Q06UDVCPU', 'PLC', 'gxworks', 'mitsubishi', 'mid', 240 * KB, 10, 'melsecQ'],
  ['melipc', 'MELIPC MI5122-VW (industrial PC)', 'IPC', 'gxworks', 'mitsubishi', 'ipc', 32 * MB, 2, 'melsecRBig'],

  // =============================================== Control Expert (Schneider)
  ['m340p342020', 'Modicon M340 BMXP342020', 'PLC', 'controlexpert', 'schneider', 'modest', 2 * MB, 20, 'bmx'],
  ['m340p342030', 'Modicon M340 BMXP342030', 'PLC', 'controlexpert', 'schneider', 'modest', 4 * MB, 20, 'bmx'],
  ['m580p581020', 'Modicon M580 BMEP581020', 'PLC', 'controlexpert', 'schneider', 'mid', 4 * MB, 10, 'bmx'],
  ['m580', 'Modicon M580 BMEP582040 (Control Expert)', 'PLC', 'controlexpert', 'schneider', 'mid', 8 * MB, 10, 'bmxBig'],
  ['m580p584040', 'Modicon M580 BMEP584040', 'PLC', 'controlexpert', 'schneider', 'quick', 16 * MB, 10, 'bmxBig'],
  ['m580p586040', 'Modicon M580 BMEP586040 (top of range)', 'PLC', 'controlexpert', 'schneider', 'fast', 32 * MB, 5, 'bmxBig'],
  ['m580h584040', 'Modicon M580 BMEH584040 (hot standby)', 'PLC', 'controlexpert', 'schneider', 'quick', 16 * MB, 10, 'bmxBig'],
  ['m580s', 'Modicon M580 Safety BMEP584040S', 'PLC', 'controlexpert', 'schneider', 'quick', 16 * MB, 10, 'bmxBig'],
  ['quantum65160', 'Modicon Quantum 140CPU65160', 'PLC', 'controlexpert', 'schneider', 'mid', 7 * MB, 20, 'quantum'],
  ['premium57', 'Modicon Premium TSXP573634M', 'PLC', 'controlexpert', 'schneider', 'modest', 4 * MB, 20, 'bmx'],
  ['momentum', 'Modicon Momentum 171CBU98090', 'PLC', 'controlexpert', 'schneider', 'slow', 512 * KB, 30, 'bmx'],
  ['harmonyipc', 'Harmony Industrial PC (Control Expert host)', 'IPC', 'controlexpert', 'schneider', 'ipc', 64 * MB, 2, 'virtual'],

  // ======================================================== e!COCKPIT (WAGO)
  ['pfc100', 'PFC100 750-8100', 'PLC', 'ecockpit', 'codesys', 'modest', 256 * KB, 20, 'wago'],
  ['pfc100b', 'PFC100 750-8101 (2ETH)', 'PLC', 'ecockpit', 'codesys', 'modest', 512 * KB, 20, 'wago'],
  ['pfc200a', 'PFC200 750-8202', 'PLC', 'ecockpit', 'codesys', 'modest', 512 * KB, 20, 'wago'],
  ['pfc200', 'PFC200 750-8212 (e!COCKPIT / CODESYS)', 'IPC', 'ecockpit', 'codesys', 'modest', 1 * MB, 10, 'wago'],
  ['pfc200g2', 'PFC200 G2 750-8216 (Telecontrol)', 'IPC', 'ecockpit', 'codesys', 'quick', 2 * MB, 10, 'wagoBig'],
  ['wagoedge', 'Edge Controller 752-8303/8000-002', 'IPC', 'ecockpit', 'codesys', 'fast', 8 * MB, 5, 'wagoBig'],
  ['wagotp600', 'Touch Panel 600 (762-4305, CODESYS)', 'IPC', 'ecockpit', 'codesys', 'modest', 2 * MB, 20, 'wago'],
  ['wagocc100', 'Compact Controller 100 (751-9301)', 'PLC', 'ecockpit', 'codesys', 'modest', 256 * KB, 20, 'wago'],

  // ================================================ RSLogix 500 (Rockwell)
  ['slc501', 'SLC 500 (1747-L511, 5/01)', 'PLC', 'rslogix500', 'ab_slc', 'crawl', 4 * KB, 50, 'slcSmall'],
  ['slc502', 'SLC 500 (1747-L524, 5/02)', 'PLC', 'rslogix500', 'ab_slc', 'crawl', 8 * KB, 50, 'slcSmall'],
  ['slc503', 'SLC 500 (1747-L532, 5/03)', 'PLC', 'rslogix500', 'ab_slc', 'slow', 12 * KB, 30, 'slc'],
  ['slc504', 'SLC 500 (1747-L542, 5/04)', 'PLC', 'rslogix500', 'ab_slc', 'slow', 32 * KB, 30, 'slc'],
  ['slc505', 'SLC 500 (1747-L553, 5/05 Ethernet)', 'PLC', 'rslogix500', 'ab_slc', 'modest', 64 * KB, 20, 'slc'],
  ['ml1000', 'MicroLogix 1000 (1761-L16BWA)', 'PLC', 'rslogix500', 'ab_slc', 'crawl', 1 * KB, 50, 'micrologixSmall'],
  ['ml1100', 'MicroLogix 1100 (1763-L16BWA)', 'PLC', 'rslogix500', 'ab_slc', 'slow', 8 * KB, 30, 'micrologix'],
  ['ml1200', 'MicroLogix 1200 (1762-L40BWA)', 'PLC', 'rslogix500', 'ab_slc', 'slow', 6 * KB, 30, 'micrologix'],
  ['ml1400', 'MicroLogix 1400 (1766-L32BWA)', 'PLC', 'rslogix500', 'ab_slc', 'modest', 20 * KB, 20, 'micrologix'],
  ['ml1500', 'MicroLogix 1500 (1764-LRP)', 'PLC', 'rslogix500', 'ab_slc', 'slow', 14 * KB, 30, 'micrologix'],

  // =================================================== RSLogix 5 (Rockwell)
  ['plc5_11', 'PLC-5/11 (1785-L11B)', 'PLC', 'rslogix5', 'ab_plc5', 'slow', 6 * KB, 30, 'plc5'],
  ['plc5_20', 'PLC-5/20 (1785-L20B)', 'PLC', 'rslogix5', 'ab_plc5', 'slow', 16 * KB, 30, 'plc5'],
  ['plc5_40', 'PLC-5/40 (1785-L40B)', 'PLC', 'rslogix5', 'ab_plc5', 'modest', 48 * KB, 20, 'plc5'],
  ['plc5_60', 'PLC-5/60 (1785-L60B)', 'PLC', 'rslogix5', 'ab_plc5', 'modest', 64 * KB, 20, 'plc5'],
  ['plc5_80e', 'PLC-5/80E (1785-L80E)', 'PLC', 'rslogix5', 'ab_plc5', 'mid', 100 * KB, 20, 'plc5'],

  // ========================== Connected Components Workbench (Micro800)
  ['micro810', 'Micro810 (2080-LC10-12QWB)', 'PLC', 'ccw', 'micro800', 'crawl', 4 * KB, 50, 'micro800Small'],
  ['micro820', 'Micro820 (2080-LC20-20QWB)', 'PLC', 'ccw', 'micro800', 'slow', 20 * KB, 30, 'micro800'],
  ['micro830', 'Micro830 (2080-LC30-24QWB)', 'PLC', 'ccw', 'micro800', 'slow', 20 * KB, 30, 'micro800'],
  ['micro850', 'Micro850 (2080-LC50-48QWB)', 'PLC', 'ccw', 'micro800', 'modest', 40 * KB, 20, 'micro800'],
  ['micro870', 'Micro870 (2080-LC70-24QWB)', 'PLC', 'ccw', 'micro800', 'modest', 280 * KB, 20, 'micro800'],

  // ================================================ GX Works2 (Mitsubishi)
  ['q03udv', 'MELSEC-Q Q03UDVCPU', 'PLC', 'gxworks2', 'mitsubishi', 'mid', 120 * KB, 10, 'melsecQ'],
  ['q06udv2', 'MELSEC-Q Q06UDVCPU (GX Works2)', 'PLC', 'gxworks2', 'mitsubishi', 'mid', 240 * KB, 10, 'melsecQ'],
  ['q26udeh', 'MELSEC-Q Q26UDEHCPU', 'PLC', 'gxworks2', 'mitsubishi', 'quick', 1040 * KB, 10, 'melsecQ'],
  ['l02cpu', 'MELSEC-L L02CPU', 'PLC', 'gxworks2', 'mitsubishi', 'modest', 80 * KB, 20, 'melsecQ'],
  ['l26cpu', 'MELSEC-L L26CPU-BT', 'PLC', 'gxworks2', 'mitsubishi', 'mid', 260 * KB, 10, 'melsecQ'],
  ['fx3u', 'MELSEC FX3U-32MT', 'PLC', 'gxworks2', 'mitsubishi', 'modest', 64 * KB, 20, 'melsecF'],
  ['fx3g', 'MELSEC FX3G-24MT', 'PLC', 'gxworks2', 'mitsubishi', 'slow', 32 * KB, 30, 'melsecF'],
  ['fx3s', 'MELSEC FX3S-20MT', 'PLC', 'gxworks2', 'mitsubishi', 'slow', 4 * KB, 30, 'melsecF'],

  // ================================================ CX-Programmer (Omron)
  ['cj2m', 'SYSMAC CJ2M-CPU31', 'PLC', 'cxprogrammer', 'omron_cio', 'modest', 20 * KB, 20, 'omronCj'],
  ['cj2h', 'SYSMAC CJ2H-CPU68-EIP', 'PLC', 'cxprogrammer', 'omron_cio', 'mid', 250 * KB, 10, 'omronCj'],
  ['cj1m', 'SYSMAC CJ1M-CPU13', 'PLC', 'cxprogrammer', 'omron_cio', 'slow', 10 * KB, 30, 'omronCj'],
  ['cs1h', 'SYSMAC CS1H-CPU67H', 'PLC', 'cxprogrammer', 'omron_cio', 'mid', 250 * KB, 10, 'omronCj'],
  ['cp1h', 'SYSMAC CP1H-X40DT-D', 'PLC', 'cxprogrammer', 'omron_cio', 'slow', 20 * KB, 30, 'omronCp'],
  ['cp1l', 'SYSMAC CP1L-M40DT-D', 'PLC', 'cxprogrammer', 'omron_cio', 'slow', 10 * KB, 30, 'omronCp'],
  ['cp1e', 'SYSMAC CP1E-N40DT-D', 'PLC', 'cxprogrammer', 'omron_cio', 'crawl', 8 * KB, 50, 'omronCp'],

  // ============================= EcoStruxure Machine Expert (Schneider)
  ['m221', 'Modicon M221 (TM221CE40R)', 'PLC', 'machineexpert', 'codesys', 'slow', 256 * KB, 30, 'abbEco'],
  ['m241', 'Modicon M241 (TM241CE40R)', 'PLC', 'machineexpert', 'codesys', 'modest', 8 * MB, 20, 'wago'],
  ['m251', 'Modicon M251 (TM251MESE)', 'PLC', 'machineexpert', 'codesys', 'modest', 8 * MB, 20, 'wago'],
  ['m258', 'Modicon M258 (TM258LF42DT)', 'PLC', 'machineexpert', 'codesys', 'quick', 16 * MB, 10, 'wagoBig'],
  ['m262', 'Modicon M262 (TM262M25MESS8T)', 'PLC', 'machineexpert', 'codesys', 'fast', 32 * MB, 4, 'wagoBig'],
  ['lmc058', 'Modicon LMC058 motion controller', 'PLC', 'machineexpert', 'codesys', 'quick', 16 * MB, 10, 'wagoBig'],

  // ============================== PLCnext Engineer (Phoenix Contact)
  ['axcf1152', 'AXC F 1152 (PLCnext)', 'PLC', 'plcnext', 'codesys', 'modest', 4 * MB, 20, 'wago'],
  ['axcf2152', 'AXC F 2152 (PLCnext)', 'PLC', 'plcnext', 'codesys', 'quick', 8 * MB, 10, 'wago'],
  ['axcf3152', 'AXC F 3152 (PLCnext)', 'PLC', 'plcnext', 'codesys', 'fast', 16 * MB, 5, 'wagoBig'],
  ['epc1522', 'EPC 1522 Edge PC (PLCnext)', 'IPC', 'plcnext', 'codesys', 'ipc', 32 * MB, 2, 'virtual'],

  // ================================= PAC Machine Edition (Emerson / GE)
  ['rx3icpe302', 'PACSystems RX3i CPE302', 'PLC', 'pacme', 'ge', 'modest', 10 * MB, 20, 'pac'],
  ['rx3icpe330', 'PACSystems RX3i CPE330', 'PLC', 'pacme', 'ge', 'quick', 64 * MB, 10, 'pac'],
  ['rx3icpe400', 'PACSystems RX3i CPE400 (headless IPC)', 'IPC', 'pacme', 'ge', 'fast', 64 * MB, 5, 'pac'],
  ['cpl410', 'PACSystems CPL410 (Linux edge controller)', 'IPC', 'pacme', 'ge', 'fast', 64 * MB, 5, 'pac'],
  ['rsti', 'PACSystems RSTi-EP CPE100', 'PLC', 'pacme', 'ge', 'modest', 10 * MB, 20, 'pac'],
  ['rx7i', 'PACSystems RX7i CPU100', 'PLC', 'pacme', 'ge', 'mid', 64 * MB, 10, 'pac'],

  // ============================================== XG5000 (LS Electric)
  ['xgb', 'XGB XBC-DR32H', 'PLC', 'xg5000', 'lsis', 'slow', 16 * KB, 30, 'lsxgb'],
  ['xgbdn', 'XGB XBM-DN32S', 'PLC', 'xg5000', 'lsis', 'slow', 16 * KB, 30, 'lsxgb'],
  ['xgk', 'XGK-CPUH (XGK series)', 'PLC', 'xg5000', 'lsis', 'modest', 128 * KB, 20, 'lsxgb'],
  ['xgi', 'XGI-CPUU (IEC programming)', 'PLC', 'xg5000', 'lsis', 'mid', 256 * KB, 10, 'lsxgb'],
  ['xgr', 'XGR-CPUH/F (redundant)', 'PLC', 'xg5000', 'lsis', 'mid', 512 * KB, 10, 'lsxgb'],

  // ================================================ KV STUDIO (Keyence)
  ['kv8000', 'KV-8000', 'PLC', 'kvstudio', 'keyence', 'fast', 1024 * KB, 2, 'kv'],
  ['kv7500', 'KV-7500', 'PLC', 'kvstudio', 'keyence', 'quick', 512 * KB, 5, 'kv'],
  ['kv5500', 'KV-5500', 'PLC', 'kvstudio', 'keyence', 'quick', 256 * KB, 10, 'kv'],
  ['kv3000', 'KV-3000', 'PLC', 'kvstudio', 'keyence', 'modest', 64 * KB, 20, 'kv'],
  ['kvn60', 'KV Nano N60', 'PLC', 'kvstudio', 'keyence', 'slow', 16 * KB, 30, 'kv'],

  // ================================================= ISPSoft (Delta)
  ['as332t', 'AS332T-A (AS series)', 'PLC', 'ispsoft', 'delta', 'modest', 128 * KB, 20, 'delta'],
  ['as228t', 'AS228T-A (AS series)', 'PLC', 'ispsoft', 'delta', 'modest', 64 * KB, 20, 'delta'],
  ['ah500', 'AHCPU530-EN (AH500 series)', 'PLC', 'ispsoft', 'delta', 'mid', 512 * KB, 10, 'delta'],
  ['dvpes2', 'DVP-ES2 (DVP series)', 'PLC', 'ispsoft', 'delta', 'crawl', 16 * KB, 50, 'deltaSmall'],
  ['dvpsx2', 'DVP-SX2 (DVP series)', 'PLC', 'ispsoft', 'delta', 'slow', 16 * KB, 30, 'deltaSmall'],

  // ==================================================== WindLDR (IDEC)
  ['fc6a', 'FC6A MicroSmart Plus (FC6A-C40R1AE)', 'PLC', 'windldr', 'idec', 'modest', 64 * KB, 20, 'idec'],
  ['fc6aplus', 'FC6A Plus (FC6A-D32K3CEE)', 'PLC', 'windldr', 'idec', 'modest', 128 * KB, 20, 'idec'],
  ['fc5a', 'FC5A MicroSmart Pentra', 'PLC', 'windldr', 'idec', 'slow', 32 * KB, 30, 'idec'],
  ['fc4a', 'FC4A MicroSmart', 'PLC', 'windldr', 'idec', 'crawl', 8 * KB, 50, 'idec'],

  // ================================================ FPWIN GR7 (Panasonic)
  ['fp7', 'FP7 (AFP7CPS41)', 'PLC', 'fpwin', 'panasonic', 'quick', 256 * KB, 10, 'fp'],
  ['fp0r', 'FP0R-C32T', 'PLC', 'fpwin', 'panasonic', 'slow', 32 * KB, 30, 'fp'],
  ['fpx', 'FP-X C60T', 'PLC', 'fpwin', 'panasonic', 'slow', 32 * KB, 30, 'fp'],
  ['fpsigma', 'FP-Sigma FPG-C32T', 'PLC', 'fpwin', 'panasonic', 'slow', 32 * KB, 30, 'fp'],

  // ================================================ UniLogic (Unitronics)
  ['us5b10', 'UniStream 5.7" (US5-B10-TR22)', 'PLC', 'unilogic', 'unitronics', 'modest', 2 * MB, 20, 'unistream'],
  ['us7b10', 'UniStream 7" (US7-B10-TR22)', 'PLC', 'unilogic', 'unitronics', 'modest', 4 * MB, 20, 'unistream'],
  ['usc', 'UniStream Modular (USC-B10-T24)', 'PLC', 'unilogic', 'unitronics', 'modest', 4 * MB, 20, 'unistream'],
  ['usp156', 'UniStream 15.6" Panel PC', 'IPC', 'unilogic', 'unitronics', 'quick', 8 * MB, 10, 'unistream'],

  // ========================================= LOGO! Soft Comfort (Siemens)
  ['logo8', 'LOGO! 8.3 (6ED1052-1MD08)', 'PLC', 'logosoft', 'logo', 'crawl', 2 * KB, 50, 'logo'],
  ['logo8dc', 'LOGO! 8.3 12/24RCE', 'PLC', 'logosoft', 'logo', 'crawl', 2 * KB, 50, 'logo'],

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
