# PrintSheet — US Visa & Passport 4×6 Photo Converter

A privacy-first, client-side web app that converts any uploaded portrait into a print-ready **4×6 inch** photo sheet tiled with the maximum number of exact-size visa, passport, or ID photos—ready to print at Walgreens, CVS, Walmart, or at home.

## Features

- **100% Local & Private**: All face/portrait framing, HEIC/HEIF decoding, AI background replacement, image editing, and sheet generation run directly in your browser. Photos are never uploaded to any server.
- **iPhone HEIC / HEIF Support**: Upload `.heic` and `.heif` portraits directly alongside JPG, PNG, and WebP—decoded locally in the browser.
- **One-Click Studio Backgrounds**: Instantly switch any portrait to **Pure White** (`#FFFFFF`), **Studio Blue** (`#2E7AC0`), or **Studio Light Gray** (`#DDE2E8`) using client-side MediaPipe Selfie Segmentation + edge-aware guided filtering.
- **Smart Auto-Framing & Biometric Guide**: Automatically centers and frames uploaded portraits to match official head-height and eye-line proportions, with interactive pan, zoom, straighten, flip, and lighting adjustments.
- **Maximum-Fit Print Sheet Tiling**: Automatically optimizes paper and tile orientation to pack the maximum number of photos onto standard print paper:
  - **US Visa / Passport (2×2 in)** on 4×6 in → **6 photos** (`1800 × 1200 px` @ 300 DPI)
  - **Schengen / EU / UK (35×45 mm)** on 4×6 in → **8 photos**
  - **China Visa (33×48 mm)** on 4×6 in → **9 photos**
  - **Canada Passport (50×70 mm)** on 4×6 in → **4 photos**
  - Supports 10 country presets, **Custom Size** (`in` / `mm`), and 6 paper sizes (`4×6 in`, `5×7 in`, `3.5×5 in`, `4×4 in`, `US Letter`, `A4`).
- **Print-Lab Metadata (300 / 600 DPI)**: Embeds exact JFIF `APP0` (JPEG) and `pHYs` (PNG) DPI headers so retail kiosks read exact physical dimensions, plus single digital photo export (e.g., `600×600 px` for DS-160).

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
npm run preview
```
