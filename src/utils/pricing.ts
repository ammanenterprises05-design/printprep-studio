import type {
  AppMode,
  LiveCustomerJobMeta,
  PrintEarningCategory,
  ShopPrintRates,
} from '../types/print';
import { classifyLiveFiles, isImageLiveFile } from './deskTransfer';
import { clampStr } from './validation';

export interface BillCalculationResult {
  amountInr: number;
  sheetCount: number;
  category: PrintEarningCategory;
  summary: string;
}

export function calculateWorkspaceBill(params: {
  mode: AppMode;
  includeAllActive: boolean;
  colorMode: 'color' | 'bw';
  copies: number;
  rates: ShopPrintRates;
  counts: {
    hasIdCard: boolean;
    idCardCopiesPerSheet: number;
    passportSheets: number;
    selectedPdfPages: number;
    excelSheets: number;
    photoSheets: number;
  };
}): BillCalculationResult {
  const { mode, includeAllActive, colorMode, copies, rates, counts } = params;
  const mult = Math.max(1, Math.round(copies || 1));
  const isBw = colorMode === 'bw';

  let amountInr = 0;
  let totalSheets = 0;
  const parts: string[] = [];
  const activeKinds: AppMode[] = [];

  const includeMode = (m: AppMode) => includeAllActive || mode === m;

  if (includeMode('idcard') && counts.hasIdCard) {
    const sets = Math.max(1, counts.idCardCopiesPerSheet) * mult;
    const rate = isBw ? rates.idCardBwRateInr : rates.idCardColorRateInr;
    const sub = sets * rate;
    amountInr += sub;
    totalSheets += mult;
    activeKinds.push('idcard');
    parts.push(`ID Card ${sets}x`);
  }

  if (includeMode('passport') && counts.passportSheets > 0) {
    const sheets = counts.passportSheets * mult;
    const sub = sheets * rates.passportSheetRateInr;
    amountInr += sub;
    totalSheets += sheets;
    activeKinds.push('passport');
    parts.push(`Passport ${sheets}sh`);
  }

  if (includeMode('pdf') && counts.selectedPdfPages > 0) {
    const pages = counts.selectedPdfPages * mult;
    const rate = isBw ? rates.bwPageRateInr : rates.colorPageRateInr;
    const sub = pages * rate;
    amountInr += sub;
    totalSheets += pages;
    activeKinds.push('pdf');
    parts.push(`PDF ${pages}p`);
  }

  if (includeMode('excel') && counts.excelSheets > 0) {
    const pages = counts.excelSheets * mult;
    const rate = isBw ? rates.bwPageRateInr : rates.colorPageRateInr;
    const sub = pages * rate;
    amountInr += sub;
    totalSheets += pages;
    activeKinds.push('excel');
    parts.push(`Excel ${pages}sh`);
  }

  if (includeMode('photos') && counts.photoSheets > 0) {
    const sheets = counts.photoSheets * mult;
    const sub = sheets * rates.photoSheetRateInr;
    amountInr += sub;
    totalSheets += sheets;
    activeKinds.push('photos');
    parts.push(`Photo ${sheets}sh`);
  }

  const category: PrintEarningCategory =
    activeKinds.length > 1
      ? 'mixed'
      : activeKinds[0] ?? mode;

  return {
    amountInr: Math.max(0, Math.round(amountInr)),
    sheetCount: Math.max(1, totalSheets),
    category,
    summary: clampStr(
      parts.length > 0 ? parts.join(' + ') : `${mode.toUpperCase()} (${mult}x)`,
      160
    ),
  };
}

export function estimateLiveJobBill(
  job: LiveCustomerJobMeta,
  rates: ShopPrintRates
): BillCalculationResult {
  const isBw = job.printColor === 'bw';
  const mult = Math.max(1, Math.round(job.copies || 1));
  const classified = classifyLiveFiles(job.files);

  // Apply same 2-image ID card rule as studio allotment
  const onlyTwoPlainImages =
    classified.pdfFiles.length === 0 &&
    classified.wordFiles.length === 0 &&
    classified.excelFiles.length === 0 &&
    classified.idCardFiles.length === 0 &&
    classified.photoFiles.length === 2;

  const idFilesCount = onlyTwoPlainImages ? 2 : classified.idCardFiles.length;
  const photoFilesCount = onlyTwoPlainImages ? 0 : classified.photoFiles.length;

  let amountInr = 0;
  let totalSheets = 0;
  const parts: string[] = [];
  const kinds: AppMode[] = [];

  if (idFilesCount > 0) {
    const sets = Math.max(1, Math.ceil(idFilesCount / 2)) * mult;
    const rate = isBw ? rates.idCardBwRateInr : rates.idCardColorRateInr;
    amountInr += sets * rate;
    totalSheets += sets;
    kinds.push('idcard');
    parts.push(`ID ${sets}x`);
  }

  if (classified.pdfFiles.length > 0) {
    const pages = classified.pdfFiles.reduce(
      (sum, f) => sum + Math.max(1, f.pageCount ?? 1),
      0
    ) * mult;
    const rate = isBw ? rates.bwPageRateInr : rates.colorPageRateInr;
    amountInr += pages * rate;
    totalSheets += pages;
    kinds.push('pdf');
    parts.push(`PDF ${pages}p`);
  }

  if (classified.wordFiles.length > 0) {
    const docs = classified.wordFiles.length * mult;
    const rate = isBw ? rates.bwPageRateInr : rates.colorPageRateInr;
    amountInr += docs * rate;
    totalSheets += docs;
    kinds.push('pdf');
    parts.push(`Word ${docs}`);
  }

  if (classified.excelFiles.length > 0) {
    const sheets = classified.excelFiles.length * mult;
    const rate = isBw ? rates.bwPageRateInr : rates.colorPageRateInr;
    amountInr += sheets * rate;
    totalSheets += sheets;
    kinds.push('excel');
    parts.push(`Excel ${sheets}sh`);
  }

  if (photoFilesCount > 0) {
    const sheets = Math.max(1, Math.ceil(photoFilesCount / 4)) * mult;
    amountInr += sheets * rates.photoSheetRateInr;
    totalSheets += sheets;
    kinds.push('photos');
    parts.push(`Photo ${sheets}sh`);
  }

  if (parts.length === 0 && job.files.some(isImageLiveFile)) {
    amountInr += mult * rates.photoSheetRateInr;
    totalSheets += mult;
    kinds.push('photos');
    parts.push(`Photo ${mult}sh`);
  }

  const category: PrintEarningCategory =
    kinds.length > 1 ? 'mixed' : kinds[0] ?? 'mixed';

  return {
    amountInr: Math.max(0, Math.round(amountInr)),
    sheetCount: Math.max(1, totalSheets),
    category,
    summary: clampStr(parts.join(' + ') || `${job.files.length} file(s)`, 160),
  };
}
