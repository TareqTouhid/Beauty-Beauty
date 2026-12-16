// Design-token ratchet. Counts off-system CSS values and fails if any count goes UP versus scripts/token-baseline.json.
// Usage: node scripts/check-tokens.mjs            check (CI)
//        node scripts/check-tokens.mjs --update   rewrite the baseline (only when a PR lowers the counts)
//        node scripts/check-tokens.mjs --zero     fail on any non-zero count (final target)
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';


const root = new URL('../public/', import.meta.url);
const baselineFile = new URL('./token-baseline.json', import.meta.url);

const sources = [];
const html = readFileSync(new URL('app.html', root), 'utf8');
for (const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) sources.push({ name: 'app.html', css: m[1] });
const cssDir = new URL('css/', root);
if (existsSync(cssDir)) {
  for (const f of readdirSync(cssDir).filter((n) => n.endsWith('.css'))) {
    sources.push({ name: 'css/' + f, css: readFileSync(new URL(f, cssDir), 'utf8'), isTokens: f === 'tokens.css' });
  }
}

const ALLOWED_WEIGHTS = new Set(['400', '500', '600']);
const ALLOWED_RADII = new Set(['0', '4px', '8px', '12px', '16px', '20px', '999px', '50%', '100%', 'inherit']);

const counts = { offScaleFontWeights: 0, rawHexColours: 0, offScaleRadii: 0, importants: 0 };
for (const { css, isTokens } of sources) {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@font-face\s*\{[^}]*\}/g, '');
  for (const m of stripped.matchAll(/font-weight\s*:\s*([^;}!]+)/g)) {
    const v = m[1].trim();
    if (!ALLOWED_WEIGHTS.has(v) && !v.startsWith('var(') && v !== 'inherit') counts.offScaleFontWeights++;
  }
  if (!isTokens) counts.rawHexColours += (stripped.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length;
  for (const m of stripped.matchAll(/border-radius\s*:\s*([^;}!]+)/g)) {
    const parts = m[1].trim().split(/\s+/);
    if (parts.some((p) => !ALLOWED_RADII.has(p) && !p.startsWith('var(') && p !== '/')) counts.offScaleRadii++;
  }
  counts.importants += (stripped.match(/!important/g) || []).length;
}

const args = process.argv.slice(2);
if (args.includes('--update')) {
  writeFileSync(baselineFile, JSON.stringify(counts, null, 2) + '\n');
  console.log('Baseline updated:', counts);
  process.exit(0);
}
const baseline = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : null;
let failed = false;
for (const [k, v] of Object.entries(counts)) {
  const limit = args.includes('--zero') ? 0 : baseline?.[k];
  const status = limit === undefined ? 'no baseline' : v > limit ? 'FAIL (limit ' + limit + ')' : v < limit ? 'improved (baseline ' + limit + ')' : 'ok';
  if (limit !== undefined && v > limit) failed = true;
  console.log(`${k.padEnd(22)} ${String(v).padStart(5)}  ${status}`);
}
if (failed) {
  console.error('\nToken check failed: new off-system CSS values were added. Use a token from css/tokens.css instead.');
  process.exit(1);
}
console.log('\nToken check passed.' + (args.includes('--zero') ? '' : ' Lower the baseline with --update when counts improve.'));
