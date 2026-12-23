(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  function detectRuntime() {
    // 1. Adobe UXP (Photoshop 2021 v22.0+)
    if (typeof root.require === 'function') {
      try {
        var ps = root.require('photoshop');
        if (ps && ps.app) return 'uxp';
      } catch (_e) {}
    }
    // 2. Adobe CEP (Photoshop CC 2014 v15.0 - CC 2024+)
    if (typeof root.__adobe_cep__ !== 'undefined') {
      return 'cep';
    }
    return 'none';
  }

  function createAdapter() {
    var runtime = detectRuntime();
    if (runtime === 'uxp') return new CL.UXPAdapter();
    if (runtime === 'cep') return new CL.CEPAdapter();
    var fallback = new CL.BaseAdapter();
    fallback.runtimeName = 'No Host';
    fallback.runtimeDetail = 'Open inside Adobe Photoshop (UXP or CEP)';
    return fallback;
  }

  CL.createAdapter = createAdapter;
  CL.detectRuntime = detectRuntime;
})(typeof globalThis !== 'undefined' ? globalThis : this);
