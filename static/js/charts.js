// Dependency-free SVG charts (work offline): line chart, bar chart, calorie ring, macro bars.
import { esc, num } from './ui.js';

let gid = 0;

function niceStep(x) {
  const exp = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp;
}

function niceScale(min, max, count = 4, zero = false) {
  if (zero) min = Math.min(0, min);
  if (min === max) { min -= Math.abs(min) * 0.1 || 1; max += Math.abs(max) * 0.1 || 1; }
  const pad = (max - min) * 0.08;
  if (!zero) min -= pad;
  max += pad;
  const step = niceStep((max - min) / count);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { lo, hi, ticks };
}

const fmtDate = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

function attachTip(el, svg, items) {
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  el.append(tip);
  const show = (evt) => {
    const rect = svg.getBoundingClientRect();
    const scale = rect.width / svg.viewBox.baseVal.width;
    const x = (evt.clientX - rect.left) / scale;
    let best = null;
    for (const it of items) if (!best || Math.abs(it.cx - x) < Math.abs(best.cx - x)) best = it;
    if (!best) return;
    tip.hidden = false;
    tip.innerHTML = best.html;
    tip.style.left = best.cx * scale + 'px';
    tip.style.top = best.cy * scale + 'px';
  };
  svg.addEventListener('pointermove', show);
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointerleave', () => { tip.hidden = true; });
}

