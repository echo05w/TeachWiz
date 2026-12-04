import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { fixture, origin } from '../test-support/auth-fixture.js';
import { catalogFixture } from '../test-support/catalog-fixture.js';

// Owners can remove their own listing. Waiting trial requests must be answered first.
function signIn(f, user) {
  const token = randomBytes(32).toString('hex');
  f.store.createSession(token, user.id, Date.now() + 86_400_000, '', Date.now());
  return { ...user, cookie: `teachwiz_session=${token}` };
}
const call = (f, path, user, body, options = {}) => fetch(`${f.base}/api/${path}`, {
  method: body === undefined ? 'GET' : 'POST', ...options,
  headers: { Cookie: user?.cookie || '', Origin: origin, 'Content-Type': 'application/json', ...options.headers },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
async function expectStatus(response, status) {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
}
function setup(f) {
  const catalog = catalogFixture(f.store);
  const { user: owner, listing } = catalog.add({ providerName: 'Bright Minds Center' });
  const { user: otherOwner } = catalog.add({ providerName: 'Lingua Hub' });
  const student = signIn(f, f.store.createUser('student@example.test', 'unused', 'student'));
  const admin = signIn(f, f.store.createUser('admin@example.test', 'unused', 'admin'));
  return { listing, owner: signIn(f, owner), otherOwner: signIn(f, otherOwner), student, admin };
}

test('an owner removes a listing and it disappears from the owner view and the public catalog', async (t) => {
  const f = await fixture(t);
  const { listing, owner } = setup(f);
  await expectStatus(await call(f, 'listings/delete', owner, { id: listing.id }), 200);

  assert.equal((await fetch(`${f.base}/api/catalog/listing?id=${listing.id}`)).status, 404);
  assert.deepEqual((await expectStatus(await call(f, 'listings/mine', owner), 200)).listings, []);
  // The other provider's listing from the fixture stays public; only the removed one must be gone.
  const catalogIds = (await expectStatus(await fetch(`${f.base}/api/catalog`), 200)).listings.map((item) => item.id);
  assert.equal(catalogIds.includes(listing.id), false);
  // Removing it again says it is not found, rather than succeeding silently.
  await expectStatus(await call(f, 'listings/delete', owner, { id: listing.id }), 404);
});

test('only the owner can remove a listing, and other accounts learn nothing about it', async (t) => {
  const f = await fixture(t);
  const { listing, otherOwner, student, admin } = setup(f);
  await expectStatus(await call(f, 'listings/delete', otherOwner, { id: listing.id }), 404);
  await expectStatus(await call(f, 'listings/delete', student, { id: listing.id }), 404);
  await expectStatus(await call(f, 'listings/delete', admin, { id: listing.id }), 403);
  assert.equal((await fetch(`${f.base}/api/listings/delete`, { method: 'POST' })).status, 401);
  assert.equal((await fetch(`${f.base}/api/catalog/listing?id=${listing.id}`)).status, 200);
});

test('a listing with a waiting trial request cannot be removed until the owner answers it', async (t) => {
  const f = await fixture(t);
  const { listing, owner, student } = setup(f);
  const { request } = await expectStatus(await call(f, 'trials/request', student,
    { listingId: listing.id, preferredTime: 'Saturday morning' }), 201);

  const blocked = await expectStatus(await call(f, 'listings/delete', owner, { id: listing.id }), 409);
  assert.match(blocked.error, /trial requests/);
  assert.equal((await fetch(`${f.base}/api/catalog/listing?id=${listing.id}`)).status, 200);

  await expectStatus(await call(f, 'trials/respond', owner, { id: request.id, decision: 'declined' }), 200);
  await expectStatus(await call(f, 'listings/delete', owner, { id: listing.id }), 200);
  // Answered requests go with the listing, so the student's history no longer points at it.
  assert.deepEqual((await expectStatus(await call(f, 'trials/mine', student), 200)).requests, []);
});

test('removal requests are validated: fields, identifiers, origin and content type', async (t) => {
  const f = await fixture(t);
  const { listing, owner } = setup(f);
  assert.equal((await call(f, 'listings/delete', owner, { id: listing.id, title: 'x' })).status, 400);
  assert.equal((await call(f, 'listings/delete', owner, { id: 'not-a-uuid' })).status, 400);
  assert.equal((await call(f, 'listings/delete', owner, { id: randomUUID(), status: 'approved' })).status, 400);

  const cross = await fetch(`${f.base}/api/listings/delete`, {
    method: 'POST', headers: { Cookie: owner.cookie, Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: listing.id }),
  });
  assert.equal(cross.status, 403);
  const plain = await fetch(`${f.base}/api/listings/delete`, {
    method: 'POST', headers: { Cookie: owner.cookie, Origin: origin, 'Content-Type': 'text/plain' },
    body: JSON.stringify({ id: listing.id }),
  });
  assert.equal(plain.status, 415);
  assert.equal((await fetch(`${f.base}/api/catalog/listing?id=${listing.id}`)).status, 200);
});
