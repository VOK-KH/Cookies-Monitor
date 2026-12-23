'use strict';

import { isExpiredCookie } from './utils.js';
import { isTrackingCookie } from './trackers.js';

export const EXPORT_FORMATS = [
  { id: 'json', label: 'JSON', desc: 'Re-import in VOK Cookies', ext: 'json', mime: 'application/json' },
  { id: 'netscape', label: 'Netscape', desc: 'cookies.txt for curl, wget', ext: 'txt', mime: 'text/plain' },
  { id: 'header', label: 'Header string', desc: 'name=value; for requests', ext: 'txt', mime: 'text/plain' },
  { id: 'csv', label: 'CSV', desc: 'Open in a spreadsheet', ext: 'csv', mime: 'text/csv' },
];

function domainFor(c, fallback) {
  return c.domain || fallback || '';
}

export function serializeCookies(list, fmt, domain) {
  const d = domain || 'localhost';
  if (fmt === 'json') {
    return JSON.stringify(
      list.map((c) => ({
        name: c.name,
        value: c.value,
        domain: domainFor(c, d),
        path: c.path || '/',
        secure: !!c.secure,
        httpOnly: !!c.httpOnly,
        sameSite: c.sameSite,
        session: !c.expirationDate,
        expirationDate: c.expirationDate || undefined,
      })),
      null,
      2,
    );
  }
  if (fmt === 'netscape') {
    return (
      '# Netscape HTTP Cookie File\n' +
      list
        .map((c) => {
          // Leading dot = domain cookie (sent to subdomains); otherwise host-only.
          const dom = domainFor(c, d);
          const includeSubdomains = dom.startsWith('.');
          return [
            (c.httpOnly ? '#HttpOnly_' : '') + dom,
            includeSubdomains ? 'TRUE' : 'FALSE',
            c.path || '/',
            c.secure ? 'TRUE' : 'FALSE',
            c.expirationDate ? Math.round(c.expirationDate) : 0,
            c.name,
            c.value,
          ].join('\t');
        })
        .join('\n') +
      '\n'
    );
  }
  if (fmt === 'header') {
    return list.map((c) => c.name + '=' + c.value).join('; ');
  }
  const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  return (
    'name,value,domain,path,secure,httpOnly,expires\n' +
    list
      .map((c) =>
        [
          q(c.name),
          q(c.value),
          q(domainFor(c, d)),
          q(c.path || '/'),
          c.secure,
          c.httpOnly,
          c.expirationDate ? Math.round(c.expirationDate) : 'session',
        ].join(','),
      )
      .join('\n')
  );
}

export function filterExportList(list, { includeHttpOnly = true, includeExpired = false } = {}) {
  let out = list.slice();
  if (!includeHttpOnly) out = out.filter((c) => !c.httpOnly);
  if (!includeExpired) out = out.filter((c) => !isExpiredCookie(c));
  return out;
}

/** Map SameSite spellings from other tools onto Chrome's enum. */
function normalizeSameSite(v) {
  const s = String(v ?? '').toLowerCase();
  if (s === 'lax') return 'lax';
  if (s === 'strict') return 'strict';
  if (s === 'none' || s === 'no_restriction') return 'no_restriction';
  return undefined;
}

function normalizeDomain(c) {
  if (!c.domain) return c.domain;
  const dom = String(c.domain);
  // Some exporters (e.g. EditThisCookie) mark domain cookies with hostOnly: false.
  if (c.hostOnly === false && !dom.startsWith('.')) return '.' + dom;
  return dom;
}

export function normalizeImportedCookie(c) {
  const exp =
    typeof c.expirationDate === 'number'
      ? c.expirationDate
      : typeof c.expires === 'number' && c.expires > 0
        ? c.expires
        : null;
  const session = c.session === true || exp === null;
  return {
    name: String(c.name),
    value: String(c.value ?? ''),
    domain: normalizeDomain(c),
    path: c.path || '/',
    secure: !!c.secure,
    httpOnly: !!c.httpOnly,
    sameSite: normalizeSameSite(c.sameSite),
    expirationDate: session ? undefined : exp,
    tracking: isTrackingCookie(c.name),
  };
}

function cookiesResult(list) {
  const cookies = list
    .filter((c) => c && typeof c === 'object' && c.name != null && String(c.name) !== '')
    .map(normalizeImportedCookie);
  return cookies.length ? { cookies, kind: 'cookies' } : null;
}

/**
 * Parse JSON array, vok profiles, or Netscape cookies.txt.
 * Returns { cookies, profiles? } or null.
 */
export function parseImport(text) {
  const t = String(text).trim();
  if (!t) return null;

  if (t.charAt(0) === '[' || t.charAt(0) === '{') {
    let data;
    try {
      data = JSON.parse(t);
    } catch {
      return null;
    }

    if (Array.isArray(data)) {
      return cookiesResult(data);
    }

    if (data && data.__type === 'vok-profiles' && data.profiles) {
      return { profiles: data.profiles, kind: 'profiles' };
    }

    if (data && Array.isArray(data.cookies)) {
      return cookiesResult(data.cookies);
    }

    if (data && Array.isArray(data.profiles)) {
      const cookies = [];
      data.profiles.forEach((p) => {
        (p.cookies || []).forEach((c) => cookies.push(c));
      });
      return cookiesResult(cookies);
    }

    // Plain profiles object without marker
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const values = Object.values(data);
      if (values.length && values.every((p) => p && Array.isArray(p.cookies))) {
        return { profiles: data, kind: 'profiles' };
      }
    }

    return null;
  }

  if (t.includes('\t')) {
    const raw = [];
    t.split(/\r?\n/).forEach((line) => {
      if (!line) return;
      // curl/wget write HttpOnly cookies as "#HttpOnly_<domain>"; other '#' lines are comments.
      let httpOnly = false;
      if (line.startsWith('#HttpOnly_')) {
        httpOnly = true;
        line = line.slice('#HttpOnly_'.length);
      } else if (line.charAt(0) === '#') {
        return;
      }
      const f = line.split('\t');
      if (f.length >= 7 && f[5]) {
        const includeSubdomains = String(f[1]).toUpperCase() === 'TRUE';
        const domain = includeSubdomains && !f[0].startsWith('.') ? '.' + f[0] : f[0];
        raw.push(
          normalizeImportedCookie({
            name: f[5],
            value: f.slice(6).join('\t'),
            domain,
            path: f[2] || '/',
            secure: String(f[3]).toUpperCase() === 'TRUE',
            httpOnly,
            expirationDate: Number(f[4]) > 0 ? Number(f[4]) : null,
          }),
        );
      }
    });
    return raw.length ? { cookies: raw, kind: 'cookies' } : null;
  }

  return null;
}

export function fileMeta(fmt) {
  return EXPORT_FORMATS.find((f) => f.id === fmt) || EXPORT_FORMATS[0];
}
