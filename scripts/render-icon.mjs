import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const FFMPEG = 'C:\\ffmpeg-7.1.1-essentials_build\\bin\\ffmpeg.exe';
const BUILD_DIR = path.resolve('build');
const PUBLIC_DIR = path.resolve('public');
const TMP_DIR = path.resolve('.tmp-icon');
fs.mkdirSync(TMP_DIR, { recursive: true });

const W = 512;
const H = 512;
const rgba = Buffer.alloc(W * H * 4);

function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
function mix(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Signed distance functions
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax, pay = py - ay;
  const bax = bx - ax, bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1);
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function sdTriangle(px, py, p0x, p0y, p1x, p1y, p2x, p2y) {
  const e0x = p1x - p0x, e0y = p1y - p0y;
  const e1x = p2x - p1x, e1y = p2y - p1y;
  const e2x = p0x - p2x, e2y = p0y - p2y;
  const v0x = px - p0x, v0y = py - p0y;
  const v1x = px - p1x, v1y = py - p1y;
  const v2x = px - p2x, v2y = py - p2y;

  const pq0x = v0x - e0x * clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1);
  const pq0y = v0y - e0y * clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1);
  const pq1x = v1x - e1x * clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1);
  const pq1y = v1y - e1y * clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1);
  const pq2x = v2x - e2x * clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1);
  const pq2y = v2y - e2y * clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1);

  const s = Math.sign(e0x * e2y - e0y * e2x);
  const d0 = pq0x * pq0x + pq0y * pq0y;
  const d1 = pq1x * pq1x + pq1y * pq1y;
  const d2 = pq2x * pq2x + pq2y * pq2y;
  const c0 = s * (v0x * e0y - v0y * e0x);
  const c1 = s * (v1x * e1y - v1y * e1x);
  const c2 = s * (v2x * e2y - v2y * e2x);
  const d = Math.min(d0, d1, d2);
  const c = Math.min(c0, c1, c2);
  return -Math.sqrt(d) * Math.sign(c);
}

function blendOver(idx, r, g, b, a) {
  const srcA = clamp(a, 0, 1);
  const dstA = rgba[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  rgba[idx] = Math.round((r * srcA + rgba[idx] * dstA * (1 - srcA)) / outA);
  rgba[idx + 1] = Math.round((g * srcA + rgba[idx + 1] * dstA * (1 - srcA)) / outA);
  rgba[idx + 2] = Math.round((b * srcA + rgba[idx + 2] * dstA * (1 - srcA)) / outA);
  rgba[idx + 3] = Math.round(outA * 255);
}

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const idx = (y * W + x) * 4;
    const cx = x - 256;
    const cy = y - 256;

    // 1. Squircle background
    const dBox = sdRoundedBox(cx, cy, 232, 232, 102);
    const bgAlpha = 1 - smoothstep(-1.5, 1.5, dBox);
    if (bgAlpha <= 0) continue;

    // Base dark obsidian gradient + dual ambient glows
    const diag = (x + y) / 1024;
    let r = mix(22, 8, diag);
    let g = mix(22, 10, diag);
    let b = mix(34, 16, diag);

    const distV = Math.hypot(x - 155, y - 160);
    const glowV = Math.exp(-(distV * distV) / (2 * 130 * 130)) * 0.34;
    r = mix(r, 139, glowV);
    g = mix(g, 92, glowV);
    b = mix(b, 246, glowV);

    const distE = Math.hypot(x - 358, y - 352);
    const glowE = Math.exp(-(distE * distE) / (2 * 130 * 130)) * 0.32;
    r = mix(r, 16, glowE);
    g = mix(g, 185, glowE);
    b = mix(b, 129, glowE);

    blendOver(idx, r, g, b, bgAlpha);

    // Metallic gradient rim
    const dRim = Math.abs(dBox + 2.5) - 1.6;
    const rimA = (1 - smoothstep(-1, 1, dRim)) * 0.65;
    if (rimA > 0) {
      const tRim = x / 512;
      blendOver(idx, mix(167, 52, tRim), mix(139, 211, tRim), mix(250, 153, tRim), rimA * bgAlpha);
    }

    // 2. Left Canvas Node-Ribbon (Violet)
    const dLeft1 = sdSegment(x, y, 138, 344, 138, 174) - 22;
    const dLeft2 = sdSegment(x, y, 138, 174, 246, 256) - 20;
    const dLeft3 = sdSegment(x, y, 138, 344, 216, 278) - 18;
    const dLeft = Math.min(dLeft1, dLeft2, dLeft3);
    const leftA = 1 - smoothstep(-1.5, 1.5, dLeft);
    if (leftA > 0) {
      const t = clamp((y - 140) / 220, 0, 1);
      blendOver(idx, mix(196, 109, t), mix(181, 40, t), mix(253, 217, t), leftA);
    }

    // 3. Right Video Factory Ribbon (Emerald-Cyan)
    const dRight1 = sdSegment(x, y, 374, 168, 374, 338) - 22;
    const dRight2 = sdSegment(x, y, 374, 338, 266, 256) - 20;
    const dRight3 = sdSegment(x, y, 374, 168, 296, 234) - 18;
    const dRight = Math.min(dRight1, dRight2, dRight3);
    const rightA = 1 - smoothstep(-1.5, 1.5, dRight);
    if (rightA > 0) {
      const t = clamp((y - 140) / 220, 0, 1);
      blendOver(idx, mix(110, 5, t), mix(231, 150, t), mix(183, 105, t), rightA);
    }

    // 4. Center Luminous Play Prism (Crisp White-Silver)
    const dTri = sdTriangle(x, y, 222, 202, 314, 256, 222, 310) - 4;
    const triA = 1 - smoothstep(-1.5, 1.5, dTri);
    if (triA > 0) {
      const t = clamp((x - 220) / 95, 0, 1);
      blendOver(idx, mix(255, 224, t), mix(255, 231, t), mix(255, 255, t), triA);
    }

    // 5. Glowing Node Anchor Dots
    const dDotL = Math.hypot(x - 138, y - 344) - 14;
    const dotLA = 1 - smoothstep(-1.2, 1.2, dDotL);
    if (dotLA > 0) blendOver(idx, 221, 214, 254, dotLA);

    const dDotR = Math.hypot(x - 374, y - 168) - 14;
    const dotRA = 1 - smoothstep(-1.2, 1.2, dDotR);
    if (dotRA > 0) blendOver(idx, 167, 243, 208, dotRA);
  }
}

