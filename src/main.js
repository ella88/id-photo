import './style.css';
import {
  MM_PER_INCH,
  PHOTO_PRESETS,
  PAPER_PRESETS,
  getPhotoPresetById,
  getPaperPresetById,
  formatDimPair,
} from './presets.js';
import { computeOptimalSheetLayout } from './layoutEngine.js';
import { computeAutoFrame } from './autoFrame.js';
import {
  renderSinglePhotoCanvas,
  renderPrintSheetCanvas,
  exportCanvasWithDpi,
} from './imageProcessing.js';
import {
  STUDIO_BACKGROUNDS,
  extractForegroundCutout,
} from './backgroundRemover.js';

// =========================================================================
// Application State
// =========================================================================
const state = {
  image: null,
  imageName: '',
  studioBg: 'original', // 'original' | 'white' | 'blue' | 'gray'
  foregroundCutout: null, // cached RGBA canvas per uploaded portrait
  bgProcessing: false,
  displayUnit: 'in', // 'in' | 'mm'
  presetId: 'us-visa',
  customWidth: 2,
  customHeight: 2,
  customUnit: 'in',
  paperId: '4x6',
  dpi: 300,
  gapMm: 0,
  marginMm: 0,
  cutGuides: 'corners', // 'corners' | 'grid' | 'none'
  sheetBg: 'gray', // 'gray' | 'white'
  showGuide: true,
  crop: {
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
    flipX: false,
  },
  adjustments: {
    brightness: 0,
    contrast: 0,
    bgWhiten: 0,
  },
};

// =========================================================================
// DOM References
// =========================================================================
const el = {
  unitInBtn: document.getElementById('unit-in-btn'),
  unitMmBtn: document.getElementById('unit-mm-btn'),

  fileInput: document.getElementById('file-input'),
  uploadDropzone: document.getElementById('upload-dropzone'),
  browsePhotoBtn: document.getElementById('browse-photo-btn'),
  samplePhotoBtn: document.getElementById('sample-photo-btn'),
  portraitHeaderActions: document.getElementById('portrait-header-actions'),
  autoFrameBtn: document.getElementById('auto-frame-btn'),
  replacePhotoBtn: document.getElementById('replace-photo-btn'),

  cropperPanel: document.getElementById('cropper-panel'),
  cropperFrame: document.getElementById('cropper-frame'),
  cropCanvas: document.getElementById('crop-canvas'),
  biometricOverlay: document.getElementById('biometric-overlay'),
  autoFrameStatus: document.getElementById('auto-frame-status'),
  toggleGuideBtn: document.getElementById('toggle-guide-btn'),

  studioBgControl: document.getElementById('studio-bg-control'),
  bgProcessingStatus: document.getElementById('bg-processing-status'),

  zoomSlider: document.getElementById('zoom-slider'),
  zoomValue: document.getElementById('zoom-value'),
  rotateSlider: document.getElementById('rotate-slider'),
  rotateValue: document.getElementById('rotate-value'),
  flipXBtn: document.getElementById('flip-x-btn'),

  bgWhitenSlider: document.getElementById('bg-whiten-slider'),
  bgWhitenValue: document.getElementById('bg-whiten-value'),
  brightnessSlider: document.getElementById('brightness-slider'),
  brightnessValue: document.getElementById('brightness-value'),
  contrastSlider: document.getElementById('contrast-slider'),
  contrastValue: document.getElementById('contrast-value'),
  polishBadge: document.getElementById('polish-badge'),
  resetAdjustmentsBtn: document.getElementById('reset-adjustments-btn'),

  quickPresets: document.getElementById('quick-presets'),
  presetSelect: document.getElementById('preset-select'),
  photoSizePill: document.getElementById('photo-size-pill'),
  customSizeFields: document.getElementById('custom-size-fields'),
  customWInput: document.getElementById('custom-w-input'),
  customHInput: document.getElementById('custom-h-input'),
  customUnitSelect: document.getElementById('custom-unit-select'),
  complianceNote: document.getElementById('compliance-note'),

  paperGrid: document.getElementById('paper-grid'),
  paperSizePill: document.getElementById('paper-size-pill'),
  cutGuidesControl: document.getElementById('cut-guides-control'),
  sheetBgControl: document.getElementById('sheet-bg-control'),
  dpiControl: document.getElementById('dpi-control'),
  gapSlider: document.getElementById('gap-slider'),
  gapValue: document.getElementById('gap-value'),
  marginSlider: document.getElementById('margin-slider'),
  marginValue: document.getElementById('margin-value'),
  layoutSummaryTag: document.getElementById('layout-summary-tag'),
  maxFitBtn: document.getElementById('max-fit-btn'),

  statCount: document.getElementById('stat-count'),
  statPhotoDim: document.getElementById('stat-photo-dim'),
  statPaperDim: document.getElementById('stat-paper-dim'),
  statPixels: document.getElementById('stat-pixels'),
  layoutCallout: document.getElementById('layout-callout'),

  stageSheetLabel: document.getElementById('stage-sheet-label'),
  stageReadyBadge: document.getElementById('stage-ready-badge'),
  rulerUnitCorner: document.getElementById('ruler-unit-corner'),
  rulerTop: document.getElementById('ruler-top'),
  rulerLeft: document.getElementById('ruler-left'),
  sheetViewport: document.querySelector('.sheet-viewport'),
  sheetPaperFrame: document.getElementById('sheet-paper-frame'),
  sheetPreviewCanvas: document.getElementById('sheet-preview-canvas'),
  sheetEmptyCta: document.getElementById('sheet-empty-cta'),

  downloadJpgBtn: document.getElementById('download-jpg-btn'),
  downloadJpgLabel: document.getElementById('download-jpg-label'),
  downloadPngBtn: document.getElementById('download-png-btn'),
  downloadSingleBtn: document.getElementById('download-single-btn'),
  downloadSingleLabel: document.getElementById('download-single-label'),
  printSheetBtn: document.getElementById('print-sheet-btn'),
  exportSubnote: document.getElementById('export-subnote'),
  guidePhotoSize: document.getElementById('guide-photo-size'),

  printTarget: document.getElementById('print-target'),
  toast: document.getElementById('toast'),
};

