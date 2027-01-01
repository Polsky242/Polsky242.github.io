// Игровой стол. Единственный источник правды: работает только в браузере хозяина комнаты,
// остальным уходит готовый снимок состояния. ИИ-мастер и мастер-человек вызывают одни и те же методы.

import {
  ABILITIES, MASTERY, POTION, STATS, armorOf, attackBonus, buildHero, clamp, cleanName, d, parseDice, rollDice, signed, sumFx,
} from './rules.js';
import { BONDS, beatText, beatsOf, prologueOf } from './prologue.js';

export const SEATS = 4;
const SPIN_MS = 1900;       // сколько катится кубик
const SHOW_MS = 2600;       // сколько результат висит на экране
const COIN_MS = 20000;      // сколько ждём решения про монету удачи
const PHYSICAL = ['рубящий', 'колющий', 'дробящий'];

const uid = p => p + Math.random().toString(36).slice(2, 9);
/** Чем бьёт герой, у которого отобрали оружие. */
const FISTS = { id: 'fists', name: 'Кулаки', dice: '1d2', stat: 'str', type: 'дробящий' };
/** Мастер зовёт в бой того, кто уже мёртв. */
class Dead { constructor(d) { this.answer = { error: `${d.name} мёртв: погиб в месте «${d.place}»${d.why ? `, ${d.why}` : ''}. Мёртвые не встают. Если это кто-то другой, назови его иначе.` }; } }
const norm = s => String(s ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9 ]/gi, ' ').replace(/\s+/g, ' ').trim();

export function newState({ room, adventure, master }) {
  return {
    v: 1, room, createdAt: Date.now(), updatedAt: Date.now(), seq: 0, phase: 'lobby',
    adventure, master, players: {}, heroes: {}, chapter: null, scene: adventure.cover, place: adventure.title,
    visited: [], fight: null, rolls: [], facts: [], log: [], speech: [], result: null,
    tally: { rolls: 0, crits: 0, fails: 0 },
  };
}

export class Game {
  /** story: приключение с главами. onChange вызывается после каждого изменения состояния. */
  constructor(state, { story, onChange }) {
    this.s = state;
    this.story = story;
    this.onChange = onChange || (() => {});
    this.waits = new Map();
    this.timers = new Map();
    this.speed = 1;
    state.rolls = [];   // обещания о бросках не переживают перезагрузку страницы
    if (['open', 'init'].includes(state.fight?.stage)) state.fight = null;
    for (const h of Object.values(state.heroes)) h.silence = null;
  }
  changed() { this.s.updatedAt = Date.now(); this.onChange(this.s); }
  log(kind, text, more) {
    this.s.log.push({ id: ++this.s.seq, kind, text, t: Date.now(), ...more });
    if (this.s.log.length > 140) this.s.log.splice(0, this.s.log.length - 140);
  }
  say(who, text) {
    const line = { id: ++this.s.seq, who, text: String(text).trim().slice(0, 4000), t: Date.now() };
    if (!line.text) return;
    this.s.speech.push(line);
    if (this.s.speech.length > 90) this.s.speech.splice(0, this.s.speech.length - 90);
    this.changed();
  }

  // ——— игроки и герои ———

  join({ pid, name, host }) {
    const s = this.s, known = s.players[pid];
    if (known) { known.online = true; if (cleanName(name)) known.name = cleanName(name); }
    else {
      // Место держим за теми, кто в сети. Ушедший без героя место освобождает, ушедший с героем сможет забрать его с другого устройства.
      if (Object.values(s.players).filter(p => p.online || p.host).length >= SEATS) return false;
      for (const p of Object.values(s.players)) if (!p.online && !p.host && !s.heroes[p.pid] && p.pid !== this.gmPid) delete s.players[p.pid];
      s.players[pid] = { pid, name: cleanName(name) || 'Игрок', host: !!host, online: true };
    }
    this.changed();
    return true;
  }
  setOnline(pid, online) {
    const p = this.s.players[pid];
    if (!p || p.online === online) return;
    p.online = online;
    if (!online) for (const r of this.s.rolls) if (r.pid === pid && r.stage === 'wait') this.spin(r.id);
    this.changed();
  }
  removePlayer(pid) {
    if (this.s.players[pid]?.host) return;
    delete this.s.players[pid]; delete this.s.heroes[pid];
    if (this.s.master.pid === pid) this.s.master.pid = null;
    this.changed();
  }
  setHero(pid, choice) {
    if (!this.s.players[pid]) return;
    if (this.s.phase !== 'lobby' && this.s.heroes[pid]) return;
    const h = this.s.heroes[pid] = { pid, choice, ...buildHero(choice) };
    if (this.party().some(x => x !== h && norm(x.name) === norm(h.name))) h.name = `${h.name.slice(0, 21)} II`;   // иначе мастер их перепутает
    if (this.s.phase === 'game') this.log('info', `${this.s.heroes[pid].name} присоединяется к отряду`);
    this.changed();
  }
  /** Игрок вернулся с другого устройства и забирает героя, чей хозяин не в сети. */
  takeHero(pid, from) {
    const s = this.s, old = s.players[from], h = s.heroes[from];
    if (!s.players[pid] || s.heroes[pid] || !h || !old || old.online || old.host) return false;
    s.heroes[pid] = { ...h, pid };
    delete s.heroes[from]; delete s.players[from];
    for (const o of s.fight?.order || []) if (o.id === from) o.id = pid;
    if (s.intro) s.intro.beats = s.intro.beats.map(b => (b === 'hero:' + from ? 'hero:' + pid : b));
    this.log('info', `${h.name} снова в игре, теперь за него играет ${s.players[pid].name}`);
    this.changed();
    return true;
  }
  get gmPid() { return this.s.master.kind === 'human' ? this.s.master.pid : null; }
  /** Герои, которые сейчас в игре: у мастера-человека героя нет. */
  party() { return Object.values(this.s.heroes).filter(h => h.pid !== this.gmPid && this.s.players[h.pid]); }

  hero(name) {
    const list = this.party(), q = norm(name);
    if (!q) return null;
    return list.find(h => h.pid === name) || list.find(h => norm(h.name) === q)
      || list.find(h => norm(h.name).split(' ')[0] === q.split(' ')[0])
      || (q.length > 3 && list.find(h => norm(h.name).slice(0, 4) === q.slice(0, 4)))
      || (list.length === 1 ? list[0] : null);
  }
  enemy(name) {
    const list = this.s.fight?.enemies || [], q = norm(name);
    if (!q) return null;
    return list.find(e => e.id === name) || list.find(e => !e.dead && norm(e.name) === q) || list.find(e => norm(e.name) === q)
      || list.find(e => !e.dead && (norm(e.name).startsWith(q) || q.startsWith(norm(e.name))))
      || (q.length > 3 && list.find(e => !e.dead && norm(e.name).slice(0, 4) === q.slice(0, 4))) || null;
  }
  noHero(name) { return { error: `Героя «${name}» нет. Герои: ${this.party().map(h => h.name).join(', ') || 'никого'}.` }; }
  noEnemy(name) {
    const list = (this.s.fight?.enemies || []).filter(e => !e.dead).map(e => e.name);
    return { error: this.s.fight ? `Врага «${name}» нет. Враги: ${list.join(', ')}.` : 'Сейчас нет боя. Напасть можно через ask_attack, начать общую драку через start_fight.' };
  }

