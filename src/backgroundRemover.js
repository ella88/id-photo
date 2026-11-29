/**
 * Client-side studio portrait background removal & replacement engine.
 *
 * Primary: MediaPipe ImageSegmenter (selfie_segmenter.tflite, ~244 KB) running locally in WASM/WebGL
 *          + Fast Guided Filter edge alignment + boundary color-spill decontamination.
 * Fallback: Border-seeded connected-component studio matte + Guided Filter (works 100% offline / CSP-strict).
 */

import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

export const STUDIO_BACKGROUNDS = {
  original: { id: 'original', label: 'Original', color: null },
  white: { id: 'white', label: 'White', color: '#FFFFFF' },
  blue: { id: 'blue', label: 'Blue', color: '#2E7AC0' },
  gray: { id: 'gray', label: 'Gray', color: '#DDE2E8' },
};

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';

let segmenterPromise = null;

async function getMediaPipeSegmenter() {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
      const modelUrl = `${import.meta.env.BASE_URL}models/selfie_segmenter.tflite`;
      return ImageSegmenter.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelUrl,
          delegate: 'GPU',
        },
        runningMode: 'IMAGE',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      }).catch(async () => {
        // Retry with CPU delegate if WebGL/GPU delegate is unavailable
        return ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: modelUrl,
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
      });
    })();
  }
  return segmenterPromise;
}

/**
 * Fast O(N) separable box filter on a Float32Array (width x height).
 */
function boxFilter(src, w, h, r) {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const invSpan = (count) => 1 / Math.max(1, count);

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    let count = 0;
    for (let x = 0; x <= Math.min(r, w - 1); x++) {
      sum += src[row + x];
      count++;
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum * invSpan(count);
      const addX = x + r + 1;
      const remX = x - r;
      if (addX < w) {
        sum += src[row + addX];
        count++;
      }
      if (remX >= 0) {
        sum -= src[row + remX];
        count--;
      }
    }
  }

  // Vertical pass
  for (let x = 0; x < w; x++) {
    let sum = 0;
    let count = 0;
    for (let y = 0; y <= Math.min(r, h - 1); y++) {
      sum += tmp[y * w + x];
      count++;
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * invSpan(count);
      const addY = y + r + 1;
      const remY = y - r;
      if (addY < h) {
        sum += tmp[addY * w + x];
        count++;
      }
      if (remY >= 0) {
        sum -= tmp[remY * w + x];
        count--;
      }
    }
  }

  return dst;
}

/**
 * Guided Image Filter (He et al.) aligning a coarse alpha mask `p` to high-res luminance guide `I`.
 */
function guidedFilter(guide, p, w, h, radius = 6, eps = 0.0025) {
  const n = w * h;
  const meanI = boxFilter(guide, w, h, radius);
  const meanP = boxFilter(p, w, h, radius);

  const II = new Float32Array(n);
  const IP = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    II[i] = guide[i] * guide[i];
    IP[i] = guide[i] * p[i];
  }

  const corrI = boxFilter(II, w, h, radius);
  const corrIP = boxFilter(IP, w, h, radius);

  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const varI = Math.max(0, corrI[i] - meanI[i] * meanI[i]);
    const covIP = corrIP[i] - meanI[i] * meanP[i];
    a[i] = covIP / (varI + eps);
    b[i] = meanP[i] - a[i] * meanI[i];
  }

  const meanA = boxFilter(a, w, h, radius);
  const meanB = boxFilter(b, w, h, radius);

  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = meanA[i] * guide[i] + meanB[i];
    out[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  return out;
}

/**
 * Smoothstep curve for clean opaque foreground + clean transparent background + 1-2px antialiased edges.
 */
function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Bilinearly resize a Float32Array mask from (sw x sh) to (dw x dh).
 */
