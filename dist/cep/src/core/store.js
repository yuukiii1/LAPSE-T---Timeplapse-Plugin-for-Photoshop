(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  /**
   * SessionStore holds recorded frames, document metadata, and user preferences.
   * Each frame stores:
   *   - id: unique numeric id
   *   - index: sequential position
   *   - timestamp: capture epoch ms
   *   - actionName: Photoshop history state / action label (e.g. "Brush Tool")
   *   - dataUrl: lightweight preview/encode data URL (JPEG/PNG)
   *   - filePath: optional disk path (CEP/UXP temp storage)
   *   - width, height: snapshot dimensions
   *   - byteSize: estimated byte size
   *   - hash: lightweight fingerprint for de-duplication
   */
  function SessionStore() {
    CL.Emitter.call(this);
    this.frames = [];
    this.nextFrameId = 1;
    this.document = null;
    this.status = 'idle'; // 'idle' | 'recording' | 'paused' | 'exporting'
    this.startedAt = null;
    this.currentFrameIndex = -1;
    this.skippedDuplicates = 0;
    this.settings = {
      captureMaxDim: 960,
      captureQuality: 70,
      ignoreDuplicates: true,
      captureOnUndo: false,
      showStepLabel: false,
      defaultFps: 12,
      targetDurationSec: 0, // 0 = use FPS; 15 / 30 / 60 = fit timelapse to exact target length
      holdLastFrameSec: 1.5,
      exportFormat: 'mp4', // 'mp4' | 'gif'
      exportResolution: 1280,
      exportLoop: true,
      gifDither: true,
      mp4Backend: 'auto', // 'auto' | 'ffmpeg' | 'webcodecs' | 'mjpeg'
      ffmpegPath: '',
      projectName: '',
      artistName: '',
      watermarkEnabled: false,
      watermarkText: '',
      watermarkPosition: 'br',
      watermarkOpacity: 0.85,
      watermarkSizePct: 3.2,
      watermarkColor: '#eceef2',
      watermarkRotation: 0,
      saveFolder: '',
      organizeByProject: true,
      sortMode: 'chrono', // 'chrono' | 'reverse' | 'action'
      endPlateEnabled: true,
      endPlateStyle: 'procreate', // 'procreate' | 'fade' | 'static'
      endPlateDurationSec: 2.5
    };
  }

  SessionStore.prototype = Object.create(CL.Emitter.prototype);
  SessionStore.prototype.constructor = SessionStore;

  SessionStore.prototype.setDocument = function (docInfo) {
    var changed =
      !this.document ||
      !docInfo ||
      this.document.id !== docInfo.id ||
      this.document.name !== docInfo.name;
    this.document = docInfo || null;
    if (changed) {
      this.emit('document', this.document);
    }
  };

  SessionStore.prototype.setStatus = function (status) {
    if (this.status === status) return;
    this.status = status;
    if (status === 'recording' && !this.startedAt) {
      this.startedAt = Date.now();
    }
    this.emit('status', status);
  };

  SessionStore.prototype.updateSettings = function (patch) {
    var keys = Object.keys(patch || {});
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      this.settings[k] = patch[k];
    }
    this.emit('settings', this.settings);
  };

  SessionStore.prototype.addFrame = function (frameData) {
    if (this.settings.ignoreDuplicates && this.frames.length > 0 && frameData.hash) {
      var prev = this.frames[this.frames.length - 1];
      if (prev.hash && prev.hash === frameData.hash) {
        this.skippedDuplicates += 1;
        this.emit('duplicateSkipped', this.skippedDuplicates);
        return null;
      }
    }

    var frame = {
      id: this.nextFrameId++,
      index: this.frames.length,
      timestamp: frameData.timestamp || Date.now(),
      actionName: frameData.actionName || 'Edit',
      dataUrl: frameData.dataUrl || '',
      filePath: frameData.filePath || '',
      width: frameData.width || 0,
      height: frameData.height || 0,
      byteSize: frameData.byteSize || estimateDataUrlBytes(frameData.dataUrl),
      hash: frameData.hash || ''
    };
    this.frames.push(frame);
    this.currentFrameIndex = this.frames.length - 1;
    this.emit('frameAdded', frame);
    this.emit('change', this.getStats());
    return frame;
  };

  SessionStore.prototype.deleteFrame = function (index) {
    if (index < 0 || index >= this.frames.length) return;
    var removed = this.frames.splice(index, 1)[0];
    for (var i = 0; i < this.frames.length; i++) {
      this.frames[i].index = i;
    }
    if (this.currentFrameIndex >= this.frames.length) {
      this.currentFrameIndex = this.frames.length - 1;
    }
    this.emit('frameDeleted', { index: index, id: removed ? removed.id : null });
    this.emit('change', this.getStats());
  };

  SessionStore.prototype.clear = function () {
    this.frames = [];
    this.currentFrameIndex = -1;
    this.startedAt = null;
    this.skippedDuplicates = 0;
    this.emit('cleared');
    this.emit('change', this.getStats());
  };

  SessionStore.prototype.setCurrentFrame = function (index) {
    if (this.frames.length === 0) {
      this.currentFrameIndex = -1;
      this.emit('cursor', -1);
      return;
    }
    var clamped = Math.max(0, Math.min(this.frames.length - 1, index));
    this.currentFrameIndex = clamped;
    this.emit('cursor', clamped);
  };

  SessionStore.prototype.sortFrames = function (mode) {
    var sortMode = mode || this.settings.sortMode || 'chrono';
    this.settings.sortMode = sortMode;
    if (sortMode === 'chrono') {
      this.frames.sort(function (a, b) {
        return (a.timestamp - b.timestamp) || (a.id - b.id);
      });
    } else if (sortMode === 'reverse') {
      this.frames.sort(function (a, b) {
        return (b.timestamp - a.timestamp) || (b.id - a.id);
      });
    } else if (sortMode === 'action') {
      this.frames.sort(function (a, b) {
        var cmp = String(a.actionName || '').localeCompare(String(b.actionName || ''));
        return cmp !== 0 ? cmp : (a.id - b.id);
      });
    }
    for (var i = 0; i < this.frames.length; i++) {
      this.frames[i].index = i;
    }
    if (this.frames.length > 0 && this.currentFrameIndex >= this.frames.length) {
      this.currentFrameIndex = this.frames.length - 1;
    }
    this.emit('sorted', sortMode);
    this.emit('change', this.getStats());
  };

  SessionStore.prototype.getTotalBytes = function () {
    var total = 0;
    for (var i = 0; i < this.frames.length; i++) {
      total += this.frames[i].byteSize || 0;
    }
    return total;
  };

  SessionStore.prototype.getEstimatedDurationSec = function (fps) {
    if (this.frames.length === 0) return 0;
    var endPlate = this.settings.endPlateEnabled ? (this.settings.endPlateDurationSec || 0) : 0;
    var target = this.settings.targetDurationSec || 0;
    if (target > 0) {
      return target + endPlate;
    }
    var rate = fps || this.settings.defaultFps || 12;
    var base = this.frames.length / rate;
    return base + (this.settings.holdLastFrameSec || 0) + endPlate;
  };

  SessionStore.prototype.getStats = function () {
    return {
      frameCount: this.frames.length,
      totalBytes: this.getTotalBytes(),
      skippedDuplicates: this.skippedDuplicates,
      durationSec: this.getEstimatedDurationSec(),
      status: this.status,
      startedAt: this.startedAt
    };
  };

  function estimateDataUrlBytes(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return 0;
    var comma = dataUrl.indexOf(',');
    var b64Len = comma >= 0 ? dataUrl.length - comma - 1 : dataUrl.length;
    return Math.round((b64Len * 3) / 4);
  }

  CL.SessionStore = SessionStore;
})(typeof globalThis !== 'undefined' ? globalThis : this);
