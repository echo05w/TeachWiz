import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { savedIds, isSaved, setSaved, STORAGE_KEY, LIMIT } from '../public/saved-listings.js';
import { fixture } from '../test-support/auth-fixture.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function memoryStorage(stored) {
  const data = new Map(stored === undefined ? [] : [[STORAGE_KEY, stored]]);
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) };
}

test('saving and unsaving keeps a newest-first shortlist without duplicates', () => {
  const storage = memoryStorage();
  assert.deepEqual(savedIds(storage), []);
  setSaved(id(1), true, storage);
  setSaved(id(2), true, storage);
  assert.deepEqual(savedIds(storage), [id(2), id(1)]);
  assert.equal(isSaved(id(1), storage), true);
  assert.deepEqual(setSaved(id(1), true, storage), [id(1), id(2)]);
  assert.deepEqual(setSaved(id(2), false, storage), [id(1)]);
  assert.equal(isSaved(id(2), storage), false);
  assert.deepEqual(setSaved(id(3), false, storage), [id(1)]);
});

test('the shortlist ignores unreadable data and keeps at most LIMIT listings', () => {
  assert.deepEqual(savedIds(memoryStorage('not json')), []);
  assert.deepEqual(savedIds(memoryStorage('{"id":1}')), []);
  assert.deepEqual(savedIds(memoryStorage(JSON.stringify([id(1), '../x', 42, id(1)]))), [id(1)]);
  const storage = memoryStorage();
  assert.deepEqual(setSaved('../not-a-listing', true, storage), []);
  for (let n = 0; n <= LIMIT; n++) setSaved(id(n), true, storage);
  const ids = savedIds(storage);
  assert.equal(ids.length, LIMIT);
  assert.equal(ids[0], id(LIMIT));
  assert.equal(ids.includes(id(0)), false);
});

test('a full, blocked or missing storage never throws', () => {
  const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
  assert.deepEqual(setSaved(id(1), true, full), []);
  const blocked = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => {} };
  assert.deepEqual(savedIds(blocked), []);
  assert.deepEqual(setSaved(id(1), true, null), []);
  assert.equal(isSaved(id(1), null), false);
});

test('the Save button labels have their own translations, and "Saved" alone keeps the menu wording', async () => {
  for (const lang of ['en', 'ru', 'uz']) {
    const dict = JSON.parse(await readFile(new URL(`../public/locales/${lang}.json`, import.meta.url), 'utf8'));
    assert.ok(dict.listing_save && dict.listing_saved, lang);
  }
  // i18n.js maps repeated English text to the last key that has it, so the menu and page title must stay last.
  const en = JSON.parse(await readFile(new URL('../public/locales/en.json', import.meta.url), 'utf8'));
  const keys = Object.entries(en).filter(([, value]) => value === 'Saved').map(([key]) => key);
  assert.notEqual(keys.at(-1), 'listing_saved');
});

test('the Saved page loads its scripts and every card gets a Save button', async (t) => {
  const f = await fixture(t);
  for (const [path, type, text] of [
    ['/saved', 'text/html', 'src="/saved.js"'],
    ['/saved.js', 'text/javascript', "from './saved-listings.js'"],
    ['/saved-listings.js', 'text/javascript', 'teachwiz_saved'],
    ['/catalog-view.js', 'text/javascript', 'price.append(action, saveButton(item))'],
  ]) {
    const response = await fetch(`${f.base}${path}`);
    assert.equal(response.status, 200, path);
    assert.ok(response.headers.get('content-type').startsWith(type), path);
    assert.ok((await response.text()).includes(text), path);
  }
});
