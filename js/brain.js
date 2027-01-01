// Мастер на любой текстовой модели с OpenAI-совместимым API: облачной или на твоём компьютере (Ollama, LM Studio).
// Такая модель не слышит и не говорит, поэтому голос и распознавание речи подключаются отдельно.
import { Ears } from './gemini.js';
import { trace } from './trace.js';

export const PRESETS = [
  { id: 'openrouter', name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', note: 'сотни моделей, в том числе Claude' },
  { id: 'openai', name: 'OpenAI', base: 'https://api.openai.com/v1', voice: ['gpt-4o-mini-tts', 'onyx'], ears: 'gpt-4o-mini-transcribe' },
  { id: 'groq', name: 'Groq', base: 'https://api.groq.com/openai/v1', ears: 'whisper-large-v3-turbo' },
  { id: 'deepseek', name: 'DeepSeek', base: 'https://api.deepseek.com/v1' },
  { id: 'mistral', name: 'Mistral', base: 'https://api.mistral.ai/v1' },
  { id: 'own', name: 'Другой адрес', base: '' },
];
export const LOCALS = [
  { id: 'ollama', name: 'Ollama', base: 'http://localhost:11434/v1' },
  { id: 'lmstudio', name: 'LM Studio', base: 'http://localhost:1234/v1' },
  { id: 'local', name: 'Другой адрес', base: 'http://localhost:8080/v1' },
];
export const isLocal = base => /^https?:\/\/(localhost|127\.|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[\w-]+\.local)/i.test(base || '');
/** Страница открыта по https, поэтому браузер не пустит её на обычный http, кроме этого компьютера и домашней сети. */
export const badBase = base => (!/^https?:\/\/\S+/.test(base || '') ? 'Впиши адрес целиком, с http:// или https://.' : /^http:/i.test(base) && !isLocal(base) ? 'Адрес в интернете должен начинаться с https://.' : '');

const url = (base, path) => base.replace(/\/+$/, '') + path;
const head = key => ({ ...(key && { authorization: `Bearer ${key}` }) });
const mask = s => String(s || '').replace(/\b(sk|gsk|pk|key)[-_][\w*.-]{6,}/gi, '$1-…').slice(0, 170);

export function explainApi(status, body, base) {
  let s = ''; try { const j = JSON.parse(body); s = j.error?.message || j.error || j.message || ''; } catch { s = body; }
  s = mask(typeof s === 'string' ? s : JSON.stringify(s));
  if (!status) return { why: 'net', text: isLocal(base) ? 'Браузер не достучался до локальной модели. Проверь, что она запущена, разрешает запросы с этого сайта, и нажми «Разрешить», если браузер спросил про локальную сеть.' : 'Сервис не ответил браузеру. Он недоступен или не разрешает запросы с сайтов.' };
  if (status === 401 || (status === 403 && !/region|country|territor/i.test(s))) return { why: 'key', text: isLocal(base) && status === 403 ? 'Локальная модель не пускает этот сайт. Разреши его адрес в её настройках.' : 'Сервис не принял ключ.' };
  if (status === 403) return { why: 'region', text: 'Сервис не обслуживает твою страну. Сайт это не обходит.' };
  if (status === 402) return { why: 'money', text: 'На счёте сервиса закончились деньги.' };
  if (status === 404) return { why: 'model', text: `Такой модели нет. ${s}` };
  if (status === 429) return { why: 'quota', text: 'Закончился лимит сервиса. Мастер попробует снова через 20 секунд.' };
  if (/tool|function/i.test(s)) return { why: 'tools', text: 'Эта модель не умеет вызывать действия, а мастеру без них не бросить кубик. Выбери другую.' };
  return { why: 'other', text: `Сервис ответил ошибкой ${status}. ${s}` };
}
class ApiError extends Error { constructor(e) { super(e.text); Object.assign(this, e); } }
async function call(base, path, key, init = {}) {
  let r;
  try { r = await fetch(url(base, path), { ...init, headers: { ...head(key), ...init.headers } }); } catch (e) { if (e.name === 'AbortError') throw e; throw new ApiError(explainApi(0, '', base)); }
  if (!r.ok) { const e = new ApiError(explainApi(r.status, await r.text().catch(() => ''), base)); e.status = r.status; throw e; }
  return r;
}
export async function listModels({ base, key }) {
  const j = await (await call(base, '/models', key, { signal: AbortSignal.timeout(12000) })).json();
  return (j.data || j.models || []).map(m => m.id || m.name).filter(Boolean).sort();
}
/** Короткий вопрос той же модели: нужен, чтобы понять, обращена ли фраза к мастеру. */
export async function askShort(brain, system, text) {
  const r = await call(brain.base, '/chat/completions', brain.key, { method: 'POST', signal: AbortSignal.timeout(2500), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: brain.model, messages: [{ role: 'system', content: system }, { role: 'user', content: text }] }) });
  return ((await r.json()).choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

// ——— мысли ———
const lower = s => (!s || typeof s !== 'object' ? s : Array.isArray(s) ? s.map(lower) : Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === 'type' && typeof v === 'string' ? v.toLowerCase() : lower(v)])));
const CUT = /^([\s\S]{14,}?[.!?…]+[»")]*)\s+/;

/** Снаружи ведёт себя как Voice из gemini.js, поэтому остальная игра не знает, кто думает за мастера. */
export class Chat {
  constructor({ brain, system, tools, on }) {
    Object.assign(this, { brain, system, on, session: 1, lost: [], cancelled: new Set(), busy: false, closed: false, log: [], open_: new Map(), rounds: 0, turn: 0, wire: { ready: true }, quiet: isLocal(brain.base) });
    this.tools = tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters ? lower(t.parameters) : { type: 'object', properties: {} } } }));
  }
  open() { this.on.status('listening'); }
  say(text) {
    this.stop(); this.rounds = 0;
    for (const id of this.open_.keys()) this.log.push({ role: 'tool', tool_call_id: id, content: 'Игрок ещё не бросил. Результат придёт позже.' });
    this.open_.clear();
    this.log.push({ role: 'user', content: text });
    this.run();
  }
  answer(list) {
    for (const r of list) {
      const text = JSON.stringify(r.response);
      if (this.open_.delete(r.id)) this.log.push({ role: 'tool', tool_call_id: r.id, content: text });
      else { this.stop(); this.log.push({ role: 'user', content: `[Результат ${r.name}: ${text}]\nПродолжай рассказ с этого места.` }); }
    }
    if (!this.open_.size) this.run();
  }
  /** Обрываем ответ. Сказанное остаётся в памяти беседы. */
  stop() {
    this.turn++; this.ctrl?.abort(); this.ctrl = null; clearTimeout(this.timer);
    if (this.part?.trim()) this.log.push({ role: 'assistant', content: this.part });
    this.part = '';
  }
  history() {
    let size = 0, i = this.log.length; const max = isLocal(this.brain.base) ? 12000 : 40000;
    while (i > 0 && (size += JSON.stringify(this.log[i - 1]).length) < max) i--;
    while (i < this.log.length && this.log[i].role !== 'user') i++;
    if (i >= this.log.length) i = this.log.findLastIndex(m => m.role === 'user');
    this.log = this.log.slice(Math.max(0, i));
    return this.log;
  }
  async run() {
    if (this.closed) return;
    if (++this.rounds > 10) { this.busy = false; trace('мастер', 'слишком много действий подряд'); this.on.turnEnd(); return; }
    const id = ++this.turn, ctrl = this.ctrl = new AbortController(), t0 = Date.now(), calls = [];
    this.busy = true; this.part = ''; let wait = '', think = false, first = 0;
    const hear = (s, end) => {
      wait += s;
      for (let m; (m = wait.match(CUT));) { this.on.speech(m[1]); wait = wait.slice(m[0].length); }
      if (end && wait.trim()) { this.on.speech(wait.trim()); wait = ''; }
    };
    const text = s => {
      if (/<think>/.test(s)) { think = true; s = s.split('<think>')[0]; }
      if (think) { if (!/<\/think>/.test(s)) return; think = false; s = s.split('</think>').pop(); }
      if (!s) return;
      first ||= Date.now(); this.part += s; this.on.text(s); hear(s);
    };
    const take = d => {
      if (d?.content) text(d.content);
      for (const c of d?.tool_calls || []) { const k = c.index ?? calls.length, x = calls[k] ||= { id: '', name: '', args: '' }; x.id ||= c.id || ''; x.name += c.function?.name || ''; const a = c.function?.arguments; x.args += typeof a === 'string' ? a : a ? JSON.stringify(a) : ''; }
    };
    try {
      const body = { model: this.brain.model, stream: true, messages: [{ role: 'system', content: this.system() }, ...this.history()], tools: this.tools, ...(this.quiet && { reasoning_effort: 'none' }) };
      let r;
      try { r = await call(this.brain.base, '/chat/completions', this.brain.key, { method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch (e) {
        if (!(this.quiet && e.status === 400 && e.why !== 'tools')) throw e;
        this.quiet = false; delete body.reasoning_effort;      // модель не знает этой настройки
        r = await call(this.brain.base, '/chat/completions', this.brain.key, { method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      }
      if (/json/.test(r.headers.get('content-type') || '')) take((await r.json()).choices?.[0]?.message);
      else {
        const rd = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '';
        for (;;) {
          const { value, done } = await rd.read(); if (id !== this.turn) return; if (done) break;
          buf += value; const lines = buf.split('\n'); buf = lines.pop();
          for (const l of lines) { const s = l.replace(/^data:\s*/, '').trim(); if (!l.startsWith('data:') || s === '[DONE]' || !s) continue; let j; try { j = JSON.parse(s); } catch { continue; } if (j.error) throw new ApiError(explainApi(500, JSON.stringify(j), this.brain.base)); take(j.choices?.[0]?.delta); }
        }
      }
    } catch (e) {
      if (id !== this.turn || e.name === 'AbortError') return;
      trace('мастер', `ошибка: ${e.message}`); this.stop(); this.busy = false;
      if (e.why === 'quota') { this.on.status('limit', e.message); this.timer = setTimeout(() => { this.on.status('listening'); this.rounds--; this.run(); }, 20000); } else this.on.status('error', e.message);
      this.on.turnEnd();
      return;
    }
    if (id !== this.turn) return;
    hear('', true);
    const done = calls.filter(c => c?.name).map((c, i) => ({ ...c, id: c.id || `c${id}_${i}`, args: c.args || '{}' }));
    trace('мастер', `ответ: первая буква через ${first ? ((first - t0) / 1000).toFixed(1) : '-'} с, всего ${((Date.now() - t0) / 1000).toFixed(1)} с, действий ${done.length}`);
    if (!this.part.trim() && !done.length) { this.busy = false; this.part = ''; this.on.turnEnd(); return; }
    this.log.push({ role: 'assistant', content: this.part || null, ...(done.length && { tool_calls: done.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args } })) }) });
    this.part = ''; this.on.status('listening');
    if (!done.length) { this.busy = false; this.on.turnEnd(); return; }
    this.on.turnEnd();
    const good = [], bad = [];
    for (const c of done) { this.open_.set(c.id, c.name); try { good.push({ id: c.id, name: c.name, args: JSON.parse(c.args) }); } catch { bad.push({ id: c.id, name: c.name, response: { error: 'Параметры действия не разобрать. Вызови его ещё раз.' } }); } }
    if (good.length) this.on.tool(good, this.session);
    if (bad.length) this.answer(bad);
  }
  retry() { this.stop(); this.rounds = 0; this.on.status('listening'); if (this.log.at(-1)?.role === 'user' || this.log.at(-1)?.role === 'tool') this.run(); }
  close() { this.closed = true; this.stop(); }
}

