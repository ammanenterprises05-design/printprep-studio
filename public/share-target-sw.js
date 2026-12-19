/* Service worker Web Share Target + Offline navigation fallback for reliable Android PWA install */
const SHARE_DB_NAME = 'printprep-share-db';
const SHARE_DB_VERSION = 1;
const STORE_DESK = 'desk-context';
const STORE_FILES = 'shared-files';
const SHELL_CACHE = 'printprep-shell-v2';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
];

function openPrintPrepShareDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_DB_NAME, SHARE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DESK)) {
        db.createObjectStore(STORE_DESK);
      }
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES, { autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.allSettled(
          SHELL_ASSETS.map((asset) =>
            fetch(asset, { cache: 'reload' })
              .then((res) => (res && res.ok ? cache.put(asset, res) : null))
              .catch(() => null)
          )
        )
      )
      .catch(() => null)
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // 1. Web Share Target POST handler (WhatsApp -> Share -> PrintPrep)
  if (req.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(
      (async () => {
        try {
          const formData = await req.formData();
          const incomingFiles = [];
          for (const [, val] of formData.entries()) {
            if (val && typeof val === 'object' && typeof val.arrayBuffer === 'function') {
              incomingFiles.push(val);
            }
          }

          const fileRecords = await Promise.all(
            incomingFiles.slice(0, 15).map(async (f) => ({
              name: f.name || 'shared_file',
              type: f.type || 'application/octet-stream',
              lastModified: f.lastModified || Date.now(),
              buffer: await f.arrayBuffer(),
            }))
          );

          const db = await openPrintPrepShareDb();

          if (fileRecords.length > 0) {
            await new Promise((resolve, reject) => {
              const tx = db.transaction(STORE_FILES, 'readwrite');
              const store = tx.objectStore(STORE_FILES);
              store.clear();
              for (const rec of fileRecords) {
                store.add(rec);
              }
              tx.oncomplete = () => resolve();
              tx.onerror = () => reject(tx.error);
            });
          }

          const deskCtx = await new Promise((resolve) => {
            const tx = db.transaction(STORE_DESK, 'readonly');
            const getReq = tx.objectStore(STORE_DESK).get('active');
            getReq.onsuccess = () => resolve(getReq.result || null);
            getReq.onerror = () => resolve(null);
          });

          db.close();

          const redirectUrl = new URL('/', self.location.origin);
          redirectUrl.searchParams.set('shared', '1');
          if (deskCtx && deskCtx.deskCode) {
            redirectUrl.searchParams.set('send', deskCtx.deskCode);
            if (deskCtx.shopName) redirectUrl.searchParams.set('s', deskCtx.shopName);
            if (deskCtx.whatsappPhone) redirectUrl.searchParams.set('wa', deskCtx.whatsappPhone);
          }
          return Response.redirect(redirectUrl.toString(), 303);
        } catch {
          return Response.redirect('/?shared=1', 303);
        }
      })()
    );
    return;
  }

  // 2. Network-first navigation & shell fallback so start_url ("/") passes offline WebAPK checks on all Android Chrome builds
  if (
    req.method === 'GET' &&
    url.origin === self.location.origin &&
    !url.pathname.startsWith('/api/') &&
    !url.pathname.startsWith('/ws/') &&
    url.pathname !== '/share-target' &&
    (req.mode === 'navigate' || SHELL_ASSETS.includes(url.pathname))
  ) {
    event.respondWith(
      (async () => {
        try {
          const networkRes = await fetch(req);
          if (networkRes && networkRes.ok) {
            const copy = networkRes.clone();
            const cache = await caches.open(SHELL_CACHE);
            await cache.put(req, copy).catch(() => null);
            if (req.mode === 'navigate') {
              const rootCopy = networkRes.clone();
              await cache.put('/', rootCopy).catch(() => null);
            }
          }
          return networkRes;
        } catch {
          const cached =
            (await caches.match(req)) ||
            (await caches.match(url.pathname, { ignoreSearch: true })) ||
            (req.mode === 'navigate'
              ? (await caches.match('/', { ignoreSearch: true })) ||
                (await caches.match('/index.html', { ignoreSearch: true }))
              : undefined);
          if (cached) return cached;

          if (req.mode === 'navigate') {
            return new Response(
              '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PrintPrep Studio</title></head><body style="font-family:sans-serif;padding:24px;text-align:center"><h2>PrintPrep Studio</h2><p>Connect to internet to send files to the shop counter.</p></body></html>',
              { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
            );
          }
          return Response.error();
        }
      })()
    );
  }
});
