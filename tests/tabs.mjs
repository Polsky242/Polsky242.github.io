import { env, player, sleep, gem } from './env.mjs';
const e = await env(); const ok = (c, t) => console.log(c ? '  ок  ' : ' СБОЙ ', t);
const get = (p, f) => p.evaluate(`(async () => { const { session: s } = await import('/js/session.js'); return (${f})(s); })()`);
const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await sleep(150); } return false; };
const host = await player({ name: 'вкладка 1' });
const KEY = 'proba-' + 'z'.repeat(24);
await host.goto(e.url); await host.click('text=Создать комнату'); await host.fill('#my-name', 'Глеб'); await host.fill('#gemini-key', KEY); await host.click('text=Открыть комнату'); await host.waitForSelector('text=За столом'); const link = await host.inputValue('.copy input');
// перезагрузка комнаты, в которой ещё нет героев
await sleep(1700); await host.reload(); ok(await until(() => host.$('text=Вернуться за стол')), 'после перезагрузки пустой комнаты можно вернуться'); await host.screenshot({ path: 'out/b1.png' }); await host.click('text=Вернуться за стол'); ok(await until(() => get(host, 's => s.net === "ready" && s.s.phase === "lobby"'), 25000), 'комната открылась снова'); ok(await host.inputValue('.copy input') === link, 'ссылка та же');
// вторая и третья вкладки того же браузера
const ctx = host.context(), add = async n => { const p = await ctx.newPage(); p.errors = []; p.on('pageerror', x => { p.errors.push(x.message); console.log(n, 'ОШИБКА', x.message); });
  await p.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { const x = new AudioContext(), d = x.createMediaStreamDestination(); await x.resume(); window.__talk = async () => {}; return d.stream; }; }); return p; };
