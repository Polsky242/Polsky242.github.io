// Забирает звук микрофона и отдаёт кусочками по 50 мс: 16 кГц, моно, 16 бит.
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.pos = 0; this.sum = 0; this.n = 0; this.out = new Int16Array(800); this.k = 0; this.sq = 0; }
  process(inputs) {
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.sum += ch[i]; this.n++; this.pos++;
      if (this.pos >= this.step) {
        const v = Math.max(-1, Math.min(1, this.sum / this.n));
        this.out[this.k++] = v * 32767; this.sq += v * v; this.pos -= this.step; this.sum = 0; this.n = 0;
        if (this.k === 800) { const pcm = this.out.slice(); this.port.postMessage({ pcm, rms: Math.sqrt(this.sq / 800) }, [pcm.buffer]); this.k = 0; this.sq = 0; }
      }
    }
    return true;
  }
}
registerProcessor('tap', Tap);
