import assert from 'node:assert/strict';
import { Game, newState } from '../js/game.js';
import * as R from '../js/rules.js';
for (const c of R.CLASSES) { assert.equal(R.pointsUsed(c.stats), R.POINTS, c.id); for (const w of c.weapons) assert(R.WEAPONS[w], w); for (const a of [c.sign, ...c.pick]) assert(R.ABILITIES[a], a); }
assert.deepEqual(R.parseDice('2к6 + 3'), { n: 2, s: 6, flat: 3 }); assert.deepEqual(R.parseDice('-4'), { n: 0, s: 0, flat: -4 }); assert.equal(R.parseDice('абв'), null);
const bad = R.buildHero({ name: '<b>Х</b>', cls: 'nope', race: 'x', stats: { str: 99, dex: 99 }, weapons: ['firebolt'], picks: ['fireball'] });
assert(!/[<>]/.test(bad.name)); assert(bad.stats.str <= 4); assert.deepEqual(bad.weapons.map(w => w.id), ['longsword', 'greatsword']);
const story = { title: 'T', chapters: [{ id: 'a', title: 'Зал', scene: 'hall', text: 'Текст', foes: [{ name: 'Скелет', hp: 9, armor: 11, attack: 3, damage: '1d6', type: 'колющий', resist: 'рубящий, колющий', weak: 'дробящий' }] }, { id: 'b', title: 'Храм змеи', text: '...' }] };
const mk = () => { const g = new Game(newState({ room: 'X', adventure: { title: 'T', cover: 'hall' }, master: { kind: 'ai' } }), { story, onChange: s => { JSON.stringify(s); } }); g.speed = 400; return g; };
const g = mk();
g.join({ pid: 'p1', name: 'Глеб', host: true }); g.join({ pid: 'p2', name: 'Оля' }); g.join({ pid: 'p3', name: 'А' }); g.join({ pid: 'p4', name: 'Б' }); assert.equal(g.join({ pid: 'p5', name: 'В' }), false); g.removePlayer('p3'); g.removePlayer('p4');
g.setHero('p1', { ...R.blankChoice('fighter'), name: 'Торин' }); g.setHero('p2', { ...R.blankChoice('wizard'), name: 'Эльза', race: 'halfling', picks: ['fireball', 'sleep'] });
g.start(); if (g.s.intro) g.skipIntro(); assert.equal(g.s.chapter, 'a'); assert.equal(g.s.scene, 'hall');
// автопилот: игрок жмёт на кубик, монеты не тратит
const pilot = setInterval(() => { for (const r of g.s.rolls) { if (r.stage === 'wait') g.spin(r.id); if (r.stage === 'coin') g.finalize(r.id); } }, 1);
let r = await g.check({ hero: 'Торину', stat: 'ловкость', difficulty: 12, reason: 'прыжок' }); assert(['УСПЕХ', 'НЕУДАЧА'].includes(r.итог), JSON.stringify(r));
assert((await g.check({ hero: 'Никто', stat: 'сила' })).error);
assert((await g.attack({ hero: 'Торин', enemy: '' })).error);
r = await g.startFight({ enemies: [{ name: 'Скелет', count: 3 }] }); assert.equal(r.порядок_хода.length, 5); assert.equal(g.s.fight.enemies[0].weak, 'дробящий');
for (let i = 0; i < 300 && g.s.fight; i++) {
  const o = g.s.fight.order[g.s.fight.turn];
  if (o.k === 'h') { const h = g.s.heroes[o.id], t = g.s.fight.enemies.find(e => !e.dead); if (h.name === 'Эльза' && h.abilities.find(a => a.id === 'fireball').left) { r = await g.ability({ hero: 'Эльза', ability: 'огненный шар' }); assert(r.урон_по_врагам, JSON.stringify(r)); } else { r = await g.attack({ hero: h.name, enemy: t.name }); assert(r.итог, JSON.stringify(r)); } }
  else { const v = g.party().find(h => !h.down); if (!v) { g.endFight({ outcome: 'поражение' }); break; } r = await g.enemyAttack({ enemy: g.turnName(o), hero: v.name }); assert(r.итог, JSON.stringify(r)); }
  if (g.s.fight && !r.дальше) g.nextTurn();
}
assert.equal(g.s.fight, null);
for (const h of g.party()) assert(!h.down && h.hp > 0);
g.s.heroes.p1.hp = 3; r = await g.useItem({ hero: 'Торин', item: 'зелье лечения' }); assert(r.вылечено >= 4, JSON.stringify(r)); assert(!g.s.heroes.p1.items.some(i => i.name === 'Зелье лечения'));
r = g.changeHp({ target: 'все', amount: '-1d4', reason: 'газ' }); assert.equal(r.здоровье.length, 2, JSON.stringify(r));
r = g.changeHp({ target: 'Эльза', amount: '+5' }); assert(r.лечение === 5);
r = g.changeHp({ target: 'Эльза', amount: -4 }); assert(r.урон === 4, JSON.stringify(r));
r = g.give({ hero: 'Эльза', item: 'Корона', gold: 30, luck_coin: 1, reason: 'отыгрыш' }); assert.equal(r.золото, 45); assert.equal(r.монеты_удачи, 3);
r = g.give({ hero: 'Эльза', item: 'Корона', qty: -1 }); assert(!r.вещи.includes('Корона'));
assert.equal(g.openChapter('храм').место, 'Храм змеи'); assert(g.openChapter('zzz').error);
// монета удачи
clearInterval(pilot);
g.s.heroes.p1.coins = 1; const p = g.check({ hero: 'Торин', stat: 'int', difficulty: 25 }); let used = false;
const t2 = setInterval(() => { for (const x of g.s.rolls) { if (x.stage === 'wait') g.spin(x.id); if (x.stage === 'coin') { used = true; g.useCoin(x.id); } } }, 1);
r = await p; clearInterval(t2); if (used) assert.equal(g.s.heroes.p1.coins, 0);
// игрок вышел: бросок не зависает
g.setOnline('p2', false); r = await g.check({ hero: 'Эльза', stat: 'wis', difficulty: 10 }); assert(r.итог);
g.rest(); assert(g.party().every(h => h.abilities.every(a => a.left === a.uses)));
// мёртвые остаются мёртвыми: скелеты из боя и убитый рассказом заказчик видны в сводке, заказчика нельзя позвать в бой
assert(/Мертвы навсегда: Скелет ×3 \(Зал\)/.test(g.brief()), g.brief());
r = g.killNpc({ name: 'Освальд', cause: 'отравлен' }); assert.equal(r.погиб, 'Освальд'); assert(/Освальд \(/.test(g.brief()), g.brief());
r = await g.startFight({ enemies: [{ name: 'освальд' }] }); assert(/мёртв/.test(r.error), JSON.stringify(r)); assert.equal(g.s.fight, null);
r = await g.attack({ hero: 'Торин', enemy: 'Освальд' }); assert(/мёртв/.test(r.error), JSON.stringify(r)); assert.equal(g.s.fight, null);
const t3 = setInterval(() => { for (const x of g.s.rolls) { if (x.stage === 'wait') g.spin(x.id); if (x.stage === 'coin') g.finalize(x.id); } }, 1);
r = await g.startFight({ enemies: [{ name: 'Скелет' }] }); clearInterval(t3); assert(!r.error, JSON.stringify(r)); g.endFight({});
// плен: вещи, оружие и золото у тюремщиков, бьёт кулаками, потом всё возвращается
const gold0 = g.s.heroes.p1.gold, items0 = g.s.heroes.p1.items.length;
r = g.arrest({ hero: 'Торин', by: 'стража', place: 'Городская тюрьма' }, ['tomb-door']); assert.equal(r.схвачены, 'Торин', JSON.stringify(r));
assert.equal(g.s.heroes.p1.gold, 0); assert.equal(g.s.heroes.p1.items.length, 0); assert.equal(g.s.heroes.p1.weapons[0].id, 'fists'); assert.equal(g.s.place, 'Городская тюрьма'); assert(/в плену/.test(g.brief()), g.brief());
r = g.arrest({ hero: 'Торин', action: 'вернуть' }, []); assert.equal(g.s.heroes.p1.gold, gold0); assert.equal(g.s.heroes.p1.items.length, items0); assert.notEqual(g.s.heroes.p1.weapons[0].id, 'fists');
g.finish({ result: 'победа', summary: 'ок' }); assert.equal(g.s.phase, 'end'); assert(g.s.result.win);
console.log(g.brief()); console.log(g.s.log.slice(-14).map(l => l.kind + ' | ' + l.text).join('\n')); console.log('OK', JSON.stringify(g.s).length, 'bytes');
process.exit(0);