function resizeMaskBilinear(src, sw, sh, dw, dh) {
  const dst = new Float32Array(dw * dh);
  const xRatio = sw / dw;
  const yRatio = sh / dh;

  for (let y = 0; y < dh; y++) {
    const sy = (y + 0.5) * yRatio - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(sh - 1, y0 + 1));
    const fy = Math.max(0, Math.min(1, sy - y0));

    for (let x = 0; x < dw; x++) {
      const sx = (x + 0.5) * xRatio - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(sw - 1, x0 + 1));
      const fx = Math.max(0, Math.min(1, sx - x0));

      const v00 = src[y0 * sw + x0];
      const v10 = src[y0 * sw + x1];
      const v01 = src[y1 * sw + x0];
      const v11 = src[y1 * sw + x1];

      const top = v00 + (v10 - v00) * fx;
      const bot = v01 + (v11 - v01) * fx;
      dst[y * dw + x] = top + (bot - top) * fy;
    }
  }
  return dst;
}

/**
 * Run MediaPipe Selfie Segmenter and return a Float32Array foreground probability mask (0=bg, 1=person).
 */
async function runMediaPipeMask(workCanvas) {
  const segmenter = await getMediaPipeSegmenter();
  const result = segmenter.segment(workCanvas);
  const masks = result.confidenceMasks;
  if (!masks || masks.length === 0) {
    result.close();
    throw new Error('No confidence masks returned');
  }

  // Pick foreground mask: if 2 masks exist, index 1 is person; if 1 mask, verify polarity via corners vs center
  let maskObj = masks.length >= 2 ? masks[1] : masks[0];
  const mw = maskObj.width;
  const mh = maskObj.height;
  const raw = new Float32Array(maskObj.getAsFloat32Array());
  result.close();

  // Verify polarity: center of portrait should have higher foreground probability than top corners
  const cornerAvg =
    (raw[0] + raw[mw - 1] + raw[Math.floor(mh * 0.1) * mw] + raw[Math.floor(mh * 0.1) * mw + mw - 1]) / 4;
  const centerIdx = Math.floor(mh * 0.52) * mw + Math.floor(mw * 0.5);
  const centerVal = raw[centerIdx];

  if (cornerAvg > centerVal + 0.15) {
    for (let i = 0; i < raw.length; i++) {
      raw[i] = 1 - raw[i];
    }
  }

  return { data: raw, width: mw, height: mh };
}

/**
 * Pure-JS fallback: border-seeded connected-component background segmentation.
 * Works cleanly offline or in CSP-restricted sandboxes on typical portrait walls.
 */
function runFallbackBorderMask(imgData, w, h) {
  const d = imgData.data;
  const n = w * h;

  // Sample average wall color along top & upper side borders
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let count = 0;

  const sampleBorder = (x, y) => {
    const idx = (y * w + x) * 4;
    bgR += d[idx];
    bgG += d[idx + 1];
    bgB += d[idx + 2];
    count++;
  };

  for (let x = 0; x < w; x += 2) sampleBorder(x, 0);
  for (let y = 0; y < Math.floor(h * 0.55); y += 2) {
    sampleBorder(0, y);
    sampleBorder(w - 1, y);
  }
  bgR /= Math.max(1, count);
  bgG /= Math.max(1, count);
  bgB /= Math.max(1, count);

  const visited = new Uint8Array(n);
  const mask = new Float32Array(n).fill(1); // 1 = foreground, 0 = background
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const isBgLike = (idx) => {
    const i = idx * 4;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
    return dist < 54;
  };

  const enqueue = (x, y) => {
    const idx = y * w + x;
    if (!visited[idx] && isBgLike(idx)) {
      visited[idx] = 1;
      mask[idx] = 0;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) enqueue(x, 0);
  for (let y = 0; y < h; y++) {
    enqueue(0, y);
    enqueue(w - 1, y);
  }

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur - cx) / w;
    const ci = cur * 4;
    const cr = d[ci];
    const cg = d[ci + 1];
    const cb = d[ci + 2];

    const neighbors = [
      cx > 0 ? cur - 1 : -1,
      cx < w - 1 ? cur + 1 : -1,
      cy > 0 ? cur - w : -1,
      cy < h - 1 ? cur + w : -1,
    ];

    for (let k = 0; k < 4; k++) {
      const nb = neighbors[k];
      if (nb < 0 || visited[nb]) continue;
      const ni = nb * 4;
      const nr = d[ni];
      const ng = d[ni + 1];
      const nbVal = d[ni + 2];

      const distGlobal = Math.hypot(nr - bgR, ng - bgG, nbVal - bgB);
      const distLocal = Math.hypot(nr - cr, ng - cg, nbVal - cb);
      if (distGlobal < 58 && distLocal < 24) {
        visited[nb] = 1;
        mask[nb] = 0;
        queue[tail++] = nb;
      }
    }
  }

  return { data: mask, width: w, height: h };
}

