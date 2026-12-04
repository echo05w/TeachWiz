import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixture, origin } from '../test-support/auth-fixture.js';
import { catalogFixture } from '../test-support/catalog-fixture.js';
import { openStore } from '../src/store.js';

// Trial lesson requests (0.3.0): a student asks a listing's provider for a trial lesson and the owner answers.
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
  return { catalog, listing, owner: signIn(f, owner), otherOwner: signIn(f, otherOwner), student };
}

test('a student requests a trial lesson, the owner accepts it and the student sees the answer', async (t) => {
  const f = await fixture(t);
  const { listing, owner, student } = setup(f);
  const { request } = await expectStatus(await call(f, 'trials/request', student,
    { listingId: listing.id, preferredTime: ' Weekdays after 17:00 ', message: 'I am preparing for IELTS.' }), 201);
  assert.equal(request.status, 'pending');
  assert.equal(request.preferredTime, 'Weekdays after 17:00');
  assert.equal(request.providerName, 'Bright Minds Center');
  assert.equal(request.listingTitle, 'Math lessons');
  assert.equal('studentEmail' in request, false);

  const incoming = (await expectStatus(await call(f, 'trials/incoming', owner), 200)).requests;
  assert.deepEqual(incoming.map((item) => [item.id, item.studentEmail, item.status, item.message]),
    [[request.id, 'student@example.test', 'pending', 'I am preparing for IELTS.']]);

  const answered = (await expectStatus(await call(f, 'trials/respond', owner,
    { id: request.id, decision: 'accepted', note: 'See you on Monday at 17:00.' }), 200)).request;
  assert.equal(answered.status, 'accepted');
  assert.equal(answered.responseNote, 'See you on Monday at 17:00.');
  assert.ok(answered.decidedAt >= answered.createdAt);

  const mine = (await expectStatus(await call(f, 'trials/mine', student), 200)).requests;
  assert.deepEqual(mine.map((item) => [item.id, item.status, item.responseNote]), [[request.id, 'accepted', 'See you on Monday at 17:00.']]);
  assert.equal('studentEmail' in mine[0], false);

  // An answered request stays answered, and the student can ask again.
  await expectStatus(await call(f, 'trials/respond', owner, { id: request.id, decision: 'declined' }), 409);
  await expectStatus(await call(f, 'trials/request', student, { listingId: listing.id, preferredTime: 'Saturday' }), 201);
});

test('students keep one waiting request per listing, and only for published listings', async (t) => {
  const f = await fixture(t);
  const { catalog, listing, owner, student } = setup(f);
  const body = { listingId: listing.id, preferredTime: 'Saturday morning' };
  await expectStatus(await call(f, 'trials/request', student, body), 201);
  assert.match((await expectStatus(await call(f, 'trials/request', student, body), 409)).error, /already/);
  const { listing: unpublished } = catalog.add({ approved: false });
  await expectStatus(await call(f, 'trials/request', student, { ...body, listingId: unpublished.id }), 404);
  const { listing: unverified } = catalog.add({ verified: false });
  await expectStatus(await call(f, 'trials/request', student, { ...body, listingId: unverified.id }), 404);
  await expectStatus(await call(f, 'trials/request', student, { ...body, listingId: randomUUID() }), 404);
  assert.equal((await expectStatus(await call(f, 'trials/incoming', owner), 200)).requests.length, 1);
});

test('only students request trial lessons and only representatives answer them', async (t) => {
  const f = await fixture(t);
  const { listing, owner, student } = setup(f);
  const admin = signIn(f, f.store.createUser('admin@example.test', 'unused', 'admin'));
  const body = { listingId: listing.id, preferredTime: 'Monday' };
  await expectStatus(await call(f, 'trials/request', null, body), 401);
  await expectStatus(await call(f, 'trials/request', owner, body), 403);
  await expectStatus(await call(f, 'trials/request', admin, body), 403);
  await expectStatus(await call(f, 'trials/mine', null), 401);
  await expectStatus(await call(f, 'trials/incoming', student), 403);
  await expectStatus(await call(f, 'trials/incoming', admin), 403);
  const { request } = await expectStatus(await call(f, 'trials/request', student, body), 201);
  await expectStatus(await call(f, 'trials/respond', student, { id: request.id, decision: 'accepted' }), 403);
  await expectStatus(await call(f, 'trials/request', student, body, { headers: { Origin: 'https://attacker.example' } }), 403);
  await expectStatus(await call(f, 'trials/mine', student, undefined, { method: 'DELETE' }), 405);
});

