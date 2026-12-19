import type { PaperSize, PassportPresetId } from '../types/print';

export interface PassportCountryPreset {
  id: PassportPresetId;
  code: string;
  labelEn: string;
  labelTa: string;
  widthMm: number;
  heightMm: number;
}

export const PASSPORT_PRESETS: PassportCountryPreset[] = [
  {
    id: 'in-passport',
    code: 'IN',
    labelEn: 'India Passport / Visa (35 × 45 mm)',
    labelTa: 'இந்தியா பாஸ்போர்ட் / விசா (35 × 45 mm)',
    widthMm: 35,
    heightMm: 45,
  },
  {
    id: 'in-stamp',
    code: 'IN',
    labelEn: 'India Stamp Size (20 × 25 mm)',
    labelTa: 'இந்தியா ஸ்டாம்ப் சைஸ் (20 × 25 mm)',
    widthMm: 20,
    heightMm: 25,
  },
  {
    id: 'in-pan',
    code: 'IN',
    labelEn: 'India PAN Card Photo (25 × 35 mm)',
    labelTa: 'இந்தியா பான் கார்டு (25 × 35 mm)',
    widthMm: 25,
    heightMm: 35,
  },
  {
    id: 'us-passport',
    code: 'US',
    labelEn: 'USA / OCI / US Visa (2×2 in · 51 × 51 mm)',
    labelTa: 'அமெரிக்கா / OCI / விசா (51 × 51 mm)',
    widthMm: 50.8,
    heightMm: 50.8,
  },
  {
    id: 'uk-eu-passport',
    code: 'UK/EU',
    labelEn: 'UK / Europe / Schengen / UAE / SG (35 × 45 mm)',
    labelTa: 'UK / ஐரோப்பா / துபாய் / சிங்கப்பூர் (35 × 45 mm)',
    widthMm: 35,
    heightMm: 45,
  },
  {
    id: 'ca-passport',
    code: 'CA',
    labelEn: 'Canada Passport / PR (50 × 70 mm)',
    labelTa: 'கனடா பாஸ்போர்ட் / PR (50 × 70 mm)',
    widthMm: 50,
    heightMm: 70,
  },
  {
    id: 'my-passport',
    code: 'MY',
    labelEn: 'Malaysia Passport (35 × 50 mm)',
    labelTa: 'மலேசியா பாஸ்போர்ட் (35 × 50 mm)',
    widthMm: 35,
    heightMm: 50,
  },
  {
    id: 'cn-passport',
    code: 'CN',
    labelEn: 'China Visa (33 × 48 mm)',
    labelTa: 'சீனா விசா (33 × 48 mm)',
    widthMm: 33,
    heightMm: 48,
  },
  {
    id: 'jp-passport',
    code: 'JP/KR',
    labelEn: 'Japan / South Korea (35 × 45 mm)',
    labelTa: 'ஜப்பான் / கொரியா (35 × 45 mm)',
    widthMm: 35,
    heightMm: 45,
  },
  {
    id: 'custom',
    code: 'CUSTOM',
    labelEn: 'Custom Size (mm)',
    labelTa: 'விருப்ப அளவு (mm)',
    widthMm: 35,
    heightMm: 45,
  },
];

export interface SheetPaperSpec {
  id: PaperSize;
  labelEn: string;
  labelTa: string;
  shortLabel: string;
  wMm: number;
  hMm: number;
}

export const PHOTO_SHEET_SPECS: SheetPaperSpec[] = [
  {
    id: '4x6',
    labelEn: '4 × 6 inch (Photo Lab)',
    labelTa: '4 × 6 இன்ச் (போட்டோ ஷீட்)',
    shortLabel: '4×6"',
    wMm: 101.6,
    hMm: 152.4,
  },
  {
    id: '5x7',
    labelEn: '5 × 7 inch (Studio)',
    labelTa: '5 × 7 இன்ச் (ஸ்டுடியோ)',
    shortLabel: '5×7"',
    wMm: 127.0,
    hMm: 177.8,
  },
  {
    id: '6x8',
    labelEn: '6 × 8 inch',
    labelTa: '6 × 8 இன்ச்',
    shortLabel: '6×8"',
    wMm: 152.4,
    hMm: 203.2,
  },
  {
    id: 'A4',
    labelEn: 'A4 Sheet (210 × 297 mm)',
    labelTa: 'A4 தாள் (210 × 297 mm)',
    shortLabel: 'A4',
    wMm: 210,
    hMm: 297,
  },
  {
    id: 'A3',
    labelEn: 'A3 Sheet (297 × 420 mm)',
    labelTa: 'A3 தாள் (297 × 420 mm)',
    shortLabel: 'A3',
    wMm: 297,
    hMm: 420,
  },
];

export function getPassportPreset(id: PassportPresetId): PassportCountryPreset {
  return PASSPORT_PRESETS.find((p) => p.id === id) ?? PASSPORT_PRESETS[0];
}

export function getPaperDimensionsMm(
  paperSize: PaperSize,
  landscape: boolean
): { wMm: number; hMm: number } {
  const spec =
    PHOTO_SHEET_SPECS.find((s) => s.id === paperSize) ?? PHOTO_SHEET_SPECS[3];
  return landscape
    ? { wMm: spec.hMm, hMm: spec.wMm }
    : { wMm: spec.wMm, hMm: spec.hMm };
}
