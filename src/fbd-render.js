// FBD canvas rendering: blocks, pins, wires, and the mouse interactions that
// make it an editor (drag to move, click output pin -> click input pin to wire).

import { FBD_BLOCKS, insOf, outsOf, blockWidth, blockHeight, inPinPos, outPinPos } from './fbd.js';

const SVG = 'http://www.w3.org/2000/svg';
const el = (n, a = {}) => {
  const e = document.createElementNS(SVG, n);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, v);
  return e;
};

const fmt = (v) => {
  if (v === undefined || v === null) return '';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  return String(v);
};

/**
 * ctx = {
 *   power:Map('blockId#pin' -> value), online, selectedId, linkFrom,
 *   onSelect, onMove, onPinClick, onBackground, onDropBlock
 * }
 */
export function renderFbd(routine, ctx, width = 900, height = 560) {
  const w = Math.max(width, ...routine.blocks.map((b) => b.x + blockWidth(b) + 60), 600);
  const h = Math.max(height, ...routine.blocks.map((b) => b.y + blockHeight(b) + 60), 400);
  const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, class: 'fbd' });

  // grid
  const defs = el('defs');
  const pat = el('pattern', { id: 'grid', width: 20, height: 20, patternUnits: 'userSpaceOnUse' });
  pat.appendChild(el('path', { d: 'M 20 0 L 0 0 0 20', fill: 'none', stroke: 'var(--grid)', 'stroke-width': 1 }));
  defs.appendChild(pat);
  svg.appendChild(defs);
  svg.appendChild(el('rect', { x: 0, y: 0, width: w, height: h, fill: 'url(#grid)' }));

  const byId = new Map(routine.blocks.map((b) => [b.id, b]));

  // ---- wires first, so blocks sit on top ----
  for (const b of routine.blocks) {
    for (const pin of insOf(b)) {
      const wire = b.ins[pin];
      if (!wire?.src) continue;
      const src = byId.get(wire.src.b);
      if (!src) continue;
      const a = outPinPos(src, wire.src.p);
      const z = inPinPos(b, pin);
      const dx = Math.max(24, Math.abs(z.x - a.x) / 2);
      const hot = ctx.online && truthy(ctx.power?.get(`${wire.src.b}#${wire.src.p}`));
      const path = el('path', {
        d: `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${z.x - dx} ${z.y}, ${z.x} ${z.y}`,
        class: `fwire${hot ? ' hot' : ''}`,
      });
      path.addEventListener('click', (e) => {
        e.stopPropagation();
        ctx.onCutWire?.(b, pin);
      });
      path.appendChild(el('title')).textContent = `${src.type}.${wire.src.p} → ${b.type}.${pin} (click to disconnect)`;
      svg.appendChild(path);
    }
  }

  for (const b of routine.blocks) drawBlock(svg, b, ctx);

  // pending link preview anchor
  if (ctx.linkFrom) {
    const src = byId.get(ctx.linkFrom.b);
    if (src) {
      const a = outPinPos(src, ctx.linkFrom.p);
      svg.appendChild(el('circle', { cx: a.x, cy: a.y, r: 6, class: 'pin-armed' }));
    }
  }

  svg.addEventListener('click', () => ctx.onBackground?.());
  return svg;
}

function truthy(v) { return typeof v === 'boolean' ? v : Number(v) > 0; }

