export const MM_PER_INCH = 25.4;

/**
 * Standard ID, Passport, and Visa photo presets.
 * All dimensions stored in both inches and millimeters for exact math.
 */
export const PHOTO_PRESETS = [
  {
    id: 'us-visa',
    name: 'US Visa & Passport',
    region: 'United States',
    code: 'US',
    widthIn: 2,
    heightIn: 2,
    widthMm: 50.8,
    heightMm: 50.8,
    preferredUnit: 'in',
    headMinRatio: 0.50,
    headMaxRatio: 0.69,
    eyeMinFromBottom: 0.56,
    eyeMaxFromBottom: 0.69,
    digitalWidthPx: 600,
    digitalHeightPx: 600,
    digitalNote: 'DS-160 / US Passport (600×600 px)',
    complianceNote: '2×2 in (51×51 mm) · Head 1–1⅜ in (50–69%) · Plain white background',
    popular: true,
  },
  {
    id: 'schengen-eu',
    name: 'Schengen / EU / UK Visa',
    region: 'Europe & UK',
    code: 'EU',
    widthIn: 35 / MM_PER_INCH,
    heightIn: 45 / MM_PER_INCH,
    widthMm: 35,
    heightMm: 45,
    preferredUnit: 'mm',
    headMinRatio: 0.70,
    headMaxRatio: 0.80,
    eyeMinFromBottom: 0.55,
    eyeMaxFromBottom: 0.68,
    digitalWidthPx: 413,
    digitalHeightPx: 531,
    digitalNote: 'Schengen / UK Digital (413×531 px)',
    complianceNote: '35×45 mm · Head 31–36 mm (70–80%) · Light plain background',
    popular: true,
  },
  {
    id: 'canada',
    name: 'Canada Passport & Visa',
    region: 'Canada',
    code: 'CA',
    widthIn: 50 / MM_PER_INCH,
    heightIn: 70 / MM_PER_INCH,
    widthMm: 50,
    heightMm: 70,
    preferredUnit: 'mm',
    headMinRatio: 0.44,
    headMaxRatio: 0.51,
    eyeMinFromBottom: 0.52,
    eyeMaxFromBottom: 0.64,
    digitalWidthPx: 591,
    digitalHeightPx: 827,
    digitalNote: 'Canada Digital (591×827 px)',
    complianceNote: '50×70 mm · Head 31–36 mm · White or light neutral background',
    popular: true,
  },
  {
    id: 'china',
    name: 'China Visa & Passport',
    region: 'China',
    code: 'CN',
    widthIn: 33 / MM_PER_INCH,
    heightIn: 48 / MM_PER_INCH,
    widthMm: 33,
    heightMm: 48,
    preferredUnit: 'mm',
    headMinRatio: 0.58,
    headMaxRatio: 0.69,
    eyeMinFromBottom: 0.54,
    eyeMaxFromBottom: 0.66,
    digitalWidthPx: 390,
    digitalHeightPx: 567,
    digitalNote: 'China Visa Digital (390×567 px)',
    complianceNote: '33×48 mm · Head 28–33 mm · Pure white background',
    popular: true,
  },
  {
    id: 'india-2x2',
    name: 'India Visa / OCI / Passport',
    region: 'India',
    code: 'IN',
    widthIn: 2,
    heightIn: 2,
    widthMm: 50.8,
    heightMm: 50.8,
    preferredUnit: 'in',
    headMinRatio: 0.50,
    headMaxRatio: 0.69,
    eyeMinFromBottom: 0.56,
    eyeMaxFromBottom: 0.69,
    digitalWidthPx: 600,
    digitalHeightPx: 600,
    digitalNote: 'India e-Visa / OCI (600×600 px)',
    complianceNote: '2×2 in (51×51 mm) · Centered full face · Plain white background',
    popular: false,
  },
  {
    id: 'india-35',
    name: 'India 35×35 mm Visa',
    region: 'India',
    code: 'IN',
    widthIn: 35 / MM_PER_INCH,
    heightIn: 35 / MM_PER_INCH,
    widthMm: 35,
    heightMm: 35,
    preferredUnit: 'mm',
    headMinRatio: 0.55,
    headMaxRatio: 0.72,
    eyeMinFromBottom: 0.55,
    eyeMaxFromBottom: 0.68,
    digitalWidthPx: 413,
    digitalHeightPx: 413,
    digitalNote: '35×35 mm Digital (413×413 px)',
    complianceNote: '35×35 mm · Centered head & shoulders · White background',
    popular: false,
  },
  {
    id: 'japan',
    name: 'Japan Visa (45×45 mm)',
    region: 'Japan',
    code: 'JP',
    widthIn: 45 / MM_PER_INCH,
    heightIn: 45 / MM_PER_INCH,
    widthMm: 45,
    heightMm: 45,
    preferredUnit: 'mm',
    headMinRatio: 0.62,
    headMaxRatio: 0.75,
    eyeMinFromBottom: 0.54,
    eyeMaxFromBottom: 0.67,
    digitalWidthPx: 531,
    digitalHeightPx: 531,
    digitalNote: 'Japan Visa Digital (531×531 px)',
    complianceNote: '45×45 mm · Head 32–36 mm · Plain white background',
    popular: false,
  },
  {
    id: 'australia-nz',
    name: 'Australia / NZ Passport',
    region: 'Oceania',
    code: 'AU',
    widthIn: 35 / MM_PER_INCH,
    heightIn: 45 / MM_PER_INCH,
    widthMm: 35,
    heightMm: 45,
    preferredUnit: 'mm',
    headMinRatio: 0.71,
    headMaxRatio: 0.80,
    eyeMinFromBottom: 0.55,
    eyeMaxFromBottom: 0.68,
    digitalWidthPx: 413,
    digitalHeightPx: 531,
    digitalNote: 'AU/NZ Digital (413×531 px)',
    complianceNote: '35×45 mm · Head 32–36 mm · Plain white or light gray background',
    popular: false,
  },
  {
    id: 'us-green-card',
    name: 'US Green Card / USCIS / DV',
    region: 'United States',
    code: 'US',
    widthIn: 2,
    heightIn: 2,
    widthMm: 50.8,
    heightMm: 50.8,
    preferredUnit: 'in',
    headMinRatio: 0.50,
    headMaxRatio: 0.69,
    eyeMinFromBottom: 0.56,
    eyeMaxFromBottom: 0.69,
    digitalWidthPx: 600,
    digitalHeightPx: 600,
    digitalNote: 'USCIS / DV Lottery (600×600 px)',
    complianceNote: '2×2 in · Head 1–1⅜ in · Neutral expression · White background',
    popular: false,
  },
  {
    id: 'custom',
    name: 'Custom Size',
    region: 'Custom',
    code: '★',
    widthIn: 2,
    heightIn: 2,
    widthMm: 50.8,
    heightMm: 50.8,
    preferredUnit: 'in',
    headMinRatio: 0.50,
    headMaxRatio: 0.70,
    eyeMinFromBottom: 0.55,
    eyeMaxFromBottom: 0.68,
    digitalWidthPx: 600,
    digitalHeightPx: 600,
    digitalNote: 'Custom Digital Export',
    complianceNote: 'Enter any custom width & height in inches or millimeters',
    popular: false,
  },
];

