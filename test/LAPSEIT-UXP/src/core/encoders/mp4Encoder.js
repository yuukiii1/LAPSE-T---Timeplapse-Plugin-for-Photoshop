(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  /**
   * Hybrid MP4 Exporter
   * Priority order (when backend === 'auto'):
   *   1) Local FFmpeg binary (CEP Node bridge) — studio-grade H.264 yuv420p + faststart
   *   2) WebCodecs H.264 VideoEncoder + pure-JS MP4 muxer — zero setup, hardware accelerated
   *   3) Pure-JS MJPEG-in-MP4 fallback — guaranteed export with zero external dependencies
   */

  function hasWebCodecs() {
    return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
  }

  async function encodeWithWebCodecs(frames, options) {
    var fps = Math.max(1, Math.min(60, options.fps || 12));
    var holdLastSec = options.holdLastFrameSec || 0;
    var maxDim = options.maxDimension || 1280;
    var onProgress = options.onProgress || function () {};

    var firstImg = await CL.frameUtils.loadImage(frames[0].dataUrl);
    var dim = CL.frameUtils.fitDimensions(firstImg.width, firstImg.height, maxDim);

    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');

    var encodedSamples = [];
    var avcC = null;
    var timescale = 90000;
    var frameDurationUnits = Math.round(timescale / fps);
    var frameDurationUs = Math.round(1000000 / fps);

    var encoder = new VideoEncoder({
      output: function (chunk, meta) {
        if (!avcC && meta && meta.decoderConfig && meta.decoderConfig.description) {
          avcC = new Uint8Array(meta.decoderConfig.description);
        }
        var data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        encodedSamples.push({
          data: data,
          duration: frameDurationUnits,
          isKey: chunk.type === 'key'
        });
      },
      error: function (err) {
        throw err;
      }
    });

    // Try Baseline / Main H.264 profiles
    var codecCandidates = ['avc1.42001f', 'avc1.420028', 'avc1.4d0028', 'avc1.640028'];
    var chosenConfig = null;
    for (var ci = 0; ci < codecCandidates.length; ci++) {
      var candidate = {
        codec: codecCandidates[ci],
        width: dim.width,
        height: dim.height,
        bitrate: Math.max(1200000, Math.min(8000000, dim.width * dim.height * 4)),
        framerate: fps
      };
      var support = await VideoEncoder.isConfigSupported(candidate);
      if (support && support.supported) {
        chosenConfig = candidate;
        break;
      }
    }
    if (!chosenConfig) {
      throw new Error('WebCodecs H.264 codec not supported at ' + dim.width + 'x' + dim.height);
    }

    encoder.configure(chosenConfig);

    var extraHoldFrames = Math.round(holdLastSec * fps);
    var contentTotal = frames.length + extraHoldFrames;
    var endPlateFrames = options.endPlateEnabled ? Math.max(1, Math.round((options.endPlateDurationSec || 2) * fps)) : 0;
    var totalFrames = contentTotal + endPlateFrames;
    var frameOffset = 0;

    var lastSrcIdxW = -1;
    for (var i = 0; i < contentTotal; i++) {
      var srcIdx = Math.min(i, frames.length - 1);
      if (srcIdx !== lastSrcIdxW) {
        var img =
          srcIdx === 0
            ? firstImg
            : await CL.frameUtils.loadImage(frames[srcIdx].dataUrl);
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
          CL.frameUtils.drawStepLabel(ctx, dim.width, dim.height, srcIdx + 1, frames[srcIdx].actionName);
        }
        lastSrcIdxW = srcIdx;
      }

      var vf = new VideoFrame(canvas, {
        timestamp: (frameOffset + i) * frameDurationUs,
        duration: frameDurationUs
      });
      var keyFrame = i === 0 || i % Math.max(1, fps * 2) === 0;
      encoder.encode(vf, { keyFrame: keyFrame });
      vf.close();

      onProgress(((frameOffset + i + 1) / totalFrames) * 0.9, 'Encoding H.264 frame ' + (i + 1) + '/' + contentTotal);
    }

    if (endPlateFrames > 0) {
      var epStyle = options.endPlateStyle || 'procreate';
      for (var ep = 0; ep < endPlateFrames; ep++) {
        var idx = frameOffset + contentTotal + ep;
        var prog = endPlateFrames > 1 ? ep / (endPlateFrames - 1) : 1;
        CL.frameUtils.drawEndPlate(canvas, ctx, dim.width, dim.height, options.projectName, options.artistName, prog, epStyle);
        var evf = new VideoFrame(canvas, {
          timestamp: idx * frameDurationUs,
          duration: frameDurationUs
        });
        encoder.encode(evf, { keyFrame: ep === 0 });
        evf.close();
        onProgress(((idx + 1) / totalFrames) * 0.9, 'Encoding end plate ' + (ep + 1) + '/' + endPlateFrames);
      }
    }

    await encoder.flush();
    encoder.close();

    if (!avcC || encodedSamples.length === 0) {
      throw new Error('WebCodecs did not produce H.264 output.');
    }

    var mp4Bytes = CL.mp4Muxer.muxMP4({
      width: dim.width,
      height: dim.height,
      timescale: timescale,
      codec: 'avc1',
      avcC: avcC,
      samples: encodedSamples
    });

    onProgress(1, 'MP4 ready');
    return {
      bytes: mp4Bytes,
      mimeType: 'video/mp4',
      extension: 'mp4',
      codec: 'H.264 (WebCodecs)',
      width: dim.width,
      height: dim.height
    };
  }

  async function encodeWithMjpegMP4(frames, options) {
    var fps = Math.max(1, Math.min(60, options.fps || 12));
    var holdLastSec = options.holdLastFrameSec || 0;
    var maxDim = options.maxDimension || 1280;
    var onProgress = options.onProgress || function () {};

    var firstImg = await CL.frameUtils.loadImage(frames[0].dataUrl);
    var dim = CL.frameUtils.fitDimensions(firstImg.width, firstImg.height, maxDim);
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');

    var timescale = 90000;
    var frameDuration = Math.round(timescale / fps);
    var extraHoldFrames = Math.round(holdLastSec * fps);
    var contentTotal = frames.length + extraHoldFrames;
    var endPlateFrames = options.endPlateEnabled ? Math.max(1, Math.round((options.endPlateDurationSec || 2) * fps)) : 0;
    var total = contentTotal + endPlateFrames;
    var samples = [];

    var lastSrcIdx = -1;
    var cachedHoldJpgBytes = null;
    for (var i = 0; i < contentTotal; i++) {
      var srcIdx = Math.min(i, frames.length - 1);
      var jpgBytes;
      if (srcIdx === lastSrcIdx && cachedHoldJpgBytes) {
        jpgBytes = cachedHoldJpgBytes;
      } else {
        var img = srcIdx === 0 ? firstImg : await CL.frameUtils.loadImage(frames[srcIdx].dataUrl);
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
          CL.frameUtils.drawStepLabel(ctx, dim.width, dim.height, srcIdx + 1, frames[srcIdx].actionName);
        }
        jpgBytes = CL.frameUtils.dataUrlToUint8(canvas.toDataURL('image/jpeg', 0.88));
        lastSrcIdx = srcIdx;
        cachedHoldJpgBytes = jpgBytes;
      }
      samples.push({
        data: jpgBytes,
        duration: frameDuration,
        isKey: true
      });
      onProgress(((i + 1) / total) * 0.9, 'Muxing MP4 frame ' + (i + 1) + '/' + total);
    }

    if (endPlateFrames > 0) {
      var epStyleM = options.endPlateStyle || 'procreate';
      for (var ep = 0; ep < endPlateFrames; ep++) {
        var progM = endPlateFrames > 1 ? ep / (endPlateFrames - 1) : 1;
        CL.frameUtils.drawEndPlate(canvas, ctx, dim.width, dim.height, options.projectName, options.artistName, progM, epStyleM);
        var epBytes = CL.frameUtils.dataUrlToUint8(canvas.toDataURL('image/jpeg', 0.9));
        samples.push({
          data: epBytes,
          duration: frameDuration,
          isKey: true
        });
        onProgress(((contentTotal + ep + 1) / total) * 0.92, 'Animating end plate ' + (ep + 1) + '/' + endPlateFrames);
      }
    }

    var mp4Bytes = CL.mp4Muxer.muxMP4({
      width: dim.width,
      height: dim.height,
      timescale: timescale,
      codec: 'mjpg',
      samples: samples
    });

    onProgress(1, 'MP4 ready');
    return {
      bytes: mp4Bytes,
      mimeType: 'video/mp4',
      extension: 'mp4',
      codec: 'MJPEG/MP4 (Pure JS)',
      width: dim.width,
      height: dim.height
    };
  }

  async function encodeSessionFramesToMP4(frames, options, adapter) {
    options = options || {};
    if (!frames || frames.length === 0) {
      throw new Error('No frames to export.');
    }
    var backend = options.backend || 'auto';

    // 1. FFmpeg via host adapter (available in CEP when FFmpeg is installed)
    if (
      (backend === 'auto' || backend === 'ffmpeg') &&
      adapter &&
      typeof adapter.encodeWithFFmpeg === 'function'
    ) {
      var ffInfo = adapter.detectFFmpeg ? adapter.detectFFmpeg(options.ffmpegPath) : null;
      if (ffInfo && ffInfo.available) {
        return adapter.encodeWithFFmpeg(frames, options, ffInfo.path);
      }
      if (backend === 'ffmpeg') {
        throw new Error('FFmpeg not found. Install FFmpeg or switch MP4 backend to Auto.');
      }
    }

    // 2. WebCodecs H.264 + pure-JS ISO BMFF Muxer
    if ((backend === 'auto' || backend === 'webcodecs') && hasWebCodecs()) {
      try {
        return await encodeWithWebCodecs(frames, options);
      } catch (err) {
        if (backend === 'webcodecs') throw err;
        // Fall through cleanly to pure-JS MJPEG-in-MP4
      }
    }

    // 3. Guaranteed Pure-JS MJPEG-in-MP4
    return encodeWithMjpegMP4(frames, options);
  }

  CL.mp4Encoder = {
    hasWebCodecs: hasWebCodecs,
    encodeSessionFramesToMP4: encodeSessionFramesToMP4
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
