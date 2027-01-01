// Экран мастера-человека: сценарий, проверки, бой и отряд.
import { html, useState, Choice, Stepper, cx } from './kit.js';
import { ABILITIES, STATS, parseDice } from '../rules.js';
import { SCENE_NAMES } from '../scenes.js';
import { session } from '../session.js';

const party = () => Object.values(session.s.heroes).filter(h => h.pid !== session.s.master.pid && session.s.players[h.pid]);

export function GmPanel() {
  const [tab, setTab] = useState('story');
  if (!session.story) return html`<p class="hint">Получаю сценарий от хозяина комнаты…</p>`;
  return html`<div class="gmp"><nav class="tabs small">${[['story', 'Сценарий'], ['check', 'Проверка'], ['fight', 'Бой'], ['party', 'Отряд']].map(([id, t]) => html`<button key=${id} aria-pressed=${tab === id} onClick=${() => setTab(id)}>${t}</button>`)}</nav>
    ${tab === 'story' ? html`<${StoryTab} />` : tab === 'check' ? html`<${CheckTab} />` : tab === 'fight' ? html`<${FightTab} />` : html`<${PartyTab} />`}</div>`;
}

/** Текст места: метки жирным, переходы кнопками. */
function Rich({ text, chapters }) {
  const ids = Object.fromEntries(chapters.map(c => [c.id, c.title]));
  return text.split(/(?=(?:^|(?<=[.!?»] ))[А-ЯЁ][А-ЯЁ .-]+:)/).map((p, i) => {
    const m = p.match(/^([А-ЯЁ][А-ЯЁ .-]+):\s*/), body = m ? p.slice(m[0].length) : p;
    return html`<p key=${i}>${m && html`<b>${m[1][0] + m[1].slice(1).toLowerCase()}: </b>`}${body.split(/(\([a-z_]+\d*\))/).map(t => { const id = t.slice(1, -1); return ids[id] ? html` <button class="go" onClick=${() => session.gm('openChapter', id)}>перейти</button>` : t; })}</p>`;
  });
}
function StoryTab() {
  const s = session.s, a = session.story, c = a.chapters.find(x => x.id === s.chapter) || a.chapters[0];
  return html`<label class="field"><span>Место</span><select id="gm-place" value=${c.id} onChange=${e => session.gm('openChapter', e.target.value)}>${a.chapters.map(x => html`<option key=${x.id} value=${x.id}>${x.title}</option>`)}</select></label>
    <div class="read"><${Rich} text=${c.text} chapters=${a.chapters} /></div>
    <label class="field"><span>Рисунок на экране</span><select id="gm-scene" value=${s.scene} onChange=${e => session.gm('setScene', e.target.value)}>${Object.entries(SCENE_NAMES).map(([id, t]) => html`<option key=${id} value=${id}>${t}</option>`)}</select></label>
    ${!a.custom && html`<details open=${s.visited.length < 2}><summary>О чём эта история</summary><div class="read"><p><b>Завязка. </b>${a.hook}</p><p><b>Цель. </b>${a.goal}</p><p><b>Что было на самом деле. </b>${a.secret}</p><p><b>Финал. </b>${a.ending}</p></div></details>`}
    <${Finish} />`;
}
function Finish() {
  const [text, setText] = useState('');
  return html`<details><summary>Закончить приключение</summary><textarea rows="3" aria-label="Итог партии" placeholder="Что запомнится об этой партии" value=${text} onInput=${e => setText(e.target.value)}></textarea><div class="row"><button class="btn" onClick=${() => session.gm('finish', { result: 'победа', summary: text })}>Победа</button><button class="btn" onClick=${() => session.gm('finish', { result: 'поражение', summary: text })}>Поражение</button></div></details>`;
}

const Who = ({ value, set, all }) => html`<div class="picks">${all && html`<${Choice} on=${value === 'все'} title="Все" onClick=${() => set('все')} />`}${party().map(h => html`<${Choice} key=${h.pid} on=${value === h.pid} title=${h.name} onClick=${() => set(h.pid)} />`)}</div>`;