// =========================================================================
// Helpers
// =========================================================================
function getActivePhotoSpec() {
  const base = getPhotoPresetById(state.presetId);
  if (state.presetId !== 'custom') {
    return base;
  }
  const wVal = Math.max(0.4, Number(state.customWidth) || 2);
  const hVal = Math.max(0.4, Number(state.customHeight) || 2);
  const widthIn = state.customUnit === 'mm' ? wVal / MM_PER_INCH : wVal;
  const heightIn = state.customUnit === 'mm' ? hVal / MM_PER_INCH : hVal;
  return {
    ...base,
    widthIn,
    heightIn,
    widthMm: widthIn * MM_PER_INCH,
    heightMm: heightIn * MM_PER_INCH,
    digitalWidthPx: Math.round(widthIn * 300),
    digitalHeightPx: Math.round(heightIn * 300),
  };
}

function getActiveLayout() {
  const photo = getActivePhotoSpec();
  const paper = getPaperPresetById(state.paperId);
  return computeOptimalSheetLayout({
    paperWIn: paper.widthIn,
    paperHIn: paper.heightIn,
    photoWIn: photo.widthIn,
    photoHIn: photo.heightIn,
    dpi: state.dpi,
    gapMm: state.gapMm,
    marginMm: state.marginMm,
    orientationMode: 'auto',
    allowTileRotation: true,
  });
}

let toastTimer = null;
function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add('visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.remove('visible');
  }, 3400);
}

