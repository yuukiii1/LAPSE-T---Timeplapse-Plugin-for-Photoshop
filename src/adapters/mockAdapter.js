(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  /**
   * Interactive Mock Photoshop Adapter (Standalone Browser Preview)
   * Lets you test Smart Action/History capture, live preview scrubbing,
   * and REAL GIF + MP4 exports without launching Photoshop.
   */
  function MockAdapter() {
    CL.BaseAdapter.call(this);
    this.runtimeName = 'Preview';
    this.runtimeDetail = 'Interactive Simulator (No PS Host)';
    this._canvas = null;
    this._ctx = null;
    this._subscribers = [];
    this._stepCount = 0;
    this._doc = {
      hasDocument: true,
      id: 101,
      name: 'Cyberpunk_Poster_v3.psd',
      width: 1280,
      height: 800,
      historyCount: 1,
      activeStateName: 'Open',
      psVersion: '25.12.0 (Sim)'
    };
  }

  MockAdapter.prototype = Object.create(CL.BaseAdapter.prototype);
  MockAdapter.prototype.constructor = MockAdapter;

  MockAdapter.prototype.init = async function () {
    this._canvas = document.createElement('canvas');
    this._canvas.width = 960;
    this._canvas.height = 600;
    this._ctx = this._canvas.getContext('2d');
    this._drawBaseScene();
    return true;
  };

  MockAdapter.prototype._drawBaseScene = function () {
    var ctx = this._ctx;
    var w = this._canvas.width;
    var h = this._canvas.height;
    var grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#0f1220');
    grad.addColorStop(0.55, '#191d32');
    grad.addColorStop(1, '#26183a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle studio grid
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (var x = 0; x < w; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (var y = 0; y < h; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillText('CANVAS READY — 1280 × 800 px', 40, 56);
  };

  MockAdapter.prototype.getActiveDocument = async function () {
    return Object.assign({}, this._doc);
  };

  MockAdapter.prototype.subscribeToEdits = function (callback) {
    this._subscribers.push(callback);
    var self = this;
    return function unsubscribe() {
      self._subscribers = self._subscribers.filter(function (fn) {
        return fn !== callback;
      });
    };
  };

  /**
   * Simulates a Photoshop edit action (used by the Demo Action button in Preview mode).
   */
  MockAdapter.prototype.simulateEdit = function (customAction) {
    var ctx = this._ctx;
    var w = this._canvas.width;
    var h = this._canvas.height;
    var idx = this._stepCount++;

    var palette = ['#38bdf8', '#a855f7', '#fb7185', '#34d399', '#fbbf24', '#60a5fa'];
    var labels = [
      'Brush Tool',
      'New Layer',
      'Curves Adjustment',
      'Gaussian Blur',
      'Gradient Overlay',
      'Color Balance',
      'Type Tool',
      'Soft Light Glow'
    ];
    var color = palette[idx % palette.length];
    var actionName = customAction || labels[idx % labels.length];

    ctx.save();
    if (idx % 4 === 0) {
      // Glowing orbital ring / brushstroke
      ctx.strokeStyle = color;
      ctx.lineWidth = 6 + (idx % 5) * 3;
      ctx.globalAlpha = 0.72;
      ctx.shadowColor = color;
      ctx.shadowBlur = 24;
      ctx.beginPath();
      var cx = w * (0.28 + ((idx * 0.17) % 0.48));
      var cy = h * (0.3 + ((idx * 0.23) % 0.42));
      ctx.arc(cx, cy, 45 + (idx % 6) * 18, 0, Math.PI * 1.65);
      ctx.stroke();
    } else if (idx % 4 === 1) {
      // Soft atmospheric bloom
      var gx = w * (0.2 + ((idx * 0.19) % 0.6));
      var gy = h * (0.2 + ((idx * 0.27) % 0.6));
      var rad = ctx.createRadialGradient(gx, gy, 10, gx, gy, 160);
      rad.addColorStop(0, color);
      rad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, w, h);
    } else if (idx % 4 === 2) {
      // Expressive diagonal paint stroke
      ctx.strokeStyle = color;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.8;
      var sx = 120 + ((idx * 97) % (w - 280));
      var sy = 110 + ((idx * 71) % (h - 220));
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx + 90, sy - 60, sx + 170, sy + 90, sx + 260, sy - 20);
      ctx.stroke();
    } else {
      // Crisp geometric accent card
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.25;
      var rx = 100 + ((idx * 113) % (w - 300));
      var ry = 100 + ((idx * 89) % (h - 220));
      ctx.fillRect(rx, ry, 180, 96);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, 180, 96);
    }
    ctx.restore();

    this._doc.historyCount += 1;
    this._doc.activeStateName = actionName;

    var evt = { eventName: 'mockEdit', actionName: actionName, isUndo: false };
    for (var i = 0; i < this._subscribers.length; i++) {
      this._subscribers[i](evt);
    }
  };

  MockAdapter.prototype.captureSnapshot = async function (options) {
    options = options || {};
    var quality = Math.max(0.4, Math.min(0.95, (options.quality || 82) / 100));
    var dataUrl = this._canvas.toDataURL('image/jpeg', quality);
    return {
      ok: true,
      dataUrl: dataUrl,
      width: this._canvas.width,
      height: this._canvas.height,
      actionName: this._doc.activeStateName,
      hash: CL.frameUtils.computeQuickHash(dataUrl)
    };
  };

  CL.MockAdapter = MockAdapter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