  start() {
    this.s.phase = 'game';
    const first = this.story.chapters[0];
    if (this.s.master.kind === 'ai' && !this.s.chapter && !this.s.off && first && this.party().length) {
      const p = prologueOf(this.story);
      this.s.intro = { beats: beatsOf(this.party()), at: 0, turns: 0, bond: BONDS[d(BONDS.length) - 1] };
      this.s.place = p.place; this.s.scene = p.scene;
      this.log('scene', p.place); this.changed();
      return;
    }
    if (!this.s.chapter && !this.s.off && first) this.openChapter(first.id, true);
    this.changed();
  }

  // ——— пролог ———
  /** Что мастеру делать сейчас. Ушедших героев пропускаем. */
  introText() {
    const it = this.s.intro;
    return it ? beatText(it.beats[it.at], { story: this.story, heroes: this.party(), bond: it.bond, first: this.story.chapters[0].id }) : '';
  }
  introHero() { const b = this.s.intro?.beats[this.s.intro.at]; return b?.startsWith('hero:') ? this.s.heroes[b.slice(5)] : null; }
  nextBeat() {
    const it = this.s.intro;
    if (!it) return { error: 'Пролог уже закончен. Веди приключение.' };
    if (it.at === it.beats.length - 1) return { error: `Это последний шаг. Когда герои согласятся, вызови open_chapter с id ${this.story.chapters[0].id}. Если отказались, вызови go_off_story.` };
    do it.at++; while (it.beats[it.at].startsWith('hero:') && !this.party().some(h => 'hero:' + h.pid === it.beats[it.at]));
    it.turns = 0; this.changed();
    return { следующий_шаг: this.introText() };
  }
  /** Сразу к приключению. */
  skipIntro() { this.s.intro = null; if (!this.s.chapter) this.openChapter(this.story.chapters[0].id); this.changed(); }

  // ——— броски ———

  /** Просит игрока бросить кубик и ждёт результата. */
  askRoll(spec) {
    const r = { id: uid('r'), stage: 'wait', mode: 'normal', bonus: 0, take: 0, t: Date.now(), ...spec };
    this.s.rolls.push(r);
    const done = new Promise(res => this.waits.set(r.id, res));
    if (r.auto || !this.s.players[r.pid]?.online) this.spin(r.id); else this.changed();
    return done;
  }
  roll(id) { return this.s.rolls.find(r => r.id === id); }
  later(id, ms, fn) { clearTimeout(this.timers.get(id)); this.timers.set(id, setTimeout(fn, ms / this.speed)); }

  spin(id) {
    const r = this.roll(id);
    if (!r || r.stage !== 'wait') return;
    const hero = this.s.heroes[r.pid];
    const isD20 = r.groups.length === 1 && r.groups[0].s === 20 && r.groups[0].n === 1;
    r.take++;
    if (isD20) {
      let mode = r.mode, extra = 0;
      if (hero && r.take === 1) {
        if (r.kind === 'attack' && hero.fx.some(f => f.adv)) { mode = mode === 'dis' ? 'normal' : 'adv'; this.dropFx(hero, f => f.adv && f.until === 'next'); }
        const gift = hero.fx.find(f => f.die);
        if (gift && r.kind !== 'init') { r.gift = rollDice(gift.die).total; this.dropFx(hero, f => f === gift); }
      }
      extra = r.gift || 0;
      r.mode = mode;
      const dice = mode === 'normal' ? [d(20)] : [d(20), d(20)];
      const pick = mode === 'adv' ? Math.max(...dice) : mode === 'dis' ? Math.min(...dice) : dice[0];
      const total = pick + r.bonus + extra;
      r.res = { dice: [dice], pick, extra, total, crit: pick === 20 ? 'hit' : pick === 1 ? 'miss' : null };
      if (r.dc != null) r.res.ok = pick === 20 || (pick !== 1 && total >= r.dc);
      if (r.pid) { this.s.tally.rolls++; if (pick === 20) this.s.tally.crits++; if (pick === 1) this.s.tally.fails++; }
    } else {
      const dice = r.groups.map(g => Array.from({ length: g.n }, () => d(g.s)));
      r.res = { dice, total: Math.max(0, dice.flat().reduce((a, b) => a + b, 0) + r.bonus) };
      if (r.pid) this.s.tally.rolls++;
    }
    r.stage = 'spin';
    this.changed();
    this.later(id, r.pid ? SPIN_MS : SPIN_MS * 0.75, () => this.settle(id));
  }
  settle(id) {
    const r = this.roll(id);
    if (!r || r.stage !== 'spin') return;
    const hero = this.s.heroes[r.pid];
    if (r.res.ok === false && hero?.coins > 0 && this.s.players[r.pid]?.online && (r.kind === 'check' || r.kind === 'attack')) {
      r.stage = 'coin';
      this.changed();
      this.later(id, COIN_MS, () => this.finalize(id));
    } else this.finalize(id);
  }
  useCoin(id) {
    const r = this.roll(id), hero = this.s.heroes[r?.pid];
    if (!r || r.stage !== 'coin' || !(hero?.coins > 0)) return;
    hero.coins--;
    this.log('coin', `${hero.name} тратит монету удачи и перебрасывает`, { pid: r.pid });
    r.stage = 'wait';
    this.spin(id);
  }
  finalize(id) {
    const r = this.roll(id);
    if (!r || r.stage === 'done') return;
    clearTimeout(this.timers.get(id));
    r.stage = 'done';
    this.log('roll', this.rollText(r), { pid: r.pid, ok: r.kind === 'enemy' ? !r.res.ok : r.res.ok, crit: r.res.crit });
    this.changed();
    this.later(id, SHOW_MS, () => { this.s.rolls = this.s.rolls.filter(x => x.id !== id); this.timers.delete(id); this.changed(); });
    this.waits.get(id)?.(r.res);
    this.waits.delete(id);
  }
  rollText(r) {
    const who = this.s.heroes[r.pid]?.name || r.who || 'Мастер', x = r.res;
    if (x.pick != null) {
      const two = r.mode === 'normal' ? '' : ` (${x.dice[0].join(' и ')}, ${r.mode === 'adv' ? 'преимущество' : 'помеха'})`;
      const sum = `${x.pick}${r.bonus ? ' ' + signed(r.bonus).replace(/^(.)/, '$1 ') : ''}${x.extra ? ` + ${x.extra}` : ''}`;
      const hit = r.kind === 'attack' || r.kind === 'enemy', verdict = x.ok == null ? '' : x.ok ? (hit ? ', попадание' : ', успех') : hit ? ', промах' : ', неудача';
      return `${who}: ${r.label}. ${sum === String(x.total) ? x.total : `${sum} = ${x.total}`}${two}${verdict}`;
    }
    return `${who}: ${r.label}. ${x.dice.flat().join(' + ')}${r.bonus ? ' ' + signed(r.bonus).replace(/^(.)/, '$1 ') : ''} = ${x.total}`;
  }
  dropFx(hero, test) { hero.fx = hero.fx.filter(f => !test(f)); }

