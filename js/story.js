// Своя история: читаем txt, md, docx или pdf и режем на части, которые мастер открывает по ходу игры.

const PART = 2400, MAX_PARTS = 80;

export async function readStory(file) {
  const ext = file.name.toLowerCase().split('.').pop();
  let text;
  if (ext === 'pdf') text = await readPdf(file);
  else if (ext === 'docx') text = await readDocx(file);
  else if (['txt', 'md', 'markdown', 'text'].includes(ext)) text = await readText(file);
  else throw new Error('Подойдёт файл txt, md, docx или pdf.');
  return toStory(text, file.name.replace(/\.[^.]+$/, ''));
}
async function readText(file) {
  const buf = await file.arrayBuffer(), utf = new TextDecoder('utf-8').decode(buf);
  return utf.includes('\uFFFD') ? new TextDecoder('windows-1251').decode(buf) : utf;
}
async function readPdf(file) {
  const pdf = await import('./vendor/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise, out = [];
  for (let i = 1; i <= Math.min(doc.numPages, 150); i++) {
    const { items } = await (await doc.getPage(i)).getTextContent();
    let y = null, line = '', page = [];
    for (const t of items) { const ny = Math.round(t.transform[5]); if (y !== null && Math.abs(ny - y) > 3) { page.push(line); line = ''; } line += t.str; if (t.hasEOL) { page.push(line); line = ''; y = null; } else y = ny; }
    page.push(line); out.push(page.filter(Boolean).join('\n'));
  }
  const text = out.join('\n\n');
  if (text.replace(/\s/g, '').length < 200) throw new Error('В этом PDF нет текста, только картинки. Нужен файл, где текст можно выделить.');
  return text;
}
/** docx это zip: находим word/document.xml и распаковываем средствами браузера. */
async function readDocx(file) {
  const b = new Uint8Array(await file.arrayBuffer()), v = new DataView(b.buffer), td = new TextDecoder();
  let end = b.length - 22; while (end > 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  let p = v.getUint32(end + 16, true); const count = v.getUint16(end + 10, true);
  for (let i = 0; i < count; i++) {
    const nameLen = v.getUint16(p + 28, true), name = td.decode(b.subarray(p + 46, p + 46 + nameLen));
    if (name === 'word/document.xml') {
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), at = v.getUint32(p + 42, true), from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.slice(from, from + size);
      const xml = method === 0 ? td.decode(raw) : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      return [...doc.getElementsByTagName('w:p')].map(par => { const t = [...par.getElementsByTagName('w:t')].map(x => x.textContent).join(''), st = par.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') || ''; return /heading|заголов|^[1-6]$/i.test(st) && t ? '# ' + t : t; }).join('\n');
    }
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  throw new Error('Не получилось прочитать этот docx.');
}

const isTitle = l => /^#{1,4}\s+\S/.test(l) || (l.length > 3 && l.length < 70 && (/^(глава|часть|сцена|акт|комната|локация|chapter|part|scene|act|area|room)\s*[\dIVX№:.]/i.test(l) || /^\d{1,2}[.)]\s+[A-ZА-ЯЁ]/.test(l) || (/^[^a-zа-яё]+$/.test(l) && /[A-ZА-ЯЁ]{4}/.test(l))));

export function toStory(raw, name) {
  const text = String(raw).replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length < 120) throw new Error('Текста слишком мало. Мастеру нужна хотя бы завязка, цель и пара мест.');
  const blocks = []; let cur = { title: '', body: '' };
  for (const line of text.split('\n').map(l => l.trim())) {
    if (isTitle(line)) { if (cur.body.trim()) blocks.push(cur); cur = { title: line.replace(/^#+\s*/, '').slice(0, 70), body: '' }; } else cur.body += line + '\n';
  }
  if (cur.body.trim() || cur.title) blocks.push(cur);
  const size = Math.max(PART, Math.ceil(text.length / MAX_PARTS * 1.25)), parts = [];
  for (const b of blocks) {
    let rest = b.body.trim();
    const last = parts.at(-1);
    if (last && rest.length < 500 && last.text.length + rest.length < size) { last.text += `\n${b.title ? b.title + '. ' : ''}${rest}`; continue; }   // мелкие разделы склеиваем
    for (let n = 1; rest || n === 1; n++) {
      let cut = rest.length <= size ? rest.length : Math.max(rest.lastIndexOf('\n', size), rest.lastIndexOf('. ', size) + 1);
      if (cut < size * 0.4) cut = Math.min(size, rest.length);
      const piece = rest.slice(0, cut).trim(); rest = rest.slice(cut).trim();
      parts.push({ title: (b.title || piece.split(/[.!?\n]/)[0]).slice(0, 60) + (n > 1 ? `, продолжение ${n}` : ''), text: piece });
      if (!rest) break;
    }
  }
  const chapters = parts.slice(0, MAX_PARTS + 20).map((p, i) => ({ id: `part${i + 1}`, title: p.title || `Часть ${i + 1}`, brief: short(p.text.replace(/\s+/g, ' ')), text: p.text }));
  return { id: 'custom', custom: true, title: (name || chapters[0].title).replace(/[_-]+/g, ' ').slice(0, 60), cover: 'tavern', hours: '', mood: 'Своя история', chapters, vocab: names(text) };
}
const short = t => (t.length <= 110 ? t : t.slice(0, 110).replace(/[\s,;:.]+\S*$/, '') + '…');
/** Частые имена собственные: подсказка для распознавания речи. */
function names(text) {
  const count = new Map();
  for (const m of text.matchAll(/(?<=[а-яёa-z,;] )([А-ЯЁA-Z][а-яёa-z]{3,}(?: [А-ЯЁA-Z][а-яёa-z]{2,})?)/g)) count.set(m[1], (count.get(m[1]) || 0) + 1);
  return [...count].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 50).map(([w]) => w);
}
