// Всё до начала игры: главная, создание комнаты, вход по ссылке, сбор отряда и финал.
import { html, useEffect, useRef, useState, Scene, CopyLink, RelayBox, Level, Choice, Icon, MicPick, TraceBox, useTone, cx } from './kit.js';
import { Builder } from './builder.js';
import { ADVENTURES, adventureById } from '../adventures/index.js';
import { VOICES, TONES } from '../config.js';
import { checkKey, probeEars } from '../gemini.js';
import { audition } from '../master.js';
import { badBase, transcribe, wav } from '../brain.js';
import { BrainForm } from './brain.js';
import { readStory, toStory } from '../story.js';
import { scene } from '../scenes.js';
import { SEATS } from '../game.js';
import { disk, forgetGame, getBrain, hasBrain, savedGames, session } from '../session.js';

const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 2 ? 'только что' : m < 60 ? `${m} мин назад` : m < 1440 ? `${Math.round(m / 60)} ч назад` : new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }); };

export function Home({ go, room }) {
  useTone('mountains');
  const [games, setGames] = useState(savedGames());
  const [busy, setBusy] = useState(''), back = games.find(g => g.room === room);
  const open = async g => { setBusy(g.room); try { await session.resume(g.room); } catch (e) { session.tell(e.message, 'bad'); } setBusy(''); };
  return html`<main class="home">
    <section class="poster"><${Scene} id="mountains" />
      <div class="poster-text"><h1>ДнД <span class="nb">с ИИ-мастером</span></h1>${back ? html`<p>Партия «${back.title}» сохранена. Вернись за стол, и друзья переподключатся сами.</p><div class="row"><button class="btn main large" disabled=${!!busy} onClick=${() => open(back)}>${busy === back.room ? 'Открываю…' : 'Вернуться за стол'}</button><button class="btn large" onClick=${() => go('setup')}>Создать новую комнату</button></div>`
        : html`<p>Позови друзей по ссылке и играй голосом. Говори, что делает герой, и мастер ответит вслух.</p><button class="btn main large" onClick=${() => go('setup')}>Создать комнату</button>`}</div>
    </section>
    ${games.length > 0 && html`<section class="band"><h2>Продолжить партию</h2><ul class="saves">${games.map(g => html`<li key=${g.room} style=${`--img:url("${scene(g.cover).url}")`}>
      <button class="save" disabled=${!!busy} onClick=${() => open(g)}><b>${g.title}</b><span>${[g.phase === 'end' ? 'Пройдено' : g.phase === 'lobby' ? 'Отряд собирается' : g.place, g.heroes.join(', ')].filter(Boolean).join('. ')}</span><span class="dim">${busy === g.room ? 'Открываю…' : ago(g.t)}</span></button>
      <button class="btn quiet" aria-label=${`Удалить партию «${g.title}»`} onClick=${() => { forgetGame(g.room); setGames(savedGames()); }}><${Icon} name="close" /></button></li>`)}</ul></section>`}
    <section class="band"><h2>Ваншоты</h2>
      <div class="cards">${ADVENTURES.map(a => html`<button class="card" key=${a.id} onClick=${() => go('setup', a.id)}><img src=${scene(a.cover).url} alt="" loading="lazy" /><b>${a.title}</b><span>${a.teaser}</span><span class="dim">${a.mood}. <i class="nb">${a.hours}.</i></span></button>`)}</div>
      <p class="hint">Можно загрузить и свою историю: текст, docx или pdf.</p>
    </section>
    <section class="band how"><h2>Как проходит игра</h2>
      <dl><div><dt>Собираетесь</dt><dd>Отправляешь друзьям ссылку. Регистрация не нужна, хватит браузера и микрофона.</dd></div><div><dt>Создаёте героев</dt><dd>Раса, класс, характеристики, умения и снаряжение.</dd></div><div><dt>Разговариваете</dt><dd>Друг друга слышите всё время. Мастер отвечает на действия и вопросы об игре, а слово «Мастер» его перебивает.</dd></div><div><dt>Бросаете кубики</dt><dd>Мастер просит проверку, ты жмёшь на кубик, и он катится у всех.</dd></div></dl>
    </section>
    <${Credits} />
  </main>`;
}