// ——— голос ———
const clean = s => s.replace(/\[[^\]]*\]/g, '').replace(/[*_#`>~]/g, '').replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim();
export const ruVoices = () => (window.speechSynthesis?.getVoices() || []).filter(v => /^ru/i.test(v.lang));

/** Голос самого браузера. Передать его по сети нельзя, поэтому каждый игрок слышит его от своего браузера. */
export class BrowserVoice {
  constructor({ name, volume, tell }) { Object.assign(this, { name, volume, tell, queue: 0, total: 0, done: 0, gen: 0, onEnd: null }); }
  sayText(s) {
    const t = clean(s); if (!t) return;
    this.tell?.({ t: 'speak', text: t }); this.queue++; this.total += t.length;
    const gen = this.gen, end = () => { if (gen !== this.gen || end.hit) return; end.hit = true; clearTimeout(timer); this.queue--; this.done += t.length; if (!this.queue) this.onEnd?.(); };
    const synth = window.speechSynthesis, list = ruVoices(), timer = setTimeout(end, (this.total - this.done) * 130 + 5000);
    if (!synth) return void setTimeout(end, t.length * 65);
    const u = new SpeechSynthesisUtterance(t); u.lang = 'ru-RU'; u.voice = list.find(v => v.name === this.name) || list[0] || null; u.volume = this.volume?.() ?? 1; u.onend = u.onerror = end;
    this.keep = u; synth.speak(u);
  }
  push() {}
  get playing() { return this.queue > 0; }
  get progress() { return this.total ? Math.min(1, (this.done + (this.queue ? 24 : 0)) / this.total) : 0; }
  fresh() { this.total = this.done = 0; }
  stop() { this.gen++; this.queue = 0; window.speechSynthesis?.cancel(); this.tell?.({ t: 'hush' }); }
}
/** Голос через /audio/speech. Звучит у всех одинаково, как голос Gemini. */
export class ApiVoice {
  constructor({ out, cfg }) { Object.assign(this, { out, cfg, queue: 0, parts: [], total: 0, gen: 0, last: Promise.resolve(), onEnd: null }); out.onEnd = () => { if (!this.playing) this.onEnd?.(); }; }
  sayText(s) {
    const t = clean(s); if (!t) return;
    const gen = this.gen; this.queue++; this.total += t.length;
    const got = call(this.cfg.base, '/audio/speech', this.cfg.key, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: this.cfg.model, voice: this.cfg.voice, input: t, response_format: 'wav' }) }).then(r => r.arrayBuffer()).then(b => this.out.ctx.decodeAudioData(b)).catch(e => { trace('голос', e.message); this.fail?.(e.message); return null; });
    this.last = this.last.then(async () => {
      const buf = await got; if (gen !== this.gen) return;
      this.queue--;
      if (buf) { const at = this.out.play(buf); this.parts.push({ at, end: at + buf.duration, n: t.length }); } else { this.parts.push({ at: 0, end: 0, n: t.length }); if (!this.playing) this.onEnd?.(); }
    });
  }
  push() {}
  get playing() { return this.queue > 0 || this.out.playing; }
  get progress() { const now = this.out.ctx.currentTime; return this.total ? Math.min(1, this.parts.reduce((a, p) => a + (now >= p.end ? p.n : now > p.at ? p.n * (now - p.at) / (p.end - p.at) : 0), 0) / this.total) : 0; }
  fresh() { this.total = 0; this.parts = []; }
  stop() { this.gen++; this.queue = 0; this.last = Promise.resolve(); this.out.stop(); }
}

