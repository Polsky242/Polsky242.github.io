import assert from 'node:assert/strict';
import { env, player, sleep, gem } from './env.mjs';
const e = await env(); const ok = (c, t) => console.log(c ? '  ок  ' : ' СБОЙ ', t);
const host = await player({ name: 'хозяин' }), g1 = await player({ name: 'гость' });
const get = (p, f) => p.evaluate(`(async () => { const { session: s } = await import('/js/session.js'); return (${f})(s); })()`);
const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await sleep(150); } return false; };
const live = () => gem.sessions.filter(x => x.kind === 'live' && x.ws.readyState === 1).at(-1);
// плохой ключ и чужая страна
await host.goto(e.url); await host.click('text=Создать комнату'); await host.fill('#my-name', 'Глеб'); await host.fill('#gemini-key', 'x');
gem.badKey = 'User location is not supported for the API use.'; await host.click('text=Проверить ключ'); await sleep(500); ok(await host.$('text=не обслуживает страну'), 'понятная ошибка про страну');
gem.badKey = 'API key not valid. Please pass a valid API key.'; await host.click('text=Открыть комнату'); await sleep(800); ok(await host.$('text=Ключ пока не работает'), 'с плохим ключом комната не открывается'); await host.screenshot({ path: 'out/h1.png' });
gem.badKey = false; await host.click('text=Открыть комнату'); await host.waitForSelector('text=За столом'); const link = await host.inputValue('.copy input');
await g1.goto(link); await g1.fill('#guest-name', 'Оля'); await g1.click('text=Войти'); await g1.waitForSelector('text=За столом');
for (const [p, n, c] of [[host, 'Торин', 'Воин'], [g1, 'Эльза', 'Волшебник']]) { await p.click('text=Создать героя'); await p.fill('#hero-name', n); await p.click(`.classes .pick:has-text("${c}")`); await p.click('.build-side .btn.main'); }
gem.script = async (t, S) => { if (t.includes('Игра начинается')) { await S.speak('Начали. '.repeat(30), 9000); S.done(); } else if (t.includes('Партия продолжается')) { await S.speak('С возвращением.', 500); S.done(); } else if (t.includes('обращается')) { await S.speak('Слышу тебя.', 500); S.done(); } };
await host.click('text=Начать игру'); await until(() => get(host, 's => s.s.gm?.state === "speaking"')); ok(true, 'мастер говорит');
// перебили мастера
gem.hearing = ['Мастер, стой, у меня вопрос!']; await host.talk(1200); ok(await until(() => gem.log.some(x => x[1]?.includes?.('стой, у меня')), 6000), 'реплика дошла, пока мастер говорил');
ok(await until(() => get(host, 's => s.s.speech.some(l => l.who === "master" && l.text.endsWith("…"))')), 'речь мастера оборвана на полуслове'); await sleep(900);
// пауза внутри фразы склеивается
gem.hearing = ['Мастер, я беру факел', 'и подношу его к щели.']; const n0 = gem.log.length; await g1.talk(900); await sleep(780); await g1.talk(800); await until(() => gem.log.slice(n0).some(x => x[0] === 'live<-'), 6000); await sleep(600);
ok(gem.log.slice(n0).some(x => x[1]?.includes?.('я беру факел и подношу')), 'фраза с паузой собрана в одну'); 
// разговор между собой мастера не будит
gem.hearing = ['Давай спросим у мастера потом']; const n1 = gem.log.length; await g1.talk(1000); await sleep(2500); ok(!gem.log.slice(n1).some(x => x[0] === 'live<-'), 'разговор между собой мастера не будит');
// Google закрывает соединение: goAway, потом обрыв, потом лимит
let S = live(); const h0 = S.id; S.send({ goAway: { timeLeft: '10s' } }); ok(await until(() => live() && live().id !== h0), 'после goAway новое соединение'); ok(live().setup.sessionResumption.handle === 'h' + h0, 'беседа продолжена по ключу возобновления');
S = live(); S.ws.close(1011, 'Internal error'); ok(await until(() => live() && live().id !== S.id), 'после обрыва переподключился');
gem.dropSetup = s => (s.kind === 'live' && !gem.ok ? [1011, 'You exceeded your current quota, please check your plan'] : null); S = live(); S.ws.close(1011, 'quota exceeded'); ok(await until(() => get(host, 's => s.s.gm?.state === "limit"')), 'лимит показан'); await host.screenshot({ path: 'out/h2.png' }); gem.ok = true;
await get(host, 's => s.retryMaster()'); ok(await until(() => get(host, 's => s.s.gm?.state === "listening"')), 'мастер вернулся после лимита');
// гость перезагрузил страницу
await g1.reload(); await g1.fill('#guest-name', 'Оля'); await g1.click('text=Войти'); ok(await until(() => get(g1, 's => s.hero?.name === "Эльза" && s.s.phase === "game"')), 'гость вернулся к своему герою'); ok(await until(() => get(g1, 's => s.s.speech.length > 1')), 'рассказ у гостя восстановлен');
// хозяин перезагрузил страницу
await sleep(1800); await host.reload(); await sleep(700); ok(await host.$('.save'), 'партия есть на главной'); await host.screenshot({ path: 'out/h3.png' }); await host.click('.save'); ok(await until(() => get(host, 's => s.net === "ready" && s.s.phase === "game"'), 25000), 'комната поднялась с тем же адресом'); ok((await host.evaluate(() => location.hash)) === '#' + link.split('#')[1], 'ссылка прежняя');
ok(await until(() => get(g1, 's => s.net === "ready"'), 30000), 'гость переподключился сам'); ok(await until(() => get(g1, 's => [...s.sound.nodes.values()].some(n => n.kind === "voice") && [...s.sound.nodes.values()].some(n => n.kind === "master")'), 20000), 'голоса снова соединены');
ok(gem.log.some(x => x[1]?.includes?.('Партия продолжается')), 'мастер получил пересказ');
gem.hearing = ['Мастер, ты меня слышишь?']; const n2 = gem.log.length; await g1.talk(1100); ok(await until(() => gem.log.slice(n2).some(x => x[1]?.includes?.('Эльза') && x[1].includes('слышишь')), 8000), 'после перезагрузки мастер слышит гостя');
// распознавание Google сломалось: запасной путь
gem.dropSetup = s => (s.kind === 'ears' ? [1008, 'models/gemini-transcribe-live-1 is not found'] : null); gem.sessions.filter(x => x.kind === 'ears').forEach(x => x.ws.close(1011, 'bye')); gem.hearing = []; await host.talk(900); await sleep(900); await host.talk(900); await sleep(900); await host.talk(900); ok(await until(() => get(host, 's => s.s.ears === "browser"'), 8000), 'переход на распознавание браузером'); ok(await until(() => get(g1, 's => s.s.ears === "browser" && !!s.ears')), 'браузер гостя включил распознавание');
const n3 = gem.log.length; await get(g1, 's => s.act("stt", { text: "Мастер, проверка запасного слуха." })'); ok(await until(() => gem.log.slice(n3).some(x => x[1]?.includes?.('запасного слуха')), 6000), 'реплика через запасной слух дошла');
console.log('ошибок', host.errors.length + g1.errors.length); e.stop();