function Credits() {
  return html`<footer class="credits"><h2>Авторы приключений</h2>
    <ul class="plain">${ADVENTURES.map(a => html`<li key=${a.id}>«${a.title}» по мотивам <a href=${a.credits.url} target="_blank" rel="noopener">${a.credits.original}</a>, автор ${a.credits.by}, лицензия <a href=${a.credits.licenseUrl} target="_blank" rel="noopener">${a.credits.license}</a>. Изменения: ${a.credits.changes}.</li>`)}</ul>
    <p>Правила упрощены на основе <a href="https://www.dndbeyond.com/srd" target="_blank" rel="noopener">SRD 5.1</a> компании Wizards of the Coast, лицензия <a href="https://creativecommons.org/licenses/by/4.0/deed.ru" target="_blank" rel="noopener">CC BY 4.0</a>. Сайт любительский и не связан с Wizards of the Coast.</p></footer>`;
}

export function Setup({ go, pick }) {
  const prefs = disk.get('prefs', {});
  const [id, setId] = useState(pick || prefs.adventure || 'tomb'), [own, setOwn] = useState(() => disk.get('story'));
  const [kind, setKind] = useState(prefs.kind || 'ai'), [voice, setVoice] = useState(prefs.voice || 'Charon'), [tone, setToneId] = useState(prefs.tone || 'show');
  const [name, setName] = useState(session.me.name), [key, setKey] = useState(() => disk.get('key', '')), [check, setCheck] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [demo, setDemo] = useState(null);
  const [brain, setBrainRaw] = useState(() => disk.get('brain') || { kind: 'gemini' }), gem = brain.kind === 'gemini';
  const setBrain = patch => setBrainRaw(b => { const n = { ...b, ...patch }; disk.set('brain', n); setDemo(null); return n; });
  const story = id === 'custom' ? own : adventureById[id];
  useTone(story?.cover || 'tavern');

  const load = async f => { setError(''); try { const s = await (typeof f === 'string' ? toStory(f, 'Своя история') : readStory(f)); setOwn(s); disk.set('story', s); setId('custom'); } catch (e) { setError(e.message || 'Не получилось прочитать файл.'); } };
  useEffect(() => () => session.role || session.sound.voice?.stop(), []);
  const testKey = async () => { setCheck({ wait: true }); const r = await checkKey(key.trim()); setCheck(r); if (r.ok) disk.set('key', key.trim()); return r; };
  const listenOther = async () => {
    const b = getBrain(), no = badBase(b.base) || (!b.model && 'Впиши название модели.') || (b.tts.kind === 'api' && (badBase(b.tts.base) || (!b.tts.model && 'Впиши модель голоса.'))) || (b.stt.kind === 'api' && (badBase(b.stt.base) || (!b.stt.model && 'Впиши модель распознавания.'))) || (b.stt.kind === 'gemini' && !key.trim() && 'Для слуха Google нужен ключ Gemini.');
    if (no) { const r = { ok: false, text: no }; setDemo(r); return r; }
    setDemo({ wait: true }); await session.sound.init();
    if (b.stt.kind === 'gemini') disk.set('key', key.trim());
    const ears = b.stt.kind === 'api' ? transcribe(b.stt, wav([new Int16Array(16000)])).then(() => ({ ok: true }), e => ({ ok: false, text: e.message })) : b.stt.kind === 'gemini' ? probeEars(key.trim()) : Promise.resolve({ ok: true });
    const [r, e] = await Promise.all([audition({ brain: b, sound: session.sound, tone }), ears]), all = r.ok && !e.ok ? { ok: false, text: `Мастер отвечает, а распознавание речи нет. ${e.text}` } : r;
    setDemo(all); return all;
  };
  const listen = async () => { setDemo({ wait: true }); await session.sound.init(); const [r, ears] = await Promise.all([audition({ brain: { kind: 'gemini', key: key.trim() }, sound: session.sound, voice, tone }), probeEars(key.trim())]); setDemo(r.ok && !ears.ok ? { ok: false, text: `Голос работает, а распознавание речи нет. ${ears.text} В игре речь будет распознавать сам браузер, для этого всем нужен Chrome или Edge.` } : r); if (r.ok) { setCheck({ ok: true }); disk.set('key', key.trim()); } };
  const create = async () => {
    setError('');
    if (!name.trim()) return setError('Напиши своё имя: друзья увидят его в комнате.');
    if (!story) return setError('Загрузи историю или выбери готовый ваншот.');
    if (kind === 'ai' && gem && !key.trim()) return setError('Для ИИ-мастера нужен ключ Gemini.');
    setBusy(true);
    await session.sound.init();
    if (kind === 'ai' && !gem && !demo?.ok) { const r = await listenOther(); if (!r.ok) { setBusy(false); return setError('Мастер пока не отвечает, причина написана под его настройками.'); } }
    if (kind === 'ai' && gem && !check?.ok) { const r = await testKey(); if (!r.ok) { setBusy(false); return setError('Ключ пока не работает, причина написана под ним. Можно выбрать мастером кого-то из игроков и начать без ИИ.'); } }
    session.setName(name); disk.set('prefs', { adventure: id, kind, voice, tone });
    try { await session.host({ story, master: { kind, pid: kind === 'human' ? session.me.pid : null, voice, tone } }); } catch (e) { console.error(e); setError('Не получилось открыть комнату. Обнови страницу и попробуй снова.'); }
    setBusy(false);
  };

  return html`<main class="setup">
    <div class="banner"><${Scene} id=${story?.cover || 'tavern'} /><div class="banner-text"><button class="btn quiet" onClick=${() => go('home')}><${Icon} name="back" />На главную</button><h1>${story?.title || 'Своя история'}</h1><p>${story ? (story.custom ? `Частей: ${story.chapters.length}. Мастер будет открывать их по ходу игры.` : story.teaser) : 'Загрузи файл, и мастер проведёт по нему отряд.'}</p></div></div>
    <div class="setup-body">
      <section><h2>Приключение</h2>
        <div class="picks classes">${ADVENTURES.map(a => html`<${Choice} key=${a.id} big on=${id === a.id} title=${a.title} note=${html`${a.mood}. <i class="nb">${a.hours}.</i>`} onClick=${() => setId(a.id)} />`)}
          <${Choice} big on=${id === 'custom'} title=${own ? own.title : 'Своя история'} note=${own ? 'Загруженная история' : 'Файл txt, md, docx или pdf'} onClick=${() => setId('custom')} /></div>
        ${id === 'custom' && html`<div class="upload"><label class="btn"><input type="file" accept=".txt,.md,.docx,.pdf" onChange=${e => e.target.files[0] && load(e.target.files[0])} />${own ? 'Загрузить другой файл' : 'Выбрать файл'}</label>
          <details><summary>Вставить текстом</summary><${PasteStory} onText=${load} /></details>
          ${own && html`<details><summary>Как мастер видит историю</summary><ol class="parts">${own.chapters.map(c => html`<li key=${c.id}><b>${c.title}</b> ${c.brief}</li>`)}</ol></details>`}</div>`}
      </section>
      <section><h2>Кто ведёт игру</h2>
        <div class="picks two"><${Choice} big on=${kind === 'ai'} title="ИИ-мастер" note="Gemini, другой сервис или модель на твоём компьютере" onClick=${() => setKind('ai')} /><${Choice} big on=${kind === 'human'} title="Кто-то из нас" note="Экран мастера: сценарий, проверки, бой" onClick=${() => setKind('human')} /></div>
        ${kind === 'ai' ? html`<div class="key">
          <${BrainForm} brain=${brain} set=${setBrain} gemKey=${key} setGemKey=${v => { setKey(v); setDemo(null); }} />
          ${gem && html`
          <label class="field"><span>Ключ Gemini</span><input id="gemini-key" type="password" autocomplete="off" spellcheck="false" value=${key} onInput=${e => { setKey(e.target.value); setCheck(null); setDemo(null); }} /></label>
          <div class="row"><button class="btn" disabled=${!key.trim() || check?.wait} onClick=${testKey}>${check?.wait ? 'Проверяю…' : 'Проверить ключ'}</button>${check && !check.wait && html`<span class=${check.ok ? 'good' : 'warn'}>${check.ok ? 'Ключ работает.' : check.text}</span>`}</div>
          <p class="hint">Бесплатный ключ создаётся в <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a>. Он нужен только тебе, друзьям ключ не понадобится. Хранится в этом браузере и отправляется только в Google.</p>
          <p class="hint">Google пускает <a href="https://aistudio.google.com/docs/available-regions" target="_blank" rel="noopener">не из всех стран</a> и только с 18 лет. На бесплатном тарифе он может использовать записи игры для улучшения своих продуктов, предупреди друзей.</p>
          `}
          <h3>Характер</h3><div class="picks">${TONES.map(t => html`<${Choice} key=${t.id} big on=${tone === t.id} title=${t.name} note=${t.hint} onClick=${() => setToneId(t.id)} />`)}</div>
          ${gem && html`<h3>Голос</h3><div class="picks races">${VOICES.map(v => html`<${Choice} key=${v.id} on=${voice === v.id} title=${v.name} onClick=${() => { setVoice(v.id); setDemo(null); }} />`)}</div>`}
          <div class="row"><button class="btn" disabled=${(gem && !key.trim()) || demo?.wait} onClick=${gem ? listen : listenOther}>${demo?.wait ? 'Зову мастера…' : gem ? 'Послушать голос' : 'Проверить и послушать'}</button>${demo && !demo.wait && html`<span class=${demo.ok ? 'good' : 'warn'} role="status">${demo.ok ? (!gem && (brain.stt?.kind || 'browser') === 'browser' ? 'Мастер отвечает, можно играть.' : 'Мастер слышит и говорит, можно играть.') : demo.text}</span>`}</div>
          ${gem && !key.trim() && html`<p class="hint">Вставь ключ, и мастер поздоровается этим голосом.</p>`}</div>`
        : html`<p class="hint">Сначала мастером будешь ты. В комнате роль можно передать другу. Если позвать мастера-ИИ захочется позже, создай новую комнату с ключом.</p><p class="hint">Слова мастера появляются на экране текстом, если он играет с компьютера в Chrome или Edge. Речь в текст переводит сам браузер и отправляет её для этого своему разработчику.</p>`}
      </section>
      <section><h2>Ты</h2><label class="field"><span>Твоё имя</span><input id="my-name" value=${name} maxlength="24" autocomplete="nickname" placeholder="Как тебя зовут друзья" onInput=${e => setName(e.target.value)} /></label>
        ${error && html`<p class="warn" role="alert">${error}</p>`}
        <button class="btn main large" disabled=${busy} onClick=${create}>${busy ? 'Открываю…' : 'Открыть комнату'}</button>
        <p class="hint">Браузер спросит про микрофон. Без него играть не получится.</p></section>
    </div></main>`;
}
function PasteStory({ onText }) { const ref = useRef(); return html`<textarea ref=${ref} rows="8" aria-label="Текст истории" placeholder="Завязка, цель отряда, места и персонажи"></textarea><button class="btn" onClick=${() => onText(ref.current.value)}>Использовать этот текст</button>`; }

