// UI shell: project organiser, palette drag & drop, the LD / FBD / SFC / ST
// editors, tag database, I/O simulator, IDE skinning and online monitoring.

import { getDevice, ioPoints, devicesByIde } from './devices.js';
import { TagDB, ELEMENTARY, FB_TYPES, isFbType, formatTime } from './types.js';
import { INSTRUCTIONS, paletteGroups, requiredFbType } from './instructions.js';
import { makeElement, makeBranch, makeRung, locate, removeNode, seedIds, insertAt } from './ladder.js';
import { renderRung } from './render.js';
import { Controller, MODE, fmtBytes } from './runtime.js';
import { IDE_LIST, getIde, term, mnemonic, applyTheme, getTheme } from './ides.js';
import {
  FBD_BLOCKS, makeBlock, deleteBlock, connect, insOf, addInput, seedFbdIds,
} from './fbd.js';
import { renderFbd, svgPoint } from './fbd-render.js';
import {
  makeStep, makeTransition, makeSfcRoutine, stepById, deleteStep,
  activeStep, QUALIFIERS, seedSfcIds,
} from './sfc.js';
import { renderSfc } from './sfc-render.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// ---------------------------------------------------------------- project --
function sampleProject(deviceId = 'cx5140') {
  const device = typeof deviceId === 'object' && deviceId ? deviceId : getDevice(deviceId);
  const tags = new TagDB();
  const pts = ioPoints(device);
  const di = pts.filter((p) => p.mod.type === 'DI');
  const dq = pts.filter((p) => p.mod.type === 'DO');
  const ai = pts.filter((p) => p.mod.type === 'AI');

  const link = (name, type, p, comment) =>
    tags.add(name, type, { address: p.address, dir: p.dir, comment });

  link('Start_PB', 'BOOL', di[0], 'Start pushbutton (NO)');
  link('Stop_PB', 'BOOL', di[1], 'Stop pushbutton (NC field wiring)');
  link('E_Stop_OK', 'BOOL', di[2], 'E-stop string healthy');
  link('Part_Present', 'BOOL', di[3], 'Photo-eye at station 1');
  link('Motor_Run', 'BOOL', dq[0], 'Conveyor motor contactor');
  link('Run_Lamp', 'BOOL', dq[1], 'Running indicator');
  link('Fault_Lamp', 'BOOL', dq[2], 'Fault indicator');
  // Nano controllers (CLICK C0-00DD1, BRX DM1-10ER) have no analog module at
  // all, so the level transmitter falls back to a memory tag — the ST routine
  // references it either way and must still compile and run.
  if (ai[0]) link('Tank_Level_Raw', 'INT', ai[0], 'Level transmitter, raw counts');
  else tags.add('Tank_Level_Raw', 'INT', { comment: 'Level transmitter (no analog input on this controller)' });

  tags.add('Running', 'BOOL', { comment: 'Seal-in / latch bit' });
  tags.add('Start_Delay', 'TON', { comment: 'Warning horn delay before motion' });
  tags.add('Part_Counter', 'CTU', { comment: 'Parts produced this shift' });
  tags.add('Part_OneShot', 'BOOL', { comment: 'One-shot storage for the photo-eye' });
  tags.add('Parts_Target', 'INT', { comment: 'Shift target' }).value = 100;
  tags.add('Tank_Level_Pct', 'REAL', { comment: 'Level in percent' });
  tags.add('Level_High', 'BOOL', { comment: 'Level above 80 %' });

  // --- Ladder: classic seal-in start/stop with a run delay -----------------
  const r1 = makeRung('Seal-in start/stop with E-stop permissive');
  const br = makeBranch();
  br.paths[0] = [el('XIC', ['Start_PB'])];
  br.paths[1] = [el('XIC', ['Running'])];
  r1.elements = [br, el('XIC', ['Stop_PB']), el('XIC', ['E_Stop_OK']), el('OTE', ['Running'])];

  const r2 = makeRung('Warning horn delay, then run the conveyor');
  r2.elements = [el('XIC', ['Running']), el('TON', ['Start_Delay', 'T#2s'])];

  const r3 = makeRung('Motor runs once the delay has elapsed');
  r3.elements = [el('XIC', ['Running']), el('XIC', ['Start_Delay.Q']), el('OTE', ['Motor_Run'])];

  const r4 = makeRung('Run lamp follows the motor');
  r4.elements = [el('XIC', ['Motor_Run']), el('OTE', ['Run_Lamp'])];

  const r5 = makeRung('Count parts on the rising edge of the photo-eye');
  r5.elements = [
    el('XIC', ['Motor_Run']), el('XIC', ['Part_Present']), el('ONS', ['Part_OneShot']),
    el('CTU', ['Part_Counter', 'Parts_Target', 'Stop_PB']),
  ];

  const r6 = makeRung('Fault lamp when the E-stop string opens');
  r6.elements = [el('XIO', ['E_Stop_OK']), el('OTE', ['Fault_Lamp'])];

  // Unconditional subroutine calls — power comes straight off the left rail.
  const r7 = makeRung('Call the FBD, SFC and ST routines every scan');
  r7.elements = [el('JSR', ['Interlocks'])];
  const r8 = makeRung('');
  r8.elements = [el('JSR', ['Sequencer'])];
  const r9 = makeRung('');
  r9.elements = [el('JSR', ['Analog_Scaling'])];

  const ld = { name: 'MainRoutine', lang: 'LD', rungs: [r1, r2, r3, r4, r5, r6, r7, r8, r9] };

  const st = {
    name: 'Analog_Scaling', lang: 'ST',
    code: `(* Scale the level transmitter to engineering units and set an alarm.
   Called every scan from MainRoutine via a JSR, or edit MainRoutine
   to make this the main program. *)

Tank_Level_Pct := INT_TO_REAL(Tank_Level_Raw) * 100.0 / 32767.0;

IF Tank_Level_Pct > 80.0 THEN
    Level_High := TRUE;
ELSIF Tank_Level_Pct < 75.0 THEN
    Level_High := FALSE;   // 5 % hysteresis
END_IF;

CASE TRUNC(Tank_Level_Pct / 25.0) OF
    0:  Fault_Lamp := FALSE;
    1,2: ;                  // normal band, nothing to do
    3:  Fault_Lamp := Level_High;
ELSE
    Fault_Lamp := TRUE;
END_CASE;
`,
  };

  // --- FBD: the same interlock expressed as a network ---------------------
  tags.add('Aux_Permissive', 'BOOL', { comment: 'Result of the FBD interlock network' });
  tags.add('Interlock_Timer', 'TON', { comment: 'FBD debounce timer' });

  const b = (type, x, y, extra = {}) => Object.assign(makeBlock(type, x, y), extra);
  const vRun = b('VAR_IN', 40, 60, { tag: 'Running' });
  const vEs = b('VAR_IN', 40, 130, { tag: 'E_Stop_OK' });
  const and = b('AND', 220, 80);
  const ton = b('TON', 380, 80, { tag: 'Interlock_Timer' });
  const vOut = b('VAR_OUT', 560, 80, { tag: 'Aux_Permissive' });
  and.ins.IN1 = { src: { b: vRun.id, p: 'OUT' }, lit: '', inv: false };
  and.ins.IN2 = { src: { b: vEs.id, p: 'OUT' }, lit: '', inv: false };
  ton.ins.IN = { src: { b: and.id, p: 'OUT' }, lit: '', inv: false };
  ton.ins.PT = { src: null, lit: 'T#500ms', inv: false };
  vOut.ins.IN = { src: { b: ton.id, p: 'Q' }, lit: '', inv: false };
  const fbd = { name: 'Interlocks', lang: 'FBD', blocks: [vRun, vEs, and, ton, vOut] };

  // --- SFC: a three-state machine driving the same conveyor ---------------
  tags.add('Seq_Idle', 'BOOL', { comment: 'Sequencer in Idle' });
  tags.add('Seq_Warn', 'BOOL', { comment: 'Sequencer sounding the horn' });
  tags.add('Seq_Run', 'BOOL', { comment: 'Sequencer running' });
  tags.add('Horn', 'BOOL', { comment: 'Warning horn' });
  tags.add('Seq_Fault_Ack', 'BOOL', { comment: 'Latched by the Idle step on entry' });

  const idle = makeStep('Idle', true);
  idle.actions = [{ q: 'N', target: 'Seq_Idle' }, { q: 'R', target: 'Horn' }];
  const warn = makeStep('Warning');
  warn.actions = [{ q: 'N', target: 'Seq_Warn' }, { q: 'N', target: 'Horn' }];
  const run = makeStep('Running');
  run.actions = [{ q: 'N', target: 'Seq_Run' }, { q: 'S', target: 'Seq_Fault_Ack' }];
  const sfc = {
    name: 'Sequencer', lang: 'SFC',
    steps: [idle, warn, run],
    transitions: [
      makeTransition(idle.id, warn.id, 'Running AND E_Stop_OK'),
      makeTransition(warn.id, run.id, 'Start_Delay.Q'),
      makeTransition(run.id, idle.id, 'NOT Running OR NOT E_Stop_OK'),
    ],
  };

  return {
    name: 'Conveyor_Demo',
    device,
    tags,
    routines: [ld, st, fbd, sfc],
    mainRoutine: 'MainRoutine',
    taskPeriodMs: device.defaultPeriodMs,
  };
}

