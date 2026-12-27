// 앱 파일을 기기에 담아 오프라인에서도 열리게 한다.
// 파일을 고치면 VERSION 을 올린다. 그래야 새 파일을 다시 담는다.
const PREFIX = 'gyeongjosa-';
const VERSION = 'v17';
const CACHE = PREFIX + VERSION;

const FILES = [
  './',
  'index.html',
  'style.css',
  'js/app.js',
  'js/dom.js',
  'js/excel.js',
  'js/ledger.js',
  'js/model.js',
  'js/store.js',
  'js/update.js',
  'js/screens/data.js',
  'js/screens/totals.js',
  'js/screens/list.js',
  'js/screens/person-form.js',
  'js/screens/person.js',
  'js/screens/record.js',
  'vendor/xlsx.mini.min.js',
  'manifest.webmanifest',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // cache: 'reload' - 브라우저의 HTTP 캐시에 남은 옛 파일을 담지 않는다.
    await cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(PREFIX) && name !== CACHE)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request, { ignoreSearch: true });
    return cached ?? fetch(request);
  })());
});
