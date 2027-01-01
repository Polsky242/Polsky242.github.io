// Кто что сказал. Превращает голоса игроков в реплики и решает, обращаются ли к мастеру.
import { trace } from './trace.js';

const WAKE = /(^|[^а-яёa-z])(мастер|master)(?![а-яёa-z])/i;
export const calledMaster = text => WAKE.test(text);
const words = s => String(s).toLowerCase().replace(/ё/g, 'е').match(/[а-яa-z]{4,}/g) || [];

export class Hearing {
  /**
   * on: { heard(pid, text, done, called), called(pid, text, chat), trouble(why, text) }
   * make(opts): создаёт распознавание для одного игрока. Без него речь распознают браузеры.
   * judge(pid, text, chat): обращена ли к мастеру фраза без слова «Мастер».
   * echo(): последние слова мастера, чтобы не принять его голос из колонок за реплику игрока.
   */
  constructor({ make, sound, vocab, echo, judge, on }) { Object.assign(this, { make, sound, vocab, echo, judge, on, people: new Map(), chat: [], mode: make ? 'cloud' : 'browser' }); }

  /** node: имя дорожки в Sound. */
  async add(pid, node) {
    this.remove(pid);
    const p = { pid, node, text: '', talking: false, ended: 0 };
    this.people.set(pid, p);
    if (this.mode !== 'cloud') return;
    p.ears = this.make({
      words: this.vocab,
      on: {
        start: () => { p.talking = true; this.on.step?.(pid, 'voice'); if (p.text) clearTimeout(p.timer); },
        end: () => { p.talking = false; p.ended = Date.now(); if (p.text) this.wait(p, 3200); },
        partial: t => this.on.heard(pid, this.glue(p.text, t), false, calledMaster(this.glue(p.text, t))),
        final: t => this.final(pid, t),
        step: s => this.on.step?.(pid, s),
        fail: (why, text) => this.fail(why, text),
      },
    });
    await this.sound.tap(node, (pcm, rms) => p.ears?.feed(pcm, rms));
  }
  remove(pid) { const p = this.people.get(pid); if (!p) return; clearTimeout(p.timer); p.ears?.close(); this.people.delete(pid); }
  fail(why, text) {
    if (this.mode !== 'cloud') return;
    this.mode = 'browser';                                 // дальше речь распознают браузеры самих игроков
    for (const p of this.people.values()) { p.ears?.close(); p.ears = null; }
    this.on.trouble(why, text);
  }
  glue(a, b) { return [a, b].filter(Boolean).join(' ').trim(); }

  /** Готовая фраза. Ждём мгновение: вдруг игрок перевёл дух и продолжит. */
  final(pid, text) {
    const p = this.people.get(pid) || { pid, text: '', talking: false, ended: Date.now() };
    this.people.set(pid, p);
    p.text = this.glue(p.text, String(text).slice(0, 700));
    p.fresh = Date.now();
    this.on.heard(pid, p.text, false, calledMaster(p.text));
    this.wait(p, p.talking ? 3200 : Math.max(60, (/[.!?…]$/.test(p.text) ? 420 : 900) - (Date.now() - p.ended)));
  }
  wait(p, ms) { clearTimeout(p.timer); p.timer = setTimeout(() => (p.talking && Date.now() - p.fresh < 4500 ? this.wait(p, 1200) : this.commit(p)), ms); }
  async commit(p) {
    const text = p.text.trim(); p.text = '';
    if (!text || this.isEcho(text)) return;
    const byName = calledMaster(text);
    if (!byName && this.judge) this.on.step?.(p.pid, 'judge');
    const called = byName || !!(await this.judge?.(p.pid, text, this.chat));
    trace('слух', byName ? 'фраза распознана, позвали мастера' : called ? 'фраза распознана, она для мастера' : 'фраза распознана, она не для мастера');
    this.on.step?.(p.pid, called ? 'called' : 'nocall');
    this.on.heard(p.pid, text, true, called);
    if (called) this.on.called(p.pid, text, this.chat.splice(0), byName);
    else { this.chat.push({ pid: p.pid, text }); if (this.chat.length > 14) this.chat.shift(); }
  }
  isEcho(text) {
    const mine = words(text), said = new Set(words(this.echo()));
    return mine.length > 3 && mine.filter(w => said.has(w)).length / mine.length > 0.75;
  }
  close() { for (const pid of [...this.people.keys()]) this.remove(pid); }
}

/** Распознавание силами браузера (Chrome, Edge). Запасной путь и субтитры для мастера-человека. */
export class BrowserEars {
  static get ok() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }
  /** track(): выбранный микрофон. Старые браузеры его не понимают и слушают микрофон по умолчанию. */
  constructor(on, track) { this.on = on; this.track = track; this.run = false; }
  start() {
    if (this.run || !BrowserEars.ok) return;
    this.run = true;
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    const go = () => {
      if (!this.run) return;
      const r = this.r = new R();
      r.lang = 'ru-RU'; r.continuous = true; r.interimResults = true;
      r.onresult = e => { let live = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) this.on(t.trim(), true); else live += t; } if (live) this.on(live.trim(), false); };
      r.onerror = e => { if (!['no-speech', 'aborted'].includes(e.error)) trace('слух браузера', e.error); if (e.error === 'not-allowed' || e.error === 'service-not-allowed') this.run = false; };
      r.onend = () => { if (this.run) setTimeout(go, 250); };
      try { const t = this.track?.(); if (t) r.start(t); else r.start(); } catch { try { r.start(); } catch { /* уже запущено */ } }
    };
    go();
  }
  stop() { this.run = false; try { this.r?.stop(); } catch { /* не запущено */ } }
}
