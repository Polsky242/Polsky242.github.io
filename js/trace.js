// Короткий журнал связи: по нему можно понять, что сломалось. Ключи и речь игроков сюда не попадают.
const lines = [];

export function trace(where, what = '') {
  const text = String(what).replace(/(AIza|AQ\.|auth_tokens\/)[\w.-]+/g, '$1…').replace(/\b(sk|gsk|pk)[-_][\w-]{6,}/g, '$1-…').slice(0, 220);
  lines.push(`${new Date().toISOString().slice(11, 19)} ${where}: ${text}`);
  if (lines.length > 900) lines.shift();
}
export const traceText = () => [`${new Date().toISOString().slice(0, 10)} ${navigator.userAgent}`, ...lines].join('\n');

addEventListener('error', e => trace('ошибка', `${e.message} ${String(e.filename || '').split('/').pop()}:${e.lineno}`));
addEventListener('unhandledrejection', e => trace('ошибка', e.reason?.message || e.reason));
