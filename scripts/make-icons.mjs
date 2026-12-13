// Generates icons/icon{16,32,48,128}.png for KeyBit — no dependencies.
// Draws the BetterGov-style mark: a sharp service-blue square, white key, flag-gold corner chip.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "icons");
mkdirSync(outDir, { recursive: true });

const S = 4; // supersample factor for anti-aliasing

const BLUE = [0, 56, 168, 255]; // #0038A8 — Philippine flag blue
const GOLD = [255, 207, 74, 255]; // #FFCF4A — flag gold
const WHITE = [255, 255, 255, 255];

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

// All geometry is authored in the SVG's 128×128 viewBox, scaled to the render size.
function render(size) {
  const n = size * S;
  const k = n / 128;
  const px = new Float32Array(n * n * 4);

  function blend(x, y, [r, g, b, a], cov) {
    if (x < 0 || y < 0 || x >= n || y >= n || cov <= 0) return;
    const i = (y * n + x) * 4;
    const sa = (a / 255) * cov;
    const da = px[i + 3] / 255;
    const oa = sa + da * (1 - sa);
    if (oa <= 0) return;
    px[i] = (r * sa + px[i] * da * (1 - sa)) / oa;
    px[i + 1] = (g * sa + px[i + 1] * da * (1 - sa)) / oa;
    px[i + 2] = (b * sa + px[i + 2] * da * (1 - sa)) / oa;
    px[i + 3] = oa * 255;
  }

  // Analytic-coverage circle.
  function circle(cx, cy, r, col) {
    cx *= k; cy *= k; r *= k;
    for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) {
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        blend(x, y, col, clamp(r - d + 0.5, 0, 1));
      }
    }
  }

  // Simple polygon fill, even-odd, sampled at pixel centres (AA comes from the 4× supersample).
  function poly(points, col) {
    const pts = points.map(([x, y]) => [x * k, y * k]);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
    for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(n - 1, Math.ceil(maxY)); y++) {
      for (let x = Math.max(0, Math.floor(minX)); x <= Math.min(n - 1, Math.ceil(maxX)); x++) {
        const pxp = x + 0.5, pyp = y + 0.5;
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i], [xj, yj] = pts[j];
          if ((yi > pyp) !== (yj > pyp) && pxp < ((xj - xi) * (pyp - yi)) / (yj - yi) + xi) inside = !inside;
        }
        if (inside) blend(x, y, col, 1);
      }
    }
  }

  // background — a full-bleed sharp square, radius zero like the reference system
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) blend(x, y, BLUE, 1);

  // key bow: white circle, punched with a blue hole
  circle(51, 47, 22, WHITE);
  // key stem + teeth: the silhouette of the original SVG path, as a polygon
  poly([[59, 68], [69, 78], [69, 90], [81, 90], [81, 102], [98, 102], [98, 85], [76, 63]], WHITE);
  circle(51, 47, 8, BLUE);
  // flag-gold corner chip
  poly([[94, 24], [106, 24], [106, 36], [94, 36]], GOLD);

  // downsample SxS blocks with alpha-weighted averaging
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < S; dy++) {
        for (let dx = 0; dx < S; dx++) {
          const i = ((y * S + dy) * n + x * S + dx) * 4;
          const aa = px[i + 3];
          r += px[i] * aa;
          g += px[i + 1] * aa;
          b += px[i + 2] * aa;
          a += aa;
        }
      }
      const o = (y * size + x) * 4;
      if (a > 0) {
        out[o] = Math.round(r / a);
        out[o + 1] = Math.round(g / a);
        out[o + 2] = Math.round(b / a);
      }
      out[o + 3] = Math.round(a / (S * S));
    }
  }
  return out;
}

const CRC_TABLE = new Int32Array(256).map((_, i) => {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(buf) {
  let c = ~0;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const name = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([len, name, data, crc]);
}

function png(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(join(outDir, `icon${size}.png`), png(size, render(size)));
}
console.log(`Icons written to ${outDir}`);
