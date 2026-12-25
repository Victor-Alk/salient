/* Keeps a copy of the game on the phone, so the installed app opens without a connection. Practice against the computer then works, on maps played before; a match with other people needs the server. */
const NAME = 'warblitz-1', MOST = 160;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith('warblitz-') && k !== NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

const ours = (url) => url.origin === location.origin && !url.pathname.includes('/signin/') && !url.pathname.endsWith('/health') && !url.pathname.endsWith('/sw.js');
/* A file in assets/ has a mark of its content in its name, and a song is never replaced under the same name (the server tells the browser the same), so a copy of them never goes stale. */
const fixed = (url) => /\/(assets|music)\//.test(url.pathname);

/* A page is kept once, whatever its address asks for: of several copies the oldest would answer. */
const under = (request) => (request.mode === 'navigate' ? request.url.split('?')[0] : request);

async function keep(request, response) {
  if (!response.ok || response.status === 206) return response;
  try {
    const cache = await caches.open(NAME);
    await cache.put(under(request), response.clone());
    const all = await cache.keys();
    for (const old of all.slice(0, Math.max(0, all.length - MOST))) await cache.delete(old);
  } catch { /* no room for a copy: the game still gets what was just fetched */ }
  return response;
}
const kept = (request) => caches.match(under(request), { cacheName: NAME, ignoreVary: true });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || e.request.headers.has('range') || !ours(url)) return;
  // everything else is asked for first, so that an update arrives at once; the copy is for when nothing answers
  e.respondWith(fixed(url)
    ? kept(e.request).then((copy) => copy ?? fetch(e.request).then((r) => keep(e.request, r)))
    : fetch(e.request).then((r) => keep(e.request, r)).catch(async (error) => { const copy = await kept(e.request); if (copy) return copy; throw error; }));
});

/* The first visit loads its files before this worker is there: the page says which, and they are fetched once more into the copy. */
self.addEventListener('message', (e) => {
  const list = Array.isArray(e.data?.keep) ? e.data.keep : [];
  e.waitUntil((async () => {
    const cache = await caches.open(NAME);
    for (const href of list.slice(0, MOST)) {
      const url = new URL(href, location.href);
      if (!ours(url) || (await cache.match(url.href, { ignoreVary: true }))) continue;
      try { await keep(new Request(url.href), await fetch(url.href)); } catch { /* without a connection there is nothing to keep */ }
    }
  })());
});
