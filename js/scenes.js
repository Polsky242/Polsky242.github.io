// Рисунки мест. Каждая сцена собирается кодом в SVG 1600×900: слои силуэтов от дальнего света к ближней тени.
// scene(id) возвращает { svg, tone, lights, air }. Палитра tone перекрашивает весь стол.

const W = 1600, H = 900;
const n1 = v => Math.round(v * 10) / 10;

function rng(seed) {
  let a = seed * 2654435761 >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

class Pen {
  constructor(seed) { this.r = rng(seed); this.defs = ''; this.body = ''; this.ids = 0; }
  id() { return 'g' + ++this.ids; }
  add(s) { this.body += s; return this; }
  rnd(a, b) { return a + this.r() * (b - a); }

  sky(stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) {
    const id = this.id();
    this.defs += `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
    return this.add(`<rect width="${W}" height="${H}" fill="url(#${id})"/>`);
  }
  glow(x, y, r, c, o = 1, ry = r) {
    const id = this.id();
    this.defs += `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset=".35" stop-color="${c}" stop-opacity="${o * 0.42}"/><stop offset=".7" stop-color="${c}" stop-opacity="${o * 0.1}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
    return this.add(`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}" fill="url(#${id})"/>`);
  }
  fade(y, h, c, o = 1, up) {
    const id = this.id();
    this.defs += `<linearGradient id="${id}" x1="0" y1="${up ? 1 : 0}" x2="0" y2="${up ? 0 : 1}"><stop offset="0" stop-color="${c}" stop-opacity="0"/><stop offset="1" stop-color="${c}" stop-opacity="${o}"/></linearGradient>`;
    return this.add(`<rect y="${y}" width="${W}" height="${h}" fill="url(#${id})"/>`);
  }
  mist(y, h, c, o) { return this.fade(y - h, h, c, o).fade(y, h, c, o, true); }
  path(d, fill, more = '') { return this.add(`<path d="${d}" fill="${fill}" ${more}/>`); }
  line(d, c, w, o = 1, more = '') { return this.add(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-opacity="${o}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`); }
  rect(x, y, w, h, c, o = 1) { return this.add(`<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${c}" fill-opacity="${o}"/>`); }
  circle(x, y, r, c, o = 1) { return this.add(`<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${c}" fill-opacity="${o}"/>`); }
  ell(x, y, rx, ry, c, o = 1) { return this.add(`<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(rx)}" ry="${n1(ry)}" fill="${c}" fill-opacity="${o}"/>`); }
  flip(fn) { const keep = this.body; this.body = ''; fn(); const half = this.body; this.body = keep; return this.add(half + `<g transform="translate(${W} 0) scale(-1 1)">${half}</g>`); }
  at(x, y, s, fn, more = '') { this.add(`<g transform="translate(${x} ${y}) scale(${s})" ${more}>`); fn(); return this.add('</g>'); }

  /** Ломаная кромка камня. */
  crag(x0, x1, y, amp, step) {
    const out = []; let drift = 0;
    for (let x = x0; x0 < x1 ? x <= x1 : x >= x1; x += (x0 < x1 ? 1 : -1) * step * this.rnd(0.55, 1.45)) { drift = drift * 0.72 + this.rnd(-amp, amp) * 0.5; out.push(`${n1(x)} ${n1(y + drift + this.rnd(-amp, amp) * 0.32)}`); }
    return out;
  }
  ground(y, amp, c, step = 46) { return this.path(`M-20 ${H + 20}L-20 ${y}L${this.crag(-20, W + 20, y, amp, step).join('L')}L${W + 20} ${H + 20}Z`, c); }
  roof(y, amp, c, step = 46) { return this.path(`M-20 -20L-20 ${y}L${this.crag(-20, W + 20, y, amp, step).join('L')}L${W + 20} -20Z`, c); }
  /** Плоскость с рваным отверстием: смотрим сквозь пещеру. */
  cave(cx, cy, rx, ry, amp, c, pts = 34) {
    const p = []; let k = 0;
    for (let i = 0; i < pts; i++) { const a = i / pts * Math.PI * 2; k = k * 0.55 + this.rnd(-amp, amp) * 0.6; const q = 1 + k; p.push(`${n1(cx + Math.cos(a) * rx * q)} ${n1(cy + Math.sin(a) * ry * q)}`); }
    return this.path(`M-20-20H${W + 20}V${H + 20}H-20ZM${p.join('L')}Z`, c, 'fill-rule="evenodd"');
  }
  /** Стена с арочным проёмом. base: уровень пола проёма. */
  arch(cx, base, w, h, c, point = 1) {
    const l = cx - w / 2, r = cx + w / 2, sp = base - h + w / 2 * point;
    return this.path(`M-20-20H${W + 20}V${H + 20}H-20ZM${l} ${base}V${n1(sp)}C${l} ${n1(sp - w * 0.36 * point)} ${n1(cx - w * 0.24)} ${n1(base - h)} ${cx} ${n1(base - h)}S${r} ${n1(sp - w * 0.36 * point)} ${r} ${n1(sp)}V${base}Z`, c, 'fill-rule="evenodd"');
  }
  door(cx, base, w, h, c) { const l = cx - w / 2, sp = base - h + w / 2; return this.path(`M${l} ${base}V${n1(sp)}C${l} ${n1(sp - w * 0.36)} ${n1(cx - w * 0.24)} ${n1(base - h)} ${cx} ${n1(base - h)}S${l + w} ${n1(sp - w * 0.36)} ${l + w} ${n1(sp)}V${base}Z`, c); }
  spikes(y, count, len, c, x0 = 0, x1 = W, up) {
    for (let i = 0; i < count; i++) { const x = this.rnd(x0, x1), l = this.rnd(len * 0.3, len), w = l * this.rnd(0.16, 0.3), s = up ? -1 : 1; this.path(`M${n1(x - w)} ${n1(y - s * 12)}Q${n1(x - w * 0.3)} ${n1(y + s * l * 0.35)} ${n1(x)} ${n1(y + s * l)}Q${n1(x + w * 0.34)} ${n1(y + s * l * 0.3)} ${n1(x + w)} ${n1(y - s * 12)}Z`, c); }
    return this;
  }
  blocks(x, y, w, h, rows, c, o = 0.35, sw = 2) {
    let d = ''; const rh = h / rows;
    for (let i = 0; i <= rows; i++) { d += `M${n1(x)} ${n1(y + i * rh)}h${n1(w)}`; if (i < rows) { let bx = x + this.rnd(0.2, 1) * rh * 1.6; while (bx < x + w) { d += `M${n1(bx)} ${n1(y + i * rh)}v${n1(rh)}`; bx += rh * this.rnd(1.4, 2.6); } } }
    return this.line(d, c, sw, o);
  }
  pillar(x, y0, y1, w, c, lit, side = 1) {
    this.rect(x - w / 2, y0, w, y1 - y0, c).rect(x - w * 0.72, y0, w * 1.44, w * 0.34, c).rect(x - w * 0.62, y0 + w * 0.34, w * 1.24, w * 0.16, c).rect(x - w * 0.72, y1 - w * 0.34, w * 1.44, w * 0.34, c).rect(x - w * 0.6, y1 - w * 0.5, w * 1.2, w * 0.16, c);
    if (lit) { const sx = side > 0 ? x + w * 0.28 : x - w * 0.42; this.rect(sx, y0 + w * 0.5, w * 0.14, y1 - y0 - w, lit, 0.75).rect(side > 0 ? x + w * 0.56 : x - w * 0.72, y0, w * 0.16, w * 0.34, lit, 0.75); }
    return this;
  }
  tree(x, y, h, c, { spread = 0.5, depth = 7, width = h * 0.06, lean = 0, leaf, leafR = 16 } = {}) {
    const seg = [], tips = [];
    const go = (px, py, a, l, w, k) => {
      const qx = px + Math.cos(a) * l, qy = py + Math.sin(a) * l, b = this.rnd(-0.16, 0.16);
      seg.push(`<path d="M${n1(px)} ${n1(py)}Q${n1((px + qx) / 2 + Math.cos(a + 1.57) * l * b)} ${n1((py + qy) / 2 + Math.sin(a + 1.57) * l * b)} ${n1(qx)} ${n1(qy)}" stroke-width="${n1(w)}"/>`);
      if (k <= 0 || l < 7) { tips.push([qx, qy]); return; }
      const parts = k > depth - 2 ? 2 : this.r() < 0.3 ? 3 : 2;
      for (let i = 0; i < parts; i++) go(qx, qy, a + this.rnd(-spread, spread) * 1.25 + (i - (parts - 1) / 2) * spread * 0.95, l * this.rnd(0.66, 0.84), w * 0.66, k - 1);
    };
    go(x, y, -Math.PI / 2 * Math.sign(h) + lean, Math.abs(h) * 0.27, Math.abs(width), depth);
    this.add(`<g fill="none" stroke="${c}" stroke-linecap="round">${seg.join('')}</g>`);
    if (leaf) for (const [tx, ty] of tips) if (this.r() < 0.8) this.circle(tx + this.rnd(-8, 8), ty + this.rnd(-8, 8), leafR * this.rnd(0.35, 1), leaf, this.rnd(0.5, 0.95));
    this.tips = tips;
    return this;
  }
  pine(x, y, h, c) {
    let d = `M${n1(x)} ${n1(y - h)}`; const k = 7, w = h * 0.24, right = [], left = [];
    for (let i = 1; i <= k; i++) { const t = i / k, yy = y - h + h * 0.94 * t, ww = w * (0.18 + t * 0.9) * this.rnd(0.82, 1.1); right.push(`L${n1(x + ww)} ${n1(yy + h * 0.02)}L${n1(x + ww * 0.42)} ${n1(yy - h * 0.012)}`); left.unshift(`L${n1(x - ww * 0.42)} ${n1(yy - h * 0.012)}L${n1(x - ww)} ${n1(yy + h * 0.02)}`); }
    d += right.join('') + `L${n1(x + h * 0.02)} ${n1(y)}L${n1(x - h * 0.02)} ${n1(y)}` + left.join('') + 'Z';
    return this.path(d, c);
  }
  dust(count, c, { x0 = 0, x1 = W, y0 = 0, y1 = H, r = 2.4, o = 0.7 } = {}) { for (let i = 0; i < count; i++) this.circle(this.rnd(x0, x1), this.rnd(y0, y1), this.rnd(r * 0.3, r), c, this.rnd(o * 0.25, o)); return this; }
  rays(x, y, c, o, list, len = 1000) {
    for (const [a, w] of list) { const id = this.id(), b = a * Math.PI / 180, e = (a + w) * Math.PI / 180; this.defs += `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${len}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`; this.path(`M${x} ${y}L${n1(x + Math.cos(b) * len)} ${n1(y + Math.sin(b) * len)}L${n1(x + Math.cos(e) * len)} ${n1(y + Math.sin(e) * len)}Z`, `url(#${id})`); }
    return this;
  }
  flame(x, y, s, a, b) { return this.glow(x, y - 10 * s, 120 * s, a, 0.55).path(`M${x - 9 * s} ${y}C${x - 15 * s} ${y - 16 * s} ${x - 3 * s} ${y - 22 * s} ${x - 2 * s} ${y - 40 * s}C${x + 8 * s} ${y - 28 * s} ${x + 16 * s} ${y - 14 * s} ${x + 9 * s} ${y}Z`, a).path(`M${x - 4 * s} ${y}C${x - 7 * s} ${y - 9 * s} ${x - s} ${y - 12 * s} ${x} ${y - 21 * s}C${x + 5 * s} ${y - 13 * s} ${x + 7 * s} ${y - 7 * s} ${x + 4 * s} ${y}Z`, b); }
  ripples(y0, y1, c, o, count = 26, x0 = 0, x1 = W) { let d = ''; for (let i = 0; i < count; i++) { const t = this.r(), y = y0 + (y1 - y0) * t * t, l = this.rnd(30, 150) * (0.4 + t), x = this.rnd(x0, x1 - l); d += `M${n1(x)} ${n1(y)}q${n1(l / 2)} ${n1(this.rnd(-3, 3))} ${n1(l)} 0`; } return this.line(d, c, 2.4, o); }

  /** Трое героев со спины, для масштаба. torch: цвет огня. */
  party(x, y, s, c, rim, torch) {
    const fig = k => {
      this.path('M-15-77Q0-86 15-77L19-34 25 0H-25L-19-34Z', k).circle(0, -90, 9.5, k).path('M-19-76l38 0 3 15-44 0z', k).line('M17-98L-17-38M11-94l12 7', k, 5);
      this.at(52, 0, 1, () => this.path('M-11-76H11L23 0H-23Z', k).path('M-19-82Q0-90 19-80L9-88 1-132-9-90Z', k).circle(0, -84, 8, k).line('M29-112L25 0', k, 4).circle(29, -114, 5, k));
      this.at(-48, 0, 1, () => this.path('M-17-50Q0-58 16-50L20 0H-20Z', k).circle(0, -61, 9.5, k).path('M-25-50h14v32h-14z', k).line('M14-44L25-72', k, 7));
    };
    this.at(x, y, s, () => { if (torch) this.glow(-21, -84, 210, torch, 0.6); if (rim) this.at(-2.2, -2.2, 1, () => fig(rim)); fig(c); if (torch) this.flame(-22, -74, 0.62, torch, '#fff3cf'); });
    return this;
  }
  out() {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"><defs>${this.defs}<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".72" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .9 -.34"/></filter></defs>${this.body}<rect width="${W}" height="${H}" filter="url(#grain)" opacity=".13" style="mix-blend-mode:soft-light"/></svg>`;
  }
}

// ——— узнаваемые предметы ———

const cobra = (p, c, lit, eye) => { // каменная кобра, центр в (0,0), высота около 560
  p.ell(0, 250, 300, 66, c).ell(0, 196, 240, 60, c).ell(0, 146, 186, 54, c);
  if (lit) p.line('M-262 222Q-120 296 60 300M-212 170Q-90 236 60 240M-164 122Q-60 180 50 184', lit, 7, 0.55);
  p.path('M0-310C-96-310-186-232-196-130C-204-38-120 40-92 150H92C120 40 204-38 196-130C186-232 96-310 0-310Z', c);
  if (lit) p.line('M-10-302C-100-298-180-226-188-130C-194-50-126 30-96 120', lit, 8, 0.8);
  p.path('M-54-214C-54-262-30-286 0-286S54-262 54-214C54-170 26-136 0-120C-26-136-54-170-54-214Z', lit || c, 'fill-opacity=".28"');
  let d = ''; for (let i = 0; i < 10; i++) { const w = 62 - i * 1.5; d += `M${-w} ${-88 + i * 24}Q0 ${-70 + i * 24} ${w} ${-88 + i * 24}`; } p.line(d, lit || '#000', 4, 0.34);
  p.path('M-42-226L-12-206L-34-198ZM42-226L12-206L34-198Z', eye).path('M-16-152l6 26 6-24zM16-152l-6 26-6-24z', lit || eye).glow(-26, -208, 60, eye, 0.5).glow(26, -208, 60, eye, 0.5);
};
const warrior = (p, c, lit) => { // каменный змеелюд-стражник, высота около 420, низ в (0,0)
  p.rect(-64, -26, 128, 26, c).rect(-52, -44, 104, 20, c).path('M-40-44L-34-210H34L40-44Z', c).path('M-58-300Q0-330 58-300L46-196H-46Z', c).path('M0-420C-34-420-50-390-46-358C-42-332-20-318-14-300H14C20-318 42-332 46-358C50-390 34-420 0-420Z', c)
    .path('M-58-298L-82-180-66-176-44-262ZM58-298L82-180 66-176 44-262Z', c).line('M84-380V-6', c, 9).path('M84-424l14 46h-28z', c);
  if (lit) p.line('M-44-384C-36-412-16-418 0-419M-56-298L-80-182M-46-196L-38-46', lit, 5, 0.8).circle(-15, -372, 4.5, lit).circle(15, -372, 4.5, lit);
};
const coffin = (p, c, lit, paint) => { p.path('M-58 0L-74-196-44-300H44L74-196 58 0Z', c).path('M-44-14L-58-192-35-284H35L58-192 44-14Z', lit, 'fill-opacity=".3"').circle(0, -232, 24, paint, 0.8).line('M-30-180H30M-32-150H32M-32-120H32M-30-90H30M-26-60H26', paint, 6, 0.75); };
const shield = (p, x, y, r, c, lit) => { p.circle(x, y, r, c).add(`<circle cx="${x}" cy="${y}" r="${r * 0.78}" fill="none" stroke="${lit}" stroke-width="${n1(r * 0.09)}" stroke-opacity=".7"/>`).circle(x, y, r * 0.24, lit, 0.8); };
const lamp = (p, x, y, len, c, a) => p.line(`M${x} ${y}V${y + len}`, c, 4).glow(x, y + len + 26, 250, a, 0.5).path(`M${x - 16} ${y + len}h32l8 40h-48z`, c).rect(x - 10, y + len + 8, 20, 24, a);
const bat = (p, x, y, s, c) => p.path(`M${x} ${y}q${-9 * s}${-15 * s} ${-30 * s}${-12 * s}q${6 * s} ${5 * s} ${3 * s} ${14 * s}q${9 * s}${-3 * s} ${13 * s} ${4 * s}q${5 * s}${-6 * s} ${14 * s} 0q${4 * s}${-7 * s} ${13 * s}${-4 * s}q${-3 * s}${-9 * s} ${3 * s}${-14 * s}q${-21 * s}${-3 * s} ${-16 * s} ${12 * s}z`, c);
const vines = (p, x0, x1, y, count, len, c, leaf) => { for (let i = 0; i < count; i++) { const x = p.rnd(x0, x1), l = p.rnd(len * 0.35, len), k = p.rnd(-40, 40); p.line(`M${n1(x)} ${y}C${n1(x + k)} ${n1(y + l * 0.35)} ${n1(x - k)} ${n1(y + l * 0.7)} ${n1(x + k * 0.5)} ${n1(y + l)}`, c, p.rnd(3, 8)); if (leaf) for (let j = 1; j < 6; j++) p.ell(x + p.rnd(-12, 12), y + l * j / 6, p.rnd(5, 11), p.rnd(3, 6), leaf, 0.8); } };
const gothic = (p, cx, base, w, h, c, glass, bars) => { p.door(cx, base, w, h, c).door(cx, base - 8, w - 18, h - 20, glass).line(`M${cx} ${base - h + 12}V${base - 8}M${cx - w / 2 + 9} ${base - h * 0.55}h${w - 18}M${cx - w / 2 + 9} ${base - h * 0.28}h${w - 18}`, bars || c, 5); };

// ——— сцены ———

const S = {
  'tomb-hall': p => {
    p.sky([[0, '#f0d9a0'], [1, '#c98f4e']]).glow(800, 470, 620, '#fff2c9', 0.95);
    p.arch(800, 620, 210, 300, '#b5783f').arch(800, 660, 360, 440, '#93592f').blocks(470, 120, 660, 560, 9, '#5f3518', 0.3);
    p.arch(800, 720, 580, 590, '#6d3d22').blocks(330, 0, 940, 720, 9, '#3a1d10', 0.35);
    p.arch(800, 800, 900, 790, '#472417').blocks(0, 0, 1600, 900, 9, '#231009', 0.4, 3);
    p.rect(0, 800, W, 100, '#2c140d').path('M350 800L690 622H910L1250 800Z', '#a8713c').path('M540 800L742 622H858L1060 800Z', '#dcae6c', 'fill-opacity=".55"');
    for (const [x, w, h] of [[476, 90, 300], [1124, 90, 300], [592, 52, 200], [1008, 52, 200]]) p.door(x, x < 560 || x > 1050 ? 756 : 690, w, h, '#1e0c08');
    for (let i = 0; i < 22; i++) { const x = p.rnd(380, 1220), l = p.rnd(40, 170); p.line(`M${n1(x)} 0q${n1(p.rnd(-20, 20))} ${n1(l * 0.6)} ${n1(p.rnd(-34, 34))} ${n1(l)}`, '#2a130b', p.rnd(2, 6)); }
    p.rays(800, 430, '#ffeec0', 0.32, [[58, 14], [84, 9], [104, 12]], 620).party(800, 808, 1.5, '#1c0b07', '#f4cf8c').dust(70, '#fff0c4', { x0: 420, x1: 1180, y0: 200, y1: 780 });
    return { tone: ['#1f0e09', '#3a1e13', '#f2d08b', '#e9a14d'], lights: [[50, 50, 34, '#ffe6ac']], air: 'dust' };
  },
  'tomb-door': p => {
    p.sky([[0, '#51301f'], [1, '#7a4a2b']]).blocks(0, 0, W, 760, 8, '#2b150d', 0.55, 4).glow(800, 520, 620, '#f0a658', 0.5);
    p.rect(420, 40, 760, 730, '#3a1f14').rect(470, 90, 660, 680, '#8d5c38').rect(490, 110, 620, 660, '#a06b42');
    p.line('M800 110V770', '#4b2918', 8).line('M560 190h160v200h-160zM880 190h160v200h-160zM560 560h160v160h-160zM880 560h160v160h-160z', '#5c3520', 8, 0.8);
    for (const x of [640, 960]) p.add(`<path d="M${x} 250c-34 0-50 30-30 54s60 10 54 46-62 20-62 2" fill="none" stroke="#5c3520" stroke-width="13" stroke-linecap="round"/>`);
    p.rect(390, 444, 820, 74, '#54301c').rect(390, 444, 820, 12, '#d9975a', 0.8).rect(520, 430, 26, 100, '#1b0d08').rect(1054, 430, 26, 100, '#1b0d08');
    p.rect(560, 0, 480, 46, '#120704').line('M800 30L690 190', '#1a0c07', 26).at(672, 214, 1, () => p.add('<g transform="rotate(32)">').rect(-130, -62, 260, 124, '#241109').rect(-130, -62, 260, 16, '#c98a50', 0.8).rect(-130, -62, 22, 124, '#3b2014').rect(108, -62, 22, 124, '#3b2014').add('</g>'));
    p.rect(0, 768, W, 140, '#2a140c').rect(0, 768, W, 10, '#b87a47', 0.6).party(800, 850, 1.55, '#160904', '#eeb070', '#ffb04a');
    return { tone: ['#190b06', '#38201a', '#f0c08a', '#ff9f3d'], lights: [[46, 74, 26, '#ffb04a']], air: 'dust' };
  },
  crypt: p => {
    p.sky([[0, '#20302f'], [1, '#3e5852']]).glow(800, 420, 640, '#b9d8b4', 0.55).blocks(0, 60, W, 620, 7, '#16211f', 0.5, 4);
    p.arch(800, 690, 980, 640, '#2b3f3b').flip(() => p.pillar(190, 60, 720, 92, '#1c2a28', '#86ab95', 1));
    p.at(800, 690, 1.32, () => coffin(p, '#15201f', '#9fc3a8', '#d8a545')).at(520, 694, 1.02, () => coffin(p, '#15201f', '#83a892', '#b5803a')).at(1080, 694, 1.02, () => coffin(p, '#15201f', '#83a892', '#b5803a'));
    p.path(`M-20 690H1620V920H-20Z`, '#1a2725').path('M360 690H1240L1420 900H180Z', '#2f4641').mist(742, 80, '#a9cbb2', 0.24);
    p.flip(() => p.cave(800, 430, 900, 560, 0.05, 'none')).party(800, 868, 1.5, '#0b1211', '#a6c9ab', '#ffc46b').dust(50, '#dff0d8', { y0: 120, y1: 700 });
    return { tone: ['#0d1514', '#1d2c2a', '#cfe3cb', '#e8b34f'], lights: [[46, 80, 24, '#ffc46b']], air: 'dust' };
  },
  temple: p => {
    p.sky([[0, '#0f3a3c'], [1, '#1f6a5f']]).glow(800, 330, 680, '#9fe0b0', 0.6).blocks(0, 0, W, 760, 7, '#0a2a2c', 0.4, 4);
    p.flip(() => p.pillar(150, -10, 790, 130, '#0b2b2d', '#57b493', 1).pillar(372, 40, 740, 84, '#124144', '#6cc7a0', 1));
    p.at(800, 470, 1.18, () => cobra(p, '#0c3133', '#8fe0ae', '#ffd257'));
    p.line('M1010 0C1004 120 1022 260 1008 420S1030 620 1016 760', '#c9fbe0', 7, 0.55).line('M1020 0C1018 160 1032 300 1020 480', '#c9fbe0', 3, 0.5);
    p.rect(0, 786, W, 120, '#07201f').ell(1000, 800, 180, 16, '#9fe6c4', 0.35).party(700, 866, 1.35, '#03100f', '#8adfb0').dust(60, '#d9ffe6', { y0: 60, y1: 760 }).mist(800, 70, '#7fd0a8', 0.2);
    return { tone: ['#041615', '#0e302f', '#c4efd2', '#ffd257'], lights: [[46, 30, 12, '#ffd257'], [53, 30, 12, '#ffd257']], air: 'drips' };
  },
  statues: p => {
    p.sky([[0, '#23243a'], [1, '#4a4a6a']]).glow(800, 560, 420, '#c9c2e8', 0.55);
    p.arch(800, 660, 230, 330, '#35354f').arch(800, 700, 430, 520, '#2c2c44').arch(800, 760, 760, 720, '#232338').blocks(0, 0, W, 760, 8, '#12121f', 0.4, 3);
    p.path('M420 760L690 662H910L1180 760L1500 900H100Z', '#3d3d5a').line('M560 830L740 664M1040 830L860 664M800 900V664', '#5a5a7e', 3, 0.5);
    p.flip(() => { p.at(640, 690, 0.62, () => warrior(p, '#202033', '#a9a3cf')); p.at(520, 742, 0.95, () => warrior(p, '#1a1a2b', '#b9b2de')); });
    p.at(300, 850, 1.66, () => warrior(p, '#0f0f1b', '#c9c2e8')).at(1318, 866, 1.66, () => warrior(p, '#0f0f1b', '#c9c2e8'));
    p.party(800, 840, 1.15, '#0a0a14', '#d6cff2', '#ffcf7a').dust(40, '#e6e0ff', { y0: 100, y1: 800 });
    return { tone: ['#0c0c17', '#22223a', '#d9d4f0', '#ffc76a'], lights: [[48, 82, 20, '#ffcf7a']], air: 'dust' };
  },
  pool: p => {
    p.sky([[0, '#2b2018'], [1, '#54402c']]).glow(800, 360, 600, '#d8b36c', 0.45);
    p.flip(() => { for (const [x, w, h, c] of [[140, 210, 470, '#1b130d'], [410, 170, 400, '#1f1610'], [638, 120, 330, '#241a12']]) p.door(x, 610, w + 34, h + 26, '#6e5334').door(x, 610, w, h, c); });
    p.blocks(0, 0, W, 610, 7, '#1c130c', 0.35, 3).path('M-20 606H1620V920H-20Z', '#3a2a1b').path('M240 640L560 606H1040L1360 640L1500 760L1120 880H480L100 760Z', '#59432b').path('M400 668L620 640H980L1200 668L1280 748L1020 826H580L320 748Z', '#0a0705');
    p.ell(800, 736, 380, 60, '#12100e').ripples(700, 780, '#c9a25e', 0.5, 22, 470, 1130).glow(800, 730, 360, '#8a6a34', 0.35, 70);
    for (const [x, y, a] of [[640, 716, -18], [964, 722, 14]]) p.add(`<g transform="translate(${x} ${y}) rotate(${a})" fill="none" stroke="#cdb78a" stroke-linecap="round"><path d="M0 24L2-26" stroke-width="20"/><path d="M-9-26l-12-34M-2-30l-5-42M7-30l5-40M13-24l16-30M12-8l22-12" stroke-width="7"/></g>`);
    p.party(800, 894, 1.3, '#0a0604', '#e0b76e', '#ffbd57').dust(40, '#f2d9a0', { y0: 60, y1: 600 });
    return { tone: ['#120c07', '#302216', '#ecd3a0', '#f0b04c'], lights: [[47, 86, 22, '#ffbd57']], air: 'drips' };
  },
  arena: p => {
    p.sky([[0, '#3b1717'], [1, '#7c3225']]).glow(800, 380, 640, '#f2a06a', 0.5).blocks(0, 0, W, 680, 7, '#260c0c', 0.4, 4);
    p.arch(800, 680, 300, 420, '#4f1f1a').blocks(0, 0, 640, 676, 7, '#2a0e0d', 0.4, 4).blocks(960, 0, 640, 676, 7, '#2a0e0d', 0.4, 4);
    p.flip(() => { for (const [x, y, r] of [[110, 180, 62], [250, 300, 56], [120, 430, 60], [300, 140, 44], [392, 430, 46], [440, 250, 40], [530, 380, 34], [516, 160, 32]]) shield(p, x, y, r, '#2a0e0d', '#e09a62'); });
    p.path('M-20 676H1620V920H-20Z', '#3f1715').path('M330 720L600 676H1000L1270 720L1340 800L1120 880H480L260 800Z', '#6b2b21');
    p.at(800, 560, 0.72, () => { cobra(p, '#1d0908', '#f0a672', '#fff0b0'); p.line('M-150-40L-330-210M150-40L330-210', '#1d0908', 26).path('M-322-204L-470-380-446-392-300-226ZM322-204L470-380 446-392 300-226Z', '#e8b184'); });
    p.party(560, 872, 1.4, '#120404', '#f4ab78', '#ffb257').dust(40, '#ffd9b0');
    return { tone: ['#170606', '#3a1513', '#f4c9a4', '#ff8b4a'], lights: [[33, 82, 20, '#ffb257']], air: 'embers' };
  },
  chasm: p => {
    p.sky([[0, '#0c1b2e'], [0.6, '#173a55'], [1, '#04080f']]).glow(1010, 300, 560, '#7fc0dd', 0.45);
    p.path('M1620-20H1180C1240 120 1150 240 1210 380S1130 620 1200 920H1620Z', '#1b4259').path('M1620-20H1320C1360 160 1290 300 1350 460S1270 720 1330 920H1620Z', '#102c40');
    p.path('M-20-20H700C640 60 720 150 660 260S700 420 640 560L760 612 620 640C560 740 640 800 560 920H-20Z', '#0c2233').path('M-20 560L560 566 820 606 900 640 760 664 420 670-20 690Z', '#2b617c').path('M-20 560L560 566 820 606 900 640 760 632 420 604-20 590Z', '#6fb3cc', 'fill-opacity=".55"');
    p.path('M-20 690L420 670 760 664 900 640 840 760 700 920H-20Z', '#071523').spikes(-10, 16, 210, '#071523', 0, 640).spikes(-10, 10, 150, '#0c2233', 900, 1600);
    for (const [x, y] of [[1260, 250], [1292, 258], [1330, 410], [1246, 470], [1380, 300]]) p.circle(x, y, 4, '#ffdf6b').circle(x + 13, y + 1, 4, '#ffdf6b').glow(x + 6, y, 34, '#ffdf6b', 0.35);
    p.party(520, 606, 1.1, '#040c15', '#9fd6ea', '#ffc15e').mist(880, 200, '#8cc7de', 0.3).dust(50, '#cfeaf5', { x0: 640, x1: 1240 });
    return { tone: ['#050d17', '#102638', '#c6e4f0', '#ffcf5e'], lights: [[30, 60, 18, '#ffc15e']], air: 'mist' };
  },
  warren: p => {
    p.sky([[0, '#2d2a12'], [1, '#57501c']]).glow(800, 420, 560, '#e4e06a', 0.5);
    p.cave(800, 480, 640, 360, 0.1, '#3c3715').cave(800, 500, 790, 440, 0.09, '#272409');
    p.path('M560 700L610 470 650 520 690 380 742 470 800 330 858 470 910 380 950 520 990 470 1040 700Z', '#171505').path('M650 700L676 560H924L950 700Z', '#6a6220').line('M690 380l-26-60M910 380l26-60M800 330v-70', '#171505', 12);
    p.at(800, 600, 1.3, () => p.path('M-34 60Q-44-8 0-14 44-8 34 60Z', '#0f0e03').circle(0, -34, 25, '#0f0e03').path('M-22-44L-62-60-26-24ZM22-44L62-60 26-24Z', '#0f0e03').path('M-20-54l4-22 9 14 7-18 7 18 9-14 4 22z', '#f6e15a').circle(-9, -35, 4.5, '#ff6a3a').circle(9, -35, 4.5, '#ff6a3a'));
    p.ground(708, 22, '#1d1a07');
    for (const [x, y, s] of [[300, 720, 1], [380, 760, 0.8], [1230, 724, 1.1], [1310, 770, 0.85], [470, 800, 0.9], [1120, 806, 0.9], [200, 800, 0.9], [1420, 800, 1]]) p.at(x, y, s, () => p.path('M-26 46Q-32-4 0-10 32-4 26 46Z', '#0c0b02').circle(0, -26, 19, '#0c0b02').path('M-16-34L-48-46-18-18ZM16-34L48-46 18-18Z', '#0c0b02').circle(-7, -27, 3.6, '#ffd84a').circle(7, -27, 3.6, '#ffd84a'));
    for (let i = 0; i < 26; i++) { const x = p.rnd(0, W), y = p.rnd(700, 880), s = p.rnd(0.5, 1.5); if (x > 560 && x < 1040) continue; p.rect(x - 4 * s, y, 8 * s, 26 * s, '#cfd08a', 0.85).path(`M${n1(x - 24 * s)} ${n1(y + 3)}Q${n1(x)} ${n1(y - 34 * s)} ${n1(x + 24 * s)} ${n1(y + 3)}Z`, '#b8e05a').glow(x, y, 60 * s, '#c9f06a', 0.35); }
    p.party(800, 892, 1.3, '#060601', '#e9e58a');
    return { tone: ['#0e0d04', '#2b280d', '#ecebb0', '#c8e84f'], lights: [[24, 82, 14, '#c9f06a'], [78, 84, 14, '#c9f06a']], air: 'spores' };
  },
  pillars: p => {
    p.sky([[0, '#1d2a1c'], [1, '#4d6a3c']]).glow(800, 470, 560, '#cfe38a', 0.5);
    p.flip(() => p.pillar(650, 90, 640, 54, '#3b5432', '#b6cf7c', 1).pillar(520, 50, 690, 78, '#2c4127', '#a9c571', 1).pillar(340, 0, 760, 112, '#1e2e1b', '#98b766', 1).pillar(110, -20, 860, 160, '#121d11', '#7f9d55', 1));
    p.path('M-20 640H1620V920H-20Z', '#22331d').path('M600 640H1000L1260 900H340Z', '#395029');
    p.line('M860 0Q880 200 850 420', '#0c140b', 12, 1, 'stroke-dasharray="20 12"');
    p.path('M560 690C540 560 640 470 780 470C900 470 930 410 1010 420C1080 430 1110 480 1090 520L1150 548 1082 562C1040 600 980 580 940 600C930 660 900 690 900 690L860 690 850 640 740 640 720 690H680L676 636C640 640 620 690 560 690Z', '#0b120a').path('M560 690C470 700 420 650 360 690C430 620 500 640 580 620Z', '#0b120a');
    for (let i = 0; i < 9; i++) p.path(`M${660 + i * 34} ${488 - Math.sin(i / 8 * 3) * 10}l12-36 16 34z`, '#0b120a');
    p.rect(838, 430, 44, 60, '#7d8a5a').circle(1044, 478, 9, '#f5ff7a').glow(1044, 478, 130, '#f0ff6e', 0.8);
    p.flip(() => p.at(330, 800, 0.95, () => p.path('M-26 46Q-32-4 0-10 32-4 26 46Z', '#93a47d').circle(0, -26, 19, '#93a47d').path('M-16-34L-48-46-18-18ZM16-34L48-46 18-18Z', '#93a47d').line('M-22 8L-44-20M22 8L44-20', '#93a47d', 8)));
    p.party(800, 884, 1.15, '#050a05', '#d6ea96', '#ffc35a').dust(40, '#eefac0');
    return { tone: ['#0a1109', '#1e2e1b', '#dfedbb', '#eaf25c'], lights: [[65, 53, 9, '#f0ff6e']], air: 'dust' };
  },
  lab: p => {
    p.sky([[0, '#2a1338'], [1, '#5e2a6b']]).glow(800, 450, 600, '#e58cf0', 0.55).blocks(0, 0, W, 660, 7, '#1a0a25', 0.35, 3);
    p.flip(() => { p.rect(60, 120, 420, 540, '#1d0c29'); for (let r = 0; r < 4; r++) { p.rect(70, 226 + r * 132, 400, 12, '#a35fb0', 0.7); for (let i = 0; i < 8; i++) { const x = 100 + i * 48, h = p.rnd(30, 76), y = 226 + r * 132, c = ['#e9a3f2', '#8ff0d2', '#ffd27a', '#7f4b92'][Math.floor(p.rnd(0, 4))]; if (p.r() < 0.55) p.path(`M${x - 7} ${y - h}h14v${n1(h * 0.3)}q16 ${n1(h * 0.25)} 14 ${n1(h * 0.7)}h-42q-2${n1(-h * 0.45)} 14${n1(-h * 0.7)}z`, c, 'fill-opacity=".78"'); else p.rect(x - 16, y - h, 30, h, c, 0.5); } } });
    p.rect(300, 640, 1000, 34, '#12061b').rect(340, 674, 40, 170, '#12061b').rect(1220, 674, 40, 170, '#12061b').rect(300, 640, 1000, 7, '#e9a3f2', 0.7);
    p.path('M690 640Q650 520 800 516 950 520 910 640Z', '#12061b').ell(800, 520, 92, 16, '#f6b6ff').glow(800, 470, 260, '#f59bff', 0.75);
    p.path('M760 510C730 450 790 420 776 350C830 390 850 440 838 510Z', '#f9a9ff').path('M782 510C770 470 806 450 804 410C826 440 832 470 822 510Z', '#fff0ff');
    p.at(470, 640, 1, () => p.path('M-34 0L-12-60V-104H12V-60L34 0Z', '#8ff0d2', 'fill-opacity=".8"')).at(1090, 640, 1, () => p.circle(0, -36, 36, '#ffd27a', 0.8).rect(-9, -106, 18, 46, '#ffd27a', 0.8)).at(1180, 640, 1, () => p.path('M-46-6Q0-26 46-6L40 0H-40Z', '#eee0f2').path('M-46-10Q0-30 46-10', '#cbb4d4'));
    p.path('M-20 820H1620V920H-20Z', '#14071d').party(600, 890, 1.35, '#090210', '#f0a8fa').dust(60, '#ffd9ff', { y0: 100, y1: 640 });
    return { tone: ['#10051a', '#2b1238', '#f0cff5', '#f08cff'], lights: [[50, 50, 22, '#f59bff']], air: 'embers' };
  },
  treasure: p => {
    p.sky([[0, '#2d1d06'], [1, '#7d5610']]).glow(800, 520, 680, '#ffd96a', 0.7).blocks(0, 0, W, 620, 6, '#1d1203', 0.4, 4).flip(() => p.pillar(210, -10, 700, 110, '#211504', '#d39a2b', 1));
    p.path('M120 760Q420 470 800 440 1180 470 1480 760Z', '#a8720f').path('M260 760Q520 540 800 516 1080 540 1340 760Z', '#e0a722');
    for (let i = 0; i < 260; i++) { const a = p.rnd(-1, 1), x = 800 + a * 660, top = 440 + Math.abs(a) ** 1.7 * 310, y = p.rnd(top + 14, 790); p.ell(x, y, p.rnd(8, 15), p.rnd(4, 7), ['#ffe68a', '#f4c03a', '#8a5a08', '#fff6c9'][Math.floor(p.r() * 4)], 0.9); }
    p.rect(742, 330, 116, 130, '#3a2607').rect(726, 318, 148, 18, '#6d4a10').line('M690 360h-40M910 360h40', '#ffe68a', 3, 0.4).path('M756 318q44-26 88 0', '#1d1203');
    p.line('M1040 590L1150 330', '#fff6d6', 12).line('M1030 540l60 26', '#8a5a08', 14).circle(560, 560, 46, '#8a5a08').circle(560, 560, 30, '#ffe68a', 0.7).path('M-20 780H1620V920H-20Z', '#1a1003').party(800, 880, 1.4, '#0c0701', '#ffe08a').dust(70, '#fff3b8', { y0: 200, y1: 740, r: 3.4 });
    return { tone: ['#130c02', '#34230a', '#fbe3a2', '#ffc83a'], lights: [[50, 58, 30, '#ffd96a']], air: 'dust' };
  },

  camp: p => {
    p.sky([[0, '#35576b'], [0.55, '#d79a86'], [1, '#e9c3a0']]).glow(1120, 430, 460, '#ffe9c4', 0.9).circle(1120, 420, 46, '#fff3dc');
    p.path('M-20 520L140 360 260 430 420 270 560 400 700 330 860 460 1010 380 1180 470 1330 350 1480 440 1620 330V920H-20Z', '#8a7c8c').path('M-20 600L180 480 380 560 560 470 760 570 980 500 1200 580 1400 490 1620 560V920H-20Z', '#5b5f78');
    p.rect(0, 610, W, 300, '#8fa6ae').ripples(620, 800, '#fff0da', 0.6, 46).glow(1120, 640, 300, '#ffe9c4', 0.6, 60);
    for (let i = 0; i < 16; i++) p.pine(p.rnd(0, 640) * 1, 640 + i * 3, p.rnd(120, 230), i < 8 ? '#3b4a60' : '#2a3549');
    p.path('M-20 120C240 90 500 160 690 300C720 340 640 360 560 350C420 340 380 420 360 520L340 900H-20Z', '#1c2434').line('M-20 128C240 98 500 166 686 300', '#d79a86', 8, 0.5).path('M-20 720C300 680 620 700 880 760S1380 860 1620 820V920H-20Z', '#1b2130');
    p.path('M420 742L520 560 640 742Z', '#a5605a').path('M520 560L640 742H560Z', '#70403f').line('M520 548V566', '#1b2130', 6).rect(690, 712, 64, 44, '#57413c').rect(764, 722, 56, 36, '#6b4e44');
    p.line('M856 770l60-22M866 748l52 24', '#0f131d', 11).line('M888 742q-10-40 8-70t-4-70', '#dfe5ea', 9, 0.35).party(1010, 812, 1.4, '#0b0e17', '#f2b99e').dust(20, '#fff');
    return { tone: ['#10141f', '#262f42', '#f0d9c8', '#f0a07e'], lights: [[70, 47, 22, '#ffe9c4']], air: 'mist' };
  },
  'cave-mouth': p => {
    p.sky([[0, '#9fb9c0'], [1, '#5f8791']]).path('M-20-20H1620V640C1400 560 1300 660 1180 600L420 610C300 660 160 560-20 640Z', '#4b6f7b');
    for (let i = 0; i < 7; i++) p.line(`M-20 ${n1(80 + i * 78 + p.rnd(-10, 10))}C300 ${n1(60 + i * 80)} 500 ${n1(120 + i * 74)} 800 ${n1(70 + i * 80)}S1300 ${n1(110 + i * 76)} 1620 ${n1(70 + i * 80)}`, '#365763', 7, 0.5);
    p.path('M470 720C420 560 470 330 600 220C700 130 880 120 980 210C1110 320 1180 560 1130 720Z', '#2aa7c4').path('M506 720C462 570 506 356 622 256C712 176 872 168 960 246C1076 350 1136 570 1096 720Z', '#1c6d86').path('M548 720C512 590 548 396 648 306C726 238 856 232 934 298C1032 388 1086 590 1054 720Z', '#0c3241').path('M610 720C584 620 612 470 690 396C744 348 836 344 890 392C966 466 1006 620 986 720Z', '#05161f');
    for (let i = 0; i < 90; i++) { const a = p.rnd(Math.PI * 1.02, Math.PI * 1.98), q = p.rnd(0.96, 1.07), x = 800 + Math.cos(a) * 345 * q, y = 700 + Math.sin(a) * 560 * q; p.circle(x, y, p.rnd(5, 17), ['#39c6e0', '#7fe6f2', '#1f8ba8'][Math.floor(p.r() * 3)], 0.85); }
    p.glow(800, 560, 260, '#3fd0ee', 0.35).ground(712, 20, '#2c4750').ground(770, 16, '#1b3039');
    for (let i = 0; i < 26; i++) { const x = p.rnd(0, W), y = p.rnd(760, 880); p.line(`M${n1(x)} ${n1(y)}q${n1(p.rnd(-20, 20))}-30 ${n1(p.rnd(-40, 40))}-${n1(p.rnd(30, 70))}`, '#4d6a55', 4, 0.8); }
    p.party(800, 850, 1.45, '#08141a', '#8fe3f2', '#8fb8ff');
    return { tone: ['#07151c', '#173039', '#d3ecf1', '#43d3ee'], lights: [[50, 60, 20, '#3fd0ee']], air: 'mist' };
  },
  cave: p => {
    p.sky([[0, '#2c1a12'], [1, '#8a4a20']]).glow(980, 640, 560, '#ff9a4a', 0.6);
    p.cave(820, 480, 560, 330, 0.11, '#6b3a1e').spikes(190, 12, 130, '#6b3a1e', 420, 1200).cave(800, 490, 720, 400, 0.1, '#43230f').spikes(110, 14, 170, '#43230f', 200, 1400).cave(800, 500, 880, 470, 0.08, '#24110a').spikes(20, 12, 180, '#24110a');
    p.ground(740, 24, '#2f170c').line('M1080 766q60-16 130 4t120-6', '#ffcf6b', 9).glow(1180, 760, 260, '#ffb74f', 0.8, 90);
    for (let i = 0; i < 6; i++) p.line(`M${1090 + i * 40} 752q${n1(p.rnd(-30, 30))}-70 ${n1(p.rnd(-10, 20))}-130t${n1(p.rnd(-20, 20))}-120`, '#9fc7ff', 7, 0.28);
    for (const [x, y, s] of [[420, 760, 1.1], [640, 742, 0.9], [300, 820, 1.3]]) p.at(x, y, s, () => p.path('M-90 20C-96-24-50-40 0-38S92-30 96 4C100 30 60 34 0 34S-86 40-90 20Z', '#170a05').line('M-60-22q10 26 2 50M-26-32q10 30 2 62M10-34q10 30 2 64M44-30q8 28 2 56', '#a5582a', 5, 0.7).line('M78-18l18-40M90-12l34-26M96-58l-10-12M96-58l12-10', '#170a05', 8));
    for (let i = 0; i < 9; i++) p.ell(1380 + p.rnd(-50, 50), 740 + p.rnd(-34, 16), 19, 25, '#e7b98a', 0.85);
    p.party(820, 866, 1.3, '#0e0502', '#ffb573').dust(60, '#ffdba6');
    return { tone: ['#130805', '#351b0e', '#f5d3ac', '#ff9b45'], lights: [[73, 84, 22, '#ffb74f']], air: 'embers' };
  },
  'cave-narrow': p => {
    p.sky([[0, '#b9d0ea'], [1, '#4e6f9c']]).glow(800, 560, 380, '#eef5ff', 0.8);
    p.cave(800, 520, 210, 420, 0.13, '#45658f').cave(790, 520, 300, 480, 0.12, '#2f4a70').cave(810, 530, 410, 540, 0.1, '#1e3352').spikes(0, 16, 300, '#1e3352', 380, 1240).cave(800, 540, 560, 620, 0.09, '#111f35').spikes(-10, 12, 380, '#111f35', 200, 1400);
    p.path('M500 800C470 690 520 600 610 610C700 622 724 700 700 800Z', '#0c1728').path('M902 800C880 690 924 590 1010 594C1096 600 1140 690 1120 800Z', '#0c1728').line('M516 690Q560 620 620 620M918 680Q950 604 1012 604', '#9dbde6', 6, 0.7);
    p.path('M900 190L1320 150V210L980 236Z', '#0c1728').at(1030, 196, 0.72, () => p.path('M-22 0Q-30-46 0-52 30-46 22 0Z', '#05090f').circle(0, -64, 13, '#05090f').circle(-5, -65, 2.6, '#ff3b2f').circle(5, -65, 2.6, '#ff3b2f').line('M18-36L52-62', '#05090f', 7)).glow(1030, 150, 40, '#ff3b2f', 0.5);
    p.path('M960 236L940 380 918 236Z', '#0c1728').ground(800, 12, '#0a1322').line('M560 830q100-16 200-6M840 836q90-12 190-4', '#3d5b86', 5, 0.7).party(800, 872, 1.15, '#04080f', '#c9ddf7', '#7fb0ff').dust(30, '#e8f2ff', { x0: 500, x1: 1100 });
    return { tone: ['#080f1b', '#1b2c46', '#d3e2f6', '#82b2ff'], lights: [[47, 84, 16, '#7fb0ff']], air: 'dust' };
  },
  bats: p => {
    p.sky([[0, '#3d3550'], [1, '#a78bb0']]).glow(760, 420, 520, '#f2dcef', 0.7);
    p.cave(760, 470, 560, 350, 0.1, '#6d5a7d').spikes(160, 16, 190, '#6d5a7d', 320, 1240).cave(780, 480, 700, 420, 0.09, '#473a58').spikes(80, 18, 230, '#473a58', 160, 1440).cave(800, 490, 850, 480, 0.08, '#271f35').spikes(0, 18, 260, '#271f35');
    for (let i = 0; i < 90; i++) { const x = p.rnd(260, 1360), y = 110 + Math.abs(x - 800) * 0.12 + p.rnd(0, 250) * p.r(); bat(p, x, y, p.rnd(0.5, 1.5), i % 3 ? '#1a1324' : '#2c223c'); }
    for (let i = 0; i < 15; i++) { const y = 380 + i * 27; p.line(`M-20 ${n1(y)}C${n1(90 + p.rnd(-20, 60))} ${n1(y + p.rnd(-50, 20))} ${n1(190 + p.rnd(-30, 60))} ${n1(y + 70)} ${n1(250 + p.rnd(-60, 60))} ${n1(y + p.rnd(60, 170))}`, '#efe3ee', p.rnd(9, 20), 0.9); }
    p.ground(760, 20, '#1d1628'); for (let i = 0; i < 50; i++) p.ell(p.rnd(0, W), p.rnd(780, 890), p.rnd(20, 70), p.rnd(4, 10), '#e6dbe6', p.rnd(0.15, 0.5));
    p.party(820, 868, 1.35, '#0b0712', '#f4dff0', '#ffc978');
    return { tone: ['#0f0a17', '#2a2138', '#eddcea', '#ffc978'], lights: [[49, 80, 18, '#ffc978']], air: 'dust' };
  },
  'tree-cave': p => {
    p.sky([[0, '#0a2a33'], [1, '#17606a']]).glow(800, 430, 640, '#8fe8dc', 0.55);
    p.cave(800, 470, 690, 400, 0.08, '#0f434d').spikes(90, 12, 120, '#0f434d', 200, 1400);
    p.add('<g>'); for (let i = 0; i < 12; i++) { const a = -0.9 + i * 0.16; p.line(`M800 120C${n1(800 + a * 260)} 90 ${n1(800 + a * 420)} 60 ${n1(800 + a * 560)} -20`, '#2a0f16', n1(22 - Math.abs(a) * 12)); } p.add('</g>');
    const tips = []; for (const lean of [0.5, -0.5, 0.06]) { p.tree(800, 90, -560, '#2a0f16', { spread: 0.46, depth: 6, width: 46, lean, leaf: '#e23b4e', leafR: 21 }); tips.push(...p.tips); }
    for (const [x, y] of tips.filter((_, i) => i % 5 === 0)) p.line(`M${n1(x)} ${n1(y)}v16`, '#2a0f16', 3).path(`M${n1(x)} ${n1(y + 12)}c-16 4-20 34 0 46c20-12 16-42 0-46z`, '#ff7a5c').glow(x, y + 34, 46, '#ff8a6a', 0.35);
    p.cave(800, 500, 880, 480, 0.07, '#06222a').path('M-20 740H1620V920H-20Z', '#082a33').ell(800, 800, 470, 66, '#1f8b91').ell(800, 804, 430, 52, '#49c3c1', 0.4).ripples(770, 840, '#c9fff4', 0.55, 30, 400, 1200).ell(800, 800, 200, 20, '#e23b4e', 0.25);
    for (const [x, y, a] of [[330, 800, 4], [470, 838, -3]]) p.add(`<g transform="translate(${x} ${y}) rotate(${a})">`).path('M-76 6C-70-14-30-18 0-16S64-14 84-2L82 8H-70Z', '#031218').circle(-86, -2, 13, '#031218').add('</g>');
    p.party(1180, 866, 1.35, '#031218', '#9ff0e4', '#ffc873').dust(60, '#e0fff8');
    return { tone: ['#041419', '#0d323a', '#cdf3ec', '#ff6f5e'], lights: [[72, 82, 16, '#ffc873']], air: 'petals' };
  },
  den: p => {
    p.sky([[0, '#5c2c26'], [1, '#c26a45']]).glow(800, 470, 620, '#ffc48a', 0.65);
    const swirl = (x, y, s, c, turn = 1) => { let d = `M${x} ${y}`; for (let i = 1; i < 26; i++) { const a = i * 0.52 * turn, r = i * 4.6 * s; d += `L${n1(x + Math.cos(a) * r)} ${n1(y + Math.sin(a) * r)}`; } p.line(d, c, 11 * s, 0.85); };
    swirl(330, 260, 1.2, '#ffe0a8'); swirl(620, 190, 0.85, '#3ba39a', -1); swirl(1000, 210, 1, '#e9473a'); swirl(1270, 280, 1.15, '#ffe0a8', -1); swirl(820, 330, 0.7, '#ffe0a8');
    for (const [x, y] of [[470, 380], [540, 372], [610, 384]]) p.at(x, y, 0.55, () => p.ell(0, 0, 44, 17, '#3ba39a').circle(50, -6, 18, '#3ba39a').circle(56, -9, 5, '#fff2d4').line('M-44 0q-34 10-52-8', '#3ba39a', 9));
    p.at(1080, 410, 0.6, () => p.tree(0, -110, -150, '#7c2f22', { depth: 4, width: 14, leaf: '#e9473a', leafR: 12 }));
    p.cave(800, 480, 800, 430, 0.07, '#6e3226').cave(800, 500, 920, 500, 0.06, '#38150f').ground(716, 16, '#471c14');
    const olm = (x, y, s, c, look = 1) => p.at(x, y, s, () => p.add(`<g transform="scale(${look} 1)">`).path('M-110 20C-112-26-60-46-6-44C30-42 50-30 62-22C80-44 118-46 128-20C136 2 112 22 84 20L70 26H-96Z', c).line('M-106 14C-150 20-176 2-190-20', c, 14).line('M84-32q-10-26-28-30M92-38q-2-24-16-34M78-26q-20-12-34-8', '#ff8f86', 6).line('M-50 22l-12 20M30 24l6 20', c, 10).line('M108 2q12 4 18-4', '#b9877a', 3).add('</g>'));
    olm(420, 760, 1.15, '#f2cdbb'); olm(1180, 752, 1.2, '#eec3b0', -1); olm(800, 736, 0.85, '#dcaa98'); olm(260, 842, 1.3, '#f8dccd'); olm(1370, 846, 1.25, '#f6d6c6', -1);
    p.party(800, 890, 1.15, '#190704', '#ffd2a0').dust(40, '#ffe9c8');
    return { tone: ['#1a0805', '#431a12', '#fbdcc4', '#ff9a5e'], lights: [[50, 50, 30, '#ffc48a']], air: 'dust' };
  },
  dam: p => {
    p.sky([[0, '#1c0a10'], [1, '#5a1a22']]).glow(800, 330, 560, '#e8606a', 0.4);
    p.path('M430 90C560 50 1040 50 1170 90L1200 560H400Z', '#6b4a3a').path('M430 90C560 50 1040 50 1170 90L1174 150C1040 110 560 110 426 150Z', '#a87a5a');
    for (let i = 0; i < 9; i++) p.line(`M${410 + p.rnd(-6, 6)} ${n1(180 + i * 42)}q390 ${n1(p.rnd(-26, 26))} 780 ${n1(p.rnd(-8, 8))}`, '#4a3026', 6, 0.6);
    for (const [x, y, l] of [[560, 210, 350], [690, 300, 260], [820, 180, 380], [960, 260, 300], [1060, 340, 220]]) p.line(`M${x} ${y}q${n1(p.rnd(-16, 16))} ${n1(l / 2)} 0 ${l}`, '#9fd7e8', 8, 0.75).line(`M${x + 6} ${y}v${l}`, '#e6fbff', 2.5, 0.7).glow(x, y, 40, '#bff0ff', 0.5);
    p.cave(800, 440, 620, 430, 0.07, '#2e0e14').spikes(40, 14, 170, '#2e0e14', 240, 1360).cave(800, 470, 800, 500, 0.07, '#17060a').ground(690, 18, '#220a0f').ell(800, 720, 420, 32, '#5f8f9f', 0.5).ripples(700, 740, '#d2f4ff', 0.5, 20, 430, 1170);
    const beast = (x, y, s, k = 1) => p.at(x, y, s, () => p.add(`<g transform="scale(${k} 1)">`).path('M-60 150C-70 70-74 10-40-30C-20-58 30-62 50-34C74-4 64 40 58 80L70 150H36L20 96-10 100-26 150Z', '#0a0204').path('M20-44C26-82 70-92 96-70C116-52 112-22 86-14L50-12Z', '#0a0204').path('M66-26l40 8-12 12zM72-22l6 14M84-20l5 14', '#ffd9d4').line('M-44-14L-112 50-120 96M48 10L112 60 132 108', '#0a0204', 20).line('M-120 96l-16 22M-120 96l0 28M-120 96l14 24M132 108l-10 24M132 108l8 26M132 108l22 16', '#0a0204', 7).circle(78, -56, 6.5, '#ff2e3c').glow(78, -56, 60, '#ff2e3c', 0.8).line('M30-60q-16-20-34-20M36-72q-10-20-26-26', '#a3202c', 7).add('</g>'));
    beast(500, 560, 1.15); beast(1120, 556, 1.2, -1); beast(820, 540, 0.9);
    for (let i = 0; i < 16; i++) p.line(`M${n1(p.rnd(260, 1340))} ${n1(p.rnd(760, 850))}l${n1(p.rnd(-46, 46))} ${n1(p.rnd(-14, 14))}`, '#e3c9b8', 7, 0.6);
    p.party(800, 890, 1.2, '#050102', '#ff8f8f', '#ffb35a');
    return { tone: ['#0e0305', '#2e0e14', '#f3cfc8', '#ff5a5f'], lights: [[47, 84, 15, '#ffb35a']], air: 'drips' };
  },
  well: p => {
    p.sky([[0, '#e6efd6'], [0.3, '#7d9a78'], [1, '#24382f']]).glow(800, 40, 520, '#fbfff0', 1);
    for (let i = 0; i < 9; i++) { const k = i / 8, w = 260 + k * 760, y = 20 + k * 560; p.line(`M${n1(800 - w / 2)} ${n1(y)}Q800 ${n1(y + 50 + k * 50)} ${n1(800 + w / 2)} ${n1(y)}`, '#22362c', n1(5 + k * 8), 0.55); }
    p.path('M-20-20H640C560 160 460 380 260 600V920H-20Z', '#1a2c25').path('M1620-20H960C1040 160 1140 380 1340 600V920H1620Z', '#1a2c25').blocks(0, 0, 330, 640, 6, '#0d1813', 0.5, 4).blocks(1290, 0, 330, 640, 6, '#0d1813', 0.5, 4);
    p.rays(800, -40, '#f6ffe2', 0.5, [[72, 9], [86, 12], [102, 7]], 860).path('M-20 690Q800 620 1620 690V920H-20Z', '#16251f').ell(800, 760, 420, 56, '#7fa07f', 0.5);
    p.rect(960, 690, 330, 46, '#4a6256').path('M950 690q170-36 350 0v18H950z', '#cfd6b6').at(1050, 690, 1.5, () => p.path('M-44 0C-50-60-30-92 0-92S50-60 44 0Z', '#4f8a4a').circle(0, -108, 24, '#62a25a').circle(-9, -114, 7, '#f4ffd8').circle(9, -114, 7, '#f4ffd8').circle(-9, -114, 3, '#13210f').circle(9, -114, 3, '#13210f').path('M-20-100C-26-40-16 10 2 40C18 10 26-40 20-100Q0-84-20-100Z', '#f0f4e2').line('M-38-46L-66-6M38-46L66-10', '#4f8a4a', 12).line('M-66-6l-10 10M-66-6l0 14M-66-6l10 10M66-10l-8 12M66-10l2 14M66-10l12 8', '#4f8a4a', 4));
    for (let i = 0; i < 6; i++) p.path(`M${470 + i * 34} 742h22l-4 22h-14z`, '#eef3df'); p.path('M330 700h80l-10 74h-60z', '#3c5046').ell(370, 700, 40, 9, '#8fa697');
    p.party(700, 872, 1.3, '#08110d', '#e3f2c8').dust(70, '#fbffe6', { x0: 480, x1: 1120, y0: 60, y1: 740 });
    return { tone: ['#0a1410', '#1e3129', '#e3efd2', '#a5d86a'], lights: [[50, 8, 30, '#fbfff0']], air: 'dust' };
  },

  manor: p => {
    p.sky([[0, '#4a4a78'], [0.55, '#9a8fb5'], [1, '#d5c4cf']]).glow(1160, 220, 380, '#fff4e6', 0.8).circle(1160, 210, 58, '#fff6ea');
    for (let i = 0; i < 24; i++) p.pine(p.rnd(-40, 1640), 690, p.rnd(160, 330), '#77709c');
    p.path('M380 700V370L330 378 470 190 560 290V240L690 90 820 240V300L900 220 1000 330V300L1110 180 1250 372 1200 366V700Z', '#2b2848').path('M470 190L330 378 380 370 470 246 560 340V290ZM690 90L560 240V300L690 150 820 300V240ZM1110 180L1000 300V344L1110 236 1200 366 1250 372Z', '#46406c');
    p.rect(540, 130, 34, 120, '#2b2848').rect(1010, 190, 30, 90, '#2b2848').line('M690 90V50M1110 180v-34', '#2b2848', 6);
    for (const [x, y, w, h, on] of [[450, 480, 54, 110, 0], [600, 440, 54, 120, 0], [690, 260, 46, 86, 1], [780, 440, 54, 120, 0], [930, 450, 54, 110, 0], [1110, 460, 60, 120, 0], [1110, 320, 42, 76, 0], [470, 330, 38, 64, 0]]) gothic(p, x, y + h / 2, w, h, '#1b1933', on ? '#ffdf9a' : '#5b6a96', '#1b1933');
    p.glow(690, 262, 130, '#ffdf9a', 0.6).rect(590, 590, 210, 110, '#1b1933').path('M570 594L695 520 820 594Z', '#37325a').rect(640, 606, 50, 94, '#b3273c').rect(700, 606, 50, 94, '#b3273c').circle(684, 656, 4, '#ffdf9a').circle(706, 656, 4, '#ffdf9a');
    for (let i = 0; i < 70; i++) { const x = p.rnd(380, 1200); p.circle(x, 700 - p.rnd(0, 190) * p.r(), p.rnd(7, 22), ['#3b6b8f', '#4f8bb0', '#2b4f72'][Math.floor(p.r() * 3)], 0.85); }
    p.path('M-20 690C300 660 560 700 800 696S1300 670 1620 696V920H-20Z', '#3a3557').path('M560 920C600 820 640 740 655 700H740C760 750 820 830 900 920Z', '#8f84a5').mist(742, 90, '#dcd0dc', 0.55);
    p.tree(150, 900, 820, '#15132a', { spread: 0.5, depth: 7, width: 46, lean: 0.1 }).tree(1490, 920, 760, '#15132a', { spread: 0.52, depth: 7, width: 40, lean: -0.12 }).party(760, 872, 1.3, '#0d0b1c', '#e6d8e4', '#ffc878');
    return { tone: ['#0e0c1e', '#2a2645', '#e9dfe9', '#ffcf7d'], lights: [[43, 29, 9, '#ffdf9a']], air: 'mist' };
  },
  gates: p => {
    p.sky([[0, '#7d8794'], [1, '#c9ccc6']]).glow(800, 430, 560, '#f2f1e6', 0.8);
    for (let i = 0; i < 22; i++) p.pine(p.rnd(0, W), 640, p.rnd(200, 380), '#8d97a0');
    p.path('M600 560V430L570 434 660 330 740 400 800 320 880 410 950 340 1030 434 1000 430V560Z', '#7b8590').mist(560, 130, '#d3d5cf', 0.8);
    p.flip(() => { p.path(`M-20 920V300L${p.crag(-20, 520, 290, 26, 30).join('L')}L560 320V920Z`, '#35443b'); for (let i = 0; i < 80; i++) p.circle(p.rnd(0, 550), p.rnd(290, 860), p.rnd(12, 40), ['#2b382f', '#3f5145', '#4c6152'][Math.floor(p.r() * 3)], 0.55); p.rect(530, 220, 76, 700, '#232a2b').rect(518, 200, 100, 30, '#2d3637').path('M530 200h76l-38-56z', '#232a2b').circle(568, 132, 20, '#232a2b'); });
    const leaf = (x0, x1, t) => { let d = ''; for (let i = 0; i <= 5; i++) { const k = i / 5, x = x0 + (x1 - x0) * k, top = 300 - Math.sin((x - 606) / 388 * Math.PI) * 120 + t; d += `M${n1(x)} ${n1(top)}V850M${n1(x - 7)} ${n1(top + 4)}L${n1(x)} ${n1(top - 26)}L${n1(x + 7)} ${n1(top + 4)}`; } d += `M${x0} 420H${x1}M${x0} 700H${x1}M${x0} 830H${x1}`; for (let i = 0; i < 5; i++) { const x = x0 + (x1 - x0) * (i + 0.5) / 5; d += `M${n1(x - 13)} 560a13 13 0 1 0 26 0a13 13 0 1 0-26 0`; } p.line(d, '#151a1b', 8); };
    leaf(612, 770, 0); leaf(856, 990, 8);
    p.add('<path d="M606 300Q800 70 994 300" fill="none" stroke="#151a1b" stroke-width="12"/>').add('<path id="lw" d="M600 262Q800 20 1000 262" fill="none"/><text font-family="Piazzolla,Georgia,serif" font-weight="800" font-size="52" fill="#151a1b" letter-spacing="9" text-anchor="middle"><textPath href="#lw" startOffset="50%">ЛОКВУД</textPath></text>');
    p.mist(820, 150, '#dfe0da', 0.85).party(740, 884, 1.45, '#14191a', '#f3f2e8', '#ffcf86').mist(900, 70, '#e4e5df', 0.7);
    return { tone: ['#14191a', '#2f3a38', '#eceee6', '#e9c27a'], lights: [[44, 84, 18, '#ffcf86']], air: 'mist' };
  },
  ruins: p => {
    p.sky([[0, '#4f4a5c'], [1, '#b08a80']]).glow(1050, 360, 420, '#f7d9c0', 0.6);
    for (let i = 0; i < 20; i++) p.pine(p.rnd(0, W), 620, p.rnd(160, 320), '#6d6070').mist(620, 80, '#c6a79c', 0.5);
    p.path('M300 730V360L340 330 360 390 430 350V460L520 440V560L590 540 620 620 700 600V730Z', '#241e28').path('M980 730V560L1040 540 1060 440 1130 470V380L1200 340 1220 300 1260 330V730Z', '#241e28').line('M300 360L760 220M430 350L820 300M520 440L1000 380', '#1a151d', 20).line('M1060 440L800 300', '#1a151d', 16);
    gothic(p, 380, 620, 70, 130, '#1a151d', '#b08a80'); gothic(p, 1180, 600, 70, 130, '#1a151d', '#b08a80');
    p.rect(800, 560, 130, 170, '#100c12').rect(815, 590, 100, 60, '#ff7a3c', 0.75).glow(865, 620, 190, '#ff7a3c', 0.6).rect(846, 300, 36, 262, '#100c12').line('M820 606h90M820 628h90', '#100c12', 6).ground(728, 16, '#1b161f');
    for (let i = 0; i < 40; i++) { const x = p.rnd(260, 1320), y = p.rnd(730, 800); p.add(`<rect x="${n1(x)}" y="${n1(y)}" width="${n1(p.rnd(18, 70))}" height="${n1(p.rnd(10, 26))}" fill="#0e0b11" transform="rotate(${n1(p.rnd(-30, 30))} ${n1(x)} ${n1(y)})"/>`); }
    p.path('M620 780l14-22 18 6 10 20-18 16z', '#e8213f').glow(638, 780, 90, '#ff3654', 0.75).party(1060, 876, 1.4, '#0a070c', '#f2c3ad', '#ffb468').dust(70, '#ffc39a', { y0: 250, y1: 800 });
    return { tone: ['#110d14', '#2a2230', '#efd8cd', '#ff8a4f'], lights: [[54, 69, 14, '#ff7a3c'], [40, 87, 6, '#ff3654']], air: 'embers' };
  },
  ballroom: p => {
    p.sky([[0, '#5b2f4a'], [1, '#b4708a']]).glow(800, 420, 620, '#ffd7df', 0.55);
    p.flip(() => { for (const x of [110, 330, 550]) gothic(p, x, 600, 150, 440, '#3a1b31', '#9fb6d8', '#3a1b31'); p.pillar(222, 40, 640, 46, '#402036', '#f0b2c2', 1).pillar(442, 40, 640, 46, '#402036', '#f0b2c2', 1); });
    p.rect(0, 0, W, 90, '#331729').rect(0, 90, W, 10, '#f0b2c2', 0.6).path('M-20 640H1620V920H-20Z', '#4a2440').path('M500 640H1100L1500 920H100Z', '#7c4462');
    let d = ''; for (let i = -7; i <= 7; i++) d += `M${800 + i * 46} 640L${800 + i * 150} 920`; for (const y of [662, 694, 738, 796, 868]) d += `M0 ${y}H1600`; p.line(d, '#c98aa2', 3, 0.35);
    p.ell(800, 762, 250, 62, '#e8b6a0', 0.6).add('<ellipse cx="800" cy="762" rx="250" ry="62" fill="none" stroke="#fff0e4" stroke-width="5" stroke-opacity=".7"/>').path('M790 806C770 780 760 766 782 742L770 728 796 722 830 716 804 736C820 760 830 784 842 806Z', '#6e2f4c');
    p.line('M800 90V230', '#1c0b17', 8).path('M640 250Q800 200 960 250L930 276Q800 240 670 276Z', '#1c0b17').line('M640 250v-40M720 236v-40M880 236v-40M960 250v-40', '#1c0b17', 7);
    vines(p, 640, 960, 250, 26, 360, '#2b6fa0', '#57a8d8'); vines(p, 690, 910, 250, 12, 430, '#1d4d78', '#3b8fc4');
    for (const [x, y] of [[300, 720], [420, 760], [330, 806], [470, 850]]) p.ell(x, y, 42, 15, '#3f8fbf', 0.9).ell(x + 8, y - 3, 26, 8, '#7cc4e8', 0.8);
    p.party(1130, 884, 1.4, '#150711', '#ffc9d6', '#ffcb7d').dust(50, '#ffe6ec');
    return { tone: ['#170913', '#3a1b31', '#f8dbe3', '#5db4e6'], lights: [[69, 84, 16, '#ffcb7d']], air: 'dust' };
  },
  greenhouse: p => {
    p.sky([[0, '#f4efc2'], [0.5, '#a9cf9a'], [1, '#3f7a5c']]).glow(800, 180, 600, '#fffbe0', 0.9);
    const glass = ['#f7b267', '#8fd3c7', '#f4845f', '#c7e59b', '#f7e08a', '#7fb8d6'];
    for (let i = -4; i < 4; i++) for (let r = 0; r < 3; r++) { const a = Math.PI * (i + 4) / 8, b = Math.PI * (i + 5) / 8, r1 = 260 + r * 190, r2 = r1 + 190; p.path(`M${n1(800 - Math.cos(a) * r1)} ${n1(560 - Math.sin(a) * r1 * 0.92)}L${n1(800 - Math.cos(a) * r2)} ${n1(560 - Math.sin(a) * r2 * 0.92)}L${n1(800 - Math.cos(b) * r2)} ${n1(560 - Math.sin(b) * r2 * 0.92)}L${n1(800 - Math.cos(b) * r1)} ${n1(560 - Math.sin(b) * r1 * 0.92)}Z`, glass[(i + 8 + r * 2) % 6], `fill-opacity="${n1(p.rnd(0.25, 0.6))}" stroke="#1d3f33" stroke-width="9"`); }
    p.path('M540 560A260 240 0 0 1 1060 560V700H540Z', '#eaf3cd', 'fill-opacity=".55" stroke="#1d3f33" stroke-width="9"').line('M800 320V700M670 350V700M930 350V700M540 620H1060', '#1d3f33', 7).rect(0, 560, W, 20, '#1d3f33');
    const big = (x, y, s, c, n = 9) => { for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * 2.6, l = p.rnd(150, 270) * s, ex = x + Math.sin(a) * l, ey = y - Math.cos(a) * l; p.path(`M${n1(x)} ${n1(y)}Q${n1((x + ex) / 2 - Math.cos(a) * 46 * s)} ${n1((y + ey) / 2 - Math.sin(a) * 46 * s)} ${n1(ex)} ${n1(ey)}Q${n1((x + ex) / 2 + Math.cos(a) * 46 * s)} ${n1((y + ey) / 2 + Math.sin(a) * 46 * s)} ${n1(x)} ${n1(y)}Z`, c); } };
    big(190, 760, 1.3, '#2e6b4d'); big(1410, 760, 1.35, '#2e6b4d'); big(430, 800, 1, '#215440'); big(1180, 800, 1.05, '#215440'); big(60, 860, 1.5, '#143a2c'); big(1560, 870, 1.5, '#143a2c'); big(640, 850, 0.7, '#143a2c'); big(980, 850, 0.7, '#143a2c');
    for (let i = 0; i < 22; i++) { const x = p.rnd(60, 1540), y = p.rnd(560, 800); for (let k = 0; k < 6; k++) p.ell(x + Math.cos(k * 1.05) * 13, y + Math.sin(k * 1.05) * 13, 9, 9, i % 2 ? '#ffd84f' : '#f4845f'); p.circle(x, y, 7, '#5a2d5f'); }
    p.ground(842, 12, '#0e2a20');
    for (const [x, y] of [[360, 836], [1240, 838], [1300, 850]]) p.at(x, y, 0.8, () => p.path('M-20 24Q-26-30 0-34 26-30 20 24Z', '#9be36c').circle(-7, -14, 4, '#12301f').circle(7, -14, 4, '#12301f').line('M-16-24q-14-20-4-32M16-24q14-20 4-32', '#9be36c', 5));
    p.rays(800, 60, '#fffbe0', 0.4, [[62, 10], [84, 12], [108, 9]], 900).party(800, 888, 1.3, '#071a13', '#f3f5c8').dust(60, '#fffbd6');
    return { tone: ['#0a1f17', '#1c4032', '#f0f3cf', '#ffb35a'], lights: [[50, 18, 34, '#fffbe0']], air: 'spores' };
  },
  garden: p => {
    p.sky([[0, '#14213d'], [1, '#3f5a80']]).glow(560, 360, 480, '#b8d0f0', 0.4).dust(60, '#eaf2ff', { y1: 300 });
    for (let i = 0; i < 26; i++) p.tree(p.rnd(0, W), 680, p.rnd(360, 620), '#1b2c4a', { depth: 5, width: 16 });
    p.mist(650, 90, '#7f9cc4', 0.4).rect(150, 560, 640, 130, '#0d1830').rect(140, 548, 660, 18, '#5e7aa6').rect(170, 190, 14, 370, '#0d1830').rect(756, 190, 14, 370, '#0d1830').line('M170 200Q470 240 770 200', '#0d1830', 6);
    for (const [x0, k] of [[176, 1], [764, -1]]) for (let i = 0; i < 6; i++) p.path(`M${x0 + k * i * 26} ${212 + i * 3}q${k * 13} 176 ${k * (i < 3 ? 4 : 20)} 340h${k * 26}q${k * 4}-170 0-336z`, i % 2 ? '#a81f34' : '#7d1526');
    p.rays(1180, 250, '#fff0c0', 0.75, [[158, 13]], 860);
    p.at(430, 556, 1.35, () => p.path('M-16 0L-12-70Q0-84 12-70L16 0Z', '#05080f').circle(0, -92, 12, '#05080f').line('M12-62L46-78', '#05080f', 8)).at(530, 556, 1.35, () => p.path('M-24 0L-10-66Q0-78 10-66L24 0Z', '#05080f').circle(0, -86, 11, '#05080f').line('M-10-58L-40-72', '#05080f', 7));
    p.line('M1180 120V720', '#0a1226', 16).path('M1180 190L1236 290H1124Z', '#eaf6ff').path('M1180 190L1236 290H1180Z', '#9fd0ff').glow(1180, 255, 190, '#fff3cf', 0.75);
    p.ground(690, 12, '#0e1930').at(1390, 760, 1.2, () => { p.path('M-90 0V-84H90V0Z', '#25365a').blocks(-90, -84, 180, 84, 3, '#0a1226', 0.7, 3).ell(0, -84, 92, 20, '#3b5384').ell(0, -84, 72, 13, '#050a14').rect(-88, -250, 12, 170, '#16223f').rect(76, -250, 12, 170, '#16223f').path('M-120-244L0-316 120-244Z', '#16223f').line('M0-250V-130', '#9fb6dc', 4).path('M-20-130h40l-6 36h-28z', '#16223f'); });
    for (let i = 0; i < 7; i++) p.at(280 + i * 92, 800 + Math.abs(i - 3) * -9, 1, () => p.rect(-22, -44, 44, 9, '#060b18').rect(-22, -90, 7, 90, '#060b18').rect(-22, -44, 6, 44, '#060b18').rect(16, -44, 6, 44, '#060b18').line('M-22-90q20-10 40 0v36', '#060b18', 6));
    p.party(960, 876, 1.4, '#03060d', '#c3d8f5', '#ffc878');
    return { tone: ['#070d1b', '#1a2743', '#d8e5f7', '#ffe09a'], lights: [[74, 28, 12, '#fff3cf']], air: 'mist' };
  },
  glade: p => {
    p.sky([[0, '#274a4e'], [1, '#a8c4ae']]).glow(800, 430, 480, '#f4fbe6', 0.95);
    for (let i = 0; i < 30; i++) { const x = p.rnd(0, W); if (Math.abs(x - 800) < 170) continue; p.rect(x, -10, p.rnd(10, 26), 680, '#6f958b', 0.8); }
    p.mist(600, 120, '#e3efd9', 0.6); for (let i = 0; i < 18; i++) { const x = p.rnd(0, W); if (Math.abs(x - 800) < 300) continue; p.rect(x, -10, p.rnd(26, 50), 720, '#3e625f'); }
    p.rays(800, -60, '#fbffec', 0.5, [[76, 8], [88, 7], [100, 6]], 860).path('M-20 690Q800 640 1620 690V920H-20Z', '#4c6b58').ell(800, 730, 420, 56, '#b9d2a8', 0.6);
    for (const [x, y, w, h] of [[800, 690, 120, 80], [700, 716, 110, 70], [900, 714, 116, 74], [640, 744, 100, 52], [966, 744, 104, 54], [760, 740, 130, 66], [856, 748, 120, 60], [800, 634, 92, 60]]) p.path(`M${x - w / 2} ${y + h / 2}C${x - w / 2 - 8} ${y - h * 0.2} ${x - w * 0.2} ${y - h / 2} ${x + 4} ${y - h / 2}S${x + w / 2 + 6} ${y - h * 0.1} ${x + w / 2} ${y + h / 2}Z`, '#26383a').line(`M${x - w * 0.4} ${y - h * 0.02}Q${x - w * 0.2} ${y - h * 0.44} ${x + 4} ${y - h * 0.44}`, '#dcebd0', 5, 0.7);
    p.at(800, 590, 1, () => p.path('M-30 0C-40-70-34-120-14-150H14C34-120 40-70 30 0Q0 18-30 0Z', '#f4fff2', 'fill-opacity=".42"').circle(0, -170, 20, '#f4fff2', 0.5).path('M-22-168C-26-206 26-206 22-168L28-120C16-136-16-136-28-120Z', '#f4fff2', 'fill-opacity=".3"')).glow(800, 480, 210, '#f2fff0', 0.5);
    p.at(1030, 560, 0.9, () => p.path('M0 0q-26-6-34-26 20 6 30 2 2-18 22-20 12 0 16 8l12 5-12 5q-2 20-20 26z', '#fdfffa'));
    p.flip(() => p.tree(90, 930, 980, '#0f2022', { depth: 7, width: 74, spread: 0.42, lean: 0.12 })).party(560, 872, 1.35, '#0b1617', '#f2fbe2', '#ffd58a').dust(50, '#fffff0');
    return { tone: ['#0b1718', '#25403e', '#e6f1dc', '#f0dc8c'], lights: [[50, 52, 16, '#f2fff0']], air: 'mist' };
  },
  rooms: p => {
    p.sky([[0, '#8a6a1c'], [1, '#d6ab3c']]).glow(800, 470, 420, '#fff0b4', 0.6);
    for (let i = 0; i < 20; i++) p.rect(i * 84, 0, 36, 660, '#6e5212', 0.35);
    p.path('M-20-20H430L620 230V620L430 900H-20Z', '#a67f22').path('M1620-20H1170L980 230V620L1170 900H1620Z', '#8d6a19').rect(620, 230, 360, 390, '#e0b94e').path('M430-20H1170L980 230H620Z', '#57400d').path('M620 620H980L1170 920H430Z', '#3c2b0a');
    p.door(800, 620, 150, 300, '#6e5212').rect(736, 330, 128, 290, '#ffd23f').line('M736 330h128v290h-128zM756 360h88v90h-88zM756 480h88v110h-88z', '#a87a10', 6).circle(846, 476, 7, '#57400d').glow(800, 480, 230, '#ffe98a', 0.55);
    p.path('M150 130L350 236V706L150 860Z', '#4a130f').path('M172 170L334 256V692L172 816Z', '#c4302b').line('M200 230l106 54v130l-106 10zM200 480l106-16v180l-106 70z', '#7d1713', 7).circle(318, 480, 9, '#f2d27a');
    p.path('M1450 130L1250 236V706L1450 860Z', '#0e2244').path('M1428 170L1266 256V692L1428 816Z', '#2f6fc4').line('M1400 230l-106 54v130l106 10zM1400 480l-106-16v180l106 70z', '#173f78', 7).circle(1282, 480, 9, '#f2d27a');
    p.line('M398 820L372 360', '#3c2b0a', 13).path('M346 366L394 360 404 262 332 268Z', '#8a5f1a').line('M346 360l-8-86M358 360l-4-92M370 358l2-94M384 358l12-92', '#3c2b0a', 4);
    for (let i = 0; i < 90; i++) { const y = p.rnd(680, 890), k = (y - 620) / 280, x = 800 + p.rnd(-1, 1) * (190 + k * 230); p.ell(x, y, p.rnd(10, 34), p.rnd(4, 10), ['#3f8fbf', '#2c6a94', '#7cc4e8'][Math.floor(p.r() * 3)], 0.75); }
    p.party(800, 880, 1.3, '#1c1304', '#ffe7a0', '#ffd27a');
    return { tone: ['#1a1204', '#4a360c', '#fbeab8', '#ffcf3a'], lights: [[50, 52, 16, '#ffe98a']], air: 'spores' };
  },
  library: p => {
    p.sky([[0, '#1d1a26'], [1, '#54404a']]).glow(800, 430, 460, '#f0c9a4', 0.6);
    const shelf = (x, y, w, h, rows, c, lit) => { p.rect(x, y, w, h, c); const rh = h / rows; for (let r = 0; r < rows; r++) { const by = y + (r + 1) * rh - 9; p.rect(x + 8, by, w - 16, 9, lit, 0.5); let bx = x + 12; while (bx < x + w - 22) { const bw = p.rnd(9, 24), bh = p.rnd(rh * 0.45, rh * 0.82); if (p.r() < 0.84) p.rect(bx, by - bh, bw - 2, bh, ['#7c3b3a', '#3f5a6b', '#8a6a3f', '#4f5a44', '#5d3f5d'][Math.floor(p.r() * 5)], 0.95); bx += bw + (p.r() < 0.1 ? 26 : 0); } } };
    shelf(560, 130, 480, 500, 6, '#241b22', '#b38a72'); p.door(800, 632, 150, 260, '#f0c9a4').door(800, 632, 120, 236, '#fbe2c2');
    p.flip(() => { shelf(330, 50, 250, 650, 6, '#1c151b', '#a37c68'); shelf(-20, -40, 320, 860, 6, '#120d12', '#8a6858'); });
    p.path('M-20 632H1620V920H-20Z', '#1d151a').path('M700 632H900L1180 920H420Z', '#8f6f5f', 'fill-opacity=".5"');
    p.rect(1000, 660, 330, 22, '#0d080c').rect(1020, 682, 20, 140, '#0d080c').rect(1290, 682, 20, 140, '#0d080c'); for (const [x, c] of [[1050, '#d8323f'], [1096, '#a46be0'], [1142, '#dfe9ef'], [1188, '#1b1b22']]) p.path(`M${x - 8} 628h16v8q12 6 12 24h-40q0-18 12-24z`, c).rect(x - 6, 618, 12, 10, '#c9a25e'); p.line('M1246 658q24-60 52-76q-10 50-46 76', '#f4efe2', 5);
    for (let i = 0; i < 14; i++) p.add(`<rect x="${n1(p.rnd(420, 1180))}" y="${n1(p.rnd(740, 850))}" width="44" height="12" fill="${['#7c3b3a', '#3f5a6b', '#8a6a3f'][i % 3]}" transform="rotate(${n1(p.rnd(-9, 9))} 800 800)"/>`);
    vines(p, 300, 620, 40, 9, 200, '#2c6a94', '#57a8d8'); vines(p, 980, 1300, 40, 9, 220, '#2c6a94', '#57a8d8');
    p.party(700, 876, 1.35, '#080508', '#f6cfa8', '#ffc070').dust(60, '#ffe9d0');
    return { tone: ['#0e0a0e', '#2a2028', '#f3dfd0', '#e8a06a'], lights: [[43, 84, 18, '#ffc070']], air: 'dust' };
  },
  bedroom: p => {
    p.sky([[0, '#1a2f2c'], [1, '#4c7466']]).glow(1180, 330, 420, '#d8f5de', 0.6); for (let i = 0; i < 18; i++) p.rect(i * 92 + 10, 0, 4, 640, '#0f1f1d', 0.4);
    gothic(p, 1230, 560, 190, 420, '#0e1c1a', '#cfeed6', '#0e1c1a'); p.path('M1110 120q-40 240 10 460h40q-50-240 0-460zM1350 120q40 240-10 460h-40q50-240 0-460z', '#274b43');
    p.path('M300 620V190Q390 100 480 190V620Z', '#0e1c1a').path('M320 608V200Q390 126 460 200V608Z', '#7fe0b4').path('M320 608V200Q390 126 460 200V608Z', '#103b34', 'fill-opacity=".55"').path('M438 540l22-30v98h-50z', '#0e1c1a').line('M344 260l60-60M350 330l90-96', '#d8fff0', 6, 0.5).glow(390, 400, 240, '#7fe0b4', 0.5);
    p.path('M-20 640H1620V920H-20Z', '#14231f').rect(600, 330, 30, 420, '#0a1412').rect(1010, 330, 30, 420, '#0a1412').circle(615, 322, 20, '#0a1412').circle(1025, 322, 20, '#0a1412').path('M612 350Q820 300 1028 350V410Q820 360 612 410Z', '#3b6a5c');
    p.path('M600 600Q820 560 1040 600V760H600Z', '#2b4d44').path('M640 590C700 560 780 566 830 572S960 566 1000 594L1010 640H630Z', '#dfeee0').path('M700 572C760 546 880 550 950 578L940 606H706Z', '#a8c9b4').circle(690, 574, 22, '#a8c9b4'); vines(p, 640, 1000, 590, 14, 150, '#2c6a94', '#57a8d8');
    for (let i = 0; i < 26; i++) { const x = p.rnd(700, 960); p.line(`M${n1(x)} 580q${n1(p.rnd(-30, 30))}-${n1(p.rnd(20, 60))} ${n1(p.rnd(-20, 20))}-${n1(p.rnd(50, 110))}`, '#3f7a58', 4).ell(x + p.rnd(-20, 20), 500 + p.rnd(-20, 50), 9, 6, '#7fc08a'); }
    p.party(800, 880, 1.25, '#050c0a', '#d6f3dc', '#ffd08a').dust(40, '#eafff0');
    return { tone: ['#081210', '#1c3530', '#dcefe0', '#86e3b6'], lights: [[24, 44, 13, '#7fe0b4']], air: 'dust' };
  },

  // общие места для своих историй
  tavern: p => {
    p.sky([[0, '#4a1f12'], [1, '#a8501f']]).glow(1130, 480, 620, '#ffb65a', 0.75).glow(420, 300, 380, '#ffcf7a', 0.4);
    for (let i = 0; i < 7; i++) p.rect(0, i * 92 + 12, W, 5, '#2b0f08', 0.4); p.rect(0, 0, W, 54, '#220c06').flip(() => p.rect(60, 0, 44, 700, '#220c06').line('M104 180L270 54', '#220c06', 24)).rect(778, 0, 44, 54, '#220c06');
    p.rect(960, 250, 360, 430, '#2b110a').path('M920 250H1360L1310 180H970Z', '#3c1a10').path('M1010 680V450Q1140 350 1270 450V680Z', '#0f0402').flame(1110, 676, 3, '#ff8a2e', '#ffe38a').flame(1180, 676, 2.3, '#ff6a1e', '#ffd05a').line('M1060 680l160-20M1070 662l150 20', '#3c1a10', 18);
    gothic(p, 420, 420, 200, 230, '#220c06', '#35507a', '#220c06'); p.rect(200, 470, 480, 16, '#220c06'); for (let i = 0; i < 9; i++) p.rect(226 + i * 50, 436 - (i % 3) * 8, 24, 34 + (i % 3) * 8, ['#8b5a2e', '#5a7a4a', '#c98a3a'][i % 3]);
    lamp(p, 640, 54, 90, '#1a0804', '#ffc65e'); lamp(p, 860, 54, 60, '#1a0804', '#ffc65e').path('M-20 690H1620V920H-20Z', '#260e07');
    const table = (x, y, s) => p.at(x, y, s, () => p.ell(0, 0, 170, 26, '#6e3517').rect(-14, 0, 28, 110, '#1a0804').ell(0, 112, 70, 12, '#1a0804').rect(-60, -40, 30, 38, '#d9a45a').rect(20, -34, 26, 32, '#d9a45a').ell(-45, -40, 15, 5, '#fff0d0').ell(33, -34, 13, 4, '#fff0d0'));
    table(330, 730, 1); table(720, 760, 1.15); for (const [x, y, s] of [[190, 760, 1.25], [470, 764, 1.2], [560, 800, 1.35], [890, 804, 1.35]]) p.at(x, y, s, () => p.path('M-34 40Q-40-40 0-46 40-40 34 40Z', '#140603').circle(0, -64, 19, '#140603'));
    p.party(1180, 884, 1.5, '#0c0302', '#ffb871').dust(50, '#ffdca0');
    return { tone: ['#170805', '#3d1a0f', '#fbdcb4', '#ffae45'], lights: [[71, 70, 16, '#ff8a2e'], [40, 18, 10, '#ffc65e']], air: 'embers' };
  },
  village: p => {
    p.sky([[0, '#5b3b63'], [0.6, '#e0836c'], [1, '#f5c48a']]).glow(520, 520, 520, '#ffe3a8', 0.9).circle(520, 520, 60, '#fff0cc');
    p.path('M-20 600Q300 470 640 560T1200 520T1620 560V920H-20Z', '#a5606c').path('M-20 660Q400 560 820 640T1620 620V920H-20Z', '#7a4459');
    const house = (x, y, s, c, r, on) => p.at(x, y, s, () => { p.rect(-90, -120, 180, 120, c).path('M-116-112L0-226 116-112Z', r).rect(44, -230, 24, 70, c).line('M56-236q-18-34 6-62t-6-64', '#f5d3c0', 10, 0.35).rect(-60, -86, 40, 40, on ? '#ffd873' : '#3b2338').line('M-40-86v40M-60-66h40', c, 5).rect(14, -78, 42, 78, '#2a1526'); if (on) p.glow(-40, -66, 90, '#ffd873', 0.6); });
    house(300, 690, 0.8, '#5c3349', '#472438', 1); house(520, 680, 0.7, '#5c3349', '#472438'); house(1010, 690, 0.95, '#54304a', '#3d2036', 1); house(1300, 720, 1.25, '#3f2238', '#2b1428', 1); house(130, 770, 1.35, '#351b30', '#231022', 1); house(760, 660, 0.6, '#6a3c52', '#54304a', 1);
    p.at(700, 560, 1, () => p.path('M-34 100L-24-40H24L34 100Z', '#4c2940').circle(0, -46, 10, '#2b1428').add('<g stroke="#2b1428" stroke-width="7"><path d="M0-46L110-120M0-46L74 64M0-46L-110 28M0-46L-74-156"/></g>').path('M30-52L116-134 106-104 40-44ZM-30-40L-116 42-106 12-40-48Z', '#e9b9a0'));
    p.path('M620 920Q760 780 700 690H760Q860 800 1000 920Z', '#dd9b78').ground(850, 10, '#26122a').party(830, 880, 1.45, '#150816', '#ffd0a0').line('M-20 800h340M60 770v70M170 770v70M280 770v70', '#1d0c1e', 10);
    return { tone: ['#170a19', '#3a1e36', '#fbdcc6', '#ffc35a'], lights: [[32, 58, 20, '#ffe3a8']], air: 'dust' };
  },
  forest: p => {
    p.sky([[0, '#173b2c'], [1, '#9fc28a']]).glow(860, 470, 480, '#f4fbc8', 0.9);
    for (const [c, k, h, y] of [['#6f9c72', 20, 420, 640], ['#3f6e51', 16, 560, 700], ['#1e4534', 11, 720, 780]]) { for (let i = 0; i < k; i++) { const x = p.rnd(-60, W + 60); if (Math.abs(x - 860) < 120) continue; p.pine(x, y, p.rnd(h * 0.7, h), c); } p.mist(y, 70, '#dcedc0', 0.3); }
    p.rays(980, -40, '#fbffd8', 0.5, [[86, 7], [100, 9], [116, 7]], 940).path('M-20 760Q600 690 860 720T1620 760V920H-20Z', '#16352a').path('M760 920Q900 800 840 718H890Q1000 800 1060 920Z', '#a7b878', 'fill-opacity=".75"');
    p.flip(() => p.tree(60, 940, 1000, '#07170f', { depth: 7, width: 84, spread: 0.44, lean: 0.14 })); for (let i = 0; i < 60; i++) { const x = p.rnd(0, W), y = p.rnd(800, 900); p.line(`M${n1(x)} ${n1(y)}q${n1(p.rnd(-10, 10))}-20 ${n1(p.rnd(-26, 26))}-${n1(p.rnd(26, 60))}`, '#0b2116', 5); }
    p.party(900, 866, 1.35, '#05100a', '#f2f9c4').dust(70, '#fdffe0');
    return { tone: ['#07150e', '#1b3b2c', '#e7f0cf', '#d8e85a'], lights: [[54, 52, 22, '#f4fbc8']], air: 'spores' };
  },
  mountains: p => {
    p.sky([[0, '#1f3f6c'], [0.55, '#7fa9cc'], [0.8, '#dbe3e6'], [1, '#f2e6d8']]).glow(1180, 430, 460, '#fff6e2', 0.9).circle(1180, 400, 46, '#fffaf0');
    p.path('M-20 650L150 590 300 620 470 520 600 560 760 400 900 230 1010 370 1090 330 1210 470 1330 380 1450 470 1620 340V920H-20Z', '#7f9fc4').path('M900 230L828 318 878 332 908 300 938 336 984 334ZM1090 330l-36 32 34 10 20-14 32 16zM1330 380l-44 46 38 8 20-20 38 22z', '#f7fbff').path('M-20 740L190 640 360 700 560 610 740 680 940 540 1120 660 1320 560 1620 620V920H-20Z', '#4a6a94').path('M940 540l-50 50 42 8 20-20 40 24 14-10z', '#e6f0fa').mist(700, 90, '#dbe8f2', 0.6);
    p.at(1300, 600, 0.95, () => p.path('M-150 60V-60H-110V-130H-80V-90H-40V-200H-54V-230H-38V-216H-22V-230H-6V-216H10V-230H26V-200H12V-90H60V-150H100V60Z', '#22344f').rect(-22, -170, 12, 22, '#ffd873').rect(-98, -100, 8, 16, '#ffd873').rect(74, -120, 8, 16, '#ffd873').rect(-60, -40, 10, 18, '#ffd873').path('M-77 62V34a15 15 0 0 1 30 0V62Z', '#0d182b').path('M-330 240L-205 92 -168 84 -150 58H100L128 72 168 78 210 120 320 240Z', '#1b2c49').path('M-205 92l37 -8 18 -26h250l28 14 -60 10 -90 -8 -70 18z', '#263a5c'));
    p.path('M-20 800Q300 700 620 780T1200 740T1620 800V920H-20Z', '#1f3350').path('M560 920Q720 840 980 800T1230 660L1244 664Q1200 790 1020 830T760 920Z', '#c9d6e2', 'fill-opacity=".8"'); for (let i = 0; i < 24; i++) { const x = p.rnd(0, W); if (Math.abs(x - 820) > 220) p.pine(x, 850 + p.rnd(0, 40), p.rnd(90, 190), '#12213a'); }
    p.party(800, 874, 1.35, '#0a1424', '#f4f8ff');
    return { tone: ['#0a1322', '#1f3350', '#e5eef7', '#ffd27a'], lights: [[74, 45, 20, '#fff6e2']], air: 'snow' };
  },
};

// Какие картинки предлагать мастеру для своих историй.
export const SCENE_NAMES = {
  tavern: 'таверна', village: 'деревня', forest: 'лес', mountains: 'горы, дорога, замок вдали', camp: 'лагерь у воды', glade: 'поляна, могила', gates: 'ворота в тумане',
  manor: 'старый дом, поместье', ruins: 'развалины, пожарище', garden: 'ночной сад, колодец', ballroom: 'бальный или тронный зал', library: 'библиотека, кабинет', bedroom: 'спальня', rooms: 'коридор с дверями',
  greenhouse: 'оранжерея, заросли', lab: 'лаборатория колдуна', 'cave-mouth': 'вход в пещеру', cave: 'жаркая пещера', 'cave-narrow': 'узкий проход в скалах', bats: 'пещера с летучими мышами', 'tree-cave': 'подземное озеро и дерево',
  den: 'нора, жилище существ', dam: 'логово чудовищ', well: 'дно колодца', 'tomb-hall': 'каменный коридор', 'tomb-door': 'запертая дверь, ловушка', crypt: 'склеп', temple: 'древний храм', statues: 'зал со статуями',
  pool: 'зал с бассейном', arena: 'арена, оружейная', pillars: 'зал с колоннами, большое чудовище', chasm: 'пропасть', warren: 'логово гоблинов', treasure: 'сокровищница',
};

const cache = new Map();
export function scene(id) {
  const key = S[id] ? id : 'tavern';
  if (!cache.has(key)) {
    const pen = new Pen([...key].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) >>> 0), info = S[key](pen), svg = pen.out();
    cache.set(key, { id: key, ...info, svg, url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) });
  }
  return cache.get(key);
}
export const sceneIds = Object.keys(S);
