// Вход: решает, какой экран показать.
import { render } from './vendor/preact-htm.js';
import { html, useEffect, useState } from './ui/kit.js';
import { End, Home, Join, Lobby, Setup, Waiting } from './ui/pages.js';
import { Table } from './ui/table.js';
import { openElsewhere, savedGames, session } from './session.js';
import { unpackRelay } from './relay.js';
import './trace.js';

// В ссылке после кода комнаты могут идти настройки пересылки от хозяина.
const hash = () => location.hash.match(/^#([a-z0-9]{7})(?:\.([\w-]+))?$/) || [];
const roomFromHash = () => hash()[1] || '';
/** Своя комната после перезагрузки: предлагаем вернуться. Чужая или открытая в соседней вкладке: вход для гостя. */
const start = async () => { const room = roomFromHash(), mine = room && savedGames().some(g => g.room === room) && !(await openElsewhere(room)); return !room ? { page: 'home' } : mine ? { page: 'home', room } : { page: 'join', room }; };
/** Ссылка от программы «Связь»: забираем настройки и сразу убираем их из адреса. */
const takeRelay = () => { const r = location.hash.match(/^#relay=([\w-]+)$/)?.[1]; if (!r) return false; history.replaceState(null, '', location.pathname); session.adoptRelay(r); return true; };
takeRelay();
const first = await start();

function App() {
  const [, redraw] = useState(0), [at, setAt] = useState(first);
  useEffect(() => session.watch(() => redraw(x => x + 1)), []);
  useEffect(() => { const f = async () => { if (takeRelay()) return; if (!session.role) setAt(await start()); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { scrollTo(0, 0); }, [at.page, session.s?.phase]);
  const go = (page, pick) => { if (page === 'home' && roomFromHash()) history.replaceState(null, '', location.pathname); setAt({ page, pick }); };
  useEffect(() => { if (session.role) setAt({ page: 'home' }); }, [!!session.role]);   // после выхода из игры открываем главную
  const s = session.s;
  const view = session.role
    ? !s ? html`<${Waiting} />` : s.phase === 'lobby' ? html`<${Lobby} />` : s.phase === 'end' ? html`<${End} />` : html`<${Table} />`
    : at.page === 'join' ? html`<${Join} room=${at.room} relay=${unpackRelay(hash()[2] || '')} go=${go} />` : at.page === 'setup' ? html`<${Setup} go=${go} pick=${at.pick} key=${at.pick} />` : html`<${Home} go=${go} room=${at.room} />`;
  return html`${view}${session.notice && html`<div class=${'toast ' + session.notice.kind} role="status" key=${session.notice.id}>${session.notice.text}</div>`}`;
}
navigator.serviceWorker?.register('sw.js').catch(() => { /* частный режим: обойдёмся */ });
document.getElementById('app').textContent = '';
render(html`<${App} />`, document.getElementById('app'));