function sanitizeFilename(str) {
  return str
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// =========================================================================
// Build Preset & Paper UI Controls
// =========================================================================
function buildPresetControls() {
  // Quick chips for top popular presets
  const popular = PHOTO_PRESETS.filter((p) => p.popular);
  el.quickPresets.innerHTML = popular
    .map((p) => {
      const dimLabel = formatDimPair(p.widthIn, p.heightIn, p.preferredUnit);
      return `
        <button type="button" class="preset-chip ${p.id === state.presetId ? 'active' : ''}" data-preset="${p.id}">
          <span class="preset-chip-title">${p.name}</span>
          <span class="preset-chip-dim">${dimLabel}</span>
        </button>
      `;
    })
    .join('');

  // Full select dropdown
  el.presetSelect.innerHTML = PHOTO_PRESETS.map((p) => {
    const dim =
      p.id === 'custom'
        ? 'Any Width × Height'
        : formatDimPair(p.widthIn, p.heightIn, p.preferredUnit);
    return `<option value="${p.id}">${p.name} (${dim})</option>`;
  }).join('');
  el.presetSelect.value = state.presetId;

  // Paper size grid
  el.paperGrid.innerHTML = PAPER_PRESETS.map(
    (paper) => `
      <button type="button" class="paper-btn ${paper.id === state.paperId ? 'active' : ''}" data-paper="${paper.id}">
        <span class="paper-btn-name">${paper.name}</span>
        <span class="paper-btn-sub">${paper.subtitle.split(' ')[0]}</span>
      </button>
    `,
  ).join('');
}

// =========================================================================
// Biometric Compliance SVG Overlay (on Cropper)
// =========================================================================
function renderBiometricOverlay(photo) {
  const w = 200;
  const h = Math.round(200 * (photo.heightIn / photo.widthIn));
  el.biometricOverlay.setAttribute('viewBox', `0 0 ${w} ${h}`);
  el.biometricOverlay.classList.toggle('guide-hidden', !state.showGuide);

  // Eye height band (from bottom -> convert to Y from top)
  const eyeTopY = h * (1 - photo.eyeMaxFromBottom);
  const eyeBottomY = h * (1 - photo.eyeMinFromBottom);
  const eyeMidY = (eyeTopY + eyeBottomY) / 2;

  // Ideal head oval centered horizontally, head height midpoint of [headMinRatio, headMaxRatio]
  const headRatio = (photo.headMinRatio + photo.headMaxRatio) / 2;
  const headH = h * headRatio;
  const crownY = Math.max(h * 0.08, eyeMidY - headH * 0.44);
  const chinY = Math.min(h * 0.88, crownY + headH);
  const ovalCy = (crownY + chinY) / 2;
  const ovalRy = (chinY - crownY) / 2;
  const ovalRx = ovalRy * 0.72;

  const headPct = `${Math.round(photo.headMinRatio * 100)}–${Math.round(photo.headMaxRatio * 100)}%`;

  el.biometricOverlay.innerHTML = `
    <!-- Eye-level zone band -->
    <rect x="0" y="${eyeTopY.toFixed(1)}" width="${w}" height="${Math.max(2, eyeBottomY - eyeTopY).toFixed(1)}" fill="rgba(26, 86, 219, 0.14)" />
    <line x1="0" y1="${eyeMidY.toFixed(1)}" x2="${w}" y2="${eyeMidY.toFixed(1)}" stroke="rgba(26, 86, 219, 0.65)" stroke-width="0.9" stroke-dasharray="4 3" />

    <!-- Crown & chin horizontal markers -->
    <line x1="22" y1="${crownY.toFixed(1)}" x2="${w - 22}" y2="${crownY.toFixed(1)}" stroke="rgba(21, 128, 61, 0.72)" stroke-width="0.9" stroke-dasharray="3 3" />
    <line x1="22" y1="${chinY.toFixed(1)}" x2="${w - 22}" y2="${chinY.toFixed(1)}" stroke="rgba(21, 128, 61, 0.72)" stroke-width="0.9" stroke-dasharray="3 3" />

    <!-- Vertical centerline -->
    <line x1="${w / 2}" y1="0" x2="${w / 2}" y2="${h}" stroke="rgba(255, 255, 255, 0.65)" stroke-width="0.8" stroke-dasharray="3 4" />

    <!-- Ideal head contour -->
    <ellipse
      cx="${w / 2}"
      cy="${ovalCy.toFixed(1)}"
      rx="${ovalRx.toFixed(1)}"
      ry="${ovalRy.toFixed(1)}"
      fill="none"
      stroke="rgba(21, 128, 61, 0.85)"
      stroke-width="1.35"
      stroke-dasharray="5 3"
    />

    <!-- Compact labels -->
    <rect x="5" y="${Math.max(4, eyeTopY - 13).toFixed(1)}" width="34" height="12" rx="3" fill="rgba(26, 86, 219, 0.84)" />
    <text x="22" y="${Math.max(12.5, eyeTopY - 4.5).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="Inter, sans-serif" font-size="7.5" font-weight="600">EYES</text>

    <rect x="${w - 72}" y="${Math.max(4, crownY - 13).toFixed(1)}" width="67" height="12" rx="3" fill="rgba(21, 128, 61, 0.85)" />
    <text x="${w - 38.5}" y="${Math.max(12.5, crownY - 4.5).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="Inter, sans-serif" font-size="7.2" font-weight="600">HEAD ${headPct}</text>
  `;
}

// =========================================================================
// Render Cropper Preview Canvas
// =========================================================================
function getActiveBgConfig() {
  const preset = STUDIO_BACKGROUNDS[state.studioBg];
  if (!preset || !preset.color || !state.foregroundCutout) return null;
  return {
    studioBgColor: preset.color,
    foregroundCutout: state.foregroundCutout,
  };
}

function renderCropperPreview() {
  const photo = getActivePhotoSpec();
  const aspect = photo.widthIn / photo.heightIn;

  // Keep cropper comfortably sized regardless of portrait/square/landscape ratio
  const maxW = 240;
  const maxH = 250;
  let frameW = maxW;
  let frameH = frameW / aspect;
  if (frameH > maxH) {
    frameH = maxH;
    frameW = frameH * aspect;
  }
  el.cropperFrame.style.width = `${Math.round(frameW)}px`;
  el.cropperFrame.style.aspectRatio = `${photo.widthIn} / ${photo.heightIn}`;

  renderBiometricOverlay(photo);

  if (!state.image) return;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const renderW = Math.round(frameW * dpr);
  const renderH = Math.round(frameH * dpr);
  const rendered = renderSinglePhotoCanvas(
    state.image,
    state.crop,
    state.adjustments,
    renderW,
    renderH,
    getActiveBgConfig(),
  );

  el.cropCanvas.width = renderW;
  el.cropCanvas.height = renderH;
  const ctx = el.cropCanvas.getContext('2d');
  ctx.clearRect(0, 0, renderW, renderH);
  ctx.drawImage(rendered, 0, 0);
}

// =========================================================================
// Render Physical Inch / mm Rulers Around Sheet Preview
// =========================================================================
function renderRulers(layout, frameWidthPx, frameHeightPx) {
  const isMm = state.displayUnit === 'mm';
  el.rulerUnitCorner.textContent = isMm ? 'mm' : 'in';

  el.rulerTop.style.width = `${frameWidthPx}px`;
  el.rulerLeft.style.height = `${frameHeightPx}px`;

  const totalW = isMm ? layout.sheetWIn * MM_PER_INCH : layout.sheetWIn;
  const totalH = isMm ? layout.sheetHIn * MM_PER_INCH : layout.sheetHIn;
  const majorStep = isMm ? 20 : 1;
  const minorStep = isMm ? 10 : 0.5;

  // Horizontal ruler
  let topHtml = '';
  for (let v = 0; v <= totalW + 0.001; v += minorStep) {
    const pct = Math.min(100, (v / totalW) * 100);
    const isMajor = Math.abs(v % majorStep) < 0.01 || Math.abs(majorStep - (v % majorStep)) < 0.01;
    const label = isMajor && v < totalW - minorStep * 0.4 ? `<span>${Math.round(v)}</span>` : '';
    topHtml += `<div class="ruler-tick-x ${isMajor ? 'major' : 'minor'}" style="left:${pct.toFixed(3)}%">${label}</div>`;
  }
  el.rulerTop.innerHTML = topHtml;

  // Vertical ruler
  let leftHtml = '';
  for (let v = 0; v <= totalH + 0.001; v += minorStep) {
    const pct = Math.min(100, (v / totalH) * 100);
    const isMajor = Math.abs(v % majorStep) < 0.01 || Math.abs(majorStep - (v % majorStep)) < 0.01;
    const label = isMajor && v < totalH - minorStep * 0.4 ? `<span>${Math.round(v)}</span>` : '';
    leftHtml += `<div class="ruler-tick-y ${isMajor ? 'major' : 'minor'}" style="top:${pct.toFixed(3)}%">${label}</div>`;
  }
  el.rulerLeft.innerHTML = leftHtml;
}

// =========================================================================
// Render Blueprint Sheet (When No Portrait Uploaded Yet)
// =========================================================================
function renderBlueprintSheet(canvas, layout, photo) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const scaleX = w / layout.sheetWidthPx;
  const scaleY = h / layout.sheetHeightPx;

  // Sheet background
  ctx.fillStyle = state.sheetBg === 'gray' ? '#E4E7EC' : '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  const dimText = formatDimPair(photo.widthIn, photo.heightIn, state.displayUnit);

  layout.tiles.forEach((tile, idx) => {
    const tx = tile.x * scaleX;
    const ty = tile.y * scaleY;
    const tw = tile.width * scaleX;
    const th = tile.height * scaleY;

    // Clean tile paper surface
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(tx + 1, ty + 1, tw - 2, th - 2);

    // Subtle inset border
    ctx.strokeStyle = 'rgba(26, 86, 219, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(tx + 1.5, ty + 1.5, tw - 3, th - 3);
    ctx.setLineDash([]);

    // Subtle portrait silhouette inside each slot
    ctx.save();
    ctx.translate(tx + tw / 2, ty + th / 2);
    if (layout.tileRotated) {
      ctx.rotate(Math.PI / 2);
    }
    const minDim = Math.min(tw, th);
    const headR = minDim * 0.14;
    ctx.fillStyle = 'rgba(26, 86, 219, 0.10)';
    ctx.beginPath();
    ctx.arc(0, -minDim * 0.11, headR, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(0, minDim * 0.21, minDim * 0.24, minDim * 0.17, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Slot label
    ctx.fillStyle = 'rgba(26, 86, 219, 0.78)';
    ctx.font = `600 ${Math.max(10, Math.round(minDim * 0.085))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`#${idx + 1} · ${dimText}`, 0, minDim * 0.33);
    ctx.restore();
  });

  if (layout.tiles.length === 0) {
    ctx.fillStyle = '#B45309';
    ctx.font = '600 15px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Photo is larger than selected print paper', w / 2, h / 2);
  }
}

// =========================================================================
// Render Live 4x6 Print Sheet Preview
// =========================================================================
function renderSheetPreview() {
  const photo = getActivePhotoSpec();
  const layout = getActiveLayout();

  // Compute responsive display dimensions inside .mat-stage
  const matStage = el.sheetViewport.closest('.mat-stage');
  const stageW = matStage ? matStage.clientWidth : 760;
  const availW = Math.max(220, stageW - 84);
  const availH = 420;

  const sheetAspect = layout.sheetWIn / layout.sheetHIn;
  let displayW = availW;
  let displayH = displayW / sheetAspect;
  if (displayH > availH) {
    displayH = availH;
    displayW = displayH * sheetAspect;
  }

  displayW = Math.round(displayW);
  displayH = Math.round(displayH);

  el.sheetPaperFrame.style.width = `${displayW}px`;
  el.sheetPaperFrame.style.height = `${displayH}px`;
  el.sheetPaperFrame.classList.toggle('clickable-empty', !state.image);
  el.sheetEmptyCta.classList.toggle('hidden', Boolean(state.image));

  renderRulers(layout, displayW, displayH);

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvasW = Math.round(displayW * dpr);
  const canvasH = Math.round(displayH * dpr);

  if (!state.image) {
    el.sheetPreviewCanvas.width = canvasW;
    el.sheetPreviewCanvas.height = canvasH;
    renderBlueprintSheet(el.sheetPreviewCanvas, layout, photo);
    return;
  }

  // Render scaled preview sheet cleanly
  const previewScale = Math.min(1, canvasW / layout.sheetWidthPx);
  const sheetCanvas = renderPrintSheetCanvas(
    state.image,
    state.crop,
    state.adjustments,
    layout,
    { cutGuides: state.cutGuides, sheetBg: state.sheetBg },
    previewScale,
    getActiveBgConfig(),
  );

  el.sheetPreviewCanvas.width = sheetCanvas.width;
  el.sheetPreviewCanvas.height = sheetCanvas.height;
  const ctx = el.sheetPreviewCanvas.getContext('2d');
  ctx.clearRect(0, 0, sheetCanvas.width, sheetCanvas.height);
  ctx.drawImage(sheetCanvas, 0, 0);
}

// =========================================================================
// Sync All Readouts, Badges & Button States
// =========================================================================
function syncUI() {
  const photo = getActivePhotoSpec();
  const paper = getPaperPresetById(state.paperId);
  const layout = getActiveLayout();

  // Unit segmented buttons
  el.unitInBtn.classList.toggle('active', state.displayUnit === 'in');
  el.unitMmBtn.classList.toggle('active', state.displayUnit === 'mm');

  // Studio background swatch states
  el.studioBgControl.querySelectorAll('.bg-swatch-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.studioBg === state.studioBg);
    btn.disabled = state.bgProcessing;
  });
  el.bgProcessingStatus.classList.toggle('hidden', !state.bgProcessing);

  // Preset highlights & compliance text
  el.quickPresets.querySelectorAll('.preset-chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === state.presetId);
  });
  el.presetSelect.value = state.presetId;
  el.customSizeFields.classList.toggle('hidden', state.presetId !== 'custom');

  const photoDimStr = formatDimPair(photo.widthIn, photo.heightIn, state.displayUnit);
  const paperDimStr = formatDimPair(paper.widthIn, paper.heightIn, state.displayUnit);

  el.photoSizePill.textContent = photoDimStr;
  el.paperSizePill.textContent = paper.name;
  el.complianceNote.textContent = photo.complianceNote;
  el.guidePhotoSize.textContent = photoDimStr;

  // Paper buttons
  el.paperGrid.querySelectorAll('.paper-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.paper === state.paperId);
  });

  // Cut guides, backdrop, DPI segmented states
  el.cutGuidesControl.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.guide === state.cutGuides);
  });
  el.sheetBgControl.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.bg === state.sheetBg);
  });
  el.dpiControl.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.dpi) === state.dpi);
  });

  // Sliders readouts
  el.zoomSlider.value = Math.round(state.crop.zoom * 100);
  el.zoomValue.textContent = `${Math.round(state.crop.zoom * 100)}%`;
  el.rotateSlider.value = state.crop.rotation;
  el.rotateValue.textContent = `${state.crop.rotation}°`;
  el.flipXBtn.classList.toggle('active', state.crop.flipX);

  el.bgWhitenSlider.value = state.adjustments.bgWhiten;
  el.bgWhitenValue.textContent = `${state.adjustments.bgWhiten}%`;
  el.brightnessSlider.value = state.adjustments.brightness;
  el.brightnessValue.textContent =
    state.adjustments.brightness > 0
      ? `+${state.adjustments.brightness}`
      : String(state.adjustments.brightness);
  el.contrastSlider.value = state.adjustments.contrast;
  el.contrastValue.textContent =
    state.adjustments.contrast > 0
      ? `+${state.adjustments.contrast}`
      : String(state.adjustments.contrast);

  const hasPolish =
    state.adjustments.bgWhiten !== 0 ||
    state.adjustments.brightness !== 0 ||
    state.adjustments.contrast !== 0;
  el.polishBadge.classList.toggle('hidden', !hasPolish);

  el.gapSlider.value = state.gapMm;
  el.gapValue.textContent = `${state.gapMm} mm`;
  el.marginSlider.value = state.marginMm;
  el.marginValue.textContent = `${state.marginMm} mm`;
  el.layoutSummaryTag.textContent = `${state.gapMm} mm gap · ${state.dpi} DPI`;

  // Spec bar stats
  el.statCount.textContent = `${layout.count} ${layout.count === 1 ? 'Photo' : 'Photos'}`;
  el.statPhotoDim.textContent = photoDimStr;
  el.statPaperDim.textContent = paperDimStr;
  el.statPixels.textContent = `${layout.sheetWidthPx} × ${layout.sheetHeightPx} px · ${layout.dpi} DPI`;

  // Layout smart callout (rotation bonus or spacing reduction warning)
  if (layout.count === 0) {
    el.layoutCallout.className = 'layout-callout warn';
    el.layoutCallout.textContent = `This photo size (${photoDimStr}) does not fit on ${paper.name} with current margins.`;
  } else if (layout.maxPossibleCount > layout.count) {
    el.layoutCallout.className = 'layout-callout warn';
    el.layoutCallout.innerHTML = `
      <span>Spacing/margins reduced fit to <strong>${layout.count}</strong> photos (up to <strong>${layout.maxPossibleCount}</strong> fit at 0 mm).</span>
      <button type="button" id="callout-maxfit-btn" class="btn-ghost-xs">Fit ${layout.maxPossibleCount}</button>
    `;
    const btn = document.getElementById('callout-maxfit-btn');
    if (btn) {
      btn.addEventListener('click', () => {
        state.gapMm = 0;
        state.marginMm = 0;
        updateAll();
      });
    }
  } else if (layout.rotationBonus > 0) {
    el.layoutCallout.className = 'layout-callout info';
    el.layoutCallout.textContent = `Auto-rotated tiles 90° to fit +${layout.rotationBonus} extra photos (${layout.count} total on ${paper.name}).`;
  } else {
    el.layoutCallout.className = 'layout-callout hidden';
    el.layoutCallout.textContent = '';
  }

  // Stage label & readiness badge
  const gridLabel = layout.count > 0 ? `${layout.cols} × ${layout.rows} Grid` : 'Does not fit';
  el.stageSheetLabel.textContent = `${paper.name} Print Sheet Preview (${gridLabel}${layout.tileRotated ? ' · Auto-Rotated' : ''})`;

  const canExport = Boolean(state.image) && layout.count > 0;
  el.stageReadyBadge.textContent = canExport ? `Ready to Print · ${layout.dpi} DPI` : 'Waiting for portrait';
  el.stageReadyBadge.className = `status-pill ${canExport ? 'status-ready' : 'status-waiting'}`;

  // Upload vs Cropper visibility
  el.uploadDropzone.classList.toggle('hidden', Boolean(state.image));
  el.cropperPanel.classList.toggle('hidden', !state.image);
  el.portraitHeaderActions.classList.toggle('hidden', !state.image);
  el.toggleGuideBtn.classList.toggle('active', state.showGuide);
  el.toggleGuideBtn.setAttribute('aria-pressed', String(state.showGuide));

  // Export buttons
  el.downloadJpgBtn.disabled = !canExport;
  el.downloadPngBtn.disabled = !canExport;
  el.downloadSingleBtn.disabled = !state.image;
  el.printSheetBtn.disabled = !canExport;

  el.downloadJpgLabel.textContent = `Download ${paper.name} Sheet (${layout.count} Photos · ${layout.dpi} DPI JPG)`;
  el.downloadSingleLabel.textContent = `Single Digital (${photo.digitalWidthPx}×${photo.digitalHeightPx})`;

  el.exportSubnote.textContent = canExport
    ? `Exact ${paper.name} print dimensions (${layout.sheetWidthPx}×${layout.sheetHeightPx} px @ ${layout.dpi} DPI metadata) — ready for Walgreens 4×6 upload.`
    : 'Upload a portrait or click “Try Sample Portrait” to generate your print-ready sheet.';
}

