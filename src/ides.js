// IDE emulation profiles.
//
// Selecting a controller selects its engineering tool, which repaints the whole
// shell: colour scheme, window chrome, the way a rung is presented, the words on
// the buttons, the names of things in the organiser, the mode labels, and the
// mnemonics printed under ladder elements.
//
// The execution engine is identical in every mode. Only the presentation and
// vocabulary change, which is exactly the part that trips people up when they
// move between ecosystems.
//
// A theme is a set of CSS custom properties (see css/style.css for what each one
// paints) plus two structural switches:
//   chrome: 'win'  classic Windows engineering tool — gradient toolbar, square controls
//           'flat' modern flat shell — pill buttons, accent rule under the toolbar
//           'vs'   Visual Studio shell — flat transparent toolbar, top-lit tabs
//   rung:   'rockwell' numbered rung with an inline comment
//           'network'  titled "Network n:" band above the logic
//           'melsec'   flush ladder block with an accent gutter

// ---- shared building blocks ----------------------------------------------
const lightBase = {
  '--fg': '#1b1f26', '--dim': '#5d6673', '--line': '#c3c9d4',
  '--rail': '#333b48', '--live': '#0f9d3a',
  '--ok': '#128a3c', '--warn': '#b06a00', '--err': '#c62828',
  '--shadow': '0 4px 16px rgba(0,0,0,.22)',
};

