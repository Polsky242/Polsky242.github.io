// Игровой стол: сцена, герои, рассказ мастера, кубики и лист героя.
import { html, useEffect, useRef, useState, Scene, CopyLink, RelayBox, Level, Choice, Icon, MicPick, TraceBox, useTone, cx } from './kit.js';
import { Builder } from './builder.js';
import { GmPanel } from './gm.js';
import { MicNote, netText } from './pages.js';
import { playDice, clatter } from '../dice.js';
import { STATS, armorOf, attackBonus, enemyMood, signed, sumFx } from '../rules.js';
import { hasBrain, session } from '../session.js';

const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const GM_STATE = { connecting: 'Садится за стол…', listening: 'Слушает', thinking: 'Думает…', speaking: 'Говорит', dice: 'Ждёт бросок', limit: 'Лимит сервиса, скоро вернётся', error: 'Не отвечает', paused: 'На паузе' };

export function Table() {
  const s = session.s, gm = session.isGm;
  useTone(s.scene);
  const [tab, setTab] = useState('main'), [menu, setMenu] = useState(false), [build, setBuild] = useState(false);
  if (build && !session.hero) return html`<${Builder} onDone=${() => setBuild(false)} />`;
  return html`<main class=${cx('table', gm && 'for-gm')}>
    <section class="stage">
      <div class="view"><${Scene} id=${s.scene} />
        <header class="top"><h1>${s.place}</h1><div class="row">
          <button class=${cx('round', (session.sound.muted || session.silenced) && 'off')} aria-pressed=${session.sound.muted} aria-label=${session.sound.muted ? 'Включить микрофон' : 'Выключить микрофон'} onClick=${() => session.toggleMic()}><${Icon} name=${session.sound.muted || session.silenced ? 'micoff' : 'mic'} /></button>
          <button class="round" aria-label="Меню" aria-expanded=${menu} onClick=${() => setMenu(!menu)}><${Icon} name="menu" /></button></div></header>
        <${Fight} /><${Silence} />
        <${RollStage} />
      </div>
      <${Party} />
      ${netText(session.net) && html`<p class="alert" role="status">${netText(session.net)}</p>`}
      <${MicNote} /><${Trouble} /><${Deaf} />
      <${Story} />
      ${s.master.kind === 'ai' && html`<${Chain} />`}
    </section>
    <aside class="side">
      <nav class="tabs"><button aria-pressed=${tab === 'main'} onClick=${() => setTab('main')}>${gm ? 'Ведение' : 'Герой'}</button><button aria-pressed=${tab === 'log'} onClick=${() => setTab('log')}>Журнал</button></nav>
      <div class="side-body">${tab === 'log' ? html`<${Journal} />` : gm ? html`<${GmPanel} />` : session.hero ? html`<${Sheet} />` : html`<${NoHero} build=${() => setBuild(true)} />`}</div>
    </aside>
    ${menu && html`<${Menu} close=${() => setMenu(false)} />`}
  </main>`;
}

/** За минуту игры не услышали хозяина: скорее всего, выбран не тот микрофон. */
function Deaf() {
  if (!session.deaf || session.spoke || session.sound.muted || !session.sound.micOk) return null;
  return html`<div class="alert"><p>Я тебя пока не слышу. Возможно, выбран не тот микрофон.</p><div class="alert-mic"><${MicPick} /></div></div>`;
}
function Trouble() {
  const g = session.s.gm;
  if (!session.isHost || !g || !['error', 'paused'].includes(g.state)) return null;
  return html`<div class="alert"><p>${g.state === 'paused' ? 'Мастер на паузе: сейчас он ничего не слышит.' : g.note || 'Мастер не отвечает.'}</p><button class="btn" onClick=${() => session.retryMaster()}>${g.state === 'paused' ? 'Продолжить игру' : 'Позвать снова'}</button></div>`;
}

