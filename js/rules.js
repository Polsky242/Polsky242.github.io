// Правила игры: упрощённая ДнД. Здесь только данные и чистые функции, без экрана и сети.

export const STATS = [
  { id: 'str', name: 'Сила', gen: 'Силы', hint: 'бить, ломать, поднимать' },
  { id: 'dex', name: 'Ловкость', gen: 'Ловкости', hint: 'красться, уворачиваться, стрелять' },
  { id: 'con', name: 'Выносливость', gen: 'Выносливости', hint: 'терпеть яд, холод и боль' },
  { id: 'int', name: 'Интеллект', gen: 'Интеллекта', hint: 'знать, расследовать, колдовать' },
  { id: 'wis', name: 'Мудрость', gen: 'Мудрости', hint: 'замечать, чуять ложь, лечить' },
  { id: 'cha', name: 'Харизма', gen: 'Харизмы', hint: 'убеждать, врать, пугать' },
];
export const statById = Object.fromEntries(STATS.map(s => [s.id, s]));

export const POINTS = 6;      // сколько очков раздать в конструкторе
export const STAT_MIN = -1;
export const STAT_MAX = 3;
export const MASTERY = 2;     // прибавка к атаке у всех героев

export const RACES = [
  { id: 'human', name: 'Человек', bonus: 'any', trait: 'Упрямство', text: 'Раз за приключение бросает проверку с преимуществом.' },
  { id: 'elf', name: 'Эльф', bonus: 'dex', trait: 'Острые чувства', text: 'Преимущество, когда высматривает или прислушивается.' },
  { id: 'dwarf', name: 'Дворф', bonus: 'con', trait: 'Крепкая кость', text: 'На 4 больше здоровья и преимущество против яда.', hp: 4 },
  { id: 'halfling', name: 'Полурослик', bonus: 'dex', trait: 'Везение', text: 'Начинает с двумя монетами удачи вместо одной.', coins: 1 },
  { id: 'halforc', name: 'Полуорк', bonus: 'str', trait: 'Неукротимость', text: 'Раз за приключение вместо падения остаётся на ногах.', relentless: true },
  { id: 'gnome', name: 'Гном', bonus: 'int', trait: 'Мастеровой', text: 'Преимущество с замками, механизмами и ловушками.' },
  { id: 'tiefling', name: 'Тифлинг', bonus: 'cha', trait: 'Адская кровь', text: 'Огонь наносит вдвое меньше урона.', resist: 'огонь' },
  { id: 'dragonborn', name: 'Драконорождённый', bonus: 'str', trait: 'Дыхание дракона', text: 'Раз до отдыха обдаёт всех врагов огнём.', ability: 'breath' },
];
export const raceById = Object.fromEntries(RACES.map(r => [r.id, r]));

export const WEAPONS = {
  longsword: { name: 'Длинный меч', dice: '1d8', stat: 'str', type: 'рубящий' },
  greatsword: { name: 'Двуручный меч', dice: '2d6', stat: 'str', type: 'рубящий' },
  battleaxe: { name: 'Боевой топор', dice: '1d10', stat: 'str', type: 'рубящий' },
  greataxe: { name: 'Секира', dice: '1d12', stat: 'str', type: 'рубящий' },
  handaxe: { name: 'Метательный топорик', dice: '1d6', stat: 'str', type: 'рубящий', far: true },
  warhammer: { name: 'Боевой молот', dice: '1d8', stat: 'str', type: 'дробящий' },
  mace: { name: 'Булава', dice: '1d8', stat: 'str', type: 'дробящий' },
  spear: { name: 'Копьё', dice: '1d8', stat: 'str', type: 'колющий', far: true },
  staff: { name: 'Посох', dice: '1d6', stat: 'str', type: 'дробящий' },
  rapier: { name: 'Рапира', dice: '1d8', stat: 'dex', type: 'колющий' },
  shortsword: { name: 'Короткий меч', dice: '1d6', stat: 'dex', type: 'рубящий' },
  daggers: { name: 'Кинжалы', dice: '1d6', stat: 'dex', type: 'колющий', far: true },
  shortbow: { name: 'Короткий лук', dice: '1d6', stat: 'dex', type: 'колющий', far: true },
  longbow: { name: 'Длинный лук', dice: '1d8', stat: 'dex', type: 'колющий', far: true },
  crossbow: { name: 'Арбалет', dice: '1d8', stat: 'dex', type: 'колющий', far: true },
  firebolt: { name: 'Огненная стрела', dice: '1d10', stat: 'int', type: 'огонь', far: true, magic: true },
  frostray: { name: 'Луч холода', dice: '1d8', stat: 'int', type: 'холод', far: true, magic: true },
  sacredflame: { name: 'Священное пламя', dice: '1d8', stat: 'wis', type: 'свет', far: true, magic: true },
  mockery: { name: 'Злая насмешка', dice: '1d8', stat: 'cha', type: 'магия', far: true, magic: true },
};

