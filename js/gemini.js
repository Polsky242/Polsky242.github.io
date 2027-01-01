// Google Gemini Live: два вида соединений по WebSocket (BidiGenerateContent, v1beta).
// Voice: мастер, который думает и говорит. Ears: распознавание речи одного игрока.
// Ключ живёт только в браузере хозяина комнаты и уходит только в Google.
import { CONFIG } from './config.js';
import { trace } from './trace.js';

const G = CONFIG.gemini, td = new TextDecoder();
const b64 = pcm => { const u = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const unb64 = s => { const t = atob(s), u = new Uint8Array(t.length & ~1); for (let i = 0; i < u.length; i++) u[i] = t.charCodeAt(i); return new Int16Array(u.buffer); };
const SILENCE = b64(new Int16Array(1600));

/** Переводит отказ Google на человеческий язык. */
export function explain(text, code) {
  const s = String(text || '');
  if (/location is not supported/i.test(s)) return { why: 'region', text: 'Google не обслуживает страну, из которой открыт сайт. Это правило Google, сайт его не обходит.' };
  if (/api key|unregistered callers|PERMISSION_DENIED|unauthenticated|credentials/i.test(s)) return { why: 'key', text: 'Google не принял ключ. Проверь, что он скопирован целиком и не отключён в AI Studio.' };
  if (/quota|exhausted|rate limit|too many/i.test(s) || code === 429) return { why: 'quota', text: 'Закончился лимит бесплатного тарифа. Обычно помогает подождать минуту.' };
  if (/not found|not supported for bidi/i.test(s)) return { why: 'model', text: 'Для этого ключа недоступна голосовая модель.' };
  return { why: 'net', text: s ? `Google ответил: ${s.slice(0, 160)}` : 'Нет связи с Google.' };
}

export async function checkKey(key) {
  try {
    const r = await fetch(`${G.rest}/models/${G.live}`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(12000) });
    if (r.ok) return { ok: true };
    const e = (await r.json().catch(() => ({}))).error;
    return { ok: false, ...explain(e?.message || r.statusText, r.status) };
  } catch { return { ok: false, why: 'net', text: 'Браузер не смог связаться с Google. Проверь интернет.' }; }
}

class Wire {
  constructor(key, name) { this.key = key; this.name = name; this.ws = null; this.ready = false; this.queue = []; }
  connect(setup) {
    this.ready = false; this.queue = [];
    const ws = this.ws = new WebSocket(`${G.ws}?key=${encodeURIComponent(this.key)}`);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(JSON.stringify({ setup }));
    ws.onmessage = e => {
      if (this.ws !== ws) return;
      let m; try { m = JSON.parse(typeof e.data === 'string' ? e.data : td.decode(e.data)); } catch { return; }
      if (m.setupComplete) { this.ready = true; trace(this.name, 'соединение готово'); for (const q of this.queue.splice(0)) ws.send(q); this.onReady?.(); }
      this.onMessage?.(m);
    };
    ws.onclose = e => { if (this.ws !== ws) return; trace(this.name, `закрыто: ${e.code} ${e.reason}`); this.ws = null; const was = this.ready; this.ready = false; this.onClose?.(e.code, e.reason, was); };
  }
  put(m) { const s = JSON.stringify(m); if (this.ready && this.ws?.readyState === 1) this.ws.send(s); else if (this.ws && this.queue.length < 400) this.queue.push(s); }
  cut() { if (this.ws) trace(this.name, 'закрываю соединение'); const ws = this.ws; this.ws = null; this.ready = false; this.queue = []; if (ws) { ws.onclose = null; try { ws.close(1000); } catch { /* уже закрыт */ } } }
}

/**
 * Мастер. on: { audio(pcm), text(delta), turnEnd(), tool(calls, session), status(name, note) }
 * Соединение у Google живёт около 10 минут, поэтому объект сам переподключается и продолжает беседу.
 */
