// Звук: микрофон, голоса друзей, голос мастера и индикаторы «кто говорит».
import { trace } from './trace.js';

export class Sound {
  constructor() { this.ctx = null; this.nodes = new Map(); this.volume = { voice: 1, master: 1 }; this.local = null; this.micOk = false; this.muted = false; this.device = ''; this.people = {}; this.gagged = false; }

  /** Вызывать из клика: иначе браузер не даст включить звук. */
  async init() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.fx = this.ctx.createGain(); this.fx.gain.value = 0.35; this.fx.connect(this.ctx.destination);
      this.worklet = this.ctx.audioWorklet.addModule(new URL('./worklet.js', import.meta.url)).then(() => true, () => false);
    }
    if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise(r => setTimeout(r, 600))]);
    return this.ctx;
  }
  async openMic() {
    await this.init();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, ...(this.device && { deviceId: { ideal: this.device } }) } });
      const tr = s.getAudioTracks()[0]; trace('микрофон', `открыт: ${tr?.label || 'без имени'}`); this.device = tr?.getSettings?.().deviceId || this.device;
      this.local?.getTracks().forEach(t => t.stop());
      this.local = s; this.micOk = true; this.micError = '';
      s.getAudioTracks().forEach(t => { t.enabled = !this.muted && !this.gagged; });
    } catch (e) {
      this.micOk = false; trace('микрофон', `${e.name} ${e.message}`);
      this.micError = e.name === 'NotAllowedError' ? 'denied' : e.name === 'NotFoundError' ? 'none' : 'busy';
      if (!this.local) { const d = this.ctx.createMediaStreamDestination(); this.local = d.stream; }   // тихая дорожка, чтобы слышать остальных
    }
    this.watch('me', this.local);
    return this.micOk;
  }
  async mics() { try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId); } catch { return []; } }
  mute(on) { this.muted = on; this.applyMic(); }
  /** Безмолвие в игре: микрофон молчит, что бы ни было нажато на кнопке. */
  gag(on) { if (!!this.gagged === on) return false; this.gagged = on; this.applyMic(); return true; }
  applyMic() { if (this.micOk) this.local.getAudioTracks().forEach(t => { t.enabled = !this.muted && !this.gagged; }); }

  /** Следит за громкостью дорожки, не воспроизводя её. */
  watch(id, stream) {
    this.drop(id);
    const src = this.ctx.createMediaStreamSource(stream), an = this.ctx.createAnalyser();
    an.fftSize = 512; src.connect(an);
    this.nodes.set(id, { src, an, buf: new Uint8Array(an.fftSize), stream });
    return this.nodes.get(id);
  }
  /** Включает чужой голос в наушники. kind: voice или master. */
  play(id, stream, kind) {
    const n = this.watch(id, stream), el = new Audio();
    el.srcObject = stream; el.autoplay = true; el.playsInline = true; n.el = el; n.kind = kind; n.id = id; this.applyVolume(n); el.play().catch(() => { this.blocked = true; });
    return n;
  }
  drop(id) {
    const n = this.nodes.get(id);
    if (!n) return;
    try { n.src.disconnect(); } catch { /* уже отключён */ }
    n.tap?.disconnect(); n.amp?.disconnect(); if (n.el) { n.el.pause(); n.el.srcObject = null; }
    this.nodes.delete(id);
  }
  setVolume(kind, v) { this.volume[kind] = v; for (const n of this.nodes.values()) if (n.kind === kind) this.applyVolume(n); if (kind === 'master' && this.voice) this.voice.gain.gain.value = v; }
  /** Громкость одного игрока: от 0 до 2. Громче обычного браузер умеет только через усилитель. */
  setPerson(pid, v) { this.people[pid] = v; const n = this.nodes.get(pid); if (n) this.applyVolume(n); }
  applyVolume(n) {
    if (!n.el) return;
    const v = this.volume[n.kind] * (n.kind === 'voice' ? this.people[n.id] ?? 1 : 1);
    if (v === 1 && !n.amp) return;
    if (!n.amp) { n.amp = this.ctx.createGain(); n.src.connect(n.amp).connect(this.ctx.destination); n.el.muted = true; }
    n.amp.gain.value = v;
  }
  unblock() { this.ctx?.resume(); for (const n of this.nodes.values()) n.el?.play().catch(() => {}); this.blocked = false; }
  level(id) {
    const n = this.nodes.get(id);
    if (!n) return 0;
    n.an.getByteTimeDomainData(n.buf);
    let s = 0; for (const v of n.buf) s += (v - 128) ** 2;
    return Math.min(1, Math.sqrt(s / n.buf.length) / 26);
  }
  /** Отдаёт звук дорожки кусочками для распознавания. */
  async tap(id, onChunk) {
    const n = this.nodes.get(id);
    if (!n || !(await this.worklet)) return false;
    n.tap?.disconnect();
    n.tap = new AudioWorkletNode(this.ctx, 'tap', { numberOfOutputs: 0 });
    n.tap.port.onmessage = e => onChunk(e.data.pcm, e.data.rms);
    n.src.connect(n.tap);
    return true;
  }
  get masterVoice() { return this.voice ||= new MasterVoice(this.ctx, this.volume.master); }
}

/** Голос ИИ-мастера: звучит у хозяина комнаты и уходит друзьям отдельной дорожкой. */
class MasterVoice {
  constructor(ctx, volume) {
    this.ctx = ctx; this.gain = ctx.createGain(); this.gain.gain.value = volume; this.gain.connect(ctx.destination);
    this.out = ctx.createMediaStreamDestination(); this.live = new Set(); this.at = 0; this.begin = 0; this.total = 0; this.onEnd = null;
    this.an = ctx.createAnalyser(); this.an.fftSize = 512; this.buf = new Uint8Array(512);
  }
  push(pcm) {
    if (pcm.length < 3) return;
    const b = this.ctx.createBuffer(1, pcm.length, 24000), x = b.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) x[i] = pcm[i] / 32768;
    const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.gain); s.connect(this.out); s.connect(this.an);
    const now = this.ctx.currentTime;
    if (this.at < now) { if (!this.live.size && !this.total) this.begin = now + 0.06; this.at = Math.max(this.at, now + 0.06); }
    s.start(this.at); this.at += b.duration; this.total += b.duration;
    this.live.add(s);
    s.onended = () => { this.live.delete(s); if (!this.live.size) this.onEnd?.(); };
  }
  /** Готовый кусок звука от другого сервиса. Возвращает время начала. */
  play(buf) {
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.connect(this.gain); s.connect(this.out); s.connect(this.an);
    const at = this.at = Math.max(this.at, this.ctx.currentTime + 0.05); s.start(at); this.at += buf.duration; this.live.add(s);
    s.onended = () => { this.live.delete(s); if (!this.live.size) this.onEnd?.(); };
    return at;
  }
  /** Доля сказанного от уже полученного звука. По ней открывается текст. */
  get progress() { return this.total ? Math.min(1, Math.max(0, 1 - (this.at - this.ctx.currentTime) / this.total)) : 0; }
  get playing() { return this.live.size > 0; }
  fresh() { this.total = 0; this.begin = 0; }
  stop() { for (const s of this.live) { s.onended = null; try { s.stop(); } catch { /* ещё не начался */ } } this.live.clear(); this.at = 0; }
  level() { if (!this.playing) return 0; this.an.getByteTimeDomainData(this.buf); let s = 0; for (const v of this.buf) s += (v - 128) ** 2; return Math.min(1, Math.sqrt(s / 512) / 26); }
}