/*
 fx — что сайт делает сам, когда мастер применяет умение:
  heal   лечит (who: self | ally | party)
  hit    атака с броском попадания
  auto   урон без броска попадания
  blast  урон всем врагам, часть врагов отделывается половиной
  next   добавка к урону следующего попадания
  buff   усиление героя (mod), until: next | turn | fight
  foe    помеха врагу (mod), who: enemy | all
  story  эффект целиком описывает мастер
*/
export const ABILITIES = {
  breath: { name: 'Дыхание дракона', uses: 1, text: '2d6 урона огнём каждому врагу.', fx: { t: 'blast', dice: '2d6', dmg: 'огонь' } },

  secondwind: { name: 'Второе дыхание', uses: 1, text: 'Возвращает себе 1d10+3 здоровья.', fx: { t: 'heal', dice: '1d10+3', who: 'self' } },
  onslaught: { name: 'Натиск', uses: 2, text: 'Ещё одна атака сразу после первой.', fx: { t: 'story' } },
  bulwark: { name: 'Глухая оборона', uses: 2, text: '+3 к броне до конца боя.', fx: { t: 'buff', who: 'self', mod: { ac: 3 }, until: 'fight' } },
  trip: { name: 'Подсечка', uses: 2, text: 'Сбивает врага с ног: следующая атака по нему с преимуществом, а свой ход он пропускает.', fx: { t: 'foe', who: 'enemy', mod: { skip: 1, exposed: true } } },
  warcry: { name: 'Боевой клич', uses: 1, text: 'Весь отряд получает +2 к атаке до конца боя.', fx: { t: 'buff', who: 'party', mod: { atk: 2 }, until: 'fight' } },

  rage: { name: 'Ярость', uses: 2, text: 'До конца боя +3 к урону и вдвое меньше урона от ударов.', fx: { t: 'buff', who: 'self', mod: { dmg: 3, half: true }, until: 'fight' } },
  reckless: { name: 'Безрассудный удар', uses: 3, text: 'Следующая атака с преимуществом.', fx: { t: 'buff', who: 'self', mod: { adv: true }, until: 'next' } },
  roar: { name: 'Рёв', uses: 1, text: 'Враги пугаются: их следующие атаки с помехой.', fx: { t: 'foe', who: 'all', mod: { dis: 1 } } },
  slam: { name: 'Таран', uses: 2, text: '2d6 урона, враг падает и пропускает ход.', fx: { t: 'foe', who: 'enemy', mod: { skip: 1 }, dice: '2d6', dmg: 'дробящий' } },
  thickskin: { name: 'Толстая шкура', uses: 1, text: 'Стискивает зубы и возвращает себе 2d6 здоровья.', fx: { t: 'heal', dice: '2d6', who: 'self' } },

  sneak: { name: 'Удар исподтишка', uses: 3, text: 'Следующее попадание наносит на 2d6 больше.', fx: { t: 'next', dice: '2d6' } },
  vanish: { name: 'Исчезнуть', uses: 2, text: 'Растворяется в тени: следующая атака с преимуществом.', fx: { t: 'buff', who: 'self', mod: { adv: true }, until: 'next' } },
  fingers: { name: 'Ловкие пальцы', uses: 2, text: 'Вскрывает замок, снимает ловушку или крадёт вещь без броска.', fx: { t: 'story' } },
  dodge: { name: 'Уворот', uses: 2, text: 'До своего следующего хода получает вдвое меньше урона.', fx: { t: 'buff', who: 'self', mod: { half: true }, until: 'turn' } },
  smoke: { name: 'Дымовая шашка', uses: 1, text: 'Все враги слепнут: их следующие атаки с помехой. Можно незаметно уйти.', fx: { t: 'foe', who: 'all', mod: { dis: 1 } } },

  mark: { name: 'Метка охотника', uses: 2, text: 'До конца боя +3 к урону.', fx: { t: 'buff', who: 'self', mod: { dmg: 3 }, until: 'fight' } },
  volley: { name: 'Залп', uses: 1, text: '2d8 урона каждому врагу.', fx: { t: 'blast', dice: '2d8', dmg: 'колющий' } },
  beast: { name: 'Зов зверя', uses: 1, text: 'Волк выскакивает из темноты и наносит врагу 2d8 урона.', fx: { t: 'auto', dice: '2d8', dmg: 'колющий' } },
  tracks: { name: 'Чтение следов', uses: 3, text: 'Мастер честно рассказывает, кто здесь прошёл, когда и куда.', fx: { t: 'story' } },
  herbs: { name: 'Лечебные травы', uses: 2, text: 'Возвращает себе или союзнику 1d8+2 здоровья.', fx: { t: 'heal', dice: '1d8+2', who: 'ally' } },

  cure: { name: 'Лечение ран', uses: 3, text: 'Касание возвращает 2d8 здоровья и поднимает упавшего.', fx: { t: 'heal', dice: '2d8', who: 'ally' } },
  turnundead: { name: 'Изгнание нежити', uses: 1, text: '3d8 урона светом всей нежити вокруг.', fx: { t: 'blast', dice: '3d8', dmg: 'свет' } },
  shieldfaith: { name: 'Щит веры', uses: 2, text: 'Себе или союзнику +3 к броне до конца боя.', fx: { t: 'buff', who: 'ally', mod: { ac: 3 }, until: 'fight' } },
  light: { name: 'Свет', uses: 3, text: 'Яркий свет гонит тьму и морок, открывает невидимое.', fx: { t: 'story' } },
  smiteheaven: { name: 'Кара небес', uses: 1, text: 'Луч с неба: бросок атаки, 4d6 урона светом.', fx: { t: 'hit', dice: '4d6', stat: 'wis', dmg: 'свет' } },

  divinesmite: { name: 'Божественная кара', uses: 2, text: 'Следующее попадание наносит на 2d8 больше урона светом.', fx: { t: 'next', dice: '2d8', dmg: 'свет' } },
  layhands: { name: 'Возложение рук', uses: 2, text: 'Возвращает себе или союзнику 2d6+2 здоровья и снимает яд.', fx: { t: 'heal', dice: '2d6+2', who: 'ally' } },
  courage: { name: 'Аура отваги', uses: 2, text: 'Отряд перестаёт бояться, чары страха рассеиваются.', fx: { t: 'story' } },
  challenge: { name: 'Вызов на поединок', uses: 2, text: 'Враг нападает только на паладина, и с помехой.', fx: { t: 'foe', who: 'enemy', mod: { dis: 1 } } },
  sense: { name: 'Чутьё на зло', uses: 3, text: 'Мастер честно говорит, есть ли рядом нежить, демоны или проклятие.', fx: { t: 'story' } },

  inspire: { name: 'Вдохновение', uses: 3, text: 'Союзник прибавит 1d6 к следующему броску d20.', fx: { t: 'buff', who: 'ally', mod: { die: '1d6' }, until: 'next' } },
  whisper: { name: 'Безумный шёпот', uses: 2, text: '2d6 урона, враг бежит от ужаса и пропускает ход.', fx: { t: 'foe', who: 'enemy', mod: { skip: 1 }, dice: '2d6', dmg: 'магия' } },
  song: { name: 'Песнь отдыха', uses: 1, text: 'Весь отряд возвращает по 1d8 здоровья.', fx: { t: 'heal', dice: '1d8', who: 'party' } },
  charm: { name: 'Очарование', uses: 2, text: 'Собеседник до конца разговора считает барда другом.', fx: { t: 'story' } },
  lore: { name: 'Знаток легенд', uses: 3, text: 'Мастер честно рассказывает правду о предмете, месте или чудовище.', fx: { t: 'story' } },

  missile: { name: 'Волшебная стрела', uses: 3, text: '3d4+3 урона, промахнуться нельзя.', fx: { t: 'auto', dice: '3d4+3', dmg: 'магия' } },
  fireball: { name: 'Огненный шар', uses: 1, text: '5d6 урона огнём каждому врагу.', fx: { t: 'blast', dice: '5d6', dmg: 'огонь' } },
  shield: { name: 'Магический щит', uses: 2, text: '+5 к броне до своего следующего хода.', fx: { t: 'buff', who: 'self', mod: { ac: 5 }, until: 'turn' } },
  invis: { name: 'Невидимость', uses: 1, text: 'Сам или союзник невидим, пока не нападёт.', fx: { t: 'buff', who: 'ally', mod: { adv: true }, until: 'next' } },
  sleep: { name: 'Сон', uses: 1, text: 'Враги клюют носом и пропускают ход. Слабые засыпают совсем.', fx: { t: 'foe', who: 'all', mod: { skip: 1 } } },
};

