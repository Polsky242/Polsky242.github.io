// Связывает всё вместе: комнату, звук, игровой стол и мастера. Экран читает отсюда и сюда же шлёт действия.
import { Game, newState } from './game.js';
import { Link, newRoomCode } from './net.js';
import { Sound } from './audio.js';
import { Hearing, BrowserEars } from './hearing.js';
import { AiMaster } from './master.js';
import { Intent } from './intent.js';
import { Ears } from './gemini.js';
import { BrowserVoice, PhraseEars, askShort, isLocal } from './brain.js';
import { adventureById } from './adventures/index.js';
import { buildHero, cleanName } from './rules.js';
import { trace } from './trace.js';
import { packRelay, parseRelay, testRelay, unpackRelay } from './relay.js';

// ——— память браузера. Может быть недоступна, поэтому всё в try ———
export const disk = {
  get(k, d = null) { try { const v = localStorage.getItem('dnd.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('dnd.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem('dnd.' + k); } catch { /* нет доступа */ } },
};
export function savedGames() { return disk.get('games', []).filter(g => g?.room).sort((a, b) => b.t - a.t); }
export function forgetGame(room) { disk.del('game.' + room); disk.set('games', savedGames().filter(g => g.room !== room)); }

// Пока вкладка открыта, она держит имя комнаты и своего игрока. Иначе вторая вкладка того же браузера заняла бы место первой.
const held = new Map();
const hold = name => (!navigator.locks || held.has(name) ? Promise.resolve(true) : new Promise(done => {
  navigator.locks.request(name, { ifAvailable: true }, lock => { if (!lock) return done(false); done(true); return new Promise(free => held.set(name, free)); }).catch(() => done(true));
}));
const freeAll = () => { held.forEach(free => free()); held.clear(); };
export const openElsewhere = async room => !held.has('dnd-room-' + room) && !!(await navigator.locks?.query().catch(() => null))?.held?.some(l => l.name === 'dnd-room-' + room);
const newId = () => crypto.randomUUID?.() || String(Math.random()).slice(2);
const tab = { get() { try { return sessionStorage.getItem('dnd.pid'); } catch { return null; } }, set(v) { try { sessionStorage.setItem('dnd.pid', v); } catch { /* нет доступа */ } } };
const PHONE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);

/** Настройки ИИ вместе с ключами. Живут только в браузере хозяина и друзьям не рассылаются. */
export const getBrain = () => { const b = disk.get('brain'); return b?.kind && b.kind !== 'gemini' ? { tts: { kind: 'browser' }, stt: { kind: 'browser' }, ...b } : { kind: 'gemini', key: disk.get('key', '') }; };
export const hasBrain = () => { const b = getBrain(); return b.kind === 'gemini' ? !!b.key : !!(b.base && b.model); };

// Что мастеру-человеку разрешено вызывать по сети.
const GM_CAN = new Set(['check', 'attack', 'freeRoll', 'startFight', 'nextTurn', 'enemyAttack', 'endFight', 'ability', 'useItem', 'changeHp', 'give', 'openChapter', 'setScene', 'setPlace', 'rest', 'finish', 'silence']);