function CheckTab() {
  const first = party()[0]?.pid, [who, setWho] = useState(first), [stat, setStat] = useState('dex'), [dc, setDc] = useState(12), [mode, setMode] = useState('обычный'), [why, setWhy] = useState(''), [dice, setDice] = useState('2d6');
  const ask = () => { for (const pid of who === 'все' ? party().map(h => h.pid) : [who || first]) session.gm('check', { hero: pid, stat, difficulty: dc, mode, reason: why }); setWhy(''); };
  return html`<h3>Кто бросает</h3><${Who} value=${who || first} set=${setWho} all />
    <h3>Характеристика</h3><div class="picks stats">${STATS.map(s => html`<${Choice} key=${s.id} on=${stat === s.id} title=${s.name} onClick=${() => setStat(s.id)} />`)}</div>
    <h3>Сложность</h3><div class="row"><${Stepper} label="Сложность" value=${dc} min=${5} max=${25} set=${setDc} />${[[8, 'легко'], [12, 'средне'], [15, 'трудно'], [18, 'почти никак']].map(([n, t]) => html`<button class="btn small" key=${n} onClick=${() => setDc(n)}>${t}</button>`)}</div>
    <div class="picks three">${['обычный', 'преимущество', 'помеха'].map(m => html`<${Choice} key=${m} on=${mode === m} title=${m[0].toUpperCase() + m.slice(1)} onClick=${() => setMode(m)} />`)}</div>
    <label class="field"><span>Что делает герой</span><input id="gm-why" value=${why} maxlength="60" onInput=${e => setWhy(e.target.value)} /></label>
    <button class="btn main wide" disabled=${!party().length} onClick=${ask}>Попросить бросок</button>
    <h3>Другой бросок</h3><div class="row"><input id="gm-dice" class="short" aria-label="Кубики" value=${dice} onInput=${e => setDice(e.target.value)} /><button class="btn" disabled=${!parseDice(dice)?.n || who === 'все'} onClick=${() => session.gm('freeRoll', { hero: who || first, dice, reason: why || 'бросок' })}>Бросить</button></div>`;
}

function FightTab() {
  const f = session.s.fight, a = session.story, c = a.chapters.find(x => x.id === session.s.chapter), [list, setList] = useState([]), [own, setOwn] = useState({ name: '', hp: 12, armor: 12, attack: 3, damage: '1d6', count: 1 }), [target, setTarget] = useState(party()[0]?.pid), [foe, setFoe] = useState(null), [weapon, setWeapon] = useState(null);
  if (!f) return html`<h3>Враги этого места</h3>
    ${(c?.foes || []).map(x => html`<button class="btn wide" key=${x.name} onClick=${() => setList([...list, { ...x }])}>Добавить: ${x.name}${x.count > 1 ? `, ${x.count}` : ''}</button>`)}${!c?.foes && html`<p class="hint">Здесь врагов не предусмотрено. Можно создать своего.</p>`}
    <details><summary>Свой враг</summary><div class="form">${[['name', 'Имя'], ['count', 'Сколько'], ['hp', 'Здоровье'], ['armor', 'Броня'], ['attack', 'Атака'], ['damage', 'Урон']].map(([k, t]) => html`<label class="field" key=${k}><span>${t}</span><input id=${'foe-' + k} value=${own[k]} onInput=${e => setOwn({ ...own, [k]: e.target.value })} /></label>`)}</div><button class="btn" disabled=${!own.name.trim()} onClick=${() => { setList([...list, own]); setOwn({ ...own, name: '' }); }}>Добавить</button></details>
    ${list.length > 0 && html`<ul class="plain">${list.map((x, i) => html`<li key=${i}><b>${x.name}</b><span>${x.count || 1} шт. <button class="go" onClick=${() => setList(list.filter((_, j) => j !== i))}>убрать</button></span></li>`)}</ul>`}
    <button class="btn main wide" disabled=${!list.length || !party().length} onClick=${() => { session.gm('startFight', { enemies: list }); setList([]); }}>Начать бой</button>`;
  const o = f.stage === 'on' && f.order[f.turn], e = o?.k === 'e' && f.enemies.find(x => x.id === o.id), h = o?.k === 'h' && session.s.heroes[o.id], alive = f.enemies.filter(x => !x.dead), aim = alive.find(x => x.id === foe)?.id || alive[0]?.id;
  return html`<h3>${f.stage === 'init' ? 'Игроки бросают инициативу' : e ? `Ходит ${e.name}` : h ? `Ходит ${h.name}` : 'Бой'}</h3>
    ${e && html`<p class="hint">Кого бьёт?</p><${Who} value=${target} set=${setTarget} /><button class="btn main wide" onClick=${() => session.gm('enemyAttack', { enemy: e.id, hero: target || party()[0]?.pid })}>Бросить атаку</button>`}
    ${h && html`<p class="hint">По кому бьёт?</p><div class="picks">${alive.map(x => html`<${Choice} key=${x.id} on=${aim === x.id} title=${x.name} onClick=${() => setFoe(x.id)} />`)}</div><div class="picks">${h.weapons.map(w => html`<${Choice} key=${w.id} on=${(weapon || h.weapons[0].id) === w.id} title=${w.name} onClick=${() => setWeapon(w.id)} />`)}</div><button class="btn main wide" onClick=${() => session.gm('attack', { hero: h.pid, enemy: aim, weapon: h.weapons.find(w => w.id === weapon)?.name })}>Попросить атаку</button><p class="hint">Умения применяются на вкладке «Отряд».</p>`}
    <div class="row"><button class="btn" disabled=${f.stage !== 'on'} onClick=${() => session.gm('nextTurn')}>Следующий ход</button><button class="btn" onClick=${() => session.gm('endFight', { outcome: 'мастер остановил' })}>Закончить бой</button></div>
    <h3>Враги</h3><ul class="plain">${f.enemies.map(x => html`<li key=${x.id} class=${cx(x.dead && 'spent')}><b>${x.name}</b><span>${x.dead ? 'повержен' : `${x.hp} из ${x.max}, броня ${x.ac}, урон ${x.dmg}`}</span>${!x.dead && html`<${Hp} id=${x.id} />`}</li>`)}</ul>`;
}
function Hp({ id }) { const [v, setV] = useState('5'); return html`<span class="row"><input class="short" aria-label="Сколько здоровья" value=${v} onInput=${e => setV(e.target.value)} /><button class="btn small" disabled=${!parseDice(v)} onClick=${() => session.gm('changeHp', { target: id, amount: '-' + v })}>Ранить</button><button class="btn small" disabled=${!parseDice(v)} onClick=${() => session.gm('changeHp', { target: id, amount: v })}>Лечить</button></span>`; }

