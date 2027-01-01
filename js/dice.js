// Объёмные кубики на обычном canvas, без библиотек: d4, d6, d8, d10, d12, d20.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const unit = a => mul(a, 1 / (Math.hypot(...a) || 1));
const turn = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
const mmul = (a, b) => a.map(r => [0, 1, 2].map(i => r[0] * b[0][i] + r[1] * b[1][i] + r[2] * b[2][i]));
const spinAbout = ([x, y, z], a) => { const c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [[t * x * x + c, t * x * y - s * z, t * x * z + s * y], [t * x * y + s * z, t * y * y + c, t * y * z - s * x], [t * x * z - s * y, t * y * z + s * x, t * z * z + c]]; };

const PHI = (1 + Math.sqrt(5)) / 2, SIGN = [1, -1];
function points(s) {
  if (s === 4) return [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
  if (s === 6) return SIGN.flatMap(a => SIGN.flatMap(b => SIGN.map(c => [a, b, c])));
  if (s === 8) return SIGN.flatMap(a => [[a, 0, 0], [0, a, 0], [0, 0, a]]);
  if (s === 10) return [...Array.from({ length: 10 }, (_, i) => [Math.cos(i * Math.PI / 5), Math.sin(i * Math.PI / 5), (i % 2 ? 1 : -1) * 0.10557]), [0, 0, 1], [0, 0, -1]];
  if (s === 12) return [...points(6), ...SIGN.flatMap(a => SIGN.flatMap(b => [[0, a / PHI, b * PHI], [a / PHI, b * PHI, 0], [b * PHI, 0, a / PHI]]))];
  return SIGN.flatMap(a => SIGN.flatMap(b => [[0, a, b * PHI], [a, b * PHI, 0], [b * PHI, 0, a]]));
}
/** Грани выпуклого тела: перебираем тройки вершин и собираем точки одной плоскости. */
const solids = new Map();
function solid(sides) {
  const s = [4, 6, 8, 10, 12, 20].includes(sides) ? sides : sides < 6 ? 6 : 20;
  if (solids.has(s)) return solids.get(s);
  const v = points(s).map(p => p), max = Math.max(...v.map(p => Math.hypot(...p))), pts = v.map(p => mul(p, 1 / max)), faces = [], seen = new Set();
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) for (let k = j + 1; k < pts.length; k++) {
    let n = unit(cross(sub(pts[j], pts[i]), sub(pts[k], pts[i])));
    if (!Number.isFinite(n[0]) || Math.hypot(...n) < 0.5) continue;
    let h = dot(n, pts[i]);
    if (h < 0) { n = mul(n, -1); h = -h; }
    if (pts.some(p => dot(n, p) > h + 1e-3)) continue;
    const on = pts.map((p, q) => q).filter(q => Math.abs(dot(n, pts[q]) - h) < 1e-3), key = on.join();
    if (seen.has(key)) continue;
    seen.add(key);
    const c = mul(on.reduce((a, q) => [a[0] + pts[q][0], a[1] + pts[q][1], a[2] + pts[q][2]], [0, 0, 0]), 1 / on.length);
    const far = on.reduce((a, q) => (Math.hypot(...sub(pts[q], c)) > Math.hypot(...sub(pts[a], c)) + 1e-6 ? q : a), on[0]);
    const up = s === 6 ? unit(sub(mul([pts[on[0]][0] + pts[on[1]][0], pts[on[0]][1] + pts[on[1]][1], pts[on[0]][2] + pts[on[1]][2]], 0.5), c)) : unit(sub(pts[far], c));
    const right = cross(up, n);
    on.sort((a, b) => Math.atan2(dot(sub(pts[a], c), up), dot(sub(pts[a], c), right)) - Math.atan2(dot(sub(pts[b], c), up), dot(sub(pts[b], c), right)));
    faces.push({ n, c, up, right, v: on });
  }
  const out = { s, pts, faces, font: { 4: 0.5, 6: 0.86, 8: 0.5, 10: 0.42, 12: 0.5, 20: 0.34 }[s], drop: { 4: 0, 6: 0, 8: -0.02, 10: -0.08, 12: 0, 20: -0.01 }[s] };
  solids.set(s, out);
  return out;
}