/** Голос отняли: крупно на рисунке, с обратным отсчётом. */
function Silence() {
  const x = session.silenced, [, tick] = useState(0);
  useEffect(() => { if (!x) return; const t = setInterval(() => tick(n => n + 1), 500); return () => clearInterval(t); }, [x?.id]);
  if (!x) return null;
  return html`<div class="silence" role="status"><b>Безмолвие</b><span>${x.reason ? `${x.reason[0].toUpperCase() + x.reason.slice(1)}. ` : ''}Тебя никто не слышит ещё ${Math.max(1, Math.ceil((session.silenceEnd - Date.now()) / 1000))} с.</span></div>`;
}

// ——— герои ———
function Party() {
  const s = session.s, f = s.fight, now = f?.stage === 'on' ? f.order[f.turn] : null;
  return html`<ul class="party">
    <li class=${cx('seat gm', s.gm && 'st-' + s.gm.state)}><div class="face"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l9 5.200v9.600L12 22l-9-5.200V7.200zM12 2l5.200 9.800H6.800zM6.800 11.800L12 22l5.200-10.200M3 7.200l3.800 4.600M21 7.200l-3.800 4.600" /></svg></div>
      <div><b>${s.master.kind === 'ai' ? 'Мастер' : `${s.players[s.master.pid]?.name || 'Мастер'}`}</b><span>${s.master.kind === 'ai' ? GM_STATE[s.gm?.state] || 'Мастер' : 'ведёт игру'}</span></div><${Level} master=${s.master.kind === 'ai'} of=${s.master.pid} /></li>
    ${Object.values(s.heroes).filter(h => h.pid !== s.master.pid && s.players[h.pid]).map(h => html`<li key=${h.pid} class=${cx('seat', h.down && 'down', now?.k === 'h' && now.id === h.pid && 'turn', !s.players[h.pid].online && 'away')}>
      <div class="face">${h.name[0]}</div>
      <div><b>${h.name}</b><span>${h.down ? 'без сознания' : !s.players[h.pid].online ? 'отошёл' : h.silence ? 'под безмолвием' : session.silent(h.pid) ? 'голос не соединился' : `${h.clsName}${s.players[h.pid].mic === 'off' ? ', молчит' : ''}`}</span>
        <div class="hp" role="img" aria-label=${`Здоровье ${h.hp} из ${h.maxHp}`}><i style=${`width:${h.hp / h.maxHp * 100}%`}></i><em>${h.hp}/${h.maxHp}</em></div></div><${Level} of=${h.pid} /></li>`)}
  </ul>`;
}

function Fight() {
  const f = session.s.fight;
  if (!f) return null;
  if (f.stage === 'init') return html`<div class="fight"><b>Бой начинается. Бросаем инициативу.</b></div>`;
  return html`<div class="fight"><b>Раунд ${f.round}</b><ol>${f.order.map((o, i) => {
    const e = o.k === 'e' && f.enemies.find(x => x.id === o.id), h = o.k === 'h' && session.s.heroes[o.id];
    if (!e && !h) return null;
    return html`<li key=${o.id} class=${cx(i === f.turn && 'now', e && 'foe', (e?.dead || h?.down) && 'out')} aria-current=${i === f.turn}><b>${e ? e.name : h.name}</b>${e && html`<span>${session.isGm ? `${e.hp}/${e.max}` : enemyMood(e)}</span>`}</li>`;
  })}</ol></div>`;
}

