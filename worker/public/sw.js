// ============================================================
// SERVICE WORKER OPTIMIZADO — ALARCÓN SEGURIDAD
// Estrategia híbrida: Network-First para datos dinámicos y
// Cache-First para recursos estáticos (CSS, JS, imágenes).
// ============================================================

const CACHE_NAME = 'alarcon-cache-v14';

// Recursos estáticos que se pre-cargan
const STATIC_ASSETS = [
  './Estilos/panel.css',
  './Estilos/variables.css',
  './Estilos/layout.css',
  './Estilos/componentes.css',
  './Estilos/modales.css',
  './Estilos/temas.css',
  './Estilos/analitica.css',
  './Estilos/pwa.css',
  './Estilos/responsive.css',
  './scripts/lib/chart.min.js',
  './scripts/lib/jspdf.umd.min.js',
  './scripts/lib/qrcode.min.js',
  './scripts/lib/html5-qrcode.min.js',
  './scripts/panel.js',
  './scripts/interact.js',
  './assets/img/alarcon_logo.png',
  './manifest.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  // Ignorar peticiones que no sean GET (como POST de marcado, registro o login)
  if (e.request.method !== 'GET') {
    return;
  }

  const url = new URL(e.request.url);

  // Endpoints dinámicos de sincronización y auditoría: SIEMPRE directos a la red
  if (
    url.searchParams.has('sync') ||
    url.searchParams.has('audit_stream') ||
    url.searchParams.has('auditoria') ||
    url.searchParams.has('export')
  ) {
    e.respondWith(fetch(e.request));
    return;
  }

  // Páginas PHP (HTML dinámico): Network-First con fallback a caché si no hay conexión
  if (url.pathname.endsWith('.php') || url.pathname.endsWith('/')) {
    e.respondWith(
      fetch(e.request)
        .then((response) => {
          // Si la respuesta es válida, clonar y actualizar caché
          if (response && response.status === 200) {
            const respClon = response.clone();
            caches.open(CACHE_NAME).then((c) => c.put(e.request, respClon));
          }
          return response;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  // Recursos estáticos (CSS, JS, imágenes, fonts): Cache-First para velocidad instantánea
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((networkResp) => {
        if (networkResp && networkResp.status === 200) {
          const respClon = networkResp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(e.request, respClon));
        }
        return networkResp;
      });
    })
  );
});