export function Join({ room, go, relay }) {
  useTone('tavern');
  const [name, setName] = useState(session.me.name), [busy, setBusy] = useState(false), input = useRef();
  const enter = async e => { e.preventDefault(); if (!name.trim()) return input.current.focus(); setBusy(true); session.setName(name); await session.sound.init(); await session.join(room, relay); };
  return html`<main class="join"><${Scene} id="tavern" /><form class="sheet-card" onSubmit=${enter}>
    <h1>Тебя зовут в партию</h1><p>Представься, и присоединишься к столу. Браузер попросит доступ к микрофону: вся игра идёт голосом.</p>
    <label class="field"><span>Твоё имя</span><input id="guest-name" ref=${input} value=${name} maxlength="24" autocomplete="nickname" onInput=${e => setName(e.target.value)} /></label>
    <button class="btn main large" disabled=${busy}>${busy ? 'Захожу…' : 'Войти'}</button>
    <p class="hint">Если игру ведёт ИИ, твоя речь уходит в сервис распознавания, обычно в Google. Лучше играть в наушниках.</p>
    <button type="button" class="btn quiet" onClick=${() => go('home')}>На главную</button></form></main>`;
}

const NET = { connecting: 'Подключаюсь к комнате…', dialing: 'Комната нашлась. Соединяюсь с хозяином…', blocked: 'Комната есть, но прямое соединение не проходит: мешает VPN, мобильная или рабочая сеть у тебя или у хозяина. Попроси хозяина включить пересылку под ссылкой для друзей и прислать ссылку заново. Я пока пробую дальше.', nohost: 'Хозяин ещё не открыл комнату. Жду его.', lost: 'Связь с хозяином пропала. Переподключаюсь.', offline: 'Нет связи с сервером знакомств. Пробую снова.', busy: 'Освобождаю адрес комнаты после прошлого раза. Это займёт до минуты.', full: 'В комнате уже четверо, мест нет.', unsupported: 'Этот браузер не умеет голосовую связь. Открой ссылку в Chrome, Edge, Firefox или Safari.' };
export const netText = s => NET[s];

