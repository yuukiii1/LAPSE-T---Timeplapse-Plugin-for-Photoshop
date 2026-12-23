<div align="center">

```
┌──────────────────────────────────────────────────────────┐
│  [◉]  LAPSE!T                            [CONFIDENTIAL]  │
│  ──────────────────────────────────────────────────────  │
│  SMART ACTION-TRIGGERED TIMELAPSE PLUGIN FOR PHOTOSHOP   │
└──────────────────────────────────────────────────────────┘
```

**Version `1.0.0-beta.1` · Built by [Dheeman Shrivastav](https://dheemanportafolio.vercel.app/)**

![Version](https://img.shields.io/badge/version-1.0.0--beta.1-d45d2a?style=flat-square&labelColor=0a0a0a)
![Photoshop](https://img.shields.io/badge/Photoshop-CC%202014%20%E2%86%92%20Latest-0a0a0a?style=flat-square&labelColor=f2f2f2&color=0a0a0a)
![Targets](https://img.shields.io/badge/targets-UXP%20%2B%20CEP%20%2B%20Preview-d45d2a?style=flat-square&labelColor=0a0a0a)
![Dependencies](https://img.shields.io/badge/runtime%20deps-ZERO-0a0a0a?style=flat-square&labelColor=f2f2f2&color=0a0a0a)
![License](https://img.shields.io/badge/license-MIT-0a0a0a?style=flat-square&labelColor=f2f2f2&color=0a0a0a)

</div>

---

## `01` · Overview

**LAPSE!T** is a dual-target Adobe Photoshop timelapse plugin styled like a **classified archive dossier** — crisp `#ffffff` paper, `#0a0a0a` ink, `#d45d2a` terracotta stamp accents, and bundled **Merchant Copy** pixel-typewriter typography.

It listens strictly for **real document edits and history changes**, never bloats your timeline during idle time, never touches your undo stack, and exports real **MP4**, **GIF89a**, and **full-resolution PNG snapshots** with **zero external runtime dependencies**.

---

## `02` · Compatibility Matrix

> Adobe replaced CEP with UXP in Photoshop 2021, so no single bundle runs natively on every version. **LAPSE!T** compiles both targets from one shared UI and core engine.

| Photoshop Version | Target | Adapter | Packaging |
| --- | --- | --- | --- |
| **2021 (v22.0) → Latest** | `dist/uxp/` | **UXP** (`imaging.getPixels` on 23.4+ · duplicate/flatten fallback on 22–23.3) | `.ccx` / UXP Dev Tool |
| **CC 2014 (v15.0) → 2024+** | `dist/cep/` | **CEP** (ExtendScript `host.jsx` + Node.js + optional FFmpeg) | `.zxp` / installer script |
| **Any Browser (No PS)** | `dist/preview/` | **Interactive Simulator** (test capture, scrubbing, GIF & MP4 exports) | Static HTML/JS |

---

## `03` · Features

- **Smart Action / History Capture Only** — records snapshots strictly when your document changes; coalesces rapid strokes and skips idle time automatically.
- **Non-Destructive & De-Duplicated** — never modifies layers, dirty flags, or undo history. Fast FNV-1a hashing skips identical consecutive frames.
- **Live Elapsed Project Timer** — tracks total active working time (`HH:MM:SS`) right in the header; pauses and resets cleanly with the session.
- **Hybrid MP4 Export (Zero Setup)**
  1. **FFmpeg H.264** (`yuv420p`, `+faststart`) — auto-detected in CEP when installed.
  2. **WebCodecs H.264 + Pure-JS ISO BMFF Muxer** — hardware-accelerated H.264 when supported.
  3. **Pure-JS MJPEG-in-MP4** — guaranteed fallback with zero external binaries.
- **Built-in GIF89a Encoder** — pure-JS median-cut 256-color quantization, optional Floyd-Steinberg dithering, LZW compression, and infinite looping.
- **Full-Resolution PNG Snapshot** — one-click lossless export of the entire active project (with watermark composited if enabled).
- **Borderless Watermark Tab** — 9-point position grid, opacity (`10%–100%`), proportional size (up to **`200px`**), rotation (`-90°` to `+90°`), color picker + preset swatches, and live stage preview.
- **Animated End Plate Tab** — **Procreate Slide** (staggered title glide → terracotta rule wipe → artist name), **Cinema Fade**, and **Minimal Static** styles with live **Preview Animation** button.
- **Auto PSD Naming & Folder Filing** — pulls **Project Name** straight from the active `.psd` filename, prompts for a default **Save Folder** on first launch, and optionally organizes exports into `<SaveFolder>/<ProjectName>/`.
- **Optional Step Label** — toggleable `#4  Brush Tool`-style bottom-right stamp (off by default).
- **Settings & About Tabs** — frame sorting (`Chronological`, `Reverse`, `By Action Name`), cache controls, reset preferences, live **Photoshop version**, encoder status, and update checker.

---

## `04` · Palette & Typography

```
--bg            #ffffff   Paper
--watermark     #f2f2f2   Secondary surface
--ink           #0a0a0a   Primary ink & rules
--muted         #4a4a4a   Secondary ink
--accent        #d45d2a   Stamp / REC / active state
--accent-hover  #c14f1f   Pressed accent
```

Bundled fonts in `src/ui/fonts/`:
- `Merchant_Copy.ttf` — body copy, inputs, and controls
- `Merchant_Copy_Wide.ttf` — headers, labels, and dossier tabs
- `Merchant_Copy_Doublesize.ttf` — **LAPSE!T** display mark, counters, and end plate title

---

## `05` · Quick Start

No `npm install` needed — **LAPSE!T** has zero external runtime dependencies.

```bash
# Build dist/uxp, dist/cep, and dist/preview (including generated PNG icons)
npm run build

# Verify SessionStore, sorting, GIF89a, ISO BMFF MP4 muxer, and dist artifacts
npm run verify

# Launch local interactive browser preview at http://127.0.0.1:4173
npm run dev

# Build, verify, and package beta .zip archives into release/
npm run beta
```

---

## `06` · Installing in Photoshop

### Option A · Photoshop 2021 (v22.0+) — UXP
1. Open **Adobe UXP Developer Tool**.
2. Click **Add Plugin…** and select `dist/uxp/manifest.json`.
3. Click **Load** — open **Plugins → LAPSE!T** inside Photoshop.
4. *(For one-click distribution)* Click **Package** in UXP Developer Tool to export a **`.ccx`**.

### Option B · Photoshop CC 2014–2024+ — CEP
- **Windows (PowerShell):**
  ```powershell
  .\scripts\install-cep.ps1
  ```
- **macOS:**
  ```bash
  bash scripts/install-cep.sh
  ```
Restart Photoshop and open **Window → Extensions (legacy) → LAPSE!T**.

### Option C · Signed `.zxp` Package (CEP)
1. Download `ZXPSignCmd` from Adobe's official repo:
   https://github.com/Adobe-CEP/CEP-Resources/tree/master/ZXPSignCMD
2. Place `ZXPSignCmd.exe` at `scripts/bin/ZXPSignCmd.exe` (or add it to `PATH`).
3. Run:
   ```bash
   npm run zxp
   ```
This generates a self-signed certificate (override via `ZXP_CERT_PATH` / `ZXP_CERT_PASS`), signs `dist/cep/` into `release/LAPSEIT-v1.0.0-beta.1.zxp`, and verifies the signature.

---

## `07` · Architecture

```
LAPSE!T/
├── src/
│   ├── ui/                  # Shared dossier UI + Merchant Copy fonts
│   ├── core/
│   │   ├── store.js         # Session state, dedupe, sorting, stats
│   │   ├── recorder.js      # Smart action/history capture controller
│   │   └── encoders/        # Pure-JS GIF89a, ISO BMFF MP4 muxer, FFmpeg/WebCodecs router
│   └── adapters/            # UXP (PS 2021+), CEP (CC 2014+), and Browser Mock adapters
├── platforms/
│   ├── uxp/manifest.json    # UXP v5 manifest (PS >= 22.0.0)
│   └── cep/                 # CSXS manifest, .debug, ExtendScript host.jsx
├── scripts/                 # build, verify-encoders, serve, package-beta, build-zxp, installers
└── release/                 # Packaged beta zip archives (UXP, CEP, Preview)
```

---

## `08` · Author & License

Designed & engineered by **Dheeman Shrivastav** · [Portfolio](https://dheemanportafolio.vercel.app/)
Released under the **MIT License**.
