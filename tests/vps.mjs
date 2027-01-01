import fs from 'node:fs'; import { env, player } from './env.mjs';
const e = await env(), p = await player({ name: 'х' }); await p.goto(e.url);
console.log(await p.evaluate(async t => { const m = await import('/js/relay.js'); const r = m.parseRelay(t); return { urls: r?.urls, udp: await m.testRelay({ ...r, urls: [r.urls[0]] }), tcp: await m.testRelay({ ...r, urls: [r.urls[1]] }), bad: await m.testRelay({ ...r, credential: 'x' }) }; }, fs.readFileSync('out/o1', 'utf8'))); e.stop();
