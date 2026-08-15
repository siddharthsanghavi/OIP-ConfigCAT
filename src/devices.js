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
//   addressing: 'symbolic'     -> Rockwell (Local:1:I.Data.0)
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

// -------------------------------------------------------------- perf classes --
// overheadUs   : fixed per-scan housekeeping (I/O scan, comms, HK)
// usPerElement : execution cost charged per evaluated element / statement
const PERF = {
  ipc:    { overheadUs: 25,  usPerElement: 0.12 },  // x86 IPC, isolated core
  fast:   { overheadUs: 60,  usPerElement: 0.28 },  // top-end embedded PC / large CPU
  quick:  { overheadUs: 110, usPerElement: 0.5 },   // mid-large PLC
  mid:    { overheadUs: 190, usPerElement: 0.9 },   // ordinary rack PLC
  modest: { overheadUs: 300, usPerElement: 1.8 },   // compact PLC
  slow:   { overheadUs: 480, usPerElement: 3.0 },   // micro PLC
  crawl:  { overheadUs: 900, usPerElement: 6.0 },   // nano / relay-replacement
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
