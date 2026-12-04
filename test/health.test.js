import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createApp } from '../src/server.js';
import { openStore } from '../src/store.js';
import { fixture, origin } from '../test-support/auth-fixture.js';

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('GET /api/health reports the running version without a session', async (t) => {
  const f = await fixture(t);
  const response = await fetch(`${f.base}/api/health`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { status: 'ok', version, database: 'ok' });
});

test('/api/health accepts only GET', async (t) => {
  const f = await fixture(t);
  const response = await fetch(`${f.base}/api/health`, { method: 'POST' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
});

test('GET /api/health returns 503 when the database does not answer', async (t) => {
  const store = openStore(':memory:');
  const broken = { ...store, ping: () => { throw new Error('database is not open'); } };
  const app = await createApp({ store: broken, origin });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(async () => {
    await new Promise((resolve) => app.close(resolve));
    store.close();
  });
  const response = await fetch(`http://127.0.0.1:${app.address().port}/api/health`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: 'degraded', version, database: 'unavailable' });
});