function drawBlock(svg, b, ctx) {
  const def = FBD_BLOCKS[b.type];
  const w = blockWidth(b), h = blockHeight(b);
  const g = el('g', { class: 'fblk' });
  g.dataset.blk = b.id;
  if (ctx.selectedId === b.id) g.classList.add('sel');

  const isVar = !!def.tagOperand;
  const label = isVar ? (b.tag || '‹tag›') : b.type;

  if (isVar) {
    const dir = def.tagOperand === 'read' ? 1 : -1;
    // a flag shape, pointing the way the data flows
    const pts = dir === 1
      ? `${b.x},${b.y} ${b.x + w - 10},${b.y} ${b.x + w},${b.y + h / 2} ${b.x + w - 10},${b.y + h} ${b.x},${b.y + h}`
      : `${b.x + 10},${b.y} ${b.x + w},${b.y} ${b.x + w},${b.y + h} ${b.x + 10},${b.y + h} ${b.x},${b.y + h / 2}`;
    g.appendChild(el('polygon', { points: pts, class: 'fbox' }));
  } else {
    g.appendChild(el('rect', { x: b.x, y: b.y, width: w, height: h, rx: 4, class: 'fbox' }));
    g.appendChild(el('line', { x1: b.x, y1: b.y + 20, x2: b.x + w, y2: b.y + 20, class: 'fsep' }));
  }

  const t = el('text', { x: b.x + w / 2, y: b.y + (isVar ? h / 2 + 4 : 14), class: 'ftitle' });
  t.textContent = label;
  g.appendChild(t);
  if (!isVar && b.tag) {
    const it = el('text', { x: b.x + w / 2, y: b.y - 5, class: 'finst' });
    it.textContent = b.tag;
    g.appendChild(it);
  }

  // ---- pins ----
  insOf(b).forEach((pin, i) => {
    const p = inPinPos(b, pin);
    const wire = b.ins[pin];
    const live = ctx.online ? ctx.power?.get(`${b.id}#${pin}`) : undefined;
    g.appendChild(stub(p.x - 12, p.y, p.x, p.y, ctx.online && truthy(live)));
    if (wire?.inv) g.appendChild(el('circle', { cx: p.x - 4, cy: p.y, r: 3.5, class: 'finv' }));
    if (!isVar) {
      const lt = el('text', { x: b.x + 5, y: p.y + 3.5, class: 'fpin', 'text-anchor': 'start' });
      lt.textContent = pin;
      g.appendChild(lt);
    }
    // unwired inputs show their literal to the left
    if (!wire?.src && String(wire?.lit ?? '') !== '') {
      const vt = el('text', { x: p.x - 16, y: p.y + 3.5, class: 'flit', 'text-anchor': 'end' });
      vt.textContent = wire.lit;
      g.appendChild(vt);
    }
    const hit = el('circle', { cx: p.x, cy: p.y, r: 7, class: 'fpin-hit' });
    hit.addEventListener('click', (e) => { e.stopPropagation(); ctx.onPinClick?.(b, pin, 'in'); });
    hit.appendChild(el('title')).textContent = `input ${pin}`;
    g.appendChild(hit);
  });

  outsOf(b).forEach((pin) => {
    const p = outPinPos(b, pin);
    const live = ctx.online ? ctx.power?.get(`${b.id}#${pin}`) : undefined;
    g.appendChild(stub(p.x, p.y, p.x + 12, p.y, ctx.online && truthy(live)));
    if (!isVar) {
      const lt = el('text', { x: b.x + w - 5, y: p.y + 3.5, class: 'fpin', 'text-anchor': 'end' });
      lt.textContent = pin;
      g.appendChild(lt);
    }
    if (ctx.online && live !== undefined) {
      const vt = el('text', { x: p.x + 16, y: p.y - 4, class: 'fval', 'text-anchor': 'start' });
      vt.textContent = fmt(live);
      g.appendChild(vt);
    }
    const hit = el('circle', { cx: p.x, cy: p.y, r: 7, class: 'fpin-hit' });
    hit.addEventListener('click', (e) => { e.stopPropagation(); ctx.onPinClick?.(b, pin, 'out'); });
    hit.appendChild(el('title')).textContent = `output ${pin} — click, then click an input to wire`;
    g.appendChild(hit);
  });

  // ---- drag to move ----
  const body = el('rect', { x: b.x, y: b.y, width: w, height: isVar ? h : 20, class: 'fdrag' });
  body.addEventListener('mousedown', (e) => {
    e.preventDefault(); e.stopPropagation();
    ctx.onSelect?.(b);
    // Capture the mapping once: the canvas is re-rendered during the drag, so
    // we must not depend on the live element still being in the document.
    const frame = svgFrame(svg);
    const start = framePoint(frame, e);
    const ox = b.x - start.x, oy = b.y - start.y;
    const move = (ev) => {
      const p = framePoint(frame, ev);
      ctx.onMove?.(b, Math.max(0, Math.round((p.x + ox) / 10) * 10), Math.max(0, Math.round((p.y + oy) / 10) * 10));
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      ctx.onMoveEnd?.();
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
  body.addEventListener('click', (e) => { e.stopPropagation(); ctx.onSelect?.(b); });
  g.appendChild(body);

  const tip = el('title');
  tip.textContent = `${b.type} — ${def.title}`;
  g.appendChild(tip);
  svg.appendChild(g);
}

function stub(x1, y1, x2, y2, hot) {
  return el('line', { x1, y1, x2, y2, class: `fwire${hot ? ' hot' : ''}` });
}

/** Snapshot of the client-pixels -> user-units mapping for one SVG element. */
function svgFrame(svg) {
  const r = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  return {
    left: r.left, top: r.top,
    sx: (vb.width || r.width) / (r.width || 1),
    sy: (vb.height || r.height) / (r.height || 1),
  };
}

const framePoint = (f, evt) => ({ x: (evt.clientX - f.left) * f.sx, y: (evt.clientY - f.top) * f.sy });

export function svgPoint(svg, evt) {
  return framePoint(svgFrame(svg), evt);
}
