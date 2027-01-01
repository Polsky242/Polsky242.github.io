import { spawn } from 'node:child_process'; import { env, player, sleep } from './env.mjs';
const e = await env(), ok = (c, t) => console.log(c ? '  ок  ' : ' СБОЙ ', t);
const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await sleep(150); } return false; };
let out = ''; const run = () => { const p = spawn('./out/relay', [], { env: { ...process.env, FORTUNNELS: new URL('./fakefort.mjs', import.meta.url).pathname, DND_SITE: e.url, DND_NO_BROWSER: '1' } }); p.stdout.on('data', d => { out += d; }); return p; };
let r = run(); ok(await until(() => /#relay=\S+/.test(out)), 'программа выдала адрес'); console.log(out); ok(/проверка прошла/.test(out), 'сама проверила путь');
const host = await player({ name: 'хозяин' }), g = await player({ name: 'гость', mobile: true, size: { width: 390, height: 844 } }), g2 = await player({ name: 'гость2' });
for (const p of [g, g2]) await p.addInitScript(() => { const P = RTCPeerConnection; window.RTCPeerConnection = class extends P { constructor(c) { super({ ...c, iceTransportPolicy: 'relay' }); } }; }); // друзья видны только через туннель, хозяин обычный
await host.goto(out.match(/http\S+#relay=\S+/)[0]); ok(await until(() => host.$('text=Пересылка включена')), 'сайт принял настройки'); ok(!host.url().includes('relay'), 'адрес очищен');
await host.click('text=Создать комнату'); await host.click('.pick:has-text("Кто-то из нас")'); await host.fill('#my-name', 'Глеб'); await host.click('text=Открыть комнату'); await host.waitForSelector('text=За столом');
const link = await host.inputValue('.copy input'); console.log('ссылка', link.length);
for (const [p, n] of [[g, 'Оля'], [g2, 'Дима']]) { await p.goto(link); await p.fill('#guest-name', n); await p.click('text=Войти'); ok(await until(() => p.$('text=За столом'), 25000), n + ' вошёл'); }
const calls = p => p.evaluate(async () => { const { session: s } = await import('/js/session.js'); return [...s.link.calls.values()].map(c => c.ice); });
ok(await until(async () => { for (const p of [host, g, g2]) { const l = await calls(p); if (l.length !== 2 || !l.every(x => /connected|completed/.test(x))) return false; } return true; }, 40000), 'все слышат друг друга');
const bytes = async () => { let n = 0; for (const p of [host, g, g2]) n += await p.evaluate(async () => { const { session: s } = await import('/js/session.js'); let n = 0; for (const c of s.link.calls.values()) for (const r of (await c.call.peerConnection.getStats()).values()) if (r.type === 'transport') n += r.bytesSent; return n; }); return n; };
let a = await bytes(); await sleep(8000); let b = await bytes(); console.log('тишина, кбит/с на все потоки', ((b - a) * 8 / 8000).toFixed(0)); g.talk(8000); a = await bytes(); await sleep(8000); b = await bytes(); console.log('один говорит, кбит/с', ((b - a) * 8 / 8000).toFixed(0));
const lvl = await until(async () => { g.talk(1500); await sleep(500); return host.evaluate(async () => { const { session: s } = await import('/js/session.js'); return Object.keys(s.s.players).some(p => p !== s.me.pid && s.levelOf(p) > 0.1); }); }); ok(lvl, 'хозяин слышит голос друга');
out = ''; r.kill('SIGINT'); await sleep(5500); r = run(); await until(() => /#relay=\S+/.test(out));
const tab = await host.context().newPage(); await tab.goto(out.match(/http\S+#relay=\S+/)[0]); ok(await until(async () => (await host.inputValue('.copy input')) !== link), 'после перезапуска ссылка в открытой комнате обновилась');
const l2 = await host.inputValue('.copy input'); for (const [p, n] of [[g, 'Оля']]) { await p.goto('about:blank'); await p.goto(l2); await p.fill('#guest-name', n); await p.click('text=Войти'); ok(await until(() => p.$('text=За столом'), 25000), n + ' вернулась по новой ссылке'); }
r.kill('SIGINT'); await sleep(5500); await tab.close(); await host.reload(); await host.click('text=Вернуться за стол'); ok(await until(() => host.$('text=Пересылка больше не отвечает'), 20000), 'мёртвые настройки убраны'); ok((await host.inputValue('.copy input')).length < 60, 'ссылка снова короткая');
await host.click('text=Друг не может войти?'); await sleep(400); await host.screenshot({ path: 'out/s1.png' });
console.log('ошибок', host.errors.length + g.errors.length + g2.errors.length); e.stop();