  static mode(x) {
    const q = norm(x);
    return /^(adv|преим)/.test(q) ? 'adv' : /^(dis|помех)/.test(q) ? 'dis' : 'normal';
  }
  static stat(x) {
    const q = norm(x);
    return STATS.find(s => s.id === q || norm(s.name) === q || norm(s.gen) === q || (q.length > 2 && norm(s.name).startsWith(q.slice(0, 4))));
  }

  // ——— то, что умеет мастер ———

  async check({ hero, stat, difficulty, reason, mode }) {
    const h = this.hero(hero), st = Game.stat(stat);
    if (!h) return this.noHero(hero);
    if (!st) return { error: `Характеристики «${stat}» нет. Есть: ${STATS.map(s => s.name).join(', ')}.` };
    const dc = clamp(Math.round(Number(difficulty) || 12), 5, 25);
    const res = await this.askRoll({
      pid: h.pid, kind: 'check', label: `проверка ${st.gen}`, stat: st.id, reason: String(reason || '').slice(0, 120),
      groups: [{ n: 1, s: 20 }], bonus: h.stats[st.id], dc, mode: Game.mode(mode),
    });
    return { герой: h.name, проверка: st.name, итог: res.ok ? 'УСПЕХ' : 'НЕУДАЧА', выпало: res.pick, всего: res.total, сложность: dc, ...critNote(res) };
  }

  async freeRoll({ hero, dice, reason }) {
    const h = this.hero(hero), p = parseDice(dice);
    if (!h) return this.noHero(hero);
    if (!p || !p.n) return { error: `Не понимаю кубики «${dice}». Пример: 2d6+1.` };
    const res = await this.askRoll({ pid: h.pid, kind: 'free', label: String(reason || 'бросок').slice(0, 60), groups: [{ n: p.n, s: p.s }], bonus: p.flat });
    return { герой: h.name, выпало: res.total };
  }

  /** Атака обычно завершает ход, поэтому следующий ход объявляем сразу. keep: ход ещё не закончен. */
  pass(out, keep) {
    const f = this.s.fight;
    if (!f || f.stage !== 'on' || keep === true || keep === 'true') return out;
    return { ...out, дальше: this.nextTurn() };
  }

  /** В бою с ИИ-мастером действует только тот, чей ход. Мастер-человек решает сам. Возвращает отказ или null. */
  notYet(id) {
    const f = this.s.fight;
    if (!f || this.s.master.kind !== 'ai') return null;
    if (f.stage !== 'on') return { error: 'Идёт бросок инициативы. Дождись порядка хода.' };
    const now = f.order[f.turn];
    if (!now || now.id === id || (now.k === 'e' && f.enemies.some(e => e.id === id))) return null;
    return { error: `Сейчас ходит ${this.turnName(now)}. Действие не состоялось. Ответь только: «Сейчас не твой ход».` };
  }
  /** Одна атака за раз: вторая не начнётся, пока не упали кубики первой. */
  async attack(a) {
    if (this.striking) return { error: 'Прошлая атака ещё не закончена, дождись её броска.' };
    this.striking = true;
    try { return await this.strike(a); } finally { this.striking = false; }
  }
  async strike({ hero, enemy, weapon, mode, keep_turn, foe_hp, foe_armor, others }) {
    const h = this.hero(hero);
    if (!h) return this.noHero(hero);
    if (h.down) return { error: `${h.name} без сознания и не может атаковать.` };
    const wait = this.notYet(h.pid);
    if (wait) return wait;
    const rival = this.party().find(x => x.pid !== h.pid && (norm(x.name) === norm(enemy) || norm(x.name).split(' ')[0] === norm(enemy)));
    if (rival && !this.enemy(enemy)) return this.duel(h, rival, weapon, mode, keep_turn);
    // Бой ещё не идёт: первый удар бросаем сразу, а инициативу уже после него.
    const first = !this.s.fight && this.s.master.kind === 'ai';
    if (first) {
      if (!norm(enemy)) return { error: 'Назови, кого бьёт герой.' };
      let list;
      try { list = this.foesFrom([{ name: enemy, hp: foe_hp, armor: foe_armor }, ...(Array.isArray(others) ? others : [])]); } catch (x) { if (x instanceof Dead) return x.answer; throw x; }
      this.s.fight = { stage: 'open', round: 1, turn: 0, order: [], enemies: list };
      this.log('fight', `${h.name} нападает: ${list[0].name}`, { pid: h.pid }); this.changed();
    }
    const e = first ? this.s.fight.enemies[0] : this.enemy(enemy);
    if (!e) return this.noEnemy(enemy);
    if (e.dead) return { error: `${e.name} уже повержен.` };
    const q = norm(weapon), w = (q && h.weapons.find(x => norm(x.name) === q || norm(x.name).includes(q) || q.includes(norm(x.name)))) || h.weapons[0];
    if (h.silence && w.magic) { if (first) this.s.fight = null; return { error: `${h.name} под безмолвием и не может колдовать. Подойдёт обычное оружие или жест.` }; }
    let m = Game.mode(mode);
    if (e.exposed) { m = m === 'dis' ? 'normal' : 'adv'; e.exposed = false; }
    const res = await this.askRoll({
      pid: h.pid, kind: 'attack', label: `атака, ${w.name.toLowerCase()}`, reason: `Цель: ${e.name}`, target: e.id,
      groups: [{ n: 1, s: 20 }], bonus: attackBonus(h, w), dc: e.ac, mode: m,
    });
    const out = !res.ok ? { герой: h.name, итог: 'ПРОМАХ', выпало: res.pick, всего: res.total, ...critNote(res) }
      : { герой: h.name, итог: 'ПОПАДАНИЕ', ...critNote(res), ...(await this.damageRoll(h, e, w.dice, { type: w.type, bonus: h.stats[w.stat] + sumFx(h, 'dmg'), crit: res.crit === 'hit', label: 'урон' })) };
    if (first && this.s.fight?.stage === 'open') return { ...out, бой: 'начался', ...(await this.initiative()) };
    return this.pass(out, keep_turn);
  }
  /** Герой бьёт героя: те же кубики, что и по врагу. */
  async duel(h, foe, weapon, mode, keep_turn) {
    if (foe.down) return { error: `${foe.name} уже без сознания.` };
    const q = norm(weapon), w = (q && h.weapons.find(x => norm(x.name).includes(q) || q.includes(norm(x.name)))) || h.weapons[0];
    const res = await this.askRoll({ pid: h.pid, kind: 'attack', label: `атака, ${w.name.toLowerCase()}`, reason: `Цель: ${foe.name}`, groups: [{ n: 1, s: 20 }], bonus: attackBonus(h, w), dc: armorOf(foe), mode: Game.mode(mode) });
    if (!res.ok) return this.pass({ герой: h.name, цель: foe.name, итог: 'ПРОМАХ' }, keep_turn);
    const p = parseDice(w.dice), dmg = await this.askRoll({ pid: h.pid, kind: 'damage', label: 'урон', reason: `Цель: ${foe.name}`, groups: [{ n: p.n * (res.crit === 'hit' ? 2 : 1), s: p.s }], bonus: p.flat + h.stats[w.stat] + sumFx(h, 'dmg') });
    const out = this.hurtHero(foe, dmg.total, w.type);
    this.log('hurt', `${foe.name} теряет ${out.took} здоровья, бьёт ${h.name}`, { pid: foe.pid }); this.changed();
    return this.pass({ герой: h.name, цель: foe.name, итог: 'ПОПАДАНИЕ', урон: out.took, у_цели_осталось: foe.down ? '0, без сознания' : `${foe.hp} из ${foe.maxHp}` }, keep_turn);
  }

