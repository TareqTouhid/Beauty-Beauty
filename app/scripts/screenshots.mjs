// Visual regression harness for the design-system migration.
//   node scripts/screenshots.mjs capture <outDir>             boot a throwaway server, screenshot every screen
//   node scripts/screenshots.mjs compare <beforeDir> <afterDir> [sheetDir]
//                                                             per-screen pixel-diff %, plus before|after|diff sheets
// Needs Playwright (preinstalled in Claude's container, else `npm i -g playwright`) and `npm ci` for sharp (compare only).
// Deterministic: fixed demo date (BB_TODAY), throwaway database, reduced motion, no caret.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readdirSync, existsSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const appDir = process.env.SHOT_APP_DIR || fileURLToPath(new URL('..', import.meta.url)); // SHOT_APP_DIR: capture a baseline from another checkout
const PASSWORD = 'screenshots-pass-1';
const PORT = Number(process.env.SHOT_PORT || 3917);
const BASE = `http://127.0.0.1:${PORT}`;

// Each role: account, viewports, and screens (page ids passed to the app's own go()).
const ROLES = {
  customer: {
    email: process.env.SHOT_CUSTOMER || 'customer@beautybeauty.test',
    viewports: { m: [390, 844] },
    pages: () => ['home', 'discover', 'bookings', 'favorites', 'profile', 'notifications', 'concierge'],
  },
  seller: {
    email: process.env.SHOT_SELLER || 'salon@beautybeauty.test',
    viewports: { m: [390, 844] },
    pages: () => ['calendar', 'operations', 'services', 'team', 'profile', 'notifications'],
  },
  admin: {
    email: process.env.SHOT_ADMIN || 'admin@beautybeauty.test',
    viewports: { d: [1280, 800], m: [390, 844] },
    pages: () => ['overview', 'verification', 'appointments', 'customers', 'catalog', 'payments', 'reviews', 'issues', 'eval'],
  },
};

// Ids and row order are random in a freshly seeded database, which makes screenshots differ run to run.
// So the first run seeds a template database and every run copies it. Set SHOT_RESET=1 after changing the seed.
const TEMPLATE = join(tmpdir(), 'bb-shots-template.db');

