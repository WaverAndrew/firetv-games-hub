// Saved menu settings (localStorage) and pictures (IndexedDB, they are too big for localStorage).
const KEY = 'home_cfg';
const DEFAULTS = { lang: 'it', name: '', city: null, bg: 'glow', sort: 'usage', order: [], hidden: [] };
export const loadConfig = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { ...DEFAULTS }; } };
export const saveConfig = cfg => localStorage.setItem(KEY, JSON.stringify(cfg));

// How often each app is opened from the menu. Older use counts less: half after two weeks.
const USAGE_KEY = 'home_usage';
const HALF_LIFE = 14 * 86_400_000;
const loadUsage = () => { try { return JSON.parse(localStorage.getItem(USAGE_KEY)) || {}; } catch { return {}; } };
const scoreNow = ([score, at], now) => score * 2 ** (-Math.max(0, now - at) / HALF_LIFE);
export function recordUse(id, now = Date.now()) {
  const usage = loadUsage();
  usage[id] = [(usage[id] ? scoreNow(usage[id], now) : 0) + 1, now];
  localStorage.setItem(USAGE_KEY, JSON.stringify(usage));
}
export function usageScores(now = Date.now()) {
  return Object.fromEntries(Object.entries(loadUsage()).map(([id, entry]) => [id, scoreNow(entry, now)]));
}

const db = new Promise((resolve, reject) => {
  const req = indexedDB.open('home', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('pics');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const run = async (mode, fn) => {
  const store = (await db).transaction('pics', mode).objectStore('pics');
  return new Promise((resolve, reject) => {
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
};
export const getPicture = key => run('readonly', s => s.get(key));
export const setPicture = (key, data) => run('readwrite', s => s.put(data, key));
export const deletePicture = key => run('readwrite', s => s.delete(key));
export const listPictures = () => run('readonly', s => s.getAllKeys());
