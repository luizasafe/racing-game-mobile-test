// Mantém o app instalado sempre na versão publicada, sem nunca abrir pela metade.
// Página: vem da rede, sem cache do navegador. A cópia guardada só é usada sem internet
// (ou com internet lenta) e só é guardada depois que todos os arquivos dela foram salvos.
const CACHE = 'racing-lab-v1';
const PAGE = self.registration.scope;
const ASSETS = `${PAGE}assets/`;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  // A primeira visita carrega antes do serviço existir: guarda a página agora.
  event.waitUntil(fetch(PAGE, { cache: 'no-store' }).then(keep).catch(() => {}));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Guarda a página junto com os arquivos que ela pede e apaga os de versões antigas.
async function keep(response) {
  if (!response.ok) return;
  const html = await response.clone().text();
  const base = new URL(PAGE).pathname;
  const wanted = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((match) => new URL(match[1], PAGE))
    .filter((url) => url.pathname.startsWith(`${base}assets/`))
    .map((url) => url.href);
  const cache = await caches.open(CACHE);
  for (const url of wanted) {
    if (await cache.match(url)) continue;
    const asset = await fetch(url);
    if (!asset.ok) return;
    await cache.put(url, asset);
  }
  await cache.put(PAGE, response);
  for (const request of await cache.keys()) {
    if (request.url.startsWith(ASSETS) && !wanted.includes(request.url)) await cache.delete(request);
  }
}

async function openPage(event) {
  const saved = await caches.match(PAGE);
  const network = fetch(event.request.url, { cache: 'no-store', credentials: 'same-origin' });
  event.waitUntil(network.then((response) => keep(response.clone())).catch(() => {}));
  if (!saved) return network;
  const slow = new Promise((resolve) => setTimeout(() => resolve(saved.clone()), 4000));
  return Promise.race([network.then((response) => (response.ok ? response : saved.clone())), slow])
    .catch(() => saved);
}

async function openAsset(request) {
  const saved = await caches.match(request.url);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await (await caches.open(CACHE)).put(request.url, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const path = `${url.origin}${url.pathname}`;
  if (request.mode === 'navigate' && (path === PAGE || path === `${PAGE}index.html`)) {
    event.respondWith(openPage(event));
  } else if (path.startsWith(ASSETS)) {
    event.respondWith(openAsset(request));
  }
});
