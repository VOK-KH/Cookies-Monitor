// Regenerate every README screenshot in resources/preview/ at 2x.
//
//   node dev/capture.mjs                 # all scenes
//   node dev/capture.mjs export import   # only some
//
// No dependencies: starts dev/serve.mjs, drives a headless Chrome/Edge over the
// DevTools protocol, seeds grok.com + x.ai demo cookies into the chrome.* mock,
// sets up each scene and saves a JPEG. Override the browser with CHROME_PATH.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT = join(ROOT, 'resources', 'preview');
const PORT = Number(process.env.PORT) || 5179;
const BASE = `http://localhost:${PORT}/popup/popup.html`;
const SITE = 'https://grok.com/';
const WIDTH = 380; // popup size, see .app in popup.css
const HEIGHT = 580;
const SCALE = 2;
const QUALITY = 90;

/* ── Scenes: file name → setup run in the page (helpers come from PAGE_HELPERS) ── */
const SCENES = {
  cookies: `tab('cookies')`,
  profiles: `tab('profiles')`,
  tools: `tab('tools')`,
  export: `tab('cookies'); $('#openExportBtn').click()`,
  import: `await importFile()`,
  clear: `$('#clearAllQuickBtn').click()`,
  drop: `drag('dragenter', 'grok.com-cookies.json', 'application/json')`,
  'drop-error': `drag('drop', 'screenshot.png', 'image/png')`,
  'linked-1-tools': `tab('tools'); ring($('#openLinkedBtn').closest('.tool-card'))`,
  'linked-2-domains': `tab('tools'); $('#openLinkedBtn').click(); await sleep(400); ring($('.domain-chip'))`,
  'linked-3-export': `tab('cookies'); $('#openExportBtn').click(); await sleep(200); ring($('.linked-line'))`,
  'linked-4-import': `await importFile(); ring($('[data-target]').closest('.seg').parentElement); ring($('.import-target'))`,
};

/* Runs in the popup page before each scene. */
const PAGE_HELPERS = `
  const $ = (s) => document.querySelector(s);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const tab = (t) => $('[data-tab="' + t + '"]').click();
  if (!document.getElementById('cap-style')) {
    const st = document.createElement('style');
    st.id = 'cap-style';
    st.textContent = '.cap-ring{outline:2.5px solid #F5B942!important;outline-offset:3px;border-radius:14px;box-shadow:0 0 0 7px rgba(245,185,66,.18)!important}'
      + '*{caret-color:transparent!important}';
    document.head.appendChild(st);
  }
  const ring = (el) => el && el.classList.add('cap-ring');
  const drag = (type, name, mime) => {
    const dt = new DataTransfer();
    dt.items.add(new File(['{}'], name, { type: mime }));
    $('#app').dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
  };
  const importFile = async () => {
    const fm = await import('/src/formats.js');
    const text = fm.serializeCookies(await chrome.cookies.getAll({}), 'json');
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'grok.com-cookies.json', { type: 'application/json' }));
    const input = $('#importFileQuick');
    input.files = dt.files;
    input.dispatchEvent(new Event('change'));
    await sleep(400);
  };
`;

/* Demo data: grok.com signs in on x.ai, two profiles, one protected cookie. */
const SEED = `
  for (const c of await chrome.cookies.getAll({})) {
    await chrome.cookies.remove({ url: 'https://' + c.domain.replace(/^\\./, '') + c.path, name: c.name });
  }
  const d = (n) => Date.now() / 1000 + 86400 * n;
  const rows = [
    ['sso', 'eyJhbGciOiJIUzI1NiJ9.grok', '.grok.com', true, 'lax', d(30)],
    ['sso-rw', 'eyJhbGciOiJIUzI1NiJ9.rw', '.grok.com', true, 'lax', d(30)],
    ['i18nextLng', 'en', 'grok.com', false, 'lax', null],
    ['x-userid', '7c1f0e2a-91b4', 'grok.com', false, 'strict', d(365)],
    ['_ga', 'GA1.1.204816.1766470000', '.grok.com', false, 'lax', d(400)],
    ['mp_ac', '%7B%22distinct_id', '.grok.com', false, 'lax', d(365)],
    ['sso', 'eyJhbGciOiJIUzI1NiJ9.xai', '.x.ai', true, 'lax', d(30)],
    ['sso-rw', 'eyJhbGciOiJIUzI1NiJ9.xrw', '.x.ai', true, 'lax', d(30)],
    ['session', 's%3Aacct.9f3b', 'accounts.x.ai', true, 'lax', null],
    ['cf_clearance', 'Qw3xR.1766470000', '.x.ai', true, 'no_restriction', d(365)],
  ];
  for (const [name, value, domain, httpOnly, sameSite, exp] of rows) {
    await chrome.cookies.set({
      url: 'https://' + domain.replace(/^\\./, '') + '/', name, value, path: '/',
      domain: domain.startsWith('.') ? domain : undefined,
      secure: true, httpOnly, sameSite, expirationDate: exp || undefined,
    });
  }
  const all = await chrome.cookies.getAll({});
  const now = Date.now();
  await chrome.storage.local.set({
    profiles: {
      p_1: { id: 'p_1', name: 'Personal', domain: 'grok.com', savedAt: new Date(now - 2 * 3600e3).toISOString(), linkedDomains: ['x.ai'], cookies: all },
      p_2: { id: 'p_2', name: 'Work', domain: 'grok.com', savedAt: new Date(now - 3 * 86400e3).toISOString(), linkedDomains: ['x.ai'], cookies: all.slice(0, 7) },
    },
    activeProfileId: 'p_1',
    protectedCookies: { 'grok.com': ['sso'] },
    lang: 'en',
  });
`;

