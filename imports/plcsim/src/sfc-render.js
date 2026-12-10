// SFC chart rendering.
//
// Steps run down a single column with their action block to the right. One
// outgoing transition is drawn inline; several are drawn as an alternative
// divergence. Any transition whose target is not the next step in the column
// becomes a labelled jump routed through a channel on the right.

import { chartOrder, outgoing, stepById } from './sfc.js';

const SVG = 'http://www.w3.org/2000/svg';
const el = (n, a = {}) => {
  const e = document.createElementNS(SVG, n);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, v);
  return e;
};
const txt = (g, x, y, s, cls) => {
  const t = el('text', { x, y, class: cls || '' });
  t.textContent = s;
  g.appendChild(t);
  return t;
};

const STEP_W = 150, STEP_H = 44, ROW = 132, COL_X = 130;

/**
 * ctx = { activeStep, power:Map, online, selected:{kind,id}, onSelect }
 */
export function renderSfc(routine, ctx, width = 760) {
  const order = chartOrder(routine);
  const rowOf = new Map(order.map((s, i) => [s.id, i]));
  const height = Math.max(300, order.length * ROW + 80);
  const w = Math.max(width, 620);
  const svg = el('svg', { viewBox: `0 0 ${w} ${height}`, width: w, height, class: 'sfc' });

  const arrow = el('marker', {
    id: 'sfcArrow', viewBox: '0 0 10 10', refX: 9, refY: 5,
    markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse',
  });
  arrow.appendChild(el('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: 'var(--rail)' }));
  const defs = el('defs'); defs.appendChild(arrow); svg.appendChild(defs);

  const channelX = COL_X + STEP_W + 250;

  order.forEach((step, row) => {
    const x = COL_X, y = 30 + row * ROW;
    const cx = x + STEP_W / 2;
    const active = ctx.online && ctx.activeStep === step.id;

    // ---- step box ----
    const g = el('g', { class: `sstep${active ? ' active' : ''}${ctx.selected?.id === step.id ? ' sel' : ''}` });
    g.dataset.step = step.id;
    g.appendChild(el('rect', { x, y, width: STEP_W, height: STEP_H, rx: 3, class: 'sbox' }));
    if (step.initial) {
      g.appendChild(el('rect', { x: x + 4, y: y + 4, width: STEP_W - 8, height: STEP_H - 8, rx: 2, class: 'sbox inner' }));
    }
    txt(g, cx, y + 27, step.name, 'sname');
    g.addEventListener('click', (e) => { e.stopPropagation(); ctx.onSelect?.({ kind: 'step', id: step.id }); });
    g.appendChild(el('title')).textContent = step.initial ? 'initial step' : 'step';
    svg.appendChild(g);

    // ---- action block ----
    if (step.actions.length) {
      const ax = x + STEP_W + 26, ah = step.actions.length * 20 + 6;
      const ag = el('g', { class: 'sact' });
      ag.appendChild(el('line', { x1: x + STEP_W, y1: y + STEP_H / 2, x2: ax, y2: y + STEP_H / 2, class: 'swire' }));
      ag.appendChild(el('rect', { x: ax, y: y + STEP_H / 2 - ah / 2, width: 210, height: ah, rx: 3, class: 'sbox' }));
      ag.appendChild(el('line', {
        x1: ax + 26, y1: y + STEP_H / 2 - ah / 2, x2: ax + 26, y2: y + STEP_H / 2 + ah / 2, class: 'sfaint',
      }));
      step.actions.forEach((a, i) => {
        const ay = y + STEP_H / 2 - ah / 2 + 17 + i * 20;
        txt(ag, ax + 13, ay, a.q, 'sq');
        const t = txt(ag, ax + 34, ay, a.target || '‹target›', 'satarget');
        t.setAttribute('text-anchor', 'start');
      });
      ag.addEventListener('click', (e) => { e.stopPropagation(); ctx.onSelect?.({ kind: 'step', id: step.id }); });
      svg.appendChild(ag);
    }

    // ---- transitions ----
    const outs = outgoing(routine, step.id);
    const baseY = y + STEP_H;
    const divY = baseY + 22;
    if (outs.length > 1) {
      // alternative divergence: a single horizontal line, one branch per transition
      const spread = Math.min(150, 420 / outs.length);
      const x0 = cx, x1 = cx + (outs.length - 1) * spread;
      svg.appendChild(el('line', { x1: cx, y1: baseY, x2: cx, y2: divY, class: 'swire' }));
      svg.appendChild(el('line', { x1: x0, y1: divY, x2: x1, y2: divY, class: 'swire' }));
      outs.forEach((t, i) => drawTransition(svg, routine, ctx, t, cx + i * spread, divY, row, rowOf, order, channelX));
    } else if (outs.length === 1) {
      svg.appendChild(el('line', { x1: cx, y1: baseY, x2: cx, y2: divY, class: 'swire' }));
      drawTransition(svg, routine, ctx, outs[0], cx, divY, row, rowOf, order, channelX);
    }
  });

  svg.addEventListener('click', () => ctx.onSelect?.(null));
  return svg;
}

function drawTransition(svg, routine, ctx, t, bx, by, row, rowOf, order, channelX) {
  const enabled = ctx.online && !!ctx.power?.get(t.id);
  const g = el('g', { class: `strans${enabled ? ' hot' : ''}${ctx.selected?.id === t.id ? ' sel' : ''}` });
  g.dataset.trans = t.id;

  const y = by + 18;
  g.appendChild(el('line', { x1: bx, y1: by, x2: bx, y2: y + 8, class: 'swire' }));
  g.appendChild(el('line', { x1: bx - 14, y1: y, x2: bx + 14, y2: y, class: 'sbar' }));
  const label = txt(g, bx + 22, y + 4, t.cond || 'FALSE', 'scond');
  label.setAttribute('text-anchor', 'start');

  const targetRow = rowOf.get(t.to);
  const isNext = targetRow === row + 1;
  const targetY = 30 + targetRow * ROW;
  const targetCx = COL_X + STEP_W / 2;

  if (isNext && bx === targetCx) {
    g.appendChild(el('line', { x1: bx, y1: y + 8, x2: bx, y2: targetY, class: 'swire', 'marker-end': 'url(#sfcArrow)' }));
  } else {
    // routed jump: down, out to the channel, along, then back into the target
    const lane = channelX + (row % 3) * 18;
    const yMid = y + 26;
    const d = `M ${bx} ${y + 8} L ${bx} ${yMid} L ${lane} ${yMid} L ${lane} ${targetY - 16} L ${targetCx} ${targetY - 16} L ${targetCx} ${targetY}`;
    g.appendChild(el('path', { d, class: 'swire jump', fill: 'none', 'marker-end': 'url(#sfcArrow)' }));
    const to = stepById(routine, t.to);
    const jl = txt(g, lane + 6, yMid - 5, `→ ${to ? to.name : '?'}`, 'sjump');
    jl.setAttribute('text-anchor', 'start');
  }

  g.addEventListener('click', (e) => { e.stopPropagation(); ctx.onSelect?.({ kind: 'transition', id: t.id }); });
  g.appendChild(el('title')).textContent = `transition — ${t.cond}`;
  svg.appendChild(g);
  void order;
}