export function Waiting() {
  useTone('tavern');
  return html`<main class="join"><${Scene} id="tavern" /><div class="sheet-card" role="status"><h1>${session.net === 'full' ? 'Мест нет' : 'Одну минуту'}</h1><p>${session.net === 'blocked' && session.link?.relay ? 'Не прошло ни напрямую, ни через пересылку. Попробуй другую сеть и попроси хозяина проверить пересылку ещё раз. Я пока пробую дальше.' : NET[session.net] || 'Подключаюсь к комнате…'}</p><button class="btn" onClick=${() => session.leave()}>На главную</button><${TraceBox} /></div></main>`;
}

export function MicNote() {
  const e = session.sound.micError;
  if (session.sound.micOk || !e) return null;
  return html`<div class="alert"><p>${e === 'denied' ? 'Браузер не пускает сайт к микрофону. Нажми на значок слева от адреса, разреши микрофон и попробуй снова.' : e === 'none' ? 'Микрофон не найден. Подключи его и попробуй снова.' : 'Микрофон занят другой программой. Закрой её и попробуй снова.'}</p><button class="btn" onClick=${() => session.retryMic()}>Попробовать снова</button></div>`;
}

export function Lobby() {
  const s = session.s, me = session.me.pid, hero = session.hero, [build, setBuild] = useState(false);
  useTone(s.adventure.cover);
  if (build) return html`<${Builder} onDone=${() => setBuild(false)} />`;
  const list = Object.values(s.players), ai = s.master.kind === 'ai', gm = s.master.pid;
  const waiting = list.filter(p => p.online && p.pid !== gm && !s.heroes[p.pid]), ready = list.some(p => s.heroes[p.pid] && p.pid !== gm) && !waiting.length && (ai || gm), others = waiting.filter(p => p.pid !== me).map(p => p.name);
  return html`<main class="lobby"><${Scene} id=${s.adventure.cover} />
    <div class="lobby-body">
      <header><button class="btn quiet" onClick=${() => session.leave()}><${Icon} name="back" />Выйти</button><h1>${s.adventure.title}</h1></header>
      ${NET[session.net] && html`<p class="alert" role="status">${NET[session.net]}</p>`}
      <${MicNote} />
      <section class="invite"><h2>Ссылка для друзей</h2><${CopyLink} value=${session.link_} /><p class="hint">Отправь её в любой чат. Комната живёт, пока открыта вкладка у ${session.isHost ? 'тебя' : 'хозяина'}.</p>${session.isHost && html`<${RelayBox} />`}</section>
      <section><h2>За столом</h2><ul class="seats">
        ${list.map(p => { const h = s.heroes[p.pid]; return html`<li key=${p.pid} class=${cx(!p.online && 'away')}><${Level} of=${p.pid} /><div><b>${p.name}${p.pid === me ? ' (ты)' : ''}</b><span>${p.pid === gm ? 'Мастер игры' : h ? `${h.name}, ${h.raceName.toLowerCase()}, ${h.clsName.toLowerCase()}` : p.online ? 'создаёт героя' : 'не в сети'}${p.mic === 'none' ? ', без микрофона' : p.mic === 'off' ? ', микрофон выключен' : ''}${session.silent(p.pid) ? ', голос пока не соединился' : ''}</span></div>${session.isHost && p.pid !== me && html`<button class="btn quiet" aria-label=${`Убрать игрока ${p.name}`} onClick=${() => session.kick(p.pid)}><${Icon} name="close" /></button>`}</li>`; })}
        ${Array.from({ length: Math.max(0, SEATS - list.length) }, (_, i) => html`<li key=${'e' + i} class="empty"><div><span>Свободное место</span></div></li>`)}</ul></section>
      <section><h2>Мастер</h2>${session.isHost
        ? html`<div class="picks">${(ai || hasBrain()) && html`<${Choice} on=${ai} title="ИИ-мастер" onClick=${() => session.setMaster('ai')} />`}${list.map(p => html`<${Choice} key=${p.pid} on=${p.pid === gm} title=${p.name} onClick=${() => session.setMaster(p.pid)} />`)}</div>`
        : html`<p>${ai ? 'Игру ведёт ИИ. Он отвечает на действия и вопросы. Перебить его можно словом «Мастер».' : `Игру ведёт ${s.players[gm]?.name || 'кто-то из вас'}.`}</p>`}</section>
      <div class="lobby-go">
        ${me !== gm && html`<button class=${cx('btn large', !hero && 'main')} onClick=${() => setBuild(true)}>${hero ? 'Изменить героя' : 'Создать героя'}</button>`}
        ${session.isHost ? html`<button class="btn main large" disabled=${!ready} onClick=${() => session.start()}>Начать игру</button>` : hero || me === gm ? html`<p class="hint">Всё готово. Игру начинает хозяин комнаты.</p>` : ''}
        ${session.isHost && !ready && html`<p class="hint">${others.length ? `Ещё создают героев: ${others.join(', ')}.` : me !== gm && !hero ? 'Сначала создай героя.' : 'Нужен хотя бы один герой. Отправь друзьям ссылку.'}</p>`}
      </div>
      <${MicPick} />
      <${TraceBox} />
    </div></main>`;
}

export function End() {
  const s = session.s, r = s.result || {}, t = s.tally;
  useTone(s.scene);
  return html`<main class="lobby end"><${Scene} id=${s.scene} /><div class="lobby-body">
    <h1>${r.win ? 'Приключение пройдено' : 'Отряд отступает'}</h1><p class="lead">${r.text}</p>
    <dl class="big3"><div><dt>Бросков</dt><dd>${t.rolls}</dd></div><div><dt>Двадцаток</dt><dd>${t.crits}</dd></div><div><dt>Единиц</dt><dd>${t.fails}</dd></div></dl>
    <ul class="seats">${Object.values(s.heroes).filter(h => h.pid !== s.master.pid).map(h => html`<li key=${h.pid}><div><b>${h.name}</b><span>${h.clsName}, ${h.gold} золотых, ${h.items.map(i => i.name.toLowerCase()).join(', ') || 'пустые карманы'}</span></div></li>`)}</ul>
    <div class="lobby-go"><button class="btn main large" onClick=${() => session.leave()}>На главную</button></div></div></main>`;
}