// ——— слух ———
export function wav(chunks, rate = 16000) {
  const n = chunks.reduce((a, c) => a + c.length, 0), b = new ArrayBuffer(44 + n * 2), v = new DataView(b), str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  new Int16Array(b, 44).set(chunks.flatMap(c => [...c])); return new Blob([b], { type: 'audio/wav' });
}
export async function transcribe(cfg, blob, words = []) {
  const f = new FormData(); f.append('file', blob, 'speech.wav'); f.append('model', cfg.model); f.append('language', 'ru'); f.append('response_format', 'json');
  if (words.length) f.append('prompt', words.slice(0, 40).join(', '));
  return ((await (await call(cfg.base, '/audio/transcriptions', cfg.key, { method: 'POST', body: f, signal: AbortSignal.timeout(20000) })).json()).text || '').trim();
}
/** Whisper и подобные: начало и конец фразы находит сайт, готовая фраза уходит одним файлом. */
export class PhraseEars extends Ears {
  constructor(o) { super(o); this.cfg = o.cfg; this.raw = []; }
  ensure() {}
  sendPcm(pcm) { this.raw.push(pcm); }
  async stop() {
    if (!this.talking) return;
    this.talking = false; this.loud = 0; const raw = this.raw.splice(0), long = this.length;
    this.on.end(); this.on.step?.('sent'); trace('слух', `фраза ${(long / 20).toFixed(1)} с, громкость ${this.peak.toFixed(3)}`);
    if (long < 6) return;
    try { const t = await transcribe(this.cfg, wav(raw), this.words()); if (this.closed) return; this.bads = 0; if (t) this.on.final(t); else this.on.step?.('notext'); } catch (e) { this.on.step?.('offline'); trace('слух', e.message); if ((this.bads = (this.bads || 0) + 1) >= 2) this.on.fail(e.why, e.message); }
  }
}