  /** Бросок урона героя по врагу. Добавки от «Удара исподтишка» и подобных тратятся здесь. */
  async damageRoll(h, e, dice, { type, bonus = 0, crit, label }) {
    const p = parseDice(dice), k = crit ? 2 : 1;
    const extra = h.next.splice(0).map(x => ({ ...parseDice(x.dice), name: x.name }));
    const groups = [{ n: p.n * k, s: p.s }, ...extra.map(x => ({ n: x.n * k, s: x.s, name: x.name }))];
    const res = await this.askRoll({ pid: h.pid, kind: 'damage', label, reason: `Цель: ${e.name}`, groups, bonus: p.flat + bonus });
    const out = this.hurtEnemy(e, res.total, type);
    return { враг: e.name, урон: out.took, ...(out.note && { заметка: out.note }), у_врага_осталось: e.dead ? 'повержен' : `${e.hp} из ${e.max}`, ...this.checkVictory() };
  }
  hurtEnemy(e, amount, type) {
    let took = Math.max(0, Math.round(amount)), note = '';
    if (type && norm(e.resist).includes(norm(type))) { took = Math.floor(took / 2); note = `${type} урон берёт его вполсилы`; }
    else if (type && norm(e.weak).includes(norm(type))) { took *= 2; note = `${type} урон для него вдвойне опасен`; }
    e.hp = Math.max(0, e.hp - took);
    if (!e.hp && !e.dead) { e.dead = true; this.buried(e.name); this.log('kill', `${e.name} повержен`); }
    this.changed();
    return { took, note };
  }
  checkVictory() {
    const f = this.s.fight;
    if (!f || f.enemies.some(e => !e.dead)) return {};
    this.endFight({ outcome: 'победа' });
    return { бой: 'окончен, все враги повержены' };
  }
  hurtHero(h, amount, type) {
    let took = Math.max(0, Math.round(amount)), note = '';
    const physical = !type || PHYSICAL.some(x => norm(type).includes(norm(x)));
    if (physical && h.fx.some(f => f.half)) { took = Math.ceil(took / 2); note = 'урон уменьшен вдвое'; }
    if (type && h.resist && norm(type).includes(norm(h.resist))) { took = Math.ceil(took / 2); note = 'урон уменьшен вдвое'; }
    h.hp = Math.max(0, h.hp - took);
    if (!h.hp && h.relentless) { h.relentless = false; h.hp = 1; note = 'Неукротимость: остаётся на ногах'; this.log('info', `${h.name} не падает: Неукротимость`, { pid: h.pid }); }
    if (!h.hp && !h.down) { h.down = true; this.log('down', `${h.name} падает без сознания`, { pid: h.pid }); }
    this.changed();
    return { took, note };
  }
  healHero(h, n) {
    const was = h.hp;
    h.hp = Math.min(h.maxHp, h.hp + Math.max(0, Math.round(n)));
    if (h.hp > 0) h.down = false;
    this.changed();
    return h.hp - was;
  }

