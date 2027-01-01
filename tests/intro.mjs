import { env, player, sleep, gem } from './env.mjs';
const e = await env(); const ok = (c, t) => console.log(c ? '  ок  ' : ' СБОЙ ', t); const until = async (fn, ms = 7000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await sleep(60); } return false; };
const get = (p, f) => p.evaluate(`(async () => { const { session: s } = await import('/js/session.js'); return (${f})(s); })()`);
const h = await player({ name: 'хозяин' }), g = await player({ name: 'гость' });
await h.goto(e.url); await h.click('text=Создать комнату'); await h.fill('#my-name', 'Глеб'); await h.fill('#gemini-key', 'x'); await h.click('text=Открыть комнату'); await h.waitForSelector('#mic-pick'); const link = await h.inputValue('.copy input');
await g.goto(link); await g.fill('#guest-name', 'Оля'); await g.click('text=Войти'); await g.waitForSelector('#mic-pick');
for (const [p, n] of [[h, 'Торин'], [g, 'Эльза']]) { await p.click('text=Создать героя'); await p.fill('#hero-name', n); await p.click('.build-side .btn.main'); } await sleep(500);
let S, first; gem.script = (t, s) => { first ||= t; S = s; s.done(); }; await h.click('text=Начать игру'); await until(() => S);
ok(first.includes('Шаг «Место»') && first.includes('Три подковы'), 'начинаем с места, а не с гробницы'); ok(!S.setup.systemInstruction.parts[0].text.includes('Место «Входной коридор»'), 'гробницы в текущем месте нет'); console.log('длина инструкции', S.setup.systemInstruction.parts[0].text.length);
await sleep(600); await h.screenshot({ path: 'out/p1.png' });
ok((await S.call('open_chapter', { chapter: 'hall' })).response.error?.includes('рано'), 'перескочить в гробницу нельзя');
let r; for (const w of ['Герой Торин', 'Герой Эльза', 'Встреча', 'Дело']) { r = (await S.call('next_beat', {})).response; ok(r.следующий_шаг?.includes(w), w); if (w === 'Герой Эльза') ok(r.следующий_шаг.includes('Торин'), 'второй сталкивается с первым'); }
console.log(r.следующий_шаг); ok(!!(await S.call('next_beat', {})).response.error, 'дальше только приключение');
r = (await S.call('open_chapter', { chapter: 'hall' })).response; ok(r.место === 'Входной коридор' && await get(h, 's => !s.s.intro'), 'приключение началось');
// пропуск
await h.click('[aria-label="Меню"]'); await h.click('text=Сохранить и выйти'); await h.click('text=Создать комнату'); await h.click('text=Открыть комнату'); await h.waitForSelector('#mic-pick'); await h.click('text=Создать героя'); await h.fill('#hero-name', 'Торин'); await h.click('.build-side .btn.main'); await sleep(300); S = first = null; await h.click('text=Начать игру'); await until(() => S); ok((await get(h, 's => s.s.intro.beats.join()')).includes(',trouble,'), 'для одного игрока без встречи'); await h.click('[aria-label="Меню"]'); await h.click('text=Пропустить и начать'); ok(await until(() => get(h, 's => s.s.place === "Входной коридор" && !s.s.intro')), 'пролог можно пропустить'); ok(gem.log.at(-1)[1].includes('пропустить пролог'), 'мастер об этом знает');
console.log('ошибок', h.errors.length); e.stop();