// ——— слышит ли меня система ———
const EAR = { voice: [1, 'Слышу голос, жду конца фразы.'], sent: [2, 'Фраза ушла на распознавание, жду текст.'], called: [4, 'Мастер получил твои слова.'], judge: [3, 'Текст распознан. Решаю, к мастеру ли это.'], queued: [4, 'Мастер услышал и ответит, когда договорит или упадут кубики.'], nocall: [3, 'Похоже, это не мастеру. Если мастеру, скажи «Мастер».'], notext: [2, 'Голос отправлен, но текст не вернулся. Повтори погромче.', 3], offline: [1, 'Нет связи с распознаванием речи. Подключаюсь снова.', 3] };
/** Путь голоса от микрофона до мастера. Красный шаг показывает, где сломалось. */
function Chain() {
  const bar = useRef(), snd = session.sound, s = session.s, g = s.gm?.state, [quiet, setQuiet] = useState(false);
  useEffect(() => { let last = Date.now(), v = 0; const t = setInterval(() => { const x = Math.sqrt(session.levelOf(session.me.pid)); v = Math.max(x, v * .8); if (x > .12) last = Date.now(); bar.current?.style.setProperty('--v', v.toFixed(2)); setQuiet(Date.now() - last > 15000); }, 90); return () => clearInterval(t); }, []);
  let [done, text, bad] = EAR[session.ear] || [0, quiet ? 'Звука с микрофона нет уже 15 секунд. Если ты говоришь, выбери другой микрофон в меню.' : 'Говори: полоса слева должна двигаться.'];
  if (!snd.micOk) [done, text, bad] = [0, 'Браузер не получил микрофон.', 1];
  else if (session.silenced) [done, text, bad] = [0, 'На герое безмолвие. Микрофон включится сам.', 1];
  else if (snd.muted) [done, text, bad] = [0, 'Микрофон выключен кнопкой сверху.', 1];
  else if (session.net === 'lost') [done, text, bad] = [1, 'Нет связи с хозяином комнаты.', 2];
  else if (['error', 'paused', 'limit'].includes(g)) [done, text, bad] = [0, g === 'paused' ? 'Мастер на паузе.' : g === 'limit' ? 'Закончился лимит сервиса. Мастер вернётся сам.' : 'ИИ мастера не отвечает.', 4];
  return html`<div class="chain" role="status"><div class="meter" ref=${bar} aria-hidden="true"><i></i></div><ol>${['Микрофон', 'Отправлено', 'Распознано', 'Мастер'].map((t, i) => html`<li key=${t} class=${cx(i < done && 'ok', bad === i + 1 && 'bad')}>${t}</li>`)}</ol><p class=${bad ? 'warn' : ''}>${text}</p></div>`;
}

// ——— рассказ ———
function Story() {
  const s = session.s, box = useRef(), stick = useRef(true), name = p => s.heroes[p]?.name || s.players[p]?.name || 'Игрок', c = session.caption, h = session.heard;
  useEffect(() => { if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight; }, [s.speech.length, s.speech.at(-1)?.id, c?.text, h?.text]);
  const lines = s.speech.slice(-60);
  return html`<div class="story" ref=${box} tabindex="0" role="log" aria-label="Рассказ мастера" onScroll=${e => { const t = e.currentTarget; stick.current = t.scrollHeight - t.scrollTop - t.clientHeight < 60; }}>
    ${!lines.length && !c && html`<p class="wait">${s.master.kind === 'ai' ? 'Сейчас мастер поприветствует отряд.' : !session.isGm ? 'Здесь появятся слова мастера.' : session.captions ? 'Говори вслух: твои слова появятся здесь текстом.' : 'Рассказывай голосом. Текст твоих слов появляется только в Chrome и Edge на компьютере.'}</p>`}
    ${lines.map((l, i) => l.who === 'master' ? html`<p key=${l.id} class=${cx('gm', i === lines.length - 1 && !c && 'last')}>${l.text}</p>` : html`<p key=${l.id} class="pl"><b>${name(l.who)}:</b> ${l.text}</p>`)}
    ${c && html`<p class="gm last">${c.text}</p>`}
    ${h && !(h.done && h.called) && html`<p class=${cx('pl live', h.called && 'called')}><b>${name(h.pid)}:</b> ${h.text}</p>`}
  </div>`;
}

function Journal() {
  const log = [...session.s.log].reverse();
  if (!log.length) return html`<p class="hint">Здесь будут броски, находки и раны.</p>`;
  return html`<ul class="journal">${log.map(l => html`<li key=${l.id} class=${cx('k-' + l.kind, l.ok === true && 'good', l.ok === false && 'bad', l.crit && 'crit')}>${l.text}</li>`)}</ul>`;
}

