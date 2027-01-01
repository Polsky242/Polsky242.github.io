import tomb from '../js/adventures/tomb.js';
import olms from '../js/adventures/olms.js';
import manor from '../js/adventures/manor.js';
import { parseDice } from '../js/rules.js';
const scenes = new Set();
for (const a of [tomb, olms, manor]) {
  const ids = a.chapters.map(c => c.id); scenes.add(a.cover); let w = 0;
  for (const c of a.chapters) {
    scenes.add(c.scene); w = Math.max(w, c.text.length);
    for (const m of c.text.matchAll(/\(([a-z_]+)\)/g)) if (!ids.includes(m[1]) && !['rest'].includes(m[1])) console.log('!! ссылка', a.id, c.id, m[1]);
    for (const f of c.foes || []) if (!parseDice(f.damage)?.n) console.log('!! урон', f);
    if (!/ДАЛЬШЕ/.test(c.text)) console.log('нет ДАЛЬШЕ', c.id);
  }
  const linked = new Set(a.chapters.flatMap(c => [...c.text.matchAll(/\(([a-z_]+)\)/g)].map(m => m[1])));
  console.log(a.id, ids.length, 'мест, макс. длина', w, 'недостижимы:', ids.slice(1).filter(i => !linked.has(i)), 'тире:', (JSON.stringify(a).match(/—/g) || []).length);
}
console.log([...scenes].join(' '), scenes.size);
