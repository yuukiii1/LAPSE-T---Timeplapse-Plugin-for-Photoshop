(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  function detectRuntime() {
    // 1. Adobe UXP check
    if (typeof root.require === 'function') {
      try {
        var ps = root.require('photoshop');
        if (ps && ps.app) return 'uxp';
      } catch (_e) {}
    }
    // 2. Adobe CEP check
    if (typeof root.__adobe_cep__ !== 'undefined') {
      return 'cep';
    }
    // 3. Standalone browser preview / simulator
    return 'mock';
  }

  function createAdapter() {
    var runtime = detectRuntime();
    if (runtime === 'uxp') return new CL.UXPAdapter();
    if (runtime === 'cep') return new CL.CEPAdapter();
    return new CL.MockAdapter();
  }

  CL.createAdapter = createAdapter;
  CL.detectRuntime = detectRuntime;
})(typeof globalThis !== 'undefined' ? globalThis : this);