function el(op, ops) {
  const e = makeElement(op);
  ops.forEach((v, i) => { e.ops[i] = v; });
  return e;
}

// ------------------------------------------------------------------ state --
let project = sampleProject();
let ctrl = new Controller(project, onCtrlEvent);
let currentRoutine = project.routines[0].name;
let selected = null;          // selected ladder node
let selBlock = null;          // selected FBD block
let selSfc = null;            // {kind:'step'|'transition', id}
let linkFrom = null;          // FBD wiring in progress: {b,p}
let dragPayload = null;       // {op} from palette, or {moveId}
let ideOverride = null;       // manual IDE mode, null = follow the device
let ide = getIde(project.device.family);

// ------------------------------------------------------------------- init --
function boot() {
  // Grouped by the tool that programs them, which is how you actually pick one.
  const sel = $('#deviceSelect');
  for (const [family, list] of devicesByIde()) {
    const tool = getIde(family);
    const grp = document.createElement('optgroup');
    grp.label = `${tool.name} — ${tool.vendor}  (${list.length})`;
    for (const d of list) {
      const o = document.createElement('option');
      o.value = d.id;
      o.textContent = `${d.name}  ·  ${d.kind}`;
      grp.appendChild(o);
    }
    sel.appendChild(grp);
  }
  sel.value = project.device.id;
  sel.addEventListener('change', () => switchDevice(sel.value));

  const isel = $('#ideSelect');
  isel.appendChild(Object.assign(document.createElement('option'),
    { value: '', textContent: 'Follow controller' }));
  for (const i of IDE_LIST) {
    isel.appendChild(Object.assign(document.createElement('option'),
      { value: i.id, textContent: `${i.name} · ${i.vendor}` }));
  }
  isel.addEventListener('change', () => {
    ideOverride = isel.value || null;
    applyIde();
    renderAll();
    toast(`IDE mode: ${ide.name}`);
  });

  $('#btnDownload').addEventListener('click', doDownload);
  $('#btnRun').addEventListener('click', () => {
    const r = ctrl.run();
    if (r?.ok) toast('Controller in RUN', 'ok');
  });
  $('#btnStop').addEventListener('click', () => {
    const wasFaulted = ctrl.mode === MODE.FAULT;
    if (wasFaulted) ctrl.clearFault();   // Stop doubles as the fault reset
    ctrl.stop();
    renderLadder();
    toast(wasFaulted ? 'Fault cleared — controller in PROGRAM' : 'Controller in PROGRAM');
  });
  $('#btnScanOnce').addEventListener('click', () => {
    if (ctrl.mode === MODE.RUN) ctrl.stop();
    ctrl.scan(project.taskPeriodMs);
    refreshOnline(); renderLadder();
  });
  $('#taskPeriod').addEventListener('change', (e) => {
    project.taskPeriodMs = Math.max(1, +e.target.value || 10);
    if (ctrl.mode === MODE.RUN) ctrl.run();
  });
  $('#btnNewRoutine').addEventListener('click', newRoutine);
  $('#btnSave').addEventListener('click', saveProject);
  $('#btnLoad').addEventListener('click', () => $('#fileInput').click());
  $('#fileInput').addEventListener('change', loadProject);
  $('#btnAddTag').addEventListener('click', addTagRow);
  $('#palSearch').addEventListener('input', renderPalette);
  $('#stCode').addEventListener('input', (e) => {
    routine().code = e.target.value;
    ctrl.compiled = null;
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Delete' && selected && document.activeElement === document.body) {
      deleteSelected();
    }
  });

  $('#taskPeriod').value = project.taskPeriodMs;
  applyIde();
  renderAll();
  setInterval(refreshOnline, 100);
}

const routine = () => project.routines.find((r) => r.name === currentRoutine) || project.routines[0];

function renderAll() {
  renderTree(); renderPalette(); renderTabs(); renderEditor();
  renderTags(); renderIo(); renderProps(); renderStatus();
}

/** Re-skin the shell for the active engineering tool. */
function applyIde() {
  ide = getIde(ideOverride || project.device.family);
  applyTheme(ide);
  $('#btnDownload').textContent = term(ide, 'download');
  $('#btnRun').textContent = term(ide, 'run');
  $('#btnStop').textContent = term(ide, 'stop');
  $('#btnNewRoutine').textContent = `+ ${term(ide, 'routine')}`;
  $('#hOrganizer').textContent = term(ide, 'organizer');
  $('#hTags').textContent = term(ide, 'tags');
  $('#hProps').textContent = 'Properties';
  $('#ideSelect').value = ideOverride || '';
  document.title = `PLCSIM — ${ide.name}`;
}

// ------------------------------------------------------------------- tree --
function renderTree() {
  const host = $('#projectTree');
  host.innerHTML = '';
  const add = (label, cls, onClick, sel) => {
    const d = document.createElement('div');
    d.className = `tree-node ${cls}${sel ? ' sel' : ''}`;
    d.innerHTML = label;
    if (onClick) d.addEventListener('click', onClick);
    host.appendChild(d);
    return d;
  };
  add(`📁 ${project.name}`, 'head');
  add(`${ide.name} · ${project.device.vendor} ${project.device.kind}`, '');
  add(`${term(ide, 'task')} — ${term(ide, 'program')}`, 'head');
  for (const r of project.routines) {
    const main = r.name === project.mainRoutine ? ' ★' : '';
    add(`📄 ${r.name}${main}<span class="lang">${r.lang}</span>`, '', () => {
      currentRoutine = r.name; clearSelection(); renderAll();
    }, r.name === currentRoutine);
  }
  add(term(ide, 'tags'), 'head');
  add(`🏷 ${project.tags.list().length} ${term(ide, 'tag').toLowerCase()}s`, '');
  add(term(ide, 'io'), 'head');
  for (const m of project.device.modules) {
    add(`⬛ [${m.slot}] ${m.catalog} <span class="lang">${m.type} ×${m.points}</span>`, '');
  }
}

