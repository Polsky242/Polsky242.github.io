// Выбор ИИ для мастера: Gemini Live, другой сервис или модель на своём компьютере.
import { html, useEffect, useState, Choice } from './kit.js';
import { LOCALS, PRESETS, listModels, ruVoices } from '../brain.js';

const Text = ({ label, value, set, type, list, hint, id }) => html`<label class="field"><span>${label}</span><input id=${id} type=${type || 'text'} autocomplete="off" spellcheck="false" list=${list} value=${value || ''} placeholder=${hint || ''} onInput=${e => set(e.target.value.trim())} /></label>`;
const Copy = ({ text }) => { const [ok, set] = useState(false); return html`<div class="cmd"><code>${text}</code><button type="button" class="btn small" onClick=${() => navigator.clipboard.writeText(text).then(() => { set(true); setTimeout(() => set(false), 1800); }, () => {})}>${ok ? 'Готово' : 'Копировать'}</button></div>`; };

export function BrainForm({ brain: b, set, gemKey, setGemKey }) {
  const local = b.kind === 'local', list = local ? LOCALS : PRESETS, p = list.find(x => x.id === b.preset), tts = b.tts || { kind: 'browser' }, stt = b.stt || { kind: 'browser' };
  const [models, setModels] = useState(null), [voices, setVoices] = useState(ruVoices);
  useEffect(() => { const f = () => setVoices(ruVoices()); window.speechSynthesis?.addEventListener?.('voiceschanged', f); return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', f); }, []);
  const go = kind => { if (kind === b.kind) return; setModels(null); const x = (kind === 'local' ? LOCALS : PRESETS)[0]; set(kind === 'gemini' ? { kind } : { kind, preset: x.id, base: x.base, key: '', model: '', tts: { kind: 'browser' }, stt: { kind: 'browser' } }); };
  const pick = x => { setModels(null); set({ preset: x.id, base: x.base, key: '', model: '' }); };
  const load = async () => { setModels({ wait: true }); try { const l = await listModels(b); setModels({ l }); if (!b.model && l.length === 1) set({ model: l[0] }); } catch (e) { setModels({ bad: e.message }); } };
  const own = (k, extra) => ({ kind: k, ...(k === 'api' && { base: b.base, key: b.key, ...extra }) });
  return html`<h3>Какой ИИ</h3>
    <div class="picks three brains"><${Choice} on=${b.kind === 'gemini'} title="Gemini Live" onClick=${() => go('gemini')} /><${Choice} on=${b.kind === 'api'} title="Другой сервис" onClick=${() => go('api')} /><${Choice} on=${local} title="Мой компьютер" onClick=${() => go('local')} /></div>
    ${b.kind !== 'gemini' && html`<div class="key brain">
      <div class="picks">${list.map(x => html`<${Choice} key=${x.id} on=${x.id === b.preset} title=${x.name} onClick=${() => pick(x)} />`)}</div>
      ${p?.note && html`<p class="hint">${p.name}: ${p.note}.</p>`}
      <${Text} id="ai-base" label="Адрес" value=${b.base} set=${v => set({ base: v })} hint="https://…/v1" />
      ${!local && html`<${Text} id="ai-key" label="Ключ" type="password" value=${b.key} set=${v => set({ key: v })} />`}
      <div class="with"><${Text} id="ai-model" label="Модель" value=${b.model} set=${v => set({ model: v })} list="ai-models" hint=${local ? 'например, qwen3.5:9b' : ''} /><button type="button" class="btn" disabled=${!b.base || models?.wait} onClick=${load}>${models?.wait ? 'Ищу…' : 'Показать список'}</button></div>
      <datalist id="ai-models">${(models?.l || []).map(m => html`<option key=${m} value=${m} />`)}</datalist>
      ${models?.l && html`<p class="good">Связь есть, моделей: ${models.l.length}. Начни вводить название.</p>`}${models?.bad && html`<p class="warn">${models.bad}</p>`}
      <p class="hint">Модель должна уметь вызывать инструменты (tools): через них мастер бросает кубики. ${local ? '' : 'Ключ хранится только в этом браузере и уходит только по этому адресу.'}</p>
      ${b.preset === 'ollama' && html`<details><summary>Как подготовить Ollama на Windows</summary><div class="read"><p>1. Разреши этому сайту обращаться к модели:</p><${Copy} text=${`setx OLLAMA_ORIGINS "${location.origin}"`} /><p>2. Дай модели память побольше, иначе она забудет правила:</p><${Copy} text="setx OLLAMA_CONTEXT_LENGTH 16384" /><p>3. Закрой Ollama через значок у часов и запусти снова. Скачай модель:</p><${Copy} text="ollama pull qwen3.5:9b" /><p>Если видеопамяти не хватает и ответы медленные, возьми qwen3.5:4b. Браузер спросит про доступ к локальной сети, разреши.</p></div></details>`}
      ${b.preset === 'lmstudio' && html`<details><summary>Как подготовить LM Studio</summary><div class="read"><p>Загрузи модель с поддержкой tools и длиной контекста от 16384. Во вкладке Developer запусти сервер и включи Enable CORS. Браузер спросит про доступ к локальной сети, разреши.</p></div></details>`}
      <h3>Чем он говорит</h3>
      <div class="picks two"><${Choice} big on=${tts.kind !== 'api'} title="Голос браузера" note="бесплатно, у каждого игрока свой" onClick=${() => set({ tts: { kind: 'browser' } })} /><${Choice} big on=${tts.kind === 'api'} title="Голос по API" note="живее, обычно платно" onClick=${() => set({ tts: own('api', { model: p?.voice?.[0] || '', voice: p?.voice?.[1] || '' }) })} /></div>
      ${tts.kind === 'api' ? html`<div class="form"><${Text} label="Адрес" value=${tts.base} set=${v => set({ tts: { ...tts, base: v } })} /><${Text} label="Ключ" type="password" value=${tts.key} set=${v => set({ tts: { ...tts, key: v } })} /><${Text} id="tts-model" label="Модель" value=${tts.model} set=${v => set({ tts: { ...tts, model: v } })} /><${Text} id="tts-voice" label="Голос" value=${tts.voice} set=${v => set({ tts: { ...tts, voice: v } })} /></div>`
      : voices.length > 1 ? html`<label class="field"><span>Голос</span><select value=${tts.name || voices[0].name} onChange=${e => set({ tts: { kind: 'browser', name: e.target.value } })}>${voices.map(v => html`<option key=${v.name} value=${v.name}>${v.name}</option>`)}</select></label>` : !voices.length && html`<p class="hint">Русских голосов в этом браузере не нашлось. Мастера будет видно только текстом.</p>`}
      <h3>Чем он слышит</h3>
      <div class="picks"><${Choice} big on=${stt.kind === 'browser'} title="Браузер" note="бесплатно, всем нужен Chrome или Edge" onClick=${() => set({ stt: { kind: 'browser' } })} /><${Choice} big on=${stt.kind === 'gemini'} title="Google" note="точнее, нужен ключ Gemini" onClick=${() => set({ stt: { kind: 'gemini' } })} /><${Choice} big on=${stt.kind === 'api'} title="По API" note="Whisper, в том числе локальный" onClick=${() => set({ stt: own('api', { model: p?.ears || '' }) })} /></div>
      ${stt.kind === 'gemini' && html`<${Text} id="stt-gem" label="Ключ Gemini" type="password" value=${gemKey} set=${setGemKey} />`}
      ${stt.kind === 'api' && html`<div class="form"><${Text} label="Адрес" value=${stt.base} set=${v => set({ stt: { ...stt, base: v } })} /><${Text} label="Ключ" type="password" value=${stt.key} set=${v => set({ stt: { ...stt, key: v } })} /><${Text} id="stt-model" label="Модель" value=${stt.model} set=${v => set({ stt: { ...stt, model: v } })} hint="whisper-1" /></div>`}
    </div>`}`;
}
