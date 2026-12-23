(function (root) {
  'use strict';
  var CL = root.ChronoLayer;

  var APP_META = {
    name: 'LAPSE!T',
    version: '1.0.0-beta.2',
    author: 'Dheeman Shrivastav',
    githubRepo: 'yuukiii1/LAPSE-T---Timeplapse-Plugin-for-Photoshop',
    autoCheckIntervalMs: 12 * 60 * 60 * 1000 // 12 hours
  };

  function $(id) {
    return document.getElementById(id);
  }

  var els = {
    elapsedTimer: $('elapsedTimer'),
    elapsedTimerVal: $('elapsedTimerVal'),
    docName: $('docName'),
    docMeta: $('docMeta'),
    previewImg: $('previewImg'),
    stageEmpty: $('stageEmpty'),
    recIndicator: $('recIndicator'),
    actionPill: $('actionPill'),
    stageHudBottom: $('stageHudBottom'),
    frameCounterLabel: $('frameCounterLabel'),
    captureSpinner: $('captureSpinner'),
    stageWatermark: $('stageWatermark'),
    stageStepLabel: $('stageStepLabel'),
    endPlatePreviewCanvas: $('endPlatePreviewCanvas'),
    scrubber: $('scrubber'),
    filmstrip: $('filmstrip'),
    btnRecord: $('btnRecord'),
    btnRecordLabel: $('btnRecordLabel'),
    btnPlay: $('btnPlay'),
    iconPlay: $('iconPlay'),
    iconPause: $('iconPause'),
    btnCapture: $('btnCapture'),
    btnClear: $('btnClear'),
    statFrames: $('statFrames'),
    statDuration: $('statDuration'),
    statSize: $('statSize'),
    statSkipped: $('statSkipped'),
    cacheHealthLabel: $('cacheHealthLabel'),
    cacheHealthFill: $('cacheHealthFill'),
    cacheHealthNote: $('cacheHealthNote'),
    projectNameInput: $('projectNameInput'),
    btnSyncProject: $('btnSyncProject'),
    artistNameInput: $('artistNameInput'),
    chkWatermark: $('chkWatermark'),
    wmTextInput: $('wmTextInput'),
    wmPosGrid: $('wmPosGrid'),
    wmOpacityRange: $('wmOpacityRange'),
    wmOpacityVal: $('wmOpacityVal'),
    wmScaleRange: $('wmScaleRange'),
    wmScaleVal: $('wmScaleVal'),
    wmRotateRange: $('wmRotateRange'),
    wmRotateVal: $('wmRotateVal'),
    wmColorInput: $('wmColorInput'),
    wmColorVal: $('wmColorVal'),
    wmSwatches: $('wmSwatches'),
    saveFolderDisplay: $('saveFolderDisplay'),
    btnChangeFolder: $('btnChangeFolder'),
    folderModal: $('folderModal'),
    btnModalPickFolder: $('btnModalPickFolder'),
    btnModalSkipFolder: $('btnModalSkipFolder'),
    chkEndPlate: $('chkEndPlate'),
    endPlateStyleSelect: $('endPlateStyleSelect'),
    endPlateDurField: $('endPlateDurField'),
    endPlateDurRange: $('endPlateDurRange'),
    endPlateDurVal: $('endPlateDurVal'),
    btnPreviewEndPlate: $('btnPreviewEndPlate'),
    formatSeg: $('formatSeg'),
    fpsRange: $('fpsRange'),
    fpsVal: $('fpsVal'),
    holdRange: $('holdRange'),
    holdVal: $('holdVal'),
    resSelect: $('resSelect'),
    targetDurSelect: $('targetDurSelect'),
    backendSelect: $('backendSelect'),
    mp4BackendField: $('mp4BackendField'),
    gifOptionsField: $('gifOptionsField'),
    chkDither: $('chkDither'),
    exportProgress: $('exportProgress'),
    progressFill: $('progressFill'),
    progressText: $('progressText'),
    btnExport: $('btnExport'),
    btnExportLabel: $('btnExportLabel'),
    capResSelect: $('capResSelect'),
    sortModeSelect: $('sortModeSelect'),
    themeModeSelect: $('themeModeSelect'),
    chkOrgProject: $('chkOrgProject'),
    btnResetWatcher: $('btnResetWatcher'),
    btnResetSettings: $('btnResetSettings'),
    capQualRange: $('capQualRange'),
    capQualVal: $('capQualVal'),
    chkDedup: $('chkDedup'),
    chkUndo: $('chkUndo'),
    chkStepLabel: $('chkStepLabel'),
    chkLoop: $('chkLoop'),
    ffmpegPathField: $('ffmpegPathField'),
    ffmpegPath: $('ffmpegPath'),
    btnInstallFFmpeg: $('btnInstallFFmpeg'),
    btnRecheckFFmpeg: $('btnRecheckFFmpeg'),
    ffmpegModal: $('ffmpegModal'),
    ffmpegModalDesc: $('ffmpegModalDesc'),
    btnCloseFFmpegModal: $('btnCloseFFmpegModal'),
    aboutVersion: $('aboutVersion'),
    aboutAuthor: $('aboutAuthor'),
    aboutPsVersion: $('aboutPsVersion'),
    btnCheckUpdates: $('btnCheckUpdates'),
    btnInstallUpdate: $('btnInstallUpdate'),
    updateStatus: $('updateStatus'),
    infoRuntime: $('infoRuntime'),
    infoWebCodecs: $('infoWebCodecs'),
    infoFFmpeg: $('infoFFmpeg'),
    toast: $('toast')
  };

  var store = new CL.SessionStore();
  var adapter = CL.createAdapter();
  var recorder = new CL.TimelapseRecorder(store, adapter);

  var playTimer = null;
  var toastTimer = null;
  var endPlateRaf = null;
  var projectNameEdited = false;
  var elapsedTimerId = null;
  var elapsedMs = 0;
  var elapsedStartedAt = 0;
  var lastEditAt = 0;
  var IDLE_TIMEOUT_MS = 2 * 60 * 1000; // Pause active timer after 2 min of inactivity
  var persistTimer = null;
  var isRestoring = false;

  function serializeMeta() {
    var liveElapsed = elapsedMs + (elapsedStartedAt ? Date.now() - elapsedStartedAt : 0);
    return {
      nextFrameId: store.nextFrameId,
      document: store.document,
      status: store.status,
      elapsedMs: liveElapsed,
      elapsedStartedAt: store.status === 'recording' ? Date.now() : 0,
      currentFrameIndex: store.currentFrameIndex,
      skippedDuplicates: store.skippedDuplicates
    };
  }

  function serializeSession() {
    var meta = serializeMeta();
    meta.frames = store.frames;
    return meta;
  }

  function schedulePersist() {
    if (isRestoring || !CL.sessionPersist) return;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(function () {
      if (typeof CL.sessionPersist.saveMeta === 'function') {
        CL.sessionPersist.saveMeta(serializeMeta());
      } else {
        CL.sessionPersist.save(serializeSession());
      }
    }, 1200);
  }

  function flushPersistNow() {
    if (isRestoring || !CL.sessionPersist) return;
    clearTimeout(persistTimer);
    if (typeof CL.sessionPersist.saveMeta === 'function') {
      CL.sessionPersist.saveMeta(serializeMeta());
    } else {
      CL.sessionPersist.save(serializeSession());
    }
  }

  async function restorePersistedSession() {
    if (!CL.sessionPersist) return;
    isRestoring = true;
    try {
      var saved = await CL.sessionPersist.load();
      if (!saved) return;

      if (Array.isArray(saved.frames) && saved.frames.length > 0) {
        store.frames = saved.frames;
        store.nextFrameId = saved.nextFrameId || saved.frames.length + 1;
        store.skippedDuplicates = saved.skippedDuplicates || 0;
        store.currentFrameIndex =
          typeof saved.currentFrameIndex === 'number'
            ? Math.max(0, Math.min(saved.frames.length - 1, saved.currentFrameIndex))
            : saved.frames.length - 1;
        renderFilmstrip();
        renderPreview(store.currentFrameIndex);
      }

      elapsedMs = saved.elapsedMs || 0;
      elapsedStartedAt = 0;
      renderElapsedTimer();

      if (saved.status === 'recording') {
        await recorder.start();
      } else if (saved.status === 'paused') {
        store.setStatus('paused');
      }
      renderStats();
    } catch (_e) {}
    finally {
      isRestoring = false;
    }
  }

  function formatHMS(ms) {
    var totalSec = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(totalSec / 3600);
    var m = Math.floor((totalSec % 3600) / 60);
    var s = totalSec % 60;
    return (
      (h < 10 ? '0' : '') + h + ':' +
      (m < 10 ? '0' : '') + m + ':' +
      (s < 10 ? '0' : '') + s
    );
  }

  function renderElapsedTimer() {
    var liveMs = elapsedMs + (elapsedStartedAt ? Date.now() - elapsedStartedAt : 0);
    els.elapsedTimerVal.textContent = formatHMS(liveMs);
  }

  function startElapsedTimer() {
    if (elapsedStartedAt) return;
    elapsedStartedAt = Date.now();
    lastEditAt = Date.now();
    els.elapsedTimer.classList.add('running');
    renderElapsedTimer();
    elapsedTimerId = setInterval(function () {
      // Idle-aware timer (inspired by F_Record): pause counting if user stopped editing > 2 min
      if (lastEditAt && Date.now() - lastEditAt > IDLE_TIMEOUT_MS) {
        pauseElapsedTimer();
        return;
      }
      renderElapsedTimer();
    }, 1000);
  }

  function pauseElapsedTimer() {
    if (elapsedStartedAt) {
      elapsedMs += Date.now() - elapsedStartedAt;
      elapsedStartedAt = 0;
    }
    if (elapsedTimerId) {
      clearInterval(elapsedTimerId);
      elapsedTimerId = null;
    }
    els.elapsedTimer.classList.remove('running');
    renderElapsedTimer();
  }

  function resetElapsedTimer() {
    pauseElapsedTimer();
    elapsedMs = 0;
    renderElapsedTimer();
  }

  function stopEndPlatePreview() {
    if (endPlateRaf) {
      cancelAnimationFrame(endPlateRaf);
      endPlateRaf = null;
    }
    els.endPlatePreviewCanvas.classList.add('hidden');
  }

  function previewEndPlateAnimation() {
    stopPlayback();
    stopEndPlatePreview();

    var canvas = els.endPlatePreviewCanvas;
    canvas.width = 960;
    canvas.height = 600;
    var ctx = canvas.getContext('2d');

    els.previewImg.classList.add('hidden');
    els.stageEmpty.classList.add('hidden');
    els.stageWatermark.classList.add('hidden');
    canvas.classList.remove('hidden');

    var durationMs = Math.max(800, (parseFloat(els.endPlateDurRange.value) || 2.5) * 1000);
    var style = els.endPlateStyleSelect.value || 'procreate';
    var project = els.projectNameInput.value.trim() || store.settings.projectName;
    var artist = els.artistNameInput.value.trim();
    var start = performance.now();

    function step(now) {
      var elapsed = now - start;
      var progress = Math.min(1, elapsed / durationMs);
      CL.frameUtils.drawEndPlate(canvas, ctx, canvas.width, canvas.height, project, artist, progress, style);
      if (progress < 1) {
        endPlateRaf = requestAnimationFrame(step);
      } else {
        endPlateRaf = null;
        setTimeout(function () {
          if (!endPlateRaf) {
            canvas.classList.add('hidden');
            renderPreview(store.currentFrameIndex);
          }
        }, 450);
      }
    }
    endPlateRaf = requestAnimationFrame(step);
  }

  function syncPosGridUI(pos) {
    var cells = els.wmPosGrid.querySelectorAll('.pos-cell');
    for (var i = 0; i < cells.length; i++) {
      cells[i].classList.toggle('active', cells[i].getAttribute('data-pos') === pos);
    }
  }

  function updateScaleLabel() {
    var pct = store.settings.watermarkSizePct || 3.2;
    var doc = store.document;
    if (doc && doc.hasDocument && doc.width && doc.height) {
      var px = Math.max(8, Math.min(200, Math.round(Math.min(doc.width, doc.height) * (pct / 100))));
      els.wmScaleVal.textContent = pct.toFixed(1) + '% · ' + px + 'px';
    } else {
      els.wmScaleVal.textContent = pct.toFixed(1) + '%';
    }
  }

  function syncColorSwatches(hex) {
    var lower = String(hex || '#eceef2').toLowerCase();
    els.wmColorInput.value = lower;
    els.wmColorVal.textContent = lower;
    var btns = els.wmSwatches.querySelectorAll('.swatch');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', (btns[i].getAttribute('data-color') || '').toLowerCase() === lower);
    }
  }

  function updateSaveFolderDisplay(folderPath) {
    els.saveFolderDisplay.textContent = folderPath || 'Ask on export';
    els.saveFolderDisplay.title = folderPath || 'No default folder set';
  }

  async function chooseSaveFolder() {
    if (!adapter || typeof adapter.pickSaveFolder !== 'function') {
      return false;
    }
    var res = await adapter.pickSaveFolder();
    if (res && res.ok && res.path) {
      store.updateSettings({ saveFolder: res.path });
      updateSaveFolderDisplay(res.path);
      try {
        localStorage.setItem('chronolayer_save_folder', res.path);
        localStorage.setItem('chronolayer_save_folder_set', '1');
        if (res.token) localStorage.setItem('chronolayer_save_folder_token', res.token);
      } catch (_e) {}
      showToast('Save folder set: ' + res.path);
      return true;
    }
    if (res && res.unsupported) {
      showToast('Folder picker unavailable here — will ask on export');
    }
    return false;
  }

  function detectHostDarkMode() {
    try {
      // CEP: read Photoshop's panelBackgroundColor luminance
      if (root.__adobe_cep__ && typeof root.__adobe_cep__.getHostEnvironment === 'function') {
        var env = JSON.parse(root.__adobe_cep__.getHostEnvironment());
        var bg = env && env.appSkinInfo && env.appSkinInfo.panelBackgroundColor && env.appSkinInfo.panelBackgroundColor.color;
        if (bg) {
          var lum = 0.299 * bg.red + 0.587 * bg.green + 0.114 * bg.blue;
          return lum < 128;
        }
      }
      // UXP / modern webview fallback
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return true;
      }
    } catch (_e) {}
    return false;
  }

  function applyTheme(mode) {
    var effective = mode === 'auto' ? (detectHostDarkMode() ? 'dark' : 'light') : mode;
    if (effective === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  }

  function loadSavedPrefs() {
    try {
      var savedArtist = localStorage.getItem('chronolayer_artist');
      if (savedArtist !== null) {
        els.artistNameInput.value = savedArtist;
        store.updateSettings({ artistName: savedArtist });
      }
      var savedWm = localStorage.getItem('chronolayer_watermark');
      if (savedWm !== null) {
        var wm = savedWm === '1';
        els.chkWatermark.checked = wm;
        store.updateSettings({ watermarkEnabled: wm });
      }
      var savedWmPos = localStorage.getItem('chronolayer_wm_pos');
      if (savedWmPos) {
        store.updateSettings({ watermarkPosition: savedWmPos });
        syncPosGridUI(savedWmPos);
      }
      var savedWmOpacity = localStorage.getItem('chronolayer_wm_opacity');
      if (savedWmOpacity !== null) {
        var op = Math.max(10, Math.min(100, parseInt(savedWmOpacity, 10) || 85));
        els.wmOpacityRange.value = String(op);
        els.wmOpacityVal.textContent = op + '%';
        store.updateSettings({ watermarkOpacity: op / 100 });
      }
      var savedWmSize = localStorage.getItem('chronolayer_wm_size_pct');
      if (savedWmSize !== null) {
        var pct = Math.max(1.5, Math.min(25, parseFloat(savedWmSize) || 3.2));
        els.wmScaleRange.value = String(pct);
        store.updateSettings({ watermarkSizePct: pct });
      }
      var savedWmColor = localStorage.getItem('chronolayer_wm_color');
      if (savedWmColor) {
        store.updateSettings({ watermarkColor: savedWmColor });
        syncColorSwatches(savedWmColor);
      }
      var savedWmRot = localStorage.getItem('chronolayer_wm_rot');
      if (savedWmRot !== null) {
        var rot = Math.max(-90, Math.min(90, parseInt(savedWmRot, 10) || 0));
        els.wmRotateRange.value = String(rot);
        els.wmRotateVal.textContent = rot + '°';
        store.updateSettings({ watermarkRotation: rot });
      }
      var savedFolder = localStorage.getItem('chronolayer_save_folder');
      if (savedFolder) {
        store.updateSettings({ saveFolder: savedFolder });
        updateSaveFolderDisplay(savedFolder);
      }
      var savedStepLbl = localStorage.getItem('chronolayer_step_label');
      if (savedStepLbl !== null) {
        var sl = savedStepLbl === '1';
        els.chkStepLabel.checked = sl;
        store.updateSettings({ showStepLabel: sl });
      }
      var savedOrg = localStorage.getItem('chronolayer_org_project');
      if (savedOrg !== null) {
        var og = savedOrg === '1';
        els.chkOrgProject.checked = og;
        store.updateSettings({ organizeByProject: og });
      }
      var savedSort = localStorage.getItem('chronolayer_sort_mode');
      if (savedSort) {
        els.sortModeSelect.value = savedSort;
        store.updateSettings({ sortMode: savedSort });
      }
      var savedTheme = localStorage.getItem('lapseit_theme') || 'auto';
      els.themeModeSelect.value = savedTheme;
      applyTheme(savedTheme);
      var savedEp = localStorage.getItem('chronolayer_endplate');
      if (savedEp !== null) {
        var ep = savedEp === '1';
        els.chkEndPlate.checked = ep;
        store.updateSettings({ endPlateEnabled: ep });
        els.endPlateDurField.classList.toggle('hidden', !ep);
      }
      var savedEpStyle = localStorage.getItem('chronolayer_ep_style');
      if (savedEpStyle) {
        els.endPlateStyleSelect.value = savedEpStyle;
        store.updateSettings({ endPlateStyle: savedEpStyle });
      }
    } catch (_e) {}
    updateScaleLabel();
  }

  function updateLiveWatermark() {
    var hasFrames = store.frames.length > 0;
    var enabled = store.settings.watermarkEnabled;
    var text =
      (store.settings.watermarkText || '').trim() ||
      (store.settings.artistName || '').trim() ||
      (store.settings.projectName || '').trim();
    if (!hasFrames || !enabled || !text || !els.endPlatePreviewCanvas.classList.contains('hidden')) {
      els.stageWatermark.classList.add('hidden');
      return;
    }
    var pos = store.settings.watermarkPosition || 'br';
    var rot = store.settings.watermarkRotation || 0;
    var sizePct = store.settings.watermarkSizePct || 3.2;

    // Bind live stage watermark size proportionally to the rendered stage dimensions
    var stageRect = els.stageWatermark.parentElement.getBoundingClientRect();
    var shortSide = Math.max(160, Math.min(stageRect.width || 320, stageRect.height || 200));
    var pxSize = Math.max(7, Math.round(shortSide * (sizePct / 100)));

    var tx = pos === 'tc' || pos === 'bc' || pos === 'mc' ? '-50%' : '0';
    var ty = pos === 'ml' || pos === 'mc' || pos === 'mr' ? '-50%' : '0';

    els.stageWatermark.className = 'stage-watermark pos-' + pos;
    els.stageWatermark.style.opacity = String(store.settings.watermarkOpacity || 0.85);
    els.stageWatermark.style.fontSize = pxSize + 'px';
    els.stageWatermark.style.color = store.settings.watermarkColor || '#eceef2';
    els.stageWatermark.style.transform = 'translate(' + tx + ', ' + ty + ') rotate(' + rot + 'deg)';
    els.stageWatermark.textContent = text;
  }

  function updateLiveStepLabel(index) {
    if (
      !store.settings.showStepLabel ||
      index < 0 ||
      index >= store.frames.length ||
      !els.endPlatePreviewCanvas.classList.contains('hidden')
    ) {
      els.stageStepLabel.classList.add('hidden');
      return;
    }
    var frame = store.frames[index];
    els.stageStepLabel.textContent = '#' + (index + 1) + '  ' + (frame.actionName || 'Edit');
    els.stageStepLabel.classList.remove('hidden');
  }

  function showToast(msg, duration) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.classList.add('hidden');
    }, duration || 2800);
  }

  function stopPlayback() {
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
    }
    els.iconPlay.classList.remove('hidden');
    els.iconPause.classList.add('hidden');
  }

  function togglePlayback() {
    if (playTimer) {
      stopPlayback();
      return;
    }
    if (store.frames.length < 2) return;
    var fps = store.settings.defaultFps || 12;
    var idx = store.currentFrameIndex;
    if (idx >= store.frames.length - 1) idx = 0;

    els.iconPlay.classList.add('hidden');
    els.iconPause.classList.remove('hidden');

    playTimer = setInterval(function () {
      if (store.frames.length === 0) {
        stopPlayback();
        return;
      }
      store.setCurrentFrame(idx);
      idx = (idx + 1) % store.frames.length;
    }, Math.max(30, Math.round(1000 / fps)));
  }

  function renderPreview(index) {
    if (index < 0 || index >= store.frames.length) {
      els.previewImg.classList.add('hidden');
      els.stageEmpty.classList.remove('hidden');
      els.stageHudBottom.classList.add('hidden');
      els.actionPill.classList.add('hidden');
      els.stageWatermark.classList.add('hidden');
      els.stageStepLabel.classList.add('hidden');
      els.scrubber.disabled = true;
      els.scrubber.max = 0;
      els.scrubber.value = 0;
      return;
    }

    var frame = store.frames[index];
    els.previewImg.src = frame.dataUrl;
    els.previewImg.classList.remove('hidden');
    els.stageEmpty.classList.add('hidden');
    els.stageHudBottom.classList.remove('hidden');
    els.frameCounterLabel.textContent = (index + 1) + ' / ' + store.frames.length;
    els.actionPill.textContent = frame.actionName || 'Edit';
    els.actionPill.classList.remove('hidden');
    updateLiveWatermark();
    updateLiveStepLabel(index);

    els.scrubber.disabled = store.frames.length < 2;
    els.scrubber.max = Math.max(0, store.frames.length - 1);
    els.scrubber.value = index;

    // O(1) active thumb switch — avoids iterating all nodes or thrashing layout during playback
    var prevActive = els.filmstrip.querySelector('.thumb.active');
    if (prevActive) prevActive.classList.remove('active');
    var nextActive = els.filmstrip.querySelector('.thumb[data-idx="' + index + '"]');
    if (nextActive) {
      nextActive.classList.add('active');
      if (!playTimer) {
        nextActive.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
      }
    }
  }

  var MAX_VISIBLE_THUMBS = 40;

  function createThumbElement(idx, frame) {
    var card = document.createElement('div');
    card.className = 'thumb' + (idx === store.currentFrameIndex ? ' active' : '');
    card.setAttribute('data-idx', String(idx));
    card.title = '#' + (idx + 1) + ' — ' + frame.actionName;

    var img = document.createElement('img');
    img.alt = frame.actionName;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = frame.dataUrl;

    var badge = document.createElement('span');
    badge.className = 'thumb-idx';
    badge.textContent = String(idx + 1);

    var del = document.createElement('button');
    del.className = 'thumb-del';
    del.setAttribute('data-del', '1');
    del.textContent = '×';
    del.title = 'Remove frame';

    card.appendChild(img);
    card.appendChild(badge);
    card.appendChild(del);
    return card;
  }

  function appendFilmstripThumb(frame, idx) {
    els.filmstrip.appendChild(createThumbElement(idx, frame));
    // Keep DOM feather-light by capping visible thumbs to the most recent window
    while (els.filmstrip.children.length > MAX_VISIBLE_THUMBS) {
      els.filmstrip.removeChild(els.filmstrip.firstElementChild);
    }
  }

  function renderFilmstrip() {
    var frag = document.createDocumentFragment();
    var start = Math.max(0, store.frames.length - MAX_VISIBLE_THUMBS);
    for (var i = start; i < store.frames.length; i++) {
      frag.appendChild(createThumbElement(i, store.frames[i]));
    }
    els.filmstrip.innerHTML = '';
    els.filmstrip.appendChild(frag);
  }

  // Single delegated click handler for the entire filmstrip (O(1) listeners)
  els.filmstrip.addEventListener('click', function (e) {
    var target = e.target;
    if (!target || !target.closest) return;
    var card = target.closest('.thumb');
    if (!card) return;
    var idx = parseInt(card.getAttribute('data-idx'), 10);
    if (isNaN(idx)) return;
    stopPlayback();
    if (target.getAttribute('data-del') === '1') {
      e.stopPropagation();
      store.deleteFrame(idx);
    } else {
      store.setCurrentFrame(idx);
    }
  });

  function renderStats() {
    var stats = store.getStats();
    els.statFrames.textContent = String(stats.frameCount);
    els.statDuration.textContent = CL.frameUtils.formatDuration(stats.durationSec);
    els.statSize.textContent = CL.frameUtils.formatBytes(stats.totalBytes);
    els.statSkipped.textContent = String(stats.skippedDuplicates);

    var hasFrames = stats.frameCount > 0;
    els.btnPlay.disabled = stats.frameCount < 2;
    els.btnClear.disabled = !hasFrames;
    els.btnExport.disabled = !hasFrames || store.status === 'exporting';

    // Cache Health meter (guards huge 5K–9K sessions)
    var mb = stats.totalBytes / (1024 * 1024);
    var pct = Math.min(100, Math.round((mb / 200) * 100));
    els.cacheHealthFill.style.width = Math.max(stats.frameCount > 0 ? 4 : 0, pct) + '%';
    if (mb >= 180) {
      els.cacheHealthLabel.textContent = 'Heavy';
      els.cacheHealthLabel.classList.add('warn');
      els.cacheHealthNote.textContent = 'Cache above 180 MB — export soon or lower Capture Max in Settings.';
    } else if (mb >= 90) {
      els.cacheHealthLabel.textContent = 'High';
      els.cacheHealthLabel.classList.add('warn');
      els.cacheHealthNote.textContent = 'Session growing large — consider lowering Capture Max for 5K+ PSDs.';
    } else {
      els.cacheHealthLabel.textContent = 'Optimal';
      els.cacheHealthLabel.classList.remove('warn');
      els.cacheHealthNote.textContent = recorder.lockedDocName
        ? 'Locked to: ' + recorder.lockedDocName
        : 'Document-lock ready — switching PSD tabs will not mix frames.';
    }
  }

  function renderDoc(doc) {
    if (!doc || !doc.hasDocument) {
      els.docName.textContent = 'No document open';
      els.docMeta.textContent = '—';
      return;
    }
    if (doc.psVersion) {
      els.aboutPsVersion.textContent = doc.psVersion;
    }
    els.docName.textContent = doc.name;
    els.docMeta.textContent = doc.width + '×' + doc.height;
    updateScaleLabel();
    if (!projectNameEdited) {
      var derived = CL.frameUtils.projectNameFromFilename(doc.name);
      els.projectNameInput.value = derived;
      store.updateSettings({ projectName: derived });
      updateLiveWatermark();
    }
  }

  function renderStatus(status) {
    var recording = status === 'recording';
    els.btnRecord.classList.toggle('recording', recording);
    els.recIndicator.classList.toggle('hidden', !recording);
    els.btnRecordLabel.textContent = recording
      ? 'Pause Recording'
      : status === 'paused'
        ? 'Resume Recording'
        : 'Record';
    if (recording) startElapsedTimer();
    else pauseElapsedTimer();
  }

  function updateExportFormatUI(fmt) {
    store.updateSettings({ exportFormat: fmt });
    var segs = els.formatSeg.querySelectorAll('.seg');
    for (var i = 0; i < segs.length; i++) {
      segs[i].classList.toggle('active', segs[i].getAttribute('data-format') === fmt);
    }
    var isGif = fmt === 'gif';
    els.mp4BackendField.classList.toggle('hidden', isGif);
    els.gifOptionsField.classList.toggle('hidden', !isGif);
    els.btnExportLabel.textContent = isGif ? 'Export GIF' : 'Export MP4';
  }

  async function runExport() {
    if (store.frames.length === 0) return;
    stopPlayback();
    var wasRecording = store.status === 'recording';
    if (wasRecording) recorder.pause();

    store.setStatus('exporting');
    els.btnExport.disabled = true;
    els.exportProgress.classList.remove('hidden');
    els.progressFill.style.width = '4%';
    els.progressText.textContent = 'Preparing frames…';

    var fmt = store.settings.exportFormat;
    var baseName = (store.document && store.document.name
      ? store.document.name.replace(/\.[^.]+$/, '')
      : 'timelapse'
    ).replace(/[^a-zA-Z0-9_-]+/g, '_');

    var onProgress = function (ratio, msg) {
      els.progressFill.style.width = Math.max(4, Math.min(100, Math.round(ratio * 100))) + '%';
      els.progressText.textContent = msg || 'Encoding…';
    };

    try {
      var targetSec = parseInt(els.targetDurSelect.value, 10) || 0;
      var effectiveFps = store.settings.defaultFps;
      if (targetSec > 0 && store.frames.length > 0) {
        effectiveFps = Math.max(1, Math.min(60, Math.round(store.frames.length / targetSec)));
      }

      var brandingOpts = {
        projectName: els.projectNameInput.value.trim() || store.settings.projectName,
        artistName: els.artistNameInput.value.trim(),
        watermarkEnabled: els.chkWatermark.checked,
        watermarkText: els.wmTextInput.value.trim(),
        watermarkPosition: store.settings.watermarkPosition || 'br',
        watermarkOpacity: store.settings.watermarkOpacity || 0.85,
        watermarkSizePct: store.settings.watermarkSizePct || 3.2,
        watermarkColor: store.settings.watermarkColor || '#eceef2',
        watermarkRotation: store.settings.watermarkRotation || 0,
        endPlateEnabled: els.chkEndPlate.checked,
        endPlateStyle: els.endPlateStyleSelect.value || 'procreate',
        endPlateDurationSec: parseFloat(els.endPlateDurRange.value) || 2.5,
        showStepLabel: els.chkStepLabel.checked
      };

      var result;
      if (fmt === 'gif') {
        result = await CL.gifEncoder.encodeSessionFramesToGif(
          store.frames,
          Object.assign(
            {
              fps: effectiveFps,
              holdLastFrameSec: targetSec > 0 ? 0 : store.settings.holdLastFrameSec,
              maxDimension: parseInt(els.resSelect.value, 10) || 720,
              dither: els.chkDither.checked,
              loop: els.chkLoop.checked,
              onProgress: onProgress
            },
            brandingOpts
          )
        );
      } else {
        result = await CL.mp4Encoder.encodeSessionFramesToMP4(
          store.frames,
          Object.assign(
            {
              fps: effectiveFps,
              holdLastFrameSec: targetSec > 0 ? 0 : store.settings.holdLastFrameSec,
              maxDimension: parseInt(els.resSelect.value, 10) || 1280,
              backend: els.backendSelect.value,
              ffmpegPath: els.ffmpegPath.value.trim(),
              onProgress: onProgress
            },
            brandingOpts
          ),
          adapter
        );
      }

      var filename = baseName + '_timelapse.' + result.extension;
      var subfolder = store.settings.organizeByProject ? baseName : '';
      var saved = await adapter.saveFile(result.bytes, filename, result.mimeType, store.settings.saveFolder, subfolder);
      if (saved && saved.ok) {
        showToast(
          'Exported ' +
            filename +
            ' (' +
            CL.frameUtils.formatBytes(result.bytes.length) +
            ' • ' +
            result.codec +
            ')',
          4200
        );
      } else if (saved && saved.cancelled) {
        showToast('Export cancelled');
      } else {
        showToast('Save failed: ' + (saved && saved.error ? saved.error : 'Unknown error'), 4000);
      }
    } catch (err) {
      showToast('Export failed: ' + (err && err.message ? err.message : String(err)), 4500);
    } finally {
      els.exportProgress.classList.add('hidden');
      store.setStatus('idle');
      renderStats();
    }
  }

  // Wire Store events
  store.on('document', function (doc) { renderDoc(doc); schedulePersist(); });
  store.on('status', function (st) { renderStatus(st); schedulePersist(); });
  store.on('cursor', function (idx) { renderPreview(idx); schedulePersist(); });
  store.on('change', function () {
    renderStats();
    schedulePersist();
  });
  store.on('frameAdded', function (frame) {
    lastEditAt = Date.now();
    if (store.status === 'recording' && !elapsedStartedAt) {
      startElapsedTimer();
    }
    appendFilmstripThumb(frame, store.frames.length - 1);
    renderPreview(store.currentFrameIndex);
    if (CL.sessionPersist && typeof CL.sessionPersist.putFrame === 'function') {
      CL.sessionPersist.putFrame(frame);
    }
    schedulePersist();
  });
  store.on('frameDeleted', function (payload) {
    renderFilmstrip();
    renderPreview(store.currentFrameIndex);
    if (payload && payload.id !== null && CL.sessionPersist && typeof CL.sessionPersist.deleteFrame === 'function') {
      CL.sessionPersist.deleteFrame(payload.id);
    }
    schedulePersist();
  });
  store.on('sorted', function () {
    renderFilmstrip();
    renderPreview(store.currentFrameIndex);
    schedulePersist();
  });
  store.on('cleared', function () {
    renderFilmstrip();
    renderPreview(-1);
    if (CL.sessionPersist) CL.sessionPersist.clear();
  });

  recorder.on('capturing', function (busy) {
    els.captureSpinner.classList.toggle('hidden', !busy);
  });
  recorder.on('error', function (msg) {
    showToast(msg, 3500);
  });
  recorder.on('docMismatch', function () {
    els.captureSpinner.classList.add('hidden');
  });

  // Live theme sync when user switches Photoshop's UI brightness in CEP
  if (root.__adobe_cep__ && typeof root.__adobe_cep__.addEventListener === 'function') {
    root.__adobe_cep__.addEventListener('com.adobe.csxs.events.ThemeColorChanged', function () {
      if ((els.themeModeSelect.value || 'auto') === 'auto') {
        applyTheme('auto');
      }
    });
  }

  // Wire UI controls
  els.btnRecord.addEventListener('click', async function () {
    stopPlayback();
    if (store.status === 'recording') {
      recorder.pause();
      showToast('Recording paused');
    } else {
      var ok = await recorder.start();
      if (ok) showToast('Smart Action recording active');
    }
  });

  els.btnPlay.addEventListener('click', togglePlayback);

  els.btnCapture.addEventListener('click', async function () {
    stopPlayback();
    els.captureSpinner.classList.remove('hidden');
    try {
      var doc = await adapter.getActiveDocument();
      if (!doc || !doc.hasDocument) {
        showToast('Open a Photoshop document to take a snapshot.');
        return;
      }
      var maxFull = Math.max(doc.width || 1920, doc.height || 1080, 1920);
      var snap = await adapter.captureSnapshot({
        maxDimension: maxFull,
        quality: 100
      });
      if (!snap || !snap.ok || !snap.dataUrl) {
        showToast('Snapshot failed: ' + (snap && snap.error ? snap.error : 'Unknown error'), 3500);
        return;
      }

      var img = await CL.frameUtils.loadImage(snap.dataUrl);
      var canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      var ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, img.width, img.height);

      if (els.chkWatermark.checked) {
        CL.frameUtils.drawWatermark(ctx, canvas.width, canvas.height, {
          text: els.wmTextInput.value.trim(),
          artistName: els.artistNameInput.value.trim(),
          projectName: els.projectNameInput.value.trim() || store.settings.projectName,
          position: store.settings.watermarkPosition || 'br',
          opacity: store.settings.watermarkOpacity || 0.85,
          sizePct: store.settings.watermarkSizePct || 3.2,
          color: store.settings.watermarkColor || '#eceef2',
          rotation: store.settings.watermarkRotation || 0
        });
      }

      var pngUrl = canvas.toDataURL('image/png');
      var pngBytes = CL.frameUtils.dataUrlToUint8(pngUrl);
      var baseName = (els.projectNameInput.value.trim() || doc.name.replace(/\.[^.]+$/, '') || 'project')
        .replace(/[^a-zA-Z0-9_-]+/g, '_');
      var stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      var filename = baseName + '_snapshot_' + stamp + '.png';

      var subfolder = store.settings.organizeByProject ? baseName : '';
      var saved = await adapter.saveFile(pngBytes, filename, 'image/png', store.settings.saveFolder, subfolder);
      if (saved && saved.ok) {
        showToast(
          'Saved HQ snapshot ' + filename + ' (' + canvas.width + '×' + canvas.height + ' • ' + CL.frameUtils.formatBytes(pngBytes.length) + ')',
          4200
        );
      } else if (saved && saved.cancelled) {
        showToast('Snapshot cancelled');
      }
    } catch (err) {
      showToast('Snapshot failed: ' + (err && err.message ? err.message : String(err)), 3500);
    } finally {
      els.captureSpinner.classList.add('hidden');
    }
  });

  els.btnClear.addEventListener('click', function () {
    stopPlayback();
    recorder.stop();
    store.clear();
    resetElapsedTimer();
    showToast('Session cleared');
  });

  els.scrubber.addEventListener('input', function () {
    stopPlayback();
    store.setCurrentFrame(parseInt(els.scrubber.value, 10) || 0);
  });

  // Tabs
  var tabs = document.querySelectorAll('.tab');
  for (var t = 0; t < tabs.length; t++) {
    tabs[t].addEventListener('click', function () {
      var target = this.getAttribute('data-tab');
      for (var i = 0; i < tabs.length; i++) {
        var active = tabs[i].getAttribute('data-tab') === target;
        tabs[i].classList.toggle('active', active);
        tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
      }
      var panels = document.querySelectorAll('.tab-panel');
      for (var p = 0; p < panels.length; p++) {
        panels[p].classList.toggle('active', panels[p].id === 'panel-' + target);
      }
    });
  }

  // Format Segmented Control
  var segBtns = els.formatSeg.querySelectorAll('.seg');
  for (var s = 0; s < segBtns.length; s++) {
    segBtns[s].addEventListener('click', function () {
      updateExportFormatUI(this.getAttribute('data-format'));
    });
  }

  els.fpsRange.addEventListener('input', function () {
    var fps = parseInt(this.value, 10) || 12;
    els.fpsVal.textContent = fps + ' fps';
    store.updateSettings({ defaultFps: fps });
    renderStats();
  });

  els.targetDurSelect.addEventListener('change', function () {
    var targetSec = parseInt(this.value, 10) || 0;
    store.updateSettings({ targetDurationSec: targetSec });
    renderStats();
  });

  els.holdRange.addEventListener('input', function () {
    var hold = parseFloat(this.value) || 0;
    els.holdVal.textContent = hold.toFixed(1) + 's';
    store.updateSettings({ holdLastFrameSec: hold });
    renderStats();
  });

  els.capResSelect.addEventListener('change', function () {
    store.updateSettings({ captureMaxDim: parseInt(this.value, 10) || 1280 });
  });

  els.capQualRange.addEventListener('input', function () {
    var q = parseInt(this.value, 10) || 82;
    els.capQualVal.textContent = q + '%';
    store.updateSettings({ captureQuality: q });
  });

  els.chkDedup.addEventListener('change', function () {
    store.updateSettings({ ignoreDuplicates: this.checked });
  });

  els.chkUndo.addEventListener('change', function () {
    store.updateSettings({ captureOnUndo: this.checked });
  });

  els.chkStepLabel.addEventListener('change', function () {
    store.updateSettings({ showStepLabel: this.checked });
    try { localStorage.setItem('chronolayer_step_label', this.checked ? '1' : '0'); } catch (_e) {}
    updateLiveStepLabel(store.currentFrameIndex);
  });

  els.sortModeSelect.addEventListener('change', function () {
    var mode = this.value || 'chrono';
    store.sortFrames(mode);
    try { localStorage.setItem('chronolayer_sort_mode', mode); } catch (_e) {}
    showToast('Frames sorted: ' + this.options[this.selectedIndex].text);
  });

  els.chkOrgProject.addEventListener('change', function () {
    store.updateSettings({ organizeByProject: this.checked });
    try { localStorage.setItem('chronolayer_org_project', this.checked ? '1' : '0'); } catch (_e) {}
  });

  els.themeModeSelect.addEventListener('change', function () {
    var mode = this.value || 'auto';
    applyTheme(mode);
    try { localStorage.setItem('lapseit_theme', mode); } catch (_e) {}
  });

  els.btnResetWatcher.addEventListener('click', async function () {
    await recorder.resetWatcher();
    showToast('Capture watcher reset — no frames lost');
  });

  function refreshFFmpegStatus(showToastMsg) {
    var ff = adapter.detectFFmpeg ? adapter.detectFFmpeg(els.ffmpegPath.value.trim()) : { available: false };
    els.infoFFmpeg.textContent = ff.available ? 'Detected' : 'Not installed (Optional)';
    els.infoFFmpeg.classList.toggle('ok', ff.available);
    els.btnInstallFFmpeg.textContent = ff.available ? 'FFmpeg Detected' : 'Install FFmpeg';
    els.btnInstallFFmpeg.disabled = ff.available;
    if (showToastMsg) {
      showToast(ff.available ? 'FFmpeg detected' : 'FFmpeg not found yet');
    }
    return ff;
  }

  els.btnCloseFFmpegModal.addEventListener('click', function () {
    els.ffmpegModal.classList.add('hidden');
  });

  function showFFmpegRestartPopup(msg) {
    if (msg) els.ffmpegModalDesc.textContent = msg;
    els.ffmpegModal.classList.remove('hidden');
  }

  els.btnRecheckFFmpeg.addEventListener('click', function () {
    var ff = refreshFFmpegStatus(true);
    if (ff && ff.available) {
      showFFmpegRestartPopup(
        'FFmpeg is detected and ready. If H.264 export does not appear immediately, restart Photoshop once.'
      );
    }
  });

  els.btnInstallFFmpeg.addEventListener('click', async function () {
    if (adapter && typeof adapter.installFFmpeg === 'function') {
      var res = await adapter.installFFmpeg();
      if (res && res.ok) {
        showFFmpegRestartPopup(
          'FFmpeg installation started via ' + res.method + '. Once the installer window finishes, restart Photoshop so H.264 MP4 encoding is enabled.'
        );
        return;
      }
      if (res && res.url) {
        openExternalUrl(res.url);
        showFFmpegRestartPopup(
          'Opened the FFmpeg download page. After installing FFmpeg and adding it to PATH, restart Photoshop to enable H.264 MP4 export.'
        );
        return;
      }
    }
    openExternalUrl('https://ffmpeg.org/download.html');
    showFFmpegRestartPopup(
      'Opened the FFmpeg download page. After installing FFmpeg, restart Photoshop to enable H.264 MP4 export.'
    );
  });

  els.btnResetSettings.addEventListener('click', function () {
    try {
      [
        'chronolayer_artist',
        'chronolayer_watermark',
        'chronolayer_wm_pos',
        'chronolayer_wm_opacity',
        'chronolayer_wm_size_pct',
        'chronolayer_wm_color',
        'chronolayer_wm_rot',
        'chronolayer_endplate',
        'chronolayer_ep_style',
        'chronolayer_step_label',
        'chronolayer_org_project',
        'chronolayer_sort_mode',
        'chronolayer_save_folder',
        'chronolayer_save_folder_set',
        'chronolayer_save_folder_token'
      ].forEach(function (k) {
        localStorage.removeItem(k);
      });
    } catch (_e) {}
    showToast('Preferences reset — reload panel to apply defaults', 3500);
  });

  var latestUpdateInfo = null;

  function parseSemver(v) {
    var clean = String(v || '').trim().replace(/^v/i, '');
    var parts = clean.split('-');
    var nums = (parts[0] || '0.0.0').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    return {
      major: nums[0] || 0,
      minor: nums[1] || 0,
      patch: nums[2] || 0,
      prerelease: parts[1] || ''
    };
  }

  function compareSemver(a, b) {
    var pa = parseSemver(a);
    var pb = parseSemver(b);
    if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
    if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
    if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
    if (pa.prerelease === pb.prerelease) return 0;
    if (!pa.prerelease) return 1; // release > prerelease
    if (!pb.prerelease) return -1;
    return pa.prerelease.localeCompare(pb.prerelease);
  }

  function pickReleaseAsset(release, runtimeName) {
    var assets = (release && release.assets) || [];
    var preferred = [];
    if (runtimeName === 'UXP') preferred = ['.ccx', 'uxp'];
    else if (runtimeName === 'CEP') preferred = ['.zxp', 'cep'];
    else preferred = ['uxp', 'cep'];

    for (var p = 0; p < preferred.length; p++) {
      var token = preferred[p];
      for (var i = 0; i < assets.length; i++) {
        var name = String(assets[i].name || '').toLowerCase();
        if (name.indexOf(token) !== -1 && assets[i].browser_download_url) {
          return assets[i];
        }
      }
    }
    return null;
  }

  function openExternalUrl(url) {
    if (!url) return;
    try {
      if (adapter && adapter.runtimeName === 'UXP' && adapter.uxp && adapter.uxp.shell && adapter.uxp.shell.openExternal) {
        adapter.uxp.shell.openExternal(url);
        return;
      }
      if (typeof root.cep !== 'undefined' && root.cep.util && root.cep.util.openURLInDefaultBrowser) {
        root.cep.util.openURLInDefaultBrowser(url);
        return;
      }
    } catch (_e) {}
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function checkForUpdates(silent) {
    if (!silent) {
      els.btnCheckUpdates.disabled = true;
      els.updateStatus.classList.remove('hidden');
      els.updateStatus.textContent = 'Checking GitHub releases…';
    }
    els.btnInstallUpdate.classList.add('hidden');
    latestUpdateInfo = null;

    var apiUrl = 'https://api.github.com/repos/' + APP_META.githubRepo + '/releases/latest';
    var repoReleasesUrl = 'https://github.com/' + APP_META.githubRepo + '/releases';

    try {
      var res = await fetch(apiUrl, {
        cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json' }
      });
      try { localStorage.setItem('lapseit_last_update_check', String(Date.now())); } catch (_e) {}

      if (res.status === 404) {
        if (!silent) {
          els.updateStatus.textContent = 'No published release yet (current v' + APP_META.version + ').';
        }
        return;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);

      var data = await res.json();
      var tag = data.tag_name || data.name || '';
      if (tag && compareSemver(tag, APP_META.version) > 0) {
        var asset = pickReleaseAsset(data, adapter.runtimeName);
        latestUpdateInfo = {
          version: tag,
          url: (asset && asset.browser_download_url) || data.html_url || repoReleasesUrl,
          assetName: asset ? asset.name : ''
        };
        els.updateStatus.classList.remove('hidden');
        els.updateStatus.textContent =
          'Update available: ' + tag + ' (installed v' + APP_META.version + ')' +
          (asset ? ' · ' + asset.name : '');
        els.btnInstallUpdate.classList.remove('hidden');
        if (silent) {
          showToast('LAPSE!T ' + tag + ' available — check About tab', 4500);
        }
      } else if (!silent) {
        els.updateStatus.textContent = 'Up to date (v' + APP_META.version + ').';
      }
    } catch (_err) {
      if (!silent) {
        els.updateStatus.textContent = 'Offline or unreachable — current v' + APP_META.version;
      }
    } finally {
      if (!silent) els.btnCheckUpdates.disabled = false;
    }
  }

  els.btnCheckUpdates.addEventListener('click', function () {
    checkForUpdates(false);
  });

  els.btnInstallUpdate.addEventListener('click', async function () {
    if (!latestUpdateInfo || !latestUpdateInfo.url) return;
    openExternalUrl(latestUpdateInfo.url);
    els.updateStatus.textContent =
      adapter.runtimeName === 'UXP'
        ? 'Opened ' + latestUpdateInfo.version + ' download — open the .ccx to install.'
        : 'Opened ' + latestUpdateInfo.version + ' download in browser.';
    showToast('Downloading LAPSE!T ' + latestUpdateInfo.version, 3500);
  });

  els.chkLoop.addEventListener('change', function () {
    store.updateSettings({ exportLoop: this.checked });
  });

  els.projectNameInput.addEventListener('input', function () {
    projectNameEdited = true;
    store.updateSettings({ projectName: this.value });
    updateLiveWatermark();
  });

  els.btnSyncProject.addEventListener('click', function () {
    projectNameEdited = false;
    var docName = store.document && store.document.name ? store.document.name : '';
    var derived = CL.frameUtils.projectNameFromFilename(docName);
    els.projectNameInput.value = derived;
    store.updateSettings({ projectName: derived });
    updateLiveWatermark();
    showToast('Project name synced from PSD');
  });

  els.artistNameInput.addEventListener('input', function () {
    store.updateSettings({ artistName: this.value });
    try { localStorage.setItem('chronolayer_artist', this.value); } catch (_e) {}
    updateLiveWatermark();
  });

  els.chkWatermark.addEventListener('change', function () {
    store.updateSettings({ watermarkEnabled: this.checked });
    try { localStorage.setItem('chronolayer_watermark', this.checked ? '1' : '0'); } catch (_e) {}
    updateLiveWatermark();
  });

  els.wmTextInput.addEventListener('input', function () {
    store.updateSettings({ watermarkText: this.value });
    updateLiveWatermark();
  });

  var posCells = els.wmPosGrid.querySelectorAll('.pos-cell');
  for (var pc = 0; pc < posCells.length; pc++) {
    posCells[pc].addEventListener('click', function () {
      var pos = this.getAttribute('data-pos') || 'br';
      syncPosGridUI(pos);
      store.updateSettings({ watermarkPosition: pos });
      try { localStorage.setItem('chronolayer_wm_pos', pos); } catch (_e) {}
      updateLiveWatermark();
    });
  }

  els.wmOpacityRange.addEventListener('input', function () {
    var op = parseInt(this.value, 10) || 85;
    els.wmOpacityVal.textContent = op + '%';
    store.updateSettings({ watermarkOpacity: op / 100 });
    try { localStorage.setItem('chronolayer_wm_opacity', String(op)); } catch (_e) {}
    updateLiveWatermark();
  });

  els.wmScaleRange.addEventListener('input', function () {
    var pct = parseFloat(this.value) || 3.2;
    store.updateSettings({ watermarkSizePct: pct });
    updateScaleLabel();
    try { localStorage.setItem('chronolayer_wm_size_pct', String(pct)); } catch (_e) {}
    updateLiveWatermark();
  });

  els.wmRotateRange.addEventListener('input', function () {
    var rot = parseInt(this.value, 10) || 0;
    els.wmRotateVal.textContent = rot + '°';
    store.updateSettings({ watermarkRotation: rot });
    try { localStorage.setItem('chronolayer_wm_rot', String(rot)); } catch (_e) {}
    updateLiveWatermark();
  });

  els.wmRotateRange.addEventListener('dblclick', function () {
    this.value = '0';
    els.wmRotateVal.textContent = '0°';
    store.updateSettings({ watermarkRotation: 0 });
    try { localStorage.setItem('chronolayer_wm_rot', '0'); } catch (_e) {}
    updateLiveWatermark();
  });

  els.wmColorInput.addEventListener('input', function () {
    var col = this.value || '#eceef2';
    syncColorSwatches(col);
    store.updateSettings({ watermarkColor: col });
    try { localStorage.setItem('chronolayer_wm_color', col); } catch (_e) {}
    updateLiveWatermark();
  });

  var swatchBtns = els.wmSwatches.querySelectorAll('.swatch');
  for (var sw = 0; sw < swatchBtns.length; sw++) {
    swatchBtns[sw].addEventListener('click', function () {
      var col = this.getAttribute('data-color') || '#eceef2';
      syncColorSwatches(col);
      store.updateSettings({ watermarkColor: col });
      try { localStorage.setItem('chronolayer_wm_color', col); } catch (_e) {}
      updateLiveWatermark();
    });
  }

  els.btnChangeFolder.addEventListener('click', chooseSaveFolder);

  els.btnModalPickFolder.addEventListener('click', async function () {
    await chooseSaveFolder();
    els.folderModal.classList.add('hidden');
  });

  els.btnModalSkipFolder.addEventListener('click', function () {
    try { localStorage.setItem('chronolayer_save_folder_set', '1'); } catch (_e) {}
    els.folderModal.classList.add('hidden');
  });

  els.chkEndPlate.addEventListener('change', function () {
    store.updateSettings({ endPlateEnabled: this.checked });
    els.endPlateDurField.classList.toggle('hidden', !this.checked);
    try { localStorage.setItem('chronolayer_endplate', this.checked ? '1' : '0'); } catch (_e) {}
    renderStats();
  });

  els.endPlateStyleSelect.addEventListener('change', function () {
    store.updateSettings({ endPlateStyle: this.value });
    try { localStorage.setItem('chronolayer_ep_style', this.value); } catch (_e) {}
  });

  els.endPlateDurRange.addEventListener('input', function () {
    var dur = parseFloat(this.value) || 2.5;
    els.endPlateDurVal.textContent = dur.toFixed(1) + 's';
    store.updateSettings({ endPlateDurationSec: dur });
    renderStats();
  });

  els.btnPreviewEndPlate.addEventListener('click', previewEndPlateAnimation);

  els.btnExport.addEventListener('click', runExport);

  // Boot
  async function init() {
    loadSavedPrefs();
    await adapter.init();
    els.infoRuntime.textContent = adapter.runtimeDetail;
    els.aboutVersion.textContent = APP_META.version;
    els.aboutAuthor.textContent = APP_META.author;

    var wc = CL.mp4Encoder.hasWebCodecs();
    els.infoWebCodecs.textContent = wc ? 'Available' : 'Fallback (Pure JS)';
    els.infoWebCodecs.classList.toggle('ok', wc);

    refreshFFmpegStatus(false);

    if (adapter.runtimeName === 'CEP') {
      els.ffmpegPathField.classList.remove('hidden');
    }

    var doc = await adapter.getActiveDocument();
    store.setDocument(doc);
    renderStats();

    // Restore active frames, elapsed timer, and recording state across panel collapses/reloads
    await restorePersistedSession();

    // Flush state before unload/visibility collapse so collapsing to an icon never drops data
    window.addEventListener('beforeunload', flushPersistNow);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) flushPersistNow();
    });

    // Register UXP panel lifecycle hooks for smooth dock/collapse persistence
    if (adapter && adapter.runtimeName === 'UXP' && adapter.uxp && adapter.uxp.entrypoints) {
      try {
        adapter.uxp.entrypoints.setup({
          panels: {
            lapseitPanel: {
              show: function () { renderElapsedTimer(); renderStats(); },
              hide: function () { flushPersistNow(); },
              destroy: function () { flushPersistNow(); }
            }
          }
        });
      } catch (_e) {}
    }

    // Restore UXP persistent folder token if available
    try {
      var token = localStorage.getItem('chronolayer_save_folder_token');
      if (token && typeof adapter.restoreSaveFolderToken === 'function') {
        await adapter.restoreSaveFolderToken(token);
      }
      // Show first-launch Save Folder prompt once
      if (!localStorage.getItem('chronolayer_save_folder_set')) {
        els.folderModal.classList.remove('hidden');
      }

      // Auto-check GitHub Releases once every 12 hours (silent in background)
      var lastCheck = parseInt(localStorage.getItem('lapseit_last_update_check') || '0', 10) || 0;
      if (Date.now() - lastCheck > APP_META.autoCheckIntervalMs) {
        setTimeout(function () { checkForUpdates(true); }, 2500);
      }
    } catch (_e) {}
  }

  init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
