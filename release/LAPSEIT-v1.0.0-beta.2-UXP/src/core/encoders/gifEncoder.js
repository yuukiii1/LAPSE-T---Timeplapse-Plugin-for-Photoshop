(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  /**
   * Pure-JS GIF89a Animated Encoder
   * - Zero external dependencies (works identically in UXP, CEP, browsers, and Node)
   * - Uses median-cut 256-color quantization with optional Floyd-Steinberg dithering
   * - Variable-length LZW compression + Netscape 2.0 infinite loop extension
   */

  function ByteWriter() {
    this.chunks = [];
    this.buf = [];
  }
  ByteWriter.prototype.byte = function (b) {
    this.buf.push(b & 0xff);
    if (this.buf.length >= 16384) this.flush();
  };
  ByteWriter.prototype.bytes = function (arr) {
    for (var i = 0; i < arr.length; i++) this.byte(arr[i]);
  };
  ByteWriter.prototype.uint16LE = function (v) {
    this.byte(v & 0xff);
    this.byte((v >> 8) & 0xff);
  };
  ByteWriter.prototype.ascii = function (str) {
    for (var i = 0; i < str.length; i++) this.byte(str.charCodeAt(i));
  };
  ByteWriter.prototype.flush = function () {
    if (this.buf.length > 0) {
      this.chunks.push(new Uint8Array(this.buf));
      this.buf = [];
    }
  };
  ByteWriter.prototype.toUint8Array = function () {
    this.flush();
    var total = 0;
    for (var i = 0; i < this.chunks.length; i++) total += this.chunks[i].length;
    var out = new Uint8Array(total);
    var offset = 0;
    for (var j = 0; j < this.chunks.length; j++) {
      out.set(this.chunks[j], offset);
      offset += this.chunks[j].length;
    }
    return out;
  };

  /**
   * Fast median-cut palette quantizer (up to 256 colors).
   * Returns { palette: Uint8Array(768), lookup(r, g, b): index }
   */
  function buildPalette(rgba, maxColors) {
    var pixelCount = rgba.length >> 2;
    var stride = Math.max(1, Math.floor(pixelCount / 12000));
    var samples = [];
    for (var i = 0; i < pixelCount; i += stride) {
      var o = i << 2;
      samples.push([rgba[o], rgba[o + 1], rgba[o + 2]]);
    }
    if (samples.length === 0) samples.push([0, 0, 0]);

    function makeBox(pts) {
      var rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
      for (var k = 0; k < pts.length; k++) {
        var p = pts[k];
        if (p[0] < rMin) rMin = p[0];
        if (p[0] > rMax) rMax = p[0];
        if (p[1] < gMin) gMin = p[1];
        if (p[1] > gMax) gMax = p[1];
        if (p[2] < bMin) bMin = p[2];
        if (p[2] > bMax) bMax = p[2];
      }
      var rRange = rMax - rMin;
      var gRange = gMax - gMin;
      var bRange = bMax - bMin;
      var channel = rRange >= gRange && rRange >= bRange ? 0 : gRange >= bRange ? 1 : 2;
      return {
        pts: pts,
        range: Math.max(rRange, gRange, bRange),
        channel: channel
      };
    }

    var boxes = [makeBox(samples)];
    while (boxes.length < maxColors) {
      var bestIdx = -1;
      var bestScore = -1;
      for (var bi = 0; bi < boxes.length; bi++) {
        if (boxes[bi].pts.length < 2) continue;
        var score = boxes[bi].range * Math.sqrt(boxes[bi].pts.length);
        if (score > bestScore) {
          bestScore = score;
          bestIdx = bi;
        }
      }
      if (bestIdx === -1 || boxes[bestIdx].range === 0) break;
      var box = boxes.splice(bestIdx, 1)[0];
      var ch = box.channel;
      box.pts.sort(function (a, b) {
        return a[ch] - b[ch];
      });
      var mid = box.pts.length >> 1;
      boxes.push(makeBox(box.pts.slice(0, mid)));
      boxes.push(makeBox(box.pts.slice(mid)));
    }

    var palette = new Uint8Array(256 * 3);
    var count = boxes.length;
    for (var ci = 0; ci < count; ci++) {
      var pts = boxes[ci].pts;
      var rSum = 0, gSum = 0, bSum = 0;
      for (var pi = 0; pi < pts.length; pi++) {
        rSum += pts[pi][0];
        gSum += pts[pi][1];
        bSum += pts[pi][2];
      }
      var n = pts.length || 1;
      palette[ci * 3] = Math.round(rSum / n);
      palette[ci * 3 + 1] = Math.round(gSum / n);
      palette[ci * 3 + 2] = Math.round(bSum / n);
    }

    // 15-bit RGB cache for very fast nearest-color lookups
    var cache = new Int16Array(32768);
    for (var c = 0; c < cache.length; c++) cache[c] = -1;

    function nearest(r, g, b) {
      var rc = r < 0 ? 0 : r > 255 ? 255 : r;
      var gc = g < 0 ? 0 : g > 255 ? 255 : g;
      var bc = b < 0 ? 0 : b > 255 ? 255 : b;
      var key = ((rc >> 3) << 10) | ((gc >> 3) << 5) | (bc >> 3);
      var hit = cache[key];
      if (hit !== -1) return hit;

      var best = 0;
      var bestDist = 1e9;
      for (var idx = 0; idx < count; idx++) {
        var o = idx * 3;
        var dr = rc - palette[o];
        var dg = gc - palette[o + 1];
        var db = bc - palette[o + 2];
        var dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) {
          bestDist = dist;
          best = idx;
          if (dist === 0) break;
        }
      }
      cache[key] = best;
      return best;
    }

    return { palette: palette, count: count, nearest: nearest };
  }

  function mapPixels(rgba, width, height, pal, dither) {
    var indices = new Uint8Array(width * height);
    if (!dither) {
      for (var i = 0; i < width * height; i++) {
        var o = i << 2;
        indices[i] = pal.nearest(rgba[o], rgba[o + 1], rgba[o + 2]);
      }
      return indices;
    }

    // Floyd-Steinberg error diffusion
    var work = new Float32Array(width * height * 3);
    for (var p = 0; p < width * height; p++) {
      var src = p << 2;
      var dst = p * 3;
      work[dst] = rgba[src];
      work[dst + 1] = rgba[src + 1];
      work[dst + 2] = rgba[src + 2];
    }

    for (var y = 0; y < height; y++) {
      for (var x = 0; x < width; x++) {
        var idx = y * width + x;
        var wOff = idx * 3;
        var oldR = work[wOff];
        var oldG = work[wOff + 1];
        var oldB = work[wOff + 2];
        var palIdx = pal.nearest(oldR, oldG, oldB);
        indices[idx] = palIdx;
        var po = palIdx * 3;
        var errR = oldR - pal.palette[po];
        var errG = oldG - pal.palette[po + 1];
        var errB = oldB - pal.palette[po + 2];

        if (x + 1 < width) {
          var n1 = (idx + 1) * 3;
          work[n1] += errR * 0.4375;
          work[n1 + 1] += errG * 0.4375;
          work[n1 + 2] += errB * 0.4375;
        }
        if (y + 1 < height) {
          if (x > 0) {
            var n2 = (idx + width - 1) * 3;
            work[n2] += errR * 0.1875;
            work[n2 + 1] += errG * 0.1875;
            work[n2 + 2] += errB * 0.1875;
          }
          var n3 = (idx + width) * 3;
          work[n3] += errR * 0.3125;
          work[n3 + 1] += errG * 0.3125;
          work[n3 + 2] += errB * 0.3125;
          if (x + 1 < width) {
            var n4 = (idx + width + 1) * 3;
            work[n4] += errR * 0.0625;
            work[n4 + 1] += errG * 0.0625;
            work[n4 + 2] += errB * 0.0625;
          }
        }
      }
    }
    return indices;
  }

  /**
   * GIF LZW encoder outputting sub-blocks with minCodeSize = 8.
   */
  function writeLZW(writer, indices, minCodeSize) {
    writer.byte(minCodeSize);
    var clearCode = 1 << minCodeSize;
    var endCode = clearCode + 1;
    var codeSize = minCodeSize + 1;
    var nextCode = endCode + 1;
    // Sparse hash table for fast LZW lookup with minimal memory
    var table = Object.create(null);

    var bitBuf = 0;
    var bitCount = 0;
    var subBlock = [];

    function emitByte(b) {
      subBlock.push(b & 0xff);
      if (subBlock.length === 255) {
        writer.byte(255);
        writer.bytes(subBlock);
        subBlock = [];
      }
    }

    function emitCode(code) {
      bitBuf |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        emitByte(bitBuf & 0xff);
        bitBuf >>= 8;
        bitCount -= 8;
      }
    }

    function resetTable() {
      table = Object.create(null);
      codeSize = minCodeSize + 1;
      nextCode = endCode + 1;
    }

    emitCode(clearCode);
    var prefix = indices[0];
    for (var i = 1; i < indices.length; i++) {
      var k = indices[i];
      var key = (prefix << 8) | k;
      var entry = table[key];
      if (entry !== undefined) {
        prefix = entry;
      } else {
        emitCode(prefix);
        if (nextCode < 4096) {
          table[key] = nextCode++;
          if (nextCode > 1 << codeSize && codeSize < 12) {
            codeSize++;
          }
        } else {
          emitCode(clearCode);
          resetTable();
        }
        prefix = k;
      }
    }
    emitCode(prefix);
    emitCode(endCode);

    if (bitCount > 0) emitByte(bitBuf & 0xff);
    if (subBlock.length > 0) {
      writer.byte(subBlock.length);
      writer.bytes(subBlock);
    }
    writer.byte(0); // block terminator
  }

  /**
   * Encode an array of raw RGBA frames into a GIF89a Uint8Array.
   * frames: [{ rgba: Uint8ClampedArray|Uint8Array, delayMs: number }]
   */
  function encodeRGBAFrames(width, height, frames, options) {
    options = options || {};
    var loop = options.loop !== false;
    var dither = options.dither !== false;
    var onProgress = options.onProgress || function () {};
    var w = new ByteWriter();

    // Header
    w.ascii('GIF89a');

    // Logical Screen Descriptor (no global color table; each frame uses optimized local palette)
    w.uint16LE(width);
    w.uint16LE(height);
    w.byte(0x70); // color resolution = 8 bits, no GCT
    w.byte(0x00); // background color index
    w.byte(0x00); // pixel aspect ratio

    // Netscape 2.0 Application Extension for looping
    if (loop) {
      w.byte(0x21);
      w.byte(0xff);
      w.byte(0x0b);
      w.ascii('NETSCAPE2.0');
      w.byte(0x03);
      w.byte(0x01);
      w.uint16LE(0); // 0 = loop forever
      w.byte(0x00);
    }

    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      var delayCs = Math.max(2, Math.round((f.delayMs || 83) / 10));

      // Graphic Control Extension
      w.byte(0x21);
      w.byte(0xf9);
      w.byte(0x04);
      w.byte(0x04); // disposal method = do not dispose
      w.uint16LE(delayCs);
      w.byte(0x00); // transparent color index (unused)
      w.byte(0x00);

      var pal = buildPalette(f.rgba, 256);
      var indices = mapPixels(f.rgba, width, height, pal, dither);

      // Image Descriptor
      w.byte(0x2c);
      w.uint16LE(0);
      w.uint16LE(0);
      w.uint16LE(width);
      w.uint16LE(height);
      w.byte(0x87); // Local Color Table flag + 256 entries (2^(7+1))

      // Local Color Table
      w.bytes(pal.palette);

      // LZW compressed pixel indices
      writeLZW(w, indices, 8);
      onProgress((i + 1) / frames.length, 'Encoding GIF frame ' + (i + 1) + '/' + frames.length);
    }

    // Trailer
    w.byte(0x3b);
    return w.toUint8Array();
  }

  /**
   * Browser/CEP/UXP helper: encodes recorded session frames (dataUrls) to GIF89a Blob/Uint8Array.
   */
  async function encodeSessionFramesToGif(frames, options) {
    options = options || {};
    if (!frames || frames.length === 0) {
      throw new Error('No frames to export.');
    }
    var fps = Math.max(1, Math.min(30, options.fps || 12));
    var holdLastSec = options.holdLastFrameSec || 0;
    var maxDim = options.maxDimension || 720;
    var dither = options.dither !== false;
    var loop = options.loop !== false;
    var onProgress = options.onProgress || function () {};

    var firstImg = await CL.frameUtils.loadImage(frames[0].dataUrl);
    var dim = CL.frameUtils.fitDimensions(firstImg.width, firstImg.height, maxDim);
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d', { willReadFrequently: true });

    var rgbaFrames = [];
    for (var i = 0; i < frames.length; i++) {
      var img = i === 0 ? firstImg : await CL.frameUtils.loadImage(frames[i].dataUrl);
      CL.frameUtils.drawFrameToCanvas(img, canvas, ctx, dim.width, dim.height, '#111215');
      if (options.watermarkEnabled) {
        CL.frameUtils.drawWatermark(ctx, dim.width, dim.height, {
          text: options.watermarkText,
          artistName: options.artistName,
          projectName: options.projectName,
          position: options.watermarkPosition,
          opacity: options.watermarkOpacity,
          sizePct: options.watermarkSizePct,
          color: options.watermarkColor,
          rotation: options.watermarkRotation
        });
      }
      if (options.showStepLabel) {
        CL.frameUtils.drawStepLabel(ctx, dim.width, dim.height, i + 1, frames[i].actionName);
      }
      var imgData = ctx.getImageData(0, 0, dim.width, dim.height);
      var isLast = i === frames.length - 1;
      var delayMs = Math.round(1000 / fps) + (isLast ? Math.round(holdLastSec * 1000) : 0);
      rgbaFrames.push({
        rgba: imgData.data,
        delayMs: delayMs
      });
      onProgress(((i + 1) / frames.length) * 0.4, 'Preparing frame ' + (i + 1) + '/' + frames.length);
      if (i % 4 === 3) {
        await new Promise(function (resolve) { setTimeout(resolve, 0); });
      }
    }

    if (options.endPlateEnabled && (options.endPlateDurationSec || 0) > 0) {
      var epDurMs = Math.round((options.endPlateDurationSec || 2.5) * 1000);
      var epStyle = options.endPlateStyle || 'procreate';
      if (epStyle === 'static') {
        CL.frameUtils.drawEndPlate(canvas, ctx, dim.width, dim.height, options.projectName, options.artistName, 1, 'static');
        rgbaFrames.push({ rgba: ctx.getImageData(0, 0, dim.width, dim.height).data, delayMs: epDurMs });
      } else {
        // GIF-friendly smooth reveal cadence (~10 animation steps + held final frame)
        var epSteps = 10;
        var animSpanMs = Math.round(epDurMs * 0.62);
        var stepMs = Math.max(40, Math.round(animSpanMs / epSteps));
        for (var e = 0; e < epSteps; e++) {
          var prog = (e / epSteps) * 0.68;
          CL.frameUtils.drawEndPlate(canvas, ctx, dim.width, dim.height, options.projectName, options.artistName, prog, epStyle);
          rgbaFrames.push({ rgba: ctx.getImageData(0, 0, dim.width, dim.height).data, delayMs: stepMs });
        }
        // Final crisp hold frame
        CL.frameUtils.drawEndPlate(canvas, ctx, dim.width, dim.height, options.projectName, options.artistName, 0.78, epStyle);
        rgbaFrames.push({ rgba: ctx.getImageData(0, 0, dim.width, dim.height).data, delayMs: Math.max(200, epDurMs - stepMs * epSteps) });
      }
    }

    var bytes = encodeRGBAFrames(dim.width, dim.height, rgbaFrames, {
      loop: loop,
      dither: dither,
      onProgress: function (p, msg) {
        onProgress(0.4 + p * 0.6, msg);
      }
    });

    return {
      bytes: bytes,
      mimeType: 'image/gif',
      extension: 'gif',
      codec: 'GIF89a (Pure JS)',
      width: dim.width,
      height: dim.height
    };
  }

  CL.gifEncoder = {
    encodeRGBAFrames: encodeRGBAFrames,
    encodeSessionFramesToGif: encodeSessionFramesToGif
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
