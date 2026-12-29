// PLCSIM EtherCAT edition.
//
// Reuses the whole simulator (tag database, LD / FBD / SFC / ST editors, scan
// engine) but replaces the fixed I/O rack with a real EtherCAT process image
// built from a bus configuration — either the built-in example or a JSON export
// from an external configurator.

import {
  buildSampleProject, installProject, getProject, getController, refreshAll, toast,
} from '../app.js';
import {
  buildProcessImage, networkToDevice, frameStats, dcDelays, hex, pdoAddress,
  ESM_STATES, canTransition, emptyNetwork,
} from './model.js';
import {
  importNetwork, EXAMPLE_CONFIG, setConfigCatCatalog, setPartOverrides, catalogSize,
} from './import.js';
import {
  extractCatalogFromHtml, loadStoredCatalog, storeCatalog,
  loadOverrides, saveOverride, inferPart,
} from './parts.js';

// Where channel counts come from, in order of preference:
//   1. a catalogue read from the configurator's built HTML (kept in localStorage)
//   2. the generated map shipped in this repo
//   3. failing both, the part number itself (see parts.js)
let catalogSource = 'part-number inference only';
const stored = loadStoredCatalog();
if (stored?.parts && Object.keys(stored.parts).length) {
  setConfigCatCatalog(stored.parts);
  catalogSource = stored.source || 'saved catalogue';
} else {
  try {
    const res = await fetch(new URL('./configcat-catalog.json', import.meta.url));
    if (res.ok) {
      setConfigCatCatalog(await res.json());
      catalogSource = 'bundled map';
    }
  } catch { /* file:// or absent — inference still covers Beckhoff part numbers */ }
}
setPartOverrides(loadOverrides());

const $ = (s) => document.querySelector(s);

let network = null;
let image = null;
let esmState = 'INIT';          // master state machine
let selectedSlave = null;
let lastReport = null;
let lastRaw = null;             // last imported document, for re-resolution

// --------------------------------------------------------------- lifecycle --
function boot() {
  $('#ecatImport').addEventListener('click', () => $('#ecatFile').click());
  $('#ecatFile').addEventListener('change', onFile);
  $('#ecatExample').addEventListener('click', () => loadNetwork(importNetwork(EXAMPLE_CONFIG)));
  $('#ecatExportSchema').addEventListener('click', downloadSchemaExample);
  $('#ecatCatalog').addEventListener('click', () => $('#ecatCatalogFile').click());
  $('#ecatCatalogFile').addEventListener('change', onCatalogFile);
  for (const s of ESM_STATES) {
    const b = document.createElement('button');
    b.dataset.state = s;
    b.textContent = s;
    b.addEventListener('click', () => requestState(s));
    $('#esmButtons').appendChild(b);
  }
  loadNetwork(importNetwork(EXAMPLE_CONFIG));
  renderCatalogState();
  setInterval(renderLive, 200);
}

async function onFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    lastRaw = JSON.parse(text);
    loadNetwork(importNetwork(lastRaw));
    toast(`Imported ${file.name}`, 'ok');
  } catch (err) {
    toast(`Import failed: ${err.message}`, 'err');
    $('#ecatReport').innerHTML = `<div class="e">${escapeHtml(err.message)}</div>`;
  }
  e.target.value = '';
}

/** Adopt a normalised network: rebuild the process image, device and project. */
function loadNetwork({ network: net, report }) {
  network = net;
  lastReport = report;
  image = buildProcessImage(network);
  const device = networkToDevice(network, image);

  const previous = getProject?.();
  const keepLogic = previous && previous.__ecat && confirmKeep();
  const project = buildSampleProject(device);
  project.name = network.name || 'EtherCAT_Project';
  project.__ecat = true;
  if (keepLogic) {
    // keep the user's routines, rebuild only the I/O-linked tags
    project.routines = previous.routines;
    project.mainRoutine = previous.mainRoutine;
  }
  installProject(project);
  esmState = 'INIT';
  applyEsm();
  selectedSlave = null;
  renderAll();
}

function confirmKeep() {
  return window.confirm(
    'Re-importing rebuilds the I/O tree.\n\n'
    + 'OK = keep your existing routines (tag names may no longer match)\n'
    + 'Cancel = start from the demo project for this network',
  );
}

/**
 * Read the catalogue straight out of the configurator's built single-file HTML.
 * The Vite bundle keeps object keys, so catalogue records survive minification.
 * This keeps PLCSIM in step with whatever build of the configurator you have,
 * without changing either project.
 */
async function onCatalogFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parts = extractCatalogFromHtml(text);
    const withIo = Object.values(parts).filter((x) => x.io && x.ch).length;
    if (!withIo) throw new Error('no catalogue records found in that file');
    setConfigCatCatalog(parts);
    storeCatalog(parts, file.name);
    catalogSource = file.name;
    renderCatalogState();
    toast(`Catalogue loaded: ${Object.keys(parts).length} parts, ${withIo} with process data`, 'ok');
    if (lastRaw) reResolve('Re-resolved against the new catalogue');
  } catch (err) {
    toast(`Could not read that catalogue: ${err.message}`, 'err');
  }
  e.target.value = '';
}