class Session {
  constructor() {
    this.subs = new Set(); this.sound = new Sound(); this.role = null; this.s = null; this.net = 'idle'; this.caption = null; this.heard = null; this.notice = null;
    const me = disk.get('me') || {};
    this.me = { pid: me.pid || newId(), name: me.name || '' };
    addEventListener('storage', e => { if (e.key === 'dnd.relay' && this.isHost) { this.spread(this.relay); if (this.relay) this.tell('Настройки пересылки обновились. Отправь друзьям ссылку заново.'); } });
    this.home = this.me.pid; this.sound.device = disk.get('mic', ''); this.sound.people = disk.get('vols', {});
    disk.set('me', this.me);
    addEventListener('pagehide', () => this.save(true));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.sound.ctx?.resume(); if (this.s?.phase === 'game') this.stayAwake(); } });
  }
  watch(fn) { this.subs.add(fn); return () => this.subs.delete(fn); }
  emit() { if (this.queued) return; this.queued = true; requestAnimationFrame(() => { this.queued = false; this.subs.forEach(f => f()); }); setTimeout(() => { if (this.queued) { this.queued = false; this.subs.forEach(f => f()); } }, 300); }
  tell(text, kind = 'info') { this.notice = { text, kind, id: Date.now() }; this.emit(); clearTimeout(this.noticeT); this.noticeT = setTimeout(() => { this.notice = null; this.emit(); }, kind === 'bad' ? 9000 : 4500); }
  setName(name) { this.me.name = cleanName(name); disk.set('me', { pid: this.home, name: this.me.name }); }
  /** Выбирает, кем эта вкладка садится за стол. Обычно это всегда один и тот же игрок. */
  async sit(room) {
    for (const pid of [tab.get(), this.home, newId()]) if (pid && await hold(`dnd-seat-${room}-${pid}`)) { this.me.pid = pid; if (pid !== this.home) tab.set(pid); return; }
  }
  get isHost() { return this.role === 'host'; }
  get isGm() { return !!this.s && this.s.master.kind === 'human' && this.s.master.pid === this.me.pid; }
  get hero() { return this.s?.heroes[this.me.pid]; }
  get link_() { const r = this.isHost ? this.relay : this.link?.relay; return `${location.origin}${location.pathname}#${this.room}${r ? '.' + packRelay(r) : ''}`; }
  /** Пересылка хозяина. Сохраняем, только если через неё прошло настоящее сообщение. */
  get relay() { return disk.get('relay'); }
  async setRelay(text) {
    const r = parseRelay(text);
    if (!r) return { ok: false, why: 'text' };
    const out = await testRelay(r); trace('сеть', `проверка пересылки: ${out.ok ? 'работает' : out.why}`);
    if (out.ok) { disk.set('relay', r); this.spread(r); }
    return out;
  }
  /** Программа «Связь» открывает сайт с готовыми настройками. Они живут, пока она запущена. */
  async adoptRelay(packed) {
    const r = unpackRelay(packed); if (!r) return;
    this.tell('Проверяю пересылку…');
    const out = await testRelay(r); trace('сеть', `пересылка из программы: ${out.ok ? 'работает' : out.why}`);
    if (!out.ok) return this.tell('Пересылка из программы не ответила. Закрой программу и запусти ещё раз.', 'bad');
    disk.set('relay', { ...r, temp: true }); this.spread(this.relay);
    this.tell('Пересылка включена. Открой комнату и отправь друзьям ссылку из неё.');
  }
  /** Настройки из программы устаревают, когда её закрывают. Мёртвые в ссылку не кладём. */
  async freshRelay() {
    const r = this.relay; if (!r?.temp || (await testRelay(r, 9000)).ok || this.relay?.credential !== r.credential) return;
    this.dropRelay(); this.tell('Пересылка больше не отвечает, я её убрал. Если друг не сможет войти, запусти программу «Связь» ещё раз.', 'bad');
  }
  dropRelay() { disk.del('relay'); this.spread(null); }
  spread(r) { this.stuck = false; this.link?.setRelay(r); this.broadcast({ t: 'relay', r }); this.emit(); }

  // ——— хозяин ———
  async host({ story, master }) {
    this.role = 'host'; this.room = newRoomCode(); this.story = story; this.me.pid = this.home;
    await hold('dnd-room-' + this.room); await hold(`dnd-seat-${this.room}-${this.me.pid}`);
    const adventure = { id: story.id, title: story.title, cover: story.cover, custom: !!story.custom };
    await this.openTable(newState({ room: this.room, adventure, master }));
    this.game.join({ pid: this.me.pid, name: this.me.name, host: true });
  }
  async resume(room) {
    const saved = disk.get('game.' + room);
    if (!saved?.state) throw new Error('Сохранённая партия не нашлась в этом браузере.');
    if (!(await hold('dnd-room-' + room))) throw new Error('Эта партия уже открыта в другой вкладке.');
    await hold(`dnd-seat-${room}-${this.home}`);
    this.role = 'host'; this.room = room; this.me.pid = this.home; this.story = saved.story || adventureById[saved.state.adventure.id];
    for (const p of Object.values(saved.state.players)) p.online = p.pid === this.me.pid;
    saved.state.gm = null; saved.state.ears = null;
    await this.openTable(saved.state);
    this.game.setOnline(this.me.pid, true);
    if (this.s.phase === 'game') this.startMaster(true);
  }
  async openTable(state) {
    await this.sound.init();
    this.game = new Game(state, { story: this.story, onChange: () => this.changed() });
    this.s = state;
    location.hash = this.room;
    await this.sound.openMic();
    this.link = new Link({
      room: this.room, host: true, relay: this.relay, me: () => ({ pid: this.me.pid, name: this.me.name }),
      on: {
        status: s => { this.net = s; if (s === 'ready' && this.link) { this.seat().peer = this.link.id; this.changed(); } this.emit(); },
        guest: g => { const ok = this.game.join({ pid: g.pid, name: g.name }); if (ok) { this.stuck = false; this.s.players[g.pid].peer = g.peer; this.changed(); } return ok; },
        stuck: () => { this.stuck = true; this.emit(); },
        welcome: pid => { if (this.relay) this.link.send({ t: 'relay', r: this.relay }, pid); if (this.s.master.pid === pid) this.link.send({ t: 'story', story: this.story }, pid); this.flush(); },
        gone: pid => this.game.setOnline(pid, false),
        message: (pid, m) => this.handle(pid, m),
        stream: (who, stream, kind) => { this.sound.play(who, stream, kind); if (kind === 'voice') this.hearing?.add(who, who); this.emit(); },
        streamEnd: who => { this.hearing?.remove(who); this.sound.drop(who); this.emit(); },
        voice: () => this.emit(),
      },
    });
    this.freshRelay();
    this.link.setStream(this.sound.local);
    this.ownMic();
    this.changed();
  }
  seat(pid = this.me.pid) { return this.s?.players[pid] || {}; }
  ownMic() { const mic = this.sound.micOk ? (this.sound.muted ? 'off' : 'on') : 'none'; if (this.isHost) { if (this.s.players[this.me.pid]) { this.s.players[this.me.pid].mic = mic; this.changed(); } } else this.act('mic', { mic }); }

  /** Любое изменение стола: перерисовать у себя, разослать друзьям, сохранить. */
  changed() {
    this.applySilence(); this.emit(); this.localEars();
    if (this.s?.phase === 'end' && this.ai && !this.ending) { this.ending = true; setTimeout(() => { this.stopMaster(); this.ending = false; }, 300); }
    if (!this.flushT) this.flushT = setTimeout(() => this.flush(), 90);
    if (!this.saveT) this.saveT = setTimeout(() => this.save(), 1500);
  }
  flush() {
    clearTimeout(this.flushT); this.flushT = null;
    if (!this.link || !this.isHost) return;
    this.link.setRoster(Object.values(this.s.players).filter(p => p.pid !== this.me.pid));
    const { log, speech, ...rest } = this.s, state = { t: 'state', s: rest };
    for (const [pid, c] of this.link.conns) {
      this.link.send(state, pid);
      const feed = { t: 'feed', log: log.filter(x => x.id > c.mark.log), speech: speech.filter(x => x.id > c.mark.speech) };
      if (feed.log.length || feed.speech.length) { c.mark = { log: log.at(-1)?.id || 0, speech: speech.at(-1)?.id || 0 }; this.link.send(feed, pid); }
    }
  }
  save(now) {
    clearTimeout(this.saveT); this.saveT = null;
    if (!this.isHost || !this.s) return;
    const ok = disk.set('game.' + this.room, { state: this.s, story: this.story.custom ? this.story : null });
    const heroes = Object.values(this.s.heroes).map(h => h.name);
    disk.set('games', [{ room: this.room, title: this.s.adventure.title, cover: this.s.scene, place: this.s.place, phase: this.s.phase, heroes, t: Date.now() }, ...savedGames().filter(g => g.room !== this.room)].slice(0, 8));
    if (!ok && !now && !this.warned) { this.warned = true; this.tell('Браузер не даёт сохранить партию. Не закрывай вкладку до конца игры.', 'bad'); }
  }

  handle(pid, m) {
    if (m.t !== 'act') return;
    const g = this.game, a = m.args || {}, r = a.id && g.roll(a.id), boss = pid === this.me.pid || pid === g.gmPid;
    if (m.a === 'hero') { const late = g.s.phase === 'game' && !g.s.heroes[pid]; g.setHero(pid, a.choice); if (late && g.s.heroes[pid]) this.ai?.joined(g.s.heroes[pid]); }
    else if (m.a === 'unsilence' && boss && (pid === this.me.pid || pid === g.gmPid)) g.silence({ hero: String(a.pid || ''), lift: true });
    else if (m.a === 'take') g.takeHero(pid, String(a.pid || ''));
    else if (m.a === 'roll' && r && (r.pid === pid || boss)) g.spin(r.id);
    else if (m.a === 'coin' && r?.pid === pid) g.useCoin(r.id);
    else if (m.a === 'keep' && r?.stage === 'coin' && (r.pid === pid || boss)) g.finalize(r.id);
    else if (m.a === 'mic') { if (g.s.players[pid]) { g.s.players[pid].mic = ['on', 'off', 'none'].includes(a.mic) ? a.mic : 'none'; this.changed(); } }
    else if (m.a === 'stt') this.hearing?.final(pid, String(a.text || ''));
    else if (m.a === 'gm' && pid === g.gmPid && GM_CAN.has(a.fn)) Promise.resolve(a.fn === 'openChapter' || a.fn === 'setScene' || a.fn === 'setPlace' ? g[a.fn](a.arg) : g[a.fn](a.arg || {})).then(out => { if (out?.error) this.whisper(pid, out.error); }, e => console.error(e));
    else if (m.a === 'gmsay' && pid === g.gmPid) { const text = String(a.text || '').slice(0, 1500); if (a.done) { this.broadcast({ t: 'sub', id: 1, done: true }); g.say('master', text); } else this.broadcast({ t: 'sub', id: 1, text }); }
  }
  whisper(pid, text) { if (pid === this.me.pid) this.tell(text, 'bad'); else this.link.send({ t: 'note', text }, pid); }
  broadcast(m) { this.link?.send(m); this.show(m); }
  /** Короткие сообщения, которые не хранятся в состоянии. */
  show(m) {
    if (m.t === 'sub') this.caption = m.done ? null : { id: m.id, text: m.text };
    else if (m.t === 'heard') { this.heard = { ...m, at: Date.now() }; clearTimeout(this.heardT); this.heardT = setTimeout(() => { this.heard = null; this.emit(); }, m.done ? 3800 : 6000); }
    else if (m.t === 'ear') { this.ear = m.step; clearTimeout(this.earT); if (['called', 'nocall', 'queued'].includes(m.step)) this.earT = setTimeout(() => { this.ear = null; this.emit(); }, 7000); }
    else if (m.t === 'speak') (this.mouth ||= new BrowserVoice({ volume: () => this.sound.volume.master })).sayText(m.text);
    else if (m.t === 'hush') this.mouth?.stop();
    else if (m.t === 'note') this.tell(m.text, 'bad');
    this.emit();
  }
  /** Действие игрока: одинаково зовётся и у хозяина, и у гостя. */
  act(a, args) { const m = { t: 'act', a, args }; if (this.isHost) this.handle(this.me.pid, m); else this.link?.send(m); }
  /** Мастер-человек сам решает, когда передать ход, поэтому атаки ход не завершают. */
  gm(fn, arg) { this.act('gm', { fn, arg: ['attack', 'enemyAttack', 'ability'].includes(fn) ? { ...arg, keep_turn: true } : arg }); }

  setMaster(pid) {   // pid игрока или 'ai'
    if (!this.isHost) return;
    this.s.master = pid === 'ai' ? { ...this.s.master, kind: 'ai', pid: null } : { ...this.s.master, kind: 'human', pid };
    if (pid !== 'ai' && this.s.phase === 'game' && !this.s.chapter && !this.s.off) this.game.skipIntro();
    if (pid !== 'ai' && pid !== this.me.pid) this.link.send({ t: 'story', story: this.story }, pid);
    this.changed();
  }
  setAi(patch) { this.s.master = { ...this.s.master, ...patch }; this.changed(); }
  kick(pid) { const c = this.link.conns.get(pid); this.link.send({ t: 'bye' }, pid); setTimeout(() => c?.close(), 300); this.game.removePlayer(pid); }

  start() { this.game.start(); this.startMaster(false); this.stayAwake(); }
  async startMaster(resume) {
    this.stopMaster();
    if (this.s.master.kind !== 'ai') return;
    const brain = getBrain(), key = disk.get('key', ''), stt = brain.kind === 'gemini' ? 'gemini' : brain.stt.kind;
    this.s.master.brain = brain.kind; this.s.ears = stt === 'browser' ? 'browser' : null;
    this.ai = new AiMaster({
      game: this.game, story: this.story, brain, tell: m => this.link?.send(m), sound: this.sound, settings: this.s.master, send: m => this.broadcast(m),
      onStatus: (state, note) => { this.s.gm = { state, note }; this.changed(); },
    });
    const nameOf = pid => this.s.heroes[pid]?.name || this.s.players[pid]?.name || 'Игрок';
    this.intent = new Intent({ key, short: brain.kind === 'gemini' ? undefined : isLocal(brain.base) ? null : (a, b) => askShort(brain, a, b), scene: () => {
      const s = this.s, f = s.fight, o = f?.stage === 'on' && f.order[f.turn], said = s.speech.filter(l => l.who === 'master').at(-1);
      return { said: (this.ai?.line?.text || said?.text || '').slice(-400), heroes: this.game.party().map(h => h.name).join(', ') + (this.game.introHero() ? `. Сейчас сцена героя ${this.game.introHero().name}` : ''), turn: o ? this.game.turnName(o) : '', alone: Object.values(s.players).filter(p => p.online).length < 2, asked: !!said && /\?\s*$/.test(said.text) && Date.now() - said.t < 25000 };
    } });
    this.hearing = new Hearing({
      judge: async (pid, text, chat) => {
        if (this.s.master.wake === 'word') return false;
        return this.intent.toMaster(text, chat.map(c => ({ name: nameOf(c.pid), text: c.text })), nameOf(pid));
      },
      make: stt === 'browser' ? null : o => (stt === 'api' ? new PhraseEars({ ...o, cfg: brain.stt }) : new Ears({ ...o, key })), sound: this.sound, vocab: () => ['Мастер', ...this.game.party().map(h => h.name), ...(this.story.vocab || []), ...this.game.party().flatMap(h => h.abilities.map(a => a.name))], echo: () => this.ai?.lastWords || '',
      on: {
        step: (pid, step) => { if (pid === this.me.pid) { if (step === 'voice') this.spoke = true; this.show({ t: 'ear', step }); } else this.link?.send({ t: 'ear', step }, pid); },
        heard: (pid, text, done, called) => this.broadcast({ t: 'heard', pid, text: text.slice(-220), done, called }),
        called: (pid, text, chat, byName) => { this.game.say(pid, text); if (byName) this.ai?.called(pid, text, chat); else if (this.ai?.overheard(pid, text, chat)) this.hearing?.on.step(pid, 'queued'); },
        trouble: (why, text) => { trace('слух', `переход на распознавание браузером: ${why} ${text}`); this.s.ears = 'browser'; this.changed(); this.localEars(); this.tell(`Распознавание речи не заработало (${text}) Дальше речь распознаёт браузер каждого игрока: нужен Chrome или Edge.`, 'bad'); },
      },
    });
    this.link.setMasterStream(this.sound.masterVoice.out.stream);
    this.hearing.add(this.me.pid, 'me');
    for (const p of Object.values(this.s.players)) if (p.pid !== this.me.pid && this.sound.nodes.has(p.pid)) this.hearing.add(p.pid, p.pid);
    this.ai.start(resume);
    this.spoke = false; this.deaf = false; clearTimeout(this.deafT);
    this.deafT = setTimeout(() => { if (this.ai && !this.spoke && this.s.ears !== 'browser') { this.deaf = true; trace('микрофон', 'за минуту не услышал хозяина'); this.emit(); } }, 60000);
  }
  stopMaster() { this.ai?.close(); this.hearing?.close(); this.ai = this.hearing = null; this.caption = null; if (this.s) this.s.gm = null; }
  skipIntro() { this.game.skipIntro(); this.ai?.say('[Игроки просят пропустить пролог. Отряд уже знаком и взялся за дело.]\nСкажи в двух фразах, кто их нанял и зачем, и опиши первое место приключения.'); }
  retryMaster() { if (this.ai && this.s.gm?.state !== 'error') this.ai.retry(); else this.startMaster(true); }
  pause() { this.stopMaster(); this.s.gm = { state: 'paused', note: '' }; this.changed(); }

  // ——— гость ———
  async join(room, relay) {
    this.role = 'guest'; this.room = room; this.net = 'connecting';
    await this.sit(room);
    await this.sound.openMic();
    this.link = new Link({
      room, host: false, relay, me: () => ({ pid: this.me.pid, name: this.me.name }),
      on: {
        status: s => { this.net = s; if (s === 'ready') this.ownMic(); this.emit(); },
        message: (_, m) => this.fromHost(m),
        stream: (who, stream, kind) => { this.sound.play(who, stream, kind); this.emit(); },
        streamEnd: who => { this.sound.drop(who); this.emit(); },
        voice: () => this.emit(),
      },
    });
    this.link.setStream(this.sound.local);
    this.emit();
  }
  fromHost(m) {
    if (m.t === 'state') {
      const was = this.s;
      this.s = { ...m.s, log: was?.log || [], speech: was?.speech || [] };
      this.link.setRoster(Object.values(this.s.players).filter(p => p.pid !== this.me.pid));
      if (was?.phase !== this.s.phase && this.s.phase === 'game') this.stayAwake();
      this.applySilence(); this.localEars(); this.emit();
    } else if (m.t === 'feed' && this.s) {
      const add = (a, b, cap) => { const last = a.at(-1)?.id || 0; return [...a, ...b.filter(x => x.id > last)].slice(-cap); };
      this.s.log = add(this.s.log, m.log, 140); this.s.speech = add(this.s.speech, m.speech, 90); this.emit();
    } else if (m.t === 'story') { this.story = m.story; this.emit(); }
    else if (m.t === 'relay') this.link.setRelay(m.r);
    else if (m.t === 'full') { this.link.close(); this.net = 'full'; this.emit(); }
    else if (m.t === 'bye') { this.leave(); this.tell('Хозяин комнаты убрал тебя из партии.', 'bad'); }
    else this.show(m);
  }

  // ——— общее ———
  /** Распознавание силами браузера: запасной путь для игроков и субтитры мастера-человека. На телефоне оно отбирает микрофон у звонка, поэтому там субтитров нет. */
  get captions() { return !PHONE && BrowserEars.ok; }
  localEars() {
    const need = this.s?.phase === 'game' && !this.sound.muted && !this.silenced && ((this.isGm && !PHONE) || (this.s.ears === 'browser' && !this.isGm));
    if (need && !this.ears) { this.ears = new BrowserEars((text, done) => { if (this.isGm) this.act('gmsay', { text, done }); else { if (text && !done && this.ear !== 'voice') this.show({ t: 'ear', step: 'voice' }); if (done) this.act('stt', { text }); } }, () => (this.sound.micOk ? this.sound.local?.getAudioTracks()[0] : null)); this.ears.start(); }
    if (!need && this.ears) { this.ears.stop(); this.ears = null; }
  }
  toggleMic() { this.sound.mute(!this.sound.muted); this.ownMic(); this.localEars(); this.emit(); }
  setPerson(pid, v) { this.sound.setPerson(pid, v); disk.set('vols', this.sound.people); }
  /** Игрок под безмолвием: сайт держит его микрофон выключенным, пока эффект не кончится. */
  get silenced() { return this.s?.phase === 'game' && !this.isGm && this.hero?.silence || null; }
  applySilence() {
    const x = this.silenced;
    if (x && x.id !== this.silenceId) { this.silenceId = x.id; this.silenceEnd = Date.now() + x.secs * 1000; }
    if (!x) this.silenceId = null;
    this.sound.gag(!!x);
  }
  async setMic(id) { this.sound.device = id; disk.set('mic', id); return this.retryMic(); }
  async retryMic() { const ok = await this.sound.openMic(); this.link?.setStream(this.sound.local); this.ownMic(); if (this.isHost) this.hearing?.add(this.me.pid, 'me'); this.emit(); return ok; }
  /** Игрок в сети, но его голос до нас не доходит. */
  silent(pid) { const p = this.s?.players[pid]; return !!p?.online && !!p.peer && pid !== this.me.pid && !!this.link && !this.link.hears(pid); }
  levelOf(pid) { return this.sound.level(pid === this.me.pid ? 'me' : pid); }
  masterLevel() { return this.isHost ? this.sound.voice?.level() || 0 : this.sound.level('master'); }
  async stayAwake() { try { this.lock = await navigator.wakeLock?.request('screen'); } catch { /* не поддерживается */ } }
  leave() {
    if (this.isHost && this.s?.phase === 'lobby' && !Object.keys(this.s.heroes).length) { clearTimeout(this.saveT); this.saveT = null; forgetGame(this.room); } else this.save(true);
    this.stopMaster(); this.ears?.stop(); this.ears = null; this.link?.close(); this.link = null;
    for (const id of [...this.sound.nodes.keys()]) this.sound.drop(id);
    this.sound.local?.getTracks().forEach(t => t.stop()); this.sound.local = null;
    this.mouth?.stop(); this.sound.gag(false); this.lock?.release?.(); this.role = null; this.s = null; this.game = null; this.net = 'idle'; this.caption = this.heard = null;
    freeAll(); history.replaceState(null, '', location.pathname); this.emit();
  }
}
export const session = new Session();
export { buildHero };