export class Voice {
  constructor({ key, voice, system, tools, on }) {
    Object.assign(this, { voice, system, tools, on, handle: null, session: 0, fails: 0, closed: false, busy: false, lost: [], cancelled: new Set() });
    this.wire = new Wire(key, 'мастер');
    this.wire.onReady = () => { this.fails = 0; this.on.status('listening'); const recap = this.fresh && this.on.fresh?.(); this.fresh = false; if (recap) this.lost[0] = `${recap}\n${this.lost[0]}`; for (const t of this.lost.splice(0)) this.say(t); };
    this.wire.onMessage = m => this.read(m);
    this.wire.onClose = (code, reason, was) => this.broken(code, reason, was);
    this.alive = setInterval(() => { if (this.busy && Date.now() - this.heard > 15000) { this.busy = false; this.on.turnEnd(); } if (this.wire.ready && Date.now() - this.last > 40000) this.touch({ realtimeInput: { audio: { data: SILENCE, mimeType: 'audio/pcm;rate=16000' } } }); }, 8000);
  }
  open() {
    if (this.closed) return;
    this.session++; this.last = Date.now(); this.busy = false;
    this.fresh = !this.handle;
    this.on.status('connecting');
    this.wire.connect({
      model: `models/${G.live}`,
      generationConfig: { responseModalities: ['AUDIO'], ...(this.voice && { speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: this.voice } } } }) },
      systemInstruction: { parts: [{ text: this.system() }] },
      tools: [{ functionDeclarations: this.tools }],
      outputAudioTranscription: {},
      sessionResumption: this.handle ? { handle: this.handle } : {},
      // На бесплатном тарифе 65 тысяч токенов в минуту, и в каждой реплике считается вся беседа. Поэтому держим её короткой.
      contextWindowCompression: { triggerTokens: '12000', slidingWindow: { targetTokens: '7500' } },
    });
  }
  touch(m) { this.last = this.heard = Date.now(); this.wire.put(m); }
  /** Реплика для мастера. Если он говорил, он замолкает и отвечает на новое. */
  say(text) {
    if (!this.wire.ws) { this.lost.push(text); if (this.lost.length > 3) this.lost.shift(); return; }
    this.busy = true;
    this.touch({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } });
  }
  answer(list) { this.busy = true; this.touch({ toolResponse: { functionResponses: list } }); }
  read(m) {
    const c = m.serverContent;
    this.heard = Date.now();
    if (m.sessionResumptionUpdate?.resumable && m.sessionResumptionUpdate.newHandle) this.handle = m.sessionResumptionUpdate.newHandle;
    if (m.usageMetadata?.promptTokenCount) trace('мастер', `токенов на входе ${m.usageMetadata.promptTokenCount}`);
    if (m.goAway) { this.leaving = true; trace('мастер', 'Google скоро закроет соединение'); if (!this.busy) this.hop(); }
    for (const id of m.toolCallCancellation?.ids || []) this.cancelled.add(id);
    if (m.toolCall?.functionCalls?.length) this.on.tool(m.toolCall.functionCalls, this.session);
    if (!c) return;
    if (c.interrupted) this.on.interrupted?.();
    for (const p of c.modelTurn?.parts || []) if (p.inlineData?.data) { this.busy = true; this.on.audio(unb64(p.inlineData.data)); }
    if (c.outputTranscription?.text) this.on.text(c.outputTranscription.text);
    if (c.turnComplete) { this.busy = false; this.last = Date.now(); this.on.turnEnd(c.turnCompleteReason); if (this.leaving) this.hop(); }
  }
  /** Google предупредил, что скоро закроет соединение: переходим на новое, пока тихо. */
  hop() { this.leaving = false; this.wire.cut(); this.open(); }
  broken(code, reason, was) {
    this.leaving = false; this.busy = false;
    if (this.closed) return;
    this.on.dropped?.();
    const e = explain(reason, code);
    if (!was && this.handle) this.handle = null;            // старую беседу не приняли, начнём новую с пересказом
    else if (!was && this.voice && /voice/i.test(reason)) this.voice = '';
    else if (!was && ['key', 'region', 'model'].includes(e.why)) { this.on.status('error', e.text); return; }
    this.fails++;
    const wait = e.why === 'quota' ? Math.min(90000, 20000 * this.fails) : Math.min(20000, was ? 400 : 1500 * this.fails);
    if (this.fails > 8) { this.on.status('error', e.text); return; }
    this.on.status(e.why === 'quota' ? 'limit' : 'connecting', e.why === 'quota' ? e.text : '');
    this.timer = setTimeout(() => this.open(), wait);
  }
  retry() { clearTimeout(this.timer); this.fails = 0; this.wire.cut(); this.open(); }
  close() { this.closed = true; clearInterval(this.alive); clearTimeout(this.timer); this.wire.cut(); }
}

const earsSetup = words => ({ model: `models/${G.ears}`, generationConfig: { responseModalities: ['TEXT'] }, inputAudioTranscription: { languageCodes: ['ru-RU'], customVocabulary: words.slice(0, 100) } });
/** Проба до игры: принимает ли распознавание речи этот ключ. */
export function probeEars(key) {
  return new Promise(done => {
    const w = new Wire(key, 'слух'), end = r => { clearTimeout(timer); w.cut(); done(r); }, timer = setTimeout(() => end({ ok: false, text: 'Нет ответа.' }), 9000);
    w.onReady = () => end({ ok: true });
    w.onClose = (code, reason) => end({ ok: false, text: explain(reason, code).text });
    w.connect(earsSetup(['Мастер']));
  });
}

/**
 * Слух: один на каждого игрока. Сам находит начало и конец фразы, тишину в Google не отправляет.
 * on: { start(), partial(text), final(text), end(), fail(why, text) }
 */
