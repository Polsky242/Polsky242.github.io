// Окно создания персонажа.
import { html, useState, Choice, Stepper, Icon } from './kit.js';
import { ABILITIES, CLASSES, PACKS, POINTS, RACES, STATS, STAT_MAX, STAT_MIN, WEAPONS, attackBonus, blankChoice, buildHero, classById, pointsUsed, raceById, signed, statById } from '../rules.js';
import { disk, session } from '../session.js';

export function Builder({ onDone }) {
  const [c, setC] = useState(() => session.hero?.choice || disk.get('hero') || blankChoice());
  const [tried, setTried] = useState(false);
  const set = patch => setC(x => ({ ...x, ...patch }));
  const cls = classById[c.cls], race = raceById[c.race], left = POINTS - pointsUsed(c.stats), hero = buildHero(c);
  const ok = c.name.trim() && left === 0;

  const pickTwo = (key, id) => { const has = c[key].includes(id); set({ [key]: has ? (c[key].length > 1 ? c[key].filter(x => x !== id) : c[key]) : [...c[key].slice(-1), id] }); };
  const save = () => { setTried(true); if (!ok) return; disk.set('hero', c); session.act('hero', { choice: c }); onDone(); };

  return html`<div class="builder">
    <form class="build-form" onSubmit=${e => { e.preventDefault(); save(); }}>
      <header class="bar"><button type="button" class="btn quiet" onClick=${onDone}><${Icon} name="back" />К комнате</button></header>
      <h1>Кто ты?</h1>
      <section>
        <label class="field"><span>Имя героя</span><input id="hero-name" value=${c.name} maxlength="24" autocomplete="off" placeholder="Например, Торин" onInput=${e => set({ name: e.target.value })} aria-invalid=${tried && !c.name.trim()} /></label>
        ${tried && !c.name.trim() && html`<p class="warn">Без имени мастер не сможет к тебе обратиться.</p>`}
        <p class="hint">Выбери имя, которое легко произнести вслух.</p>
        <div class="picks two"><${Choice} on=${!c.she} title="Он" onClick=${() => set({ she: false })} /><${Choice} on=${c.she} title="Она" onClick=${() => set({ she: true })} /></div>
      </section>

      <section><h2>Раса</h2>
        <div class="picks races">${RACES.map(r => html`<${Choice} key=${r.id} on=${r.id === c.race} title=${r.name} onClick=${() => set({ race: r.id })} />`)}</div>
        <p class="note"><b>${race.trait}.</b> ${race.text} ${race.bonus === 'any' ? '+1 к любой характеристике.' : `+1 к характеристике «${statById[race.bonus].name}».`}</p>
        ${race.bonus === 'any' && html`<div class="picks stats">${STATS.map(s => html`<${Choice} key=${s.id} on=${s.id === c.raceStat} title=${s.name} onClick=${() => set({ raceStat: s.id })} />`)}</div>`}
      </section>

      <section><h2>Класс</h2>
        <div class="picks classes">${CLASSES.map(k => html`<${Choice} key=${k.id} big on=${k.id === c.cls} title=${k.name} note=${k.text} onClick=${() => { const b = blankChoice(k.id); set({ cls: k.id, stats: b.stats, weapons: b.weapons, picks: b.picks }); }} />`)}</div>
      </section>

      <section><h2>Характеристики</h2>
        <p class=${left === 0 ? 'hint' : 'note'}>${left > 0 ? `Осталось раздать: ${left}` : left < 0 ? `Лишних очков: ${-left}. Убавь где-нибудь.` : 'Очки розданы. Мы уже подобрали удачный набор для класса, но его можно менять.'}</p>
        <div class="stat-rows">${STATS.map(s => html`<div class="stat-row" key=${s.id}><div><b>${s.name}</b><span>${s.hint}</span></div><${Stepper} label=${s.name} value=${c.stats[s.id]} min=${STAT_MIN} max=${Math.min(STAT_MAX, c.stats[s.id] + Math.max(0, left))} set=${v => set({ stats: { ...c.stats, [s.id]: v } })} /><output class="sum" title="С учётом расы">${signed(hero.stats[s.id])}</output></div>`)}</div>
      </section>

      <section><h2>Умения</h2>
        <p class="note"><b>${ABILITIES[cls.sign].name}.</b> ${ABILITIES[cls.sign].text} Это умение есть у каждого ${{ fighter: 'воина', barbarian: 'варвара', rogue: 'плута', ranger: 'следопыта', cleric: 'жреца', paladin: 'паладина', bard: 'барда', wizard: 'волшебника' }[cls.id]}.</p>
        <p class="hint">Выбери ещё два:</p>
        <div class="picks classes">${cls.pick.map(id => html`<${Choice} key=${id} big on=${c.picks.includes(id)} title=${`${ABILITIES[id].name}, ${ABILITIES[id].uses} до отдыха`} note=${ABILITIES[id].text} onClick=${() => pickTwo('picks', id)} />`)}</div>
      </section>

      <section><h2>Снаряжение</h2>
        <p class="hint">Два оружия. Первым герой бьёт, если не сказать иначе.</p>
        <div class="picks classes">${cls.weapons.map(id => html`<${Choice} key=${id} big on=${c.weapons.includes(id)} title=${WEAPONS[id].name} note=${`урон ${WEAPONS[id].dice}, ${WEAPONS[id].type}${WEAPONS[id].far ? ', бьёт издалека' : ''}, от характеристики «${statById[WEAPONS[id].stat].name}»`} onClick=${() => pickTwo('weapons', id)} />`)}</div>
        <p class="hint">И один набор:</p>
        <div class="picks classes">${PACKS.map(p => html`<${Choice} key=${p.id} big on=${p.id === c.pack} title=${p.name} note=${p.items.map(([n, q]) => (q > 1 ? `${n.toLowerCase()} ×${q}` : n.toLowerCase())).join(', ')} onClick=${() => set({ pack: p.id })} />`)}</div>
      </section>
    </form>
    <aside class="build-side">
      <h2>${hero.name === cls.name && !c.name.trim() ? 'Безымянный герой' : hero.name}</h2>
      <p>${hero.raceName}, ${hero.clsName.toLowerCase()}</p>
      <dl class="big3"><div><dt>Здоровье</dt><dd>${hero.maxHp}</dd></div><div><dt>Броня</dt><dd>${hero.ac}</dd></div><div><dt>Монеты удачи</dt><dd>${hero.coins}</dd></div></dl>
      <ul class="plain">${hero.weapons.map(w => html`<li key=${w.id}><b>${w.name}</b> ${signed(attackBonus(hero, w))} к попаданию, урон ${w.dice}${hero.stats[w.stat] ? ' ' + signed(hero.stats[w.stat]).replace(/^(.)/, '$1 ') : ''}</li>`)}</ul>
      <p class="hint">${hero.armor}. ${hero.gold} золотых в кошельке.</p>
      ${tried && left !== 0 && html`<p class="warn">Раздай очки характеристик до конца.</p>`}
      <button class="btn main wide" onClick=${save}>Готово</button>
    </aside>
  </div>`;
}
