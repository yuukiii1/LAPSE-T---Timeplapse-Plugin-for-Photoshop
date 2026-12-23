import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.resolve ? process.resolve('.') : path.resolve(process.cwd());

function loadClassicScript(relPath) {
  const full = path.join(ROOT, relPath);
  const code = fs.readFileSync(full, 'utf8');
  vm.runInThisContext(code, { filename: full });
}

// Load core modules into globalThis
loadClassicScript('src/core/utils/emitter.js');
loadClassicScript('src/core/encoders/frameUtils.js');
loadClassicScript('src/core/encoders/gifEncoder.js');
loadClassicScript('src/core/encoders/mp4Muxer.js');
loadClassicScript('src/core/store.js');

const CL = globalThis.ChronoLayer;

// 1. Test SessionStore de-duplication & lifecycle
const store = new CL.SessionStore();
const f1 = store.addFrame({ dataUrl: 'data:image/jpeg;base64,AAAA', actionName: 'Open', width: 100, height: 100, hash: 'h1' });
const f2 = store.addFrame({ dataUrl: 'data:image/jpeg;base64,AAAA', actionName: 'NoOp', width: 100, height: 100, hash: 'h1' });
const f3 = store.addFrame({ dataUrl: 'data:image/jpeg;base64,BBBB', actionName: 'Brush', width: 100, height: 100, hash: 'h2' });
assert.ok(f1, 'First frame should be added');
assert.equal(f2, null, 'Duplicate frame should be skipped');
assert.ok(f3, 'Distinct frame should be added');
assert.equal(store.frames.length, 2, 'Store should contain 2 frames');
assert.equal(store.skippedDuplicates, 1, 'Store should count 1 skipped duplicate');
store.deleteFrame(0);
assert.equal(store.frames.length, 1, 'Delete should leave 1 frame');
assert.equal(CL.frameUtils.projectNameFromFilename('Cyberpunk_Poster_v3.psd'), 'Cyberpunk Poster v3', 'Should derive clean project name from PSD');
assert.equal(CL.frameUtils.projectNameFromFilename(''), 'Untitled Project', 'Should fall back to Untitled Project');
assert.equal(CL.frameUtils.isValidJpeg(new Uint8Array([0xff, 0xd8, 0x00, 0xff, 0xd9])), true, 'Valid JPEG markers should pass');
assert.equal(CL.frameUtils.isValidJpeg(new Uint8Array([0xff, 0xd8, 0x00, 0x00])), false, 'Truncated JPEG should fail integrity check');
const sq = CL.frameUtils.fitDimensions(3000, 3000, 720);
assert.ok(sq.width === sq.height && sq.width % 2 === 0 && sq.width <= 1280, 'Area scaling should preserve square aspect & even dims');
store.addFrame({ dataUrl: 'data:image/jpeg;base64,CCCC', actionName: 'Alpha', width: 100, height: 100, hash: 'h3', timestamp: 200 });
store.addFrame({ dataUrl: 'data:image/jpeg;base64,DDDD', actionName: 'Zulu', width: 100, height: 100, hash: 'h4', timestamp: 100 });
store.sortFrames('action');
assert.equal(store.frames[0].actionName, 'Alpha', 'Action sort should place Alpha first');
store.sortFrames('chrono');
assert.equal(store.frames[0].actionName, 'Zulu', 'Chrono sort should order by timestamp ascending');
store.sortFrames('reverse');
assert.equal(store.frames[0].actionName, 'Brush', 'Reverse sort should place newest timestamp first');
assert.equal(store.frames[store.frames.length - 1].actionName, 'Zulu', 'Reverse sort should place oldest timestamp last');
console.log('[PASS] SessionStore de-duplication, stats, delete, sort & PSD name parser');

// 2. Test Pure-JS GIF89a Encoder
const W = 16;
const H = 16;
function solidFrame(r, g, b) {
  const rgba = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = 255;
  }
  return { rgba, delayMs: 100 };
}

const gifBytes = CL.gifEncoder.encodeRGBAFrames(
  W,
  H,
  [solidFrame(255, 77, 106), solidFrame(59, 130, 246), solidFrame(34, 197, 94)],
  { loop: true, dither: false }
);
const header = Buffer.from(gifBytes.slice(0, 6)).toString('ascii');
assert.equal(header, 'GIF89a', 'GIF must start with GIF89a header');
assert.equal(gifBytes[gifBytes.length - 1], 0x3b, 'GIF must end with 0x3B trailer');
const gifStr = Buffer.from(gifBytes).toString('latin1');
assert.ok(gifStr.includes('NETSCAPE2.0'), 'Looped GIF must include NETSCAPE2.0 extension');
console.log(`[PASS] GIF89a Encoder (${gifBytes.length} bytes, valid header + loop + trailer)`);

// 3. Test Pure-JS ISO BMFF MP4 Muxer
const dummyJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
const mp4Bytes = CL.mp4Muxer.muxMP4({
  width: 320,
  height: 200,
  timescale: 90000,
  codec: 'mjpg',
  samples: [
    { data: dummyJpg, duration: 7500, isKey: true },
    { data: dummyJpg, duration: 7500, isKey: true }
  ]
});
const ftypTag = Buffer.from(mp4Bytes.slice(4, 8)).toString('ascii');
assert.equal(ftypTag, 'ftyp', 'MP4 must begin with ftyp box');
const mp4Latin = Buffer.from(mp4Bytes).toString('latin1');
const moovIdx = mp4Latin.indexOf('moov');
const mdatIdx = mp4Latin.indexOf('mdat');
assert.ok(moovIdx > 0 && mdatIdx > moovIdx, 'Faststart MP4 must place moov before mdat');

// Verify stco chunk offset points directly at first byte of mdat payload
const stcoIdx = mp4Latin.indexOf('stco');
assert.ok(stcoIdx > 0, 'MP4 must include stco chunk offset table');
const view = new DataView(mp4Bytes.buffer, mp4Bytes.byteOffset, mp4Bytes.byteLength);
const stcoOffset = view.getUint32(stcoIdx + 12, false);
assert.equal(stcoOffset, mdatIdx + 4, 'stco offset must point to exact start of mdat payload');
console.log(`[PASS] ISO BMFF MP4 Muxer (${mp4Bytes.length} bytes, faststart moov+mdat, exact stco=${stcoOffset})`);

// 4. Verify generated dist artifacts exist
for (const target of [
  'dist/uxp/manifest.json',
  'dist/uxp/index.html',
  'dist/uxp/icons/icon-23.png',
  'dist/uxp/icons/icon-48.png',
  'dist/cep/CSXS/manifest.xml',
  'dist/cep/jsx/host.jsx',
  'dist/cep/index.html',
  'dist/uxp/fonts/Merchant_Copy.ttf',
  'dist/cep/fonts/Merchant_Copy.ttf'
]) {
  assert.ok(fs.existsSync(path.join(ROOT, target)), `Missing build artifact: ${target}`);
}
console.log('[PASS] All UXP and CEP dist artifacts verified');
