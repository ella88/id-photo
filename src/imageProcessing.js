/**
 * High-precision canvas image processing, print sheet compositor,
 * and DPI metadata encoder (JPEG JFIF APP0 + PNG pHYs) for lab-ready 300/600 DPI prints.
 */

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Apply non-destructive brightness, contrast, and optional background whitening.
 * Background whitening uses corner-sampled neutral wall matching so hair and skin tones stay intact.
 */
function applyStudioAdjustments(ctx, width, height, adjustments) {
  const { brightness = 0, contrast = 0, bgWhiten = 0 } = adjustments;
  if (brightness === 0 && contrast === 0 && bgWhiten === 0) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;

  // Sample average wall color from upper left & upper right edges if background whiten is enabled
  let bgR = 240;
  let bgG = 240;
  let bgB = 240;

  if (bgWhiten > 0) {
    const patch = Math.max(4, Math.floor(Math.min(width, height) * 0.05));
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let n = 0;

    const sample = (x0, y0) => {
      for (let y = y0; y < Math.min(height, y0 + patch); y++) {
        for (let x = x0; x < Math.min(width, x0 + patch); x++) {
          const idx = (y * width + x) * 4;
          rSum += d[idx];
          gSum += d[idx + 1];
          bSum += d[idx + 2];
          n++;
        }
      }
    };

    sample(0, 0);
    sample(Math.max(0, width - patch), 0);
    if (n > 0) {
      bgR = rSum / n;
      bgG = gSum / n;
      bgB = bSum / n;
    }
  }

  const brightOffset = brightness * 2.1;
  const contrastFactor = Math.pow((100 + contrast) / 100, 1.45);
  const whitenStrength = bgWhiten / 100;

  // Soft elliptical protection zone around center face area so skin highlights never bleach out
  const cx = width * 0.5;
  const cy = height * 0.48;
  const rx = width * 0.25;
  const ry = height * 0.34;

  for (let y = 0; y < height; y++) {
    const dy = (y - cy) / ry;
    const dy2 = dy * dy;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      let r = d[idx];
      let g = d[idx + 1];
      let b = d[idx + 2];

      if (whitenStrength > 0) {
        const dx = (x - cx) / rx;
        const ellipDist = Math.sqrt(dx * dx + dy2);

        // Only whiten pixels close to the sampled bright wall color and low saturation
        const distBg = Math.hypot(r - bgR, g - bgG, b - bgB);
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;

        // Avoid touching skin tones (warm Cr) or dark hair/clothes
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        const skinLike = cb >= 78 && cb <= 126 && cr >= 134 && cr <= 176 && sat > 0.12;

        if (!skinLike && lum > 145 && sat < 0.22 && distBg < 68) {
          const distFactor = Math.max(0, 1 - distBg / 68);
          const spatialFactor = ellipDist < 0.85 ? 0 : Math.min(1, (ellipDist - 0.85) / 0.55);
          const blend = Math.min(1, distFactor * distFactor * spatialFactor * whitenStrength * 1.15);
          r = r + (255 - r) * blend;
          g = g + (255 - g) * blend;
          b = b + (255 - b) * blend;
        }
      }

      if (brightness !== 0 || contrast !== 0) {
        r = (r - 128) * contrastFactor + 128 + brightOffset;
        g = (g - 128) * contrastFactor + 128 + brightOffset;
        b = (b - 128) * contrastFactor + 128 + brightOffset;
      }

      d[idx] = clampByte(r);
      d[idx + 1] = clampByte(g);
      d[idx + 2] = clampByte(b);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Apply brightness/contrast while keeping alpha untouched (for transparent foreground cutouts).
 */
function applyToneAdjustments(ctx, width, height, adjustments) {
  const { brightness = 0, contrast = 0 } = adjustments;
  if (brightness === 0 && contrast === 0) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  const brightOffset = brightness * 2.1;
  const contrastFactor = Math.pow((100 + contrast) / 100, 1.45);

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    d[i] = clampByte((d[i] - 128) * contrastFactor + 128 + brightOffset);
    d[i + 1] = clampByte((d[i + 1] - 128) * contrastFactor + 128 + brightOffset);
    d[i + 2] = clampByte((d[i + 2] - 128) * contrastFactor + 128 + brightOffset);
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Render the single cropped & adjusted ID photo onto a new canvas at exact target pixel dimensions.
 * When `bgConfig.studioBgColor` and `bgConfig.foregroundCutout` are provided, composites the
 * segmented subject cleanly onto the exact solid studio backdrop color (White, Blue, or Gray).
 */
export function renderSinglePhotoCanvas(
  img,
  crop,
  adjustments,
  targetWidthPx,
  targetHeightPx,
  bgConfig = null,
) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(targetWidthPx));
  canvas.height = Math.max(1, Math.round(targetHeightPx));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const useStudioBg = Boolean(bgConfig && bgConfig.studioBgColor && bgConfig.foregroundCutout);
  const src = useStudioBg ? bgConfig.foregroundCutout : img;
  const srcW = src.naturalWidth || src.width;
  const srcH = src.naturalHeight || src.height;

  const baseScale = Math.max(canvas.width / srcW, canvas.height / srcH);
  const scale = baseScale * crop.zoom;
  const drawCenterX = canvas.width / 2 + crop.offsetX * canvas.width;
  const drawCenterY = canvas.height / 2 + crop.offsetY * canvas.height;
  const drawnW = srcW * scale;
  const drawnH = srcH * scale;

  if (useStudioBg) {
    // Render subject on transparent layer first so brightness/contrast never tint the studio backdrop
    const subjectCanvas = document.createElement('canvas');
    subjectCanvas.width = canvas.width;
    subjectCanvas.height = canvas.height;
    const sCtx = subjectCanvas.getContext('2d', { willReadFrequently: true });
    sCtx.imageSmoothingEnabled = true;
    sCtx.imageSmoothingQuality = 'high';

    sCtx.save();
    sCtx.translate(drawCenterX, drawCenterY);
    if (crop.rotation) sCtx.rotate((crop.rotation * Math.PI) / 180);
    if (crop.flipX) sCtx.scale(-1, 1);
    sCtx.drawImage(src, -drawnW / 2, -drawnH / 2, drawnW, drawnH);
    sCtx.restore();

    applyToneAdjustments(sCtx, canvas.width, canvas.height, adjustments);

    // Composite cleanly over exact uniform studio backdrop color
    ctx.fillStyle = bgConfig.studioBgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(subjectCanvas, 0, 0);
    return canvas;
  }

  // Original background mode
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  ctx.translate(drawCenterX, drawCenterY);
  if (crop.rotation) {
    ctx.rotate((crop.rotation * Math.PI) / 180);
  }
  if (crop.flipX) {
    ctx.scale(-1, 1);
  }
  ctx.drawImage(img, -drawnW / 2, -drawnH / 2, drawnW, drawnH);
  ctx.restore();

  applyStudioAdjustments(ctx, canvas.width, canvas.height, adjustments);

  return canvas;
}

/**
 * Draw subtle print-lab cut guides on top of the tiled print sheet.
 */
function drawCutGuides(ctx, layout, guideStyle, sheetBg) {
  if (guideStyle === 'none' || layout.tiles.length === 0) return;

  const isDarkBg = sheetBg === 'gray';
  const lineColor = isDarkBg ? 'rgba(55, 65, 81, 0.55)' : 'rgba(120, 130, 145, 0.55)';
  const scaleFactor = Math.max(1, layout.dpi / 300);

  ctx.save();

  if (guideStyle === 'grid') {
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = Math.max(1, Math.round(1.2 * scaleFactor));
    ctx.setLineDash([Math.round(6 * scaleFactor), Math.round(6 * scaleFactor)]);

    for (const tile of layout.tiles) {
      ctx.strokeRect(
        tile.x + 0.5,
        tile.y + 0.5,
        tile.width - 1,
        tile.height - 1,
      );
    }
  } else if (guideStyle === 'corners') {
    const tick = Math.round(14 * scaleFactor);
    const lineW = Math.max(1, Math.round(1.4 * scaleFactor));
    ctx.lineWidth = lineW;

    for (const tile of layout.tiles) {
      const x1 = tile.x;
      const y1 = tile.y;
      const x2 = tile.x + tile.width;
      const y2 = tile.y + tile.height;

      // Subtle light outline + dark tick so marks remain visible on dark jackets & white backgrounds
      const drawCornerSet = (color, offset) => {
        ctx.strokeStyle = color;
        ctx.beginPath();
        // Top-left
        ctx.moveTo(x1 + offset, y1 + tick);
        ctx.lineTo(x1 + offset, y1 + offset);
        ctx.lineTo(x1 + tick, y1 + offset);
        // Top-right
        ctx.moveTo(x2 - tick, y1 + offset);
        ctx.lineTo(x2 - offset, y1 + offset);
        ctx.lineTo(x2 - offset, y1 + tick);
        // Bottom-right
        ctx.moveTo(x2 - offset, y2 - tick);
        ctx.lineTo(x2 - offset, y2 - offset);
        ctx.lineTo(x2 - tick, y2 - offset);
        // Bottom-left
        ctx.moveTo(x1 + tick, y2 - offset);
        ctx.lineTo(x1 + offset, y2 - offset);
        ctx.lineTo(x1 + offset, y2 - tick);
        ctx.stroke();
      };

      drawCornerSet('rgba(255, 255, 255, 0.65)', 1.5 * scaleFactor);
      drawCornerSet('rgba(75, 85, 99, 0.68)', 0.5 * scaleFactor);
    }

    // Subtle interior separator hairline when gap === 0 so scissors can track straight lines
    if (layout.gapPx === 0) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
      ctx.lineWidth = Math.max(1, Math.round(1 * scaleFactor));
      ctx.setLineDash([Math.round(4 * scaleFactor), Math.round(8 * scaleFactor)]);

      for (let c = 1; c < layout.cols; c++) {
        const x = layout.startXPx + c * layout.tileWidthPx;
        ctx.beginPath();
        ctx.moveTo(x, layout.startYPx);
        ctx.lineTo(x, layout.startYPx + layout.totalBlockHPx);
        ctx.stroke();
      }
      for (let r = 1; r < layout.rows; r++) {
        const y = layout.startYPx + r * layout.tileHeightPx;
        ctx.beginPath();
        ctx.moveTo(layout.startXPx, y);
        ctx.lineTo(layout.startXPx + layout.totalBlockWPx, y);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

/**
 * Render the complete printable photo sheet (e.g., 4x6 in @ 300 DPI = 1800x1200 px)
 * tiled with the maximum number of photos.
 */
export function renderPrintSheetCanvas(
  img,
  crop,
  adjustments,
  layout,
  sheetOptions,
  scalePreview = 1,
  bgConfig = null,
) {
  const effectiveScale = clampScale(scalePreview);
  const sheetW = Math.max(1, Math.round(layout.sheetWidthPx * effectiveScale));
  const sheetH = Math.max(1, Math.round(layout.sheetHeightPx * effectiveScale));

  const scaledLayout =
    effectiveScale === 1
      ? layout
      : {
          ...layout,
          dpi: layout.dpi * effectiveScale,
          sheetWidthPx: sheetW,
          sheetHeightPx: sheetH,
          photoWidthPx: Math.max(1, Math.round(layout.photoWidthPx * effectiveScale)),
          photoHeightPx: Math.max(1, Math.round(layout.photoHeightPx * effectiveScale)),
          tileWidthPx: Math.max(1, Math.round(layout.tileWidthPx * effectiveScale)),
          tileHeightPx: Math.max(1, Math.round(layout.tileHeightPx * effectiveScale)),
          gapPx: Math.round(layout.gapPx * effectiveScale),
          startXPx: Math.round(layout.startXPx * effectiveScale),
          startYPx: Math.round(layout.startYPx * effectiveScale),
          totalBlockWPx: Math.round(layout.totalBlockWPx * effectiveScale),
          totalBlockHPx: Math.round(layout.totalBlockHPx * effectiveScale),
          tiles: layout.tiles.map((t) => ({
            ...t,
            x: Math.round(t.x * effectiveScale),
            y: Math.round(t.y * effectiveScale),
            width: Math.max(1, Math.round(t.width * effectiveScale)),
            height: Math.max(1, Math.round(t.height * effectiveScale)),
          })),
        };

  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = sheetW;
  sheetCanvas.height = sheetH;
  const ctx = sheetCanvas.getContext('2d');

  // Fill sheet background (light neutral gray makes trimming white-background ID photos much easier)
  ctx.fillStyle = sheetOptions.sheetBg === 'gray' ? '#E4E7EC' : '#FFFFFF';
  ctx.fillRect(0, 0, sheetW, sheetH);

  if (img && scaledLayout.tiles.length > 0) {
    const singlePhoto = renderSinglePhotoCanvas(
      img,
      crop,
      adjustments,
      scaledLayout.photoWidthPx,
      scaledLayout.photoHeightPx,
      bgConfig,
    );

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    for (const tile of scaledLayout.tiles) {
      ctx.save();
      if (scaledLayout.tileRotated) {
        ctx.translate(tile.x + tile.width / 2, tile.y + tile.height / 2);
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(
          singlePhoto,
          -scaledLayout.photoWidthPx / 2,
          -scaledLayout.photoHeightPx / 2,
          scaledLayout.photoWidthPx,
          scaledLayout.photoHeightPx,
        );
      } else {
        ctx.drawImage(singlePhoto, tile.x, tile.y, tile.width, tile.height);
      }
      ctx.restore();
    }
  }

  drawCutGuides(ctx, scaledLayout, sheetOptions.cutGuides, sheetOptions.sheetBg);

  return sheetCanvas;
}

function clampScale(s) {
  return Math.min(1, Math.max(0.15, s));
}

/**
 * Patch or insert the JFIF APP0 DPI density header inside a JPEG Blob
 * so Walgreens / CVS kiosks and photo labs read the exact physical print size (e.g., 4x6 in @ 300 DPI).
 */
export async function setJpegDpi(blob, dpi) {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);

  // Verify JPEG SOI (FF D8)
  if (bytes.length < 20 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return blob;
  }

  const hi = (dpi >> 8) & 0xff;
  const lo = dpi & 0xff;

  // Check if JFIF APP0 segment is right at offset 2
  if (
    bytes[2] === 0xff &&
    bytes[3] === 0xe0 &&
    bytes[6] === 0x4a && // 'J'
    bytes[7] === 0x46 && // 'F'
    bytes[8] === 0x49 && // 'I'
    bytes[9] === 0x46 && // 'F'
    bytes[10] === 0x00
  ) {
    const out = new Uint8Array(bytes);
    out[13] = 1; // units = dots per inch
    out[14] = hi;
    out[15] = lo;
    out[16] = hi;
    out[17] = lo;
    return new Blob([out], { type: 'image/jpeg' });
  }

  // Otherwise insert a standard 18-byte JFIF APP0 segment after SOI
  const jfif = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01,
    0x01, // DPI units
    hi, lo,
    hi, lo,
    0x00, 0x00,
  ]);

  const out = new Uint8Array(bytes.length + jfif.length);
  out.set(bytes.subarray(0, 2), 0);
  out.set(jfif, 2);
  out.set(bytes.subarray(2), 2 + jfif.length);
  return new Blob([out], { type: 'image/jpeg' });
}

// CRC32 table for PNG chunk integrity
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Embed a PNG pHYs chunk with exact pixels-per-meter for 300/600 DPI physical dimensions.
 */
export async function setPngDpi(blob, dpi) {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);

  // Verify PNG signature (8 bytes) + IHDR chunk (25 bytes -> ends at offset 33)
  if (bytes.length < 33 || bytes[0] !== 0x89 || bytes[1] !== 0x50) {
    return blob;
  }

  const ppm = Math.round(dpi / 0.0254);
  const physChunk = new Uint8Array(21); // 4 len + 4 type + 9 data + 4 crc
  const view = new DataView(physChunk.buffer);
  view.setUint32(0, 9); // data length
  // "pHYs"
  physChunk[4] = 0x70;
  physChunk[5] = 0x48;
  physChunk[6] = 0x59;
  physChunk[7] = 0x73;
  view.setUint32(8, ppm);
  view.setUint32(12, ppm);
  physChunk[16] = 1; // unit = meter
  const crc = crc32(physChunk.subarray(4, 17));
  view.setUint32(17, crc);

  // Insert pHYs immediately after IHDR (offset 33)
  const out = new Uint8Array(bytes.length + physChunk.length);
  out.set(bytes.subarray(0, 33), 0);
  out.set(physChunk, 33);
  out.set(bytes.subarray(33), 33 + physChunk.length);
  return new Blob([out], { type: 'image/png' });
}

/**
 * Export canvas to a DPI-tagged Blob (JPEG or PNG).
 */
export async function exportCanvasWithDpi(canvas, format = 'jpeg', dpi = 300, quality = 0.96) {
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const rawBlob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode image'))),
      mime,
      format === 'png' ? undefined : quality,
    );
  });

  if (format === 'png') {
    return setPngDpi(rawBlob, dpi);
  }
  return setJpegDpi(rawBlob, dpi);
}
