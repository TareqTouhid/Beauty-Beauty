// Builds web images from app/assets/originals/*.jpg into app/public/img/:
// AVIF, WebP and JPEG at several widths (never upscaled) plus manifest.json (widths, size, content hash).
// Usage: cd app && npm run images      (needs `npm install` for the sharp dev dependency; outputs are committed)
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

const src = new URL('../assets/originals/', import.meta.url);
const out = new URL('../public/img/', import.meta.url);
const WIDTHS = [400, 800, 1200];
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const manifest = {};
for (const f of readdirSync(src).filter((n) => /\.(jpe?g|png)$/i.test(n)).sort()) {
  const key = f.replace(/\.\w+$/, '');
  const buf = readFileSync(new URL(f, src));
  const meta = await sharp(buf).metadata();
  const widths = [...new Set([...WIDTHS.filter((w) => w < meta.width), meta.width])];
  for (const w of widths) {
    const img = sharp(buf).rotate().resize({ width: w, withoutEnlargement: true });
    await img.clone().avif({ quality: 50, effort: 6 }).toFile(new URL(`${key}-${w}.avif`, out).pathname);
    await img.clone().webp({ quality: 74, effort: 6 }).toFile(new URL(`${key}-${w}.webp`, out).pathname);
    await img.clone().jpeg({ quality: 78, mozjpeg: true }).toFile(new URL(`${key}-${w}.jpg`, out).pathname);
  }
  manifest[key] = { w: meta.width, h: meta.height, widths, v: createHash('sha1').update(buf).digest('hex').slice(0, 8) };
}
writeFileSync(new URL('manifest.json', out), JSON.stringify(manifest, null, 1) + '\n');
console.log(`built ${Object.keys(manifest).length} images`);