const THEMES = {
  // Studio 5000 / Logix Designer: light grey Windows shell, orange accent
  studio5000: {
    chrome: 'win', rung: 'rockwell',
    vars: {
      ...lightBase,
      '--bg': '#e8eaed', '--bg2': '#f4f5f7', '--bg3': '#e2e5ea', '--btn': '#eceef1',
      '--head': '#dcdfe4', '--status': '#d5d8de', '--hover': '#e0e6f0', '--selbg': '#cfe0f6',
      '--canvas': '#ffffff', '--grid': '#e6e8ec', '--code': '#ffffff', '--msg': '#f0f1f4',
      '--tab': '#dcdfe4',
    },
  },
  // TIA Portal: white sheet, teal accent, flat chrome, titled networks
  tiaportal: {
    chrome: 'flat', rung: 'network',
    vars: {
      ...lightBase,
      '--bg': '#eef1f3', '--bg2': '#ffffff', '--bg3': '#f2f5f7', '--btn': '#ffffff',
      '--head': '#dfe7ea', '--status': '#00a2a4', '--hover': '#e4f2f3', '--selbg': '#bfe6e7',
      '--canvas': '#ffffff', '--grid': '#e8eef0', '--code': '#ffffff', '--msg': '#f2f6f7',
      '--tab': '#e7edef', '--line': '#b9c6cb',
    },
    statusFg: '#ffffff',
  },
  // TwinCAT XAE: the Visual Studio dark shell
  twincat: {
    chrome: 'vs', rung: 'network',
    vars: {
      '--bg': '#1e1e1e', '--bg2': '#252526', '--bg3': '#333333', '--btn': '#3c3c3c',
      '--head': '#2d2d30', '--status': '#c8102e', '--hover': '#2a2d2e', '--selbg': '#094771',
      '--canvas': '#1e1e1e', '--grid': '#2b2b2b', '--code': '#1e1e1e', '--msg': '#252526',
      '--tab': '#2d2d30', '--line': '#3f3f46',
      '--fg': '#dcdcdc', '--dim': '#9a9a9a', '--rail': '#9a9a9a', '--live': '#4ec94e',
      '--ok': '#4ec94e', '--warn': '#d7a13b', '--err': '#f14c4c',
    },
    statusFg: '#ffffff',
  },
  // GX Works3: light sheet, red accent, ladder blocks flush on the page
  gxworks: {
    chrome: 'win', rung: 'melsec',
    vars: {
      ...lightBase,
      '--bg': '#eceff1', '--bg2': '#f7f8fa', '--bg3': '#e6e9ed', '--btn': '#f0f2f5',
      '--head': '#dde1e6', '--status': '#d8dce1', '--hover': '#e8ecf2', '--selbg': '#f6d3d5',
      '--canvas': '#ffffff', '--grid': '#e9ebef', '--code': '#ffffff', '--msg': '#f1f3f5',
      '--tab': '#dde1e6', '--live': '#c62828',
    },
  },
  // CODESYS-derived tools (ABB, WAGO, Omron): neutral light, flat chrome
  codesys: {
    chrome: 'flat', rung: 'network',
    vars: {
      ...lightBase,
      '--bg': '#eceef0', '--bg2': '#fafbfc', '--bg3': '#e9ecef', '--btn': '#f3f5f7',
      '--head': '#dfe3e7', '--status': '#dfe3e7', '--hover': '#e7ebf0', '--selbg': '#d3e3f5',
      '--canvas': '#ffffff', '--grid': '#eaedf0', '--code': '#ffffff', '--msg': '#f2f4f6',
      '--tab': '#e2e6ea',
    },
  },
  // Automation Studio (B&R): dark grey shell with an orange accent
  automationstudio: {
    chrome: 'win', rung: 'network',
    vars: {
      '--bg': '#2b2b2b', '--bg2': '#353535', '--bg3': '#3f3f3f', '--btn': '#454545',
      '--head': '#3a3a3a', '--status': '#ff8200', '--hover': '#404040', '--selbg': '#5a4020',
      '--canvas': '#2b2b2b', '--grid': '#383838', '--code': '#1f1f1f', '--msg': '#2f2f2f',
      '--tab': '#3a3a3a', '--line': '#4f4f4f',
      '--fg': '#e6e6e6', '--dim': '#a0a0a0', '--rail': '#9b9b9b', '--live': '#5ad35a',
      '--ok': '#4ec94e', '--warn': '#ffb648', '--err': '#ff6b6b',
    },
    statusFg: '#241300',
  },
  // AutomationDirect tools: bright utilitarian light shell
  autodirect: {
    chrome: 'win', rung: 'rockwell',
    vars: {
      ...lightBase,
      '--bg': '#eaecee', '--bg2': '#f6f7f8', '--bg3': '#e4e7ea', '--btn': '#eef0f2',
      '--head': '#dbdfe3', '--status': '#dbdfe3', '--hover': '#e6eaef', '--selbg': '#fde9c0',
      '--canvas': '#ffffff', '--grid': '#e9ebee', '--code': '#ffffff', '--msg': '#f1f2f4',
      '--tab': '#dbdfe3',
    },
  },
  // Control Expert (Schneider): light with a green accent
  controlexpert: {
    chrome: 'win', rung: 'network',
    vars: {
      ...lightBase,
      '--bg': '#e9ecea', '--bg2': '#f6f8f7', '--bg3': '#e3e8e5', '--btn': '#eef1ef',
      '--head': '#d9e0dc', '--status': '#3dcd58', '--hover': '#e4efe7', '--selbg': '#cbe9d3',
      '--canvas': '#ffffff', '--grid': '#e8ecea', '--code': '#ffffff', '--msg': '#f1f4f2',
      '--tab': '#d9e0dc',
    },
    statusFg: '#0b2d13',
  },
  // The simulator's own neutral dark theme
  plcsim: {
    chrome: 'flat', rung: 'rockwell',
    vars: {
      '--bg': '#14171c', '--bg2': '#1b1f26', '--bg3': '#232833', '--btn': '#232833',
      '--head': '#171b21', '--status': '#11141a', '--hover': '#20252e', '--selbg': '#22364f',
      '--canvas': '#14171c', '--grid': '#242a34', '--code': '#101319', '--msg': '#15181e',
      '--tab': '#1b1f26', '--line': '#333b48',
      '--fg': '#dfe4ec', '--dim': '#8a93a3', '--rail': '#6d7686', '--live': '#39d353',
      '--ok': '#3ddc84', '--warn': '#ffb648', '--err': '#ff5d5d',
      '--shadow': '0 4px 18px #0008',
    },
  },
};