const t2 = await add('вкладка 2'), t3 = await add('вкладка 3');
for (const [p, n] of [[t2, 'Оля'], [t3, 'Дима']]) { await p.goto(link); ok(await until(() => p.$('#guest-name')), n + ': своя же ссылка в новой вкладке открывает вход гостя'); await p.fill('#guest-name', n); await p.click('text=Войти'); await p.waitForSelector('text=За столом', { timeout: 15000 }); }
ok(await until(() => get(host, 's => Object.keys(s.s.players).length === 3')), 'три вкладки, три разных игрока'); ok(await get(host, 's => s.s.players[s.me.pid].name === "Глеб"'), 'хозяин остался собой');
await t2.reload(); await until(() => t2.$('#guest-name')); await t2.fill('#guest-name', 'Оля'); await t2.click('text=Войти'); await t2.waitForSelector('text=За столом', { timeout: 15000 }); await sleep(800); ok(await get(host, 's => Object.keys(s.s.players).length === 3'), 'вкладка после перезагрузки осталась тем же игроком');
const other = await add('вкладка 4'); await other.goto(e.url); await sleep(500); ok(await other.$('.save'), 'партия видна на главной в соседней вкладке'); await other.click('.save'); ok(await until(() => other.$('text=уже открыта в другой вкладке'), 4000), 'вторая вкладка не отбирает комнату'); await other.close();
// игра началась без третьего героя, он создаёт его потом
await host.bringToFront(); await host.click('text=Создать героя'); await host.fill('#hero-name', 'Торин'); await host.click('.build-side .btn.main'); await t2.bringToFront(); await t2.click('text=Создать героя'); await t2.fill('#hero-name', 'Торин'); await t2.click('.build-side .btn.main'); await sleep(500);
console.log('имена', JSON.stringify(await get(host, 's => Object.values(s.s.heroes).map(h => h.name)'))); ok(await get(host, 's => new Set(Object.values(s.s.heroes).map(h => h.name)).size === 2'), 'одинаковые имена разведены');
await host.bringToFront(); ok(!!(await host.$('text=Ещё создают героев: Дима')), 'видно, кого ждём'); await t3.close(); await until(() => get(host, 's => Object.values(s.s.players).filter(p => p.online).length === 2'), 25000);
let S; gem.script = async (t, s) => { S = s; await s.speak('Дверь открыта.', 300); s.done(); }; await host.click('text=Начать игру'); await until(() => S);
const t5 = await add('вкладка 5'); await t5.goto(link); await until(() => t5.$('#guest-name')); await t5.fill('#guest-name', 'Дима'); await t5.click('text=Войти'); ok(await until(() => t5.$('text=Игра уже идёт')), 'опоздавший видит, что делать'); await sleep(900); await t5.screenshot({ path: 'out/b2.png' });
await t5.click('.sheet .btn:has-text("Создать героя")'); await t5.fill('#hero-name', 'Гром'); await t5.click('.classes .pick:has-text("Плут")'); await t5.click('.build-side .btn.main'); ok(await until(() => t5.$('.sheet h2:has-text("Гром")')), 'герой создан посреди игры');
const n = gem.log.length; await get(host, 's => s.hearing.final(s.me.pid, "Мастер, кто это пришёл?")'); ok(await until(() => gem.log.slice(n).some(x => x[0] === 'live<-' && x[1].includes('присоединился новый герой') && x[1].includes('Гром'))), 'мастер узнал о новом герое');
// Оля пересела на другое устройство
const phone = await player({ name: 'телефон', mobile: true, size: { width: 390, height: 844 } }); await t2.close(); await until(() => get(host, 's => Object.values(s.s.players).filter(p => !p.online).length >= 1'), 25000);
await phone.goto(link); await phone.fill('#guest-name', 'Оля'); await phone.click('text=Войти'); const full = await until(() => phone.$('text=Забрать своего героя'), 9000); if (!full) console.log(await get(phone, 's => s.net'), await get(host, 's => JSON.stringify(Object.values(s.s.players))')); ok(full, 'с нового устройства можно забрать героя'); await phone.screenshot({ path: 'out/b3.png', fullPage: true });
await phone.click('.sheet .pick'); ok(await until(() => get(phone, 's => !!s.hero')), 'герой перешёл к новому устройству'); console.log('игроки', await get(host, 's => JSON.stringify(Object.values(s.s.players).map(p => [p.name, p.online, s.s.heroes[p.pid]?.name]))'));
// несколько врагов за один вызов
const pilot = setInterval(async () => { for (const p of [host, t5, phone]) try { if (await p.$('.roll-die')) await p.click('.roll-die', { timeout: 400 }); } catch {} }, 250);
let r = (await S.call('start_fight', { enemies: [{ name: 'Скелет', count: 3 }] })).response; console.log(JSON.stringify(r));
for (let i = 0; i < 6 && r.чей_ход !== 'враг'; i++) r = (await S.call('next_turn', {})).response; const row = r.ходят_подряд || [r.ходит]; const a = (await S.call('enemy_attack', { attacks: row.map(x => ({ enemy: x, hero: 'Гром' })) })).response; console.log(row.length, JSON.stringify(a)); ok(a.удары.length === row.length && a.дальше.чей_ход === 'герой', 'враги ударили подряд, ход у героя'); clearInterval(pilot);
// журнал связи
const log = await host.evaluate(async () => (await import('/js/trace.js')).traceText()); ok(!log.includes(KEY) && !log.includes('proba-'), 'ключа в журнале нет'); ok(!/кто это пришёл|Дверь открыта/.test(log), 'разговоров в журнале нет'); console.log(log.split('\n').slice(0, 14).join('\n'));
await host.bringToFront(); await host.click('[aria-label="Меню"]'); await host.click('summary:has-text("Журнал связи")'); await host.click('text=Скопировать журнал'); ok(await until(() => host.$('text=Журнал связи скопирован')), 'журнал копируется'); await host.screenshot({ path: 'out/b4.png' });
console.log('ошибок', host.errors.length + t5.errors.length + phone.errors.length); e.stop();
