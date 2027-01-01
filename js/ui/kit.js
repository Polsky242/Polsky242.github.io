// Общие детали экрана: сцена, частицы, кнопки, копирование.
import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact-htm.js';
import { scene } from '../scenes.js';
import { session } from '../session.js';
import { traceText } from '../trace.js';

export { html, useEffect, useLayoutEffect, useRef, useState };
export const cx = (...a) => a.filter(Boolean).join(' ');
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let painted = false;
export function useTone(id) {
  useLayoutEffect(() => {
    const [bg, panel, ink, acc] = scene(id).tone, st = document.documentElement.style;
    if (!painted) { painted = true; st.transition = 'none'; setTimeout(() => { st.transition = ''; }, 60); }   // первый экран сразу в своих цветах
    st.setProperty('--bg', bg); st.setProperty('--panel', panel); st.setProperty('--ink', ink); st.setProperty('--acc', acc);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg);
  }, [id]);
}

/** Рисунок места с живым светом. При смене места старый рисунок растворяется. */
export function Scene({ id, air = true, children }) {
  const [pair, setPair] = useState([null, id]);
  useEffect(() => { if (pair[1] !== id) { setPair([pair[1], id]); const t = setTimeout(() => setPair([null, id]), 1400); return () => clearTimeout(t); } }, [id]);
  const now = scene(pair[1]), old = pair[0] && scene(pair[0]);
  return html`<div class="scene">
    ${old && html`<img key=${'o' + old.id} src=${old.url} alt="" />`}
    <img key=${now.id} class=${old ? 'fresh' : ''} src=${now.url} alt="" />
    ${now.lights.map(([x, y, r, c], i) => html`<i class="flare" key=${now.id + i} style=${`left:${x}%;top:${y}%;width:${r * 2}%;--c:${c};animation-delay:${i * -0.7}s`}></i>`)}
    ${air && html`<${Air} kind=${now.air} color=${now.tone[2]} key=${now.id + 'a'} />`}
    ${children}
  </div>`;
}

const DRIFT = { dust: [0.1, -0.05, 2, 34], embers: [0.25, -0.75, 2.4, 30], spores: [0.18, -0.22, 3, 34], mist: [0.5, 0.02, 2, 16], drips: [0, 3.4, 1.8, 14], petals: [0.35, 0.55, 4, 16], snow: [0.4, 0.7, 2.6, 50] };
function Air({ kind, color }) {
  const ref = useRef();
  useEffect(() => {
    if (calm()) return;
    const c = ref.current, g = c.getContext('2d'), [dx, dy, size, count] = DRIFT[kind] || DRIFT.dust;
    let w, h, raf, last = 0, p = [];
    const fit = () => { w = c.width = Math.ceil(c.clientWidth / 1.5) || 1; h = c.height = Math.ceil(c.clientHeight / 1.5) || 1; };
    fit(); const ro = new ResizeObserver(fit); ro.observe(c);
    for (let i = 0; i < count; i++) p.push({ x: Math.random(), y: Math.random(), k: 0.4 + Math.random() * 0.9, f: Math.random() * 6 });
    const tick = t => {
      raf = requestAnimationFrame(tick);
      if (t - last < 40 || document.hidden) return;
      last = t; g.clearRect(0, 0, w, h); g.fillStyle = color;
      for (const q of p) {
        q.x += (dx * q.k + Math.sin(t / 1400 + q.f) * 0.18) / w; q.y += dy * q.k / h;
        if (q.x > 1.02) q.x = -0.02; if (q.x < -0.02) q.x = 1.02; if (q.y > 1.02) q.y = -0.02; if (q.y < -0.02) q.y = 1.02;
        g.globalAlpha = (0.25 + 0.3 * Math.sin(t / 700 + q.f * 3)) * q.k;
        if (kind === 'drips') g.fillRect(q.x * w, q.y * h, 1.2, 9 * q.k); else { g.beginPath(); g.arc(q.x * w, q.y * h, size * q.k / 1.5, 0, 7); g.fill(); }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [kind]);
  return html`<canvas class="air" ref=${ref} aria-hidden="true"></canvas>`;
}

/** Копирует текст. Если браузер не дал, текст остаётся выделенным рядом. */
export function CopyLink({ value }) {
  const [done, setDone] = useState(false), ref = useRef();
  const copy = async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2200); } catch { ref.current.select(); } };
  return html`<div class="copy"><input ref=${ref} readonly value=${value} aria-label="Ссылка для друзей" onFocus=${e => e.target.select()} /><button class="btn main" onClick=${copy}>${done ? 'Скопировано' : 'Скопировать'}</button></div>`;
}

