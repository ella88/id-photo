/**
 * Smart client-side portrait framing engine.
 * 1. Tries browser-native FaceDetector API when available.
 * 2. Falls back to fast YCbCr skin-tone + foreground head-crown estimation on a downsampled canvas.
 * Maps detected head/face coordinates to exact biometric guidelines for the chosen ID preset.
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function rgbToYCbCr(r, g, b) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return { y, cb, cr };
}

/**
 * Sample average background color from the top corners of the downsampled image.
 */
function sampleCornerBackground(data, w, h) {
  const patch = Math.max(3, Math.floor(Math.min(w, h) * 0.06));
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;

  const sampleRegion = (x0, y0) => {
    for (let y = y0; y < Math.min(h, y0 + patch); y++) {
      for (let x = x0; x < Math.min(w, x0 + patch); x++) {
        const i = (y * w + x) * 4;
        rSum += data[i];
        gSum += data[i + 1];
        bSum += data[i + 2];
        count++;
      }
    }
  };

  sampleRegion(0, 0);
  sampleRegion(Math.max(0, w - patch), 0);

  if (count === 0) return { r: 245, g: 245, b: 245 };
  return { r: rSum / count, g: gSum / count, b: bSum / count };
}

/**
 * Fast heuristic head & face detector using YCbCr skin clusters and foreground crown scan.
 * Works across diverse skin tones and studio/home portrait backgrounds with zero external downloads.
 */
