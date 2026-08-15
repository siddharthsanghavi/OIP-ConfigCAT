// IDE emulation profiles.
//
// Selecting a controller selects its engineering tool, which changes the words
// on the buttons, the names of things in the organiser, the mode labels, the
// accent colour, and — where the vendor really does differ — the mnemonics
// printed under ladder elements.
//
// The execution engine is identical in every mode: only the presentation and
// vocabulary change, which is exactly the part that trips people up when they
// move between ecosystems.

const IEC_ALIAS = {
  XIC: 'NO', XIO: 'NC', ONS: 'P', ONF: 'N',
  OTE: 'COIL', OTL: 'SET', OTU: 'RESET',
  EQU: 'EQ', NEQ: 'NE', GRT: 'GT', GEQ: 'GE', LES: 'LT', LEQ: 'LE',
  MOV: 'MOVE', LIM: 'LIMIT', SCL: 'SCALE',
};

export const IDES = {
  studio5000: {
    name: 'Studio 5000 Logix Designer',
    vendor: 'Rockwell Automation',
    accent: '#e07b1f',
    mnemonics: 'rockwell',
    modeNames: { PROGRAM: 'PROGRAM', RUN: 'RUN', FAULT: 'MAJOR FAULT' },
    t: {
      download: 'Download', run: 'Run', stop: 'Program',
      organizer: 'Controller Organizer', program: 'MainProgram',
      routine: 'Routine', routines: 'Routines',
      tag: 'Tag', tags: 'Controller Tags',
      rung: 'Rung', task: 'MainTask', io: 'I/O Configuration',
      verify: 'Verify', monitor: 'Monitor Tags',
    },
  },
  tiaportal: {
    name: 'TIA Portal',
    vendor: 'Siemens',
    accent: '#00a2a4',
    mnemonics: 'iec',
    modeNames: { PROGRAM: 'STOP', RUN: 'RUN', FAULT: 'STOP (fault)' },
    t: {
      download: 'Load to device', run: 'Start CPU', stop: 'Stop CPU',
      organizer: 'Project tree', program: 'Program blocks',
      routine: 'Block', routines: 'Program blocks',
      tag: 'PLC tag', tags: 'PLC tag table',
      rung: 'Network', task: 'OB1 (Main)', io: 'Device configuration',
      verify: 'Compile', monitor: 'Watch table',
    },
  },
  twincat: {
    name: 'TwinCAT XAE',
    vendor: 'Beckhoff',
    accent: '#c8102e',
    mnemonics: 'iec',
    modeNames: { PROGRAM: 'CONFIG', RUN: 'RUN', FAULT: 'EXCEPTION' },
    t: {
      download: 'Activate Configuration', run: 'Run Mode', stop: 'Config Mode',
      organizer: 'Solution Explorer', program: 'PLC Project',
      routine: 'POU', routines: 'POUs',
      tag: 'Variable', tags: 'GVL (Global Variable List)',
      rung: 'Network', task: 'PlcTask', io: 'I/O · EtherCAT Devices',
      verify: 'Build', monitor: 'Watch List',
    },
  },
  automationbuilder: {
    name: 'Automation Builder',
    vendor: 'ABB',
    accent: '#ff000f',
    mnemonics: 'iec',
    modeNames: { PROGRAM: 'STOP', RUN: 'RUN', FAULT: 'EXCEPTION' },
    t: {
      download: 'Login + Download', run: 'Start', stop: 'Stop',
      organizer: 'Devices', program: 'Application',
      routine: 'POU', routines: 'POUs',
      tag: 'Variable', tags: 'Global Variables',
      rung: 'Network', task: 'Task Configuration · MainTask', io: 'I/O Mapping',
      verify: 'Build', monitor: 'Watch',
    },
  },
  automationstudio: {
    name: 'Automation Studio',
    vendor: 'B&R',
    accent: '#ff8200',
    mnemonics: 'iec',
    modeNames: { PROGRAM: 'SERVICE', RUN: 'RUN', FAULT: 'DIAGNOSE' },
    t: {
      download: 'Transfer', run: 'RUN mode', stop: 'SERVICE mode',
      organizer: 'Logical View', program: 'Program',
      routine: 'Program', routines: 'Programs',
      tag: 'Variable', tags: 'Variable Declaration',
      rung: 'Network', task: 'Cyclic #1', io: 'Physical View',
      verify: 'Build', monitor: 'Watch',
    },
  },
  productivity: {
    name: 'Productivity Suite',
    vendor: 'AutomationDirect',
    accent: '#f2a900',
    mnemonics: 'rockwell',
    modeNames: { PROGRAM: 'STOP', RUN: 'RUN', FAULT: 'ERROR' },
    t: {
      download: 'Transfer Project to CPU', run: 'Run', stop: 'Stop',
      organizer: 'Application Tools', program: 'Task Management',
      routine: 'Task', routines: 'Tasks',
      tag: 'Tag', tags: 'Tag Database',
      rung: 'Rung', task: 'Main Task', io: 'Hardware Config',
      verify: 'Check Project', monitor: 'Data View',
    },
  },
  domore: {
    name: 'Do-more Designer',
    vendor: 'AutomationDirect',
    accent: '#4b9b3f',
    mnemonics: 'domore',
    modeNames: { PROGRAM: 'PROGRAM', RUN: 'RUN', FAULT: 'ERROR' },
    t: {
      download: 'Write PLC', run: 'Run', stop: 'Program',
      organizer: 'Project Browser', program: '$Main',
      routine: 'Program', routines: 'Programs',
      tag: 'Element', tags: 'Memory Configuration',
      rung: 'Rung', task: 'Main Program', io: 'I/O Configuration',
      verify: 'Accept', monitor: 'Data View',
    },
  },
  click: {
    name: 'CLICK Programming Software',
    vendor: 'AutomationDirect',
    accent: '#0f8fd7',
    mnemonics: 'rockwell',
    modeNames: { PROGRAM: 'STOP', RUN: 'RUN', FAULT: 'ERROR' },
    t: {
      download: 'Write Project to PLC', run: 'Run', stop: 'Stop',
      organizer: 'Navigation', program: 'Main Program',
      routine: 'Program', routines: 'Programs',
      tag: 'Address', tags: 'Address Picker',
      rung: 'Rung', task: 'Main Program', io: 'I/O Configuration',
      verify: 'Check Program', monitor: 'Data View',
    },
  },
  sysmac: {
    name: 'Sysmac Studio',
    vendor: 'Omron',
    accent: '#0072ce',
    mnemonics: 'iec',
    modeNames: { PROGRAM: 'PROGRAM', RUN: 'RUN', FAULT: 'ERROR' },
    t: {
      download: 'Transfer to Controller', run: 'Run Mode', stop: 'Program Mode',
      organizer: 'Multiview Explorer', program: 'POUs · Programs',
      routine: 'POU', routines: 'POUs',
      tag: 'Variable', tags: 'Global Variables',
      rung: 'Rung', task: 'PrimaryTask', io: 'I/O Map',
      verify: 'Build', monitor: 'Watch Tab Page',
    },
  },
  gxworks: {
    name: 'GX Works3',
    vendor: 'Mitsubishi Electric',
    accent: '#e60012',
    mnemonics: 'mitsubishi',
    modeNames: { PROGRAM: 'STOP', RUN: 'RUN', FAULT: 'ERROR' },
    t: {
      download: 'Write to PLC', run: 'RUN', stop: 'STOP',
      organizer: 'Navigation', program: 'MAIN',
      routine: 'Program Block', routines: 'Program Blocks',
      tag: 'Device/Label', tags: 'Global Label',
      rung: 'Ladder Block', task: 'Scan Program', io: 'Module Configuration',
      verify: 'Convert', monitor: 'Device/Buffer Batch Monitor',
    },
  },
  controlexpert: {
    name: 'Control Expert',
    vendor: 'Schneider Electric',
    accent: '#3dcd58',
    mnemonics: 'iec',
    modeNames: { PROGRAM: 'STOP', RUN: 'RUN', FAULT: 'HALT' },
    t: {
      download: 'Build & Transfer', run: 'Run', stop: 'Stop',
      organizer: 'Project Browser', program: 'MAST · Program',
      routine: 'Section', routines: 'Sections',
      tag: 'Variable', tags: 'Data Editor',
      rung: 'Rung', task: 'MAST task', io: 'I/O Configuration',
      verify: 'Analyze', monitor: 'Animation Table',
    },
  },
  ecockpit: {
    name: 'e!COCKPIT',
    vendor: 'WAGO',
    accent: '#6cc24a',
    mnemonics: 'iec',
    modeNames: { PROGRAM: 'STOP', RUN: 'RUN', FAULT: 'EXCEPTION' },
    t: {
      download: 'Login + Download', run: 'Start', stop: 'Stop',
      organizer: 'Device Structure', program: 'Application',
      routine: 'POU', routines: 'POUs',
      tag: 'Variable', tags: 'Global Variables',
      rung: 'Network', task: 'MainTask', io: 'I/O Mapping',
      verify: 'Build', monitor: 'Watch',
    },
  },
};