function renderCatalogState() {
  const n = catalogSize();
  $('#ecatCatalogState').textContent = n
    ? `catalogue: ${n} parts (${catalogSource})`
    : 'catalogue: none — resolving from part numbers';
}

/** Rebuild the process image after the resolution rules changed. */
function reResolve(message) {
  const keep = selectedSlave;
  const prevConfirm = window.confirm;
  window.confirm = () => true;                 // keep the user's routines
  try {
    loadNetwork(importNetwork(lastRaw || EXAMPLE_CONFIG));
  } finally {
    window.confirm = prevConfirm;
  }
  selectedSlave = keep;
  renderAll();
  if (message) toast(message, 'ok');
}

// ------------------------------------------------------------- ESM control --
function requestState(target) {
  if (target === esmState) return;
  if (!canTransition(esmState, target)) {
    toast(`Illegal transition ${esmState} → ${target}`, 'err');
    return;
  }
  esmState = target;
  applyEsm();
  toast(`Master → ${target}`);
  renderEsm();
}

/** Map the EtherCAT state onto what the controller is allowed to do. */
function applyEsm() {
  const ctrl = getController();
  if (!ctrl) return;
  // OP: inputs and outputs exchanged. SAFEOP: inputs only, outputs held safe.
  // PREOP/INIT: no process data at all.
  ctrl.outputsEnabled = esmState === 'OP';
  ctrl.inputsEnabled = esmState === 'OP' || esmState === 'SAFEOP';
  if (esmState !== 'OP') {
    for (const k of ctrl.io.outputs.keys()) {
      ctrl.io.outputs.set(k, typeof ctrl.io.outputs.get(k) === 'boolean' ? false : 0);
    }
  }
  if (esmState === 'INIT' || esmState === 'PREOP') {
    if (ctrl.mode === 'RUN') ctrl.stop();
  }
}

// ------------------------------------------------------------------ render --
function renderAll() {
  renderTopology();
  renderEsm();
  renderSlaveDetail();
  renderReport();
  renderStats();
}

function renderTopology() {
  const host = $('#ecatTopology');
  host.innerHTML = '';
  if (!network) return;
  for (const s of network.slaves) {
    const ins = image.inputs.filter((v) => v.slave === s.position).length;
    const outs = image.outputs.filter((v) => v.slave === s.position).length;
    const el = document.createElement('div');
    el.className = `ecat-slave${selectedSlave === s.position ? ' sel' : ''}${ins + outs ? '' : ' passive'}`;
    el.dataset.pos = s.position;
    el.innerHTML = `
      <div class="pos">${s.position}</div>
      <div class="nm">${escapeHtml(s.name)}</div>
      <div class="pd">${ins ? `${ins} in` : ''}${ins && outs ? ' · ' : ''}${outs ? `${outs} out` : ''}${ins + outs ? '' : 'no PDOs'}</div>`;
    el.title = `${s.name}\nvendor ${hex(s.vendorId, 8)}  product ${hex(s.productCode, 8)}`;
    el.addEventListener('click', () => { selectedSlave = s.position; renderAll(); });
    host.appendChild(el);
  }
}

function renderEsm() {
  for (const b of $('#esmButtons').children) {
    b.classList.toggle('active', b.dataset.state === esmState);
    b.disabled = b.dataset.state !== esmState && !canTransition(esmState, b.dataset.state);
  }
  const badge = $('#esmState');
  badge.textContent = esmState;
  badge.className = `esm ${esmState.toLowerCase()}`;
  $('#esmHint').textContent = {
    INIT: 'No process data. Mailbox not running.',
    PREOP: 'Mailbox only — no cyclic process data.',
    SAFEOP: 'Inputs are exchanged; outputs are held in their safe state.',
    OP: 'Inputs and outputs exchanged every cycle.',
  }[esmState];
}

function renderSlaveDetail() {
  const host = $('#ecatSlave');
  if (selectedSlave === null || !network) {
    host.innerHTML = '<p class="hint">Select a slave in the topology to see its PDO mapping.</p>';
    return;
  }
  const s = network.slaves.find((x) => x.position === selectedSlave);
  if (!s) { host.innerHTML = '<p class="hint">Slave no longer present.</p>'; return; }

  const vars = [...image.inputs, ...image.outputs].filter((v) => v.slave === s.position);
  const rows = vars.map((v) => `
    <tr>
      <td>${v.dir === 'in' ? 'TxPDO' : 'RxPDO'}</td>
      <td>${hex(v.index)}:${String(v.subindex).padStart(2, '0')}</td>
      <td>${escapeHtml(v.name)}</td>
      <td>${v.bitLength}</td>
      <td>${v.type}</td>
      <td class="mono">${pdoAddress(v)}</td>
    </tr>`).join('');

  host.innerHTML = `
    <div class="ecat-head">
      <b>${escapeHtml(s.name)}</b> — position ${s.position}${s.alias ? `, alias ${s.alias}` : ''}<br>
      <span class="dim">vendor ${hex(s.vendorId, 8)} · product ${hex(s.productCode, 8)} · rev ${hex(s.revision, 8)}</span>
    </div>
    ${vars.length ? `<table><thead><tr><th>PDO</th><th>Object</th><th>Name</th><th>Bits</th><th>Type</th><th>Address</th></tr></thead>
      <tbody>${rows}</tbody></table>` : '<p class="hint">This slave contributes no process data.</p>'}
    <div id="ecatOverride"></div>`;
  renderOverrideEditor(s);
}