function heuristicDetectHead(img) {
  const maxDim = 160;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(24, Math.round(img.naturalWidth * scale));
  const h = Math.max(24, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const bg = sampleCornerBackground(data, w, h);

  // Build skin probability map and foreground mask in the upper 78% of the frame
  const skinMask = new Uint8Array(w * h);
  const fgMask = new Uint8Array(w * h);

  let skinSumX = 0;
  let skinSumY = 0;
  let skinWeight = 0;

  const yLimit = Math.floor(h * 0.78);
  for (let y = Math.floor(h * 0.04); y < yLimit; y++) {
    for (let x = Math.floor(w * 0.1); x < Math.floor(w * 0.9); x++) {
      const idx = y * w + x;
      const i = idx * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      const bgDist = Math.hypot(r - bg.r, g - bg.g, b - bg.b);
      if (bgDist > 26) {
        fgMask[idx] = 1;
      }

      const { y: lum, cb, cr } = rgbToYCbCr(r, g, b);
      // Broad inclusive YCbCr skin range covering light to deep skin tones
      const isSkin =
        lum > 38 &&
        lum < 245 &&
        cb >= 76 &&
        cb <= 128 &&
        cr >= 132 &&
        cr <= 178 &&
        r > b &&
        bgDist > 22;

      if (isSkin) {
        skinMask[idx] = 1;
        // Center-prior weight favors the portrait subject over side artifacts
        const cxDist = Math.abs(x / w - 0.5);
        const weight = Math.max(0.2, 1.15 - cxDist * 1.4);
        skinSumX += x * weight;
        skinSumY += y * weight;
        skinWeight += weight;
      }
    }
  }

  // Also scan foreground in upper portion in case lighting is unusual or monochrome
  if (skinWeight < w * h * 0.008) {
    // Fallback: locate upper foreground centroid
    let fgSumX = 0;
    let fgCount = 0;
    let topFgY = h;
    for (let y = Math.floor(h * 0.02); y < Math.floor(h * 0.65); y++) {
      let rowFg = 0;
      for (let x = Math.floor(w * 0.15); x < Math.floor(w * 0.85); x++) {
        if (fgMask[y * w + x]) {
          rowFg++;
          fgSumX += x;
          fgCount++;
        }
      }
      if (rowFg > w * 0.06 && topFgY === h) {
        topFgY = y;
      }
    }

    if (fgCount > w * h * 0.02 && topFgY < h * 0.5) {
      const faceCx = clamp(fgSumX / fgCount / w, 0.25, 0.75);
      const crownY = topFgY / h;
      const estHeadH = clamp(0.42, 0.25, 0.65);
      return {
        faceCx,
        crownY,
        chinY: clamp(crownY + estHeadH, crownY + 0.2, 0.92),
        confidence: 'medium',
        method: 'foreground',
      };
    }

    // Pure portrait-safe default fallback
    return {
      faceCx: 0.5,
      crownY: 0.12,
      chinY: 0.66,
      confidence: 'low',
      method: 'center-default',
    };
  }

  const faceCxPx = skinSumX / skinWeight;
  const faceCyPx = skinSumY / skinWeight;

  // Measure vertical extent of skin cluster around faceCxPx (within ±22% of width)
  const bandHalf = Math.max(4, Math.floor(w * 0.22));
  const xMin = Math.max(0, Math.floor(faceCxPx - bandHalf));
  const xMax = Math.min(w - 1, Math.ceil(faceCxPx + bandHalf));

  let skinTopY = faceCyPx;
  let skinBottomY = faceCyPx;

  // Walk upward from faceCyPx to find forehead top
  let emptyStreak = 0;
  for (let y = Math.floor(faceCyPx); y >= 0; y--) {
    let rowSkin = 0;
    for (let x = xMin; x <= xMax; x++) {
      if (skinMask[y * w + x]) rowSkin++;
    }
    if (rowSkin >= 2) {
      skinTopY = y;
      emptyStreak = 0;
    } else {
      emptyStreak++;
      if (emptyStreak >= Math.max(3, Math.floor(h * 0.04))) break;
    }
  }

  // Walk downward from faceCyPx to find chin (stop before neck narrows sharply or gap appears)
  let maxRowSkin = 1;
  for (let y = Math.floor(skinTopY); y <= Math.min(h - 1, Math.floor(faceCyPx + h * 0.22)); y++) {
    let rowSkin = 0;
    for (let x = xMin; x <= xMax; x++) {
      if (skinMask[y * w + x]) rowSkin++;
    }
    if (rowSkin > maxRowSkin) maxRowSkin = rowSkin;
  }

  emptyStreak = 0;
  for (let y = Math.floor(faceCyPx); y < yLimit; y++) {
    let rowSkin = 0;
    for (let x = xMin; x <= xMax; x++) {
      if (skinMask[y * w + x]) rowSkin++;
    }
    // Chin usually tapers to around 35-45% of cheek width; neck continues narrower below
    if (rowSkin >= Math.max(2, maxRowSkin * 0.38)) {
      skinBottomY = y;
      emptyStreak = 0;
    } else {
      emptyStreak++;
      if (emptyStreak >= Math.max(3, Math.floor(h * 0.035))) break;
    }
  }

  // Walk upward from skinTopY through foreground (hair) to find top of crown
  const hairBandHalf = Math.max(3, Math.floor(w * 0.14));
  const hxMin = Math.max(0, Math.floor(faceCxPx - hairBandHalf));
  const hxMax = Math.min(w - 1, Math.ceil(faceCxPx + hairBandHalf));
  let crownYPx = skinTopY;
  let hairEmpty = 0;

  for (let y = Math.floor(skinTopY); y >= 0; y--) {
    let rowFg = 0;
    for (let x = hxMin; x <= hxMax; x++) {
      if (fgMask[y * w + x]) rowFg++;
    }
    if (rowFg >= 2) {
      crownYPx = y;
      hairEmpty = 0;
    } else {
      hairEmpty++;
      if (hairEmpty >= Math.max(2, Math.floor(h * 0.025))) break;
    }
  }

  // Sanity guard: hair above forehead shouldn't exceed ~45% of face height
  const faceSkinH = Math.max(h * 0.12, skinBottomY - skinTopY);
  const maxHairRise = faceSkinH * 0.5;
  if (skinTopY - crownYPx > maxHairRise) {
    crownYPx = Math.max(0, skinTopY - faceSkinH * 0.3);
  }
  // If hair blended into background, add modest 18% forehead-to-crown estimate
  if (skinTopY - crownYPx < faceSkinH * 0.08) {
    crownYPx = Math.max(0, skinTopY - faceSkinH * 0.22);
  }

  const faceCx = clamp(faceCxPx / w, 0.18, 0.82);
  const crownY = clamp(crownYPx / h, 0.01, 0.65);
  const chinY = clamp(skinBottomY / h, crownY + 0.15, 0.92);

  return {
    faceCx,
    crownY,
    chinY,
    confidence: 'high',
    method: 'portrait-analysis',
  };
}

/**
 * Try hardware-accelerated browser FaceDetector if supported, else heuristic portrait analyzer.
 */
async function detectHeadRegion(img) {
  if (typeof window !== 'undefined' && 'FaceDetector' in window) {
    try {
      const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
      const faces = await detector.detect(img);
      if (faces && faces.length > 0) {
        const box = faces[0].boundingBox;
        const iw = img.naturalWidth;
        const ih = img.naturalHeight;
        const faceCx = clamp((box.x + box.width / 2) / iw, 0.15, 0.85);
        // FaceDetector bounding box covers eyes-to-chin tightly; expand upward ~24% for hair crown
        const crownY = clamp((box.y - box.height * 0.24) / ih, 0.01, 0.65);
        const chinY = clamp((box.y + box.height * 1.04) / ih, crownY + 0.15, 0.94);
        return {
          faceCx,
          crownY,
          chinY,
          confidence: 'high',
          method: 'face-detector',
        };
      }
    } catch {
      // Silently fall back to heuristic detector
    }
  }

  return heuristicDetectHead(img);
}

/**
 * Compute optimal normalized { zoom, offsetX, offsetY } so the portrait automatically fits
 * the target photo preset's biometric head-height and eye-level zone.
 */
export async function computeAutoFrame(img, preset) {
  const detection = await detectHeadRegion(img);
  const imgAspect = img.naturalWidth / img.naturalHeight;
  const targetAspect = preset.widthIn / preset.heightIn;

  // At zoom = 1 (cover mode):
  // drawnW / targetW = baseRatioW, drawnH / targetH = baseRatioH
  const baseRatioW = Math.max(1, imgAspect / targetAspect);
  const baseRatioH = Math.max(1, targetAspect / imgAspect);

  const headH = Math.max(0.14, detection.chinY - detection.crownY);
  const targetHeadRatio = (preset.headMinRatio + preset.headMaxRatio) / 2;

  // Desired crown Y from top of frame: place eyes nicely inside [eyeMinFromBottom, eyeMaxFromBottom]
  // Eyes sit ~44% down from crown to chin.
  const targetEyeFromTop = 1 - (preset.eyeMinFromBottom + preset.eyeMaxFromBottom) / 2;
  const idealCrownY = clamp(targetEyeFromTop - targetHeadRatio * 0.44, 0.08, 0.20);

  let zoom = targetHeadRatio / (headH * baseRatioH);
  zoom = clamp(zoom, 1.0, 2.35);

  const ratioW = baseRatioW * zoom;
  const ratioH = baseRatioH * zoom;

  let offsetX = -(detection.faceCx - 0.5) * ratioW;
  let offsetY = idealCrownY - 0.5 - (detection.crownY - 0.5) * ratioH;

  // Keep image covering the crop frame cleanly (avoid unintended empty gaps)
  const maxOffsetX = Math.max(0, (ratioW - 1) / 2);
  const maxOffsetY = Math.max(0, (ratioH - 1) / 2);

  offsetX = clamp(offsetX, -maxOffsetX, maxOffsetX);
  offsetY = clamp(offsetY, -maxOffsetY, maxOffsetY);

  return {
    zoom: Math.round(zoom * 100) / 100,
    offsetX,
    offsetY,
    rotation: 0,
    flipX: false,
    detection,
  };
}
