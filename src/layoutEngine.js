import { MM_PER_INCH } from './presets.js';

const EPS = 1e-6;

/**
 * Evaluate a single candidate tiling configuration.
 */
function evaluateCandidate({
  sheetWIn,
  sheetHIn,
  photoWIn,
  photoHIn,
  gapIn,
  marginIn,
  sheetOrientation,
  tileRotated,
}) {
  const tileWIn = tileRotated ? photoHIn : photoWIn;
  const tileHIn = tileRotated ? photoWIn : photoHIn;

  const usableW = sheetWIn - 2 * marginIn;
  const usableH = sheetHIn - 2 * marginIn;

  if (usableW + EPS < tileWIn || usableH + EPS < tileHIn) {
    return {
      count: 0,
      cols: 0,
      rows: 0,
      sheetWIn,
      sheetHIn,
      tileWIn,
      tileHIn,
      sheetOrientation,
      tileRotated,
      unusedArea: sheetWIn * sheetHIn,
      minBorderIn: 0,
    };
  }

  const cols = Math.max(0, Math.floor((usableW + gapIn + EPS) / (tileWIn + gapIn)));
  const rows = Math.max(0, Math.floor((usableH + gapIn + EPS) / (tileHIn + gapIn)));
  const count = cols * rows;

  const blockWIn = cols > 0 ? cols * tileWIn + (cols - 1) * gapIn : 0;
  const blockHIn = rows > 0 ? rows * tileHIn + (rows - 1) * gapIn : 0;
  const leftMarginIn = (sheetWIn - blockWIn) / 2;
  const topMarginIn = (sheetHIn - blockHIn) / 2;
  const minBorderIn = Math.min(leftMarginIn, topMarginIn);

  return {
    count,
    cols,
    rows,
    sheetWIn,
    sheetHIn,
    tileWIn,
    tileHIn,
    blockWIn,
    blockHIn,
    leftMarginIn,
    topMarginIn,
    sheetOrientation,
    tileRotated,
    unusedArea: sheetWIn * sheetHIn - count * tileWIn * tileHIn,
    minBorderIn,
  };
}

/**
 * Compute optimal tiling layout to maximize the number of ID photos on the print paper.
 *
 * @param {object} params
 * @param {number} params.paperWIn - Paper short/first dimension in inches
 * @param {number} params.paperHIn - Paper long/second dimension in inches
 * @param {number} params.photoWIn - Required single photo width in inches
 * @param {number} params.photoHIn - Required single photo height in inches
 * @param {number} [params.dpi=300] - Print output DPI
 * @param {number} [params.gapMm=0] - Gap between adjacent photos in mm
 * @param {number} [params.marginMm=0] - Minimum outer edge margin in mm
 * @param {'auto'|'landscape'|'portrait'} [params.orientationMode='auto']
 * @param {boolean} [params.allowTileRotation=true]
 */
