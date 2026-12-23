(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  /**
   * Base adapter contract for host Photoshop environments.
   */
  function BaseAdapter() {
    this.runtimeName = 'Base';
    this.runtimeDetail = 'Base Host Adapter';
  }

  BaseAdapter.prototype.init = async function () {
    return true;
  };

  BaseAdapter.prototype.getActiveDocument = async function () {
    return { hasDocument: false };
  };

  BaseAdapter.prototype.subscribeToEdits = function (_callback) {
    return function unsubscribe() {};
  };

  BaseAdapter.prototype.captureSnapshot = async function (_options) {
    return { ok: false, error: 'Not implemented' };
  };

  BaseAdapter.prototype.detectFFmpeg = function (_customPath) {
    return { available: false, path: '' };
  };

  BaseAdapter.prototype.pickSaveFolder = async function () {
    // Use File System Access API when available in modern Chromium browsers
    if (typeof root.showDirectoryPicker === 'function') {
      try {
        var handle = await root.showDirectoryPicker({ mode: 'readwrite' });
        if (handle) {
          this._dirHandle = handle;
          return { ok: true, path: handle.name, handle: handle };
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return { ok: false, cancelled: true };
      }
    }
    return { ok: false, unsupported: true };
  };

  BaseAdapter.prototype.saveFile = async function (bytes, filename, mimeType, targetFolder, subfolder) {
    // If browser has an active directory handle from pickSaveFolder(), write directly into it
    if (this._dirHandle && typeof this._dirHandle.getFileHandle === 'function') {
      try {
        var dir = this._dirHandle;
        var loc = targetFolder || this._dirHandle.name;
        if (subfolder && typeof dir.getDirectoryHandle === 'function') {
          dir = await dir.getDirectoryHandle(subfolder, { create: true });
          loc = loc + '/' + subfolder;
        }
        var fh = await dir.getFileHandle(filename, { create: true });
        var writable = await fh.createWritable();
        await writable.write(bytes);
        await writable.close();
        return { ok: true, location: loc + '/' + filename };
      } catch (_e) {
        // Fall through to browser download
      }
    }
    // Standard browser Blob download fallback
    var blob = new Blob([bytes], { type: mimeType || 'application/octet-stream' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    return { ok: true, location: filename };
  };

  CL.BaseAdapter = BaseAdapter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
