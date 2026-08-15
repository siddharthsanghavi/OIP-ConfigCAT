// UI shell: project organiser, palette drag & drop, ladder/ST editors,
// tag database, I/O simulator, online monitoring.

import { DEVICES, getDevice, ioPoints } from './devices.js';
import { TagDB, ELEMENTARY, FB_TYPES, isFbType, formatTime } from './types.js';
import { INSTRUCTIONS, paletteGroups, requiredFbType } from './instructions.js';
import { makeElement, makeBranch, makeRung, locate, removeNode, seedIds, insertAt } from './ladder.js';
import { renderRung } from './render.js';
import { Controller, MODE, fmtBytes } from './runtime.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// ---------------------------------------------------------------- project --
function sampleProject(deviceId = 'l83e') {
  const device = getDevice(deviceId);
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
  if (ai[0]) link('Tank_Level_Raw', 'INT', ai[0], 'Level transmitter, raw counts');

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

  const ld = { name: 'MainRoutine', lang: 'LD', rungs: [r1, r2, r3, r4, r5, r6] };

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

  return {
    name: 'Conveyor_Demo',
    device,
    tags,
    routines: [ld, st],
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
let dragPayload = null;       // {op} from palette, or {moveId}

// ------------------------------------------------------------------- init --
function boot() {
  const sel = $('#deviceSelect');
  for (const d of DEVICES) {
    const o = document.createElement('option');
    o.value = d.id;
    o.textContent = `${d.name}  ·  ${d.kind}`;
    sel.appendChild(o);
  }
  sel.value = project.device.id;
  sel.addEventListener('change', () => switchDevice(sel.value));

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
  renderAll();
  setInterval(refreshOnline, 100);
}

const routine = () => project.routines.find((r) => r.name === currentRoutine) || project.routines[0];

function renderAll() {
  renderTree(); renderPalette(); renderTabs(); renderEditor();
  renderTags(); renderIo(); renderProps(); renderStatus();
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
  add(`${project.device.vendor} — ${project.device.kind}`, '');
  add('Tasks / MainTask', 'head');
  for (const r of project.routines) {
    const main = r.name === project.mainRoutine ? ' ★' : '';
    add(`📄 ${r.name}${main}<span class="lang">${r.lang}</span>`, '', () => {
      currentRoutine = r.name; selected = null; renderAll();
    }, r.name === currentRoutine);
  }
  add('Controller Tags', 'head');
  add(`🏷 ${project.tags.list().length} tags`, '');
  add('I/O Configuration', 'head');
  for (const m of project.device.modules) {
    add(`⬛ [${m.slot}] ${m.catalog} <span class="lang">${m.type} ×${m.points}</span>`, '');
  }
}

// ---------------------------------------------------------------- palette --
function renderPalette() {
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
      d.textContent = it.op;
      d.title = it.title;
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

// ------------------------------------------------------------------- tabs --
function renderTabs() {
  const host = $('#editorTabs');
  host.innerHTML = '';
  for (const r of project.routines) {
    const t = document.createElement('div');
    t.className = `tab${r.name === currentRoutine ? ' sel' : ''}`;
    t.textContent = `${r.name} · ${r.lang}`;
    t.addEventListener('click', () => { currentRoutine = r.name; selected = null; renderAll(); });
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
  $('#stHost').classList.toggle('hidden', r.lang !== 'ST');
  if (r.lang === 'LD') renderLadder();
  else { $('#stCode').value = r.code || ''; $('#stErrors').innerHTML = ''; }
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
    num.className = 'num'; num.textContent = String(idx).padStart(3, '0');
    const cmt = document.createElement('input');
    cmt.value = rung.comment || '';
    cmt.placeholder = 'rung comment…';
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
  if (r.lang !== 'LD' || !selected) return;
  for (const rung of r.rungs) if (removeNode(rung, selected.id)) break;
  selected = null; ctrl.compiled = null;
  renderLadder(); renderProps();
}

// ------------------------------------------------------------------ props --
function renderProps() {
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
  title.textContent = `${selected.op} — ${def.title}`;
  host.appendChild(title);

  const list = document.createElement('datalist');
  list.id = 'tagList';
  for (const t of project.tags.list()) {
    list.appendChild(Object.assign(document.createElement('option'), { value: t.name }));
    if (isFbType(t.type)) {
      for (const m of Object.keys(FB_TYPES[t.type].members)) {
        list.appendChild(Object.assign(document.createElement('option'), { value: `${t.name}.${m}` }));
      }
    }
  }
  host.appendChild(list);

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
  // whole rung — but never while the user is mid-drag.
  if (ctrl.mode === MODE.RUN && routine().lang === 'LD' && !dragPayload) renderLadder();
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
  m.textContent = ctrl.mode;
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
  selected = null;
  $('#taskPeriod').value = project.taskPeriodMs;
  $('#deviceSelect').value = id;
  renderAll();
  toast(`Controller set to ${project.device.name}`);
}

function newRoutine() {
  const name = prompt('Routine name', `Routine_${project.routines.length + 1}`);
  if (!name) return;
  if (project.routines.some((r) => r.name === name)) { toast('Name already used', 'err'); return; }
  const lang = confirm('OK = Ladder Diagram (LD)\nCancel = Structured Text (ST)') ? 'LD' : 'ST';
  project.routines.push(lang === 'LD'
    ? { name, lang, rungs: [makeRung()] }
    : { name, lang, code: '(* Structured Text *)\n' });
  currentRoutine = name;
  ctrl.compiled = null;
  renderAll();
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
    ctrl = new Controller(project, onCtrlEvent);
    currentRoutine = project.routines[0]?.name;
    selected = null;
    $('#deviceSelect').value = project.device.id;
    $('#taskPeriod').value = project.taskPeriodMs;
    renderAll();
    toast(`Loaded ${project.name}`, 'ok');
  } catch (err) {
    toast(`Load failed: ${err.message}`, 'err');
  }
  e.target.value = '';
}

// ------------------------------------------------------------------ toast --
function toast(msg, kind = '') {
  const d = document.createElement('div');
  d.className = `toast ${kind}`;
  d.textContent = msg;
  $('#toast').appendChild(d);
  setTimeout(() => d.remove(), 3600);
}

boot();
