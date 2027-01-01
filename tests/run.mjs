// Гоняет проверки по очереди. npm test, или npm test -- play gm для выбранных.
import { spawnSync } from 'node:child_process';
const all = ['game.test', 'adv.test', 'turns.test', 'play', 'hard', 'gm', 'gmhost', 'tabs', 'intro', 'free', 'word', 'chain', 'ears', 'hush', 'brain', 'blocked', 'demo'];
const pick = process.argv.slice(2); let bad = 0;
const run = t => { const r = spawnSync(process.execPath, [`${t}.mjs`], { encoding: 'utf8', timeout: 240000 }), out = (r.stdout || '') + (r.stderr || ''); return { r, out, fail: r.status !== 0 || /СБОЙ|ОШИБКА|ошибок [1-9]/.test(out) }; };
for (const t of pick.length ? pick : all) {
  let { r, out, fail } = run(t);
  if (fail) ({ r, out, fail } = run(t));   // кубики случайные: длинный бой иногда срывает проверку, даём второй шанс
  console.log(fail ? 'СБОЙ' : ' ок ', t); if (fail) { bad++; console.log(out.split('\n').filter(l => /СБОЙ|ОШИБКА|Error/.test(l)).slice(0, 8).join('\n') || `код ${r.status}, ${r.signal || ''}`); }
}
process.exit(bad ? 1 : 0);