export const CLASSES = [
  { id: 'fighter', name: 'Воин', hp: 22, ac: 16, armor: 'Кольчуга и щит', text: 'Крепкая броня и надёжный удар. Простой выбор для первой игры.',
    stats: { str: 3, dex: 1, con: 2, int: -1, wis: 1, cha: 0 }, weapons: ['longsword', 'greatsword', 'battleaxe', 'crossbow'],
    sign: 'secondwind', pick: ['onslaught', 'bulwark', 'trip', 'warcry'] },
  { id: 'barbarian', name: 'Варвар', hp: 26, ac: 13, light: true, armor: 'Шкуры', text: 'Больше всех здоровья и самый тяжёлый удар.',
    stats: { str: 3, dex: 1, con: 2, int: -1, wis: 1, cha: 0 }, weapons: ['greataxe', 'warhammer', 'spear', 'handaxe'],
    sign: 'rage', pick: ['reckless', 'roar', 'slam', 'thickskin'] },
  { id: 'rogue', name: 'Плут', hp: 18, ac: 12, light: true, armor: 'Кожаный доспех', text: 'Замки, ловушки, тени и точный удар в спину.',
    stats: { str: -1, dex: 3, con: 1, int: 2, wis: 0, cha: 1 }, weapons: ['rapier', 'shortsword', 'daggers', 'shortbow'],
    sign: 'sneak', pick: ['vanish', 'fingers', 'dodge', 'smoke'] },
  { id: 'ranger', name: 'Следопыт', hp: 20, ac: 12, light: true, armor: 'Плотная кожа', text: 'Лук, следы и дружба с диким зверем.',
    stats: { str: 0, dex: 3, con: 1, int: 0, wis: 3, cha: -1 }, weapons: ['longbow', 'shortsword', 'spear', 'daggers'],
    sign: 'mark', pick: ['volley', 'beast', 'tracks', 'herbs'] },
  { id: 'cleric', name: 'Жрец', hp: 20, ac: 15, armor: 'Чешуйчатый доспех', text: 'Лечит союзников и жжёт нежить светом.',
    stats: { str: 1, dex: 0, con: 1, int: 0, wis: 3, cha: 1 }, weapons: ['mace', 'sacredflame', 'spear', 'crossbow'],
    sign: 'cure', pick: ['turnundead', 'shieldfaith', 'light', 'smiteheaven'] },
  { id: 'paladin', name: 'Паладин', hp: 22, ac: 16, armor: 'Латы', text: 'Рыцарь с клятвой: бьёт светом и прикрывает собой.',
    stats: { str: 3, dex: -1, con: 2, int: -1, wis: 1, cha: 2 }, weapons: ['longsword', 'greatsword', 'warhammer', 'spear'],
    sign: 'divinesmite', pick: ['layhands', 'courage', 'challenge', 'sense'] },
  { id: 'bard', name: 'Бард', hp: 18, ac: 12, light: true, armor: 'Щёгольская кожа', text: 'Словом ранит и вдохновляет, заговорит кого угодно.',
    stats: { str: -1, dex: 2, con: 1, int: 1, wis: 0, cha: 3 }, weapons: ['rapier', 'mockery', 'shortbow', 'daggers'],
    sign: 'inspire', pick: ['whisper', 'song', 'charm', 'lore'] },
  { id: 'wizard', name: 'Волшебник', hp: 15, ac: 11, light: true, armor: 'Мантия', text: 'Хрупкий, зато одним словом меняет весь бой.',
    stats: { str: -1, dex: 2, con: 1, int: 3, wis: 1, cha: 0 }, weapons: ['firebolt', 'frostray', 'staff', 'daggers'],
    sign: 'missile', pick: ['fireball', 'shield', 'invis', 'sleep'] },
];
export const classById = Object.fromEntries(CLASSES.map(c => [c.id, c]));

