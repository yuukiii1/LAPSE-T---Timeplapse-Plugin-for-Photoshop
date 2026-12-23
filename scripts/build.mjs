import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(process.cwd());
const DIST = path.join(ROOT, 'dist');
const TEST_DIR = path.join(ROOT, 'test');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDir(src, dst) {
  ensureDir(dst);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, dstPath);
    } else {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

/**
 * Pure-Node PNG generator for crisp ChronoLayer plugin icons (no sharp/canvas deps).
 */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function generateIconPNG(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const outerR = size * 0.44;
  const ringOuter = size * 0.31;
  const ringInner = size * 0.22;
  const dotR = size * 0.11;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter byte = None
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      const t = (x + y) / (size * 2);

      // Rounded square mask
      const corner = size * 0.22;
      const ax = Math.max(0, Math.abs(dx) - (size / 2 - corner));
      const ay = Math.max(0, Math.abs(dy) - (size / 2 - corner));
      const insideSquare = Math.sqrt(ax * ax + ay * ay) <= corner;

      let r = 0, g = 0, b = 0, a = 0;
      if (insideSquare) {
        // Crisp white & jet ink tile with terracotta (#d45d2a) center dot
        r = 255;
        g = 255;
        b = 255;
        a = 255;

        if (d >= ringInner && d <= ringOuter) {
          r = 10; g = 10; b = 10; a = 255;
        } else if (d <= dotR) {
          r = 212; g = 93; b = 42; a = 255;
        } else if (d > outerR) {
          r = 10; g = 10; b = 10; a = 255;
        }
      }

      const px = rowStart + 1 + x * 4;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = a;
    }
  }

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function writeIcons(targetDir) {
  const iconsDir = path.join(targetDir, 'icons');
  ensureDir(iconsDir);
  fs.writeFileSync(path.join(iconsDir, 'icon-23.png'), generateIconPNG(23));
  fs.writeFileSync(path.join(iconsDir, 'icon-23@2x.png'), generateIconPNG(46));
  fs.writeFileSync(path.join(iconsDir, 'icon-48.png'), generateIconPNG(48));
  fs.writeFileSync(path.join(iconsDir, 'icon-48@2x.png'), generateIconPNG(96));
}

function buildShared(targetDir) {
  ensureDir(targetDir);
  copyDir(path.join(ROOT, 'src', 'ui'), targetDir);
  copyDir(path.join(ROOT, 'src', 'core'), path.join(targetDir, 'src', 'core'));
  copyDir(path.join(ROOT, 'src', 'adapters'), path.join(targetDir, 'src', 'adapters'));
  writeIcons(targetDir);
}

// Clean dist
fs.rmSync(DIST, { recursive: true, force: true });

// 1. Build UXP (Photoshop 2021+)
const uxpOut = path.join(DIST, 'uxp');
buildShared(uxpOut);
fs.copyFileSync(
  path.join(ROOT, 'platforms', 'uxp', 'manifest.json'),
  path.join(uxpOut, 'manifest.json')
);

// 2. Build CEP (Photoshop CC 2014–2024+)
const cepOut = path.join(DIST, 'cep');
buildShared(cepOut);
copyDir(path.join(ROOT, 'platforms', 'cep', 'CSXS'), path.join(cepOut, 'CSXS'));
copyDir(path.join(ROOT, 'platforms', 'cep', 'jsx'), path.join(cepOut, 'jsx'));
fs.copyFileSync(
  path.join(ROOT, 'platforms', 'cep', '.debug'),
  path.join(cepOut, '.debug')
);
const cepFfmpegSrc = path.join(ROOT, 'platforms', 'cep', 'ffmpeg');
if (fs.existsSync(cepFfmpegSrc)) {
  copyDir(cepFfmpegSrc, path.join(cepOut, 'ffmpeg'));
}

// Mirror unpacked test builds into test/ (no zipping)
fs.rmSync(TEST_DIR, { recursive: true, force: true });
const testUxp = path.join(TEST_DIR, 'LAPSEIT-UXP');
const testCep = path.join(TEST_DIR, 'LAPSEIT-CEP');
copyDir(uxpOut, testUxp);
copyDir(cepOut, testCep);

console.log('LAPSE!T build complete:');
console.log('  - UXP (PS 2021+):       ', uxpOut);
console.log('  - CEP (CC 2014-2024+):  ', cepOut);
console.log('  - Test UXP folder:      ', testUxp);
console.log('  - Test CEP folder:      ', testCep);
