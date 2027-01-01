import assert from 'node:assert/strict';
import { env, player, sleep, gem, tone } from './env.mjs';
const e = await env();
// Глеб говорит на 14-й секунде, Оля на 20-й, Дима молчит
const host = await player({ name: 'Глеб' });
const g1 = await player({ name: 'Оля', });
const g2 = await player({ name: 'Дима', mobile: true, size: { width: 390, height: 844 } });
const st = p => p.evaluate(async () => { const { session: s } = await import('/js/session.js'); return { net: s.net, phase: s.s?.phase, heroes: Object.values(s.s?.heroes || {}).map(h => h.name), nodes: [...s.sound.nodes.keys()].length, kinds: [...s.sound.nodes.values()].map(n => n.kind || 'me'), speech: (s.s?.speech || []).map(x => x.text.slice(0, 60)), log: (s.s?.log || []).map(x => x.text), cap: s.caption?.text?.slice(0, 40), gm: s.s?.gm?.state, calls: [...(s.link?.calls.keys() || [])].length }; });
await host.goto(e.url); await host.click('text=Создать комнату'); await host.fill('#gemini-key', 'test-not-a-key'); await host.fill('#my-name', 'Глеб');
await host.click('text=Открыть комнату'); await host.waitForSelector('text=За столом'); const link = await host.inputValue('.copy input'); console.log('ссылка', link);
const build = async (p, name, cls, race) => { await p.click('text=Создать героя'); await p.fill('#hero-name', name); if (race) await p.click(`.races .pick:has-text("${race}")`); await p.click(`.classes .pick:has-text("${cls}")`); await p.click('.build-side .btn.main'); };
for (const [p, n] of [[g1, 'Оля'], [g2, 'Дима']]) { await p.goto(link); await p.fill('#guest-name', n); await p.click('text=Войти'); await p.waitForSelector('text=За столом', { timeout: 15000 }); }
await build(host, 'Торин', 'Воин', 'Дворф'); await build(g1, 'Эльза', 'Волшебник', 'Эльф'); await build(g2, 'Гром', 'Плут', 'Полурослик');
await sleep(1500); await host.screenshot({ path: 'out/l1.png' }); await g2.screenshot({ path: 'out/l2.png' });
gem.hearing = ['Слушай, давай осторожно', 'Мастер, я простукиваю пол древком копья'];
let n = 0; gem.script = async (t, S) => { n++; if (n === 1) { await S.speak('Путники стоят у чёрного проёма. Каменный коридор уходит вниз, пахнет сырой глиной.', 1500); S.done(); } else if (t.includes('простукиваю')) { await S.speak('Бросай!', 400); S.done(); const r = await S.call('ask_check', { hero: 'Торин', stat: 'Мудрость', difficulty: 12, reason: 'простукать пол' }); await S.speak(r.response.итог === 'УСПЕХ' ? 'Глухой стук. Под плитой пусто.' : 'Пол молчит.', 900); S.done(); const r2 = await S.call('start_fight', { enemies: [{ name: 'Скелет', count: 2 }] }); console.log('порядок', JSON.stringify(r2.response)); } };
await host.click('text=Начать игру'); await sleep(3500);
for (const p of [host, g1, g2]) console.log(JSON.stringify(await st(p)));
await g1.talk(1400); await sleep(1800); const t0 = Date.now(); await host.talk(1500); console.log('замолчал'); const t1 = Date.now(); while (!gem.log.some(x => x[0] === 'live<-' && x[1].includes('простукиваю'))) { if (Date.now() - t1 > 15000) break; await sleep(20); } console.log('до мастера дошло через', Date.now() - t1, 'мс после конца фразы');
await host.waitForSelector('.roll-die', { timeout: 30000 }); await g1.screenshot({ path: 'out/t1.png' }); await host.screenshot({ path: 'out/t0.png' });
await host.click('.roll-die'); await sleep(1000); await g1.screenshot({ path: 'out/t2.png' }); await sleep(1600);
if (await host.$('text=Оставить')) { await host.screenshot({ path: 'out/t3.png' }); await host.click('text=Оставить'); }
console.log(gem.log.filter(x => x[0] !== 'ears').map(x => x[0] + ' ' + (typeof x[1] === 'string' ? x[1] : JSON.stringify(x[1]))).join('\n---\n'));
await sleep(2500); for (const p of [host, g1, g2]) await p.waitForSelector('.roll-die', { timeout: 8000 }); await g2.screenshot({ path: 'out/t4.png' });
for (const p of [host, g1, g2]) await p.click('.roll-die'); await sleep(5200); await host.screenshot({ path: 'out/t5.png' }); await g2.screenshot({ path: 'out/t6.png', fullPage: true });
for (const p of [host, g1, g2]) console.log(JSON.stringify(await st(p)));
console.log('ошибок', host.errors.length + g1.errors.length + g2.errors.length);
e.stop();
