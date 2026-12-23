(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  /**
   * Adobe UXP Adapter (Photoshop 2021 v22.0 and newer)
   * Uses `photoshop` + `uxp` modules via CommonJS require().
   * Smart Action/History listening via `action.addNotificationListener`.
   */
  function UXPAdapter() {
    CL.BaseAdapter.call(this);
    this.runtimeName = 'UXP';
    this.runtimeDetail = 'Photoshop 2021+ (UXP)';
    this.ps = null;
    this.uxp = null;
    this._lastHistoryLen = -1;
    this._lastStateName = '';
  }

  UXPAdapter.prototype = Object.create(CL.BaseAdapter.prototype);
  UXPAdapter.prototype.constructor = UXPAdapter;

  UXPAdapter.prototype.init = async function () {
    this.ps = require('photoshop');
    this.uxp = require('uxp');
    try {
      var info = await this.getActiveDocument();
      if (info && info.psVersion) {
        this.runtimeDetail = 'Photoshop ' + info.psVersion + ' (UXP)';
      }
    } catch (_e) {}
    return true;
  };

  UXPAdapter.prototype.getActiveDocument = async function () {
    if (!this.ps) return { hasDocument: false };
    var app = this.ps.app;
    if (!app.documents || app.documents.length === 0) {
      return { hasDocument: false, psVersion: app.version || '' };
    }
    var doc = app.activeDocument;
    var historyCount = 0;
    var activeStateName = '';
    try {
      historyCount = doc.historyStates ? doc.historyStates.length : 0;
      activeStateName = doc.activeHistoryState ? doc.activeHistoryState.name : '';
    } catch (_e) {}

    return {
      hasDocument: true,
      id: doc.id,
      name: doc.name,
      width: Math.round(doc.width),
      height: Math.round(doc.height),
      historyCount: historyCount,
      activeStateName: activeStateName,
      psVersion: app.version || ''
    };
  };

  UXPAdapter.prototype.subscribeToEdits = function (callback) {
    if (!this.ps || !this.ps.action) {
      return function () {};
    }

    var self = this;
    var app = this.ps.app;
    var events = [
      'historyStateChanged',
      'paint',
      'brush',
      'fill',
      'make',
      'set',
      'delete',
      'transform',
      'crop',
      'imageSize',
      'canvasSize',
      'levels',
      'curves',
      'hueSaturation',
      'filter',
      'mergeVisible',
      'flattenImage',
      'undoEvent'
    ];

    var debounceTimer = null;
    var listener = function (eventName, descriptor) {
      if (!app.activeDocument) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(function () {
        var doc = app.activeDocument;
        if (!doc) return;
        var hLen = 0;
        var stateName = eventName || 'Edit';
        try {
          hLen = doc.historyStates ? doc.historyStates.length : 0;
          if (doc.activeHistoryState && doc.activeHistoryState.name) {
            stateName = doc.activeHistoryState.name;
          }
        } catch (_e) {}

        var isUndo =
          eventName === 'undoEvent' ||
          (self._lastHistoryLen > 0 && hLen < self._lastHistoryLen);

        // Only fire if history state actually changed (ignore pure selection/UI chatter)
        if (
          eventName !== 'historyStateChanged' &&
          hLen === self._lastHistoryLen &&
          stateName === self._lastStateName
        ) {
          return;
        }

        self._lastHistoryLen = hLen;
        self._lastStateName = stateName;
        callback({
          eventName: eventName,
          actionName: stateName,
          isUndo: isUndo,
          descriptor: descriptor
        });
      }, 280);
    };

    try {
      this.ps.action.addNotificationListener(events, listener);
    } catch (err) {
      if (typeof console !== 'undefined') console.warn('[ChronoLayer UXP] listener warning:', err);
    }

    return function unsubscribe() {
      clearTimeout(debounceTimer);
      try {
        self.ps.action.removeNotificationListener(events, listener);
      } catch (_e) {}
    };
  };

  UXPAdapter.prototype.captureSnapshot = async function (options) {
    options = options || {};
    var maxDim = options.maxDimension || 1280;
    var quality = Math.round(options.quality || 82);
    var core = this.ps.core;
    var app = this.ps.app;

    if (!app.activeDocument) {
      return { ok: false, error: 'No active document' };
    }

    var result = null;
    await core.executeAsModal(
      async function () {
        var doc = app.activeDocument;
        var dim = CL.frameUtils.fitDimensions(doc.width, doc.height, maxDim);

        // Prefer Imaging API (Photoshop 23.4+) — ultra fast and zero temp files
        if (this.ps.imaging && typeof this.ps.imaging.getPixels === 'function') {
          var pixelsObj = await this.ps.imaging.getPixels({
            documentID: doc.id,
            targetSize: { width: dim.width, height: dim.height },
            colorSpace: 'RGB'
          });
          var imgData = pixelsObj.imageData;
          var raw = await imgData.getData({ chunky: true });
          var comps = imgData.components || 3;

          var canvas = document.createElement('canvas');
          canvas.width = dim.width;
          canvas.height = dim.height;
          var ctx = canvas.getContext('2d');
          var out = ctx.createImageData(dim.width, dim.height);
          var dst = out.data;
          var count = dim.width * dim.height;
          for (var i = 0; i < count; i++) {
            var si = i * comps;
            var di = i * 4;
            dst[di] = raw[si];
            dst[di + 1] = comps > 1 ? raw[si + 1] : raw[si];
            dst[di + 2] = comps > 2 ? raw[si + 2] : raw[si];
            dst[di + 3] = comps > 3 ? raw[si + 3] : 255;
          }
          ctx.putImageData(out, 0, 0);
          imgData.dispose();

          var dataUrl = canvas.toDataURL('image/jpeg', Math.max(0.4, Math.min(0.95, quality / 100)));
          result = {
            ok: true,
            dataUrl: dataUrl,
            width: dim.width,
            height: dim.height,
            hash: CL.frameUtils.computeQuickHash(dataUrl)
          };
          return;
        }

        // Legacy UXP (PS 22.0–23.3): duplicate → flatten → save JPEG to temp folder
        var fs = this.uxp.storage.localFileSystem;
        var tempFolder = await fs.getTemporaryFolder();
        var file = await tempFolder.createFile('cl_snap_' + Date.now() + '.jpg', { overwrite: true });
        var dup = await doc.duplicate('__chronolayer_tmp__', true);
        try {
          await dup.flatten();
          await dup.resizeImage(dim.width, dim.height);
          await dup.saveAs.jpg(file, { quality: Math.max(1, Math.min(12, Math.round((quality / 100) * 12))) }, true);
        } finally {
          await dup.closeWithoutSaving();
        }
        var arrayBuf = await file.read({ format: this.uxp.storage.formats.binary });
        var b64 = arrayBufferToBase64(arrayBuf);
        var url = 'data:image/jpeg;base64,' + b64;
        result = {
          ok: true,
          dataUrl: url,
          width: dim.width,
          height: dim.height,
          hash: CL.frameUtils.computeQuickHash(url)
        };
      }.bind(this),
      { commandName: 'ChronoLayer Capture Frame' }
    );

    return result || { ok: false, error: 'Snapshot failed' };
  };

  UXPAdapter.prototype.pickSaveFolder = async function () {
    try {
      var fs = this.uxp.storage.localFileSystem;
      var folder = await fs.getFolder();
      if (!folder) return { ok: false, cancelled: true };
      this._saveFolderEntry = folder;
      var token = '';
      try {
        token = fs.createPersistentToken(folder);
      } catch (_e) {}
      return { ok: true, path: folder.nativePath || folder.name, token: token };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  };

  UXPAdapter.prototype.restoreSaveFolderToken = async function (token) {
    if (!token || !this.uxp) return false;
    try {
      var fs = this.uxp.storage.localFileSystem;
      var entry = await fs.getEntryForPersistentToken(token);
      if (entry && entry.isFolder) {
        this._saveFolderEntry = entry;
        return true;
      }
    } catch (_e) {}
    return false;
  };

  UXPAdapter.prototype.saveFile = async function (bytes, filename, _mimeType, _targetFolder, subfolder) {
    try {
      if (this._saveFolderEntry) {
        try {
          var dir = this._saveFolderEntry;
          if (subfolder && typeof dir.createFolder === 'function') {
            try {
              dir = await dir.createFolder(subfolder);
            } catch (_ef) {
              if (typeof dir.getEntry === 'function') dir = await dir.getEntry(subfolder);
            }
          }
          var fileEntry = await dir.createFile(filename, { overwrite: true });
          await fileEntry.write(bytes, { format: this.uxp.storage.formats.binary });
          return { ok: true, location: fileEntry.nativePath || filename };
        } catch (_e2) {
          // Fall through to save dialog if folder permission expired
        }
      }
      var fs = this.uxp.storage.localFileSystem;
      var ext = filename.split('.').pop();
      var entry = await fs.getFileForSaving(filename, { types: [ext] });
      if (!entry) return { ok: false, cancelled: true };
      await entry.write(bytes, { format: this.uxp.storage.formats.binary });
      return { ok: true, location: entry.nativePath || filename };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  };

  function arrayBufferToBase64(buffer) {
    var bytes = new Uint8Array(buffer);
    var binary = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  CL.UXPAdapter = UXPAdapter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
