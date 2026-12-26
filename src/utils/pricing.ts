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

export interface PdfDocBillItem {
  pages: number;
  sides: 'single' | 'double';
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
    pdfDocItems?: PdfDocBillItem[];
    excelSheets: number;
    photoSheets: number;
  };
}): BillCalculationResult {
  const { mode, includeAllActive, colorMode, copies, rates, counts } = params;
  const mult = Math.max(1, Math.round(copies || 1));
  const isBw = colorMode === 'bw';
  const singlePageRate = isBw ? rates.bwPageRateInr : rates.colorPageRateInr;
  const doubleSheetRate = isBw
    ? rates.bwDoublePageRateInr
    : rates.colorDoublePageRateInr;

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
    const docItems = counts.pdfDocItems;
    if (docItems && docItems.length > 0) {
      let pdfSub = 0;
      let pdfPhysicalSheets = 0;
      let totalPages = 0;
      let doubleDocsCount = 0;
      let singleDocsCount = 0;

      for (const item of docItems) {
        const p = Math.max(0, Math.round(item.pages));
        if (p === 0) continue;
        totalPages += p * mult;
        if (item.sides === 'double') {
          const fullDouble = Math.floor(p / 2);
          const oddRem = p % 2;
          pdfSub += (fullDouble * doubleSheetRate + oddRem * singlePageRate) * mult;
          pdfPhysicalSheets += (fullDouble + oddRem) * mult;
          doubleDocsCount += 1;
        } else {
          pdfSub += p * singlePageRate * mult;
          pdfPhysicalSheets += p * mult;
          singleDocsCount += 1;
        }
      }

      amountInr += pdfSub;
      totalSheets += pdfPhysicalSheets;
      activeKinds.push('pdf');
      if (doubleDocsCount > 0 && singleDocsCount > 0) {
        parts.push(`PDF ${totalPages}p (${pdfPhysicalSheets}sh · 1S+2S)`);
      } else if (doubleDocsCount > 0) {
        parts.push(`PDF ${totalPages}p (${pdfPhysicalSheets}sh · 2-Side)`);
      } else {
        parts.push(`PDF ${totalPages}p`);
      }
    } else {
      const pages = counts.selectedPdfPages * mult;
      const sub = pages * singlePageRate;
      amountInr += sub;
      totalSheets += pages;
      activeKinds.push('pdf');
      parts.push(`PDF ${pages}p`);
    }
  }

  if (includeMode('excel') && counts.excelSheets > 0) {
    const pages = counts.excelSheets * mult;
    const sub = pages * singlePageRate;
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
    let pdfAmount = 0;
    let pdfSheets = 0;
    let totalPages = 0;
    let anyDouble = false;
    for (const f of classified.pdfFiles) {
      const fPages = Math.max(1, f.pageCount ?? 1);
      const fCopies = f.copies ? Math.max(1, Math.round(f.copies)) : mult;
      const fIsBw = f.printColor ? f.printColor === 'bw' : isBw;
      const fSingleRate = fIsBw ? rates.bwPageRateInr : rates.colorPageRateInr;
      const fDoubleRate = fIsBw ? rates.bwDoublePageRateInr : rates.colorDoublePageRateInr;
      totalPages += fPages * fCopies;
      if (f.printSides === 'double') {
        anyDouble = true;
        const fullDouble = Math.floor(fPages / 2);
        const oddRem = fPages % 2;
        pdfAmount += (fullDouble * fDoubleRate + oddRem * fSingleRate) * fCopies;
        pdfSheets += (fullDouble + oddRem) * fCopies;
      } else {
        pdfAmount += fPages * fSingleRate * fCopies;
        pdfSheets += fPages * fCopies;
      }
    }
    amountInr += pdfAmount;
    totalSheets += pdfSheets;
    kinds.push('pdf');
    parts.push(anyDouble ? `PDF ${totalPages}p (${pdfSheets}sh)` : `PDF ${totalPages}p`);
  }

  if (classified.wordFiles.length > 0) {
    let wordAmount = 0;
    let wordDocs = 0;
    for (const f of classified.wordFiles) {
      const fCopies = f.copies ? Math.max(1, Math.round(f.copies)) : mult;
      const fIsBw = f.printColor ? f.printColor === 'bw' : isBw;
      const rate = fIsBw ? rates.bwPageRateInr : rates.colorPageRateInr;
      wordAmount += fCopies * rate;
      wordDocs += fCopies;
    }
    amountInr += wordAmount;
    totalSheets += wordDocs;
    kinds.push('pdf');
    parts.push(`Word ${wordDocs}`);
  }

  if (classified.excelFiles.length > 0) {
    let excelAmount = 0;
    let excelSheets = 0;
    for (const f of classified.excelFiles) {
      const fCopies = f.copies ? Math.max(1, Math.round(f.copies)) : mult;
      const fIsBw = f.printColor ? f.printColor === 'bw' : isBw;
      const rate = fIsBw ? rates.bwPageRateInr : rates.colorPageRateInr;
      excelAmount += fCopies * rate;
      excelSheets += fCopies;
    }
    amountInr += excelAmount;
    totalSheets += excelSheets;
    kinds.push('excel');
    parts.push(`Excel ${excelSheets}sh`);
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