let renderScheduled = false;
function scheduleRender() {
  if (renderScheduled) return;
  renderScheduled = true;
  requestAnimationFrame(() => {
    renderScheduled = false;
    renderCropperPreview();
    renderSheetPreview();
  });
}

function updateAll() {
  syncUI();
  scheduleRender();
}

// =========================================================================
// Portrait Image Loading & Auto-Framing
// =========================================================================
async function loadPortraitImage(src, name = 'portrait', revokeOnLoad = false) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      if (revokeOnLoad) URL.revokeObjectURL(src);
      state.image = img;
      state.imageName = name;
      state.studioBg = 'original';
      state.foregroundCutout = null;
      state.bgProcessing = false;
      state.adjustments = { brightness: 0, contrast: 0, bgWhiten: 0 };

      await runAutoFrame(true);
      resolve(img);
    };
    img.onerror = (err) => {
      if (revokeOnLoad) URL.revokeObjectURL(src);
      showToast('Could not read image file. Please try a JPG, PNG, or WebP portrait.');
      reject(err);
    };
    img.src = src;
  });
}

async function applyStudioBackground(bgId) {
  if (!state.image || state.bgProcessing) return;
  if (!(bgId in STUDIO_BACKGROUNDS)) return;

  if (bgId === 'original') {
    state.studioBg = 'original';
    updateAll();
    return;
  }

  // Extract and cache foreground cutout once per uploaded portrait
  if (!state.foregroundCutout) {
    state.bgProcessing = true;
    syncUI();
    try {
      const targetImage = state.image;
      const result = await extractForegroundCutout(targetImage);
      // Guard against user replacing portrait mid-segmentation
      if (state.image !== targetImage) return;
      state.foregroundCutout = result.canvas;
    } catch (err) {
      console.error(err);
      showToast('Could not remove background on this photo. Please try another portrait.');
      state.bgProcessing = false;
      syncUI();
      return;
    } finally {
      state.bgProcessing = false;
    }
  }

  state.studioBg = bgId;
  updateAll();
  const label = STUDIO_BACKGROUNDS[bgId].label;
  showToast(`Studio ${label} background applied!`);
}