// ——— кубики ———
const facesOf = r => {
  const on = r.res && r.stage !== 'wait';
  if (!on) return r.mode !== 'normal' ? [{ s: 20 }, { s: 20 }] : r.groups.flatMap(g => Array.from({ length: g.n }, () => ({ s: g.s }))).slice(0, 12);
  if (r.res.pick != null) { const d = r.res.dice[0], k = d.indexOf(r.res.pick); return d.map((v, i) => ({ s: 20, v, dim: d.length > 1 && i !== k })); }
  return r.res.dice.flatMap((d, i) => d.map(v => ({ s: r.groups[i].s, v }))).slice(0, 12);
};
function DiceBox({ r }) {
  const ref = useRef(), rolled = !!r.res && r.stage !== 'wait';
  useEffect(() => {
    const st = getComputedStyle(document.documentElement), list = facesOf(r);
    if (rolled && r.stage === 'spin') clatter(session.sound.ctx, session.sound.fx, list.length);
    return playDice(ref.current, list, { color: st.getPropertyValue('--acc').trim(), ink: st.getPropertyValue('--bg').trim(), still: rolled && r.stage !== 'spin' });
  }, [r.id, r.take, rolled]);
  return html`<canvas class=${cx('dice', r.groups.reduce((a, g) => a + g.n, 0) > 5 && 'many')} ref=${ref}></canvas>`;
}
function RollStage() {
  const s = session.s, me = session.me.pid, boss = session.isHost || session.isGm;
  const mine = s.rolls.find(r => r.pid === me && (r.stage === 'wait' || r.stage === 'coin')), moving = s.rolls.filter(r => r.stage !== 'wait').at(-1), r = mine || moving;
  const others = s.rolls.filter(x => x.stage === 'wait' && x.pid !== me);
  const [late, setLate] = useState(false);
  useEffect(() => { setLate(false); if (!others.length) return; const t = setTimeout(() => setLate(true), 20000); return () => clearTimeout(t); }, [others.map(o => o.id).join()]);
  const who = x => s.heroes[x.pid]?.name || x.who || '';
  const wait = others.length > 0 && html`<div class="roll-wait">${others.map(o => html`<p key=${o.id}>${who(o)} бросает: ${o.label}${boss && late ? html` <button class="btn" onClick=${() => session.act('roll', { id: o.id })}>Бросить за ${s.heroes[o.pid]?.she ? 'неё' : 'него'}</button>` : ''}</p>`)}</div>`;
  if (!r) return wait || null;
  const x = r.res, over = r.stage === 'coin' || r.stage === 'done', turn = r.stage === 'wait' && r.pid === me, d20 = x?.pick != null, coins = s.heroes[me]?.coins, foe = r.kind === 'enemy', strike = foe || r.kind === 'attack';
  return html`<div class=${cx('roll', r.pid === me && 'mine', over && x.ok === !foe && 'win', over && x.ok === foe && 'fail')} role="status">
    <p class="roll-head"><b>${r.kind === 'enemy' ? `${r.who} атакует` : cap(r.label)}</b>${r.pid && r.pid !== me && html`<span>${who(r)}</span>`}${r.reason && html`<span>${r.reason}</span>`}</p>
    ${turn ? html`<button class="roll-die" aria-label=${`Бросить: ${r.label}`} autofocus onClick=${() => session.act('roll', { id: r.id })}><${DiceBox} r=${r} /><span>Нажми на ${r.groups.reduce((a, g) => a + g.n, 0) > 1 ? 'кубики' : 'кубик'}</span></button>` : html`<${DiceBox} r=${r} />`}
    ${turn && html`<p class="roll-foot">${r.mode === 'adv' ? 'Преимущество: засчитают лучший кубик. ' : r.mode === 'dis' ? 'Помеха: засчитают худший кубик. ' : ''}${r.bonus ? `К броску прибавится ${signed(r.bonus)}.` : ''}</p>`}
    ${over && html`<p class="roll-sum"><strong>${x.total}</strong><span>${d20 ? `${x.pick}${r.bonus ? ' ' + signed(r.bonus).replace(/^(.)/, '$1 ') : ''}${x.extra ? ` + ${x.extra}` : ''}` : r.bonus ? `кубики ${signed(r.bonus)}` : ''}</span><b>${x.crit === 'hit' ? 'Двадцатка!' : x.crit === 'miss' ? 'Единица!' : x.ok === true ? (strike ? 'Попадание' : 'Успех') : x.ok === false ? (strike ? 'Промах' : 'Неудача') : ''}</b></p>`}
    ${r.stage === 'coin' && r.pid === me && html`<div class="row"><button class="btn main" onClick=${() => session.act('coin', { id: r.id })}>Перебросить за монету удачи, есть ${coins}</button><button class="btn" onClick=${() => session.act('keep', { id: r.id })}>Оставить</button></div>`}
    ${r.stage === 'coin' && r.pid !== me && html`<p class="roll-foot">${who(r)} решает, тратить ли монету удачи.</p>`}
    ${wait}</div>`;
}

