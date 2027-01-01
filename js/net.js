// Связь. Хозяин комнаты держит канал данных к каждому гостю, голоса ходят напрямую между всеми.
import { CONFIG } from './config.js';
import { trace } from './trace.js';
import { iceWith, thrifty } from './relay.js';

const hostId = room => `dnd-ai-master-${room}-host`;
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const newRoomCode = () => Array.from(crypto.getRandomValues(new Uint8Array(7)), x => ALPHABET[x % ALPHABET.length]).join('');

export class Link {
  /** on: { status, message, guest, gone, stream, streamEnd } */
  constructor({ room, host, me, on, relay }) {
    Object.assign(this, { room, host, me, on, relay, conns: new Map(), calls: new Map(), lastSeen: Date.now(), dead: false, tries: 0, roster: [] });
    this.start();
    this.beat = setInterval(() => this.tick(), 4000);
  }
  start() {
    if (this.dead) return;
    const opts = { ...CONFIG.peer, config: { iceServers: iceWith(this.relay) } };
    this.peer = this.host ? new window.Peer(hostId(this.room), opts) : new window.Peer(opts);
    const peer = this.peer;
    this.on.status('connecting');
    peer.on('open', id => { trace('сеть', this.host ? 'комната открыта' : 'сервер знакомств ответил'); this.id = id; this.tries = 0; if (this.host) this.on.status('ready'); else this.dial(); });
    peer.on('connection', c => this.accept(c));
    peer.on('call', call => this.answer(call));
    peer.on('disconnected', () => { if (!this.dead && !peer.destroyed) setTimeout(() => { if (!this.dead && !peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch { this.restart(); } }, 1500); });
    peer.on('error', e => {
      if (this.dead) return;
      trace('сеть', `${e.type} ${e.message}`);
      if (e.type === 'peer-unavailable') { if (!this.host) { clearTimeout(this.openTimer); this.blocked = false; this.on.status('nohost'); this.redial(3000); } return; }
      if (e.type === 'unavailable-id') { this.on.status('busy'); this.restart(3000); return; }
      if (['network', 'server-error', 'socket-error', 'socket-closed', 'ssl-unavailable'].includes(e.type)) { if (!this.conns.size) this.on.status('offline'); this.restart(Math.min(15000, 2500 * ++this.tries)); return; }
      if (e.type === 'browser-incompatible') this.on.status('unsupported');
    });
  }
  /** Новые настройки пересылки действуют со следующего соединения, открытые каналы не рвутся. */
  setRelay(r) { this.relay = r; if (this.peer?.options) this.peer.options.config = { iceServers: iceWith(r) }; }
  /** Пишет в журнал, какие пути нашёл браузер: host свой адрес, srflx внешний, relay пересылка. Самих адресов там нет. */
  paths(c, who) {
    const pc = c.peerConnection; if (!pc) return;
    const mine = new Set();
    pc.addEventListener('icecandidate', e => { const t = e.candidate?.type; if (t && !mine.has(t)) { mine.add(t); trace('сеть', `${who}: нашёлся путь ${t}`); } });
    pc.addEventListener('icecandidateerror', e => { if (/^turns?:/.test(e.url || '')) trace('сеть', `${who}: пересылка не ответила, код ${e.errorCode}`); });
  }
  restart(ms = 2000) { clearTimeout(this.again); this.again = setTimeout(() => { if (this.dead) return; try { this.peer.destroy(); } catch { /* уже закрыт */ } this.calls.clear(); this.start(); }, ms); }
  close() { this.dead = true; clearInterval(this.beat); clearTimeout(this.again); clearTimeout(this.dialAgain); try { this.peer.destroy(); } catch { /* уже закрыт */ } }

  // ——— данные ———
  dial() {
    if (this.dead || this.host) return;
    const c = this.peer.connect(hostId(this.room), { reliable: true });
    if (!c) return this.redial(2500);
    this.conn = c;
    this.paths(c, 'к хозяину');
    if (!this.blocked) this.on.status('dialing');
    c.on('iceStateChanged', s => trace('сеть', `канал к хозяину: ${s}`));
    c.on('open', () => { trace('сеть', 'канал к хозяину открыт'); this.blocked = false; this.lastSeen = Date.now(); this.conns.set('host', c); this.on.status('ready'); this.send({ t: 'hello', ...this.me(), peer: this.id }); });
    c.on('data', d => { this.lastSeen = Date.now(); this.read('host', d); });
    c.on('close', () => { if (this.conn === c && !this.dead) { this.conns.delete('host'); this.on.status('lost'); this.redial(1500); } });
    clearTimeout(this.openTimer);
    // Комната нашлась, но прямое соединение не проходит: обычно мешает сеть, VPN или блокировщик.
    this.openTimer = setTimeout(() => { if (this.conn === c && !c.open && !this.dead) { trace('сеть', 'канал не открылся за 20 секунд'); this.blocked = true; this.on.status('blocked'); c.close(); this.redial(500); } }, 20000);
  }
  redial(ms) { clearTimeout(this.dialAgain); this.dialAgain = setTimeout(() => { if (this.dead) return; if (this.peer.destroyed) return this.restart(200); if (this.peer.disconnected) return this.redial(1500); this.dial(); }, ms); }
  accept(c) {
    if (!this.host) return c.close();
    c.seen = Date.now(); this.paths(c, 'к гостю');
    setTimeout(() => { if (!c.open && !c.pid && !this.dead) { trace('сеть', 'гость стучится, но канал не открылся'); this.on.stuck?.(); } }, 15000);
    c.on('iceStateChanged', s => trace('сеть', `канал к гостю: ${s}`));
    c.on('data', d => { c.seen = Date.now(); this.read(c, d); });
    c.on('close', () => this.lose(c));
  }
  lose(c) { if (c.pid && this.conns.get(c.pid) === c) { trace('сеть', 'гость пропал'); this.conns.delete(c.pid); this.on.gone?.(c.pid); } }
  read(from, raw) {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'ping') { this.send({ t: 'pong' }); return; }
    if (m.t === 'pong') return;
    if (this.host) {
      if (m.t === 'hello') {
        const pid = String(m.pid || '').slice(0, 40);
        if (!pid) return;
        const old = this.conns.get(pid);
        from.pid = pid; from.mark = { log: 0, speech: 0 };
        if (!this.on.guest({ pid, name: m.name, peer: String(m.peer || '').slice(0, 80) })) { from.send(JSON.stringify({ t: 'full' })); setTimeout(() => from.close(), 800); return; }
        this.conns.set(pid, from); trace('сеть', 'гость подключился');
        if (old && old !== from) { old.pid = null; old.close(); }
        this.on.welcome?.(pid);
        return;
      }
      if (from.pid && this.conns.get(from.pid) === from) this.on.message(from.pid, m);
    } else this.on.message('host', m);
  }
  /** Гость шлёт хозяину, хозяин шлёт всем или одному. */
  send(m, pid) {
    const text = JSON.stringify(m), put = c => { if (c?.open) try { c.send(text); } catch { /* канал закрывается */ } };
    if (!this.host) return put(this.conns.get('host'));
    if (pid) put(this.conns.get(pid)); else this.conns.forEach(put);
  }
  tick() {
    if (this.host) { this.send({ t: 'ping' }); for (const c of this.conns.values()) if (Date.now() - c.seen > 16000) { c.close(); this.lose(c); } }
    else if (this.conns.has('host') && Date.now() - this.lastSeen > 14000) { this.conns.delete('host'); this.conn?.close(); this.on.status('lost'); this.redial(300); }
    this.mesh();
  }