async function runAutoFrame(silent = false) {
  if (!state.image) return;
  const photo = getActivePhotoSpec();
  const framed = await computeAutoFrame(state.image, photo);
  state.crop = {
    zoom: framed.zoom,
    offsetX: framed.offsetX,
    offsetY: framed.offsetY,
    rotation: 0,
    flipX: false,
  };
  el.autoFrameStatus.textContent =
    framed.detection.confidence === 'high'
      ? 'Auto-framed to biometric guide · Drag to fine-tune'
      : 'Centered portrait · Drag & zoom to align eyes';

  updateAll();
  if (!silent) {
    showToast('Portrait automatically framed to guide.');
  }
}

const HEIC_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'msf1',
]);

async function detectHeicFile(file) {
  const name = file.name || '';
  const type = (file.type || '').toLowerCase();
  if (/\.(heic|heif)$/i.test(name) || type.includes('heic') || type.includes('heif')) {
    return true;
  }

  // Sniff ISO BMFF ftyp header in first 16 bytes (handles misnamed or empty-MIME HEIC files)
  try {
    const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (header.length >= 12) {
      const box = String.fromCharCode(header[4], header[5], header[6], header[7]);
      const brand = String.fromCharCode(header[8], header[9], header[10], header[11]);
      if (box === 'ftyp' && HEIC_BRANDS.has(brand)) {
        return true;
      }
    }
  } catch {
    // Ignore read error and fall back to standard MIME/extension check
  }
  return false;
}