  foesFrom(enemies) {
    const list = [];
    for (const raw of (Array.isArray(enemies) ? enemies : []).slice(0, 8)) {
      const known = this.bestiary(raw.name), n = clamp(Math.round(Number(raw.count) || 1), 1, 8);
      const base = { ...known, ...Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined && v !== null && v !== '')) };
      const title = String(base.name || 'Враг').slice(0, 30), gone = this.isDead(title);
      if (gone) throw new Dead(gone);
      const hp = clamp(Math.round(Number(base.hp) || 10), 1, 120);
      for (let i = 1; i <= n && list.length < 10; i++) {
        list.push({
          id: uid('e'), name: n > 1 ? `${title} ${i}` : title, hp, max: hp, ac: clamp(Math.round(Number(base.armor) || 12), 5, 20),
          atk: clamp(Math.round(Number(base.attack) || 3), 0, 10), dmg: parseDice(base.damage)?.n ? String(base.damage) : '1d6',
          type: String(base.type || ''), resist: String(base.resist || ''), weak: String(base.weak || ''), skip: 0, dis: 0, exposed: false, dead: false,
        });
      }
    }
    return list;
  }
  async startFight({ enemies }) {
    if (this.s.fight) return { error: 'Бой уже идёт.' };
    let list;
    try { list = this.foesFrom(enemies); } catch (e) { if (e instanceof Dead) return e.answer; throw e; }
    if (!list.length) return { error: 'Назови хотя бы одного врага.' };
    this.s.fight = { stage: 'init', round: 1, turn: 0, order: [], enemies: list };
    this.log('fight', `Бой: ${list.map(e => e.name).join(', ')}`);
    return this.initiative();
  }
  /** Все бросают инициативу, сайт выстраивает очередь. */
  async initiative() {
    const heroes = this.party(), list = this.s.fight.enemies;
    this.s.fight.stage = 'init'; this.changed();
    const rolls = await Promise.all(heroes.map(h => h.down ? { total: 0 } : this.askRoll({
      pid: h.pid, kind: 'init', label: 'инициатива', reason: 'Кто ходит раньше', groups: [{ n: 1, s: 20 }], bonus: h.stats.dex,
    })));
    if (!this.s.fight) return { бой: 'уже окончен' };
    this.s.fight.order = [
      ...heroes.map((h, i) => ({ k: 'h', id: h.pid, v: rolls[i].total + 0.5 })),
      ...list.map(e => ({ k: 'e', id: e.id, v: d(20) + 1 })),
    ].sort((a, b) => b.v - a.v);
    this.s.fight.stage = 'on';
    this.s.fight.turn = -1;
    const now = this.nextTurn();
    return { порядок_хода: this.s.fight.order.map(o => this.turnName(o)), ...now };
  }
  turnName(o) { return o.k === 'h' ? this.s.heroes[o.id]?.name : this.s.fight?.enemies.find(e => e.id === o.id)?.name; }

  nextTurn() {
    const f = this.s.fight;
    if (!f || f.stage !== 'on') return { error: 'Сейчас нет боя.' };
    if (this.party().every(h => h.down)) return { ходит: null, заметка: 'Все герои без сознания. Реши по истории, что с ними: плен, пощада или бегство врагов. Закончи бой через end_fight или всё приключение через finish_adventure.' };
    const skipped = [];
    for (let guard = 0; guard < f.order.length * 3; guard++) {
      f.turn++;
      if (f.turn >= f.order.length) { f.turn = 0; f.round++; }
      const o = f.order[f.turn];
      if (o.k === 'h') {
        const h = this.s.heroes[o.id];
        if (!h || h.down || !this.s.players[o.id]) continue;
        this.dropFx(h, x => x.until === 'turn');
        this.changed();
        return { раунд: f.round, ходит: h.name, чей_ход: 'герой', ...(skipped.length && { пропустили_ход: skipped }) };
      }
      const e = f.enemies.find(x => x.id === o.id);
      if (!e || e.dead) continue;
      if (e.skip > 0) { e.skip--; skipped.push(e.name); this.log('info', `${e.name} пропускает ход`); continue; }
      this.changed();
      const row = this.foesInRow();
      return { раунд: f.round, ходит: e.name, чей_ход: 'враг', ...(row.length > 1 && { ходят_подряд: row }), ...(skipped.length && { пропустили_ход: skipped }) };
    }
    this.changed();
    return { ходит: null, заметка: 'Никто не может ходить. Закончи бой через end_fight.' };
  }

  /** Враги, которые ходят подряд, начиная с текущего. */
  foesInRow() {
    const f = this.s.fight, out = [];
    for (let i = 0; i < f.order.length; i++) {
      const o = f.order[(f.turn + i) % f.order.length], h = o.k === 'h' && this.s.heroes[o.id], e = o.k === 'e' && f.enemies.find(x => x.id === o.id);
      if (h && !h.down) break;
      if (e && !e.dead && !(i && e.skip > 0)) out.push(e.name);
    }
    return out;
  }
  /** Удары нескольких врагов подряд за одно обращение к мастеру: бой идёт быстрее. */
  async enemiesAttack({ attacks }) {
    const out = [];
    let next;
    for (const a of (Array.isArray(attacks) ? attacks : []).slice(0, 10)) {
      if (out.length) await new Promise(r => setTimeout(r, 1000 / this.speed));   // чтобы успели рассмотреть прошлый удар
      const aim = this.hero(a?.hero), up = this.party().filter(h => !h.down);
      const { дальше, ...hit } = await this.enemyAttack({ ...a, hero: aim?.down && up.length ? up[d(up.length) - 1].name : a?.hero });
      out.push(hit);
      if (дальше) next = дальше;
      if (!this.s.fight || (дальше && дальше.чей_ход !== 'враг')) break;
    }
    return out.length ? { удары: out, ...(next && { дальше: next }) } : { error: 'Назови, кто из врагов кого бьёт.' };
  }
  async enemyAttack({ enemy, hero, mode, keep_turn }) {
    const e = this.enemy(enemy), h = this.hero(hero);
    if (!e) return this.noEnemy(enemy);
    if (!h) return this.noHero(hero);
    if (e.dead) return { error: `${e.name} уже повержен.` };
    const wait = this.notYet(e.id);
    if (wait) return wait;
    let m = Game.mode(mode);
    if (e.dis > 0) { e.dis--; m = m === 'adv' ? 'normal' : 'dis'; }
    const res = await this.askRoll({
      pid: null, auto: true, who: e.name, kind: 'enemy', label: `атакует, цель ${h.name}`, reason: `Цель: ${h.name}`, groups: [{ n: 1, s: 20 }], bonus: e.atk, dc: armorOf(h), mode: m, victim: h.pid,
    });
    if (!res.ok) return this.pass({ враг: e.name, итог: 'ПРОМАХ' }, keep_turn);
    const p = parseDice(e.dmg), roll = rollDice({ n: p.n * (res.crit === 'hit' ? 2 : 1), s: p.s, flat: p.flat });
    const out = this.hurtHero(h, roll.total, e.type);
    this.log('hurt', `${h.name} теряет ${out.took} здоровья`, { pid: h.pid });
    this.changed();
    return this.pass({ враг: e.name, итог: res.crit === 'hit' ? 'КРИТИЧЕСКОЕ ПОПАДАНИЕ' : 'ПОПАДАНИЕ', герой: h.name, урон: out.took, ...(out.note && { заметка: out.note }), у_героя_осталось: h.down ? '0, без сознания' : `${h.hp} из ${h.maxHp}` }, keep_turn);
  }

  /** Безмолвие, кляп, чары: сайт глушит микрофон игрока. Длится по часам и не больше полутора минут, чтобы никто не застрял без голоса. */
  silence({ hero, seconds, lift, reason }) {
    const all = /^(все|весь|отряд|all)/.test(norm(hero)), list = all ? this.party() : [this.hero(hero)].filter(Boolean);
    if (!list.length) return this.noHero(hero);
    const off = lift === true || lift === 'true', secs = clamp(Math.round(Number(seconds) || 30), 10, 90), names = list.map(h => h.name).join(', ');
    for (const h of list) {
      if (off) { h.silence = null; continue; }
      const id = uid('s');
      h.silence = { id, secs, reason: String(reason || '').slice(0, 60) };
      this.later(id, secs * 1000, () => { const x = Object.values(this.s.heroes).find(y => y.silence?.id === id); if (x) { x.silence = null; this.log('info', `${x.name} снова может говорить`, { pid: x.pid }); this.changed(); } });
    }
    this.log('magic', off ? `Голос возвращается: ${names}` : `Безмолвие, ${secs} с: ${names}`);
    this.changed();
    return off ? { голос_вернулся: names } : { лишены_голоса: names, секунд: secs, заметка: 'Голос вернётся сам. Пока герой молчит, его жесты могут описать товарищи.' };
  }

  endFight({ outcome } = {}) {
    if (!this.s.fight) return { error: 'Сейчас нет боя.' };
    this.s.fight = null;
    const up = [];
    for (const h of this.party()) {
      h.fx = []; h.next = []; h.silence = null;
      if (h.down) { h.hp = 1; h.down = false; up.push(h.name); }
    }
    this.log('fight', `Бой окончен${outcome ? ': ' + String(outcome).slice(0, 60) : ''}`);
    this.changed();
    return { бой: 'окончен', ...(up.length && { очнулись_с_1_здоровья: up }) };
  }

  async ability(args) {
    // Боевое заклинание вне боя: цель становится врагом, потом все бросают инициативу.
    const h = this.hero(args.hero), q = norm(args.ability), a = h?.abilities.find(x => q && (norm(x.name).includes(q) || q.includes(norm(x.name)))), fx = a && ABILITIES[a.id].fx;
    const first = !!fx && !this.s.fight && this.s.master.kind === 'ai' && !!norm(args.target) && a.left > 0 && !h.silence && (['hit', 'auto', 'blast'].includes(fx.t) || (fx.t === 'foe' && fx.who === 'enemy')) && !this.party().some(x => norm(x.name) === norm(args.target));
    if (first) { this.s.fight = { stage: 'open', round: 1, turn: 0, order: [], enemies: this.foesFrom([{ name: args.target, hp: args.foe_hp }]) }; this.log('fight', `${h.name} нападает: ${args.target}`, { pid: h.pid }); }
    const out = await this.applyAbility(args, first), id = out.id;
    delete out.id;
    if (first && this.s.fight?.stage === 'open') return { ...out, бой: 'начался', ...(await this.initiative()) };
    return ['hit', 'auto', 'blast', 'foe'].includes(ABILITIES[id]?.fx.t) ? this.pass(out, args.keep_turn) : out;
  }
  async applyAbility({ hero, ability, target }, first) {
    const h = this.hero(hero);
    if (!h) return this.noHero(hero);
    const q = norm(ability), a = h.abilities.find(x => x.id === ability || norm(x.name) === q) || h.abilities.find(x => q && (norm(x.name).includes(q) || q.includes(norm(x.name))));
    if (!a) return { error: `У ${h.name} нет умения «${ability}». Есть: ${h.abilities.map(x => `${x.name} (${x.left})`).join(', ')}.` };
    if (h.silence && ['wizard', 'cleric', 'bard'].includes(h.cls)) return { error: `${h.name} под безмолвием и не может произнести заклинание.` };
    if (a.left <= 0) return { error: `«${a.name}» уже потрачено до отдыха.` };
    const wait = !first && this.notYet(h.pid);
    if (wait) return wait;
    const fx = ABILITIES[a.id].fx, needsFoe = ['hit', 'auto'].includes(fx.t) || (fx.t === 'foe' && fx.who === 'enemy');
    const foes = (this.s.fight?.enemies || []).filter(e => !e.dead);
    const e = needsFoe ? (this.enemy(target) || (foes.length === 1 ? foes[0] : null)) : null;
    if (needsFoe && !e) return this.noEnemy(target || '');
    if (fx.t === 'blast' && !foes.length) return { id: a.id, применено: a.name, заметка: 'Врагов в бою нет. Опиши эффект сам.' , ...this.spend(h, a) };
    this.spend(h, a);
    const done = { id: a.id, применено: a.name };
    const ally = this.hero(target) || h;

    if (fx.t === 'heal') {
      const p = parseDice(fx.dice), who = fx.who === 'party' ? this.party() : fx.who === 'self' ? [h] : [ally];
      const res = await this.askRoll({ pid: h.pid, kind: 'heal', label: a.name.toLowerCase(), reason: who.length > 1 ? 'Весь отряд' : who[0].name, groups: [{ n: p.n, s: p.s }], bonus: p.flat });
      for (const t of who) this.healHero(t, res.total);
      this.log('heal', `${who.map(t => t.name).join(', ')}: +${res.total} здоровья`);
      this.changed();
      return { ...done, вылечено: res.total, кого: who.map(t => `${t.name} ${t.hp} из ${t.maxHp}`) };
    }
    if (fx.t === 'hit') {
      const res = await this.askRoll({ pid: h.pid, kind: 'attack', label: `атака, ${a.name.toLowerCase()}`, reason: `Цель: ${e.name}`, target: e.id, groups: [{ n: 1, s: 20 }], bonus: h.stats[fx.stat] + MASTERY + sumFx(h, 'atk'), dc: e.ac });
      if (!res.ok) return { ...done, итог: 'ПРОМАХ' };
      return { ...done, итог: 'ПОПАДАНИЕ', ...(await this.damageRoll(h, e, fx.dice, { type: fx.dmg, crit: res.crit === 'hit', label: 'урон' })) };
    }
    if (fx.t === 'auto') return { ...done, ...(await this.damageRoll(h, e, fx.dice, { type: fx.dmg, label: 'урон' })) };
    if (fx.t === 'blast') {
      const p = parseDice(fx.dice);
      const res = await this.askRoll({ pid: h.pid, kind: 'damage', label: a.name.toLowerCase(), reason: 'По всем врагам', groups: [{ n: p.n, s: p.s }], bonus: p.flat });
      const hits = foes.filter(x => !x.dead).map(x => {
        const half = d(20) + 1 >= 13, out = this.hurtEnemy(x, half ? Math.floor(res.total / 2) : res.total, fx.dmg);
        return `${x.name}: ${out.took}${half ? ' (увернулся, половина)' : ''}${x.dead ? ', повержен' : `, осталось ${x.hp}`}`;
      });
      return { ...done, урон_по_врагам: hits, ...this.checkVictory() };
    }
    if (fx.t === 'next') { h.next.push({ name: a.name, dice: fx.dice }); this.changed(); return { ...done, эффект: `Следующее попадание ${h.name}: +${fx.dice} урона. Теперь вызови ask_attack.` }; }
    if (fx.t === 'buff') {
      const who = fx.who === 'party' ? this.party() : fx.who === 'self' ? [h] : [ally];
      for (const t of who) { this.dropFx(t, f => f.name === a.name); t.fx.push({ name: a.name, ...fx.mod, until: fx.until }); }
      this.changed();
      return { ...done, на_кого: who.map(t => t.name), эффект: a.text };
    }
    if (fx.t === 'foe') {
      for (const t of fx.who === 'all' ? foes : [e]) { if (fx.mod.skip) t.skip += 1; if (fx.mod.dis) t.dis += 1; if (fx.mod.exposed) t.exposed = true; }
      this.changed();
      const hit = fx.dice ? await this.damageRoll(h, e, fx.dice, { type: fx.dmg, label: 'урон' }) : {};
      return { ...done, эффект: a.text, ...hit };
    }
    return { ...done, эффект: a.text, заметка: 'Опиши результат сам и сдержи обещание умения.' };
  }
  spend(h, a) { a.left--; this.log('magic', `${h.name}: «${a.name}»`, { pid: h.pid }); this.changed(); return {}; }

  async useItem({ hero, item, target }) {
    const h = this.hero(hero);
    if (!h) return this.noHero(hero);
    const q = norm(item), it = h.items.find(x => norm(x.name) === q) || h.items.find(x => q && (norm(x.name).includes(q.slice(0, 6)) || q.includes(norm(x.name))));
    if (!it) return { error: `У ${h.name} нет предмета «${item}». Есть: ${h.items.map(x => x.name).join(', ')}.` };
    if (it.name !== POTION.name) return { предмет: it.name, заметка: 'Опиши, что выходит. Если предмет потрачен, убери его через give с qty -1.' };
    const wait = this.notYet(h.pid);
    if (wait) return wait;
    this.takeItem(h, it, 1);
    const ally = this.hero(target) || h, p = parseDice(POTION.dice);
    const res = await this.askRoll({ pid: h.pid, kind: 'heal', label: 'зелье лечения', reason: ally.name, groups: [{ n: p.n, s: p.s }], bonus: p.flat });
    this.healHero(ally, res.total);
    this.log('heal', `${ally.name}: +${res.total} здоровья`);
    this.changed();
    return { предмет: it.name, вылечено: res.total, у_героя: `${ally.name} ${ally.hp} из ${ally.maxHp}` };
  }
  takeItem(h, it, n) { it.qty -= n; if (it.qty <= 0) h.items = h.items.filter(x => x !== it); }

  /** Урон или лечение без атаки: ловушки, яд, падение, привал. target: герой, враг или «все». */
  changeHp({ target, amount, type, reason }) {
    const p = parseDice(amount);
    if (!p) return { error: `Не понимаю число «${amount}». Пример: -2d6, 1d8 или -4.` };
    const minus = /^\s*[-−–]/.test(String(amount));
    const clean = parseDice(String(amount).replace(/^\s*[-−–+]/, ''));
    const value = Math.abs(clean.n ? rollDice(clean).total : clean.flat), why = reason ? ` (${String(reason).slice(0, 50)})` : '';
    const all = /^(все|весь|отряд|all)/.test(norm(target));
    const heroes = all ? this.party() : [this.hero(target)].filter(Boolean);
    const foe = !all && this.enemy(target);
    if (foe && !(heroes[0] && norm(heroes[0].name) === norm(target))) {
      if (minus) { const out = this.hurtEnemy(foe, value, type); return { враг: foe.name, урон: out.took, осталось: foe.dead ? 'повержен' : foe.hp, ...this.checkVictory() }; }
      foe.hp = Math.min(foe.max, foe.hp + value); this.changed();
      return { враг: foe.name, осталось: foe.hp };
    }
    if (!heroes.length) return this.noHero(target);
    const out = heroes.map(h => {
      if (minus) { const x = this.hurtHero(h, value, type || 'прочий'); this.log('hurt', `${h.name} теряет ${x.took} здоровья${why}`, { pid: h.pid }); }
      else { const x = this.healHero(h, value); this.log('heal', `${h.name}: +${x} здоровья${why}`, { pid: h.pid }); }
      return `${h.name}: ${h.down ? '0, без сознания' : `${h.hp} из ${h.maxHp}`}`;
    });
    this.changed();
    return { [minus ? 'урон' : 'лечение']: value, здоровье: out };
  }

  give({ hero, item, qty, gold, luck_coin, reason }) {
    const h = this.hero(hero);
    if (!h) return this.noHero(hero);
    const got = [], lost = [];
    const n = Math.round(Number(qty ?? 1)) || 1, g = Math.round(Number(gold) || 0), c = Math.round(Number(luck_coin) || 0);
    if (item) {
      const title = String(item).replace(/[<>]/g, '').trim().slice(0, 48), it = h.items.find(x => norm(x.name) === norm(title));
      if (n > 0) { if (it) it.qty += n; else h.items.push({ name: title, qty: n }); got.push(n > 1 ? `${title}, ${n}` : title); }
      else if (it) { this.takeItem(h, it, -n); lost.push(title); }
      else return { error: `У ${h.name} нет предмета «${title}».` };
    }
    if (g) { h.gold = Math.max(0, h.gold + g); (g > 0 ? got : lost).push(`${Math.abs(g)} золотых`); }
    if (c) { h.coins = clamp(h.coins + c, 0, 9); (c > 0 ? got : lost).push('монета удачи'); }
    if (got.length) this.log(c > 0 ? 'coin' : 'loot', `${h.name} получает: ${got.join(', ')}${reason ? ` (${String(reason).slice(0, 60)})` : ''}`, { pid: h.pid });
    if (lost.length) this.log('loot', `${h.name} отдаёт: ${lost.join(', ')}`, { pid: h.pid });
    this.changed();
    return { герой: h.name, золото: h.gold, монеты_удачи: h.coins, вещи: h.items.map(x => (x.qty > 1 ? `${x.name}, ${x.qty}` : x.name)) };
  }

  chapterBy(q) {
    const list = this.story.chapters, n = norm(q);
    return list.find(c => c.id === q) || list.find(c => norm(c.title) === n) || (n && list.find(c => norm(c.title).includes(n) || n.includes(norm(c.title)))) || null;
  }
  /** Отряд ушёл с сюжета: место придумывает мастер, пролог на этом закончен. */
  goOff({ place, scene, story }, allowed) {
    this.s.intro = null; this.s.chapter = null;
    this.s.off = String(story || 'идут своей дорогой').slice(0, 300);
    this.s.place = String(place || 'Вдали от дороги').slice(0, 60);
    if (allowed.includes(scene)) this.s.scene = scene;
    this.log('scene', this.s.place); this.changed();
    return { место: this.s.place, дальше: 'Сюжет их больше не держит. Опиши место и последствия их выбора, потом отдай слово игрокам.' };
  }
  /** Героев схватили: оружие, вещи и золото у тюремщиков, отряд в темнице. «вернуть» отдаёт всё назад. */
  arrest({ hero, place, by, scene, action }, allowed) {
    const all = norm(hero) === 'все', list = all ? this.party() : [this.hero(hero)].filter(Boolean);
    if (!list.length) return this.noHero(hero);
    if (/^вер/.test(norm(action))) {
      const back = list.filter(h => h.seized);
      if (!back.length) return { error: 'У этих героев ничего не отбирали.' };
      for (const h of back) {
        const z = h.seized; h.seized = null;
        h.weapons = [...z.weapons, ...h.weapons.filter(w => w.id !== FISTS.id && !z.weapons.some(x => x.id === w.id))];
        for (const it of z.items) { const have = h.items.find(x => norm(x.name) === norm(it.name)); if (have) have.qty += it.qty; else h.items.push(it); }
        h.gold += z.gold;
      }
      const names = back.map(h => h.name).join(', ');
      this.log('loot', `${names} возвращают свои вещи`); this.changed();
      return { вещи_вернулись: names };
    }
    if (this.s.fight) this.endFight({ outcome: 'герои схвачены' });
    const taken = [];
    for (const h of list) {
      if (h.seized) continue;
      const magic = h.weapons.filter(w => w.magic);
      h.seized = { weapons: h.weapons.filter(w => !w.magic), items: h.items, gold: h.gold };
      taken.push(`${h.name}: ${[...h.seized.weapons.map(w => w.name), ...h.items.map(i => i.name), ...(h.gold ? [`${h.gold} золотых`] : [])].join(', ') || 'ничего'}`);
      h.weapons = magic.length ? magic : [FISTS]; h.items = []; h.gold = 0; h.down = false; h.hp = Math.max(1, h.hp);
    }
    const names = list.map(h => h.name).join(', '), who = String(by || '').slice(0, 40);
    this.goOff({ place: place || 'Темница', scene, story: `${names} в плену${who ? `, их держат ${who}` : ''}, вещи отобраны` }, allowed);
    this.log('down', `${names} схвачены${who ? `: ${who}` : ''}, вещи отобраны`);
    this.remember({ fact: `${names} схвачены${who ? ` (${who})` : ''} в месте «${this.s.place}», вещи у тюремщиков` });
    return { схвачены: names, отобрано: taken, место: this.s.place, дальше: 'Опиши, где они и кто их стережёт, что их ждёт: суд, виселица, каторга, продажа. Оставь одну трудную лазейку. Если герои вернут вещи, вызови arrest с action «вернуть».' };
  }
  /** Кто из мира погиб. named: смерть отметил сам мастер, такое имя больше не появится живым. */
  buried(name, why = '', named = false) {
    const title = String(name || '').trim().slice(0, 40);
    if (!title) return;
    (this.s.dead ||= []).push({ name: title, place: this.s.place, why: String(why || '').slice(0, 60), named });
    if (this.s.dead.length > 30) this.s.dead.shift();
  }
  /** Убитый с таким именем, если мастер отметил его смерть. Обычных «Скелет 2» и «стражник» это не касается. */
  isDead(name) { const q = norm(name); return q ? (this.s.dead || []).find(d => d.named && norm(d.name) === q) || null : null; }
  /** Персонаж мира погиб не от атаки на сайте: яд, пропасть, казнь. */
  killNpc({ name, cause }) {
    const title = String(name || '').trim();
    if (!title) return { error: 'Назови, кто погиб.' };
    const e = this.enemy(title), why = String(cause || '').slice(0, 60);
    if (e && !e.dead) { e.hp = 0; e.dead = true; this.log('kill', `${e.name} погибает${why ? `: ${why}` : ''}`); }
    else if (!e) this.log('kill', `${title} погибает${why ? `: ${why}` : ''}`);
    const who = e?.name || title, old = [...(this.s.dead || [])].reverse().find(d => d.name === who && !d.named);
    if (old) Object.assign(old, { named: true, why: why || old.why }); else if (!this.isDead(who)) this.buried(who, why, true);
    this.changed();
    return { погиб: who, заметка: 'Он мёртв до конца игры и в сводке останется среди погибших.', ...(e ? this.checkVictory() : {}) };
  }
  /** Мёртвые одной строкой: одинаковые враги из одного места схлопываются в «Скелет ×3». */
  deadText() {
    const seen = new Map();
    for (const d of this.s.dead || []) {
      const base = d.named ? d.name : d.name.replace(/ \d+$/, ''), k = `${norm(base)}|${d.place}`;
      const x = seen.get(k) || { base, place: d.place, n: 0 }; x.n++; seen.set(k, x);
    }
    return [...seen.values()].map(x => `${x.base}${x.n > 1 ? ` ×${x.n}` : ''} (${x.place})`).join('; ');
  }
  /** Гибель насовсем. Место освобождается, игрок создаёт нового героя. */
  killHero({ hero, cause }) {
    const h = this.party().find(x => norm(x.name) === norm(hero)) || this.hero(hero);
    if (!h) return this.noHero(hero);
    const why = String(cause || '').slice(0, 60), f = this.s.fight, his = f?.stage === 'on' && f.order[f.turn]?.id === h.pid;
    for (const r of this.s.rolls) if (r.pid === h.pid && r.stage === 'wait') this.spin(r.id);
    delete this.s.heroes[h.pid];
    (this.s.fallen ||= []).push({ name: h.name, why });
    this.log('down', `${h.name} погибает${why ? `: ${why}` : ''}`, { pid: h.pid }); this.changed();
    const left = this.party().map(x => x.name);
    return { погиб: h.name, в_живых: left.length ? left : 'никого', заметка: left.length ? 'Игрок может создать нового героя.' : 'Отряд погиб. Расскажи финал и вызови finish_adventure или дождись новых героев, если игроки хотят продолжить.', ...(his && left.length && { дальше: this.nextTurn() }) };
  }
  openChapter(q, quiet) {
    const c = this.chapterBy(q);
    if (!c) return { error: `Места «${q}» нет. Есть: ${this.story.chapters.map(x => x.id).join(', ')}.` };
    const it = this.s.intro;
    if (it && it.at < it.beats.length - 1) return { error: 'Ещё рано: пролог не закончен. Доиграй текущий шаг и вызови next_beat. Если игроки ломают пролог, вызови go_off_story.' };
    this.s.intro = null; this.s.off = null;
    this.s.chapter = c.id;
    this.s.place = c.title;
    if (c.scene) this.s.scene = c.scene;
    if (!this.s.visited.includes(c.id)) this.s.visited.push(c.id);
    if (!quiet) this.log('scene', c.title);
    this.changed();
    return { место: c.title, описание: c.text, ...(c.foes && { враги_этого_места: c.foes }) };
  }
  setScene(id, allowed) {
    if (allowed && !allowed.includes(id)) return { error: `Картинки «${id}» нет. Есть: ${allowed.join(', ')}.` };
    this.s.scene = id;
    this.changed();
    return { картинка: id };
  }
  setPlace(text) { this.s.place = String(text || '').slice(0, 60) || this.s.place; this.changed(); return { место: this.s.place }; }
  bestiary(name) {
    const q = norm(name);
    for (const c of this.story.chapters) for (const f of c.foes || []) if (norm(f.name) === q || (q.length > 3 && norm(f.name).startsWith(q.slice(0, 5)))) return f;
    return null;
  }
  remember({ fact }) {
    const f = String(fact || '').trim().slice(0, 220);
    if (f) { this.s.facts.push(f); if (this.s.facts.length > 40) this.s.facts.shift(); this.changed(); }
    return { записано: true };
  }
  rest() {
    if (this.s.fight) return { error: 'Во время боя отдыхать нельзя.' };
    for (const h of this.party()) {
      h.down = false;
      this.healHero(h, Math.ceil(h.maxHp / 2));
      for (const a of h.abilities) a.left = a.uses;
      h.fx = []; h.next = [];
    }
    this.log('heal', 'Привал: отряд отдохнул, умения восстановлены');
    this.changed();
    return { отдых: 'состоялся', здоровье: this.party().map(h => `${h.name} ${h.hp} из ${h.maxHp}`) };
  }
  finish({ result, summary }) {
    this.s.fight = null;
    this.s.phase = 'end';
    this.s.result = { win: !/пораж|провал|lose|fail/.test(norm(result)), text: String(summary || '').slice(0, 800), t: Date.now() };
    this.log('scene', 'Приключение окончено');
    this.changed();
    return { приключение: 'окончено' };
  }

  /** Короткая сводка для ИИ-мастера: ею начинается каждое обращение. */
  brief() {
    const s = this.s, f = s.fight;
    const heroes = this.party().map(h => `${h.name} ${h.down ? 'без сознания' : `${h.hp}/${h.maxHp}`}${s.players[h.pid]?.online ? '' : ' (игрок отошёл)'}${h.silence ? ' (под безмолвием)' : ''}${h.seized ? ' (в плену, без вещей)' : ''}`).join('; ');
    let fight = 'боя нет';
    if (f) {
      const now = f.stage === 'on' ? this.turnName(f.order[f.turn]) : null;
      fight = `бой, раунд ${f.round}${now ? `, ходит ${now}` : ''}; враги: ${f.enemies.filter(e => !e.dead).map(e => `${e.name} ${e.hp}/${e.max}`).join('; ')}`;
    }
    const star = this.introHero();
    const dead = this.deadText(), fallen = (s.fallen || []).map(x => x.name).join(', ');
    return `${s.intro ? `Идёт пролог${star ? `, сцена героя ${star.name}` : ''}. ` : ''}Место: ${s.place}. Герои: ${heroes}. ${fight[0].toUpperCase() + fight.slice(1)}.${dead ? ` Мертвы навсегда: ${dead}.` : ''}${fallen ? ` Погибшие герои: ${fallen}.` : ''}`;
  }
}

function critNote(res) {
  return res.crit === 'hit' ? { особо: 'выпало 20, блестящий успех' } : res.crit === 'miss' ? { особо: 'выпала 1, нелепый провал' } : {};
}
