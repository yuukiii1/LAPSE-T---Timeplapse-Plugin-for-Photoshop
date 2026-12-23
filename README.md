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
![Targets](https://img.shields.io/badge/targets-UXP%20%2B%20CEP-d45d2a?style=flat-square&labelColor=0a0a0a)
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

| Photoshop Version | Download | Adapter | Packaging |
| --- | --- | --- | --- |
| **2021 (v22.0) → Latest** | `LAPSEIT-v1.0.0-beta.1-UXP.zip` | **UXP** (`imaging.getPixels` on 23.4+ · duplicate/flatten fallback on 22–23.3) | `.ccx` / UXP Dev Tool |
| **CC 2014 (v15.0) → 2024+** | `LAPSEIT-v1.0.0-beta.1-CEP.zip` | **CEP** (ExtendScript `host.jsx` + Node.js + optional FFmpeg) | `.zxp` / installer script |

---

## `03` · Installation Steps

Download the latest release from **[GitHub Releases](https://github.com/yuukiii1/LAPSE-T---Timeplapse-Plugin-for-Photoshop/releases)**.

### Option A · Photoshop 2021 (v22.0) and Newer (UXP)
1. Download and unzip **`LAPSEIT-v1.0.0-beta.1-UXP.zip`**.
2. Open **Adobe UXP Developer Tool** *(available from Creative Cloud Desktop)*.
3. Click **Add Plugin…** and select the extracted **`manifest.json`**.
4. Click **Load** *(make sure Photoshop is open)*.
5. Inside Photoshop, open **Plugins → LAPSE!T**.
6. *(Optional — create a one-click `.ccx` installer)*: In UXP Developer Tool, click **`•••` → Package** to export a shareable `.ccx` file.

### Option B · Photoshop CC 2014–2024+ (CEP — Installer Script)
1. Download and unzip **`LAPSEIT-v1.0.0-beta.1-CEP.zip`**.
2. Run the included installer script:
   - **Windows (PowerShell):**
     ```powershell
     .\install-cep.ps1
     ```
   - **macOS (Terminal):**
     ```bash
     bash install-cep.sh
     ```
   *(This enables `PlayerDebugMode` for unsigned local panels and copies `LAPSEIT` into Adobe's CEP `extensions` folder.)*
3. **Restart Photoshop**.
4. Open **Window → Extensions (legacy) → LAPSE!T**.

### Option C · Manual Copy-Paste Install (No Scripts)

#### CEP (Photoshop CC 2014–2024+)
1. Unzip **`LAPSEIT-v1.0.0-beta.1-CEP.zip`**.
2. Copy the **`LAPSEIT`** folder into your Adobe CEP `extensions` folder *(create the folders if they don't exist)*:
   - **Windows (Current User):**
     ```
     C:\Users\<YourUsername>\AppData\Roaming\Adobe\CEP\extensions\LAPSEIT
     ```
     *(Tip: press `Win + R`, paste `%APPDATA%\Adobe\CEP\extensions`, press Enter.)*
   - **Windows (All Users):**
     ```
     C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\LAPSEIT
     ```
   - **macOS (Current User):**
     ```
     ~/Library/Application Support/Adobe/CEP/extensions/LAPSEIT
     ```
     *(Tip: in Finder press `Cmd + Shift + G` and paste that path.)*
   - **macOS (All Users):**
     ```
     /Library/Application Support/Adobe/CEP/extensions/LAPSEIT
     ```
3. Enable unsigned extensions once (`PlayerDebugMode`):
   - **Windows (PowerShell):**
     ```powershell
     5..12 | ForEach-Object { reg add "HKCU\Software\Adobe\CSXS.$_" /v PlayerDebugMode /t REG_SZ /d 1 /f }
     ```
   - **macOS (Terminal):**
     ```bash
     for v in 5 6 7 8 9 10 11 12; do defaults write com.adobe.CSXS.$v PlayerDebugMode 1; done
     ```
4. **Restart Photoshop** → **Window → Extensions (legacy) → LAPSE!T**.

#### UXP (Photoshop 2021 v22.0+)
1. Unzip **`LAPSEIT-v1.0.0-beta.1-UXP.zip`** and rename the folder to **`LAPSEIT`**.
2. Copy the **`LAPSEIT`** folder into Photoshop's **`Plug-ins`** folder:
   - **Windows:**
     ```
     C:\Program Files\Adobe\Adobe Photoshop <Year>\Plug-ins\LAPSEIT
     ```
   - **macOS:**
     ```
     /Applications/Adobe Photoshop <Year>/Plug-ins/LAPSEIT
     ```
3. **Restart Photoshop** → **Plugins → LAPSE!T**.
   *(If Photoshop doesn't load the unsigned folder directly on your version, use **Option A** with Adobe UXP Developer Tool or package it as a `.ccx`.)*

### Option D · Signed `.zxp` Package (CEP)
1. Download `ZXPSignCmd` from Adobe's official repo:
   https://github.com/Adobe-CEP/CEP-Resources/tree/master/ZXPSignCMD
2. Place `ZXPSignCmd.exe` at `scripts/bin/ZXPSignCmd.exe` *(or add it to `PATH`)*.
3. Run `npm run zxp` to generate and verify **`release/LAPSEIT-v1.0.0-beta.1.zxp`**.
4. Anyone can install the `.zxp` using [Anastasiy's Extension Manager](https://install.anastasiy.com/) or [ZXP/UXP Installer](https://aescripts.com/learn/zxp-installer/).

> **Optional FFmpeg (CEP):** For studio-grade `libx264` MP4 encoding in CEP, install `ffmpeg` and add it to your system `PATH` (or set a custom path in **Settings**). Without FFmpeg, **LAPSE!T** automatically uses WebCodecs H.264 or its built-in pure-JS MP4 encoder.

---

## `04` · Features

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
- **Settings & About Tabs** — frame sorting (`Chronological`, `Reverse`, `By Action Name`), cache controls, reset preferences, live **Photoshop version**, encoder status, and **automatic GitHub Releases update checker**.

---

## `05` · Palette & Typography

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

## `06` · Build from Source

No `npm install` needed — **LAPSE!T** has zero external runtime dependencies.

```bash
npm run build     # Build dist/uxp and dist/cep (with generated PNG icons & fonts)
npm run verify    # Verify SessionStore, sorting, GIF89a, ISO BMFF MP4 muxer & artifacts
npm run beta      # Build, verify, and package UXP + CEP zips into release/
npm run zxp       # Build, verify, and sign CEP .zxp (requires Adobe ZXPSignCmd)
```

---

## `07` · Auto-Updates

**LAPSE!T** checks **[GitHub Releases](https://github.com/yuukiii1/LAPSE-T---Timeplapse-Plugin-for-Photoshop/releases)** automatically once every 12 hours (or manually via **About → Check for Updates**). When a newer version tag is found, clicking **Install** downloads the matching UXP (`.ccx` / zip) or CEP (`.zxp` / zip) asset.

---

## `08` · Author & License

Designed & engineered by **Dheeman Shrivastav** · [Portfolio](https://dheemanportafolio.vercel.app/)
Released under the **MIT License**.