export class Ears {
  constructor({ key, words, on }) {
    Object.assign(this, { words, on, pre: [], talking: false, loud: 0, quiet: 0, floor: 0.0015, low: 1, seen: 0, peak: 0, draft: '', got: false, mute: 0, parts: [], fails: 0, closed: false });
    this.wire = new Wire(key, 'слух');
    this.wire.onReady = () => { this.fails = 0; };
    this.wire.onMessage = m => this.read(m);
    this.wire.onClose = (code, reason, was) => {
      if (this.closed) return;
      const e = explain(reason, code);
      if (!was || this.talking) this.on.step?.('offline');
      if (!was && ++this.fails >= 2) this.on.fail(e.why, e.text);
      if (this.talking) setTimeout(() => this.ensure(), 300);
    };
    this.alive = setInterval(() => { if (!this.wire.ready || this.talking) return; if (Date.now() - this.born > 8.5 * 60000) this.wire.cut(); else if (Date.now() - this.last > 45000) this.send(SILENCE); }, 9000);
  }
  ensure() {
    if (this.closed || this.wire.ws) return;
    this.born = this.last = Date.now();
    this.wire.connect(earsSetup(this.words()));
  }
  send(data) { this.last = Date.now(); this.wire.put({ realtimeInput: { audio: { data, mimeType: 'audio/pcm;rate=16000' } } }); }
  sendPcm(pcm) { this.send(b64(pcm)); }
  feed(pcm, rms) {
    // Самое тихое место за две секунды и есть фоновый шум: так фраза закончится и при гудящем вентиляторе.
    this.low = Math.min(this.low, rms);
    if (++this.seen >= 40) { if (this.talking) this.floor = Math.max(this.floor, Math.min(this.low, 0.05)); this.low = 1; this.seen = 0; }
    const on = rms > Math.max(0.004, this.floor * 3), hold = rms > Math.max(0.003, this.floor * 1.9);
    this.peak = Math.max(this.peak, rms);
    if (!this.talking) {
      this.floor += (rms - this.floor) * (rms < this.floor ? 0.2 : 0.01);
      this.pre.push(pcm); if (this.pre.length > 8) this.pre.shift();
      this.loud = on ? this.loud + 1 : 0;
      if (this.loud >= 2) { this.talking = true; this.quiet = 0; this.length = 0; this.peak = rms; this.on.start(); this.ensure(); for (const p of this.pre.splice(0)) this.sendPcm(p); }
      return;
    }
    this.sendPcm(pcm); this.length++;
    this.quiet = hold ? 0 : this.quiet + 1;
    if (this.quiet >= 13 || this.length > 20 * 45) this.stop();       // 650 мс тишины или слишком длинная речь
  }
  stop() {
    if (!this.talking) return;
    this.talking = false; this.loud = 0;
    this.wire.put({ realtimeInput: { audioStreamEnd: true } });
    this.on.end(); this.on.step?.('sent');
    trace('слух', `фраза ${(this.length / 20).toFixed(1)} с, громкость ${this.peak.toFixed(3)}, шум ${this.floor.toFixed(4)}`);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 2600);
  }
  read(m) {
    if (m.goAway && !this.talking) { this.flush(); this.wire.cut(); return; }
    const c = m.serverContent;
    if (!c) return;
    if (c.interimInputTranscription?.text) this.draft = c.interimInputTranscription.text;
    if (c.interimInputTranscription?.text) this.on.partial(this.join(c.interimInputTranscription.text));
    const t = c.inputTranscription?.text;
    if (t) { this.draft = ''; this.add(t); this.on.partial(this.join('')); clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), this.talking ? 1500 : 260); }
    if ((c.turnComplete || c.generationComplete) && !this.talking && (this.parts.length || this.draft)) this.flush();
  }
  /** Итог приходит то целиком, то кусочками: повтор заменяем, продолжение дописываем. */
  add(t) { const last = this.parts.at(-1); if (last && t.trim().startsWith(last.trim())) this.parts[this.parts.length - 1] = t; else this.parts.push(t); }
  join(tail) { return [...this.parts, tail].filter(Boolean).reduce((a, b) => (a && !/\s$/.test(a) && !/^[\s.,!?…:;]/.test(b) ? a + ' ' + b : a + b), '').replace(/\s+/g, ' ').trim(); }
  /** Итог иногда не приходит, тогда берём последний черновик. */
  flush() {
    clearTimeout(this.timer);
    const s = this.join(this.draft); this.parts = []; this.draft = '';
    if (s) { this.got = true; this.mute = 0; this.on.final(s); return; }
    if (this.talking || this.length < 16) return;
    trace('слух', 'голос был, текста нет'); this.on.step?.('notext');
    if (!this.got && ++this.mute >= 4) this.on.fail('silent', 'Google слышит голос, но не присылает текст.');
  }
  close() { this.closed = true; clearInterval(this.alive); clearTimeout(this.timer); this.wire.cut(); }
}