// ——— лист героя ———
/** Друг зашёл посреди игры: создаёт героя или забирает своего, если сменил устройство. */
function NoHero({ build }) {
  const s = session.s, away = Object.values(s.heroes).filter(h => h.pid !== s.master.pid && s.players[h.pid] && !s.players[h.pid].online && !s.players[h.pid].host);
  return html`<div class="sheet"><header><h2>Игра уже идёт</h2><p>Создай героя, и мастер введёт его в историю.</p></header><button class="btn main wide" onClick=${build}>Создать героя</button>
    ${away.length > 0 && !session.isHost && html`<h3>Забрать своего героя</h3><p class="hint">Если раньше ты играл с другого устройства, выбери того, кто сейчас не в сети.</p><div class="picks">${away.map(h => html`<${Choice} key=${h.pid} title=${h.name} note=${`${h.clsName}, игрок ${s.players[h.pid].name}`} onClick=${() => session.act('take', { pid: h.pid })} />`)}</div>`}</div>`;
}
function Sheet() {
  const h = session.hero, ac = armorOf(h);
  return html`<div class="sheet">
    <header><h2>${h.name}</h2><p>${h.raceName}, ${h.clsName.toLowerCase()}</p></header>
    <dl class="big3"><div><dt>Здоровье</dt><dd>${h.hp}<small>/${h.maxHp}</small></dd></div><div><dt>Броня</dt><dd>${ac}</dd></div><div><dt>Монеты удачи</dt><dd>${h.coins}</dd></div></dl>
    ${h.fx.length + h.next.length > 0 && html`<p class="fx">${[...h.fx, ...h.next].map((f, i) => html`<span key=${i}>${f.name}</span>`)}</p>`}
    <dl class="stats">${STATS.map(s => html`<div key=${s.id}><dt>${s.name}</dt><dd>${signed(h.stats[s.id])}</dd></div>`)}</dl>
    <h3>Оружие</h3><ul class="plain">${h.weapons.map(w => html`<li key=${w.id}><b>${w.name}</b><span>${signed(attackBonus(h, w))} к попаданию, урон ${w.dice}${h.stats[w.stat] + sumFx(h, 'dmg') ? ' ' + signed(h.stats[w.stat] + sumFx(h, 'dmg')).replace(/^(.)/, '$1 ') : ''}, ${w.type}</span></li>`)}</ul>
    <h3>Умения</h3><p class="hint">Назови умение вслух, и мастер его применит.</p>
    <ul class="plain">${h.abilities.map(a => html`<li key=${a.id} class=${cx(!a.left && 'spent')}><b>${a.name}</b><em class="uses" aria-label=${`Осталось ${a.left} из ${a.uses}`}>${Array.from({ length: a.uses }, (_, i) => html`<i class=${i < a.left ? 'full' : ''}></i>`)}</em><span>${a.text}</span></li>`)}<li><b>${h.trait}</b><span>${h.traitText}</span></li></ul>
    <h3>Вещи</h3><ul class="items"><li><b>Золото</b><span>${h.gold}</span></li>${h.items.map(i => html`<li key=${i.name}><b>${i.name}</b><span>${i.qty > 1 ? i.qty : ''}</span></li>`)}</ul>
  </div>`;
}