async function startServer(reseed = process.env.SHOT_RESET === '1') {
  const dir = mkdtempSync(join(tmpdir(), 'bb-shots-'));
  const dbFile = join(dir, 'shots.db');
  const fresh = !existsSync(TEMPLATE) || reseed;
  if (!fresh) for (const ext of ['', '-wal', '-shm']) if (existsSync(TEMPLATE + ext)) copyFileSync(TEMPLATE + ext, dbFile + ext);
  const child = spawn(process.execPath, ['server.js'], {
    cwd: appDir,
    env: { ...process.env, PORT: String(PORT), BB_DB: dbFile, BB_DEMO_PASSWORD: PASSWORD, BB_LOGIN_LIMIT: '1000', BB_TODAY: '2027-01-24' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  child.stdout.on('data', () => {});
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(BASE + '/healthz')).ok) {
        if (fresh) { // seeded on first start: stop, keep the file as the template, and restart on a copy
          child.kill(); await new Promise((r) => child.once('exit', r));
          for (const ext of ['', '-wal', '-shm']) if (existsSync(dbFile + ext)) copyFileSync(dbFile + ext, TEMPLATE + ext);
          return startServer(false);
        }
        return child;
      }
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  throw new Error('Server did not start');
}

async function login(email) {
  const r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  if (!r.ok) throw new Error(`Login failed for ${email}: ${r.status}`);
  const c = r.headers.get('set-cookie').match(/^([^=]+)=([^;]+)/);
  return { name: c[1], value: c[2], url: BASE };
}

async function capture(outDir) {
  const { chromium } = require('playwright');
  mkdirSync(outDir, { recursive: true });
  const server = await startServer();
  const browser = await chromium.launch();
  let shots = 0;
  try {
    for (const [role, cfg] of Object.entries(ROLES)) {
      const cookie = await login(cfg.email);
      for (const [vp, [width, height]] of Object.entries(cfg.viewports)) {
        const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
        await ctx.addCookies([cookie]);
        const page = await ctx.newPage();
        await page.goto(BASE + '/', { waitUntil: 'networkidle' });
        await page.addStyleTag({ content: '*{caret-color:transparent!important}' });
        for (const name of cfg.pages()) {
          await page.evaluate((n) => go(n), name);
          await page.waitForTimeout(250);
          await page.screenshot({ path: join(outDir, `${role}-${vp}-${name}.png`), fullPage: true });
          shots++;
        }
        if (role === 'customer') { // one salon detail page, reached by tapping the first salon card
          await page.evaluate(() => go('discover'));
          if (await page.locator('.salon-card .tile-open').count()) {
            await page.evaluate(() => document.querySelector('.salon-card .tile-open').click());
            await page.waitForTimeout(250);
            await page.screenshot({ path: join(outDir, `${role}-${vp}-salon.png`), fullPage: true });
            shots++;
          }
        }
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    server.kill();
  }
  console.log(`Captured ${shots} screens into ${resolve(outDir)}`);
}

async function compare(beforeDir, afterDir, sheetDir) {
  const sharp = require('sharp');
  if (sheetDir) mkdirSync(sheetDir, { recursive: true });
  const names = readdirSync(beforeDir).filter((n) => n.endsWith('.png')).sort();
  const rows = [];
  for (const n of names) {
    const a = join(beforeDir, n), b = join(afterDir, n);
    if (!existsSync(b)) { rows.push({ n, pct: null, note: 'missing in after' }); continue; }
    const [ia, ib] = await Promise.all([sharp(a).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true })]);
    const w = Math.min(ia.info.width, ib.info.width), h = Math.min(ia.info.height, ib.info.height);
    let diff = 0; const mask = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const pa = (y * ia.info.width + x) * 4, pb = (y * ib.info.width + x) * 4, pm = (y * w + x) * 4;
      const d = Math.abs(ia.data[pa] - ib.data[pb]) + Math.abs(ia.data[pa + 1] - ib.data[pb + 1]) + Math.abs(ia.data[pa + 2] - ib.data[pb + 2]);
      if (d > 24) { diff++; mask[pm] = 240; mask[pm + 1] = 0; mask[pm + 2] = 216; mask[pm + 3] = 255; } else { mask[pm] = mask[pm + 1] = mask[pm + 2] = 255; mask[pm + 3] = 40; }
    }
    const pct = (diff / (w * h)) * 100;
    const heightNote = ia.info.height !== ib.info.height ? `height ${ia.info.height}→${ib.info.height}` : '';
    rows.push({ n, pct, note: heightNote });
    if (sheetDir) {
      const m = await sharp(mask, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
      const H = Math.max(ia.info.height, ib.info.height, h);
      await sharp({ create: { width: ia.info.width + ib.info.width + w + 40, height: H, channels: 4, background: '#ffffff' } })
        .composite([{ input: a, left: 0, top: 0 }, { input: b, left: ia.info.width + 20, top: 0 }, { input: m, left: ia.info.width + ib.info.width + 40, top: 0 }])
        .png().toFile(join(sheetDir, n));
    }
  }
  const lines = ['| Screen | Changed pixels | Note |', '|---|---|---|', ...rows.map((r) => `| ${r.n.replace('.png', '')} | ${r.pct === null ? 'n/a' : r.pct.toFixed(2) + '%'} | ${r.note} |`)];
  const md = lines.join('\n');
  console.log(md);
  if (sheetDir) writeFileSync(join(sheetDir, 'diff-report.md'), md + '\n');
}

const [cmd, a, b, c] = process.argv.slice(2);
if (cmd === 'capture' && a) await capture(a);
else if (cmd === 'compare' && a && b) await compare(a, b, c);
else { console.error('Usage: screenshots.mjs capture <outDir> | compare <before> <after> [sheetDir]'); process.exit(2); }