const hex = c => { if (c[0] !== '#') return (c.match(/[\d.]+/g) || [200, 200, 200]).slice(0, 3).map(Number); const n = parseInt(c.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
const mix = (a, b, k) => a.map((x, i) => Math.round(x + (b[i] - x) * k));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const easeOut = t => 1 - (1 - t) ** 3;

function drawDie(g, body, m, x, y, r, { color, ink, dim }, labels) {
  const base = hex(color), dark = hex(ink), light = unit([-0.45, 0.75, 0.7]);
  const P = body.pts.map(p => turn(m, p)), shown = [];
  body.faces.forEach((f, i) => { const n = turn(m, f.n); if (n[2] > 0.02) shown.push({ f, i, n }); });
  shown.sort((a, b) => a.n[2] - b.n[2]);
  g.globalAlpha = dim ? 0.34 : 1;
  for (const { f, i, n } of shown) {
    const k = dot(n, light);
    g.beginPath();
    f.v.forEach((q, j) => g[j ? 'lineTo' : 'moveTo'](x + P[q][0] * r, y - P[q][1] * r));
    g.closePath();
    g.fillStyle = rgb(k > 0 ? mix(base, [255, 255, 255], k * k * 0.42) : mix(base, dark, Math.min(0.75, -k * 0.8 + 0.1)));
    g.fill();
    g.lineWidth = Math.max(1, r * 0.018); g.lineJoin = 'round';
    g.strokeStyle = rgb(mix(base, [255, 255, 255], 0.62), 0.8);
    g.stroke();
    const c = turn(m, f.c), u = turn(m, f.up), q = turn(m, f.right);
    g.save();
    g.transform(q[0], -q[1], -u[0], u[1], x + c[0] * r, y - c[1] * r);
    g.font = `800 ${r * body.font}px Piazzolla, Georgia, serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = rgb(dark, 0.35 + 0.65 * n[2]);
    const t = String(labels[i]);
    g.fillText(t, 0, r * (0.03 - body.drop));
    if ((t === '6' || t === '9') && body.s > 8) g.fillRect(-r * body.font * 0.24, r * (0.03 - body.drop + body.font * 0.4), r * body.font * 0.48, r * 0.026);
    g.restore();
  }
  g.globalAlpha = 1;
}
/** Поворот, при котором нужная грань смотрит на зрителя, а цифра стоит ровно. */
const facing = f => [f.right, f.up, f.n];
/** Куб и тетраэдр анфас выглядят плоско, поэтому слегка наклоняем. */
const lean = (s, m) => (s === 6 ? mmul(spinAbout([1, 0, 0], 0.4), mmul(spinAbout([0, 1, 0], -0.46), m)) : s === 4 ? mmul(spinAbout([1, 0, 0], 0.3), mmul(spinAbout([0, 1, 0], -0.34), m)) : m);

/**
 * Рисует кубики и сам ведёт анимацию.
 * list: [{ s: граней, v: выпавшее число или null, dim }]. Без v кубик медленно крутится и ждёт.
 */
export function playDice(canvas, list, { color = '#e9a14d', ink = '#1f0e09', ms = 1500, still = false } = {}) {
  const g = canvas.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1), W = canvas.clientWidth || 300, H = canvas.clientHeight || 220;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const quiet = still || matchMedia('(prefers-reduced-motion: reduce)').matches, rolling = list.some(x => x.v != null);
  const perRow = Math.min(list.length, Math.max(1, Math.floor(W / Math.min(H * 0.86, Math.max(64, W / list.length))))), rows = Math.ceil(list.length / perRow);
  const r = Math.min(W / perRow, H / rows) * (list.length === 1 ? 0.38 : 0.39), jump = Math.max(0, H / rows / 2 - r) * 1.5;
  const dice = list.map((x, i) => {
    const body = solid(x.s), n = body.faces.length, row = Math.floor(i / perRow), inRow = Math.min(perRow, list.length - row * perRow);
    const labels = body.faces.map((_, k) => k + 1), target = x.v == null ? 0 : (x.v - 1) % n;
    if (x.v != null) labels[target] = x.v;
    return { ...x, body, labels, end: lean(body.s, facing(body.faces[target])), axis: unit([Math.random() - 0.5, Math.random() - 0.5, (Math.random() - 0.5) * 0.6]), turns: 11 + Math.random() * 5, late: i * 70,
      x: W / 2 + (i % perRow - (inRow - 1) / 2) * (W / perRow), y: H / rows * (row + 0.5) + jump * 0.3, from: (Math.random() < 0.5 ? -1 : 1) * W * 0.7 };
  });
  let raf = 0; const t0 = performance.now();
  const frame = now => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    let busy = false;
    for (const q of dice) {
      let m, x = q.x, y = q.y, k = 1;
      if (!rolling) { const a = quiet ? 0.5 : (now - t0) / 1700; m = mmul(spinAbout(unit([0.35, 1, 0.12]), a), mmul(spinAbout([1, 0, 0], 0.42), q.end)); busy = !quiet; }
      else {
        k = quiet ? 1 : Math.min(1, Math.max(0, (now - t0 - q.late) / ms));
        const e = easeOut(k); m = mmul(spinAbout(q.axis, (1 - e) * q.turns), q.end);
        x += q.from * (1 - e) ** 1.6; y -= Math.abs(Math.sin(k * Math.PI * 2.5)) * (1 - k) ** 1.2 * jump;
        if (k < 1) busy = true;
      }
      g.fillStyle = 'rgba(0,0,0,.34)'; g.beginPath(); g.ellipse(x, q.y + r * 1.02, r * (0.62 + 0.14 * k), r * 0.1, 0, 0, 7); g.fill();
      drawDie(g, q.body, m, x, y, r, { color, ink, dim: q.dim && k >= 1 }, q.labels);
    }
    if (busy) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}

/** Стук кубика, сделанный из шума. */
export function clatter(ctx, out, count = 1) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, len = Math.floor(ctx.sampleRate * 0.05), buf = ctx.createBuffer(1, len, ctx.sampleRate), x = buf.getChannelData(0);
  for (let i = 0; i < len; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 5;
  const hits = [0, 0.12, 0.22, 0.34, 0.45, 0.6, 0.72, 0.88, 1.02].slice(0, 6 + Math.min(3, count));
  hits.forEach((at, i) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), v = ctx.createGain();
    s.buffer = buf; f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 1900; f.Q.value = 2.2; v.gain.value = 0.5 * (1 - i / hits.length) ** 1.3 + 0.05;
    s.connect(f).connect(v).connect(out); s.start(t + at + Math.random() * 0.03);
  });
}
