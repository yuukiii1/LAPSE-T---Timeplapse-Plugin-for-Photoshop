# ChronoLayer — Photoshop Smart Timelapse Studio

A dual-target Adobe Photoshop timelapse plugin engineered for **all modern & legacy CC versions** with **Smart Action/History capture**, a **premium dark studio UI**, and **hybrid GIF + MP4 export** (zero required external setup).

---

## Compatibility Matrix

| Photoshop Version | Target Build | Adapter |
| --- | --- | --- |
| **Photoshop 2021 (v22.0) → Latest** | `dist/uxp/` | **UXP** (`imaging.getPixels` on 23.4+ / duplicate-flatten fallback on 22–23.3) |
| **Photoshop CC 2014 (v15.0) → CC 2024+** | `dist/cep/` | **CEP** (ExtendScript `host.jsx` + Node.js bridge + optional FFmpeg) |
| **Any Browser (Testing)** | `dist/preview/` | **Interactive Simulator** (test capture, scrubbing, GIF & MP4 exports without PS) |

> **Why dual-target?** Adobe replaced CEP with UXP in Photoshop 2021, so no single bundle runs natively on every version. ChronoLayer compiles both from the **exact same UI and core engine** into `dist/uxp/` and `dist/cep/`.

---

## Features

- **Smart Action / History Capture Only** — listens for document edits & history state changes; idle time never bloats your timelapse.
- **Non-Destructive Snapshots** — never alters your layers, dirty flag, or undo stack.
- **De-duplication** — skips identical consecutive frames automatically.
- **Premium Docked Studio UI** — preview stage, scrubber, filmstrip timeline with per-frame delete, live stats strip, transport controls, and tabbed Export/Capture/Info drawer.
- **Hybrid MP4 Export** (zero setup):
  1. **FFmpeg H.264 (`yuv420p`, `+faststart`)** — auto-detected in CEP if FFmpeg is installed.
  2. **WebCodecs H.264 + Pure-JS ISO BMFF Muxer** — hardware-accelerated H.264 when available.
  3. **Pure-JS MJPEG-in-MP4** — guaranteed fallback with zero external dependencies.
- **Built-in GIF89a Export** — pure-JS median-cut 256-color quantization, optional Floyd-Steinberg dithering, LZW compression, and infinite looping.

---

## Build & Verify

No `npm install` required — ChronoLayer uses zero external runtime dependencies.

```bash
npm run build      # Builds dist/uxp, dist/cep, and dist/preview (including PNG icons)
npm run verify     # Runs automated verification on Store, GIF89a, MP4 Muxer & artifacts
npm run dev        # Starts local browser preview at http://127.0.0.1:4173
```

---

## Installing in Photoshop

### Option A — Photoshop 2021 (v22.0) and Newer (UXP)
1. Open **Adobe UXP Developer Tool**.
2. Click **Add Plugin…** and select `dist/uxp/manifest.json`.
3. Click **Load** — ChronoLayer appears inside Photoshop under **Plugins → ChronoLayer**.
4. *(Optional)* Use **Package** in UXP Developer Tool to build a `.ccx` installer.

### Option B — Photoshop CC 2014–2024+ (CEP)
- **Windows (PowerShell):**
  ```powershell
  .\scripts\install-cep.ps1
  ```
- **macOS:**
  ```bash
  bash scripts/install-cep.sh
  ```
Restart Photoshop and open **Window → Extensions (legacy) → ChronoLayer Timelapse**.

*(Optional for studio-grade H.264 in CEP)*: Install `ffmpeg` and add it to your system `PATH` (or set a custom path in the **Capture** tab).