// ---------------------------------------------------------------- palette --
function renderPalette() {
  const lang = routine()?.lang;
  $('#hPalette').textContent = { LD: 'Instruction Palette', FBD: 'Block Palette', SFC: 'Chart Elements', ST: 'Language Reference' }[lang] || 'Palette';
  if (lang === 'FBD') return renderFbdPalette();
  if (lang === 'SFC') return renderSfcPalette();
  if (lang === 'ST') return renderStPalette();

  const host = $('#palette');
  const q = $('#palSearch').value.trim().toUpperCase();
  host.innerHTML = '';
  for (const [cat, items] of paletteGroups()) {
    const shown = items.filter((i) => !q || i.op.includes(q) || i.title.toUpperCase().includes(q));
    if (!shown.length) continue;
    const h = document.createElement('div');
    h.className = 'pal-group'; h.textContent = cat;
    host.appendChild(h);
    for (const it of shown) {
      const d = document.createElement('div');
      d.className = 'pal-item';
      d.textContent = mnemonic(ide, it.op);
      d.title = `${it.op} — ${it.title}`;
      d.draggable = true;
      d.addEventListener('dragstart', (e) => {
        dragPayload = { op: it.op };
        e.dataTransfer.effectAllowed = 'copy';
        e.dataTransfer.setData('text/plain', it.op);
      });
      d.addEventListener('dblclick', () => appendToLastRung(it.op));
      host.appendChild(d);
    }
  }
  // branch tool
  const h = document.createElement('div');
  h.className = 'pal-group'; h.textContent = 'Structure';
  host.appendChild(h);
  const b = document.createElement('div');
  b.className = 'pal-item';
  b.textContent = 'BRANCH';
  b.title = 'Parallel branch (OR)';
  b.draggable = true;
  b.addEventListener('dragstart', (e) => {
    dragPayload = { branch: true };
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('text/plain', 'BRANCH');
  });
  host.appendChild(b);
}

function palGroup(host, label) {
  const h = document.createElement('div');
  h.className = 'pal-group'; h.textContent = label;
  host.appendChild(h);
}

function palItem(host, label, title, onDragStart, onDblClick) {
  const d = document.createElement('div');
  d.className = 'pal-item';
  d.textContent = label;
  d.title = title;
  if (onDragStart) {
    d.draggable = true;
    d.addEventListener('dragstart', (e) => {
      onDragStart();
      e.dataTransfer.effectAllowed = 'copy';
      e.dataTransfer.setData('text/plain', label);
    });
  }
  if (onDblClick) d.addEventListener('dblclick', onDblClick);
  host.appendChild(d);
  return d;
}

function renderFbdPalette() {
  const host = $('#palette');
  const q = $('#palSearch').value.trim().toUpperCase();
  host.innerHTML = '';
  const groups = new Map();
  for (const [type, def] of Object.entries(FBD_BLOCKS)) {
    if (q && !type.includes(q) && !def.title.toUpperCase().includes(q)) continue;
    if (!groups.has(def.cat)) groups.set(def.cat, []);
    groups.get(def.cat).push([type, def]);
  }
  for (const [cat, items] of groups) {
    palGroup(host, cat);
    for (const [type, def] of items) {
      palItem(host, type, `${type} — ${def.title}`,
        () => { dragPayload = { fbdBlock: type }; },
        () => addFbdBlock(type, 60, 60));
    }
  }
}

function renderSfcPalette() {
  const host = $('#palette');
  host.innerHTML = '';
  palGroup(host, 'Chart');
  palItem(host, 'STEP', 'Add a step to the chart', null, null)
    .addEventListener('click', () => addSfcStep());
  palItem(host, 'TRANSITION', 'Add a transition from the selected step', null, null)
    .addEventListener('click', () => addSfcTransition());
  palGroup(host, 'Action qualifiers');
  const desc = {
    N: 'non-stored — TRUE while the step is active',
    S: 'set — latched TRUE on entry',
    R: 'reset — forced FALSE on entry',
    P: 'pulse — TRUE for one scan on entry',
    C: 'call — run a routine while active',
  };
  for (const q of QUALIFIERS) palItem(host, q, desc[q], null, null);
  const p = document.createElement('p');
  p.className = 'hint';
  p.textContent = 'Click a step or transition in the chart to edit it in Properties.';
  host.appendChild(p);
}

function renderStPalette() {
  const host = $('#palette');
  host.innerHTML = '';
  const snippets = {
    'Control flow': [
      ['IF', 'IF cond THEN\n    \nEND_IF;'],
      ['CASE', 'CASE sel OF\n    0: ;\n    1,2: ;\nELSE\n    ;\nEND_CASE;'],
      ['FOR', 'FOR i := 0 TO 10 BY 1 DO\n    \nEND_FOR;'],
      ['WHILE', 'WHILE cond DO\n    \nEND_WHILE;'],
      ['REPEAT', 'REPEAT\n    \nUNTIL cond END_REPEAT;'],
    ],
    'Function blocks': [
      ['TON', 'Timer(IN := cond, PT := T#1s);'],
      ['CTU', 'Counter(CU := pulse, R := reset, PV := 10);'],
      ['R_TRIG', 'Edge(CLK := signal);'],
    ],
    Functions: [['LIMIT', 'LIMIT(0, value, 100)'], ['SEL', 'SEL(g, a, b)'],
      ['SCALE', 'raw * 100.0 / 32767.0'], ['ABS', 'ABS(value)']],
  };
  for (const [cat, items] of Object.entries(snippets)) {
    palGroup(host, cat);
    for (const [label, code] of items) {
      palItem(host, label, code, null, null).addEventListener('click', () => insertSt(code));
    }
  }
}

function insertSt(code) {
  const ta = $('#stCode');
  const at = ta.selectionStart ?? ta.value.length;
  ta.value = ta.value.slice(0, at) + code + ta.value.slice(at);
  ta.focus();
  ta.selectionStart = ta.selectionEnd = at + code.length;
  routine().code = ta.value;
  ctrl.compiled = null;
}

// ------------------------------------------------------------------- tabs --
function renderTabs() {
  const host = $('#editorTabs');
  host.innerHTML = '';
  for (const r of project.routines) {
    const t = document.createElement('div');
    t.className = `tab${r.name === currentRoutine ? ' sel' : ''}`;
    t.textContent = `${r.name} · ${r.lang}`;
    t.addEventListener('click', () => { currentRoutine = r.name; clearSelection(); renderAll(); });
    t.addEventListener('dblclick', () => {
      const n = prompt('Routine name', r.name);
      if (!n) return;
      if (project.mainRoutine === r.name) project.mainRoutine = n;
      r.name = n; currentRoutine = n; ctrl.compiled = null; renderAll();
    });
    host.appendChild(t);
  }
}