  // ——— голос ———
  setStream(stream) { this.stream = stream; for (const [k, c] of [...this.calls]) if (c.kind === 'voice') { c.call.close(); this.calls.delete(k); } this.mesh(); }
  setMasterStream(stream) { this.masterStream = stream; this.mesh(); }
  setRoster(list) { this.roster = list; this.mesh(); }
  /** Звонит тот, у кого адрес меньше по алфавиту: так пара не позвонит друг другу дважды. */
  mesh() {
    if (this.dead || !this.stream || !this.id || this.peer.disconnected) return;
    for (const p of this.roster) {
      if (!p.peer || p.peer === this.id || !p.online) continue;
      if (this.id < p.peer && !this.calls.has('voice:' + p.peer)) this.ring(p, 'voice', this.stream);
      if (this.host && this.masterStream && !this.calls.has('master:' + p.peer)) this.ring(p, 'master', this.masterStream);
    }
    const alive = new Set(this.roster.filter(p => p.online).map(p => p.peer));
    for (const [k, c] of [...this.calls]) if (!alive.has(k.slice(k.indexOf(':') + 1))) { c.call.close(); this.end(k); }
  }
  ring(p, kind, stream) { const call = this.peer.call(p.peer, stream, { metadata: { kind, pid: this.me().pid }, ...(this.relay && { sdpTransform: thrifty }) }); if (call) this.hold(call, kind, p.pid, kind + ':' + p.peer); }
  answer(call) {
    const kind = call.metadata?.kind === 'master' ? 'master' : 'voice', who = this.roster.find(p => p.peer === call.peer)?.pid || String(call.metadata?.pid || '');
    call.answer(kind === 'voice' ? this.stream : undefined, this.relay ? { sdpTransform: thrifty } : {});
    this.hold(call, kind, who, kind + ':' + call.peer);
  }
  hold(call, kind, pid, key) {
    this.calls.get(key)?.call.close();
    const item = { call, kind, pid, born: Date.now() };
    this.calls.set(key, item);
    call.on('stream', s => { if (item.sid === s.id) return; item.sid = s.id; this.on.stream(kind === 'master' ? 'master' : pid, s, kind); });
    const end = () => { if (this.calls.get(key) === item) this.end(key); };
    call.on('close', end); call.on('error', end);
    call.on('iceStateChanged', s => { item.ice = s; trace('звонок', `${kind} ${s}`); this.on.voice?.(); if (s === 'failed') { call.close(); end(); } });
    if (!item.sid) setTimeout(() => { if (this.calls.get(key) === item && !item.sid && kind === 'voice') { call.close(); end(); } }, 15000);
  }
  /** Слышно ли этого игрока: голос соединился, ещё соединяется или не проходит. */
  hears(pid) {
    const c = [...this.calls.values()].find(x => x.kind === 'voice' && x.pid === pid);
    if (c && ['connected', 'completed'].includes(c.ice)) { this.mute?.delete(pid); return true; }
    this.mute ||= new Map(); if (!this.mute.has(pid)) this.mute.set(pid, Date.now());
    return Date.now() - this.mute.get(pid) < 9000;
  }
  end(key) { const c = this.calls.get(key); this.calls.delete(key); if (c?.sid) this.on.streamEnd?.(c.kind === 'master' ? 'master' : c.pid); }
}