const IEC_ALIAS = {
  XIC: 'NO', XIO: 'NC', ONS: 'P', ONF: 'N',
  OTE: 'COIL', OTL: 'SET', OTU: 'RESET',
  EQU: 'EQ', NEQ: 'NE', GRT: 'GT', GEQ: 'GE', LES: 'LT', LEQ: 'LE',
  MOV: 'MOVE', LIM: 'LIMIT', SCL: 'SCALE',
};

export const IDES = {
  studio5000: {
    theme: 'studio5000',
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
    theme: 'tiaportal',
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
    theme: 'twincat',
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
    theme: 'codesys',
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
    theme: 'automationstudio',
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
    theme: 'autodirect',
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
    theme: 'autodirect',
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
    theme: 'autodirect',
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
    theme: 'codesys',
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
    theme: 'gxworks',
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
    theme: 'controlexpert',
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
  plcsim: {
    theme: 'plcsim',
    name: 'PLCSIM (neutral dark)',
    vendor: 'no vendor styling',
    accent: '#4ea1ff',
    mnemonics: 'rockwell',
    modeNames: { PROGRAM: 'PROGRAM', RUN: 'RUN', FAULT: 'FAULT' },
    t: {
      download: 'Download', run: 'Run', stop: 'Stop',
      organizer: 'Project', program: 'Program',
      routine: 'Routine', routines: 'Routines',
      tag: 'Tag', tags: 'Tag Database',
      rung: 'Rung', task: 'Main Task', io: 'I/O Configuration',
      verify: 'Compile', monitor: 'Watch',
    },
  },
  codesys: {
    theme: 'codesys',
    name: 'CODESYS Development System V3',
    vendor: 'CODESYS Group',
    accent: '#e2001a',
    mnemonics: 'iec',
    modeNames: { PROGRAM: 'STOP', RUN: 'RUN', FAULT: 'EXCEPTION' },
    t: {
      download: 'Login + Download', run: 'Start', stop: 'Stop',
      organizer: 'Devices', program: 'Application',
      routine: 'POU', routines: 'POUs',
      tag: 'Variable', tags: 'GVL (Global Variable List)',
      rung: 'Network', task: 'Task Configuration · MainTask', io: 'I/O Mapping',
      verify: 'Build', monitor: 'Watch',
    },
  },
  ecockpit: {
    theme: 'codesys',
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

// Every profile knows its own key, so applyTheme() can tag <body> with it.
for (const [id, profile] of Object.entries(IDES)) profile.id = id;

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

/** Theme (CSS variables + chrome/rung switches) for an IDE profile. */
export const getTheme = (ide) => THEMES[ide.theme] || THEMES.plcsim;

/** Apply an IDE's theme to the document. */
export function applyTheme(ide) {
  const theme = getTheme(ide);
  const root = document.documentElement;
  for (const [k, v] of Object.entries(THEMES.plcsim.vars)) root.style.setProperty(k, v);
  for (const [k, v] of Object.entries(theme.vars)) root.style.setProperty(k, v);
  root.style.setProperty('--acc', ide.accent);
  root.style.setProperty('--status-fg', theme.statusFg || 'var(--dim)');
  document.body.dataset.chrome = theme.chrome;
  document.body.dataset.rung = theme.rung;
  document.body.dataset.ide = ide.id || '';
  return theme;
}

/** Display mnemonic for an instruction in the active IDE mode. */
export function mnemonic(ide, op) {
  return MNEMONICS[ide.mnemonics]?.[op] || op;
}

/** Look up a term, falling back to the Rockwell vocabulary. */
export function term(ide, key) {
  return ide.t[key] ?? IDES.studio5000.t[key] ?? key;
}

export const IDE_LIST = Object.entries(IDES).map(([id, i]) => ({ id, ...i }));