function renderEditor() {
  const r = routine();
  $('#ladderHost').classList.toggle('hidden', r.lang !== 'LD');
  $('#fbdHost').classList.toggle('hidden', r.lang !== 'FBD');
  $('#sfcHost').classList.toggle('hidden', r.lang !== 'SFC');
  $('#stHost').classList.toggle('hidden', r.lang !== 'ST');
  if (r.lang === 'LD') renderLadder();
  else if (r.lang === 'FBD') renderFbdEditor();
  else if (r.lang === 'SFC') renderSfcEditor();
  else $('#stCode').value = r.code || '';
}

// -------------------------------------------------------------------- FBD --
function renderFbdEditor() {
  const r = routine();
  const host = $('#fbdHost');
  const scroll = { t: host.scrollTop, l: host.scrollLeft };
  host.innerHTML = '';

  const bar = document.createElement('div');
  bar.id = 'fbdHint';
  bar.append(
    document.createTextNode(linkFrom
      ? 'Wiring: click an input pin to complete the connection…'
      : 'Drag blocks from the palette · drag a block header to move · click an output pin then an input pin to wire · click a wire to cut it'),
  );
  if (linkFrom) bar.appendChild(btn('cancel', () => { linkFrom = null; renderFbdEditor(); }));
  host.appendChild(bar);

  const ctx = {
    power: ctrl.power,
    online: ctrl.power.size > 0,
    selectedId: selBlock?.id,
    linkFrom,
    onSelect: (b) => { selBlock = b; selected = null; renderProps(); markSelection(); },
    onMove: (b, x, y) => { b.x = x; b.y = y; renderFbdEditor(); },
    onMoveEnd: () => { ctrl.compiled = null; },
    onCutWire: (b, pin) => { b.ins[pin].src = null; ctrl.compiled = null; renderFbdEditor(); },
    onBackground: () => { if (!linkFrom) { selBlock = null; renderProps(); markSelection(); } },
    onPinClick: (b, pin, dir) => {
      if (dir === 'out') { linkFrom = { b: b.id, p: pin }; renderFbdEditor(); return; }
      if (linkFrom) {
        if (linkFrom.b === b.id) { toast('A block cannot feed its own input directly', 'err'); }
        else connect(r, linkFrom, { b: b.id, p: pin });
        linkFrom = null; ctrl.compiled = null; renderFbdEditor();
      } else { selBlock = b; renderProps(); markSelection(); }
    },
  };

  const svg = renderFbd(r, ctx, host.clientWidth - 20, host.clientHeight - 40);
  svg.addEventListener('dragover', (e) => { if (dragPayload?.fbdBlock) e.preventDefault(); });
  svg.addEventListener('drop', (e) => {
    if (!dragPayload?.fbdBlock) return;
    e.preventDefault();
    const p = svgPoint(svg, e);
    addFbdBlock(dragPayload.fbdBlock, p.x, p.y);
    dragPayload = null;
  });
  host.appendChild(svg);
  host.scrollTop = scroll.t; host.scrollLeft = scroll.l;
}

function addFbdBlock(type, x, y) {
  const r = routine();
  if (r.lang !== 'FBD') { toast('Open an FBD routine first', 'err'); return; }
  const b = makeBlock(type, x, y);
  const def = FBD_BLOCKS[type];
  if (def.fb) {
    let n = 1, name;
    do { name = `${type}_${n++}`; } while (project.tags.has(name));
    project.tags.add(name, def.fb, { comment: `auto-created for FBD ${type}` });
    b.tag = name;
    if (b.ins.PT) b.ins.PT.lit = 'T#1s';
    if (b.ins.PV) b.ins.PV.lit = '10';
  }
  for (const p of insOf(b)) if (b.ins[p].lit === '' && !b.ins[p].src) b.ins[p].lit = def.bool ? 'FALSE' : '0';
  r.blocks.push(b);
  selBlock = b;
  ctrl.compiled = null;
  renderFbdEditor(); renderProps(); renderTags();
}

// -------------------------------------------------------------------- SFC --
function renderSfcEditor() {
  const r = routine();
  const host = $('#sfcHost');
  const scroll = host.scrollTop;
  host.innerHTML = '';

  const bar = document.createElement('div');
  bar.id = 'sfcHint';
  bar.append(
    btn('+ Step', () => addSfcStep()),
    btn('+ Transition', () => addSfcTransition()),
    document.createTextNode('Click a step or transition to edit it. Exactly one step is active at a time.'),
  );
  host.appendChild(bar);

  const ctx = {
    online: ctrl.power.size > 0,
    activeStep: activeStep(ctrl.state, r.name),
    power: ctrl.power,
    selected: selSfc,
    onSelect: (s) => { selSfc = s; selected = null; selBlock = null; renderSfcEditor(); renderProps(); },
  };
  host.appendChild(renderSfc(r, ctx, host.clientWidth - 20));
  host.scrollTop = scroll;
}

function addSfcStep() {
  const r = routine();
  if (r.lang !== 'SFC') { toast('Open an SFC routine first', 'err'); return; }
  let n = r.steps.length + 1, name;
  do { name = `Step_${n++}`; } while (r.steps.some((s) => s.name === name));
  const s = makeStep(name, r.steps.length === 0);
  r.steps.push(s);
  selSfc = { kind: 'step', id: s.id };
  ctrl.compiled = null;
  renderSfcEditor(); renderProps();
}

function addSfcTransition() {
  const r = routine();
  if (r.lang !== 'SFC') { toast('Open an SFC routine first', 'err'); return; }
  const from = selSfc?.kind === 'step' ? stepById(r, selSfc.id) : r.steps[r.steps.length - 1];
  if (!from) { toast('Add a step first', 'err'); return; }
  const to = r.steps.find((s) => s.id !== from.id) || from;
  const t = makeTransition(from.id, to.id, 'FALSE');
  r.transitions.push(t);
  selSfc = { kind: 'transition', id: t.id };
  ctrl.compiled = null;
  renderSfcEditor(); renderProps();
}

// ----------------------------------------------------------------- ladder --
function renderLadder() {
  const r = routine();
  if (r.lang !== 'LD') return;
  const host = $('#ladderHost');
  const scroll = host.scrollTop;
  host.innerHTML = '';

  r.rungs.forEach((rung, idx) => {
    const wrap = document.createElement('div');
    wrap.className = 'rung';

    const head = document.createElement('div');
    head.className = 'rung-head';
    const num = document.createElement('span');
    num.className = 'num';
    // Vendors number and title their rungs differently, and it is the first
    // thing you notice when you open somebody else's program.
    const rungStyle = getTheme(ide).rung;
    num.textContent = rungStyle === 'network'
      ? `${term(ide, 'rung')} ${idx + 1}:`
      : rungStyle === 'melsec'
        ? `${term(ide, 'rung')} ${idx}`
        : String(idx).padStart(3, '0');
    const cmt = document.createElement('input');
    cmt.value = rung.comment || '';
    cmt.placeholder = `${term(ide, 'rung').toLowerCase()} comment…`;
    cmt.addEventListener('change', () => { rung.comment = cmt.value; });
    const acts = document.createElement('div');
    acts.className = 'rung-actions';
    acts.append(
      btn('+ rung', () => { r.rungs.splice(idx + 1, 0, makeRung()); ctrl.compiled = null; renderLadder(); }),
      btn('branch', () => { rung.elements.push(makeBranch()); ctrl.compiled = null; renderLadder(); }),
      btn('▲', () => moveRung(idx, -1)),
      btn('▼', () => moveRung(idx, 1)),
      btn('✕', () => { r.rungs.splice(idx, 1); ctrl.compiled = null; renderLadder(); }),
    );
    head.append(num, cmt, acts);
    wrap.appendChild(head);

    const ctx = {
      power: ctrl.power,
      online: ctrl.power.size > 0,
      label: (op) => mnemonic(ide, op),
      selectedId: selected?.id,
      dropZones: [],
      onSelect: (n) => { selected = n; renderLadder(); renderProps(); },
      onEdit: (n) => { selected = n; renderProps(); $('#props input')?.focus(); },
      onAddPath: (n) => { n.paths.push([]); ctrl.compiled = null; renderLadder(); },
    };
    const svg = renderRung(rung, ctx, host.clientWidth - 60);
    wireDrops(svg, ctx, rung);
    svg.addEventListener('click', () => { selected = null; renderLadder(); renderProps(); });
    wrap.appendChild(svg);
    if (ctrl.fault?.elementId && locate(rung, ctrl.fault.elementId)) wrap.style.borderColor = 'var(--err)';
    host.appendChild(wrap);
  });

  const bar = document.createElement('div');
  bar.id = 'addRungBar';
  bar.appendChild(btn('+ Add rung', () => { r.rungs.push(makeRung()); ctrl.compiled = null; renderLadder(); }));
  host.appendChild(bar);
  host.scrollTop = scroll;
}