async function handleFile(file) {
  if (!file) return;

  const isHeicFile = await detectHeicFile(file);
  const isStandardImage =
    (file.type && file.type.startsWith('image/')) ||
    /\.(jpe?g|png|webp|avif|bmp|gif)$/i.test(file.name || '');

  if (!isHeicFile && !isStandardImage) {
    showToast('Please select a valid image file (JPG, PNG, HEIC, or WebP).');
    return;
  }

  let sourceBlob = file;
  if (isHeicFile) {
    showToast('Converting HEIC photo locally…');
    try {
      const { heicTo, isHeic } = await import('heic-to');
      if (await isHeic(file)) {
        sourceBlob = await heicTo({
          blob: file,
          type: 'image/jpeg',
          quality: 0.96,
        });
      }
    } catch (err) {
      console.error('HEIC conversion failed:', err);
      showToast('Could not decode this HEIC photo. Please try converting it to JPG or PNG.');
      return;
    }
  }

  const url = URL.createObjectURL(sourceBlob);
  try {
    await loadPortraitImage(url, file.name, true);
    const layout = getActiveLayout();
    const paper = getPaperPresetById(state.paperId);
    showToast(`Portrait converted to ${layout.count} photos on ${paper.name} sheet!`);
  } catch {
    // Error toast already shown by loadPortraitImage
  }
}

// =========================================================================
// Interactive Cropper Pointer & Wheel Gestures
// =========================================================================
function bindCropperGestures() {
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const activePointers = new Map();
  let pinchStartDist = 0;
  let pinchStartZoom = 1;

  el.cropperFrame.addEventListener('pointerdown', (e) => {
    if (!state.image) return;
    el.cropperFrame.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    } else if (activePointers.size === 2) {
      dragging = false;
      const pts = [...activePointers.values()];
      pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartZoom = state.crop.zoom;
    }
  });

  el.cropperFrame.addEventListener('pointermove', (e) => {
    if (!state.image || !activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2 && pinchStartDist > 0) {
      const pts = [...activePointers.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextZoom = Math.min(2.8, Math.max(0.75, pinchStartZoom * (dist / pinchStartDist)));
      state.crop.zoom = Math.round(nextZoom * 100) / 100;
      updateAll();
      return;
    }

    if (!dragging) return;
    const rect = el.cropperFrame.getBoundingClientRect();
    const dx = (e.clientX - lastX) / rect.width;
    const dy = (e.clientY - lastY) / rect.height;
    lastX = e.clientX;
    lastY = e.clientY;

    state.crop.offsetX = Math.max(-1.2, Math.min(1.2, state.crop.offsetX + dx));
    state.crop.offsetY = Math.max(-1.2, Math.min(1.2, state.crop.offsetY + dy));
    scheduleRender();
  });

  const endPointer = (e) => {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) {
      pinchStartDist = 0;
    }
    if (activePointers.size === 0) {
      dragging = false;
    }
  };

  el.cropperFrame.addEventListener('pointerup', endPointer);
  el.cropperFrame.addEventListener('pointercancel', endPointer);

  el.cropperFrame.addEventListener(
    'wheel',
    (e) => {
      if (!state.image) return;
      e.preventDefault();
      const delta = -e.deltaY * 0.0014;
      const nextZoom = Math.min(2.8, Math.max(0.75, state.crop.zoom + delta));
      state.crop.zoom = Math.round(nextZoom * 100) / 100;
      updateAll();
    },
    { passive: false },
  );
}