function Person({ p }) {
  const [v, setV] = useState(session.sound.people[p.pid] ?? 1), hero = session.s.heroes[p.pid]?.name;
  return html`<label class="range person"><span>${p.name}${hero && hero !== p.name ? `, ${hero}` : ''}</span><input type="range" min="0" max="2" step="0.05" value=${v} aria-label=${`Громкость: ${p.name}`} onInput=${e => { const x = +e.target.value; setV(x); session.setPerson(p.pid, x); }} /><output>${Math.round(v * 100)}%</output></label>`;
}
function Menu({ close }) {
  const s = session.s, [v, setV] = useState({ ...session.sound.volume }), box = useRef();
  const vol = k => e => { const x = +e.target.value; session.sound.setVolume(k, x); setV({ ...v, [k]: x }); };
  useEffect(() => { box.current.focus(); const k = e => e.key === 'Escape' && close(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const busy = s.gm && !['paused', 'error'].includes(s.gm.state);
  return html`<div class="veil" onClick=${close}><div class="menu" ref=${box} tabindex="-1" role="dialog" aria-label="Меню" onClick=${e => e.stopPropagation()}>
    <header><h2>Меню</h2><button class="btn quiet" aria-label="Закрыть" onClick=${close}><${Icon} name="close" /></button></header>
    <h3>Ссылка для друзей</h3><${CopyLink} value=${session.link_} />${session.isHost && html`<${RelayBox} />`}
    <${MicPick} />
    <h3>Громкость</h3><label class="range"><span>Мастер</span><input id="vol-gm" type="range" min="0" max="1" step="0.05" value=${v.master} onInput=${vol('master')} /></label><label class="range"><span>Все друзья</span><input id="vol-fr" type="range" min="0" max="1" step="0.05" value=${v.voice} onInput=${vol('voice')} /></label>
    ${Object.values(s.players).filter(p => p.pid !== session.me.pid).map(p => html`<${Person} key=${p.pid} p=${p} />`)}
    ${(session.isHost || session.isGm) && Object.values(s.heroes).filter(h => h.silence && h.pid !== s.master.pid).map(h => html`<button class="btn wide" key=${h.pid} onClick=${() => session.act('unsilence', { pid: h.pid })}>Снять безмолвие: ${h.name}</button>`)}
    ${session.isHost && s.intro && html`<h3>Пролог</h3><button class="btn wide" onClick=${() => { session.skipIntro(); close(); }}>Пропустить и начать приключение</button>`}
    ${session.isHost && html`<h3>Кто ведёт игру</h3><div class="picks">${hasBrain() && html`<${Choice} on=${s.master.kind === 'ai'} title="ИИ-мастер" onClick=${() => { if (s.master.kind !== 'ai') { session.setMaster('ai'); session.startMaster(true); } }} />`}${Object.values(s.players).filter(p => p.online).map(p => html`<${Choice} key=${p.pid} on=${s.master.pid === p.pid} title=${p.name} onClick=${() => { session.stopMaster(); session.setMaster(p.pid); }} />`)}</div>
      ${s.master.kind === 'ai' && html`<h3>Когда мастер отвечает</h3><div class="picks"><${Choice} big on=${s.master.wake !== 'word'} title="Сам понимает" note="на действия и вопросы" onClick=${() => session.setAi({ wake: 'smart' })} /><${Choice} big on=${s.master.wake === 'word'} title="Только по имени" note="на слово «Мастер»" onClick=${() => session.setAi({ wake: 'word' })} /></div>`}
      ${s.master.kind === 'ai' && html`<button class="btn wide" onClick=${() => { busy ? session.pause() : session.retryMaster(); close(); }}>${busy ? 'Поставить мастера на паузу' : 'Позвать мастера'}</button>`}`}
    ${session.sound.blocked && html`<button class="btn wide" onClick=${() => session.sound.unblock()}>Включить звук</button>`}
    <button class="btn wide" onClick=${() => session.leave()}>${session.isHost ? 'Сохранить и выйти' : 'Выйти из игры'}</button>
    <p class="hint">${session.isHost ? 'Партия хранится в этом браузере. Продолжить можно с главной страницы по той же ссылке.' : 'Вернуться можно по той же ссылке: герой тебя дождётся.'}</p>
    <${TraceBox} />
  </div></div>`;
}