function moveRung(idx, dir) {
  const r = routine();
  const j = idx + dir;
  if (j < 0 || j >= r.rungs.length) return;
  const [x] = r.rungs.splice(idx, 1);
  r.rungs.splice(j, 0, x);
  ctrl.compiled = null;
  renderLadder();
}

function btn(label, fn) {
  const b = document.createElement('button');
  b.className = 'mini'; b.textContent = label;
  b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  return b;
}

/** Attach drag & drop behaviour to the drop zones a render pass produced. */
function wireDrops(svg, ctx, rung) {
  for (const z of ctx.dropZones) {
    z.node.addEventListener('dragover', (e) => {
      if (!dragPayload) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = dragPayload.moveId ? 'move' : 'copy';
      z.node.classList.add('over');
    });
    z.node.addEventListener('dragleave', () => z.node.classList.remove('over'));
    z.node.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation();
      z.node.classList.remove('over');
      if (!dragPayload) return;
      let node;
      if (dragPayload.moveId) {
        const loc = locate(rung, dragPayload.moveId);
        if (!loc) { dragPayload = null; return; }
        node = loc.list[loc.index];
        const sameList = loc.list === z.list;
        loc.list.splice(loc.index, 1);
        const index = sameList && loc.index < z.index ? z.index - 1 : z.index;
        insertAt(z.list, index, node);
      } else if (dragPayload.branch) {
        node = makeBranch();
        insertAt(z.list, z.index, node);
      } else {
        node = makeElement(dragPayload.op);
        prefillOperands(node);
        insertAt(z.list, z.index, node);
      }
      dragPayload = null;
      selected = node;
      ctrl.compiled = null;
      renderLadder(); renderProps(); renderTags();
    });
  }
  // dragging an existing element out of the rung
  svg.querySelectorAll('g.el').forEach((g) => {
    g.addEventListener('dragstart', (e) => {
      dragPayload = { moveId: g.dataset.el };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', 'move');
    });
  });
}

/** Auto-create the FB instance a timer/counter needs, like the vendor tools do. */
function prefillOperands(node) {
  const fb = requiredFbType(node.op);
  if (!fb) return;
  let n = 1, name;
  do { name = `${node.op}_${n++}`; } while (project.tags.has(name));
  project.tags.add(name, fb, { comment: `auto-created for ${node.op}` });
  node.ops[0] = name;
  const def = INSTRUCTIONS[node.op];
  if (def.ops[1]?.name === 'PT') node.ops[1] = 'T#1s';
  if (def.ops[1]?.name === 'PV') node.ops[1] = '10';
}

function appendToLastRung(op) {
  const r = routine();
  if (r.lang !== 'LD') { toast('Switch to a ladder routine first', 'err'); return; }
  if (!r.rungs.length) r.rungs.push(makeRung());
  const node = makeElement(op);
  prefillOperands(node);
  r.rungs[r.rungs.length - 1].elements.push(node);
  selected = node; ctrl.compiled = null;
  renderLadder(); renderProps(); renderTags();
}

function deleteSelected() {
  const r = routine();
  if (r.lang === 'LD') {
    if (!selected) return;
    for (const rung of r.rungs) if (removeNode(rung, selected.id)) break;
    selected = null; ctrl.compiled = null;
    renderLadder(); renderProps();
  } else if (r.lang === 'FBD') {
    if (!selBlock) return;
    deleteBlock(r, selBlock.id);
    selBlock = null; ctrl.compiled = null;
    renderFbdEditor(); renderProps();
  } else if (r.lang === 'SFC') {
    if (!selSfc) return;
    if (selSfc.kind === 'step') deleteStep(r, selSfc.id);
    else r.transitions = r.transitions.filter((t) => t.id !== selSfc.id);
    selSfc = null; ctrl.compiled = null;
    renderSfcEditor(); renderProps();
  }
}

// ------------------------------------------------------------------ props --
function clearSelection() { selected = null; selBlock = null; selSfc = null; linkFrom = null; }

function markSelection() {
  for (const g of $$('#fbdHost g.fblk')) g.classList.toggle('sel', g.dataset.blk === selBlock?.id);
}

/** Datalist of every tag (and function-block member) for operand fields. */
function tagDatalist(host, id = 'tagList') {
  const list = document.createElement('datalist');
  list.id = id;
  for (const t of project.tags.list()) {
    list.appendChild(Object.assign(document.createElement('option'), { value: t.name }));
    if (isFbType(t.type)) {
      for (const m of Object.keys(FB_TYPES[t.type].members)) {
        list.appendChild(Object.assign(document.createElement('option'), { value: `${t.name}.${m}` }));
      }
    }
  }
  host.appendChild(list);
  return id;
}

function propField(host, label, value, onChange, listId) {
  const lab = document.createElement('label');
  lab.textContent = label;
  const inp = document.createElement('input');
  inp.value = value ?? '';
  if (listId) inp.setAttribute('list', listId);
  inp.addEventListener('change', () => onChange(inp.value.trim()));
  host.append(lab, inp);
  return inp;
}

function renderProps() {
  const r = routine();
  if (r.lang === 'FBD') return renderFbdProps();
  if (r.lang === 'SFC') return renderSfcProps();

  const host = $('#props');
  host.innerHTML = '';
  if (!selected) { host.innerHTML = '<p class="hint">Select a ladder element.</p>'; return; }
  if (selected.type === 'branch') {
    host.innerHTML = '<div class="op-title">BRANCH</div><p class="hint">Parallel paths are OR-ed. Click the circle at the bottom-left of the branch to add another path.</p>';
    host.appendChild(btn('Delete branch', deleteSelected));
    return;
  }
  const def = INSTRUCTIONS[selected.op];
  const title = document.createElement('div');
  title.className = 'op-title';
  const alias = mnemonic(ide, selected.op);
  title.textContent = alias === selected.op
    ? `${selected.op} — ${def.title}`
    : `${alias}  (${selected.op}) — ${def.title}`;
  host.appendChild(title);

  tagDatalist(host);

  def.ops.forEach((spec, i) => {
    const lab = document.createElement('label');
    lab.textContent = `${spec.name} (${spec.role === 'tag' ? (spec.types?.join('/') || 'tag') : 'tag or literal'})`;
    const inp = document.createElement('input');
    inp.value = selected.ops[i] ?? '';
    inp.setAttribute('list', 'tagList');
    inp.addEventListener('change', () => {
      selected.ops[i] = inp.value.trim();
      ctrl.compiled = null;
      renderLadder();
    });
    host.append(lab, inp);
  });

  const val = document.createElement('p');
  val.className = 'hint';
  val.style.padding = '8px 0 0';
  const live = selected.ops.map((o, i) => {
    const v = project.tags.read(o);
    if (v === undefined || typeof v === 'object') return null;
    return `${o} = ${fmtVal(project.tags.typeOf(o), v)}`;
  }).filter(Boolean).join('   ');
  val.textContent = live || '';
  host.appendChild(val);
  host.appendChild(btn('Delete element', deleteSelected));
}