// Encode PNG with Node zlib
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

const rawScanlines = Buffer.alloc(H * (1 + W * 4));
for (let y = 0; y < H; y++) {
  const rowStart = y * (1 + W * 4);
  rawScanlines[rowStart] = 0;
  rgba.copy(rawScanlines, rowStart + 1, y * W * 4, (y + 1) * W * 4);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
const pngBuf = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  pngChunk('IHDR', ihdr),
  pngChunk('IDAT', zlib.deflateSync(rawScanlines)),
  pngChunk('IEND', Buffer.alloc(0)),
]);

const png512 = path.join(BUILD_DIR, 'icon.png');
const fav256 = path.join(PUBLIC_DIR, 'favicon.png');
fs.writeFileSync(png512, pngBuf);

// Generate favicon.png (256x256)
execFileSync(FFMPEG, ['-y', '-i', png512, '-vf', 'scale=256:256:flags=lanczos', fav256]);

// Generate multi-size ICO (16, 32, 48, 64, 128, 256)
const sizes = [16, 32, 48, 64, 128, 256];
const pngBuffers = sizes.map((sz) => {
  const p = path.join(TMP_DIR, `icon-${sz}.png`);
  execFileSync(FFMPEG, ['-y', '-i', png512, '-vf', `scale=${sz}:${sz}:flags=lanczos`, p]);
  return { sz, buf: fs.readFileSync(p) };
});

const headerSize = 6 + pngBuffers.length * 16;
let offset = headerSize;
const dirEntries = [];
for (const { sz, buf } of pngBuffers) {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(sz === 256 ? 0 : sz, 0);
  entry.writeUInt8(sz === 256 ? 0 : sz, 1);
  entry.writeUInt8(0, 2);
  entry.writeUInt8(0, 3);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(buf.length, 8);
  entry.writeUInt32LE(offset, 12);
  dirEntries.push(entry);
  offset += buf.length;
}
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2);
icoHeader.writeUInt16LE(pngBuffers.length, 4);
fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), Buffer.concat([icoHeader, ...dirEntries, ...pngBuffers.map((x) => x.buf)]));
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log('Icon redesigned & saved: build/icon.png, build/icon.ico, public/favicon.png');
