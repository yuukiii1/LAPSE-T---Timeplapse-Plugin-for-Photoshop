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
 * Exports a lightweight JPEG snapshot of the active document as a COPY directly to disk.
 * ZERO-FLASH: never duplicates the document, never opens a new tab, never steals focus,
 * and never modifies the document, dirty flag, or undo history stack.
 * Resizing to maxDimension is handled silently inside the panel's offscreen canvas.
 */
ChronoHost.captureSnapshot = function (outputPath, maxDimension, quality) {
  var savedDialogs = null;
  try {
    if (!app.documents || app.documents.length === 0) {
      return '{"ok":false,"error":"No active document"}';
    }
    var srcDoc = app.activeDocument;
    maxDimension = parseInt(maxDimension, 10) || 1280;
    quality = parseInt(quality, 10) || 82;

    savedDialogs = app.displayDialogs;
    app.displayDialogs = DialogModes.NO;

    var outFile = new File(outputPath);
    if (!outFile.parent.exists) {
      outFile.parent.create();
    }

    var w = 0;
    var h = 0;
    try {
      w = Math.round(srcDoc.width.as('px'));
      h = Math.round(srcDoc.height.as('px'));
    } catch (eDim) {}

    // Fast lightweight JPEG quality (capped at 10 for quick non-blocking saves)
    var jpgQuality = Math.max(4, Math.min(10, Math.round((quality / 100) * 12)));
    var jpgOpts = new JPEGSaveOptions();
    jpgOpts.quality = jpgQuality;
    jpgOpts.embedColorProfile = false;
    jpgOpts.formatOptions = FormatOptions.STANDARDBASELINE;
    jpgOpts.matte = MatteType.WHITE;

    // asCopy = true: saves a flattened JPEG copy straight to disk with ZERO new tabs or flashing!
    srcDoc.saveAs(outFile, jpgOpts, true, Extension.LOWERCASE);

    if (savedDialogs !== null) app.displayDialogs = savedDialogs;

    return (
      '{' +
      '"ok":true,' +
      '"path":"' + ChronoHost._jsonEscape(outFile.fsName) + '",' +
      '"width":' + w + ',' +
      '"height":' + h +
      '}'
    );
  } catch (err) {
    if (savedDialogs !== null) {
      try { app.displayDialogs = savedDialogs; } catch (e2) {}
    }
    return '{"ok":false,"error":"' + ChronoHost._jsonEscape(err.message) + '"}';
  }
};
