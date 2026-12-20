// Guarda todos os arquivos no aparelho na primeira visita; depois funciona sem internet.
const CACHE = "bloxorz-hd-v8.1";
const FILES = [
  "./",
  "index.html",
  "app.js",
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png",
  "apple-touch-icon.png",
  "hd71-00",
  "hd71-01",
  "hd71-02",
  "hd71-03",
  "hd71-04",
  "hd71-05",
  "ruffle/ruffle.js",
  "ruffle/ruffle_web_bg.BRTPY7MS.wasm",
  "ruffle/ruffle_web-wasm_mvp_bg.COH7VCQW.wasm",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map(path => new Request(new URL(path, self.location.href), {cache: "reload"})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("bloxorz-hd-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Arquivos pequenos que mudam (página, código, manifesto): rede primeiro, para as correções
// chegarem logo; sem internet, usa a cópia guardada.
// Arquivos grandes (jogo, Ruffle, ícones): do aparelho primeiro, para abrir rápido.
const NETWORK_FIRST = /\/(index\.html|app\.js|manifest\.webmanifest)?$/;

function saveCopy(req, res) {
  if (res.ok && new URL(req.url).origin === location.origin) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
  }
  return res;
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.pathname.includes("/3d/") || url.pathname.includes("/umbra/")) return; // a versão de teste 3D tem o próprio guardador
  if (url.origin === location.origin && (e.request.mode === "navigate" || NETWORK_FIRST.test(url.pathname))) {
    e.respondWith(
      fetch(e.request, { cache: "no-store" }).then((res) => saveCopy(e.request, res))
        .catch(() => caches.match(e.request, {cacheName: CACHE, ignoreSearch: true}).then((hit) => hit || caches.match("index.html")))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request, {cacheName: CACHE, ignoreSearch: true}).then((hit) => hit || fetch(e.request).then((res) => saveCopy(e.request, res)))
  );
});
