// Saved listings: a shortlist kept in this browser's localStorage, so it works without an account.
// No DOM access here, so the tests can import this module directly.
export const STORAGE_KEY = 'teachwiz_saved';
export const LIMIT = 50;
const LISTING_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// Some browsers throw on a localStorage read when site data is blocked.
function browserStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

// Listing ids, newest first. Unreadable or tampered data counts as an empty list.
export function savedIds(storage = browserStorage()) {
  try {
    const ids = JSON.parse(storage?.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(ids)) return [];
    return [...new Set(ids.filter((id) => typeof id === 'string' && LISTING_ID.test(id)))].slice(0, LIMIT);
  } catch {
    return [];
  }
}

export const isSaved = (id, storage = browserStorage()) => savedIds(storage).includes(id);

// Saving moves a listing to the top; past LIMIT the oldest one drops off.
// Returns the list as now stored: unchanged when the storage is full or blocked.
export function setSaved(id, saved, storage = browserStorage()) {
  const current = savedIds(storage);
  if (typeof id !== 'string' || !LISTING_ID.test(id)) return current;
  const rest = current.filter((item) => item !== id);
  const next = saved ? [id, ...rest].slice(0, LIMIT) : rest;
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(next));
    return storage ? next : current;
  } catch {
    return current;
  }
}
