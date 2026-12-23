(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  /**
   * Smart Action/History Capture Controller.
   * Strictly captures a snapshot ONLY when the active document receives an edit
   * (new history state or mutating Photoshop action event).
   */
  function TimelapseRecorder(store, adapter) {
    CL.Emitter.call(this);
    this.store = store;
    this.adapter = adapter;
    this._busy = false;
    this._pendingAction = null;
    this._unsubscribe = null;
    this._captureQueue = [];
  }

  TimelapseRecorder.prototype = Object.create(CL.Emitter.prototype);
  TimelapseRecorder.prototype.constructor = TimelapseRecorder;

  TimelapseRecorder.prototype.start = async function () {
    if (this.store.status === 'recording') return;

    var doc = await this.adapter.getActiveDocument();
    if (!doc || !doc.hasDocument) {
      this.emit('error', 'Open a Photoshop document to start recording.');
      return false;
    }

    this.store.setDocument(doc);
    this.store.setStatus('recording');

    var self = this;
    if (this._unsubscribe) {
      this._unsubscribe();
      this._unsubscribe = null;
    }

    // Subscribe to smart action/history change events from the host adapter
    this._unsubscribe = this.adapter.subscribeToEdits(function (evt) {
      self._onEditEvent(evt);
    });

    // Capture initial baseline frame so the timelapse opens on the starting state
    if (this.store.frames.length === 0) {
      await this.captureNow('Initial State');
    }

    this.emit('started', doc);
    return true;
  };

  TimelapseRecorder.prototype.pause = function () {
    if (this.store.status !== 'recording') return;
    if (this._unsubscribe) {
      this._unsubscribe();
      this._unsubscribe = null;
    }
    this.store.setStatus('paused');
    this.emit('paused');
  };

  TimelapseRecorder.prototype.stop = function () {
    if (this._unsubscribe) {
      this._unsubscribe();
      this._unsubscribe = null;
    }
    this._pendingAction = null;
    this.store.setStatus('idle');
    this.emit('stopped');
  };

  TimelapseRecorder.prototype._onEditEvent = function (evt) {
    if (this.store.status !== 'recording') return;
    if (!evt) return;

    // Ignore undo/step-backward events unless user opted in
    if (evt.isUndo && !this.store.settings.captureOnUndo) {
      return;
    }

    var label = evt.actionName || 'Edit';
    // Coalesce rapid bursts (e.g. slider drags / fast strokes) into the latest state
    if (this._busy) {
      this._pendingAction = label;
      return;
    }

    this.captureNow(label);
  };

  TimelapseRecorder.prototype.captureNow = async function (actionName) {
    if (this._busy) {
      this._pendingAction = actionName || 'Edit';
      return null;
    }
    this._busy = true;
    this.emit('capturing', true);

    try {
      var snap = await this.adapter.captureSnapshot({
        maxDimension: this.store.settings.captureMaxDim,
        quality: this.store.settings.captureQuality
      });

      if (snap && snap.ok) {
        var doc = await this.adapter.getActiveDocument();
        if (doc && doc.hasDocument) {
          this.store.setDocument(doc);
        }
        var added = this.store.addFrame({
          timestamp: Date.now(),
          actionName: actionName || snap.actionName || 'Edit',
          dataUrl: snap.dataUrl,
          filePath: snap.filePath || '',
          width: snap.width,
          height: snap.height,
          hash: snap.hash || ''
        });
        if (added) {
          this.emit('captured', added);
        }
        return added;
      } else if (snap && snap.error) {
        this.emit('error', snap.error);
      }
    } catch (err) {
      this.emit('error', err && err.message ? err.message : String(err));
    } finally {
      this._busy = false;
      this.emit('capturing', false);

      if (this._pendingAction && this.store.status === 'recording') {
        var nextLabel = this._pendingAction;
        this._pendingAction = null;
        var self = this;
        setTimeout(function () {
          self.captureNow(nextLabel);
        }, 40);
      }
    }
    return null;
  };

  CL.TimelapseRecorder = TimelapseRecorder;
})(typeof globalThis !== 'undefined' ? globalThis : this);
