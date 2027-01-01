// Тестовое окружение: статика, сервер знакомств и заглушка Gemini с тем же протоколом.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { PeerServer } from 'peer'; import { WebSocketServer } from 'ws'; import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
export const ROOT = fileURLToPath(new URL('..', import.meta.url)); fs.mkdirSync('out', { recursive: true });
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
export const gem = { sessions: [], log: [], script: null, hearing: [], badKey: false, dropSetup: null };
export async function env({ port = 8900, peer = 9000, gemini = 9100 } = {}) {
  const srv = http.createServer((q, s) => {
    const u = decodeURIComponent(q.url.split('?')[0]), f = path.join(ROOT, u === '/' ? '/index.html' : u);
    fs.readFile(f, (e, d) => {
      if (e) { s.statusCode = 404; return s.end(); }
      if (u === '/js/config.js') d = d.toString().replace(/peer: \{[^}]+\}/, `peer: { host: 'localhost', port: ${peer}, path: '/', secure: false }`).replace(/ice: \[[\s\S]*?\n  \],/, 'ice: [],').replace(/ws: '[^']+'/, `ws: 'ws://localhost:${gemini}/ws'`).replace(/rest: '[^']+'/, `rest: 'http://localhost:${gemini}/v1beta'`);
      s.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); s.setHeader('cache-control', 'no-store'); s.end(d);
    });
  }).listen(port);
  const ps = PeerServer({ port: peer, path: '/', host: '127.0.0.1' });
  const api = http.createServer((q, s) => { s.setHeader('access-control-allow-origin', '*'); s.setHeader('access-control-allow-headers', '*'); if (q.method === 'OPTIONS') return s.end(); if (q.url.includes(':generateContent')) { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { const m = JSON.parse(b); gem.judged = m; if (gem.judgeFail) { s.statusCode = gem.judgeFail; return s.end('{}'); } const u = m.contents[0].parts[0].text.split('Последняя фраза.')[1]; s.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: (gem.judge?.(u) ? 'ДА' : 'НЕТ') }] } }] })); }); return; } if (gem.badKey) { s.statusCode = 400; return s.end(JSON.stringify({ error: { code: 400, message: gem.badKey } })); } s.end('{}'); }).listen(gemini);
  const wss = new WebSocketServer({ server: api });
  wss.on('connection', ws => {
    const S = { ws, setup: null, kind: null, id: gem.sessions.length, in: [] }; gem.sessions.push(S);
    const send = m => ws.readyState === 1 && ws.send(Buffer.from(JSON.stringify(m)));
    S.send = send;
    S.speak = async (text, ms = 900) => { const n = Math.ceil(ms / 100); for (let i = 0; i < n; i++) { const b = Buffer.alloc(4800); for (let k = 0; k < 2400; k++) b.writeInt16LE(Math.sin((i * 2400 + k) / 24000 * 6.28 * 190) * 6000 * (0.6 + 0.4 * Math.sin(i)), k * 2); send({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: b.toString('base64') } }] } } }); const a = Math.floor(text.length * i / n), z = Math.floor(text.length * (i + 1) / n); send({ serverContent: { outputTranscription: { text: text.slice(a, z) } } }); await new Promise(r => setTimeout(r, 15)); } };
    S.done = () => send({ serverContent: { turnComplete: true } });
    S.call = (name, args) => { const id = 'c' + Math.random().toString(36).slice(2, 7); send({ toolCall: { functionCalls: [{ id, name, args }] } }); return new Promise(r => { S.pend ||= new Map(); S.pend.set(id, r); }); };
    ws.on('message', raw => {
      const m = JSON.parse(raw); S.in.push(m);
      if (m.setup) { S.setup = m.setup; S.kind = m.setup.model.includes('transcribe') ? 'ears' : 'live'; const no = gem.dropSetup?.(S); if (no) return ws.close(no[0], no[1]); send({ setupComplete: {} }); if (S.kind === 'live') send({ sessionResumptionUpdate: { resumable: true, newHandle: 'h' + S.id } }); return; }
      if (S.kind === 'ears') { if (m.realtimeInput?.audioStreamEnd) { const t = gem.hearing.shift(); gem.log.push(['ears', t]); if (t) { send({ serverContent: { interimInputTranscription: { text: t.slice(0, t.length / 2) } } }); setTimeout(() => send({ serverContent: { inputTranscription: { text: t } } }), 120); } } return; }
      if (m.clientContent) { const t = m.clientContent.turns[0].parts[0].text; gem.log.push(['live<-', t]); gem.script?.(t, S); }
      if (m.toolResponse) for (const r of m.toolResponse.functionResponses) { gem.log.push(['tool<-', r]); S.pend?.get(r.id)?.(r); }
    });
  });
  return { url: `http://localhost:${port}/`, stop() { srv.close(); api.close(); wss.close(); process.exit(0); } };
}
/** wav: звук микрофона. Каждый игрок это отдельный Chrome. */
export async function player({ wav, size = { width: 1440, height: 900 }, mobile, name } = {}) {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', ...(wav ? [`--use-file-for-fake-audio-capture=${wav}%noloop`] : [])] });
  const c = await b.newContext({ viewport: size, permissions: ['microphone', 'clipboard-read', 'clipboard-write'], ...(mobile && { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }) });
  const p = await c.newPage(); p.errors = [];
  if (!wav) await p.addInitScript(() => { // управляемый микрофон: __talk(мс) «говорит»
    navigator.mediaDevices.getUserMedia = async () => { const x = new AudioContext(), o = x.createOscillator(), o2 = x.createOscillator(), g = x.createGain(), d = x.createMediaStreamDestination(); o.type = 'sawtooth'; o.frequency.value = 160; o2.frequency.value = 900; g.gain.value = 0; o.connect(g); o2.connect(g); g.connect(d); o.start(); o2.start(); await x.resume(); window.__talk = ms => { g.gain.value = 0.22; return new Promise(r => setTimeout(() => { g.gain.value = 0; r(); }, ms)); }; return d.stream; };
  });
  p.talk = ms => p.evaluate(m => window.__talk(m), ms);
  p.on('pageerror', e => { p.errors.push(e.message); console.log(`[${name}] ОШИБКА`, e.message, (e.stack || '').split('\n')[1]); });
  p.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_CONNECTION_REFUSED/.test(m.text())) console.log(`[${name}]`, m.text()); });
  p.close_ = () => b.close(); return p;
}
export function tone(file, parts) { // parts: [[секунд, громко?]]
  const rate = 48000, n = parts.reduce((a, [s]) => a + Math.round(s * rate), 0), buf = Buffer.alloc(44 + n * 2); buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  let i = 0; for (const [s, on] of parts) for (let k = 0; k < Math.round(s * rate); k++, i++) { const t = i / rate; buf.writeInt16LE(on ? (Math.sin(t * 6.28 * 170) + Math.sin(t * 6.28 * 340) * 0.5 + Math.sin(t * 6.28 * 1100) * 0.25) * 9000 * (0.55 + 0.45 * Math.sin(t * 6.28 * 4.5)) : (Math.random() - 0.5) * 30, 44 + i * 2); }
  fs.writeFileSync(file, buf); return file;
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