/* ── Browser ───────────────────────────────── */
function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('No Chrome/Edge found. Set CHROME_PATH to a Chromium-based browser.');
  return found;
}

function launch(exe, profileDir) {
  const proc = spawn(exe, [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--force-color-profile=srgb',
    'about:blank',
  ]);
  return new Promise((ok, fail) => {
    let err = '';
    const timer = setTimeout(() => fail(new Error('Browser did not start:\n' + err)), 20000);
    proc.stderr.on('data', (chunk) => {
      err += chunk;
      const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        ok({ proc, ws: m[1] });
      }
    });
    proc.on('exit', (code) => fail(new Error(`Browser exited (${code}):\n${err}`)));
  });
}

/* Minimal DevTools protocol client over Node's built-in WebSocket. */
function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { ok, fail } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? fail(new Error(msg.error.message)) : ok(msg.result);
    } else if (msg.method) {
      listeners.forEach((l) => l(msg));
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      pending.set(++id, { ok, fail });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  const once = (method, sessionId) =>
    new Promise((ok) => {
      const l = (msg) => {
        if (msg.method === method && msg.sessionId === sessionId) {
          listeners.splice(listeners.indexOf(l), 1);
          ok(msg.params);
        }
      };
      listeners.push(l);
    });
  return new Promise((ok, fail) => {
    ws.onopen = () => ok({ send, once, close: () => ws.close() });
    ws.onerror = () => fail(new Error('Could not connect to ' + url));
  });
}

/* ── Main ──────────────────────────────────── */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {
      /* not up yet */
    }
    await sleep(100);
  }
  throw new Error('Preview server did not start on port ' + PORT);
}

async function main() {
  const wanted = process.argv.slice(2);
  const unknown = wanted.filter((n) => !(n in SCENES));
  if (unknown.length) throw new Error(`Unknown scene(s): ${unknown.join(', ')}\nScenes: ${Object.keys(SCENES).join(', ')}`);
  const names = wanted.length ? wanted : Object.keys(SCENES);

  process.env.PORT = String(PORT);
  await import('./serve.mjs');
  await waitForServer();

  const exe = findBrowser();
  const profileDir = mkdtempSync(join(tmpdir(), 'vok-capture-'));
  const { proc, ws } = await launch(exe, profileDir);
  console.log('Browser:', exe);

  let cdp;
  try {
    cdp = await connect(ws);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const page = (method, params) => cdp.send(method, params, sessionId);
    await page('Page.enable');
    await page('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: SCALE, mobile: false });
    await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });

    const goto = async (url) => {
      const loaded = cdp.once('Page.loadEventFired', sessionId);
      await page('Page.navigate', { url });
      await loaded;
    };
    const run = async (code) => {
      const res = await page('Runtime.evaluate', {
        expression: `(async () => { ${code} })()`,
        awaitPromise: true,
        userGesture: true,
      });
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      return res.result?.value;
    };
    const ready = () =>
      run(`for (let i = 0; i < 100; i++) {
             if (/cookie/.test(document.getElementById('siteCount')?.textContent || '')) break;
             await new Promise((r) => setTimeout(r, 50));
           }
           // give the site favicon a moment to load
           const img = document.getElementById('siteFavicon');
           for (let i = 0; i < 30 && img && !img.complete; i++) await new Promise((r) => setTimeout(r, 50));`);

    await goto(`${BASE}?reset=1&url=${encodeURIComponent(SITE)}`);
    await run(SEED);

    for (const name of names) {
      await goto(`${BASE}?url=${encodeURIComponent(SITE)}`);
      await ready();
      await run(PAGE_HELPERS + SCENES[name]);
      await sleep(500); // sheet / overlay animations
      await run(`document.activeElement?.blur(); document.getElementById('toastWrap')?.classList.remove('show');`);
      await sleep(150);
      const { data } = await page('Page.captureScreenshot', { format: 'jpeg', quality: QUALITY });
      const file = join(OUT, `${name}.jpg`);
      writeFileSync(file, Buffer.from(data, 'base64'));
      console.log(`  ✓ ${name}.jpg  (${WIDTH * SCALE}×${HEIGHT * SCALE})`);
    }
  } finally {
    cdp?.close();
    proc.kill();
    await sleep(300);
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch {
      /* browser may still hold files briefly */
    }
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err.message || err);
    process.exit(1);
  },
);
