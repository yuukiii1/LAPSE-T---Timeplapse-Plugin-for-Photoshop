(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  /**
   * High-speed IndexedDB session persistence using split stores:
   *   - `frames`: keyed by frame.id (O(1) insert / delete — never rewrites all frames!)
   *   - `meta`:   tiny JSON record (~150 bytes) for cursor, timer, status & counters
   */
  var DB_NAME = 'lapseit_session_db';
  var DB_VERSION = 2;
  var FRAMES_STORE = 'frames';
  var META_STORE = 'meta';
  var META_KEY = 'active';
  var _dbPromise = null;

  function openDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(FRAMES_STORE)) {
          db.createObjectStore(FRAMES_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE);
        }
      };
      req.onsuccess = function () {
        var db = req.result;
        db.onversionchange = function () {
          db.close();
          _dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = function () {
        _dbPromise = null;
        reject(req.error || new Error('Failed to open IndexedDB'));
      };
    });
    return _dbPromise;
  }

  function saveMetaFallback(meta) {
    try {
      localStorage.setItem('lapseit_session_meta', JSON.stringify(meta));
    } catch (_e) {}
  }

  async function saveMeta(meta) {
    try {
      var db = await openDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(META_STORE, 'readwrite');
        tx.objectStore(META_STORE).put(meta, META_KEY);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
      return true;
    } catch (_e) {
      saveMetaFallback(meta);
      return false;
    }
  }

  async function putFrame(frame) {
    if (!frame || typeof frame.id === 'undefined') return false;
    try {
      var db = await openDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(FRAMES_STORE, 'readwrite');
        tx.objectStore(FRAMES_STORE).put(frame);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
      return true;
    } catch (_e) {
      return false;
    }
  }

  async function deleteFrame(frameId) {
    if (typeof frameId === 'undefined' || frameId === null) return false;
    try {
      var db = await openDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(FRAMES_STORE, 'readwrite');
        tx.objectStore(FRAMES_STORE).delete(frameId);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
      return true;
    } catch (_e) {
      return false;
    }
  }

  async function save(payload) {
    // Full snapshot helper kept for compatibility; writes meta + all frames in one transaction
    var meta = {
      nextFrameId: payload.nextFrameId || 1,
      document: payload.document || null,
      status: payload.status || 'idle',
      elapsedMs: payload.elapsedMs || 0,
      elapsedStartedAt: payload.elapsedStartedAt || 0,
      currentFrameIndex: typeof payload.currentFrameIndex === 'number' ? payload.currentFrameIndex : -1,
      skippedDuplicates: payload.skippedDuplicates || 0
    };
    try {
      var db = await openDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction([META_STORE, FRAMES_STORE], 'readwrite');
        tx.objectStore(META_STORE).put(meta, META_KEY);
        var fStore = tx.objectStore(FRAMES_STORE);
        if (Array.isArray(payload.frames)) {
          for (var i = 0; i < payload.frames.length; i++) {
            fStore.put(payload.frames[i]);
          }
        }
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
      return true;
    } catch (_e) {
      saveMetaFallback(meta);
      return false;
    }
  }

  async function load() {
    try {
      var db = await openDB();
      var meta = await new Promise(function (resolve, reject) {
        var tx = db.transaction(META_STORE, 'readonly');
        var req = tx.objectStore(META_STORE).get(META_KEY);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
      var frames = await new Promise(function (resolve, reject) {
        var tx = db.transaction(FRAMES_STORE, 'readonly');
        var req = tx.objectStore(FRAMES_STORE).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error); };
      });
      if (frames.length > 0) {
        frames.sort(function (a, b) {
          return (a.index - b.index) || (a.id - b.id);
        });
      }
      if (meta || frames.length > 0) {
        return {
          frames: frames,
          nextFrameId: (meta && meta.nextFrameId) || frames.length + 1,
          document: meta ? meta.document : null,
          status: (meta && meta.status) || 'idle',
          elapsedMs: (meta && meta.elapsedMs) || 0,
          elapsedStartedAt: (meta && meta.elapsedStartedAt) || 0,
          currentFrameIndex: meta && typeof meta.currentFrameIndex === 'number' ? meta.currentFrameIndex : frames.length - 1,
          skippedDuplicates: (meta && meta.skippedDuplicates) || 0
        };
      }
    } catch (_e) {}

    try {
      var raw = localStorage.getItem('lapseit_session_meta');
      return raw ? JSON.parse(raw) : null;
    } catch (_e2) {
      return null;
    }
  }

  async function clear() {
    try {
      var db = await openDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction([META_STORE, FRAMES_STORE], 'readwrite');
        tx.objectStore(META_STORE).delete(META_KEY);
        tx.objectStore(FRAMES_STORE).clear();
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    } catch (_e) {}
    try { localStorage.removeItem('lapseit_session_meta'); } catch (_e2) {}
  }

  CL.sessionPersist = {
    save: save,
    saveMeta: saveMeta,
    putFrame: putFrame,
    deleteFrame: deleteFrame,
    load: load,
    clear: clear
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
