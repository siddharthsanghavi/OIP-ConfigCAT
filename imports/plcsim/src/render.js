// SVG ladder renderer + drag/drop geometry.
//
// Two passes: measure() computes the size of every node, draw() emits SVG and
// registers drop zones so the palette (and existing elements) can be dropped
// into any series list, including inside branches.

import { INSTRUCTIONS } from './instructions.js';

const GAP = 26;        // horizontal space between elements = drop zone width
const ROW = 54;        // nominal element band height
const PAD_X = 26;      // distance from rail to first drop zone
const CONTACT_W = 62;
const COIL_W = 62;

const SVG = 'http://www.w3.org/2000/svg';
const el = (name, attrs = {}) => {
  const n = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

function opWidth(node) {
  const def = INSTRUCTIONS[node.op];
  if (!def) return 90;
  if (def.kind === 'contact') return CONTACT_W;
  if (def.kind === 'coil') return COIL_W;
  const longest = Math.max(
    node.op.length,
    ...def.ops.map((s, i) => (`${s.name}: ${node.ops[i] || '?'}`).length),
  );
  return Math.max(96, longest * 6.6 + 22);
}

function opHeight(node) {
  const def = INSTRUCTIONS[node.op];
  if (!def || def.kind !== 'box') return ROW;
  return Math.max(ROW, 34 + def.ops.length * 14 + 12);
}

function measureSeries(list) {
  let w = GAP; // leading drop zone
  let h = ROW;
  for (const n of list) {
    const m = measure(n);
    w += m.w + GAP;
    h = Math.max(h, m.h);
  }
  return { w, h };
}

function measure(node) {
  if (node.type === 'branch') {
    const paths = node.paths.map(measureSeries);
    return {
      w: Math.max(60, ...paths.map((p) => p.w)) + 20,
      h: paths.reduce((a, p) => a + p.h, 0),
      paths,
    };
  }
  return { w: opWidth(node), h: opHeight(node) };
}

/**
 * Render a rung into an <svg>.
 * ctx = { power:Map, selectedId, onSelect, dropZones:[] }
 */
export function renderRung(rung, ctx, minWidth = 700) {
  const m = measureSeries(rung.elements);
  const width = Math.max(minWidth, m.w + PAD_X * 2 + 40);
  const height = m.h + 16;
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, height, width: '100%' });
  svg.dataset.rung = rung.id;

  const railL = 14, railR = width - 14;
  // The left rail only carries power when the controller is actually scanning.
  const online = !!ctx.online;
  const live = online && (ctx.power?.get(rung.id) ?? false);
  svg.appendChild(el('line', { x1: railL, y1: 4, x2: railL, y2: height - 4, class: `rail${online ? ' hot' : ''}` }));
  svg.appendChild(el('line', { x1: railR, y1: 4, x2: railR, y2: height - 4, class: `rail${live ? ' hot' : ''}` }));

  drawSeries(svg, rung.elements, railL, 8, m.h, railR, ctx, online);
  return svg;
}

/** Draw a series list occupying [x0..x1] horizontally and a band of `h` at `y`. */
function drawSeries(svg, list, x0, y, h, x1, ctx, powerIn) {
  const cy = y + h / 2;
  let x = x0;
  let power = powerIn;

  const zone = (px, index) => {
    const r = el('rect', { x: px - GAP / 2, y: y + 4, width: GAP, height: h - 8, class: 'drop', rx: 3 });
    ctx.dropZones.push({ node: r, list, index });
    svg.appendChild(r);
  };

  list.forEach((node, i) => {
    const m = measure(node);
    const zx = x + GAP / 2;
    zone(zx, i);
    wire(svg, x, cy, zx + GAP / 2, cy, power);
    x = zx + GAP / 2;

    if (node.type === 'branch') {
      drawBranch(svg, node, x, y, m, ctx, power);
      power = ctx.power?.get(node.id) ?? false;
    } else {
      drawElement(svg, node, x, cy, m, ctx, power);
      const def = INSTRUCTIONS[node.op];
      const out = ctx.power?.get(node.id) ?? false;
      power = def?.output ? power : out;
    }
    x += m.w;
  });

  // trailing drop zone + wire to the right edge
  zone(x + GAP / 2, list.length);
  wire(svg, x, cy, x1, cy, power);
}

function drawBranch(svg, node, x, y, m, ctx, powerIn) {
  const inner = m.w - 20;
  let by = y;
  const xs = x + 10, xe = x + 10 + inner;
  const centers = [];
  node.paths.forEach((path, pi) => {
    const ph = m.paths[pi].h;
    const cy = by + ph / 2;
    centers.push(cy);
    drawSeries(svg, path, xs, by, ph, xe, ctx, powerIn);
    by += ph;
  });
  const top = centers[0], bot = centers[centers.length - 1];
  const hot = powerIn;
  wire(svg, x, top, xs, top, hot);
  svg.appendChild(el('line', { x1: xs, y1: top, x2: xs, y2: bot, class: `wire${hot ? ' hot' : ''}` }));
  const out = ctx.power?.get(node.id) ?? false;
  svg.appendChild(el('line', { x1: xe, y1: top, x2: xe, y2: bot, class: `wire${out ? ' hot' : ''}` }));
  wire(svg, xe, top, x + m.w, top, out);

  // branch handle: click to add another parallel path
  const handle = el('circle', { cx: xs, cy: bot + 0, r: 4, fill: 'var(--bg3)', stroke: 'var(--rail)' });
  handle.style.cursor = 'pointer';
  handle.addEventListener('click', (e) => { e.stopPropagation(); ctx.onAddPath?.(node); });
  handle.appendChild(el('title')).textContent = 'add parallel path';
  svg.appendChild(handle);
}

