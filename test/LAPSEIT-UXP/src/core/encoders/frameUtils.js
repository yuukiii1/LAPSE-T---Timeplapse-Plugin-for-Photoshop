(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  /**
   * Area-normalized scaling (inspired by F_Record): keeps total pixel area consistent
   * across portrait, square, and ultrawide canvases while enforcing even H.264 dimensions.
   */
  function fitDimensions(srcW, srcH, targetRes) {
    var w = Math.max(2, srcW || 640);
    var h = Math.max(2, srcH || 360);
    var res = targetRes || 960;
    var area = w * h;
    var targetArea = res * res * (16 / 9);
    var scale = Math.min(Math.sqrt(targetArea / Math.max(1, area)), 1);
    w = Math.round(w * scale);
    h = Math.round(h * scale);
    w = Math.max(16, w - (w % 2));
    h = Math.max(16, h - (h % 2));
    return { width: w, height: h };
  }

  /**
   * Verify JPEG integrity (SOI 0xFF 0xD8 and EOI 0xFF 0xD9) so truncated frames never crash exports.
   */
  function isValidJpeg(bytes) {
    if (!bytes || bytes.length < 4) return false;
    return (
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[bytes.length - 2] === 0xff &&
      bytes[bytes.length - 1] === 0xd9
    );
  }

  function loadImage(dataUrl) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        resolve(img);
      };
      img.onerror = function (err) {
        reject(new Error('Failed to decode frame image'));
      };
      img.src = dataUrl;
    });
  }

  function drawFrameToCanvas(img, canvas, ctx, targetW, targetH, bgColor) {
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.fillStyle = bgColor || '#111215';
    ctx.fillRect(0, 0, targetW, targetH);

    var scale = Math.min(targetW / img.width, targetH / img.height);
    var dw = Math.round(img.width * scale);
    var dh = Math.round(img.height * scale);
    var dx = Math.round((targetW - dw) / 2);
    var dy = Math.round((targetH - dh) / 2);
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  /**
   * Derive a clean human-readable project name from a PSD/document filename.
   */
  function projectNameFromFilename(filename) {
    if (!filename) return 'Untitled Project';
    var base = String(filename).replace(/\.[^.]+$/, '');
    base = base.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
    return base || 'Untitled Project';
  }

  /**
   * Render a clean, borderless watermark bound to project dimensions,
   * supporting 9-point position, opacity, proportional size (up to 200px), color, and rotation.
   * options: { text, artistName, projectName, position, opacity (0..1), sizePct (1.5..30), color, rotation (-90..90) }
   */
  function drawWatermark(ctx, targetW, targetH, optionsOrArtist, maybeProject) {
    var opts =
      typeof optionsOrArtist === 'object' && optionsOrArtist !== null
        ? optionsOrArtist
        : { artistName: optionsOrArtist, projectName: maybeProject };

    var text =
      (opts.text || '').trim() ||
      (opts.artistName || '').trim() ||
      (opts.projectName || '').trim();
    if (!text) return;

    var pos = opts.position || 'br';
    var opacity = typeof opts.opacity === 'number' ? Math.max(0.05, Math.min(1, opts.opacity)) : 0.85;
    var sizePct = typeof opts.sizePct === 'number' ? Math.max(1.0, Math.min(35.0, opts.sizePct)) : 3.2;
    var rotationDeg = typeof opts.rotation === 'number' ? opts.rotation : 0;
    var color = opts.color || '#eceef2';

    // Bind font size directly to project short-side dimension (supports up to 200px+ on export)
    var shortSide = Math.min(targetW, targetH);
    var fontSize = Math.max(8, Math.min(200, Math.round(shortSide * (sizePct / 100))));
    var margin = Math.max(10, Math.round(shortSide * 0.036));

    ctx.save();
    ctx.font = '500 ' + fontSize + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    var metrics = ctx.measureText(text);
    var textW = Math.ceil(metrics.width);
    var textH = Math.ceil(fontSize * 1.15);

    var rad = (rotationDeg * Math.PI) / 180;
    var cos = Math.abs(Math.cos(rad));
    var sin = Math.abs(Math.sin(rad));
    var rotW = textW * cos + textH * sin;
    var rotH = textW * sin + textH * cos;

    // Compute rotated center point so text stays cleanly inset from canvas edges
    var cx = targetW - margin - rotW / 2;
    var cy = targetH - margin - rotH / 2;

    if (pos.indexOf('l') !== -1) cx = margin + rotW / 2;
    else if (pos === 'tc' || pos === 'bc' || pos === 'mc') cx = targetW / 2;

    if (pos.indexOf('t') !== -1) cy = margin + rotH / 2;
    else if (pos === 'ml' || pos === 'mc' || pos === 'mr') cy = targetH / 2;

    ctx.translate(cx, cy);
    if (rotationDeg !== 0) ctx.rotate(rad);

    ctx.globalAlpha = opacity;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    // Adaptive subtle shadow for contrast on both light and dark ink colors
    var isDarkInk = isColorDark(color);
    ctx.shadowColor = isDarkInk ? 'rgba(255, 255, 255, 0.35)' : 'rgba(0, 0, 0, 0.52)';
    ctx.shadowBlur = Math.max(2, Math.round(fontSize * 0.16));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(1, Math.round(fontSize * 0.04));

    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function isColorDark(hex) {
    if (!hex || typeof hex !== 'string') return false;
    var clean = hex.replace('#', '');
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    if (clean.length !== 6) return false;
    var r = parseInt(clean.slice(0, 2), 16);
    var g = parseInt(clean.slice(2, 4), 16);
    var b = parseInt(clean.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 95;
  }

  function easeOutCubic(t) {
    var inv = 1 - Math.max(0, Math.min(1, t));
    return 1 - inv * inv * inv;
  }

  function easeInOutQuad(t) {
    var x = Math.max(0, Math.min(1, t));
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  }

  /**
   * Render a crisp monochromatic slate end plate with optional Procreate-like animation.
   * progress: 0..1 normalized across the end plate duration.
   * style: 'procreate' | 'fade' | 'static'
   */
  function drawEndPlate(canvas, ctx, targetW, targetH, projectName, artistName, progress, style) {
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    var p = typeof progress === 'number' ? Math.max(0, Math.min(1, progress)) : 1;
    var anim = style || 'procreate';
    var title = (projectName || '').trim() || 'Untitled Project';
    var artist = (artistName || '').trim();

    ctx.save();
    // Crisp archive paper backdrop matching portfolio palette
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);

    // Subtle ruled lines
    var lineGap = Math.max(18, Math.round(targetH / 28));
    ctx.strokeStyle = 'rgba(10, 10, 10, 0.045)';
    ctx.lineWidth = 1;
    for (var ly = lineGap; ly < targetH; ly += lineGap) {
      ctx.beginPath();
      ctx.moveTo(0, ly);
      ctx.lineTo(targetW, ly);
      ctx.stroke();
    }

    // Double ink + terracotta dossier border
    var inset = Math.round(Math.min(targetW, targetH) * 0.055);
    var frameAlpha = anim === 'static' ? 1 : easeOutCubic(p / 0.28);
    ctx.save();
    ctx.globalAlpha = frameAlpha;
    ctx.strokeStyle = '#0a0a0a';
    ctx.lineWidth = Math.max(1.5, Math.round(targetH / 380));
    ctx.strokeRect(inset, inset, targetW - inset * 2, targetH - inset * 2);
    ctx.strokeStyle = '#d45d2a';
    ctx.lineWidth = 1;
    ctx.strokeRect(inset + 5, inset + 5, targetW - (inset + 5) * 2, targetH - (inset + 5) * 2);
    ctx.restore();

    // Subtle final tail fade for video polish
    var tailFade = anim === 'static' ? 1 : p > 0.88 ? Math.max(0, 1 - (p - 0.88) / 0.12) : 1;

    var titleAlpha = 1;
    var titleOffsetY = 0;
    var ruleProgress = 1;
    var artistAlpha = 1;
    var artistOffsetY = 0;
    var globalScale = 1;

    if (anim === 'procreate') {
      // Staggered Procreate-inspired reveal: Title glides up -> Rule wipes from center -> Artist glides up
      var tTitle = easeOutCubic((p - 0.04) / 0.3);
      var tRule = easeInOutQuad((p - 0.2) / 0.22);
      var tArtist = easeOutCubic((p - 0.3) / 0.3);
      titleAlpha = tTitle * tailFade;
      titleOffsetY = (1 - tTitle) * Math.round(targetH * 0.042);
      ruleProgress = tRule;
      artistAlpha = tArtist * tailFade;
      artistOffsetY = (1 - tArtist) * Math.round(targetH * 0.028);
    } else if (anim === 'fade') {
      var tFade = easeOutCubic(p / 0.35);
      titleAlpha = tFade * tailFade;
      artistAlpha = tFade * tailFade;
      ruleProgress = tFade;
      globalScale = 1.035 - 0.035 * tFade;
    }

    var centerX = targetW / 2;
    var centerY = targetH / 2;

    if (globalScale !== 1) {
      ctx.translate(centerX, centerY);
      ctx.scale(globalScale, globalScale);
      ctx.translate(-centerX, -centerY);
    }

    var fontStack = '"Merchant Copy Doublesize", "Merchant Copy", ui-monospace, Menlo, Consolas, monospace';
    var subFontStack = '"Merchant Copy Wide", "Merchant Copy", ui-monospace, Menlo, Consolas, monospace';

    var titleSize = Math.max(22, Math.round(Math.min(targetW, targetH) * 0.088));
    var maxTextWidth = targetW - inset * 4;
    ctx.font = '400 ' + titleSize + 'px ' + fontStack;
    while (titleSize > 18 && ctx.measureText(title).width > maxTextWidth) {
      titleSize -= 2;
      ctx.font = '400 ' + titleSize + 'px ' + fontStack;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Top-right miniature CONFIDENTIAL rubber stamp
    var stampSize = Math.max(9, Math.round(targetH * 0.022));
    ctx.save();
    ctx.globalAlpha = frameAlpha * tailFade * 0.85;
    ctx.translate(targetW - inset - Math.round(targetW * 0.11), inset + Math.round(targetH * 0.06));
    ctx.rotate(-0.08);
    ctx.font = '400 ' + stampSize + 'px ' + subFontStack;
    var sText = 'CONFIDENTIAL';
    var sW = Math.ceil(ctx.measureText(sText).width) + 14;
    var sH = Math.ceil(stampSize * 1.9);
    ctx.strokeStyle = '#d45d2a';
    ctx.lineWidth = Math.max(1, Math.round(targetH / 480));
    ctx.strokeRect(-sW / 2, -sH / 2, sW, sH);
    ctx.fillStyle = '#d45d2a';
    ctx.fillText(sText, 0, 1);
    ctx.restore();

    if (artist) {
      var titleY = centerY - Math.round(titleSize * 0.4);
      ctx.save();
      ctx.globalAlpha = titleAlpha;
      ctx.fillStyle = '#0a0a0a';
      ctx.fillText(title, centerX, titleY + titleOffsetY);
      ctx.restore();

      // Center-outward terracotta divider wipe
      var ruleW = Math.min(Math.round(targetW * 0.18), 160) * ruleProgress;
      var ruleY = centerY + Math.round(titleSize * 0.22);
      if (ruleW > 1) {
        ctx.save();
        ctx.globalAlpha = tailFade;
        ctx.strokeStyle = '#d45d2a';
        ctx.lineWidth = Math.max(1.5, Math.round(targetH / 420));
        ctx.beginPath();
        ctx.moveTo(centerX - ruleW / 2, ruleY);
        ctx.lineTo(centerX + ruleW / 2, ruleY);
        ctx.stroke();
        ctx.restore();
      }

      var artistSize = Math.max(12, Math.round(titleSize * 0.34));
      ctx.save();
      ctx.globalAlpha = artistAlpha;
      ctx.font = '400 ' + artistSize + 'px ' + subFontStack;
      ctx.fillStyle = '#4a4a4a';
      ctx.fillText(artist.toUpperCase(), centerX, ruleY + Math.round(artistSize * 1.7) + artistOffsetY);
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = titleAlpha;
      ctx.fillStyle = '#0a0a0a';
      ctx.fillText(title, centerX, centerY + titleOffsetY);
      ctx.restore();
    }

    ctx.restore();
  }

  function dataUrlToUint8(dataUrl) {
    var comma = dataUrl.indexOf(',');
    var b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
    var binary = atob(b64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function computeQuickHash(dataUrl) {
    if (!dataUrl) return '';
    // Fast FNV-1a style sample across the data URL for instant de-duplication
    var len = dataUrl.length;
    var step = Math.max(1, Math.floor(len / 512));
    var h = 2166136261;
    for (var i = 0; i < len; i += step) {
      h ^= dataUrl.charCodeAt(i);
      h = (h * 16777619) >>> 0;
    }
    return h.toString(16) + ':' + len;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatDuration(sec) {
    var s = Math.max(0, sec || 0);
    if (s < 60) return s.toFixed(1) + 's';
    var m = Math.floor(s / 60);
    var rem = Math.round(s % 60);
    return m + ':' + (rem < 10 ? '0' : '') + rem;
  }

  /**
   * Render an optional subtle step label (e.g. "#4  Brush Tool") in the bottom-right corner.
   */
  function drawStepLabel(ctx, targetW, targetH, stepNumber, actionName) {
    var label = '#' + stepNumber + '  ' + (actionName || 'Edit');
    var shortSide = Math.min(targetW, targetH);
    var fontSize = Math.max(10, Math.round(shortSide * 0.022));
    var margin = Math.max(10, Math.round(shortSide * 0.032));

    ctx.save();
    ctx.font = '500 ' + fontSize + 'px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'right';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = Math.max(2, Math.round(fontSize * 0.25));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = 'rgba(236, 238, 242, 0.85)';
    ctx.fillText(label, targetW - margin, targetH - margin);
    ctx.restore();
  }

  CL.frameUtils = {
    fitDimensions: fitDimensions,
    isValidJpeg: isValidJpeg,
    loadImage: loadImage,
    drawFrameToCanvas: drawFrameToCanvas,
    drawWatermark: drawWatermark,
    drawStepLabel: drawStepLabel,
    drawEndPlate: drawEndPlate,
    projectNameFromFilename: projectNameFromFilename,
    dataUrlToUint8: dataUrlToUint8,
    computeQuickHash: computeQuickHash,
    formatBytes: formatBytes,
    formatDuration: formatDuration
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
