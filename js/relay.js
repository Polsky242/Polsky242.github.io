// Пересылка (TURN): запасной путь, когда браузеры не могут соединиться напрямую, например из-за VPN или мобильной сети.
// Настройки хозяин вставляет на сайте. Они лежат в его браузере и уходят друзьям внутри ссылки. В код их не вписываем.
import { CONFIG } from './config.js';

const good = r => !!r && Array.isArray(r.urls) && r.urls.length > 0 && r.urls.every(u => /^turns?:[\w.\-[\]:]+(\?transport=(udp|tcp))?$/.test(u)) && !!r.username && !!r.credential;

/** Достаёт адреса, имя и пароль из любого вставленного текста: JSON, код со страницы сервиса или просто строки. */
export function parseRelay(text) {
  const t = String(text || ''), field = (...names) => { for (const n of names) { const m = t.match(new RegExp(`["']?\\b${n}["']?\\s*[:=]\\s*(?:"([^"]+)"|'([^']+)'|([^\\s,"'}]+))`, 'i')); if (m) return m[1] || m[2] || m[3]; } return ''; };
  const all = [...new Set(t.match(/\bturns?:[\w.\-[\]:]+(?:\?transport=(?:udp|tcp))?/g) || [])];
  // Много адресов замедляют соединение. Берём разные способы: обычный, через TCP и зашифрованный, он проходит почти везде.
  const urls = [...new Set([all.find(u => /^turn:/.test(u) && !/tcp/.test(u)), all.find(u => /^turn:/.test(u) && /tcp/.test(u)), all.find(u => /^turns:/.test(u)), ...all].filter(Boolean))].slice(0, 3);
  const r = { urls, username: field('username', 'user'), credential: field('credential', 'password') };
  return good(r) ? r : null;
}

export const packRelay = r => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify([r.urls, r.username, r.credential])))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function unpackRelay(s) {
  try { const [urls, username, credential] = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))), r = { urls, username, credential }; return good(r) ? r : null; } catch { return null; }
}
export const iceWith = r => (good(r) ? [...CONFIG.ice, { urls: r.urls, username: r.username, credential: r.credential }] : CONFIG.ice);

/** Через пересылку каждый мегабайт на счету: в тишине звук не шлём, речь сжимаем до 24 кбит/с. Для голоса этого хватает. */
export const thrifty = sdp => { const id = sdp.match(/a=rtpmap:(\d+) opus\//i)?.[1]; return id ? sdp.replace(new RegExp(`(a=fmtp:${id} [^\\r\\n]*)`), (m, a) => (/usedtx/.test(a) ? a : a + ';usedtx=1;maxaveragebitrate=24000')) : sdp; };

/** Настоящая проверка: гоняет сообщение от себя к себе только через пересылку. */
export async function testRelay(r, ms = 15000) {
  const conf = { iceServers: [{ urls: r.urls, username: r.username, credential: r.credential }], iceTransportPolicy: 'relay' };
  const a = new RTCPeerConnection(conf), b = new RTCPeerConnection(conf);
  let found = false, code = 0;
  try {
    for (const [x, y] of [[a, b], [b, a]]) { x.onicecandidate = e => { if (e.candidate?.candidate) { found = true; y.addIceCandidate(e.candidate).catch(() => {}); } }; x.onicecandidateerror = e => { code = e.errorCode || code; }; }
    const ch = a.createDataChannel('t'), open = new Promise(done => { b.ondatachannel = e => { e.channel.onmessage = () => done(true); }; ch.onopen = () => ch.send('1'); });
    await a.setLocalDescription(await a.createOffer()); await b.setRemoteDescription(a.localDescription);
    await b.setLocalDescription(await b.createAnswer()); await a.setRemoteDescription(b.localDescription);
    if (await Promise.race([open, new Promise(done => setTimeout(done, ms, false))])) return { ok: true };
    return { ok: false, why: code === 401 || code === 403 ? 'auth' : found ? 'path' : 'reach' };
  } catch { return { ok: false, why: 'reach' }; } finally { a.close(); b.close(); }
}