/** points: [{x: ms, y: number}] */
export function lineChart(el, { points, color = 'var(--accent)', fmt = (v) => num(v, 1), unit = '', height = 220, emptyText = 'No data yet' }) {
  el.classList.add('chart');
  if (!points.length) {
    el.innerHTML = `<div class="empty small">${esc(emptyText)}</div>`;
    return;
  }
  const W = Math.max(280, el.clientWidth || 600);
  const H = height, pl = 46, pr = 14, pt = 14, pb = 28;
  let x0 = Math.min(...points.map((p) => p.x));
  let x1 = Math.max(...points.map((p) => p.x));
  if (x0 === x1) { x0 -= 3 * 864e5; x1 += 3 * 864e5; }
  const { lo, hi, ticks } = niceScale(Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.y)));
  const sx = (x) => pl + ((x - x0) / (x1 - x0)) * (W - pl - pr);
  const sy = (y) => pt + (1 - (y - lo) / (hi - lo)) * (H - pt - pb);
  const id = 'g' + ++gid;
  const pts = points.map((p) => [sx(p.x), sy(p.y)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('');
  const area = `${line}L${pts[pts.length - 1][0].toFixed(1)},${H - pb}L${pts[0][0].toFixed(1)},${H - pb}Z`;
  const xTickCount = Math.min(5, Math.max(2, Math.floor(W / 110)));
  const xTicks = Array.from({ length: xTickCount }, (_, i) => x0 + ((x1 - x0) * i) / (xTickCount - 1));

  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart">
    <defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" style="stop-color:${color};stop-opacity:.28"/><stop offset="1" style="stop-color:${color};stop-opacity:0"/>
    </linearGradient></defs>
    ${ticks.map((t) => `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${sy(t)}" y2="${sy(t)}"/>
      <text class="axis" x="${pl - 8}" y="${sy(t) + 4}" text-anchor="end">${esc(fmt(t))}</text>`).join('')}
    ${xTicks.map((t, i) => (i > 0 && fmtDate(t) === fmtDate(xTicks[i - 1]) ? '' // skip repeated dates
      : `<text class="axis" x="${sx(t)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === xTickCount - 1 ? 'end' : 'middle'}">${fmtDate(t)}</text>`)).join('')}
    <path d="${area}" style="fill:url(#${id})"/>
    <path d="${line}" style="fill:none;stroke:${color};stroke-width:2.5;stroke-linejoin:round;stroke-linecap:round"/>
    ${points.length <= 80 ? pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" style="fill:var(--surface);stroke:${color};stroke-width:2"/>`).join('') : ''}
  </svg>`;
  attachTip(el, el.querySelector('svg'), points.map((p, i) => ({
    cx: pts[i][0], cy: pts[i][1],
    html: `<b>${esc(fmt(p.y))}${unit ? ' ' + unit : ''}</b><br><span class="muted">${p.label ? esc(p.label) : fmtDate(p.x)}</span>`,
  })));
}

/** bars: [{label, value, tip}] */
export function barChart(el, { bars, color = 'var(--accent)', fmt = (v) => num(v), unit = '', height = 200, target = null }) {
  el.classList.add('chart');
  if (!bars.length || bars.every((b) => !b.value)) {
    el.innerHTML = '<div class="empty small">No data yet</div>';
    return;
  }
  const W = Math.max(280, el.clientWidth || 600);
  const H = height, pl = 46, pr = 10, pt = 12, pb = 26;
  const { lo, hi, ticks } = niceScale(0, Math.max(...bars.map((b) => b.value), target || 0), 4, true);
  const sy = (y) => pt + (1 - (y - lo) / (hi - lo)) * (H - pt - pb);
  const slot = (W - pl - pr) / bars.length;
  const bw = Math.min(36, slot * 0.6);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart">
    ${ticks.map((t) => `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${sy(t)}" y2="${sy(t)}"/>
      <text class="axis" x="${pl - 8}" y="${sy(t) + 4}" text-anchor="end">${esc(fmt(t))}</text>`).join('')}
    ${bars.map((b, i) => {
      const x = pl + slot * i + (slot - bw) / 2;
      const y = sy(b.value);
      return `<rect x="${x}" y="${y}" width="${bw}" height="${Math.max(0, H - pb - y)}" rx="5" style="fill:${color};opacity:${b.value ? 1 : 0}"/>
        <text class="axis" x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${esc(b.label)}</text>`;
    }).join('')}
    ${target ? `<line x1="${pl}" x2="${W - pr}" y1="${sy(target)}" y2="${sy(target)}" style="stroke:var(--text-2);stroke-dasharray:5 5"/>` : ''}
  </svg>`;
  attachTip(el, el.querySelector('svg'), bars.map((b, i) => ({
    cx: pl + slot * i + slot / 2, cy: sy(b.value),
    html: `<b>${esc(fmt(b.value))}${unit ? ' ' + unit : ''}</b><br><span class="muted">${esc(b.tip || b.label)}</span>`,
  })));
}

/** Calorie ring: eaten vs target. */
export function ring(value, target, sub = 'kcal') {
  const r = 58, c = 2 * Math.PI * r;
  const pct = target > 0 ? Math.min(1, value / target) : 0;
  const over = target > 0 && value > target * 1.02;
  return `<div class="ring">
    <svg viewBox="0 0 136 136"><circle cx="68" cy="68" r="${r}" style="fill:none;stroke:var(--surface-3);stroke-width:12"/>
      <circle cx="68" cy="68" r="${r}" style="fill:none;stroke:${over ? 'var(--red)' : 'var(--accent)'};stroke-width:12;stroke-linecap:round;transition:stroke-dashoffset .5s"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}"/></svg>
    <div class="center"><b class="num">${num(value)}</b><span>of ${num(target)} ${sub}</span></div>
  </div>`;
}

export function macroBars(t, target) {
  const row = (label, v, goal, color) => {
    const pct = goal > 0 ? Math.min(100, (v / goal) * 100) : 0;
    return `<div><div class="bar-label"><span>${label}</span><span class="num"><b>${num(v)}</b> / ${num(goal)} g</span></div>
      <div class="bar ${goal > 0 && v > goal * 1.1 ? 'over' : ''}"><div style="width:${pct}%;background:${color}"></div></div></div>`;
  };
  return `<div class="bars">
    ${row('Protein', t.p, target.p, 'var(--protein)')}
    ${row('Carbs', t.c, target.c, 'var(--carbs)')}
    ${row('Fat', t.f, target.f, 'var(--fat)')}
  </div>`;
}
