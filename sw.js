const CACHE_VERSION = 'v2.0.0';
const APP_SHELL_CACHE = `nkg-shell-${CACHE_VERSION}`;
const DATA_CACHE = `nkg-data-${CACHE_VERSION}`;
const ACTIVE_CACHES = [APP_SHELL_CACHE, DATA_CACHE];

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './js/app.js',
  './js/districts.js',
  './js/dateLifecycle.js',
  './js/urlValidator.js',
  './js/parser.js',
  './js/reminderEngine.js',
  './js/googleCalendarHelper.js',
  './js/icsCalendarHelper.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png',
];

const DATA_ASSETS = [
  './data/weekend-events.json',
  './data/district-foods.json',
  './data/holidays.json',
  './data/annual-festivals.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(APP_SHELL_CACHE).then((cache) => cache.addAll(APP_SHELL_ASSETS)),
      caches.open(DATA_CACHE).then((cache) => cache.addAll(DATA_ASSETS)),
    ])
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => !ACTIVE_CACHES.includes(key))
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

function isDataRequest(pathname) {
  return (
    pathname.endsWith('/data/weekend-events.json') ||
    pathname.endsWith('/data/district-foods.json') ||
    pathname.endsWith('/data/holidays.json') ||
    pathname.endsWith('/data/annual-festivals.json')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 1. 活動、小吃與假日 JSON：Network-First（有網路抓最新，離線自動退回快取）
  if (isDataRequest(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(DATA_CACHE).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // 2. App 外殼（HTML / CSS / JS / 圖示）：Cache-First（秒開＋完全離線可用）
  event.respondWith(
    caches.match(request, { ignoreSearch: request.mode === 'navigate' }).then((cached) => {
      if (cached) {
        return cached;
      }
      return fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(APP_SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() => {
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return undefined;
        });
    })
  );
});