/**
 * Standard print paper sizes for Walgreens, CVS, Walmart, Costco, and home printers.
 */
export const PAPER_PRESETS = [
  {
    id: '4x6',
    name: '4×6 in',
    subtitle: 'Walgreens / CVS / Walmart',
    widthIn: 4,
    heightIn: 6,
    widthMm: 101.6,
    heightMm: 152.4,
  },
  {
    id: '5x7',
    name: '5×7 in',
    subtitle: 'Standard Lab Medium',
    widthIn: 5,
    heightIn: 7,
    widthMm: 127,
    heightMm: 177.8,
  },
  {
    id: '3.5x5',
    name: '3.5×5 in',
    subtitle: '3R Photo Paper',
    widthIn: 3.5,
    heightIn: 5,
    widthMm: 88.9,
    heightMm: 127,
  },
  {
    id: '4x4',
    name: '4×4 in',
    subtitle: 'Square Print',
    widthIn: 4,
    heightIn: 4,
    widthMm: 101.6,
    heightMm: 101.6,
  },
  {
    id: 'letter',
    name: 'US Letter',
    subtitle: '8.5×11 in Home Printer',
    widthIn: 8.5,
    heightIn: 11,
    widthMm: 215.9,
    heightMm: 279.4,
  },
  {
    id: 'a4',
    name: 'A4',
    subtitle: '210×297 mm Home Printer',
    widthIn: 210 / MM_PER_INCH,
    heightIn: 297 / MM_PER_INCH,
    widthMm: 210,
    heightMm: 297,
  },
];

export function getPhotoPresetById(id) {
  return PHOTO_PRESETS.find((p) => p.id === id) || PHOTO_PRESETS[0];
}

export function getPaperPresetById(id) {
  return PAPER_PRESETS.find((p) => p.id === id) || PAPER_PRESETS[0];
}

export function formatDim(inches, unit = 'in') {
  if (unit === 'mm') {
    const mm = inches * MM_PER_INCH;
    return `${Number.isInteger(Math.round(mm * 10) / 10) ? Math.round(mm) : mm.toFixed(1)} mm`;
  }
  const rounded = Math.round(inches * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(2).replace(/0$/, '')}"`;
}

export function formatDimPair(widthIn, heightIn, unit = 'in') {
  if (unit === 'mm') {
    const w = widthIn * MM_PER_INCH;
    const h = heightIn * MM_PER_INCH;
    const fmt = (v) => (Math.abs(v - Math.round(v)) < 0.08 ? String(Math.round(v)) : v.toFixed(1));
    return `${fmt(w)} × ${fmt(h)} mm`;
  }
  const fmtIn = (v) => {
    const r = Math.round(v * 100) / 100;
    return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/\.?0+$/, '');
  };
  return `${fmtIn(widthIn)} × ${fmtIn(heightIn)} in`;
}
