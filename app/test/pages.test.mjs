// The GitHub Pages demo at the repo root is generated from the app. These tests fail if it was not rebuilt.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../scripts/build-pages.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const lf = (s) => s.replace(/\r\n/g, '\n');

test('the committed demo matches a fresh build', () => {
  const out = mkdtempSync(join(tmpdir(), 'bb-pages-'));
  try {
    for (const [name, text] of Object.entries(build(out))) {
      assert.ok(lf(readFileSync(join(root, name), 'utf8')) === lf(text), `${name} is out of date: run "npm run build:pages" in app/`);
    }
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test('the demo backend answers like the server, without one', async () => {
  const saved = new Map();
  const sent = [];
  const window = { fetch: async (url) => { sent.push(String(url)); return new Response(''); }, addEventListener() {} };
  const context = vm.createContext({
    window, crypto: globalThis.crypto, TextEncoder, URL, URLSearchParams, Response, btoa, console,
    location: { href: 'http://demo.test/app.html', search: '' }, addEventListener() {},
    BroadcastChannel: class { postMessage() {} },
    localStorage: { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: (k) => saved.delete(k) },
  });
  vm.runInContext(readFileSync(join(root, 'backend.js'), 'utf8'), context);
  const call = async (as, body) => (await window.fetch(`http://demo.test/api/state?as=${as}`, body ? { method: 'PUT', body: JSON.stringify(body) } : {})).json();
  // Another host's /api/ (the Live AI provider) is not the demo backend.
  await window.fetch('https://provider.test/api/v1/chat/completions');
  assert.deepEqual(sent, ['https://provider.test/api/v1/chat/completions']);
  const mine = (await call('customer')).state;
  assert.ok(mine.salons.length && mine.salons.every((s) => s.approved));
  // A tampered price on an existing booking is ignored, and commission cannot be changed by a customer.
  const tried = await call('customer', { ...mine, settings: { ...mine.settings, commission: 0 }, bookings: mine.bookings.map((b) => ({ ...b, total: 1 })) });
  assert.equal(tried.state.settings.commission, mine.settings.commission);
  assert.ok(tried.state.bookings.every((b) => b.total !== 1));
  // A visitor may search open times and nothing else.
  assert.equal((await window.fetch('http://demo.test/api/state?as=visitor')).status, 401);
  assert.equal((await window.fetch('http://demo.test/api/slots?as=visitor&salon=s1&services=h1-s1&date=' + new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10))).status, 200);
  const admin = (await call('admin')).state;
  const changed = await call('admin', { ...admin, settings: { ...admin.settings, commission: 9 } });
  assert.equal(changed.state.settings.commission, 9);
  assert.equal((await call('admin')).state.settings.commission, 9);
  assert.ok(changed.state.audit.some((a) => a.action === 'Policy changed'));
});