/**
 * Segment portrait into a high-resolution transparent-background foreground canvas (RGBA),
 * cached once per uploaded portrait so switching between White / Blue / Gray is instant.
 *
 * @param {HTMLImageElement} img
 * @returns {Promise<{ canvas: HTMLCanvasElement, method: 'mediapipe' | 'fallback' }>}
 */
export async function extractForegroundCutout(img) {
  const maxDim = 1200;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(64, Math.round(img.naturalWidth * scale));
  const h = Math.max(64, Math.round(img.naturalHeight * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Build normalized luminance guide for Guided Filter edge snapping
  const guide = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    guide[i] = (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) / 255;
  }

  let coarseMask;
  let method = 'mediapipe';

  try {
    coarseMask = await runMediaPipeMask(workCanvas);
  } catch (err) {
    console.warn('MediaPipe segmentation unavailable, using local fallback matte:', err);
    coarseMask = runFallbackBorderMask(imgData, w, h);
    method = 'fallback';
  }

  const resizedMask =
    coarseMask.width === w && coarseMask.height === h
      ? coarseMask.data
      : resizeMaskBilinear(coarseMask.data, coarseMask.width, coarseMask.height, w, h);

  // Snap mask cleanly onto high-resolution hair, ear, and collar edges
  const radius = Math.max(4, Math.round(Math.min(w, h) * 0.008));
  const refined = guidedFilter(guide, resizedMask, w, h, radius, 0.0022);

  // Sample average original background color for edge color-spill decontamination
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let bgCount = 0;
  for (let i = 0; i < w * h; i += 4) {
    if (refined[i] < 0.08) {
      const p = i * 4;
      bgR += d[p];
      bgG += d[p + 1];
      bgB += d[p + 2];
      bgCount++;
    }
  }
  if (bgCount > 0) {
    bgR /= bgCount;
    bgG /= bgCount;
    bgB /= bgCount;
  } else {
    bgR = 235;
    bgG = 235;
    bgB = 235;
  }

  // Apply tightened alpha curve + gentle boundary decontamination (removes wall fringe on hair edges)
  for (let i = 0; i < w * h; i++) {
    const alpha = smoothstep(0.16, 0.84, refined[i]);
    const p = i * 4;

    if (alpha <= 0.01) {
      d[p + 3] = 0;
    } else if (alpha < 0.94) {
      // Un-mix original background spill proportionally near translucent edges
      const invA = Math.min(2.2, 1 / Math.max(0.32, alpha));
      const spill = 1 - alpha;
      const r = d[p] + (d[p] - bgR) * spill * 0.45 * Math.min(1, invA * 0.65);
      const g = d[p + 1] + (d[p + 1] - bgG) * spill * 0.45 * Math.min(1, invA * 0.65);
      const b = d[p + 2] + (d[p + 2] - bgB) * spill * 0.45 * Math.min(1, invA * 0.65);
      d[p] = r < 0 ? 0 : r > 255 ? 255 : r;
      d[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      d[p + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      d[p + 3] = Math.round(alpha * 255);
    } else {
      d[p + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return { canvas: workCanvas, method };
}
