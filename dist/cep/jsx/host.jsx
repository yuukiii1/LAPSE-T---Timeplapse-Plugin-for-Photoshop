/**
 * ChronoLayer ExtendScript Host (Photoshop CC 2014+ / CS5-CS6 compatible patterns)
 * Runs inside Photoshop's ExtendScript engine for the CEP extension.
 * Safe, non-destructive: never alters the user's undo history or active layers.
 */
#target photoshop

if (typeof ChronoHost === 'undefined') {
  ChronoHost = {};
}

ChronoHost._jsonEscape = function (str) {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
};

ChronoHost.getActiveDocumentInfo = function () {
  try {
    if (!app.documents || app.documents.length === 0) {
      return '{"hasDocument":false}';
    }
    var doc = app.activeDocument;
    var historyCount = 0;
    var activeStateName = '';
    var activeStateIndex = -1;
    try {
      historyCount = doc.historyStates.length;
      if (doc.activeHistoryState) {
        activeStateName = doc.activeHistoryState.name;
        for (var i = historyCount - 1; i >= 0; i--) {
          if (doc.historyStates[i] === doc.activeHistoryState) {
            activeStateIndex = i;
            break;
          }
        }
      }
    } catch (e) {}

    var widthPx = 0;
    var heightPx = 0;
    try {
      widthPx = Math.round(doc.width.as('px'));
      heightPx = Math.round(doc.height.as('px'));
    } catch (e2) {}

    var docId = 0;
    try {
      docId = doc.id;
    } catch (e3) {}

    var docPath = '';
    try {
      docPath = doc.fullName.fsName;
    } catch (e4) {}

    return (
      '{' +
      '"hasDocument":true,' +
      '"id":' + docId + ',' +
      '"name":"' + ChronoHost._jsonEscape(doc.name) + '",' +
      '"width":' + widthPx + ',' +
      '"height":' + heightPx + ',' +
      '"historyCount":' + historyCount + ',' +
      '"activeStateIndex":' + activeStateIndex + ',' +
      '"activeStateName":"' + ChronoHost._jsonEscape(activeStateName) + '",' +
      '"filePath":"' + ChronoHost._jsonEscape(docPath) + '",' +
      '"psVersion":"' + ChronoHost._jsonEscape(app.version) + '"' +
      '}'
    );
  } catch (err) {
    return '{"hasDocument":false,"error":"' + ChronoHost._jsonEscape(err.message) + '"}';
  }
};

/**
 * Exports a lightweight JPEG snapshot of the active document using Save for Web
 * (does NOT modify the document, dirty flag, or history stack).
 */
ChronoHost.captureSnapshot = function (outputPath, maxDimension, quality) {
  var savedRuler = null;
  var savedDialogs = null;
  var dup = null;
  try {
    if (!app.documents || app.documents.length === 0) {
      return '{"ok":false,"error":"No active document"}';
    }
    var srcDoc = app.activeDocument;
    maxDimension = parseInt(maxDimension, 10) || 1280;
    quality = parseInt(quality, 10) || 78;

    savedDialogs = app.displayDialogs;
    app.displayDialogs = DialogModes.NO;
    savedRuler = app.preferences.rulerUnits;
    app.preferences.rulerUnits = Units.PIXELS;

    var outFile = new File(outputPath);
    if (!outFile.parent.exists) {
      outFile.parent.create();
    }

    // Duplicate flattened in background to avoid touching source history
    dup = srcDoc.duplicate('__chronolayer_tmp__', true);
    dup.flatten();

    var w = dup.width.as('px');
    var h = dup.height.as('px');
    var longest = Math.max(w, h);
    if (longest > maxDimension) {
      var scale = maxDimension / longest;
      var nw = Math.max(16, Math.round(w * scale));
      var nh = Math.max(16, Math.round(h * scale));
      dup.resizeImage(UnitValue(nw, 'px'), UnitValue(nh, 'px'), null, ResampleMethod.BICUBIC);
    }

    var opts = new ExportOptionsSaveForWeb();
    opts.format = SaveDocumentType.JPEG;
    opts.quality = Math.max(30, Math.min(100, quality));
    opts.optimized = true;
    opts.includeProfile = false;
    dup.exportDocument(outFile, ExportType.SAVEFORWEB, opts);

    var finalW = Math.round(dup.width.as('px'));
    var finalH = Math.round(dup.height.as('px'));

    dup.close(SaveOptions.DONOTSAVECHANGES);
    dup = null;

    if (savedRuler !== null) app.preferences.rulerUnits = savedRuler;
    if (savedDialogs !== null) app.displayDialogs = savedDialogs;

    return (
      '{' +
      '"ok":true,' +
      '"path":"' + ChronoHost._jsonEscape(outFile.fsName) + '",' +
      '"width":' + finalW + ',' +
      '"height":' + finalH +
      '}'
    );
  } catch (err) {
    if (dup) {
      try { dup.close(SaveOptions.DONOTSAVECHANGES); } catch (e0) {}
    }
    if (savedRuler !== null) {
      try { app.preferences.rulerUnits = savedRuler; } catch (e1) {}
    }
    if (savedDialogs !== null) {
      try { app.displayDialogs = savedDialogs; } catch (e2) {}
    }
    return '{"ok":false,"error":"' + ChronoHost._jsonEscape(err.message) + '"}';
  }
};