export function computeOptimalSheetLayout({
  paperWIn,
  paperHIn,
  photoWIn,
  photoHIn,
  dpi = 300,
  gapMm = 0,
  marginMm = 0,
  orientationMode = 'auto',
  allowTileRotation = true,
}) {
  const shortSide = Math.min(paperWIn, paperHIn);
  const longSide = Math.max(paperWIn, paperHIn);
  const gapIn = Math.max(0, gapMm) / MM_PER_INCH;
  const marginIn = Math.max(0, marginMm) / MM_PER_INCH;

  const sheetOrientations =
    orientationMode === 'landscape'
      ? [{ label: 'landscape', w: longSide, h: shortSide }]
      : orientationMode === 'portrait'
        ? [{ label: 'portrait', w: shortSide, h: longSide }]
        : [
            { label: 'landscape', w: longSide, h: shortSide },
            { label: 'portrait', w: shortSide, h: longSide },
          ];

  const isSquarePhoto = Math.abs(photoWIn - photoHIn) < 1e-4;
  const tileRotations = allowTileRotation && !isSquarePhoto ? [false, true] : [false];

  const candidates = [];
  for (const so of sheetOrientations) {
    for (const rot of tileRotations) {
      candidates.push(
        evaluateCandidate({
          sheetWIn: so.w,
          sheetHIn: so.h,
          photoWIn,
          photoHIn,
          gapIn,
          marginIn,
          sheetOrientation: so.label,
          tileRotated: rot,
        }),
      );
    }
  }

  // Rank candidates:
  // 1. Highest photo count
  // 2. Prefer upright (non-rotated) tiles when counts tie
  // 3. Prefer landscape sheet when counts & rotation tie (matches 4x6 preview & kiosk UX)
  // 4. Larger minimum safety border
  candidates.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (a.tileRotated !== b.tileRotated) return a.tileRotated ? 1 : -1;
    if (a.sheetOrientation !== b.sheetOrientation) {
      return a.sheetOrientation === 'landscape' ? -1 : 1;
    }
    return b.minBorderIn - a.minBorderIn;
  });

  const best = candidates[0];

  // Also compute theoretical max count at 0 gap & 0 margin so we can inform the user
  let maxPossibleCount = best.count;
  if (gapMm > 0 || marginMm > 0) {
    const tight = computeOptimalSheetLayout({
      paperWIn,
      paperHIn,
      photoWIn,
      photoHIn,
      dpi,
      gapMm: 0,
      marginMm: 0,
      orientationMode: 'auto',
      allowTileRotation: true,
    });
    maxPossibleCount = tight.count;
  }

  // Also check if allowing tile rotation gained extra photos over non-rotated
  let rotationBonus = 0;
  if (best.tileRotated) {
    const uprightOnly = candidates.filter((c) => !c.tileRotated);
    const bestUpright = uprightOnly.reduce((acc, c) => Math.max(acc, c.count), 0);
    rotationBonus = Math.max(0, best.count - bestUpright);
  }

  // Exact pixel dimensions at target DPI
  const sheetWidthPx = Math.round(best.sheetWIn * dpi);
  const sheetHeightPx = Math.round(best.sheetHIn * dpi);
  const photoWidthPx = Math.round(photoWIn * dpi);
  const photoHeightPx = Math.round(photoHIn * dpi);
  const tileWidthPx = best.tileRotated ? photoHeightPx : photoWidthPx;
  const tileHeightPx = best.tileRotated ? photoWidthPx : photoHeightPx;
  const gapPx = Math.round(gapIn * dpi);

  const totalBlockWPx = best.cols > 0 ? best.cols * tileWidthPx + (best.cols - 1) * gapPx : 0;
  const totalBlockHPx = best.rows > 0 ? best.rows * tileHeightPx + (best.rows - 1) * gapPx : 0;
  const startXPx = Math.floor((sheetWidthPx - totalBlockWPx) / 2);
  const startYPx = Math.floor((sheetHeightPx - totalBlockHPx) / 2);

  const tiles = [];
  for (let r = 0; r < best.rows; r++) {
    for (let c = 0; c < best.cols; c++) {
      tiles.push({
        row: r,
        col: c,
        x: startXPx + c * (tileWidthPx + gapPx),
        y: startYPx + r * (tileHeightPx + gapPx),
        width: tileWidthPx,
        height: tileHeightPx,
      });
    }
  }

  const coverageRatio =
    best.sheetWIn * best.sheetHIn > 0
      ? (best.count * photoWIn * photoHIn) / (best.sheetWIn * best.sheetHIn)
      : 0;

  return {
    ...best,
    dpi,
    gapMm,
    marginMm,
    gapPx,
    sheetWidthPx,
    sheetHeightPx,
    photoWidthPx,
    photoHeightPx,
    tileWidthPx,
    tileHeightPx,
    startXPx,
    startYPx,
    totalBlockWPx,
    totalBlockHPx,
    tiles,
    maxPossibleCount,
    rotationBonus,
    coveragePercent: Math.round(coverageRatio * 100),
  };
}