export const PACKS = [
  { id: 'explorer', name: 'Набор путешественника', items: [['Верёвка, 15 метров', 1], ['Факел', 5], ['Паёк', 5], ['Мел', 1]] },
  { id: 'burglar', name: 'Набор взломщика', items: [['Отмычки', 1], ['Ломик', 1], ['Факел', 3], ['Мешочек песка', 1]] },
  { id: 'healer', name: 'Набор лекаря', items: [['Зелье лечения', 2], ['Бинты', 5], ['Факел', 3]] },
  { id: 'scholar', name: 'Набор учёного', items: [['Лупа', 1], ['Записки о чудовищах', 1], ['Чернила и бумага', 1], ['Факел', 3]] },
];
export const packById = Object.fromEntries(PACKS.map(p => [p.id, p]));
export const START_GOLD = 15;
export const POTION = { name: 'Зелье лечения', dice: '2d4+2' };

// ——— кубики ———

export function d(sides) {
  const a = new Uint32Array(1), limit = Math.floor(2 ** 32 / sides) * sides;
  do crypto.getRandomValues(a); while (a[0] >= limit);
  return a[0] % sides + 1;
}

/** «2d6+3» → { n: 2, s: 6, flat: 3 }. Понимает и русскую «к», и просто число. */
export function parseDice(text) {
  const src = String(text ?? '').toLowerCase().replace(/[дкk]/g, 'd').replace(/[−–]/g, '-').replace(/\s/g, '');
  const m = src.match(/^(\d*)d(\d+)([+-]\d+)?$/);
  if (m) {
    const n = Math.min(Math.max(+(m[1] || 1), 1), 12), s = Math.min(Math.max(+m[2], 2), 100);
    return { n, s, flat: +(m[3] || 0) };
  }
  const num = parseInt(src, 10);
  return Number.isFinite(num) ? { n: 0, s: 0, flat: num } : null;
}
export function rollDice(text) {
  const p = typeof text === 'string' ? parseDice(text) : text;
  if (!p) return { dice: [], flat: 0, total: 0 };
  const dice = Array.from({ length: p.n }, () => d(p.s));
  return { dice, s: p.s, flat: p.flat, total: Math.max(0, dice.reduce((a, b) => a + b, 0) + p.flat) };
}
export const signed = n => (n < 0 ? '−' + -n : '+' + n);
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

