(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  /**
   * Adobe CEP Adapter (Photoshop CC 2014 v15.0 through CC 2024+)
   * Bridges to ExtendScript (host.jsx) via window.__adobe_cep__.evalScript
   * and leverages Node.js for temp snapshot storage + optional FFmpeg H.264 encoding.
   */
  function CEPAdapter() {
    CL.BaseAdapter.call(this);
    this.runtimeName = 'CEP';
    this.runtimeDetail = 'Photoshop CC 2014+ (CEP)';
    this._nodeFs = null;
    this._nodePath = null;
    this._nodeOs = null;
    this._nodeCp = null;
    this._tempDir = '';
    this._lastStateKey = '';
    this._lastHistoryCount = -1;
  }

  CEPAdapter.prototype = Object.create(CL.BaseAdapter.prototype);
  CEPAdapter.prototype.constructor = CEPAdapter;

  CEPAdapter.prototype._evalScript = function (code) {
    return new Promise(function (resolve) {
      if (root.__adobe_cep__ && typeof root.__adobe_cep__.evalScript === 'function') {
        root.__adobe_cep__.evalScript(code, function (res) {
          resolve(res);
        });
      } else {
        resolve('');
      }
    });
  };

  CEPAdapter.prototype.init = async function () {
    try {
      var req = typeof root.cep_node !== 'undefined' && root.cep_node.require ? root.cep_node.require : root.require;
      if (req) {
        this._nodeFs = req('fs');
        this._nodePath = req('path');
        this._nodeOs = req('os');
        this._nodeCp = req('child_process');
        this._tempDir = this._nodePath.join(this._nodeOs.tmpdir(), 'chronolayer-frames');
        if (!this._nodeFs.existsSync(this._tempDir)) {
          this._nodeFs.mkdirSync(this._tempDir, { recursive: true });
        }
      }
    } catch (_e) {}

    var info = await this.getActiveDocument();
    if (info && info.psVersion) {
      this.runtimeDetail = 'Photoshop ' + info.psVersion + ' (CEP)';
    }
    return true;
  };

  CEPAdapter.prototype.getActiveDocument = async function () {
    var raw = await this._evalScript('ChronoHost.getActiveDocumentInfo()');
    try {
      return raw ? JSON.parse(raw) : { hasDocument: false };
    } catch (_e) {
      return { hasDocument: false };
    }
  };

  CEPAdapter.prototype.subscribeToEdits = function (callback) {
    var self = this;
    var active = true;
    var idleTimer = null;
    var pendingEvt = null;
    // Wait until the artist pauses drawing for ~2.2s before running saveAs,
    // so the Photoshop busy cursor NEVER interrupts active brush strokes!
    var IDLE_CAPTURE_DELAY_MS = 2200;

    var timer = setInterval(async function () {
      if (!active || (typeof document !== 'undefined' && document.hidden)) return;
      var info = await self.getActiveDocument();
      if (!active || !info || !info.hasDocument) return;

      var key = info.id + ':' + info.historyCount + ':' + info.activeStateIndex + ':' + info.activeStateName;
      if (self._lastStateKey === '') {
        self._lastStateKey = key;
        self._lastHistoryCount = info.historyCount;
        return;
      }
      if (key !== self._lastStateKey) {
        var isUndo =
          self._lastHistoryCount >= 0 && info.activeStateIndex < self._lastHistoryCount - 1;
        self._lastStateKey = key;
        self._lastHistoryCount = info.historyCount;
        pendingEvt = {
          eventName: 'historyStateChanged',
          actionName: info.activeStateName || 'Edit',
          isUndo: isUndo,
          docInfo: info
        };
        clearTimeout(idleTimer);
        idleTimer = setTimeout(function () {
          if (!active || !pendingEvt) return;
          var evtToSend = pendingEvt;
          pendingEvt = null;
          callback(evtToSend);
        }, IDLE_CAPTURE_DELAY_MS);
      }
    }, 1200);

    return function unsubscribe() {
      active = false;
      clearInterval(timer);
      clearTimeout(idleTimer);
      pendingEvt = null;
    };
  };

  CEPAdapter.prototype.captureSnapshot = async function (options) {
    options = options || {};
    var maxDim = options.maxDimension || 1280;
    var quality = Math.round(options.quality || 82);

    var outPath = this._nodePath
      ? this._nodePath.join(this._tempDir, 'frame_' + Date.now() + '.jpg')
      : '/tmp/chronolayer_' + Date.now() + '.jpg';

    var escaped = outPath.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    var raw = await this._evalScript(
      "ChronoHost.captureSnapshot('" + escaped + "', " + maxDim + ', ' + quality + ')'
    );

    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (_e) {
      return { ok: false, error: 'Failed to parse ExtendScript response' };
    }
    if (!parsed || !parsed.ok) return parsed || { ok: false, error: 'Capture failed' };

    var dataUrl = '';
    var finalW = parsed.width;
    var finalH = parsed.height;
    if (this._nodeFs && this._nodeFs.existsSync(parsed.path)) {
      var buf = this._nodeFs.readFileSync(parsed.path);
      var rawUrl = 'data:image/jpeg;base64,' + buf.toString('base64');

      // Downscale silently on a single reused offscreen canvas (zero GC churn)
      try {
        var img = await CL.frameUtils.loadImage(rawUrl);
        var dim = CL.frameUtils.fitDimensions(img.width, img.height, maxDim);
        if (img.width > maxDim || img.height > maxDim) {
          if (!this._resizeCanvas) {
            this._resizeCanvas = document.createElement('canvas');
            this._resizeCtx = this._resizeCanvas.getContext('2d');
          }
          if (this._resizeCanvas.width !== dim.width || this._resizeCanvas.height !== dim.height) {
            this._resizeCanvas.width = dim.width;
            this._resizeCanvas.height = dim.height;
          }
          this._resizeCtx.drawImage(img, 0, 0, dim.width, dim.height);
          dataUrl = this._resizeCanvas.toDataURL('image/jpeg', Math.max(0.45, Math.min(0.95, quality / 100)));
          finalW = dim.width;
          finalH = dim.height;
          this._nodeFs.writeFileSync(parsed.path, Buffer.from(CL.frameUtils.dataUrlToUint8(dataUrl)));
        } else {
          dataUrl = rawUrl;
          finalW = img.width;
          finalH = img.height;
        }
      } catch (_eResize) {
        dataUrl = rawUrl;
      }
    }

    return {
      ok: true,
      dataUrl: dataUrl,
      filePath: parsed.path,
      width: finalW,
      height: finalH,
      hash: CL.frameUtils.computeQuickHash(dataUrl)
    };
  };

  CEPAdapter.prototype.detectFFmpeg = function (customPath) {
    if (!this._nodeCp) return { available: false, path: '' };
    var candidates = [];
    if (customPath) candidates.push(customPath);

    // 1. Check bundled FFmpeg inside the plugin's own ffmpeg/ folder first (CEP only)
    if (this._nodePath) {
      try {
        var binName = (this._nodeOs && this._nodeOs.platform && this._nodeOs.platform() === 'win32') ? 'ffmpeg.exe' : 'ffmpeg';
        var extRoot = '';
        if (root.__adobe_cep__ && typeof root.__adobe_cep__.getSystemPath === 'function') {
          extRoot = root.__adobe_cep__.getSystemPath('extension');
          if (extRoot && extRoot.indexOf('file:///') === 0) {
            extRoot = decodeURIComponent(extRoot.replace(/^file:\/\/\//, ''));
          }
        }
        if (extRoot) {
          candidates.push(this._nodePath.join(extRoot, 'ffmpeg', binName));
        }
      } catch (_eb) {}
    }

    // 2. Fallback to system PATH and common install locations
    candidates.push('ffmpeg', '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', 'C:\\ffmpeg\\bin\\ffmpeg.exe');

    for (var i = 0; i < candidates.length; i++) {
      var bin = candidates[i];
      try {
        var res = this._nodeCp.spawnSync(bin, ['-version'], { encoding: 'utf8', timeout: 2500 });
        if (res && res.status === 0) {
          return { available: true, path: bin };
        }
      } catch (_e) {}
    }
    return { available: false, path: '' };
  };

  CEPAdapter.prototype.installFFmpeg = async function () {
    if (!this._nodeCp) return { ok: false, error: 'Node.js unavailable' };
    var platform = this._nodeOs && this._nodeOs.platform ? this._nodeOs.platform() : 'win32';
    try {
      if (platform === 'win32') {
        var hasWinget = this._nodeCp.spawnSync('winget', ['--version'], { timeout: 3000 });
        if (hasWinget && hasWinget.status === 0) {
          this._nodeCp.spawn(
            'powershell.exe',
            [
              '-NoExit',
              '-Command',
              'Write-Host "Installing FFmpeg for LAPSE!T..."; winget install --id Gyan.FFmpeg -e --accept-source-agreements --accept-package-agreements'
            ],
            { detached: true, stdio: 'ignore' }
          ).unref();
          return { ok: true, method: 'winget' };
        }
        return { ok: false, url: 'https://www.gyan.dev/ffmpeg/builds/' };
      } else if (platform === 'darwin') {
        var hasBrew = this._nodeCp.spawnSync('brew', ['--version'], { timeout: 3000 });
        if (hasBrew && hasBrew.status === 0) {
          this._nodeCp.spawn(
            'osascript',
            ['-e', 'tell application "Terminal" to do script "brew install ffmpeg"'],
            { detached: true, stdio: 'ignore' }
          ).unref();
          return { ok: true, method: 'brew' };
        }
        return { ok: false, url: 'https://ffmpeg.org/download.html' };
      }
    } catch (_e) {}
    return { ok: false, url: 'https://ffmpeg.org/download.html' };
  };

  CEPAdapter.prototype.encodeWithFFmpeg = async function (frames, options, ffmpegPath) {
    if (!this._nodeFs || !this._nodeCp || !this._nodePath) {
      throw new Error('Node.js runtime unavailable in CEP.');
    }
    var onProgress = options.onProgress || function () {};
    var fps = Math.max(1, Math.min(60, options.fps || 12));
    var maxDim = options.maxDimension || 1280;
    var holdLastSec = options.holdLastFrameSec || 0;

    var jobDir = this._nodePath.join(this._tempDir, 'job_' + Date.now());
    this._nodeFs.mkdirSync(jobDir, { recursive: true });

    var listPath = this._nodePath.join(jobDir, 'frames.txt');
    var lines = [];
    var frameDur = (1 / fps).toFixed(4);
    var needsComposite = Boolean(options.watermarkEnabled || options.showStepLabel);
    var dim = null;
    var canvas = null;
    var ctx = null;

    if (needsComposite || options.endPlateEnabled) {
      var firstImg = await CL.frameUtils.loadImage(frames[0].dataUrl);
      dim = CL.frameUtils.fitDimensions(firstImg.width, firstImg.height, maxDim);
      canvas = document.createElement('canvas');
      ctx = canvas.getContext('2d');
    }

    for (var i = 0; i < frames.length; i++) {
      var fp = frames[i].filePath;
      if (needsComposite) {
        var img = await CL.frameUtils.loadImage(frames[i].dataUrl);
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
        fp = this._nodePath.join(jobDir, 'wm_' + String(i).padStart(5, '0') + '.jpg');
        this._nodeFs.writeFileSync(fp, CL.frameUtils.dataUrlToUint8(canvas.toDataURL('image/jpeg', 0.9)));
      } else if (!fp || !this._nodeFs.existsSync(fp)) {
        fp = this._nodePath.join(jobDir, 'f_' + String(i).padStart(5, '0') + '.jpg');
        var raw = CL.frameUtils.dataUrlToUint8(frames[i].dataUrl);
        this._nodeFs.writeFileSync(fp, raw);
      }

      // Fast 4-byte JPEG integrity check (SOI 0xFFD8 + EOI 0xFFD9) without loading whole file into RAM
      var fd = null;
      try {
        var st = this._nodeFs.statSync(fp);
        if (!st || st.size < 4) continue;
        fd = this._nodeFs.openSync(fp, 'r');
        var hdr = Buffer.alloc(2);
        var ftr = Buffer.alloc(2);
        this._nodeFs.readSync(fd, hdr, 0, 2, 0);
        this._nodeFs.readSync(fd, ftr, 0, 2, st.size - 2);
        if (hdr[0] !== 0xff || hdr[1] !== 0xd8 || ftr[0] !== 0xff || ftr[1] !== 0xd9) {
          continue;
        }
      } catch (_ec) {
        continue;
      } finally {
        if (fd !== null) {
          try { this._nodeFs.closeSync(fd); } catch (_ecl) {}
        }
      }
      var safePath = fp.replace(/\\/g, '/').replace(/'/g, "'\\''");
      lines.push("file '" + safePath + "'");
      var isLast = i === frames.length - 1;
      var dur = isLast ? (1 / fps + holdLastSec).toFixed(4) : frameDur;
      lines.push('duration ' + dur);
      onProgress(((i + 1) / frames.length) * 0.35, 'Staging frame ' + (i + 1) + '/' + frames.length);
    }

    if (options.endPlateEnabled && (options.endPlateDurationSec || 0) > 0 && canvas && ctx) {
      var epStyle = options.endPlateStyle || 'procreate';
      var epFrames = epStyle === 'static' ? 1 : Math.max(2, Math.round((options.endPlateDurationSec || 2.5) * fps));
      var epDur = epStyle === 'static' ? Number(options.endPlateDurationSec).toFixed(4) : frameDur;
      for (var ep = 0; ep < epFrames; ep++) {
        var prog = epFrames > 1 ? ep / (epFrames - 1) : 1;
        CL.frameUtils.drawEndPlate(canvas, ctx, dim.width, dim.height, options.projectName, options.artistName, prog, epStyle);
        var epPath = this._nodePath.join(jobDir, 'ep_' + String(ep).padStart(4, '0') + '.jpg');
        this._nodeFs.writeFileSync(epPath, CL.frameUtils.dataUrlToUint8(canvas.toDataURL('image/jpeg', 0.92)));
        var safeEp = epPath.replace(/\\/g, '/').replace(/'/g, "'\\''");
        lines.push("file '" + safeEp + "'");
        lines.push('duration ' + epDur);
      }
    }

    // FFmpeg concat demuxer requires last file repeated without duration
    if (lines.length >= 2) {
      lines.push(lines[lines.length - 2]);
    }
    this._nodeFs.writeFileSync(listPath, lines.join('\n'), 'utf8');

    var outMp4 = this._nodePath.join(jobDir, 'output.mp4');
    var scaleFilter =
      "scale='min(" + maxDim + ",iw)':'min(" + maxDim + ",ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2";

    var args = [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', listPath,
      '-vf', scaleFilter,
      '-r', String(fps),
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-preset', 'medium',
      '-crf', '20',
      '-movflags', '+faststart',
      outMp4
    ];

    onProgress(0.55, 'Encoding H.264 with FFmpeg...');
    var proc = this._nodeCp.spawnSync(ffmpegPath || 'ffmpeg', args, { encoding: 'utf8', timeout: 180000 });
    if (!proc || proc.status !== 0 || !this._nodeFs.existsSync(outMp4)) {
      throw new Error('FFmpeg failed: ' + (proc && proc.stderr ? proc.stderr.slice(-240) : 'unknown error'));
    }

    var buf = this._nodeFs.readFileSync(outMp4);
    onProgress(1, 'MP4 ready');

    // Clean up job dir best-effort
    try {
      this._nodeFs.rmSync(jobDir, { recursive: true, force: true });
    } catch (_e) {}

    return {
      bytes: new Uint8Array(buf),
      mimeType: 'video/mp4',
      extension: 'mp4',
      codec: 'H.264 (FFmpeg)',
      width: maxDim,
      height: 0
    };
  };

  CEPAdapter.prototype.pickSaveFolder = async function () {
    try {
      if (root.cep && root.cep.fs && root.cep.fs.showOpenDialog) {
        var res = root.cep.fs.showOpenDialog(false, true, 'Choose Default Save Folder', '', []);
        if (res && res.data && res.data.length > 0) {
          return { ok: true, path: res.data[0] };
        }
        return { ok: false, cancelled: true };
      }
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
    return { ok: false, unsupported: true };
  };

  CEPAdapter.prototype.saveFile = async function (bytes, filename, mimeType, targetFolder, subfolder) {
    try {
      if (targetFolder && this._nodeFs && this._nodePath && this._nodeFs.existsSync(targetFolder)) {
        var dir = subfolder ? this._nodePath.join(targetFolder, subfolder) : targetFolder;
        if (!this._nodeFs.existsSync(dir)) {
          this._nodeFs.mkdirSync(dir, { recursive: true });
        }
        var outPath = this._nodePath.join(dir, filename);
        this._nodeFs.writeFileSync(outPath, Buffer.from(bytes));
        return { ok: true, location: outPath };
      }
      if (this._nodeFs && root.cep && root.cep.fs && root.cep.fs.showSaveDialogEx) {
        var ext = filename.split('.').pop();
        var dlg = root.cep.fs.showSaveDialogEx('Export Timelapse', '', [ext], filename);
        if (dlg && dlg.data) {
          this._nodeFs.writeFileSync(dlg.data, Buffer.from(bytes));
          return { ok: true, location: dlg.data };
        }
        return { ok: false, cancelled: true };
      }
    } catch (_e) {}
    return CL.BaseAdapter.prototype.saveFile.call(this, bytes, filename, mimeType, targetFolder);
  };

  CL.CEPAdapter = CEPAdapter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
