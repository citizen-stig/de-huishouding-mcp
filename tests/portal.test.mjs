import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Portal } from '../dist/portal.js';

const base = 'https://portal.example';
const signed = (session) => `${base}/apex/f?p=610:OPEN_DOC:${session}::::AI_LADH_NR:123&cs=${session}-checksum`;
const content = (url) => ({ regions: [{ links: url ? [{ kind: 'document', url }] : [], cards: [] }], pdfs: [] });
const opts = { maxRows: 200, fetchAllRows: true, pdfText: false, select: { 'Kies boekjaar': '2024' } };

// Fake only the browser/HTTP boundary. Public getPage/getDocument exercise source
// discovery, filtering, serialization, login renewal and signed-link selection.
function fixture() {
  const portal = new Portal({ baseUrl: base, username: 'dummy', password: 'dummy' });
  let session = 'old';
  let current = `${base}/apex/f?p=610:100:old`;
  let selected;
  let removed = false;
  const visits = [];
  const requests = [];
  let logins = 0;
  const page = {
    goto: async (url) => { current = url; visits.push(url); selected = undefined; },
    url: () => current,
    $$eval: async () => [], // Document exists only in an off-screen grid row.
    evaluate: async () => content(!removed && selected === '2024' ? signed(session) : undefined),
    evaluateHandle: async () => ({ asElement: () => ({
      evaluate: async (_fn, value) => value,
      selectOption: async (value) => { selected = value; },
    }) }),
    waitForLoadState: async () => {},
    waitForTimeout: async () => {},
  };
  portal.browserPage = async () => page;
  portal.session = session;
  portal.login = async () => {
    logins++;
    session = 'new';
    portal.session = session;
    portal.docLinks.clear();
  };
  portal.fetchBinary = async (url) => {
    requests.push(url);
    return { data: Buffer.from('pdf'), contentType: url === signed('new') ? 'application/pdf' : 'text/html' };
  };
  return { portal, visits, requests, logins: () => logins, remove: () => { removed = true; } };
}

for (const reference of [{ docId: '123' }, { url: signed('old') }]) {
  test(`expired document refreshes listing and filters (${Object.keys(reference)[0]})`, async () => {
    const f = fixture();
    await f.portal.getPage({ page: '100' }, opts);
    const result = await f.portal.getDocument(reference);
    assert.equal(result.contentType, 'application/pdf');
    assert.deepEqual(f.requests, [signed('old'), signed('new')]);
    assert.equal(f.logins(), 1);
    assert.equal(f.visits.length, 2);
    await f.portal.close();
  });
}

test('sources survive idle browser closure, but signed URLs do not', async () => {
  const f = fixture();
  await f.portal.getPage({ page: '100' }, opts);
  await f.portal.close();
  const result = await f.portal.getDocument({ docId: '123' });
  assert.equal(result.contentType, 'application/pdf');
  assert.deepEqual(f.requests, [signed('new')]);
  await f.portal.close();
});

test('removed documents fail without retrying an obsolete checksum', async () => {
  const f = fixture();
  await f.portal.getPage({ page: '100' }, opts);
  f.remove();
  await assert.rejects(f.portal.getDocument({ docId: '123' }), /no longer on its source page/);
  assert.deepEqual(f.requests, [signed('old')]);
  await f.portal.close();
});

test('unknown source requires rediscovery and does not retry an expired URL', async () => {
  const f = fixture();
  await assert.rejects(f.portal.getDocument({ url: signed('old') }), /source page is unknown/);
  assert.equal(f.requests.length, 1);
  await f.portal.close();
});

test('external URLs are rejected before session insertion or fetching', async () => {
  const f = fixture();
  for (const url of ['https://outside.example/?p=610:100:old', '//outside.example/f?p=610:100:old', 'https://portal.example.evil.test/', 'http://portal.example/', 'https://user@portal.example/']) {
    await assert.rejects(f.portal.getPage({ url }, opts), /configured HTTPS portal origin/);
    await assert.rejects(f.portal.getDocument({ url }), /configured HTTPS portal origin/);
  }
  assert.deepEqual(f.visits, []);
  assert.deepEqual(f.requests, []);
  await f.portal.close();
});

test('document redirects are checked before fetching each hop', async () => {
  const portal = new Portal({ baseUrl: base, username: 'dummy', password: 'dummy' });
  portal.session = 'secret';
  const calls = [];
  let disposed = 0;
  portal.ctx = { request: { get: async (url, options) => {
    calls.push(url);
    assert.equal(options.maxRedirects, 0);
    return { status: () => 302, headers: () => ({ location: calls.length === 1 ? '/next' : 'https://outside.example/?secret' }), dispose: async () => { disposed++; } };
  } } };
  await assert.rejects(portal.fetchBinary('/start'), /configured HTTPS portal origin/);
  assert.deepEqual(calls, [`${base}/start`, `${base}/next`]);
  assert.equal(disposed, 2);
});
