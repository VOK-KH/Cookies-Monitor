<p align="center">
  <img src="resources/logo.png" alt="VOK Cookies" width="128"/>
</p>

<h1 align="center">VOK Cookies</h1>

<p align="center">
  <a href="https://github.com/VOK-KH/Cookies-Monitor"><img src="https://img.shields.io/github/stars/VOK-KH/Cookies-Monitor?style=social" alt="GitHub Stars"></a>
  <a href="https://github.com/VOK-KH/Cookies-Monitor/releases/latest"><img src="https://img.shields.io/github/release/VOK-KH/Cookies-Monitor.svg" alt="Latest release"></a>
  <a style="text-decoration:none"><img src="https://img.shields.io/badge/version-2.0.4-6B5CF0" alt="v2.0.4"/></a>
  <a style="text-decoration:none"><img src="https://img.shields.io/badge/Chrome-Extension-4285F4?logo=googlechrome&logoColor=white" alt="Chrome"/></a>
  <a style="text-decoration:none"><img src="https://img.shields.io/badge/Manifest-V3-00B16A" alt="Manifest V3"/></a>
</p>

<p align="center">
  <strong>Manage, profile, export, and protect cookies — with security insights and multi-format transfer.</strong>
</p>

---

## Preview

<table>
  <tr>
    <td align="center" width="25%"><img src="resources/preview/cookies.jpg" alt="Cookies"/><br/><sub>Cookies</sub></td>
    <td align="center" width="25%"><img src="resources/preview/profiles.jpg" alt="Profiles"/><br/><sub>Profiles</sub></td>
    <td align="center" width="25%"><img src="resources/preview/tools.jpg" alt="Tools"/><br/><sub>Tools</sub></td>
    <td align="center" width="25%"><img src="resources/preview/export.jpg" alt="Export"/><br/><sub>Export</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="resources/preview/import.jpg" alt="Import"/><br/><sub>Import</sub></td>
    <td align="center"><img src="resources/preview/clear.jpg" alt="Clear"/><br/><sub>Clear</sub></td>
    <td align="center"><img src="resources/preview/drop.jpg" alt="Drop"/><br/><sub>Drop</sub></td>
    <td align="center"><img src="resources/preview/drop-error.jpg" alt="Drop error"/><br/><sub>Drop error</sub></td>
  </tr>
</table>

---

## Linked sign-in domains

Some sites sign you in on a **different domain**. Grok is the common case: `grok.com` sends you to `accounts.x.ai`, so the login cookies live on `.x.ai`. If you only move `grok.com` cookies, the site opens but anything that checks your account (like connecting an app) asks you to sign in again.

Linked domains fix this: their cookies travel with the site in **Export**, **Save profile**, **Switch** and **Import**.

<table>
  <tr>
    <td align="center" width="25%"><img src="resources/preview/linked-1-tools.jpg" alt="Step 1: Tools, Linked sign-in domains"/><br/><sub><b>1.</b> Tools → <b>Linked sign-in domains</b></sub></td>
    <td align="center" width="25%"><img src="resources/preview/linked-2-domains.jpg" alt="Step 2: linked domains for grok.com"/><br/><sub><b>2.</b> Check or add domains (<code>x.ai</code> covers <code>accounts.x.ai</code>)</sub></td>
    <td align="center" width="25%"><img src="resources/preview/linked-3-export.jpg" alt="Step 3: export includes linked cookies"/><br/><sub><b>3.</b> Export <b>This site</b> includes them</sub></td>
    <td align="center" width="25%"><img src="resources/preview/linked-4-import.jpg" alt="Step 4: import to original domains"/><br/><sub><b>4.</b> Import puts each cookie back on its <b>original domain</b></sub></td>
  </tr>
</table>

**Move a Grok login to another browser or profile**

