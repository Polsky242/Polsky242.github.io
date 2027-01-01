import { env, player, sleep, gem } from './env.mjs';
const e = await env(), ok = (c, t) => console.log(c ? '  ок  ' : ' СБОЙ ', t);
const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await sleep(150); } return false; };
const p = await player({ name: 'хозяин' }); await p.goto(e.url);
const r = await p.evaluate(async () => {
  const { Game, newState } = await import('/js/game.js'), { AiMaster } = await import('/js/master.js'), { ADVENTURES } = await import('/js/adventures/index.js'), { buildHero } = await import('/js/rules.js'); const out = [];
  for (const story of ADVENTURES) {
    const g = new Game(newState({ room: 'abcdefg', adventure: { id: story.id, title: story.title, cover: story.cover }, master: { kind: 'ai' } }), { story, onChange() {} });
    g.join({ pid: 'a', name: 'Глеб', host: true }); g.s.heroes.a = { pid: 'a', name: 'Торин', hp: 10, maxHp: 10, stats: { str: 1, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, weapons: [], abilities: [], items: [], gold: 0, trait: '', traitText: '', raceName: '', clsName: '' }; g.start?.();
    const m = Object.create(AiMaster.prototype); Object.assign(m, { game: g, story, settings: { tone: 'show' } });
    const was = !!g.s.intro, a = await m.run({ name: 'go_off_story', args: { place: 'Горящая таверна', scene: 'tavern', story: 'сожгли таверну и стали разбойниками' } }), pr = m.prompt(), b = g.brief();
    g.start?.(); const kept = g.s.intro === null && !g.s.chapter && !!g.s.off; const back = g.openChapter(story.chapters[0].id);
    out.push({ id: story.id, was: was && kept, a, intro: g.s.intro, off: /сожгли таверну/.test(pr), free: /Никогда не отказывай/.test(pr), old: /верни их событием/.test(pr), b, back: !!back.место, offAfter: g.s.off, und: (pr.match(/.{30}(undefined|null).{20}/) || [''])[0], len: pr.length });
  } return out; });
for (const x of r) ok(x.was && !x.intro && x.off && x.free && !x.old && x.back && !x.offAfter && !x.und, `${x.id}: из пролога ушли, вернуться можно, промпт ${x.len}`); console.log(r[0].b, r.map(({ id, was, intro, off, free, old, back, offAfter, und }) => ({ id, was, intro, off, free, old, back, offAfter, und })));
console.log('ошибок', p.errors.length); e.stop();