const RELAY_BAD = { text: 'Не вижу в тексте адреса turn:, имени и пароля. Скопируй блок iceServers целиком.', auth: 'Сервис не принял имя и пароль. Новые начинают работать не сразу: подожди две минуты и проверь ещё раз.', reach: 'Пересылка не отвечает. Если доступ только что создан, подожди две минуты. Если нет, её может блокировать твоя сеть.', path: 'Пересылка отвечает, но сообщение через неё не прошло. Проверь ещё раз через минуту.' };
/** Пересылка для тех, кто не может соединиться напрямую. Видит только хозяин. */
export function RelayBox() {
  const [text, setText] = useState(''), [st, setSt] = useState(null), on = !!session.relay, stuck = session.stuck && !on;
  const save = async () => { setSt({ wait: true }); const r = await session.setRelay(text); if (r.ok) setText(''); setSt(r); };
  return html`${session.stuck && html`<p class="alert" role="status">${on ? 'Друг стучится в комнату, но связь не проходит. Пришли ему эту ссылку заново: в ней есть настройки пересылки.' : 'Друг стучится в комнату, но соединиться напрямую не выходит. Включи пересылку ниже.'}</p>`}
    ${on && st?.ok && html`<p class="good" role="status">Проверено: сообщение прошло через пересылку. Отправь друзьям ссылку заново.</p>`}
    <details class="relay" open=${stuck || undefined}><summary>${on ? 'Пересылка включена' : 'Друг не может войти?'}</summary>
      ${on ? html`<p>Если напрямую не выходит, связь пойдёт через пересылку. Её настройки уже внутри ссылки, поэтому старую ссылку замени новой.</p><button type="button" class="btn" onClick=${() => { session.dropRelay(); setSt(null); }}>Убрать пересылку</button>`
      : html`<p>VPN, мобильный интернет и рабочие сети часто не пускают браузеры друг к другу. Тогда нужна пересылка. Её можно запустить на своём компьютере.</p>
        <ol><li>Скачай <a href="relay/dnd-svyaz-windows.zip" download>программу «Связь»</a> для Windows и распакуй.</li><li>Запусти её перед игрой и делай, что она просит. В первый раз понадобится бесплатный аккаунт <a href="https://fortunnels.ru/?register=1" target="_blank" rel="noopener">ForTunnels</a>.</li><li>Она сама передаст настройки сюда. Не закрывай её до конца игры.</li></ol>
        <p class="hint">Бесплатно ForTunnels даёт 1 ГБ в месяц.</p>
        <details><summary>У меня есть свой сервер TURN</summary>
        <label class="field"><span>Настройки пересылки</span><textarea id="relay" rows="4" autocomplete="off" spellcheck="false" value=${text} onInput=${e => setText(e.target.value)}></textarea></label>
        <button type="button" class="btn" disabled=${!text.trim() || st?.wait} onClick=${save}>${st?.wait ? 'Проверяю…' : 'Проверить и включить'}</button>
        ${st?.why && html`<p class="warn" role="status">${RELAY_BAD[st.why]}</p>`}
        <p class="hint">Подойдёт и готовый сервис, например <a href="https://www.metered.ca/tools/openrelay/" target="_blank" rel="noopener">Metered</a>: скопируй оттуда блок iceServers целиком.</p></details>
        <p class="hint">Имя и пароль от пересылки попадут в ссылку для друзей, поэтому не выкладывай её в открытый доступ.</p>`}
    </details>`;
}

