// GitHub Pages разрешает браузеру хранить файлы 10 минут. После обновления сайта часть файлов могла бы остаться старой,
// а часть стать новой, и страница бы сломалась. Поэтому код и стили каждый раз сверяем с сервером.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !/\.(js|mjs|css)$/.test(url.pathname)) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(() => fetch(e.request)));
});