test('owners only see and answer requests for their own listings', async (t) => {
  const f = await fixture(t);
  const { listing, owner, otherOwner, student } = setup(f);
  const { request } = await expectStatus(await call(f, 'trials/request', student, { listingId: listing.id, preferredTime: 'Monday' }), 201);
  assert.deepEqual((await expectStatus(await call(f, 'trials/incoming', otherOwner), 200)).requests, []);
  await expectStatus(await call(f, 'trials/respond', otherOwner, { id: request.id, decision: 'declined' }), 404);
  await expectStatus(await call(f, 'trials/respond', owner, { id: randomUUID(), decision: 'declined' }), 404);
  const otherStudent = signIn(f, f.store.createUser('other-student@example.test', 'unused', 'student'));
  assert.deepEqual((await expectStatus(await call(f, 'trials/mine', otherStudent), 200)).requests, []);
  const declined = (await expectStatus(await call(f, 'trials/respond', owner, { id: request.id, decision: 'declined' }), 200)).request;
  assert.equal(declined.status, 'declined');
  assert.equal(declined.responseNote, '');
});

test('trial request input is validated and unknown fields are rejected', async (t) => {
  const f = await fixture(t);
  const { listing, owner, student } = setup(f);
  for (const body of [
    { listingId: listing.id },
    { listingId: listing.id, preferredTime: '   ' },
    { listingId: listing.id, preferredTime: 'x'.repeat(121) },
    { listingId: listing.id, preferredTime: 'Monday', message: 'x'.repeat(501) },
    { listingId: 'not-a-listing', preferredTime: 'Monday' },
    { listingId: listing.id, preferredTime: 'Monday', status: 'accepted' },
  ]) await expectStatus(await call(f, 'trials/request', student, body), 400);
  const { request } = await expectStatus(await call(f, 'trials/request', student, { listingId: listing.id, preferredTime: 'Monday' }), 201);
  for (const body of [
    { id: request.id, decision: 'maybe' },
    { id: request.id, decision: 'accepted', note: 'x'.repeat(301) },
    { id: request.id, decision: 'accepted', studentId: student.id },
    { id: 'not-a-request', decision: 'accepted' },
  ]) await expectStatus(await call(f, 'trials/respond', owner, body), 400);
});

test('schema v5 databases migrate to v6, and newer schemas are refused', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'teachwiz-trials-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const filename = join(dir, 'app.sqlite');
  const store = openStore(filename);
  const { listing } = catalogFixture(store).add();
  store.close();
  const v5 = new DatabaseSync(filename);
  v5.exec('DROP TABLE trial_requests; PRAGMA user_version = 5;');
  v5.close();

  const migrated = openStore(filename);
  assert.equal(migrated.publishedListing(listing.id).id, listing.id);
  const student = migrated.createUser('student@example.test', 'unused', 'student');
  assert.equal(migrated.requestTrial(student.id, { listingId: listing.id, preferredTime: 'Monday', message: '' }, Date.now()).status, 'pending');
  migrated.close();

  const check = new DatabaseSync(filename);
  assert.equal(check.prepare('PRAGMA user_version').get().user_version, 6);
  check.exec('PRAGMA user_version = 7');
  check.close();
  assert.throws(() => openStore(filename), /newer than this application/);
});

test('the listing and account pages load the trial lesson script', async (t) => {
  const f = await fixture(t);
  for (const [path, text] of [
    ['/trials.js', 'export async function trialPanel'],
    ['/catalog.js', "from './trials.js'"],
    ['/account.js', "from './trials.js'"],
    ['/account', 'id="trials-panel"'],
  ]) {
    const response = await fetch(`${f.base}${path}`);
    assert.equal(response.status, 200, path);
    assert.ok((await response.text()).includes(text), path);
  }
});