// =========================================================================
// Exports: Print Sheet (JPG/PNG w/ DPI), Single Digital Photo, Direct Print
// =========================================================================
async function exportSheet(format = 'jpeg') {
  if (!state.image) return;
  const photo = getActivePhotoSpec();
  const paper = getPaperPresetById(state.paperId);
  const layout = getActiveLayout();
  if (layout.count === 0) return;

  const btn = format === 'png' ? el.downloadPngBtn : el.downloadJpgBtn;
  const originalText = btn.textContent;
  btn.disabled = true;

  try {
    const fullCanvas = renderPrintSheetCanvas(
      state.image,
      state.crop,
      state.adjustments,
      layout,
      { cutGuides: state.cutGuides, sheetBg: state.sheetBg },
      1,
      getActiveBgConfig(),
    );
    const blob = await exportCanvasWithDpi(fullCanvas, format, layout.dpi, 0.96);
    const ext = format === 'png' ? 'png' : 'jpg';
    const presetSlug = sanitizeFilename(photo.name);
    const paperSlug = sanitizeFilename(paper.id);
    const filename = `${presetSlug}-${layout.count}up-${paperSlug}-${layout.dpi}dpi.${ext}`;
    triggerDownload(blob, filename);
    showToast(`Saved ${filename} — ready to print on ${paper.name}!`);
  } catch (err) {
    console.error(err);
    showToast('Export failed. Please try again.');
  } finally {
    btn.disabled = false;
    if (format === 'png') btn.textContent = originalText;
    syncUI();
  }
}

async function exportSingleDigital() {
  if (!state.image) return;
  const photo = getActivePhotoSpec();
  el.downloadSingleBtn.disabled = true;

  try {
    const canvas = renderSinglePhotoCanvas(
      state.image,
      state.crop,
      state.adjustments,
      photo.digitalWidthPx,
      photo.digitalHeightPx,
      getActiveBgConfig(),
    );
    const blob = await exportCanvasWithDpi(canvas, 'jpeg', 300, 0.96);
    const presetSlug = sanitizeFilename(photo.name);
    const filename = `${presetSlug}-single-${photo.digitalWidthPx}x${photo.digitalHeightPx}.jpg`;
    triggerDownload(blob, filename);
    showToast(`Saved single digital photo (${photo.digitalWidthPx}×${photo.digitalHeightPx} px).`);
  } catch (err) {
    console.error(err);
    showToast('Could not export single photo.');
  } finally {
    syncUI();
  }
}

async function printDirect() {
  if (!state.image) return;
  const layout = getActiveLayout();
  if (layout.count === 0) return;

  const fullCanvas = renderPrintSheetCanvas(
    state.image,
    state.crop,
    state.adjustments,
    layout,
    { cutGuides: state.cutGuides, sheetBg: state.sheetBg },
    1,
    getActiveBgConfig(),
  );
  const dataUrl = fullCanvas.toDataURL('image/jpeg', 0.96);

  el.printTarget.innerHTML = '';
  const imgEl = document.createElement('img');
  imgEl.src = dataUrl;
  imgEl.style.width = `${layout.sheetWIn}in`;
  imgEl.style.height = `${layout.sheetHIn}in`;
  imgEl.alt = 'Printable ID Photo Sheet';

  el.printTarget.appendChild(imgEl);
  imgEl.onload = () => {
    window.print();
  };
}

