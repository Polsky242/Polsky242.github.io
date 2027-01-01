import { env, player, sleep, gem } from './env.mjs';
const e = await env(); const ok = (c, t) => console.log(c ? '  ок  ' : ' СБОЙ ', t); const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await sleep(60); } return false; };
const h = await player({ name: 'хозяин' }), g = await player({ name: 'гость', mobile: true, size: { width: 390, height: 844 } });
await h.goto(e.url); await h.click('text=Создать комнату'); await h.fill('#my-name', 'Глеб'); await h.fill('#gemini-key', 'x'); await h.click('text=Открыть комнату'); await h.waitForSelector('#mic-pick'); const link = await h.inputValue('.copy input');
await g.goto(link); await g.fill('#guest-name', 'Оля'); await g.click('text=Войти'); await g.waitForSelector('#mic-pick');
for (const [p, n] of [[h, 'Торин'], [g, 'Эльза']]) { await p.click('text=Создать героя'); await p.fill('#hero-name', n); await p.click('.build-side .btn.main'); } await sleep(500);
gem.script = async (t, S) => { await S.speak('Слышу тебя.', 300); S.done(); }; await h.click('text=Начать игру'); await sleep(2500);
const has = (p, t) => until(() => p.$(`.chain:has-text("${t}")`));
for (const [p, n] of [[h, 'хозяин'], [g, 'гость']]) {
  gem.hearing = ['Мастер, привет.']; const q = p.talk(1300); ok(await has(p, 'Слышу голос'), n + ': голос пойман'); await q; ok(await has(p, 'на распознавание'), n + ': отправлено'); ok(await has(p, 'получил твои слова'), n + ': мастер позван'); await p.screenshot({ path: `out/q-${n}.png` }); await sleep(1200);
  gem.hearing = ['Просто болтаем.']; await p.talk(1100); ok(await has(p, 'начни со слова'), n + ': нет слова «Мастер»'); await sleep(800);
  gem.hearing = []; await p.talk(1300); ok(await has(p, 'текст не вернулся'), n + ': Google молчит'); await p.screenshot({ path: `out/w-${n}.png`, fullPage: true }); await sleep(600);
}
await g.click('[aria-label="Выключить микрофон"]'); ok(await has(g, 'выключен кнопкой'), 'микрофон выключен'); await sleep(200); console.log('ширина', await g.evaluate(() => document.documentElement.scrollWidth)); console.log('ошибок', h.errors.length + g.errors.length); e.stop();
