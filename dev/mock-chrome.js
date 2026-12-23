/* ─────────────────────────────────────────
   Dev-only mock of the chrome.* APIs the popup uses, so popup.html can run in
   a normal browser tab for previews and manual testing. Not shipped (the
   release zip only packs manifest/popup/background/src/icons).

   Query params:
     ?url=https://www.example.com/app   fake active tab URL
     ?reset=1                           reseed cookies and clear storage
   Inspect state from the console: window.__vokMock.jar
───────────────────────────────────────── */
(function () {
  'use strict';

  const params = new URLSearchParams(location.search);
  const TAB_URL = params.get('url') || 'https://www.example.com/';
  const JAR_KEY = '__vokMockJar';
  const STORE_KEY = '__vokMockStorage';
  const now = () => Date.now() / 1000;

  if (params.get('reset')) {
    localStorage.removeItem(JAR_KEY);
    localStorage.removeItem(STORE_KEY);
  }

  const seed = () => [
    { name: 'session_id', value: 'abc123def456', domain: 'www.example.com', path: '/', secure: true, httpOnly: true, sameSite: 'lax', hostOnly: true, session: true },
    { name: 'prefs', value: 'theme=dark&lang=en', domain: '.example.com', path: '/', secure: true, httpOnly: false, sameSite: 'lax', hostOnly: false, session: false, expirationDate: now() + 86400 * 30 },
    { name: 'prefs', value: 'host-only copy', domain: 'www.example.com', path: '/', secure: false, httpOnly: false, sameSite: 'unspecified', hostOnly: true, session: false, expirationDate: now() + 86400 * 2 },
    { name: 'app_state', value: 'scoped-to-app-path', domain: 'www.example.com', path: '/app', secure: true, httpOnly: false, sameSite: 'strict', hostOnly: true, session: true },
    { name: '_ga', value: 'GA1.2.111.222', domain: '.example.com', path: '/', secure: false, httpOnly: false, sameSite: 'unspecified', hostOnly: false, session: false, expirationDate: now() + 86400 * 400 },
    { name: '_fbp', value: 'fb.1.123.456', domain: '.example.com', path: '/', secure: true, httpOnly: false, sameSite: 'lax', hostOnly: false, session: false, expirationDate: now() + 86400 * 90 },
    { name: 'NID', value: 'google-cookie', domain: '.google.com', path: '/', secure: true, httpOnly: true, sameSite: 'no_restriction', hostOnly: false, session: false, expirationDate: now() + 86400 * 180 },
  ];

  let jar;
  try {
    jar = JSON.parse(localStorage.getItem(JAR_KEY)) || seed();
  } catch {
    jar = seed();
  }
  const saveJar = () => localStorage.setItem(JAR_KEY, JSON.stringify(jar));
  saveJar();

  const bare = (d) => String(d || '').replace(/^\./, '').toLowerCase();
  const domainMatch = (host, c) =>
    c.hostOnly ? host === bare(c.domain) : host === bare(c.domain) || host.endsWith('.' + bare(c.domain));
  const pathMatch = (urlPath, cPath) =>
    urlPath === cPath || urlPath.startsWith(cPath.endsWith('/') ? cPath : cPath + '/');
  const alive = (c) => !c.expirationDate || c.expirationDate > now();

  function matchesUrl(c, url) {
    const u = new URL(url);
    if (c.secure && u.protocol !== 'https:') return false;
    return domainMatch(u.hostname.toLowerCase(), c) && pathMatch(u.pathname || '/', c.path || '/');
  }

  const fail = (msg) => {
    console.warn('[mock chrome.cookies]', msg);
    return null;
  };

  const cookies = {
    async getAll(q = {}) {
      jar = jar.filter(alive);
      if (q.url) return jar.filter((c) => matchesUrl(c, q.url)).map((c) => ({ ...c }));
      if (q.domain) {
        const d = bare(q.domain);
        return jar.filter((c) => bare(c.domain) === d || bare(c.domain).endsWith('.' + d)).map((c) => ({ ...c }));
      }
      return jar.map((c) => ({ ...c }));
    },
    // Mirrors Chrome's main rejection rules so tests catch real failures.
    async set(d) {
      let u;
      try {
        u = new URL(d.url);
      } catch {
        return fail('invalid url ' + d.url);
      }
      const host = u.hostname.toLowerCase();
      if (d.secure && u.protocol !== 'https:') return fail(`secure cookie "${d.name}" needs an https url`);
      if (d.sameSite === 'no_restriction' && !d.secure) return fail(`SameSite=None cookie "${d.name}" must be secure`);
      const hostOnly = !d.domain;
      const domain = hostOnly ? host : '.' + bare(d.domain);
      if (!hostOnly && !(host === bare(d.domain) || host.endsWith('.' + bare(d.domain)))) {
        return fail(`domain ${d.domain} does not match url host ${host}`);
      }
      const c = {
        name: d.name,
        value: d.value ?? '',
        domain,
        path: d.path || '/',
        secure: !!d.secure,
        httpOnly: !!d.httpOnly,
        sameSite: d.sameSite || 'unspecified',
        hostOnly,
        session: !d.expirationDate,
      };
      if (d.expirationDate) c.expirationDate = d.expirationDate;
      jar = jar.filter((x) => !(x.name === c.name && x.domain === c.domain && x.path === c.path));
      if (alive(c)) jar.push(c);
      saveJar();
      fire();
      return { ...c };
    },
    async remove(d) {
      const i = jar.findIndex((c) => c.name === d.name && matchesUrl(c, d.url) && new URL(d.url).pathname.startsWith(c.path));
      // Chrome addresses the cookie by url host + path exactly.
      const u = new URL(d.url);
      const exact = jar.findIndex(
        (c) => c.name === d.name && domainMatch(u.hostname.toLowerCase(), c) && c.path === (u.pathname || '/') && (!c.secure || u.protocol === 'https:'),
      );
      const idx = exact !== -1 ? exact : i;
      if (idx !== -1) {
        jar.splice(idx, 1);
        saveJar();
        fire();
      }
      return { url: d.url, name: d.name };
    },
    onChanged: { addListener() {} },
  };
  function fire() {}

  const store = (() => {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY)) || {};
    } catch {
      return {};
    }
  })();
  const storage = {
    local: {
      async get(key) {
        if (key == null) return { ...store };
        const keys = Array.isArray(key) ? key : [key];
        const out = {};
        keys.forEach((k) => {
          if (k in store) out[k] = store[k];
        });
        return out;
      },
      async set(obj) {
        Object.assign(store, JSON.parse(JSON.stringify(obj)));
        localStorage.setItem(STORE_KEY, JSON.stringify(store));
      },
    },
  };

  const tab = { id: 1, url: TAB_URL, active: true, favIconUrl: '' };
  const tabs = {
    async query() {
      return [{ ...tab }];
    },
    async get() {
      return { ...tab };
    },
    reload() {
      console.info('[mock] tab reload');
    },
    create(o) {
      console.info('[mock] open tab', o?.url);
    },
    onActivated: { addListener() {} },
    onUpdated: { addListener() {} },
  };

  window.chrome = { cookies, storage, tabs, action: { setBadgeText() {}, setBadgeBackgroundColor() {} } };
  window.__vokMock = {
    get jar() {
      return jar;
    },
    reset() {
      jar = seed();
      saveJar();
    },
  };
})();
