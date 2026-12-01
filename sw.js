// Minimal service worker so the site can be installed as an app.
// It deliberately does NOT cache pages, so every deploy is seen immediately.
// When offline, it shows a small friendly page instead of the browser error.
const OFFLINE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline · Jesus Christ The Truth</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;text-align:center;padding:24px;
background:radial-gradient(120% 70% at 50% -10%,#5a4a7a,#090f2e 60%);color:#ece7d8;font-family:Georgia,serif}h1{color:#f6d98b;font-weight:400;letter-spacing:.1em}
button{margin-top:18px;padding:12px 26px;border-radius:999px;border:0;background:#f6d98b;color:#1d1404;font-size:1rem}</style></head>
<body><main><h1>✝ You are offline</h1><p>“Be still, and know that I am God.” — Psalm 46:10</p><p>Reconnect to the internet to continue.</p>
<button onclick="location.reload()">Try again</button></main></body></html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
    if (event.request.mode !== 'navigate') return; // let the browser handle everything else normally
    event.respondWith(fetch(event.request).catch(() =>
        new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