/**
 * Manual channel override: the last resort when neither a catalogue nor the
 * part number can say what a device does — and the first resort for a device
 * whose real mapping you have in front of you from TwinCAT.
 */
function renderOverrideEditor(slave) {
  const host = $('#ecatOverride');
  if (!host) return;
  const overrides = loadOverrides();
  const current = overrides[slave.name];
  const guess = inferPart(slave.name);
  const originText = {
    override: 'your override',
    catalog: 'catalogue',
    'catalog-base': 'catalogue (base part number)',
    inferred: `read from the part number${guess?.confidence === 'low' ? ' — low confidence' : ''}`,
    unknown: 'not resolved',
  }[slave.origin] || slave.origin || 'unknown';

  const io = current?.io ?? guess?.io ?? '';
  const ch = current?.ch ?? guess?.ch ?? 0;

  host.innerHTML = `
    <div class="ecat-override">
      <div class="dim">process data: <b>${originText}</b></div>
      <label>direction
        <select id="ovIo">
          <option value="">none (passive)</option>
          <option value="di">DI — digital in</option>
          <option value="do">DO — digital out</option>
          <option value="ai">AI — analog in</option>
          <option value="ao">AO — analog out</option>
        </select>
      </label>
      <label>channels <input id="ovCh" type="number" min="0" max="64" value="${ch}" /></label>
      <div class="ov-actions">
        <button id="ovApply">Apply to ${escapeHtml(slave.name)}</button>
        ${current ? '<button id="ovClear">Clear override</button>' : ''}
      </div>
    </div>`;
  $('#ovIo').value = io;
  $('#ovApply').addEventListener('click', () => {
    const spec = { io: $('#ovIo').value || null, ch: Number($('#ovCh').value) || 0 };
    setPartOverrides(saveOverride(slave.name, spec));
    reResolve(`${slave.name}: ${spec.io ? `${spec.io.toUpperCase()} x ${spec.ch}` : 'passive'}`);
  });
  $('#ovClear')?.addEventListener('click', () => {
    setPartOverrides(saveOverride(slave.name, null));
    reResolve(`Override cleared for ${slave.name}`);
  });
}

function renderReport() {
  const host = $('#ecatReport');
  if (!lastReport) { host.innerHTML = ''; return; }
  const r = lastReport;
  const bits = [`<div class="ok">Imported ${r.slaveCount} slaves, ${r.entryCount} PDO entries${r.source !== 'unknown' ? ` (${escapeHtml(r.source)})` : ''}</div>`];
  for (const w of r.warnings) bits.push(`<div class="e">⚠ ${escapeHtml(w)}</div>`);
  for (const n of r.notes) bits.push(`<div class="dim">· ${escapeHtml(n)}</div>`);
  host.innerHTML = bits.join('');
}

function renderStats() {
  if (!network) return;
  const f = frameStats(network, image);
  const dc = dcDelays(network);
  const last = dc[dc.length - 1];
  $('#ecatStats').innerHTML = `
    <span>cycle <b>${(f.cycleUs / 1000).toFixed(f.cycleUs % 1000 ? 3 : 0)} ms</b></span>
    <span>process image <b>${image.inputBytes} B in / ${image.outputBytes} B out</b></span>
    <span>frame <b>${f.frameBytes} B</b> (${f.frameUs.toFixed(1)} µs on the wire)</span>
    <span>bus load <b>${f.busLoadPct.toFixed(1)} %</b></span>
    <span>expected WKC <b>${f.wkc}</b></span>
    <span>DC ${network.dc ? `on, last slave +<b>${(last ? last.delayNs / 1000 : 0).toFixed(1)} µs</b>` : '<b>off</b>'}</span>`;
}

/** Live values overlaid on the topology while the controller scans. */
function renderLive() {
  const ctrl = getController();
  if (!ctrl || !network) return;
  const running = ctrl.mode === 'RUN';
  $('#ecatLive').textContent = running
    ? `scanning — ${ctrl.scanCount} cycles, ${ctrl.scanMs.toFixed(3)} ms`
    : 'idle';
  for (const el of $('#ecatTopology').children) {
    const pos = Number(el.dataset.pos);
    const active = running && esmState === 'OP';
    el.classList.toggle('live', active && [...image.inputs, ...image.outputs].some((v) => v.slave === pos));
  }
}

// ------------------------------------------------------------------ helpers --
function downloadSchemaExample() {
  const blob = new Blob([JSON.stringify(EXAMPLE_CONFIG, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ethercat-config.example.json';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Example configuration downloaded');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export { loadNetwork, network, emptyNetwork };

boot();
refreshAll();
