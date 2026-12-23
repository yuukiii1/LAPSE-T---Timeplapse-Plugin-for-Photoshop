(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  function Emitter() {
    this._listeners = Object.create(null);
  }

  Emitter.prototype.on = function (event, fn) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(fn);
    var self = this;
    return function off() {
      self.off(event, fn);
    };
  };

  Emitter.prototype.off = function (event, fn) {
    var list = this._listeners[event];
    if (!list) return;
    for (var i = list.length - 1; i >= 0; i--) {
      if (list[i] === fn) list.splice(i, 1);
    }
  };

  Emitter.prototype.emit = function (event, payload) {
    var list = this._listeners[event];
    if (!list) return;
    var copy = list.slice();
    for (var i = 0; i < copy.length; i++) {
      try {
        copy[i](payload);
      } catch (err) {
        if (typeof console !== 'undefined' && console.error) {
          console.error('[ChronoLayer Emitter] handler error for "' + event + '":', err);
        }
      }
    }
  };

  CL.Emitter = Emitter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