function PartyTab() {
  const foes = (session.s.fight?.enemies || []).filter(e => !e.dead);
  return html`${party().map(h => html`<section class="gm-hero" key=${h.pid}><h3>${h.name}, ${h.hp} из ${h.maxHp}</h3><${Hp} id=${h.pid} /><${Give} h=${h} />
      <div class="row">${h.silence ? html`<button class="btn small" onClick=${() => session.gm('silence', { hero: h.pid, lift: true })}>Вернуть голос</button>` : [15, 30, 60].map(n => html`<button class="btn small" key=${n} onClick=${() => session.gm('silence', { hero: h.pid, seconds: n })}>${n === 15 ? 'Безмолвие 15 с' : `${n} с`}</button>`)}</div>
      <details><summary>Умения и вещи</summary><ul class="plain">${h.abilities.map(a => html`<li key=${a.id} class=${cx(!a.left && 'spent')}><b>${a.name}, ${a.left} из ${a.uses}</b><span>${a.text}</span><${Use} h=${h} a=${a} foes=${foes} /></li>`)}${h.items.map(i => html`<li key=${i.name}><b>${i.name}${i.qty > 1 ? `, ${i.qty}` : ''}</b><span class="row"><button class="btn small" onClick=${() => session.gm('useItem', { hero: h.pid, item: i.name })}>Использовать</button><button class="btn small" onClick=${() => session.gm('give', { hero: h.pid, item: i.name, qty: -1 })}>Забрать</button></span></li>`)}</ul></details></section>`)}
    <button class="btn wide" disabled=${!!session.s.fight} onClick=${() => session.gm('rest')}>Привал: половина здоровья и все умения</button>`;
}
function Use({ h, a, foes }) {
  const fx = ABILITIES[a.id].fx, foe = ['hit', 'auto'].includes(fx.t) || (fx.t === 'foe' && fx.who === 'enemy'), list = foe ? foes.map(e => [e.id, e.name]) : fx.who === 'ally' ? party().map(x => [x.pid, x.name]) : [];
  const [t, setT] = useState(null), cur = list.find(x => x[0] === t)?.[0] || list[0]?.[0];
  if (!a.left) return null;
  return html`<span class="row">${list.length > 1 && html`<select aria-label="Цель" value=${cur} onChange=${e => setT(e.target.value)}>${list.map(([id, n]) => html`<option key=${id} value=${id}>${n}</option>`)}</select>`}<button class="btn small" disabled=${foe && !list.length} onClick=${() => session.gm('ability', { hero: h.pid, ability: a.id, target: cur })}>Применить</button></span>`;
}
function Give({ h }) {
  const [item, setItem] = useState(''), [gold, setGold] = useState('10');
  return html`<div class="row"><input aria-label="Предмет" placeholder="Предмет" value=${item} onInput=${e => setItem(e.target.value)} /><button class="btn small" disabled=${!item.trim()} onClick=${() => { session.gm('give', { hero: h.pid, item }); setItem(''); }}>Дать</button></div>
    <div class="row"><input class="short" aria-label="Золото" value=${gold} onInput=${e => setGold(e.target.value)} /><button class="btn small" disabled=${!+gold} onClick=${() => session.gm('give', { hero: h.pid, gold: +gold })}>Золото</button><button class="btn small" onClick=${() => session.gm('give', { hero: h.pid, luck_coin: 1, reason: 'за отыгрыш' })}>Монета удачи</button></div>`;
}
