import { env, player, sleep } from './env.mjs';
const e = await env(); const p = await player({ name: 'телефон', mobile: true, size: { width: 390, height: 844 } });
await p.goto(e.url); await sleep(1200); await p.screenshot({ path: 'out/m1.png', fullPage: true }); await p.click('text=Создать комнату'); await sleep(700); await p.screenshot({ path: 'out/m2.png', fullPage: true });
await p.click('.pick:has-text("Кто-то из нас")'); await p.fill('#my-name', 'Глеб'); await p.click('text=Открыть комнату'); await p.waitForSelector('text=За столом'); await sleep(500); await p.screenshot({ path: 'out/m3.png', fullPage: true });
for (const w of [360, 390, 768, 1024]) { await p.setViewportSize({ width: w, height: 800 }); await sleep(150); console.log(w, await p.evaluate(() => document.documentElement.scrollWidth)); }
const q = await player({ name: 'гость', mobile: true, size: { width: 390, height: 844 } }); await q.goto(await p.inputValue('.copy input')); await sleep(900); await q.screenshot({ path: 'out/m4.png' });
await q.fill('#guest-name', 'Оля'); await q.click('text=Войти'); await q.waitForSelector('text=За столом'); await q.click('text=Создать героя'); await sleep(300); for (const w of [360, 390]) { await q.setViewportSize({ width: w, height: 800 }); await sleep(150); console.log('конструктор', w, await q.evaluate(() => document.documentElement.scrollWidth)); } await q.screenshot({ path: 'out/m5.png', fullPage: true });
e.stop();
