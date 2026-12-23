'use strict';

import { isExpiredCookie } from './utils.js';

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function bareDomain(domain) {
  return String(domain || '').replace(/^\./, '');
}

/** True when `host` is `domain` or a subdomain of it. */
export function domainMatches(host, domain) {
  const d = bareDomain(domain).toLowerCase();
  const h = String(host || '').toLowerCase();
  if (!d || !h) return false;
  return h === d || h.endsWith('.' + d);
}

/**
 * Build a URL that addresses this exact cookie (its own domain, path and
 * scheme), so remove/set hit the right cookie even when it is scoped to a
 * sub-path or a parent domain rather than the tab's URL.
 */
export function cookieUrl(c, fallbackUrl = '') {
  const host = c.domain ? bareDomain(c.domain) : hostOf(fallbackUrl);
  if (!host) return fallbackUrl;
  const scheme = c.secure || String(fallbackUrl).startsWith('https:') ? 'https' : 'http';
  return `${scheme}://${host}${c.path || '/'}`;
}

export async function getTabCookies(url) {
  try {
    return await chrome.cookies.getAll({ url });
  } catch {
    return [];
  }
}

/**
 * Set a cookie for the tab at `url`. The cookie's own domain is kept when it
 * belongs to the tab's site (so `.example.com` cookies stay domain cookies);
 * cookies from another site are written as host-only cookies for the tab.
 */
export async function setCookieOnUrl(url, c) {
  const host = hostOf(url);
  const keepDomain = !!c.domain && domainMatches(host, c.domain);
  const base = keepDomain ? bareDomain(c.domain) : host;
  const path = c.path || '/';
  let sameSite = c.sameSite && c.sameSite !== 'unspecified' ? c.sameSite : undefined;
  // SameSite=None is rejected by Chrome unless the cookie is also Secure.
  const secure = !!c.secure || sameSite === 'no_restriction';
  const scheme = secure || url.startsWith('https:') ? 'https' : 'http';

  const cookieData = {
    url: base ? `${scheme}://${base}${path}` : url,
    name: c.name,
    value: c.value ?? '',
    path,
    secure,
    httpOnly: !!c.httpOnly,
  };
  if (keepDomain && String(c.domain).startsWith('.')) {
    cookieData.domain = c.domain;
  }
  if (sameSite) cookieData.sameSite = sameSite;
  if (c.expirationDate && c.expirationDate > Date.now() / 1000) {
    cookieData.expirationDate = c.expirationDate;
  }
  const result = await chrome.cookies.set(cookieData);
  if (!result) throw new Error(`Could not set cookie “${c.name}”`);
  return result;
}

/** Remove one cookie, addressed by its own domain and path. */
export async function removeCookie(c, fallbackUrl) {
  const details = { url: cookieUrl(c, fallbackUrl), name: c.name };
  if (c.storeId) details.storeId = c.storeId;
  const result = await chrome.cookies.remove(details);
  if (!result) throw new Error(`Could not delete cookie “${c.name}”`);
  return result;
}

/**
 * Set a cookie on the domain it was exported from (e.g. `.google.com`), not on
 * the current tab. Cookies with no domain fall back to `fallbackUrl`.
 */
export async function setCookieOnOwnDomain(c, fallbackUrl) {
  if (!c.domain) return setCookieOnUrl(fallbackUrl, c);
  return setCookieOnUrl(`https://${bareDomain(c.domain)}${c.path || '/'}`, c);
}

/** Distinct bare domains in a cookie list, most cookies first. */
export function importDomains(list) {
  const counts = new Map();
  for (const c of list) {
    if (!c.domain) continue;
    const d = bareDomain(c.domain).toLowerCase();
    counts.set(d, (counts.get(d) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => d);
}

/** True when any cookie belongs to a site other than `host`. */
export function hasForeignDomains(list, host) {
  return list.some(
    (c) => c.domain && !domainMatches(host, c.domain) && !domainMatches(bareDomain(c.domain), host),
  );
}

/** Clean a typed domain ("https://Accounts.X.ai/path" → "accounts.x.ai"), or '' if invalid. */
export function normalizeDomainInput(text) {
  let d = String(text || '').trim().toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, '').split(/[/?#:]/)[0].replace(/^\.+/, '').replace(/^www\./, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : '';
}

/** Cookies on a domain and all its subdomains (e.g. x.ai → .x.ai, accounts.x.ai). */
export async function getCookiesUnder(domain) {
  try {
    return await chrome.cookies.getAll({ domain: bareDomain(domain) });
  } catch {
    return [];
  }
}

/** Cookies for linked domains, without duplicates of `exclude` (by name|domain|path). */
export async function getLinkedCookies(domains, exclude = []) {
  const seen = new Set(exclude.map((c) => `${c.name}|${c.domain}|${c.path}`));
  const out = [];
  for (const d of domains) {
    for (const c of await getCookiesUnder(d)) {
      const k = `${c.name}|${c.domain}|${c.path}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(c);
    }
  }
  return out;
}

/** Every domain that has cookies in the browser, for suggestions. */
export async function getAllCookieDomains() {
  try {
    const all = await chrome.cookies.getAll({});
    const counts = new Map();
    all.forEach((c) => {
      const d = bareDomain(c.domain).toLowerCase();
      counts.set(d, (counts.get(d) || 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => d);
  } catch {
    return [];
  }
}

/** All cookies stored for exactly this domain (host-only or `.domain`). */
export async function getDomainCookies(domain) {
  const bare = bareDomain(domain).toLowerCase();
  try {
    const all = await chrome.cookies.getAll({ domain: bare });
    return all.filter((c) => bareDomain(c.domain).toLowerCase() === bare);
  } catch {
    return [];
  }
}

/**
 * Apply cookies. With `ownDomain`, each cookie is written to the domain it was
 * exported from; otherwise everything goes onto the tab at `url`.
 * `isProtected(c)` lets callers keep protected cookies untouched.
 */
export async function applyCookies(
  url,
  list,
  { skipNames = new Set(), ownDomain = false, isProtected = null } = {},
) {
  let applied = 0;
  let failed = 0;
  let skipped = 0;
  for (const c of list) {
    if (isProtected ? isProtected(c) : skipNames.has(c.name)) continue;
    // Writing an already-expired cookie would delete it (or, without an
    // expiry, resurrect it as a session cookie) — skip it instead.
    if (isExpiredCookie(c)) {
      skipped++;
      continue;
    }
    try {
      if (ownDomain) await setCookieOnOwnDomain(c, url);
      else await setCookieOnUrl(url, c);
      applied++;
    } catch {
      failed++;
    }
  }
  return { applied, failed, skipped };
}

export async function removeCookies(url, list) {
  let removed = 0;
  for (const c of list) {
    try {
      await removeCookie(c, url);
      removed++;
    } catch {
      /* ignore */
    }
  }
  return removed;
}