function renderFbdProps() {
  const host = $('#props');
  host.innerHTML = '';
  if (!selBlock) { host.innerHTML = '<p class="hint">Select a block on the canvas.</p>'; return; }
  const b = selBlock;
  const def = FBD_BLOCKS[b.type];
  const title = document.createElement('div');
  title.className = 'op-title';
  title.textContent = `${b.type} — ${def.title}`;
  host.appendChild(title);
  const listId = tagDatalist(host);

  if (def.tagOperand || def.fb) {
    propField(host, def.fb ? `instance (${def.fb})` : `tag (${def.tagOperand})`, b.tag, (v) => {
      b.tag = v; ctrl.compiled = null; renderFbdEditor(); renderProps();
    }, listId);
  }

  for (const pin of insOf(b)) {
    const w = b.ins[pin];
    const lab = document.createElement('label');
    lab.textContent = w.src ? `${pin} — wired` : `${pin} (tag or literal)`;
    host.appendChild(lab);
    if (w.src) {
      const row = document.createElement('div');
      row.append(btn('disconnect', () => {
        w.src = null; ctrl.compiled = null; renderFbdEditor(); renderProps();
      }));
      host.appendChild(row);
    } else {
      const inp = document.createElement('input');
      inp.value = w.lit ?? '';
      inp.setAttribute('list', listId);
      inp.addEventListener('change', () => {
        w.lit = inp.value.trim(); ctrl.compiled = null; renderFbdEditor();
      });
      host.appendChild(inp);
    }
    const invLab = document.createElement('label');
    invLab.style.display = 'flex';
    invLab.style.gap = '6px';
    invLab.style.textTransform = 'none';
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = !!w.inv; cb.style.width = 'auto';
    cb.addEventListener('change', () => {
      w.inv = cb.checked; ctrl.compiled = null; renderFbdEditor();
    });
    invLab.append(cb, document.createTextNode('negate this input'));
    host.appendChild(invLab);
  }

  const acts = document.createElement('div');
  acts.style.marginTop = '10px';
  if (def.expandable) {
    acts.appendChild(btn('+ input', () => {
      addInput(b); ctrl.compiled = null; renderFbdEditor(); renderProps();
    }));
  }
  acts.appendChild(btn('Delete block', deleteSelected));
  host.appendChild(acts);
}

function renderSfcProps() {
  const host = $('#props');
  host.innerHTML = '';
  const r = routine();
  if (!selSfc) { host.innerHTML = '<p class="hint">Select a step or transition in the chart.</p>'; return; }
  const listId = tagDatalist(host);

  if (selSfc.kind === 'transition') {
    const t = r.transitions.find((x) => x.id === selSfc.id);
    if (!t) { selSfc = null; return renderSfcProps(); }
    const title = document.createElement('div');
    title.className = 'op-title';
    title.textContent = 'Transition';
    host.appendChild(title);

    propField(host, 'condition (ST expression)', t.cond, (v) => {
      t.cond = v; ctrl.compiled = null; renderSfcEditor();
    }, listId);

    for (const [label, key] of [['from step', 'from'], ['to step', 'to']]) {
      const lab = document.createElement('label');
      lab.textContent = label;
      const sel = document.createElement('select');
      for (const s of r.steps) {
        sel.appendChild(Object.assign(document.createElement('option'), { value: s.id, textContent: s.name }));
      }
      sel.value = t[key];
      sel.addEventListener('change', () => { t[key] = sel.value; ctrl.compiled = null; renderSfcEditor(); });
      host.append(lab, sel);
    }
    host.appendChild(btn('Delete transition', deleteSelected));
    return;
  }

  const s = stepById(r, selSfc.id);
  if (!s) { selSfc = null; return renderSfcProps(); }
  const title = document.createElement('div');
  title.className = 'op-title';
  title.textContent = `Step — ${s.name}${s.initial ? ' (initial)' : ''}`;
  host.appendChild(title);

  propField(host, 'name', s.name, (v) => {
    if (v) { s.name = v; ctrl.compiled = null; renderSfcEditor(); renderProps(); }
  });

  const initLab = document.createElement('label');
  initLab.style.display = 'flex'; initLab.style.gap = '6px'; initLab.style.textTransform = 'none';
  const cb = document.createElement('input');
  cb.type = 'checkbox'; cb.checked = !!s.initial; cb.style.width = 'auto';
  cb.addEventListener('change', () => {
    for (const o of r.steps) o.initial = false;
    s.initial = cb.checked;
    ctrl.compiled = null; renderSfcEditor(); renderProps();
  });
  initLab.append(cb, document.createTextNode('initial step'));
  host.appendChild(initLab);

  const aLab = document.createElement('label');
  aLab.textContent = 'actions';
  host.appendChild(aLab);
  s.actions.forEach((a, i) => {
    const row = document.createElement('div');
    row.style.display = 'flex'; row.style.gap = '4px'; row.style.marginBottom = '3px';
    const q = document.createElement('select');
    q.style.width = '58px';
    for (const x of QUALIFIERS) {
      q.appendChild(Object.assign(document.createElement('option'), { value: x, textContent: x }));
    }
    q.value = a.q;
    q.addEventListener('change', () => { a.q = q.value; ctrl.compiled = null; renderSfcEditor(); renderProps(); });
    const tgt = document.createElement('input');
    tgt.value = a.target || '';
    tgt.setAttribute('list', a.q === 'C' ? 'routineList' : listId);
    tgt.addEventListener('change', () => { a.target = tgt.value.trim(); ctrl.compiled = null; renderSfcEditor(); });
    const del = btn('✕', () => {
      s.actions.splice(i, 1); ctrl.compiled = null; renderSfcEditor(); renderProps();
    });
    row.append(q, tgt, del);
    host.appendChild(row);
  });

  const rlist = document.createElement('datalist');
  rlist.id = 'routineList';
  for (const x of project.routines) {
    rlist.appendChild(Object.assign(document.createElement('option'), { value: x.name }));
  }
  host.appendChild(rlist);

  const acts = document.createElement('div');
  acts.style.marginTop = '8px';
  acts.append(
    btn('+ action', () => {
      s.actions.push({ q: 'N', target: '' }); ctrl.compiled = null; renderSfcEditor(); renderProps();
    }),
    btn('+ transition from here', () => addSfcTransition()),
    btn('Delete step', deleteSelected),
  );
  host.appendChild(acts);

  if (ctrl.power.size && activeStep(ctrl.state, r.name) === s.id) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'This step is active.';
    host.appendChild(p);
  }
}

