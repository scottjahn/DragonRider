// Generates placeholder PWA icons (no dependencies): node scripts/make-icons.mjs
// Replace public/icons/*.png with real artwork whenever you like.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x / size, y / size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
// Wing silhouette: a scalloped bat wing either side of a plasma orb.
function inWing(u, v) {
  const x = Math.abs(u - 0.5), y = v - 0.5;
  if (x < 0.06 || x > 0.44) return false;
  const top = -0.2 + (x - 0.06) * 0.55;                    // leading edge rises outward
  const scallop = 0.06 * Math.abs(Math.sin((x - 0.06) * 26)); // trailing-edge scallops
  const bottom = 0.08 - (x - 0.06) * 0.25 - scallop;
  return y > top - 0.12 * Math.sin((x - 0.06) * 8) && y < bottom;
}
function art(u, v, safe) {
  // safe < 1 shrinks artwork into the maskable safe zone
  const su = 0.5 + (u - 0.5) / safe, sv = 0.5 + (v - 0.5) / safe;
  const d = Math.hypot(u - 0.5, v - 0.45);
  let r = 13 + 30 * (1 - d), g = 18 + 25 * (1 - d), b = 32 + 45 * (1 - d); // night sky
  const od = Math.hypot(su - 0.5, sv - 0.62) / 0.13;
  const glow = Math.max(0, 1 - od / 2.2);
  r += 155 * glow * glow; g += 77 * glow * glow; b += 255 * glow * glow;
  if (od < 1) { const k = 1 - od; r = 166 + 89 * k; g = 77 + 178 * k; b = 255; }
  if (inWing(su, sv)) { r = 22; g = 22; b = 30; }
  return [clamp(r), clamp(g), clamp(b), 255];
}

mkdirSync('public/icons', { recursive: true });
for (const s of [192, 512]) writeFileSync(`public/icons/icon-${s}.png`, png(s, (u, v) => art(u, v, 1)));
writeFileSync('public/icons/icon-maskable-512.png', png(512, (u, v) => art(u, v, 0.72)));
writeFileSync('public/icons/apple-touch-icon.png', png(180, (u, v) => art(u, v, 0.85)));
console.log('icons written to public/icons');