/** Выбор микрофона с живой полоской: сразу видно, слышит ли он тебя. */
export function MicPick() {
  const [list, setList] = useState([]), [id, setId] = useState(session.sound.device);
  useEffect(() => { let on = true; const load = () => session.sound.mics().then(l => on && setList(l)); load(); navigator.mediaDevices?.addEventListener?.('devicechange', load); return () => { on = false; navigator.mediaDevices?.removeEventListener?.('devicechange', load); }; }, []);
  const pick = async e => { setId(e.target.value); if (!(await session.setMic(e.target.value))) session.tell('Этот микрофон не открылся. Выбери другой.', 'bad'); };
  return html`<div class="micpick"><label class="field"><span>Микрофон</span><select id="mic-pick" value=${id} onChange=${pick}>${list.map((d, i) => html`<option key=${d.deviceId} value=${d.deviceId}>${d.label || `Микрофон ${i + 1}`}</option>`)}</select></label><p class="hint"><${Level} of=${session.me.pid} /> Скажи что-нибудь: полоски должны двигаться.</p></div>`;
}

/** Журнал связи: помогает понять, почему не соединяется. */
export function TraceBox() {
  const [text, setText] = useState('');
  useEffect(() => { if (!text) return; const t = setInterval(() => setText(traceText()), 1500); return () => clearInterval(t); }, [!!text]);
  const copy = () => navigator.clipboard.writeText(traceText()).then(() => session.tell('Журнал связи скопирован.'), () => session.tell('Браузер не дал скопировать. Выдели текст журнала вручную.', 'bad'));
  return html`<details class="trace" onToggle=${e => setText(e.currentTarget.open ? traceText() : '')}><summary>Журнал связи</summary><p class="hint">По нему видно, где оборвалась связь. Ключа и разговоров в нём нет.</p><pre tabindex="0">${text}</pre><button type="button" class="btn" onClick=${copy}>Скопировать журнал</button></details>`;
}

/** Живая полоска громкости. Обновляется сама, без перерисовки всего экрана. */
export function Level({ of, master }) {
  const ref = useRef();
  useEffect(() => {
    let smooth = 0;
    const t = setInterval(() => { const v = master ? session.masterLevel() : session.levelOf(of); smooth = v > smooth ? v : smooth * 0.72; ref.current?.style.setProperty('--v', smooth.toFixed(2)); ref.current?.classList.toggle('on', smooth > 0.12); }, 90);
    return () => clearInterval(t);
  }, [of, master]);
  return html`<span class="level" ref=${ref} aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;
}

export function Choice({ on, title, note, onClick, disabled, big }) {
  return html`<button type="button" class=${cx('pick', on && 'on', big && 'big')} aria-pressed=${!!on} disabled=${disabled} onClick=${onClick}><b>${title}</b>${note && html`<span>${note}</span>`}</button>`;
}
export function Stepper({ value, set, min, max, label }) {
  return html`<span class="step"><button type="button" aria-label=${`${label}: меньше`} disabled=${value <= min} onClick=${() => set(value - 1)}>−</button><output>${value}</output><button type="button" aria-label=${`${label}: больше`} disabled=${value >= max} onClick=${() => set(value + 1)}>+</button></span>`;
}
export const Icon = ({ name }) => html`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d=${{
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  micoff: 'M12 3a3 3 0 0 1 3 3v4M9 9v2a3 3 0 0 0 4.5 2.6M6 11a6 6 0 0 0 9.5 4.9M18 11a6 6 0 0 1-.6 2.6M12 17v4M9 21h6M4 4l16 16',
  menu: 'M4 7h16M4 12h16M4 17h16', close: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2',
  shield: 'M12 3l7 2.5V11c0 5-3 8.3-7 10-4-1.7-7-5-7-10V5.500z', coin: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8v8M9.500 10.500 12 8l2.500 2.500',
}[name]} /></svg>`;