// ------------------------------------------------------------------- tags --
function renderTags() {
  const host = $('#tagTable');
  const tags = project.tags.list();
  const tbl = document.createElement('table');
  tbl.innerHTML = '<thead><tr><th>Tag</th><th>Type</th><th>Address</th><th>Value</th><th></th></tr></thead>';
  const tb = document.createElement('tbody');

  for (const t of tags) {
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    const nin = document.createElement('input');
    nin.value = t.name;
    nin.title = t.comment || '';
    nin.addEventListener('change', () => {
      try { project.tags.rename(t.name, nin.value.trim()); ctrl.compiled = null; renderTags(); }
      catch (err) { toast(err.message, 'err'); nin.value = t.name; }
    });
    tdName.appendChild(nin);

    const tdType = document.createElement('td');
    const sel = document.createElement('select');
    for (const ty of [...ELEMENTARY, ...Object.keys(FB_TYPES)]) {
      sel.appendChild(Object.assign(document.createElement('option'), { value: ty, textContent: ty }));
    }
    sel.value = t.type;
    sel.addEventListener('change', () => {
      project.tags.remove(t.name);
      project.tags.add(t.name, sel.value, t);
      ctrl.compiled = null; renderTags();
    });
    tdType.appendChild(sel);

    const tdAddr = document.createElement('td');
    tdAddr.textContent = t.address || '—';
    tdAddr.style.color = t.address ? 'var(--warn)' : 'var(--dim)';

    const tdVal = document.createElement('td');
    tdVal.className = 'val';
    fillValueCell(tdVal, t);

    const tdDel = document.createElement('td');
    const x = document.createElement('span');
    x.className = 'del'; x.textContent = '✕';
    x.addEventListener('click', () => { project.tags.remove(t.name); ctrl.compiled = null; renderTags(); });
    tdDel.appendChild(x);

    tr.append(tdName, tdType, tdAddr, tdVal, tdDel);
    tb.appendChild(tr);
    tr.dataset.tag = t.name;
  }
  tbl.appendChild(tb);
  host.innerHTML = '';
  host.appendChild(tbl);
}

function fillValueCell(td, t) {
  td.innerHTML = '';
  if (isFbType(t.type)) {
    const members = Object.keys(FB_TYPES[t.type].members)
      .filter((m) => ['Q', 'ET', 'CV', 'Q1'].includes(m))
      .map((m) => `${m}=${fmtVal(FB_TYPES[t.type].members[m], t.value[m])}`);
    td.textContent = members.join(' ');
    td.classList.toggle('true', !!(t.value.Q || t.value.Q1));
    return;
  }
  if (t.type === 'BOOL') {
    td.textContent = t.value ? 'TRUE' : 'FALSE';
    td.classList.toggle('true', !!t.value);
    if (t.dir !== 'out') {
      td.style.cursor = 'pointer';
      td.onclick = () => {
        project.tags.write(t.name, !t.value);
        if (t.dir === 'in' && t.address) ctrl.forceInput(t.address, !!project.tags.read(t.name));
        renderTags(); renderIo();
      };
    }
    return;
  }
  const inp = document.createElement('input');
  inp.value = t.type === 'TIME' ? formatTime(t.value) : t.value;
  inp.addEventListener('change', () => {
    project.tags.write(t.name, t.type === 'TIME' ? inp.value : Number(inp.value));
    if (t.dir === 'in' && t.address) ctrl.forceInput(t.address, project.tags.read(t.name));
    renderTags(); renderIo();
  });
  td.appendChild(inp);
}

function fmtVal(type, v) {
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (type === 'TIME') return formatTime(v);
  if (type === 'REAL') return Number(v).toFixed(2);
  return String(v);
}

function addTagRow() {
  let n = 1, name;
  do { name = `Tag_${n++}`; } while (project.tags.has(name));
  project.tags.add(name, 'BOOL', {});
  ctrl.compiled = null;
  renderTags();
}

// --------------------------------------------------------------------- IO --
function renderIo() {
  const host = $('#ioPanel');
  host.innerHTML = '';
  const byMod = new Map();
  for (const p of ioPoints(project.device)) {
    const key = `${p.mod.slot}:${p.mod.catalog}:${p.mod.type}`;
    if (!byMod.has(key)) byMod.set(key, []);
    byMod.get(key).push(p);
  }
  for (const [key, pts] of byMod) {
    const mod = pts[0].mod;
    const box = document.createElement('div');
    box.className = 'io-mod';
    const h = document.createElement('h3');
    h.textContent = `[${mod.slot}] ${mod.catalog}  ${mod.type}`;
    box.appendChild(h);

    if (!pts[0].analog) {
      const bits = document.createElement('div');
      bits.className = 'io-bits';
      for (const p of pts) {
        const src = p.dir === 'in' ? ctrl.io.inputs : ctrl.io.outputs;
        const on = !!src.get(p.address);
        const d = document.createElement('div');
        d.className = `bit${on ? ' on' : ''}${p.dir === 'out' ? ' out' : ''}`;
        d.textContent = p.index;
        d.title = `${p.address}  (${p.dir === 'in' ? 'input — click to toggle' : 'output'})`;
        d.dataset.addr = p.address;
        if (p.dir === 'in') {
          d.addEventListener('click', () => {
            ctrl.forceInput(p.address, !ctrl.io.inputs.get(p.address));
            if (ctrl.mode !== MODE.RUN) ctrl.readInputs(project.tags);
            renderIo(); renderTags();
          });
        }
        bits.appendChild(d);
      }
      box.appendChild(bits);
    } else {
      for (const p of pts) {
        const row = document.createElement('div');
        row.className = 'an';
        const lbl = document.createElement('span');
        lbl.textContent = `ch${p.index}`;
        const rng = document.createElement('input');
        rng.type = 'range';
        rng.min = mod.min ?? 0; rng.max = mod.max ?? 32767;
        const src = p.dir === 'in' ? ctrl.io.inputs : ctrl.io.outputs;
        rng.value = Number(src.get(p.address)) || 0;
        rng.disabled = p.dir === 'out';
        const out = document.createElement('span');
        out.textContent = rng.value;
        out.style.minWidth = '44px';
        rng.addEventListener('input', () => {
          ctrl.forceInput(p.address, +rng.value);
          out.textContent = rng.value;
          if (ctrl.mode !== MODE.RUN) ctrl.readInputs(project.tags);
          renderTags();
        });
        row.append(lbl, rng, out);
        row.title = p.address;
        box.appendChild(row);
      }
    }
    host.appendChild(box);
    void key;
  }
}

// --------------------------------------------------------- online refresh --
function refreshOnline() {
  if (ctrl.mode !== MODE.RUN && !ctrl.scanCount) return;
  renderStatus();
  // live values in the tag table without rebuilding the DOM
  for (const tr of $$('#tagTable tbody tr')) {
    const t = project.tags.get(tr.dataset.tag);
    if (!t) continue;
    const td = tr.children[3];
    if (td.querySelector('input') === document.activeElement) continue;
    if (t.type === 'BOOL' || isFbType(t.type)) fillValueCell(td, t);
    else {
      const inp = td.querySelector('input');
      if (inp && document.activeElement !== inp) {
        inp.value = t.type === 'TIME' ? formatTime(t.value) : fmtVal(t.type, t.value);
      }
    }
  }
  // I/O bits
  for (const d of $$('#ioPanel .bit')) {
    const addr = d.dataset.addr;
    const on = !!(ctrl.io.inputs.has(addr) ? ctrl.io.inputs.get(addr) : ctrl.io.outputs.get(addr));
    d.classList.toggle('on', on);
  }
  // Power flow lives on the wires as much as on the elements, so redraw the
  // active editor — but never while the user is mid-drag.
  if (ctrl.mode !== MODE.RUN || dragPayload) return;
  const lang = routine().lang;
  if (lang === 'LD') renderLadder();
  else if (lang === 'FBD') renderFbdEditor();
  else if (lang === 'SFC') renderSfcEditor();
}