1. On **grok.com**, open VOK Cookies → **Export** (scope: *This site*). The line under the scope shows `x.ai` and how many linked cookies are included.
2. Download the `.json` file.
3. In the other browser, open VOK Cookies on any tab, drop the file onto the popup (or **Import**).
4. Keep **Original domains** selected (picked automatically for multi-site files) and press **Import**.
5. Reload grok.com — you are signed in on both `grok.com` and `x.ai`.

**Defaults** (used until you edit the list for that site):

| Site | Linked domain(s) |
|---|---|
| `grok.com` | `x.ai`, `spacexsi.com` |
| `x.ai` | `spacexsi.com` |
| `cursor.com` | `cursor.sh`, `spacexsi.com` |
| `chatgpt.com` | `openai.com` |
| `youtube.com` | `google.com` |

`spacexsi.com` is the xAI/Cursor SSO identity provider (`accounts.spacexsi.com`). A domain includes its subdomains, so `spacexsi.com` also covers `accounts.spacexsi.com`, and `cursor.sh` covers `authenticate.cursor.sh`. A linked domain only adds cookies that exist in the browser, so you must be signed in there when you export.

Add any other domain from **Tools → Linked sign-in domains** or **Edit** in the export sheet; the box suggests domains that already have cookies. A domain includes its subdomains.

> **Note:** cookies are not always the whole login. If a site also keeps tokens in local storage, or ties cookies (e.g. `cf_clearance`) to the browser and IP, you may still need to sign in once.

---

## Features (v2)

| Area | What you get |
|---|---|
| **Cookies** | Search, filters (All / Session / Secure / Tracking), expand, edit, protect, delete |
| **Security** | Live grade + report (HTTPS, Secure, HttpOnly, trackers, expired) |
| **Profiles** | Save the current tab (with linked domains); one-tap switch (protected cookies stay) |
| **Linked domains** | Carry sign-in cookies from another domain (e.g. grok.com + x.ai) |
| **Tools** | Export JSON / Netscape / Header / CSV · import to original domains or this site, merge/replace · cleanup · protected list |
| **i18n** | English + Khmer |
| **Badge** | Live cookie count on the toolbar icon |

---

## Project layout

```
manifest.json
background/background.js     # badge service worker
popup/                       # UI shell (HTML / CSS / app)
src/                         # shared modules
  cookies-api.js
  formats.js                 # serialize / parse (JSON, Netscape, header, CSV)
  i18n.js
  security.js
  storage.js
  trackers.js
  utils.js
icons/
resources/
  preview/                   # README screenshots
dev/                         # preview server, chrome.* mock, screenshot generator (not shipped)
```

---

## Load in Chrome / Edge

1. Open **chrome://extensions** (or **edge://extensions**)
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select this project folder
5. Pin **VOK Cookies** in the toolbar

### Dev preview (no install)

Run the popup in a normal browser tab with a mock `chrome.*` API:

```bash
node dev/serve.mjs
# open http://localhost:5178  (add ?reset=1 to reseed test cookies)
```

### Regenerate README screenshots

```bash
node dev/capture.mjs                # all screenshots in resources/preview/
node dev/capture.mjs export import  # only some
```

Uses your installed Chrome or Edge in headless mode (no npm install; set `CHROME_PATH` to pick a browser). It seeds demo grok.com + x.ai cookies and saves every scene at 2x (760×1160).

---

## Permissions

| Permission | Reason |
|---|---|
| `cookies` | Read / write cookies |
| `activeTab` | Current tab URL |
| `tabs` | Query / reload tabs |
| `storage` | Profiles, protected names, linked domains, language |
| `<all_urls>` | Work on any site, and set cookies on linked / original domains |

---

## Export formats

- **JSON** — re-import in VOK Cookies  
- **Netscape** — `cookies.txt` for curl / wget  
- **Header string** — `name=value; …` for requests  
- **CSV** — open in a spreadsheet  

Profiles JSON still uses `{ "__type": "vok-profiles", "profiles": { … } }`.

---

## Changelog

See [CHANGE.log](./CHANGE.log) for v2.0.4 details.