// =========================================================================
// Event Listeners
// =========================================================================
function bindEvents() {
  // Unit toggle
  [el.unitInBtn, el.unitMmBtn].forEach((btn) => {
    btn.addEventListener('click', () => {
      state.displayUnit = btn.dataset.unit;
      updateAll();
    });
  });

  // Upload triggers
  el.browsePhotoBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    el.fileInput.click();
  });

  el.uploadDropzone.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    el.fileInput.click();
  });

  el.uploadDropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      el.fileInput.click();
    }
  });

  el.sheetPaperFrame.addEventListener('click', () => {
    if (!state.image) el.fileInput.click();
  });

  el.replacePhotoBtn.addEventListener('click', () => el.fileInput.click());

  el.fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    el.fileInput.value = '';
  });

  // Sample portrait button
  el.samplePhotoBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const sampleUrl = `${import.meta.env.BASE_URL}sample-portrait.jpg`;
    loadPortraitImage(sampleUrl, 'sample-portrait.jpg', false).then(() => {
      const layout = getActiveLayout();
      const paper = getPaperPresetById(state.paperId);
      showToast(`Sample portrait loaded — ${layout.count} US Visa photos ready on ${paper.name}!`);
    });
  });

  // Drag-and-drop on dropzone & whole window
  const setDragUI = (active) => {
    el.uploadDropzone.classList.toggle('drag-active', active);
  };

  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    setDragUI(true);
  });

  window.addEventListener('dragleave', (e) => {
    if (e.relatedTarget === null) setDragUI(false);
  });

  window.addEventListener('drop', (e) => {
    e.preventDefault();
    setDragUI(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  });

  // Clipboard paste (Ctrl+V / Cmd+V)
  window.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          handleFile(file);
          break;
        }
      }
    }
  });

  // Auto-frame & Biometric Guide toggle
  el.autoFrameBtn.addEventListener('click', () => runAutoFrame(false));
  el.toggleGuideBtn.addEventListener('click', () => {
    state.showGuide = !state.showGuide;
    updateAll();
  });

  // One-click Studio Background replacement (Original / White / Blue / Gray)
  el.studioBgControl.addEventListener('click', (e) => {
    const btn = e.target.closest('.bg-swatch-btn');
    if (btn) {
      applyStudioBackground(btn.dataset.studioBg);
    }
  });

  // Framing sliders
  el.zoomSlider.addEventListener('input', () => {
    state.crop.zoom = Number(el.zoomSlider.value) / 100;
    updateAll();
  });

  el.rotateSlider.addEventListener('input', () => {
    state.crop.rotation = Number(el.rotateSlider.value);
    updateAll();
  });

  el.flipXBtn.addEventListener('click', () => {
    state.crop.flipX = !state.crop.flipX;
    updateAll();
  });

  // Studio polish adjustments
  el.bgWhitenSlider.addEventListener('input', () => {
    state.adjustments.bgWhiten = Number(el.bgWhitenSlider.value);
    updateAll();
  });

  el.brightnessSlider.addEventListener('input', () => {
    state.adjustments.brightness = Number(el.brightnessSlider.value);
    updateAll();
  });

  el.contrastSlider.addEventListener('input', () => {
    state.adjustments.contrast = Number(el.contrastSlider.value);
    updateAll();
  });

  el.resetAdjustmentsBtn.addEventListener('click', () => {
    state.adjustments = { brightness: 0, contrast: 0, bgWhiten: 0 };
    updateAll();
  });

  // Preset quick chips & dropdown
  const selectPreset = async (presetId) => {
    state.presetId = presetId;
    const preset = getPhotoPresetById(presetId);
    if (presetId !== 'custom') {
      state.displayUnit = preset.preferredUnit;
    }
    if (state.image) {
      await runAutoFrame(true);
    } else {
      updateAll();
    }
  };

  el.quickPresets.addEventListener('click', (e) => {
    const chip = e.target.closest('.preset-chip');
    if (chip) selectPreset(chip.dataset.preset);
  });

  el.presetSelect.addEventListener('change', () => {
    selectPreset(el.presetSelect.value);
  });

  // Custom size inputs
  const syncCustomSize = () => {
    state.customWidth = Math.max(0.4, parseFloat(el.customWInput.value) || 2);
    state.customHeight = Math.max(0.4, parseFloat(el.customHInput.value) || 2);
    state.customUnit = el.customUnitSelect.value;
    state.displayUnit = state.customUnit;
    updateAll();
  };

  el.customWInput.addEventListener('input', syncCustomSize);
  el.customHInput.addEventListener('input', syncCustomSize);
  el.customUnitSelect.addEventListener('change', () => {
    const nextUnit = el.customUnitSelect.value;
    if (nextUnit !== state.customUnit) {
      if (nextUnit === 'mm') {
        state.customWidth = Math.round(state.customWidth * MM_PER_INCH);
        state.customHeight = Math.round(state.customHeight * MM_PER_INCH);
        el.customWInput.step = '1';
        el.customHInput.step = '1';
        el.customWInput.min = '10';
        el.customHInput.min = '10';
        el.customWInput.max = '250';
        el.customHInput.max = '250';
      } else {
        state.customWidth = Number((state.customWidth / MM_PER_INCH).toFixed(2));
        state.customHeight = Number((state.customHeight / MM_PER_INCH).toFixed(2));
        el.customWInput.step = '0.1';
        el.customHInput.step = '0.1';
        el.customWInput.min = '0.5';
        el.customHInput.min = '0.5';
        el.customWInput.max = '10';
        el.customHInput.max = '10';
      }
      el.customWInput.value = state.customWidth;
      el.customHInput.value = state.customHeight;
      state.customUnit = nextUnit;
      state.displayUnit = nextUnit;
      updateAll();
    }
  });

  // Paper grid
  el.paperGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('.paper-btn');
    if (btn) {
      state.paperId = btn.dataset.paper;
      updateAll();
    }
  });

  // Cut guides, backdrop, DPI
  el.cutGuidesControl.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (btn) {
      state.cutGuides = btn.dataset.guide;
      updateAll();
    }
  });

  el.sheetBgControl.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (btn) {
      state.sheetBg = btn.dataset.bg;
      updateAll();
    }
  });

  el.dpiControl.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (btn) {
      state.dpi = Number(btn.dataset.dpi);
      updateAll();
    }
  });

  // Spacing & margin sliders
  el.gapSlider.addEventListener('input', () => {
    state.gapMm = Number(el.gapSlider.value);
    updateAll();
  });

  el.marginSlider.addEventListener('input', () => {
    state.marginMm = Number(el.marginSlider.value);
    updateAll();
  });

  el.maxFitBtn.addEventListener('click', () => {
    state.gapMm = 0;
    state.marginMm = 0;
    updateAll();
    showToast('Reset to maximum photo capacity.');
  });

  // Export actions
  el.downloadJpgBtn.addEventListener('click', () => exportSheet('jpeg'));
  el.downloadPngBtn.addEventListener('click', () => exportSheet('png'));
  el.downloadSingleBtn.addEventListener('click', () => exportSingleDigital());
  el.printSheetBtn.addEventListener('click', () => printDirect());

  // Re-measure sheet preview when container resizes
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => scheduleRender());
    const matStage = el.sheetViewport.closest('.mat-stage');
    ro.observe(matStage || el.sheetViewport);
  } else {
    window.addEventListener('resize', () => scheduleRender());
  }
}

// =========================================================================
// Initialize App
// =========================================================================
buildPresetControls();
bindCropperGestures();
bindEvents();
updateAll();