/** Repaint element power classes only (used when leaving RUN). */
function renderLadderPower() {
  for (const svg of $$('#ladderHost svg')) {
    for (const g of svg.querySelectorAll('g.el')) {
      g.classList.toggle('hot', !!ctrl.power.get(g.dataset.el));
    }
  }
}

function renderStatus() {
  const m = $('#ctrlMode');
  m.textContent = ide.modeNames?.[ctrl.mode] || ctrl.mode;
  m.className = `mode ${ctrl.mode === MODE.RUN ? 'run' : ctrl.mode === MODE.FAULT ? 'fault' : ''}`;
  $('#ctrlDevice').textContent = `${project.device.name}`;
  $('#ctrlScan').textContent = `scan: ${ctrl.scanMs.toFixed(3)} ms / ${project.taskPeriodMs} ms  (#${ctrl.scanCount})`;
  $('#ctrlLoad').textContent = `load: ${ctrl.loadPct.toFixed(1)} %`;
  $('#ctrlMem').textContent = `mem: ${fmtBytes(ctrl.memUsed)} of ${fmtBytes(project.device.memBytes)}`;
  const f = $('#ctrlFault');
  f.classList.toggle('hidden', !ctrl.fault);
  if (ctrl.fault) f.textContent = `⚠ ${ctrl.fault.message}`;
}

// -------------------------------------------------------------- lifecycle --
function doDownload() {
  const r = routine();
  if (r.lang === 'ST') r.code = $('#stCode').value;
  const res = ctrl.download();
  const box = $('#stErrors');
  box.innerHTML = '';
  if (!res.ok) {
    for (const e of res.errors) {
      const d = document.createElement('div');
      d.className = e.warn ? '' : 'e';
      d.textContent = `${e.routine}${e.rung !== undefined ? ` rung ${e.rung}` : ''}${e.line ? ` line ${e.line}` : ''}: ${e.msg}`;
      box.appendChild(d);
    }
    toast(`Download failed — ${res.errors.filter((e) => !e.warn).length} error(s)`, 'err');
  } else {
    const warns = res.errors.filter((e) => e.warn);
    box.innerHTML = `<div class="ok">Compiled OK — ${ctrl.elementCount} elements, ${fmtBytes(ctrl.memUsed)}</div>`;
    for (const w of warns) {
      const d = document.createElement('div');
      d.textContent = `warning: ${w.routine} rung ${w.rung}: ${w.msg}`;
      box.appendChild(d);
    }
    toast('Download complete', 'ok');
  }
  renderStatus(); renderTags();
}

function onCtrlEvent(kind, data) {
  if (kind === 'fault') {
    toast(`Controller fault: ${data.message}`, 'err');
    renderLadder();
  }
  if (kind === 'mode') { renderStatus(); if (data !== MODE.RUN) renderLadderPower(); }
}

function switchDevice(id) {
  const keep = confirm('Switching controllers rebuilds the I/O configuration.\n\nOK = load the demo project for the new controller\nCancel = keep current logic and tags (I/O links may not match)');
  if (keep) {
    project = sampleProject(id);
  } else {
    project.device = getDevice(id);
    project.taskPeriodMs = project.device.defaultPeriodMs;
  }
  ctrl = new Controller(project, onCtrlEvent);
  currentRoutine = project.routines[0].name;
  clearSelection();
  $('#taskPeriod').value = project.taskPeriodMs;
  $('#deviceSelect').value = id;
  applyIde();
  renderAll();
  toast(`${project.device.name} — ${ide.name}`);
}

function newRoutine() {
  const kind = prompt(
    `New ${term(ide, 'routine')} — choose a language:\n\n`
    + '  LD   Ladder Diagram\n  FBD  Function Block Diagram\n  SFC  Sequential Function Chart\n  ST   Structured Text',
    'LD',
  );
  if (!kind) return;
  const lang = kind.trim().toUpperCase();
  if (!['LD', 'FBD', 'SFC', 'ST'].includes(lang)) { toast(`Unknown language "${kind}"`, 'err'); return; }

  const name = prompt(`${term(ide, 'routine')} name`, `${lang}_${project.routines.length + 1}`);
  if (!name) return;
  if (project.routines.some((r) => r.name === name)) { toast('Name already used', 'err'); return; }

  const made = {
    LD:  () => ({ name, lang, rungs: [makeRung()] }),
    FBD: () => ({ name, lang, blocks: [] }),
    SFC: () => makeSfcRoutine(name),
    ST:  () => ({ name, lang, code: '(* Structured Text *)\n' }),
  }[lang]();
  project.routines.push(made);
  currentRoutine = name;
  clearSelection();
  ctrl.compiled = null;
  renderAll();
  toast(`Created ${name} (${lang}) — call it with a JSR from ${project.mainRoutine}`);
}

function saveProject() {
  const r = routine();
  if (r.lang === 'ST') r.code = $('#stCode').value;
  const data = {
    name: project.name,
    device: project.device.id,
    taskPeriodMs: project.taskPeriodMs,
    mainRoutine: project.mainRoutine,
    tags: project.tags.toJSON(),
    routines: project.routines,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${project.name}.plcsim.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Project saved');
}

async function loadProject(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    project = {
      name: data.name || 'Untitled',
      device: getDevice(data.device),
      tags: TagDB.fromJSON(data.tags || []),
      routines: data.routines || [],
      mainRoutine: data.mainRoutine,
      taskPeriodMs: data.taskPeriodMs || 10,
    };
    seedIds(project);
    seedFbdIds(project.routines);
    seedSfcIds(project.routines);
    ctrl = new Controller(project, onCtrlEvent);
    currentRoutine = project.routines[0]?.name;
    clearSelection();
    $('#deviceSelect').value = project.device.id;
    $('#taskPeriod').value = project.taskPeriodMs;
    applyIde();
    renderAll();
    toast(`Loaded ${project.name}`, 'ok');
  } catch (err) {
    toast(`Load failed: ${err.message}`, 'err');
  }
  e.target.value = '';
}

// ------------------------------------------------------------------ toast --
// --------------------------------------------------------------------------
// Public API — used by the EtherCAT edition (src/ecat/app.js), which drives the
// same shell with a project whose device is synthesised from a bus scan.
// --------------------------------------------------------------------------
export function buildSampleProject(deviceOrId) { return sampleProject(deviceOrId); }
export function getProject() { return project; }
export function getController() { return ctrl; }
export function refreshAll() { renderAll(); }

export function installProject(next, { ide: ideId } = {}) {
  project = next;
  ctrl = new Controller(project, onCtrlEvent);
  currentRoutine = project.routines[0]?.name;
  clearSelection();
  if (ideId !== undefined) ideOverride = ideId;
  $('#taskPeriod').value = project.taskPeriodMs;
  applyIde();
  renderAll();
  return { project, ctrl };
}

export { toast };

function toast(msg, kind = '') {
  const d = document.createElement('div');
  d.className = `toast ${kind}`;
  d.textContent = msg;
  $('#toast').appendChild(d);
  setTimeout(() => d.remove(), 3600);
}

boot();