// ——— сборка героя ———

export function blankChoice(cls = 'fighter') {
  const c = classById[cls];
  return { name: '', she: false, race: 'human', raceStat: 'str', cls, stats: { ...c.stats }, weapons: c.weapons.slice(0, 2), picks: c.pick.slice(0, 2), pack: 'explorer' };
}

export const pointsUsed = stats => STATS.reduce((a, s) => a + (stats[s.id] || 0), 0);

/** Собирает героя из выбора игрока. Всё лишнее и невозможное отбрасывается: выбор приходит по сети. */
export function buildHero(raw) {
  const c = classById[raw?.cls] || CLASSES[0];
  const race = raceById[raw?.race] || RACES[0];
  const stats = {};
  for (const s of STATS) stats[s.id] = clamp(Math.round(Number(raw?.stats?.[s.id]) || 0), STAT_MIN, STAT_MAX);
  if (pointsUsed(stats) > POINTS) Object.assign(stats, c.stats);
  const raceStat = race.bonus === 'any' ? (statById[raw?.raceStat] ? raw.raceStat : 'str') : race.bonus;
  stats[raceStat] += 1;

  const two = (list, allowed) => {
    const out = [...new Set((Array.isArray(list) ? list : []).filter(x => allowed.includes(x)))].slice(0, 2);
    for (const x of allowed) if (out.length < 2 && !out.includes(x)) out.push(x);
    return out;
  };
  const weapons = two(raw?.weapons, c.weapons).map(id => ({ id, ...WEAPONS[id] }));
  const ids = [c.sign, ...two(raw?.picks, c.pick), ...(race.ability ? [race.ability] : [])];
  const abilities = ids.map(id => ({ id, name: ABILITIES[id].name, text: ABILITIES[id].text, uses: ABILITIES[id].uses, left: ABILITIES[id].uses }));
  const pack = packById[raw?.pack] || PACKS[0];
  const items = pack.items.map(([name, qty]) => ({ name, qty }));
  if (!items.some(i => i.name === POTION.name)) items.push({ name: POTION.name, qty: 1 });

  const maxHp = c.hp + 2 * stats.con + (race.hp || 0);
  return {
    name: cleanName(raw?.name) || c.name, she: !!raw?.she,
    race: race.id, raceName: race.name, trait: race.trait, traitText: race.text, resist: race.resist || '',
    relentless: !!race.relentless, cls: c.id, clsName: c.name, armor: c.armor,
    stats, hp: maxHp, maxHp, ac: c.ac + (c.light ? Math.max(0, stats.dex) : 0),
    weapons, abilities, items, gold: START_GOLD, coins: 1 + (race.coins || 0), fx: [], next: [], down: false,
  };
}
export const cleanName = s => String(s ?? '').replace(/[<>\[\]{}"]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);

export const attackBonus = (hero, weapon) => (hero.stats[weapon.stat] || 0) + MASTERY + sumFx(hero, 'atk');
export const sumFx = (hero, key) => (hero.fx || []).reduce((a, f) => a + (Number(f[key]) || 0), 0);
export const armorOf = hero => hero.ac + sumFx(hero, 'ac');

/** Словами о здоровье врага: точные числа видит только мастер. */
export function enemyMood(e) {
  const k = e.hp / e.max;
  return e.dead ? 'повержен' : k >= 1 ? 'цел' : k > 0.6 ? 'задет' : k > 0.3 ? 'ранен' : 'еле стоит';
}