/** Vendor-specific ladder mnemonics shown under each element. */
const MNEMONICS = {
  rockwell: {},                      // the engine's own names are Rockwell's
  iec: IEC_ALIAS,
  mitsubishi: {
    XIC: 'LD', XIO: 'LDI', ONS: 'LDP', ONF: 'LDF',
    OTE: 'OUT', OTL: 'SET', OTU: 'RST',
    EQU: '=', NEQ: '<>', GRT: '>', GEQ: '>=', LES: '<', LEQ: '<=',
    MOV: 'MOV', ADD: '+', SUB: '-', MUL: '*', DIV: '/',
    TON: 'OUT T', CTU: 'OUT C', JMP: 'CJ', LBL: 'P', JSR: 'CALL', RET: 'RET',
  },
  domore: {
    XIC: 'STR', XIO: 'STRN', ONS: 'STRPD', ONF: 'STRND',
    OTE: 'OUT', OTL: 'SET', OTU: 'RST',
    MOV: 'MOVE', JSR: 'CALL', JMP: 'JMP', LBL: 'LBL',
  },
};

export const getIde = (id) => IDES[id] || IDES.studio5000;

/** Display mnemonic for an instruction in the active IDE mode. */
export function mnemonic(ide, op) {
  return MNEMONICS[ide.mnemonics]?.[op] || op;
}

/** Look up a term, falling back to the Rockwell vocabulary. */
export function term(ide, key) {
  return ide.t[key] ?? IDES.studio5000.t[key] ?? key;
}

export const IDE_LIST = Object.entries(IDES).map(([id, i]) => ({ id, ...i }));
