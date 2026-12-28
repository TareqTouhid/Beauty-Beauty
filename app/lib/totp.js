// Time-based one-time codes (RFC 6238, SHA-1, 6 digits, 30 seconds): what authenticator apps speak.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const newSecret = () => Array.from(randomBytes(32), (b) => ALPHABET[b % 32]).join('');

function bytes(base32) {
  let bits = '';
  for (const c of base32) bits += ALPHABET.indexOf(c).toString(2).padStart(5, '0');
  return Buffer.from((bits.match(/.{8}/g) || []).map((b) => parseInt(b, 2)));
}

export function codeAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', bytes(secret)).update(counter).digest();
  return String((h.readUInt32BE(h[h.length - 1] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}

/** The 30-second step the code belongs to, or null. One step either side allows for clock drift; a used step is refused. */
export function matchStep(secret, code, after = 0, now = Date.now()) {
  const given = Buffer.from(String(code ?? '').replace(/\s/g, ''));
  if (given.length !== 6) return null;
  const step = Math.floor(now / 30000);
  for (const s of [step - 1, step, step + 1]) if (s > after && timingSafeEqual(given, Buffer.from(codeAt(secret, s)))) return s;
  return null;
}
