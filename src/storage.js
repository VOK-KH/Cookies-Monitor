'use strict';

const KEYS = {
  profiles: 'profiles',
  protected: 'protectedCookies',
  lang: 'lang',
  activeProfile: 'activeProfileId',
  linked: 'linkedDomains',
};

/**
 * Sites that sign in on another domain. Used as the default linked domains
 * until the user edits the list for that site.
 */
export const KNOWN_LINKED_DOMAINS = {
  // grok / xAI sign-in chain: grok.com → accounts.x.ai → accounts.spacexsi.com
  'grok.com': ['x.ai', 'spacexsi.com'],
  'x.ai': ['spacexsi.com'],
  // Cursor SSO goes through accounts.spacexsi.com; web auth lives on cursor.sh
  'cursor.com': ['cursor.sh', 'spacexsi.com'],
  'chatgpt.com': ['openai.com'],
  'youtube.com': ['google.com'],
};

function siteKey(host) {
  return String(host || '').toLowerCase().replace(/^www\./, '');
}

export async function getProfiles() {
  const { profiles } = await chrome.storage.local.get(KEYS.profiles);
  return profiles || {};
}

export async function setProfiles(profiles) {
  await chrome.storage.local.set({ [KEYS.profiles]: profiles });
}

export async function getProtectedMap() {
  const { protectedCookies } = await chrome.storage.local.get(KEYS.protected);
  return protectedCookies || {};
}

export async function setProtectedMap(map) {
  await chrome.storage.local.set({ [KEYS.protected]: map });
}

export async function getProtectedNames(domain) {
  const map = await getProtectedMap();
  return new Set(map[domain] || []);
}

export async function setProtectedNames(domain, namesSet) {
  const map = await getProtectedMap();
  map[domain] = [...namesSet];
  await setProtectedMap(map);
}

export async function getLang() {
  const { lang } = await chrome.storage.local.get(KEYS.lang);
  return lang === 'km' ? 'km' : 'en';
}

export async function setLang(lang) {
  await chrome.storage.local.set({ [KEYS.lang]: lang === 'km' ? 'km' : 'en' });
}

export async function getActiveProfileId() {
  const { activeProfileId } = await chrome.storage.local.get(KEYS.activeProfile);
  return activeProfileId || null;
}

export async function setActiveProfileId(id) {
  await chrome.storage.local.set({ [KEYS.activeProfile]: id || null });
}

/** Linked sign-in domains for a site: saved list, else the known default. */
export async function getLinkedDomains(host) {
  const key = siteKey(host);
  const { linkedDomains } = await chrome.storage.local.get(KEYS.linked);
  const saved = linkedDomains && linkedDomains[key];
  if (Array.isArray(saved)) return saved;
  const known = Object.entries(KNOWN_LINKED_DOMAINS).find(
    ([site]) => key === site || key.endsWith('.' + site),
  );
  return known ? [...known[1]] : [];
}

export async function setLinkedDomains(host, list) {
  const { linkedDomains } = await chrome.storage.local.get(KEYS.linked);
  const map = linkedDomains || {};
  map[siteKey(host)] = [...new Set(list)];
  await chrome.storage.local.set({ [KEYS.linked]: map });
}
