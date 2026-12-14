// Loopback-only integration test. The checked-in self-signed key is a test fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:https';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { Portal } from '../dist/portal.js';

test('Chromium blocks external destinations on every redirect hop, including login POSTs', { timeout: 20000 }, async () => {
  const tls = {
    key: readFileSync(new URL('./fixtures/localhost-key.pem', import.meta.url)),
    cert: readFileSync(new URL('./fixtures/localhost-cert.pem', import.meta.url)),
  };
  let outsideRequests = 0;
  const outside = createServer(tls, (_req, res) => { outsideRequests++; res.end('outside'); });
  outside.listen(0, '127.0.0.1');
  await once(outside, 'listening');
  const external = `https://127.0.0.1:${outside.address().port}/collect?p=610:1:SECRET`;
  const methods = [];
  const server = createServer(tls, (req, res) => {
    methods.push([req.method, req.url]);
    if (req.url === '/start') res.writeHead(302, { location: '/second' }).end();
    else if (req.url === '/second' || req.url === '/login') res.writeHead(307, { location: external }).end();
    else res.writeHead(200, { 'content-type': 'text/html' }).end('<form action="/login" method="post"><input name="password" value="dummy"><button>Login</button></form>');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `https://127.0.0.1:${server.address().port}`;
  const portal = new Portal({ baseUrl, username: 'dummy', password: 'dummy' });
  try {
    portal.browser = await chromium.launch({ headless: true });
    portal.ctx = await portal.browser.newContext({ ignoreHTTPSErrors: true, serviceWorkers: 'block' });
    let page = await portal.browserPage();
    await assert.rejects(page.goto(`${baseUrl}/start`), /ERR_BLOCKED_BY_CLIENT/);
    assert.equal(outsideRequests, 0);
    assert.ok(methods.some(([, url]) => url === '/second'));
    await page.close();
    page = await portal.browserPage();
    await page.goto(`${baseUrl}/form`);
    const [failed] = await Promise.all([
      page.waitForEvent('requestfailed', { predicate: (request) => request.url() === external, timeout: 10000 }),
      page.locator('button').click({ noWaitAfter: true, timeout: 10000 }),
    ]);
    assert.match(failed.failure().errorText, /ERR_BLOCKED_BY_CLIENT/);
    assert.ok(methods.some(([method, url]) => method === 'POST' && url === '/login'));
    assert.equal(outsideRequests, 0);
  } finally {
    await portal.close();
    server.closeAllConnections();
    outside.closeAllConnections();
    await Promise.all([new Promise((resolve) => server.close(resolve)), new Promise((resolve) => outside.close(resolve))]);
  }
});