function wire(svg, x1, y1, x2, y2, hot) {
  if (x2 <= x1) return;
  svg.appendChild(el('line', { x1, y1, x2, y2, class: `wire${hot ? ' hot' : ''}` }));
}

function drawElement(svg, node, x, cy, m, ctx, powerIn) {
  const def = INSTRUCTIONS[node.op];
  // Vendor mnemonic for the label under the element (XIC / NO / LD / STR ...)
  const mn = ctx.label ? ctx.label(node.op) : node.op;
  const g = el('g', { class: 'el' });
  const hot = ctx.power?.get(node.id) ?? false;
  const energised = def?.output ? hot : hot;
  g.classList.toggle('hot', !!energised);
  if (ctx.selectedId === node.id) g.classList.add('sel');
  g.dataset.el = node.id;

  const w = m.w;
  if (!def) {
    g.appendChild(el('rect', { x, y: cy - 16, width: w, height: 32, class: 'box', rx: 3 }));
    text(g, x + w / 2, cy + 4, `? ${node.op}`);
  } else if (def.kind === 'contact') {
    text(g, x + w / 2, cy - 20, node.ops[0] || '?');
    const gapW = 12, mid = x + w / 2;
    wire(svg, x, cy, mid - gapW / 2, cy, powerIn);
    wire(svg, mid + gapW / 2, cy, x + w, cy, hot);
    g.appendChild(el('line', { x1: mid - gapW / 2, y1: cy - 12, x2: mid - gapW / 2, y2: cy + 12, class: 'glyph' }));
    g.appendChild(el('line', { x1: mid + gapW / 2, y1: cy - 12, x2: mid + gapW / 2, y2: cy + 12, class: 'glyph' }));
    if (node.op === 'XIO') {
      g.appendChild(el('line', { x1: mid - 10, y1: cy + 12, x2: mid + 10, y2: cy - 12, class: 'glyph' }));
    }
    if (node.op === 'ONS' || node.op === 'ONF') {
      text(g, mid, cy + 5, node.op === 'ONS' ? 'P' : 'N').classList.add('sub');
    }
    text(g, x + w / 2, cy + 26, mn).classList.add('sub');
  } else if (def.kind === 'coil') {
    text(g, x + w / 2, cy - 20, node.ops[0] || (def.ops.length ? '?' : ''));
    const mid = x + w / 2, r = 13;
    wire(svg, x, cy, mid - r - 2, cy, powerIn);
    wire(svg, mid + r + 2, cy, x + w, cy, powerIn);
    g.appendChild(el('path', { d: `M ${mid - r} ${cy - 13} A ${r} 15 0 0 0 ${mid - r} ${cy + 13}`, class: 'glyph' }));
    g.appendChild(el('path', { d: `M ${mid + r} ${cy - 13} A ${r} 15 0 0 1 ${mid + r} ${cy + 13}`, class: 'glyph' }));
    const inner = { OTL: 'L', OTU: 'U', JMP: 'J', JSR: 'S', RET: 'R' }[node.op];
    if (inner) text(g, mid, cy + 5, inner);
    text(g, x + w / 2, cy + 26, mn).classList.add('sub');
  } else {
    const h = m.h - 12;
    const y = cy - h / 2;
    wire(svg, x - 1, cy, x, cy, powerIn);
    g.appendChild(el('rect', { x, y, width: w, height: h, class: 'box', rx: 4 }));
    g.appendChild(el('line', { x1: x, y1: y + 20, x2: x + w, y2: y + 20, class: 'wire' }));
    text(g, x + w / 2, y + 14, mn);
    def.ops.forEach((spec, i) => {
      const t = text(g, x + w / 2, y + 36 + i * 14, `${spec.name}: ${node.ops[i] || '?'}`);
      t.classList.add('sub');
    });
  }

  const tip = el('title');
  tip.textContent = def ? `${node.op} — ${def.title}` : node.op;
  g.appendChild(tip);

  g.addEventListener('click', (e) => { e.stopPropagation(); ctx.onSelect?.(node); });
  g.addEventListener('dblclick', (e) => { e.stopPropagation(); ctx.onEdit?.(node); });
  g.setAttribute('draggable', 'true');
  svg.appendChild(g);
}

function text(parent, x, y, s) {
  const t = el('text', { x, y });
  t.textContent = s;
  parent.appendChild(t);
  return t;
}
