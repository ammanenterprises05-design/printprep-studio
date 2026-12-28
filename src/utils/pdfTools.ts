import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import * as XLSX from 'xlsx';
import type {
  AppMode,
  ExcelBorderStyle,
  ExcelCellBorders,
  ExcelCellStyle,
  ExcelMergeRange,
  ExcelSettings,
  ExcelSheetParsed,
  FilterPreset,
  IdCardSettings,
  IdCardSide,
  PaperSize,
  PassportPhotoSettings,
  PdfDocumentItem,
  PdfPageThumb,
  PdfSettings,
  PhotoItem,
  PhotoSettings,
  PreparedA4Sheet,
} from '../types/print';
import { applyAutoColorToImageData, loadImageElement } from './imageProcessing';
import { getPaperDimensionsMm, getPassportPreset } from './passportPresets';
import { applyScanCleanToCanvas } from './pdfScanClean';

pdfjsLib.GlobalWorkerOptions.workerSrc =
  typeof window !== 'undefined'
    ? new URL(pdfjsWorkerUrl, window.location.origin).toString()
    : pdfjsWorkerUrl;

// 200 DPI base dimensions for A4/A3; 300 DPI for smaller photo lab sheets (4x6, 5x7, 6x8)
const A4_PX_W = 1654;
const MM_TO_PX = A4_PX_W / 210; // ~7.876 px per mm (200 DPI)
const PHOTO_DPI_PX_PER_MM = 300 / 25.4; // ~11.811 px per mm (300 DPI)
const MM_TO_PT = 72 / 25.4;

export function getPaperPixels(
  paperSize: PaperSize,
  landscape: boolean
): { w: number; h: number; pxPerMm: number } {
  const { wMm, hMm } = getPaperDimensionsMm(paperSize, landscape);
  const pxPerMm =
    paperSize === '4x6' || paperSize === '5x7' || paperSize === '6x8'
      ? PHOTO_DPI_PX_PER_MM
      : MM_TO_PX;
  return {
    w: Math.round(wMm * pxPerMm),
    h: Math.round(hMm * pxPerMm),
    pxPerMm,
  };
}

export function getPaperPoints(
  paperSize: PaperSize,
  landscape: boolean
): { w: number; h: number } {
  const { wMm, hMm } = getPaperDimensionsMm(paperSize, landscape);
  return {
    w: Number((wMm * MM_TO_PT).toFixed(2)),
    h: Number((hMm * MM_TO_PT).toFixed(2)),
  };
}

function hasPdfHeader(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.byteLength - 4, 1024);
  for (let i = 0; i <= limit; i += 1) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

function normalizePdfError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  const name = err instanceof Error ? err.name : '';
  if (name === 'PasswordException' || lower.includes('password')) {
    return new Error('PDF_PASSWORD_PROTECTED');
  }
  if (
    name === 'InvalidPDFException' ||
    lower.includes('invalid pdf') ||
    lower.includes('missing pdf')
  ) {
    return new Error('PDF_INVALID_OR_CORRUPT');
  }
  return err instanceof Error ? err : new Error(msg || 'PDF_RENDER_FAILED');
}

function assertValidPdfBytes(pdfBytes: Uint8Array): Uint8Array {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new Error('PDF_EMPTY_FILE');
  }
  if (!hasPdfHeader(pdfBytes)) {
    throw new Error('PDF_INVALID_OR_CORRUPT');
  }
  // Clone bytes so pdfjs worker transfer doesn't detach the caller's Uint8Array
  return pdfBytes.slice();
}

async function renderPdfPageToWhiteCanvas(
  page: pdfjsLib.PDFPageProxy,
  targetScale: number,
  rotation?: number
): Promise<{ canvas: HTMLCanvasElement; widthPt: number; heightPt: number }> {
  const vp1 = page.getViewport({
    scale: 1,
    ...(rotation !== undefined ? { rotation } : {}),
  });
  const vp = page.getViewport({
    scale: targetScale,
    ...(rotation !== undefined ? { rotation } : {}),
  });

  const w = Math.max(1, Math.round(vp.width));
  const h = Math.max(1, Math.round(vp.height));

  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = w;
  rawCanvas.height = h;
  const rawCtx = rawCanvas.getContext('2d', { alpha: false });
  if (!rawCtx) {
    throw new Error('CANVAS_CONTEXT_FAILED');
  }
  rawCtx.fillStyle = '#ffffff';
  rawCtx.fillRect(0, 0, w, h);

  await page.render({ canvasContext: rawCtx, viewport: vp }).promise;

  return {
    canvas: rawCanvas,
    widthPt: vp1.width,
    heightPt: vp1.height,
  };
}

const latin1Decoder =
  typeof TextDecoder !== 'undefined' ? new TextDecoder('latin1') : null;

export function detectPdfDigitalSignature(pdfBytes: Uint8Array): boolean {
  if (!pdfBytes || pdfBytes.byteLength < 64) return false;
  const chunkSize = 128 * 1024;
  const overlap = 128;
  const len = pdfBytes.byteLength;
  let hasTypeSig = false;
  let hasByteRange = false;
  let hasSubFilter = false;

  for (let offset = 0; offset < len; offset += chunkSize - overlap) {
    const end = Math.min(len, offset + chunkSize);
    const slice = pdfBytes.subarray(offset, end);
    const text = latin1Decoder
      ? latin1Decoder.decode(slice)
      : String.fromCharCode(...slice.subarray(0, Math.min(slice.length, 32768)));

    if (!hasTypeSig && /\/Type\s*\/Sig\b/.test(text)) hasTypeSig = true;
    if (!hasByteRange && /\/ByteRange\s*\[/.test(text)) hasByteRange = true;
    if (
      !hasSubFilter &&
      /\/SubFilter\s*\/(?:adbe\.pkcs7|ETSI\.CAdES|adbe\.x509)/i.test(text)
    ) {
      hasSubFilter = true;
    }
    if (hasTypeSig || (hasByteRange && hasSubFilter)) return true;
    if (end === len) break;
  }
  return false;
}

export async function loadPdfWithSignatureInfo(
  pdfBytes: Uint8Array,
  password?: string,
  onThumbsUpdate?: (thumbs: PdfPageThumb[]) => void
): Promise<{ thumbs: PdfPageThumb[]; hasDigitalSignature: boolean }> {
  const copy = assertValidPdfBytes(pdfBytes);
  let hasDigitalSignature = detectPdfDigitalSignature(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    ...(password !== undefined ? { password } : {}),
  });
  let pdf: pdfjsLib.PDFDocumentProxy | null = null;
  let handedOffToBackground = false;
  try {
    pdf = await loadingTask.promise;
    const totalPages = pdf.numPages;
    const thumbs: PdfPageThumb[] = new Array(totalPages);

    const renderSingleThumb = async (pageNum: number): Promise<void> => {
      const page = await pdf!.getPage(pageNum);
      try {
        // Digital signatures live on page 1 or the final page; skip interior pages for speed
        if (!hasDigitalSignature && (pageNum === 1 || pageNum === totalPages)) {
          try {
            const annots = await page.getAnnotations();
            if (
              Array.isArray(annots) &&
              annots.some(
                (a) =>
                  a &&
                  a.subtype === 'Widget' &&
                  String(a.fieldType || '').toLowerCase() === 'sig'
              )
            ) {
              hasDigitalSignature = true;
            }
          } catch {
            // Ignore annotation inspection failures on unusual PDFs
          }
        }
        const vp1 = page.getViewport({ scale: 1 });
        const thumbScale = Math.min(0.36, 180 / Math.max(1, vp1.width, vp1.height));
        const vp = page.getViewport({ scale: thumbScale });
        const w = Math.max(1, Math.round(vp.width));
        const h = Math.max(1, Math.round(vp.height));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) {
          throw new Error('CANVAS_CONTEXT_FAILED');
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;

        thumbs[pageNum - 1] = {
          pageNumber: pageNum,
          widthPt: vp1.width,
          heightPt: vp1.height,
          thumbnailUrl: canvas.toDataURL('image/jpeg', 0.62),
          selected: true,
          rotation: 0,
        };
      } finally {
        page.cleanup();
      }
    };

    const cleanupPdf = async () => {
      if (pdf) {
        await pdf.cleanup().catch(() => undefined);
        pdf = null;
      }
      await loadingTask.destroy().catch(() => undefined);
    };

    if (onThumbsUpdate && totalPages > 1) {
      // Phase 1 (instant): render Page 1 immediately, fill placeholders for 2..N, return right away
      await renderSingleThumb(1);
      const refW = thumbs[0]?.widthPt ?? 595;
      const refH = thumbs[0]?.heightPt ?? 842;
      for (let p = 2; p <= totalPages; p += 1) {
        thumbs[p - 1] = {
          pageNumber: p,
          widthPt: refW,
          heightPt: refH,
          thumbnailUrl: '',
          selected: true,
          rotation: 0,
        };
      }
      handedOffToBackground = true;
      const snapshot = thumbs.slice();

      // Phase 2 (background): stream remaining page thumbnails in parallel batches of 6
      void (async () => {
        try {
          const PAGE_CONCURRENCY = 6;
          for (let start = 2; start <= totalPages; start += PAGE_CONCURRENCY) {
            const batch: Promise<void>[] = [];
            for (let p = start; p < start + PAGE_CONCURRENCY && p <= totalPages; p += 1) {
              batch.push(renderSingleThumb(p));
            }
            await Promise.all(batch);
            onThumbsUpdate(thumbs.slice());
          }
        } catch {
          // Non-fatal background thumbnail error
        } finally {
          await cleanupPdf();
        }
      })();

      return { thumbs: snapshot, hasDigitalSignature };
    }

    const PAGE_CONCURRENCY = 6;
    for (let start = 1; start <= totalPages; start += PAGE_CONCURRENCY) {
      const batch: Promise<void>[] = [];
      for (let p = start; p < start + PAGE_CONCURRENCY && p <= totalPages; p += 1) {
        batch.push(renderSingleThumb(p));
      }
      await Promise.all(batch);
    }

    return { thumbs, hasDigitalSignature };
  } catch (err) {
    throw normalizePdfError(err);
  } finally {
    if (!handedOffToBackground) {
      if (pdf) {
        await pdf.cleanup().catch(() => undefined);
      }
      await loadingTask.destroy().catch(() => undefined);
    }
  }
}

export async function loadPdfThumbnails(
  pdfBytes: Uint8Array,
  password?: string
): Promise<PdfPageThumb[]> {
  const res = await loadPdfWithSignatureInfo(pdfBytes, password);
  return res.thumbs;
}

/**
 * Detects whether a loaded PDF is A3 / Tabloid size based on true PDF point dimensions.
 * A4 is ~595x842pt, Legal is ~612x1008pt, A3 is ~842x1191pt, Tabloid is ~792x1224pt.
 */
export function detectPdfPaperSize(pages: PdfPageThumb[]): 'A3' | 'A4' {
  for (const p of pages) {
    const shortSide = Math.min(p.widthPt, p.heightPt);
    const longSide = Math.max(p.widthPt, p.heightPt);
    if (shortSide >= 750 && longSide >= 1050) {
      return 'A3';
    }
  }
  return 'A4';
}

export async function renderPdfPageAsImage(
  pdfBytes: Uint8Array,
  pageNumber = 1,
  targetWidth = 1400,
  password?: string
): Promise<{ dataUrl: string; width: number; height: number }> {
  const copy = assertValidPdfBytes(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    ...(password !== undefined ? { password } : {}),
  });
  let pdf: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    pdf = await loadingTask.promise;
    const safePage = Math.max(1, Math.min(pageNumber, pdf.numPages));
    const page = await pdf.getPage(safePage);
    try {
      const vp1 = page.getViewport({ scale: 1 });
      const scale = Math.max(1.2, Math.min(3.0, targetWidth / Math.max(1, vp1.width)));
      const { canvas } = await renderPdfPageToWhiteCanvas(page, scale);

      return {
        dataUrl: canvas.toDataURL('image/jpeg', 0.94),
        width: canvas.width,
        height: canvas.height,
      };
    } finally {
      page.cleanup();
    }
  } catch (err) {
    throw normalizePdfError(err);
  } finally {
    if (pdf) {
      await pdf.cleanup().catch(() => undefined);
    }
    await loadingTask.destroy().catch(() => undefined);
  }
}


export async function buildIdCardA4Sheets(
  front: IdCardSide | null,
  back: IdCardSide | null,
  settings: IdCardSettings,
  paperSize: PaperSize = 'A4'
): Promise<PreparedA4Sheet[]> {
  if (!front && !back) return [];

  const { w: sheetW, h: sheetH } = getPaperPixels(paperSize, false);
  const canvas = document.createElement('canvas');
  canvas.width = sheetW;
  canvas.height = sheetH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sheetW, sheetH);

  // Base ISO ID-1 dimensions: 85.6 x 54.0 mm, scaled by scalePct (80..220%)
  const scalePct =
    settings.scalePct ??
    (settings.sizePreset === 'standard'
      ? 100
      : settings.sizePreset === 'large'
      ? 140
      : 190);
  const desiredWmm = 85.6 * (scalePct / 100);
  const desiredHmm = 54.0 * (scalePct / 100);

  const paperWmm = paperSize === 'A3' ? 297 : 210;
  const paperHmm = paperSize === 'A3' ? 420 : 297;
  const marginMm = 10;
  const sets = settings.copies;
  const hasBoth = Boolean(front && back);
  const gapMm = settings.gapMm;

  // Clamp scale so all cards always fit cleanly inside printable A4/A3 bounds
  let maxAllowedWmm = paperWmm - marginMm * 2;
  let maxAllowedHmm = paperHmm - marginMm * 2;
  if (settings.layoutPreset === 'vertical') {
    const cols = sets === 2 ? 2 : 1;
    const rows = hasBoth ? 2 : 1;
    const colGapMm = cols === 2 ? 12 : 0;
    const rowGapMm = rows === 2 ? gapMm : 0;
    maxAllowedWmm = (paperWmm - marginMm * 2 - colGapMm) / cols;
    maxAllowedHmm = (paperHmm - marginMm * 2 - rowGapMm) / rows;
  } else {
    const cols = hasBoth ? 2 : 1;
    const rows = sets === 2 ? 2 : 1;
    const colGapMm = cols === 2 ? gapMm : 0;
    const rowGapMm = rows === 2 ? 16 : 0;
    maxAllowedWmm = (paperWmm - marginMm * 2 - colGapMm) / cols;
    maxAllowedHmm = (paperHmm - marginMm * 2 - rowGapMm) / rows;
  }

  const fitRatio = Math.min(1, maxAllowedWmm / desiredWmm, maxAllowedHmm / desiredHmm);
  const cardW = desiredWmm * fitRatio * MM_TO_PX;
  const cardH = desiredHmm * fitRatio * MM_TO_PX;
  const gap = gapMm * MM_TO_PX;

  const frontImg = front ? await loadImageElement(front.croppedPreviewUrl) : null;
  const backImg = back ? await loadImageElement(back.croppedPreviewUrl) : null;

  const drawCardSlot = (
    img: HTMLImageElement | null,
    x: number,
    y: number
  ) => {
    if (!img) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, cardW, cardH);

    // Draw image fitted cleanly inside exact ID card rectangle
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, cardW, cardH);
    ctx.clip();

    const imgRatio = img.width / img.height;
    const cardRatio = cardW / cardH;
    let drawW = cardW;
    let drawH = cardH;
    let dx = x;
    let dy = y;

    // Slight fill if close in ratio, otherwise clean fit so nothing is lost
    if (Math.abs(imgRatio - cardRatio) < 0.25) {
      if (imgRatio > cardRatio) {
        drawH = cardH;
        drawW = cardH * imgRatio;
        dx = x - (drawW - cardW) / 2;
      } else {
        drawW = cardW;
        drawH = cardW / imgRatio;
        dy = y - (drawH - cardH) / 2;
      }
    } else {
      if (imgRatio > cardRatio) {
        drawW = cardW;
        drawH = cardW / imgRatio;
        dy = y + (cardH - drawH) / 2;
      } else {
        drawH = cardH;
        drawW = cardH * imgRatio;
        dx = x + (cardW - drawW) / 2;
      }
    }
    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.restore();
  };

  const setPositions: { fx: number; fy: number; bx: number; by: number }[] = [];
  const safeMarginPx = marginMm * MM_TO_PX;

  if (settings.layoutPreset === 'vertical') {
    const setHeight = frontImg && backImg ? cardH * 2 + gap : cardH;
    const startY = Math.max(safeMarginPx, (sheetH - setHeight) / 2);
    if (sets === 1) {
      const startX = (sheetW - cardW) / 2;
      setPositions.push({
        fx: startX,
        fy: startY,
        bx: startX,
        by: frontImg ? startY + cardH + gap : startY,
      });
    } else {
      const colGap = 12 * MM_TO_PX;
      const totalW = cardW * 2 + colGap;
      const leftX = (sheetW - totalW) / 2;
      const rightX = leftX + cardW + colGap;
      setPositions.push(
        { fx: leftX, fy: startY, bx: leftX, by: frontImg ? startY + cardH + gap : startY },
        { fx: rightX, fy: startY, bx: rightX, by: frontImg ? startY + cardH + gap : startY }
      );
    }
  } else {
    // Horizontal side-by-side (Front | Back)
    const rowWidth = frontImg && backImg ? cardW * 2 + gap : cardW;
    const startX = (sheetW - rowWidth) / 2;
    if (sets === 1) {
      const startY = Math.max(safeMarginPx, (sheetH - cardH) * 0.28);
      setPositions.push({
        fx: startX,
        fy: startY,
        bx: frontImg ? startX + cardW + gap : startX,
        by: startY,
      });
    } else {
      const rowGap = 16 * MM_TO_PX;
      const totalH = cardH * 2 + rowGap;
      const row1Y = Math.max(safeMarginPx, (sheetH - totalH) * 0.35);
      const row2Y = row1Y + cardH + rowGap;
      setPositions.push(
        { fx: startX, fy: row1Y, bx: frontImg ? startX + cardW + gap : startX, by: row1Y },
        { fx: startX, fy: row2Y, bx: frontImg ? startX + cardW + gap : startX, by: row2Y }
      );
    }
  }

  setPositions.forEach((pos) => {
    if (frontImg) drawCardSlot(frontImg, pos.fx, pos.fy);
    if (backImg) drawCardSlot(backImg, pos.bx, pos.by);
  });

  return [
    {
      id: 'idcard-sheet-1',
      label: `${paperSize} ID Card Sheet`,
      dataUrl: canvas.toDataURL('image/jpeg', 0.94),
      orientation: 'portrait',
      paperSize,
    },
  ];
}

function applyCanvasToneFilter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  filter: FilterPreset
) {
  if (filter === 'original') return;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  if (filter === 'auto-color') {
    applyAutoColorToImageData(d);
    ctx.putImageData(imgData, 0, 0);
    return;
  }
  const contrast = filter === 'xerox-bw' ? 52 : 28;
  const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i];
    let g = d[i + 1];
    let b = d[i + 2];
    if (filter === 'xerox-bw') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Keep paper pure white while deepening dark text/strokes so prints never look faded
      const sharpened =
        lum > 232
          ? 255
          : lum < 165
          ? Math.max(0, Math.round(lum * 0.58))
          : Math.max(0, Math.min(255, Math.round(factor * (lum - 128) + 122)));
      d[i] = d[i + 1] = d[i + 2] = sharpened;
    } else {
      d[i] = Math.max(0, Math.min(255, Math.round(factor * (r - 128) + 124)));
      d[i + 1] = Math.max(0, Math.min(255, Math.round(factor * (g - 128) + 124)));
      d[i + 2] = Math.max(0, Math.min(255, Math.round(factor * (b - 128) + 124)));
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

export async function buildMultiPdfA4Sheets(
  docs: PdfDocumentItem[],
  settings: PdfSettings,
  paperSize: PaperSize = 'A4'
): Promise<PreparedA4Sheet[]> {
  const sheets: PreparedA4Sheet[] = [];
  const perSheet = settings.pagesPerSheet;
  const margin = 48;
  const resScale = paperSize === 'A3' ? 1.35 : 1;
  const targetRes = Math.round(
    (settings.pagesPerSheet === 1 ? 1950 : settings.pagesPerSheet === 2 ? 1550 : 1150) *
      resScale
  );

  for (let docIdx = 0; docIdx < docs.length; docIdx++) {
    const doc = docs[docIdx];
    const activePages = doc.pages.filter((p) => p.selected);
    if (activePages.length === 0) continue;

    const renderedCanvases: HTMLCanvasElement[] = new Array(activePages.length);
    const copy = assertValidPdfBytes(doc.bytes);
    const loadingTask = pdfjsLib.getDocument({
      data: copy,
      ...(doc.password !== undefined ? { password: doc.password } : {}),
    });
    let pdf: pdfjsLib.PDFDocumentProxy | null = null;
    try {
      pdf = await loadingTask.promise;
      const trim = Math.max(0, Math.min(0.15, settings.trimMarginPct / 100));

      const renderActivePage = async (idx: number): Promise<void> => {
        const item = activePages[idx];
        const page = await pdf!.getPage(item.pageNumber);
        try {
          const vp1 = page.getViewport({ scale: 1, rotation: item.rotation });
          const scale = Math.min(
            3.2,
            targetRes / Math.max(1, Math.max(vp1.width, vp1.height))
          );
          const { canvas: rawCanvas } = await renderPdfPageToWhiteCanvas(
            page,
            scale,
            item.rotation
          );

          let targetCanvas = rawCanvas;
          let tw = rawCanvas.width;
          let th = rawCanvas.height;

          if (trim > 0) {
            const sx = Math.round(rawCanvas.width * trim);
            const sy = Math.round(rawCanvas.height * trim);
            tw = Math.max(10, rawCanvas.width - sx * 2);
            th = Math.max(10, rawCanvas.height - sy * 2);
            const trimmedCanvas = document.createElement('canvas');
            trimmedCanvas.width = tw;
            trimmedCanvas.height = th;
            const tCtx = trimmedCanvas.getContext('2d', { alpha: false })!;
            tCtx.fillStyle = '#ffffff';
            tCtx.fillRect(0, 0, tw, th);
            tCtx.drawImage(rawCanvas, sx, sy, tw, th, 0, 0, tw, th);
            targetCanvas = trimmedCanvas;
          }

          const cCtx = targetCanvas.getContext('2d', { alpha: false })!;
          const cleanOpts = item.clean ?? settings.scanClean;
          if (cleanOpts) {
            applyScanCleanToCanvas(cCtx, tw, th, cleanOpts);
          } else if (settings.filter !== 'original') {
            applyCanvasToneFilter(cCtx, tw, th, settings.filter);
          }
          renderedCanvases[idx] = targetCanvas;
        } finally {
          page.cleanup();
        }
      };

      const PAGE_CONCURRENCY = 4;
      for (let start = 0; start < activePages.length; start += PAGE_CONCURRENCY) {
        const batch: Promise<void>[] = [];
        for (let i = start; i < start + PAGE_CONCURRENCY && i < activePages.length; i += 1) {
          batch.push(renderActivePage(i));
        }
        await Promise.all(batch);
      }
    } catch (err) {
      throw normalizePdfError(err);
    } finally {
      if (pdf) {
        await pdf.cleanup().catch(() => undefined);
      }
      await loadingTask.destroy().catch(() => undefined);
    }

    for (let i = 0; i < renderedCanvases.length; i += perSheet) {
      const chunk = renderedCanvases.slice(i, i + perSheet);
      const isLandscape = perSheet === 2;
      const { w: sheetW, h: sheetH } = getPaperPixels(paperSize, isLandscape);

      const sheetCanvas = document.createElement('canvas');
      sheetCanvas.width = sheetW;
      sheetCanvas.height = sheetH;
      const ctx = sheetCanvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sheetW, sheetH);

      const cols = perSheet === 1 ? 1 : 2;
      const rows = perSheet === 4 ? 2 : 1;
      const gap = 36;
      const cellW = (sheetW - margin * 2 - gap * (cols - 1)) / cols;
      const cellH = (sheetH - margin * 2 - gap * (rows - 1)) / rows;

      chunk.forEach((srcCanvas, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const bx = margin + col * (cellW + gap);
        const by = margin + row * (cellH + gap);

        const srcRatio = srcCanvas.width / srcCanvas.height;
        const boxRatio = cellW / cellH;
        let dw = cellW;
        let dh = cellH;
        if (srcRatio > boxRatio) {
          dw = cellW;
          dh = cellW / srcRatio;
        } else {
          dh = cellH;
          dw = cellH * srcRatio;
        }
        const dx = bx + (cellW - dw) / 2;
        const dy = by + (cellH - dh) / 2;

        ctx.drawImage(srcCanvas, dx, dy, dw, dh);
        if (settings.showBorders) {
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(dx, dy, dw, dh);
        }
      });

      sheets.push({
        id: `pdf-${paperSize.toLowerCase()}-${docIdx + 1}-${sheets.length + 1}`,
        label: `PDF Sheet ${sheets.length + 1}`,
        dataUrl:
          settings.filter === 'xerox-bw'
            ? sheetCanvas.toDataURL('image/jpeg', 0.92)
            : sheetCanvas.toDataURL('image/jpeg', 0.94),
        orientation: isLandscape ? 'landscape' : 'portrait',
        paperSize,
        groupId: doc.id,
      });
    }
  }

  return sheets;
}

export async function buildPdfA4Sheets(
  pdfBytes: Uint8Array,
  selectedPages: PdfPageThumb[],
  settings: PdfSettings,
  paperSize: PaperSize = 'A4'
): Promise<PreparedA4Sheet[]> {
  return buildMultiPdfA4Sheets(
    [{ id: 'single', fileName: 'Document.pdf', bytes: pdfBytes, pages: selectedPages }],
    settings,
    paperSize
  );
}

function childrenByLocalName(parent: Element | Document, name: string): Element[] {
  const out: Element[] = [];
  const list = parent.childNodes;
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    if (n.nodeType === 1 && (n as Element).localName === name) {
      out.push(n as Element);
    }
  }
  return out;
}

function childByLocalName(parent: Element | Document, name: string): Element | null {
  const list = parent.childNodes;
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    if (n.nodeType === 1 && (n as Element).localName === name) {
      return n as Element;
    }
  }
  return null;
}

const DEFAULT_OFFICE_THEME_COLORS: string[] = [
  '#FFFFFF', // 0: lt1
  '#000000', // 1: dk1
  '#E7E6E6', // 2: lt2
  '#44546A', // 3: dk2
  '#4472C4', // 4: accent1
  '#ED7D31', // 5: accent2
  '#A5A5A5', // 6: accent3
  '#FFC000', // 7: accent4
  '#5B9BD5', // 8: accent5
  '#70AD47', // 9: accent6
  '#0563C1', // 10: hlink
  '#954F72', // 11: folHlink
];

// Standard ECMA-376 legacy Excel 64-color indexed palette (indices 0..65)
const EXCEL_INDEXED_COLORS: string[] = [
  '#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF',
  '#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF',
  '#800000', '#008000', '#000080', '#808000', '#800080', '#008080', '#C0C0C0', '#808080',
  '#9999FF', '#993366', '#FFFFCC', '#CCFFFF', '#660066', '#FF8080', '#0066CC', '#CCCCFF',
  '#000080', '#FF00FF', '#FFFF00', '#00FFFF', '#800080', '#800000', '#008080', '#0000FF',
  '#00CCFF', '#CCFFFF', '#CCFFCC', '#FFFF99', '#99CCFF', '#FF99CC', '#CC99FF', '#FFCC99',
  '#3366FF', '#33CCCC', '#99CC00', '#FFCC00', '#FF9900', '#FF6600', '#666699', '#969696',
  '#003366', '#339966', '#003300', '#333300', '#993300', '#993366', '#333399', '#333333',
  '#000000', '#FFFFFF',
];

function normalizeXlsxRgb(rgbAttr: string | null | undefined): string | undefined {
  if (!rgbAttr) return undefined;
  const cleaned = rgbAttr.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6,8}$/.test(cleaned)) return undefined;
  const hex6 = cleaned.length === 8 ? cleaned.slice(2) : cleaned;
  return `#${hex6.toUpperCase()}`;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

/** Applies ECMA-376 §18.8.19 HLS luminance tint to a #RRGGBB hex color */
function applyOoxmlTint(hex: string, tint: number): string {
  if (!Number.isFinite(tint) || Math.abs(tint) < 0.0005) return hex;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  l = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
  l = clamp01(l);

  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  let nr = l;
  let ng = l;
  let nb = l;
  if (s !== 0) {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    nr = hue2rgb(p, q, h + 1 / 3);
    ng = hue2rgb(p, q, h);
    nb = hue2rgb(p, q, h - 1 / 3);
  }
  return rgbToHex(nr * 255, ng * 255, nb * 255);
}

function blendHexOverWhite(hex: string, alpha: number): string {
  const a = clamp01(alpha);
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return rgbToHex(r * a + 255 * (1 - a), g * a + 255 * (1 - a), b * a + 255 * (1 - a));
}

function resolveXlsxColor(
  colorEl: Element | null | undefined,
  themeColors: string[]
): string | undefined {
  if (!colorEl) return undefined;
  let baseHex: string | undefined;

  const rgb = colorEl.getAttribute('rgb');
  if (rgb) {
    baseHex = normalizeXlsxRgb(rgb);
  }

  if (!baseHex) {
    const themeAttr = colorEl.getAttribute('theme');
    if (themeAttr !== null && themeAttr !== '') {
      const idx = parseInt(themeAttr, 10);
      if (idx >= 0 && idx < themeColors.length) {
        baseHex = themeColors[idx];
      }
    }
  }

  if (!baseHex) {
    const indexedAttr = colorEl.getAttribute('indexed');
    if (indexedAttr !== null && indexedAttr !== '') {
      const idx = parseInt(indexedAttr, 10);
      if (idx >= 0 && idx < EXCEL_INDEXED_COLORS.length) {
        baseHex = EXCEL_INDEXED_COLORS[idx];
      }
    }
  }

  if (!baseHex) {
    if (colorEl.getAttribute('auto') === '1' || colorEl.getAttribute('auto') === 'true') {
      return undefined;
    }
    return undefined;
  }

  const tintAttr = colorEl.getAttribute('tint');
  if (tintAttr !== null && tintAttr !== '') {
    const tint = parseFloat(tintAttr);
    if (Number.isFinite(tint)) {
      baseHex = applyOoxmlTint(baseHex, tint);
    }
  }
  return baseHex;
}

function parseThemeColors(themeDoc: Document | null): string[] {
  const colors = [...DEFAULT_OFFICE_THEME_COLORS];
  if (!themeDoc) return colors;

  // Locate a:clrScheme anywhere inside themeElements
  const findClrScheme = (el: Element): Element | null => {
    if (el.localName === 'clrScheme') return el;
    for (let i = 0; i < el.childNodes.length; i++) {
      const n = el.childNodes[i];
      if (n.nodeType === 1) {
        const found = findClrScheme(n as Element);
        if (found) return found;
      }
    }
    return null;
  };

  const clrScheme = findClrScheme(themeDoc.documentElement);
  if (!clrScheme) return colors;

  // Per ECMA-376, styles.xml theme indices map: 0=lt1, 1=dk1, 2=lt2, 3=dk2, 4..9=accent1..6, 10=hlink, 11=folHlink
  const slotMap: Record<string, number> = {
    lt1: 0,
    dk1: 1,
    lt2: 2,
    dk2: 3,
    accent1: 4,
    accent2: 5,
    accent3: 6,
    accent4: 7,
    accent5: 8,
    accent6: 9,
    hlink: 10,
    folHlink: 11,
  };

  for (let i = 0; i < clrScheme.childNodes.length; i++) {
    const node = clrScheme.childNodes[i];
    if (node.nodeType !== 1) continue;
    const el = node as Element;
    const slot = slotMap[el.localName];
    if (slot === undefined) continue;
    const srgb = childByLocalName(el, 'srgbClr');
    const sys = childByLocalName(el, 'sysClr');
    const val = normalizeXlsxRgb(
      srgb?.getAttribute('val') || sys?.getAttribute('lastClr') || sys?.getAttribute('val')
    );
    if (val) colors[slot] = val;
  }

  return colors;
}

function resolveZipPath(baseDir: string, target: string): string {
  const cleaned = target.replace(/\\/g, '/').trim();
  if (cleaned.startsWith('/')) {
    return cleaned.replace(/^\/+/, '');
  }
  const parts = (baseDir ? `${baseDir}/${cleaned}` : cleaned).split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

function normalizeBorderStyle(raw: string | null | undefined): ExcelBorderStyle {
  const s = (raw || '').trim().toLowerCase();
  if (!s || s === 'none') return 'none';
  if (s === 'double') return 'double';
  if (s === 'thick') return 'thick';
  if (
    s === 'medium' ||
    s === 'mediumdashed' ||
    s === 'mediumdashdot' ||
    s === 'mediumdashdotdot' ||
    s === 'slantdashdot'
  ) {
    return s.includes('dash') ? 'dashed' : 'medium';
  }
  if (s === 'dashed' || s === 'dashdot' || s === 'dashdotdot') return 'dashed';
  if (s === 'dotted') return 'dotted';
  if (s === 'hair') return 'thin';
  return 'thin';
}

function hasAnyVisibleBorder(b?: ExcelCellBorders): boolean {
  if (!b) return false;
  return Boolean(
    (b.top && b.top !== 'none') ||
      (b.right && b.right !== 'none') ||
      (b.bottom && b.bottom !== 'none') ||
      (b.left && b.left !== 'none')
  );
}

function excelColWidthToPx(widthChars: number): number {
  if (!Number.isFinite(widthChars) || widthChars <= 0) return 0;
  // Standard Excel 96-DPI conversion (Calibri 11pt MDW = 7px)
  return Math.max(12, Math.floor(((256 * widthChars + Math.floor(128 / 7)) / 256) * 7));
}

interface ParsedFontSpec {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  sizePt?: number;
  color?: string;
}

interface ParsedXfSpec {
  xfId?: number;
  fontId?: number;
  fillId?: number;
  borderId?: number;
  applyFont?: string | null;
  applyFill?: string | null;
  applyBorder?: string | null;
  applyAlignment?: string | null;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'center' | 'bottom';
  wrapText?: boolean;
}

interface ParsedSheetXmlMeta {
  styleMap: Map<string, ExcelCellStyle>;
  hiddenRows: Set<number>;
  hiddenCols: Set<number>;
  rowHeightsPt: Map<number, number>;
  colWidthsPx: Map<number, number>;
  defaultRowHeightPt: number;
  defaultColWidthPx: number;
  merges: ExcelMergeRange[];
}

async function extractXlsxStylesBySheet(
  buffer: ArrayBuffer
): Promise<Map<string, ParsedSheetXmlMeta>> {
  const result = new Map<string, ParsedSheetXmlMeta>();
  const bytes = new Uint8Array(buffer);
  // Check ZIP signature ("PK") so legacy .xls / .csv skip XML extraction cleanly
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return result;
  }
  if (typeof DOMParser === 'undefined') {
    return result;
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return result;
  }

  // Build case-insensitive file lookup so path casing mismatches never drop XML
  const zipByLower = new Map<string, JSZip.JSZipObject>();
  zip.forEach((relPath, fileObj) => {
    if (!fileObj.dir) {
      zipByLower.set(relPath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase(), fileObj);
    }
  });

  const parser = new DOMParser();
  const readXmlDoc = async (path: string): Promise<Document | null> => {
    const normalized = path.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
    const entry = zipByLower.get(normalized);
    if (!entry) return null;
    try {
      const raw = await entry.async('text');
      const cleaned = raw.replace(/^\uFEFF/, '').trimStart();
      const doc = parser.parseFromString(cleaned, 'application/xml');
      if (doc.getElementsByTagName('parsererror').length > 0) {
        return null;
      }
      return doc;
    } catch {
      return null;
    }
  };

  // 1. Read workbook & rels first so we can resolve custom theme/styles paths as well as sheets
  const wbDoc = await readXmlDoc('xl/workbook.xml');
  const relsDoc = await readXmlDoc('xl/_rels/workbook.xml.rels');
  const ridToTarget = new Map<string, string>();
  let stylesPath = 'xl/styles.xml';
  let themePath = 'xl/theme/theme1.xml';

  if (relsDoc) {
    for (const rel of childrenByLocalName(relsDoc.documentElement, 'Relationship')) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      const type = (rel.getAttribute('Type') || '').toLowerCase();
      if (!target) continue;
      const resolved = resolveZipPath('xl', target);
      if (id) ridToTarget.set(id, resolved);
      if (type.endsWith('/styles')) stylesPath = resolved;
      if (type.endsWith('/theme')) themePath = resolved;
    }
  }

  // 2. Parse theme colors (crucial for Office theme + tint shading/borders/text!)
  const themeDoc =
    (await readXmlDoc(themePath)) || (await readXmlDoc('xl/theme/theme1.xml'));
  const themeColors = parseThemeColors(themeDoc);

  // 3. Parse xl/styles.xml (fonts, fills, borders, cellStyleXfs, cellXfs)
  const fonts: ParsedFontSpec[] = [];
  const fills: (string | undefined)[] = [];
  const borders: ExcelCellBorders[] = [];
  const xfs: ExcelCellStyle[] = [];

  const parseXfElement = (xf: Element): ParsedXfSpec => {
    const numAttr = (name: string): number | undefined => {
      const raw = xf.getAttribute(name);
      if (raw === null || raw === '') return undefined;
      const n = parseInt(raw, 10);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    };
    const alignEl = childByLocalName(xf, 'alignment');
    const rawHoriz = (alignEl?.getAttribute('horizontal') || '').toLowerCase();
    const align: 'left' | 'center' | 'right' | undefined =
      rawHoriz === 'center' || rawHoriz === 'centercontinuous'
        ? 'center'
        : rawHoriz === 'right'
        ? 'right'
        : rawHoriz === 'left' || rawHoriz === 'justify' || rawHoriz === 'distributed'
        ? 'left'
        : undefined;
    const rawVert = (alignEl?.getAttribute('vertical') || '').toLowerCase();
    const valign: 'top' | 'center' | 'bottom' | undefined =
      rawVert === 'top'
        ? 'top'
        : rawVert === 'center'
        ? 'center'
        : rawVert === 'bottom'
        ? 'bottom'
        : undefined;
    const wrapAttr = alignEl?.getAttribute('wrapText');
    const wrapText = wrapAttr === '1' || wrapAttr === 'true' ? true : undefined;

    return {
      xfId: numAttr('xfId'),
      fontId: numAttr('fontId'),
      fillId: numAttr('fillId'),
      borderId: numAttr('borderId'),
      applyFont: xf.getAttribute('applyFont'),
      applyFill: xf.getAttribute('applyFill'),
      applyBorder: xf.getAttribute('applyBorder'),
      applyAlignment: xf.getAttribute('applyAlignment'),
      align,
      valign,
      wrapText,
    };
  };

  const stylesDoc =
    (await readXmlDoc(stylesPath)) || (await readXmlDoc('xl/styles.xml'));
  if (stylesDoc) {
    const root = stylesDoc.documentElement;
    const fontsEl = childByLocalName(root, 'fonts');
    if (fontsEl) {
      for (const f of childrenByLocalName(fontsEl, 'font')) {
        const boldEl = childByLocalName(f, 'b');
        const bold = Boolean(
          boldEl && boldEl.getAttribute('val') !== '0' && boldEl.getAttribute('val') !== 'false'
        );
        const italicEl = childByLocalName(f, 'i');
        const italic = Boolean(
          italicEl &&
            italicEl.getAttribute('val') !== '0' &&
            italicEl.getAttribute('val') !== 'false'
        );
        const uEl = childByLocalName(f, 'u');
        const underline = Boolean(
          uEl && uEl.getAttribute('val') !== 'none' && uEl.getAttribute('val') !== '0'
        );
        const szEl = childByLocalName(f, 'sz');
        const szVal = parseFloat(szEl?.getAttribute('val') || '');
        const sizePt = Number.isFinite(szVal) && szVal > 0 ? szVal : undefined;
        const colorEl = childByLocalName(f, 'color');
        const hex = resolveXlsxColor(colorEl, themeColors);
        fonts.push({
          bold,
          italic,
          underline,
          sizePt,
          color: hex && hex !== '#000000' ? hex : undefined,
        });
      }
    }

    const fillsEl = childByLocalName(root, 'fills');
    if (fillsEl) {
      let fillIdx = 0;
      for (const fl of childrenByLocalName(fillsEl, 'fill')) {
        const currentIdx = fillIdx++;
        const pat = childByLocalName(fl, 'patternFill');
        const patType = (pat?.getAttribute('patternType') || '').toLowerCase();
        if (!pat || !patType || patType === 'none') {
          fills.push(undefined);
          continue;
        }
        const fg = childByLocalName(pat, 'fgColor');
        const bg = childByLocalName(pat, 'bgColor');
        const fgHex = resolveXlsxColor(fg, themeColors);
        const bgHex = resolveXlsxColor(bg, themeColors);

        if (patType === 'solid') {
          const hex = fgHex || bgHex;
          fills.push(hex && hex !== '#FFFFFF' ? hex : undefined);
        } else if (currentIdx === 1 && patType === 'gray125' && !fgHex && !bgHex) {
          // Reserved OOXML default slot — do not paint unshaded cells gray
          fills.push(undefined);
        } else if (patType === 'gray125' || patType === 'lightgray' || patType === 'lightgrid') {
          fills.push(blendHexOverWhite(fgHex || '#000000', 0.12));
        } else if (patType === 'gray0625' || patType === 'lighttrellis') {
          fills.push(blendHexOverWhite(fgHex || '#000000', 0.07));
        } else if (patType === 'mediumgray') {
          fills.push(blendHexOverWhite(fgHex || '#000000', 0.28));
        } else if (patType === 'darkgray') {
          fills.push(blendHexOverWhite(fgHex || '#000000', 0.45));
        } else {
          // Other hatched patterns — use subtle tint of fgColor if provided
          fills.push(fgHex && fgHex !== '#FFFFFF' ? blendHexOverWhite(fgHex, 0.18) : bgHex);
        }
      }
    }

    const bordersEl = childByLocalName(root, 'borders');
    if (bordersEl) {
      for (const bd of childrenByLocalName(bordersEl, 'border')) {
        const readSide = (names: string[]) => {
          let sideEl: Element | null = null;
          for (const n of names) {
            sideEl = childByLocalName(bd, n);
            if (sideEl) break;
          }
          if (!sideEl) return { style: 'none' as ExcelBorderStyle, color: undefined };
          const styleAttr = sideEl.getAttribute('style');
          const style = normalizeBorderStyle(styleAttr);
          const colorEl = childByLocalName(sideEl, 'color');
          const color = resolveXlsxColor(colorEl, themeColors);
          return { style, color };
        };

        const t = readSide(['top']);
        const r = readSide(['right', 'end']);
        const b = readSide(['bottom']);
        const l = readSide(['left', 'start']);
        const bObj: ExcelCellBorders = {};
        if (t.style !== 'none') {
          bObj.top = t.style;
          if (t.color && t.color !== '#000000') bObj.topColor = t.color;
        }
        if (r.style !== 'none') {
          bObj.right = r.style;
          if (r.color && r.color !== '#000000') bObj.rightColor = r.color;
        }
        if (b.style !== 'none') {
          bObj.bottom = b.style;
          if (b.color && b.color !== '#000000') bObj.bottomColor = b.color;
        }
        if (l.style !== 'none') {
          bObj.left = l.style;
          if (l.color && l.color !== '#000000') bObj.leftColor = l.color;
        }
        const firstColor = bObj.topColor || bObj.rightColor || bObj.bottomColor || bObj.leftColor;
        if (firstColor) bObj.color = firstColor;
        borders.push(bObj);
      }
    }

    const styleXfsSpecs: ParsedXfSpec[] = [];
    const cellStyleXfsEl = childByLocalName(root, 'cellStyleXfs');
    if (cellStyleXfsEl) {
      for (const xf of childrenByLocalName(cellStyleXfsEl, 'xf')) {
        styleXfsSpecs.push(parseXfElement(xf));
      }
    }

    const cellXfsEl = childByLocalName(root, 'cellXfs');
    if (cellXfsEl) {
      for (const xf of childrenByLocalName(cellXfsEl, 'xf')) {
        const direct = parseXfElement(xf);
        const base =
          direct.xfId !== undefined && direct.xfId < styleXfsSpecs.length
            ? styleXfsSpecs[direct.xfId]
            : undefined;

        const pickId = (
          directId: number | undefined,
          baseId: number | undefined,
          applyFlag: string | null | undefined
        ): number | undefined => {
          if (applyFlag === '0' || applyFlag === 'false') {
            return baseId !== undefined && baseId > 0 ? baseId : directId;
          }
          if (directId !== undefined && (directId > 0 || baseId === undefined)) {
            return directId;
          }
          return baseId !== undefined ? baseId : directId;
        };

        const fontId = pickId(direct.fontId, base?.fontId, direct.applyFont);
        const fillId = pickId(direct.fillId, base?.fillId, direct.applyFill);
        const borderId = pickId(direct.borderId, base?.borderId, direct.applyBorder);

        const font = fontId !== undefined ? fonts[fontId] : undefined;
        const fillHex = fillId !== undefined ? fills[fillId] : undefined;
        const bdr = borderId !== undefined ? borders[borderId] : undefined;

        const align = direct.align ?? (direct.applyAlignment !== '0' ? base?.align : undefined);
        const valign = direct.valign ?? (direct.applyAlignment !== '0' ? base?.valign : undefined);
        const wrapText =
          direct.wrapText ?? (direct.applyAlignment !== '0' ? base?.wrapText : undefined);

        const style: ExcelCellStyle = {};
        if (bdr && hasAnyVisibleBorder(bdr)) style.borders = bdr;
        if (fillHex) style.fillHex = fillHex;
        if (font?.color) style.textHex = font.color;
        if (font?.bold) style.bold = true;
        if (font?.italic) style.italic = true;
        if (font?.underline) style.underline = true;
        if (font?.sizePt) style.fontSizePt = font.sizePt;
        if (align) style.align = align;
        if (valign) style.valign = valign;
        if (wrapText) style.wrapText = true;
        xfs.push(style);
      }
    }
  }

  // 4. Resolve each worksheet XML (using workbook.xml + rels, with index fallback)
  const sheetEntries: { name: string; targetPath: string }[] = [];
  if (wbDoc) {
    const sheetsEl = childByLocalName(wbDoc.documentElement, 'sheets');
    if (sheetsEl) {
      let sheetIdx = 0;
      for (const sh of childrenByLocalName(sheetsEl, 'sheet')) {
        sheetIdx++;
        const sheetName = sh.getAttribute('name');
        const rId =
          sh.getAttribute('r:id') ||
          sh.getAttributeNS(
            'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
            'id'
          ) ||
          sh.getAttribute('id');
        if (!sheetName) continue;
        const targetPath = (rId && ridToTarget.get(rId)) || `xl/worksheets/sheet${sheetIdx}.xml`;
        sheetEntries.push({ name: sheetName, targetPath });
      }
    }
  }

  for (const { name: sheetName, targetPath } of sheetEntries) {
    const wsDoc = await readXmlDoc(targetPath);
    if (!wsDoc) continue;

    const wsRoot = wsDoc.documentElement;
    const styleMap = new Map<string, ExcelCellStyle>();
    const hiddenRows = new Set<number>();
    const hiddenCols = new Set<number>();
    const rowHeightsPt = new Map<number, number>();
    const colWidthsPx = new Map<number, number>();
    const colStyleIdx = new Map<number, number>();
    const merges: ExcelMergeRange[] = [];

    const fmtPr = childByLocalName(wsRoot, 'sheetFormatPr');
    const rawDefRowH = parseFloat(fmtPr?.getAttribute('defaultRowHeight') || '');
    const defaultRowHeightPt =
      Number.isFinite(rawDefRowH) && rawDefRowH > 0 ? rawDefRowH : 15;
    const rawDefColW = parseFloat(fmtPr?.getAttribute('defaultColWidth') || '');
    const defaultColWidthPx =
      Number.isFinite(rawDefColW) && rawDefColW > 0
        ? excelColWidthToPx(rawDefColW)
        : 64;

    const colsEl = childByLocalName(wsRoot, 'cols');
    if (colsEl) {
      for (const colEl of childrenByLocalName(colsEl, 'col')) {
        const minC = parseInt(colEl.getAttribute('min') || '1', 10) - 1;
        const maxC = parseInt(colEl.getAttribute('max') || '1', 10) - 1;
        const isHidden =
          colEl.getAttribute('hidden') === '1' || colEl.getAttribute('hidden') === 'true';
        const wAttr = parseFloat(colEl.getAttribute('width') || '');
        const wPx = Number.isFinite(wAttr) && wAttr > 0 ? excelColWidthToPx(wAttr) : 0;
        const sAttr = colEl.getAttribute('style');
        const colStyle = sAttr !== null && sAttr !== '' ? parseInt(sAttr, 10) : NaN;

        const cappedMax = Math.min(maxC, minC + 500);
        for (let c = minC; c <= cappedMax; c++) {
          if (c < 0) continue;
          if (isHidden || (Number.isFinite(wAttr) && wAttr === 0)) {
            hiddenCols.add(c);
          } else if (wPx > 0) {
            colWidthsPx.set(c, wPx);
          }
          if (Number.isFinite(colStyle) && colStyle >= 0 && colStyle < xfs.length) {
            colStyleIdx.set(c, colStyle);
          }
        }
      }
    }

    const sheetDataEl = childByLocalName(wsRoot, 'sheetData');
    if (sheetDataEl) {
      let runningRow1 = 0;
      for (const rowEl of childrenByLocalName(sheetDataEl, 'row')) {
        const rowAttr = parseInt(rowEl.getAttribute('r') || '0', 10);
        const rowNum1 = rowAttr > 0 ? rowAttr : runningRow1 + 1;
        runningRow1 = rowNum1;
        const rIdx0 = rowNum1 - 1;

        const isHidden =
          rowEl.getAttribute('hidden') === '1' || rowEl.getAttribute('hidden') === 'true';
        const htAttr = parseFloat(rowEl.getAttribute('ht') || '');
        if (isHidden || (Number.isFinite(htAttr) && htAttr === 0)) {
          hiddenRows.add(rIdx0);
        } else if (Number.isFinite(htAttr) && htAttr > 0) {
          rowHeightsPt.set(rIdx0, htAttr);
        }

        const rowSAttr = rowEl.getAttribute('s');
        const rowStyleIdx =
          rowSAttr !== null && rowSAttr !== '' ? parseInt(rowSAttr, 10) : NaN;
        const rowDefaultStyle =
          Number.isFinite(rowStyleIdx) && rowStyleIdx >= 0 && rowStyleIdx < xfs.length
            ? xfs[rowStyleIdx]
            : undefined;

        let runningCol0 = -1;
        for (const cEl of childrenByLocalName(rowEl, 'c')) {
          const ref = cEl.getAttribute('r');
          let addrR = rIdx0;
          let addrC = runningCol0 + 1;
          if (ref) {
            try {
              const decoded = XLSX.utils.decode_cell(ref);
              addrR = decoded.r;
              addrC = decoded.c;
            } catch {
              // Fall back to sequential coordinates
            }
          }
          runningCol0 = addrC;

          const sAttr = cEl.getAttribute('s');
          let st: ExcelCellStyle | undefined;
          if (sAttr !== null && sAttr !== '') {
            const sIdx = parseInt(sAttr, 10);
            if (Number.isFinite(sIdx) && sIdx >= 0 && sIdx < xfs.length) {
              st = xfs[sIdx];
            }
          } else if (rowDefaultStyle) {
            st = rowDefaultStyle;
          } else {
            const cs = colStyleIdx.get(addrC);
            if (cs !== undefined) st = xfs[cs];
          }

          if (st && Object.keys(st).length > 0) {
            styleMap.set(`${addrR}:${addrC}`, st);
          }
        }
      }
    }

    const mergesEl = childByLocalName(wsRoot, 'mergeCells');
    if (mergesEl) {
      for (const mc of childrenByLocalName(mergesEl, 'mergeCell')) {
        const ref = mc.getAttribute('ref');
        if (!ref) continue;
        try {
          const rng = XLSX.utils.decode_range(ref);
          merges.push({ r1: rng.s.r, c1: rng.s.c, r2: rng.e.r, c2: rng.e.c });
        } catch {
          // Skip invalid merge range
        }
      }
    }

    result.set(sheetName, {
      styleMap,
      hiddenRows,
      hiddenCols,
      rowHeightsPt,
      colWidthsPx,
      defaultRowHeightPt,
      defaultColWidthPx,
      merges,
    });
  }

  return result;
}

const MAX_EXCEL_BYTES = 25 * 1024 * 1024;

export async function parseExcelFile(
  buffer: ArrayBuffer
): Promise<ExcelSheetParsed[]> {
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_EXCEL_BYTES) {
    throw new Error('EXCEL_FILE_TOO_LARGE');
  }
  const wb = XLSX.read(buffer, { type: 'array' });
  const xmlMetaBySheet = await extractXlsxStylesBySheet(buffer);
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (mCtx) {
    mCtx.font = '400 15px "Calibri", "Arial", "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  }

  return wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const meta = xmlMetaBySheet.get(name);
    const refStr = ws?.['!ref'];
    if (!ws || !refStr) {
      return { name, rows: [], colWidthsPx: [] };
    }

    const range = XLSX.utils.decode_range(refStr);
    // Use raw:false so dates/currencies display exactly like Excel instead of raw serial numbers
    const raw = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(ws, {
      header: 1,
      defval: '',
      raw: false,
      blankrows: true,
    });

    const rawMerges: ExcelMergeRange[] =
      meta?.merges && meta.merges.length > 0
        ? meta.merges
        : (ws['!merges'] || []).map((m) => ({
            r1: m.s.r,
            c1: m.s.c,
            r2: m.e.r,
            c2: m.e.c,
          }));

    const rowHasText = (absRow: number): boolean => {
      const relR = absRow - range.s.r;
      if (relR < 0 || relR >= raw.length) return false;
      if (meta?.hiddenRows.has(absRow)) return false;
      const arr = raw[relR];
      if (!arr) return false;
      for (let c = 0; c < arr.length; c++) {
        const absC = range.s.c + c;
        if (meta?.hiddenCols.has(absC)) continue;
        if (String(arr[c] ?? '').trim() !== '') return true;
      }
      return false;
    };

    // Trim leading & trailing empty rows without pulling in 500 blank template rows
    let firstRow = range.s.r;
    while (firstRow <= range.e.r && !rowHasText(firstRow)) firstRow++;
    let lastRow = range.e.r;
    while (lastRow >= firstRow && !rowHasText(lastRow)) lastRow--;

    if (lastRow < firstRow) {
      return { name, rows: [], colWidthsPx: [] };
    }

    // Extend bounds slightly if a merge range overlaps an active edge row (e.g. blank signature row inside merged box)
    for (const m of rawMerges) {
      if (m.r1 <= lastRow && m.r2 > lastRow && m.r2 - lastRow <= 12) {
        lastRow = Math.min(range.e.r, m.r2);
      }
    }

    // Collect visible rows within [firstRow..lastRow]
    const visibleAbsRows: number[] = [];
    for (let r = firstRow; r <= lastRow; r++) {
      if (meta?.hiddenRows.has(r)) continue;
      visibleAbsRows.push(r);
    }

    // Find true first & last columns containing text, border, shading, or merge overlap
    let firstCol = range.e.c + 1;
    let lastCol = range.s.c - 1;
    for (const absR of visibleAbsRows) {
      const relR = absR - range.s.r;
      const arr = raw[relR] || [];
      for (let absC = range.s.c; absC <= range.e.c; absC++) {
        if (meta?.hiddenCols.has(absC)) continue;
        const val = arr[absC - range.s.c];
        const hasTxt = String(val ?? '').trim() !== '';
        const st = meta?.styleMap.get(`${absR}:${absC}`);
        const hasBdr = hasAnyVisibleBorder(st?.borders);
        const hasFill = Boolean(st?.fillHex);
        if (hasTxt || hasBdr || hasFill) {
          if (absC < firstCol) firstCol = absC;
          if (absC > lastCol) lastCol = absC;
        }
      }
    }
    for (const m of rawMerges) {
      if (m.r2 >= firstRow && m.r1 <= lastRow) {
        if (m.c1 < firstCol) firstCol = m.c1;
        if (m.c2 > lastCol) lastCol = m.c2;
      }
    }

    if (lastCol < firstCol || visibleAbsRows.length === 0) {
      return { name, rows: [], colWidthsPx: [] };
    }

    const visibleAbsCols: number[] = [];
    for (let c = firstCol; c <= lastCol; c++) {
      if (meta?.hiddenCols.has(c)) continue;
      visibleAbsCols.push(c);
    }

    const rowIndexMap = new Map<number, number>();
    visibleAbsRows.forEach((absR, idx) => rowIndexMap.set(absR, idx));
    const colIndexMap = new Map<number, number>();
    visibleAbsCols.forEach((absC, idx) => colIndexMap.set(absC, idx));

    const maxCols = visibleAbsCols.length;
    const normalizedRows: string[][] = [];
    const normalizedStyles: (ExcelCellStyle | null)[][] = [];
    const normalizedRowHeightsPt: number[] = [];
    const wsRows = ws['!rows'] || [];
    const defaultRowHeightPt = meta?.defaultRowHeightPt ?? 15;
    let hasNativeBorders = false;

    for (const absR of visibleAbsRows) {
      const relR = absR - range.s.r;
      const srcRow = raw[relR] || [];
      const rowTexts = new Array<string>(maxCols).fill('');
      const rowStyles = new Array<ExcelCellStyle | null>(maxCols).fill(null);

      for (let cIdx = 0; cIdx < maxCols; cIdx++) {
        const absC = visibleAbsCols[cIdx];
        const val = srcRow[absC - range.s.c];
        rowTexts[cIdx] = val === null || val === undefined ? '' : String(val);
        const st = meta?.styleMap.get(`${absR}:${absC}`) ?? null;
        if (st?.borders && hasAnyVisibleBorder(st.borders)) {
          hasNativeBorders = true;
        }
        rowStyles[cIdx] = st;
      }

      const xmlRowH = meta?.rowHeightsPt.get(absR);
      const sheetJsRow = wsRows[absR];
      const sjHpt =
        sheetJsRow?.hpt && sheetJsRow.hpt > 0
          ? sheetJsRow.hpt
          : sheetJsRow?.hpx && sheetJsRow.hpx > 0
          ? sheetJsRow.hpx * 0.75
          : 0;
      const rowH = xmlRowH && xmlRowH > 0 ? xmlRowH : sjHpt > 0 ? sjHpt : defaultRowHeightPt;

      normalizedRows.push(rowTexts);
      normalizedStyles.push(rowStyles);
      normalizedRowHeightsPt.push(rowH);
    }

    // Remap merged ranges onto visible, trimmed coordinates
    const normalizedMerges: ExcelMergeRange[] = [];
    for (const m of rawMerges) {
      const mappedRows: number[] = [];
      for (let r = Math.max(firstRow, m.r1); r <= Math.min(lastRow, m.r2); r++) {
        const idx = rowIndexMap.get(r);
        if (idx !== undefined) mappedRows.push(idx);
      }
      const mappedCols: number[] = [];
      for (let c = Math.max(firstCol, m.c1); c <= Math.min(lastCol, m.c2); c++) {
        const idx = colIndexMap.get(c);
        if (idx !== undefined) mappedCols.push(idx);
      }
      if (mappedRows.length > 0 && mappedCols.length > 0) {
        const r1 = mappedRows[0];
        const r2 = mappedRows[mappedRows.length - 1];
        const c1 = mappedCols[0];
        const c2 = mappedCols[mappedCols.length - 1];
        if (r2 > r1 || c2 > c1) {
          normalizedMerges.push({ r1, c1, r2, c2 });
        }
      }
    }

    // Build lookup of merged cells so wide merged title text doesn't inflate column 0
    const mergedCellKeys = new Set<string>();
    for (const m of normalizedMerges) {
      if (m.c2 > m.c1) {
        for (let r = m.r1; r <= m.r2; r++) {
          for (let c = m.c1; c <= m.c2; c++) {
            mergedCellKeys.add(`${r}:${c}`);
          }
        }
      }
    }

    // Respect exact native Excel column widths; measure text ONLY when native column width is missing
    const wsCols = ws['!cols'] || [];
    const colWidthsPx = new Array<number>(maxCols).fill(meta?.defaultColWidthPx ?? 64);
    for (let c = 0; c < maxCols; c++) {
      const absC = visibleAbsCols[c];
      const xmlW = meta?.colWidthsPx.get(absC) || 0;
      const nativeCol = wsCols[absC];
      const sjPx = nativeCol?.wpx
        ? nativeCol.wpx
        : nativeCol?.wch
        ? excelColWidthToPx(nativeCol.wch)
        : 0;
      const nativePx = xmlW > 0 ? xmlW : sjPx;

      if (nativePx >= 12) {
        colWidthsPx[c] = Math.min(560, nativePx);
      } else {
        let maxW = 48;
        for (let r = 0; r < Math.min(normalizedRows.length, 150); r++) {
          if (mergedCellKeys.has(`${r}:${c}`)) continue;
          const txt = normalizedRows[r][c];
          if (!txt) continue;
          const firstLine = txt.split(/\r?\n/)[0] || txt;
          const measured = mCtx ? mCtx.measureText(firstLine).width : firstLine.length * 8.5;
          maxW = Math.max(maxW, Math.min(340, measured + 16));
        }
        colWidthsPx[c] = maxW;
      }
    }

    return {
      name,
      rows: normalizedRows,
      colWidthsPx,
      rowHeightsPt: normalizedRowHeightsPt,
      defaultRowHeightPt,
      styles: meta ? normalizedStyles : undefined,
      merges: normalizedMerges.length > 0 ? normalizedMerges : undefined,
      hasNativeBorders,
    };
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLinesLimit = 8,
  shouldWrap = true
): string[] {
  if (!text) return [];
  const paragraphs = text.split(/\r?\n/);
  if (!shouldWrap) {
    return paragraphs.slice(0, maxLinesLimit);
  }
  if (maxWidth <= 8) return paragraphs.slice(0, maxLinesLimit);

  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        if (ctx.measureText(word).width > maxWidth) {
          let slice = '';
          for (const ch of word) {
            if (ctx.measureText(slice + ch).width > maxWidth && slice) {
              lines.push(slice);
              slice = ch;
            } else {
              slice += ch;
            }
          }
          current = slice;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines.slice(0, maxLinesLimit);
}

function strokeBorderSegment(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  style: ExcelBorderStyle,
  color: string
) {
  if (!style || style === 'none') return;
  const isHoriz = Math.abs(y1 - y2) < 0.5;
  const sx1 = isHoriz ? Math.round(x1) : Math.round(x1) + 0.5;
  const sx2 = isHoriz ? Math.round(x2) : Math.round(x2) + 0.5;
  const sy1 = isHoriz ? Math.round(y1) + 0.5 : Math.round(y1);
  const sy2 = isHoriz ? Math.round(y2) + 0.5 : Math.round(y2);

  ctx.save();
  ctx.strokeStyle = color || '#000000';
  ctx.lineCap = 'square';
  if (style === 'dashed') {
    ctx.setLineDash([9, 5]);
    ctx.lineWidth = 2.2;
  } else if (style === 'dotted') {
    ctx.setLineDash([2.8, 3.5]);
    ctx.lineWidth = 2.0;
  } else if (style === 'thick') {
    ctx.lineWidth = 5.4;
  } else if (style === 'medium') {
    ctx.lineWidth = 3.8;
  } else {
    // Crisp ~0.55pt Excel thin border at 300 DPI
    ctx.lineWidth = 2.2;
  }

  if (style === 'double') {
    const off = 2.6;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (isHoriz) {
      ctx.moveTo(sx1, sy1 - off);
      ctx.lineTo(sx2, sy2 - off);
      ctx.moveTo(sx1, sy1 + off);
      ctx.lineTo(sx2, sy2 + off);
    } else {
      ctx.moveTo(sx1 - off, sy1);
      ctx.lineTo(sx2 - off, sy2);
      ctx.moveTo(sx1 + off, sy1);
      ctx.lineTo(sx2 + off, sy2);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(sx1, sy1);
  ctx.lineTo(sx2, sy2);
  ctx.stroke();
  ctx.restore();
}

export function buildExcelA4Sheets(
  sheet: ExcelSheetParsed | null,
  settings: ExcelSettings,
  paperSize: PaperSize = 'A4'
): PreparedA4Sheet[] {
  if (!sheet || sheet.rows.length === 0 || sheet.colWidthsPx.length === 0) return [];

  const PT_TO_CSS_PX = 96 / 72; // 1.3333 px per pt at standard 96 DPI Excel screen scale
  const colCount = sheet.colWidthsPx.length;
  const defaultRowHeightPt = sheet.defaultRowHeightPt ?? 15;
  const nativeRowHeightsPx = sheet.rows.map((_, idx) => {
    const pt = sheet.rowHeightsPt?.[idx];
    return (pt && pt > 0 ? pt : defaultRowHeightPt) * PT_TO_CSS_PX;
  });

  const totalNativeWidth = sheet.colWidthsPx.reduce((a, b) => a + b, 0);
  const totalNativeHeight = nativeRowHeightsPx.reduce((a, b) => a + b, 0);
  const sheetAspect = totalNativeWidth / Math.max(1, totalNativeHeight);

  // Determine sheet's modal (most common) Excel body font size in pt
  const fontSizeCounts = new Map<number, number>();
  if (sheet.styles) {
    for (const rowStyles of sheet.styles) {
      if (!rowStyles) continue;
      for (const st of rowStyles) {
        if (st?.fontSizePt && st.fontSizePt >= 5 && st.fontSizePt <= 48) {
          const rounded = Math.round(st.fontSizePt * 2) / 2;
          fontSizeCounts.set(rounded, (fontSizeCounts.get(rounded) || 0) + 1);
        }
      }
    }
  }
  let bodyFontPt = 11;
  let bestCount = 0;
  fontSizeCounts.forEach((cnt, pt) => {
    if (cnt > bestCount) {
      bestCount = cnt;
      bodyFontPt = pt;
    }
  });

  // Smart auto-orientation based on actual sheet aspect ratio
  const orientation: 'portrait' | 'landscape' =
    settings.orientation === 'auto'
      ? sheetAspect >= 1.15 || totalNativeWidth > 760
        ? 'landscape'
        : 'portrait'
      : settings.orientation;

  // Render Excel at crisp 300 DPI (1.5x over base 200 DPI) + lossless PNG
  const EXCEL_DPI_SCALE = 1.5;
  const { w: baseW, h: baseH } = getPaperPixels(paperSize, orientation === 'landscape');
  const sheetW = Math.round(baseW * EXCEL_DPI_SCALE);
  const sheetH = Math.round(baseH * EXCEL_DPI_SCALE);
  const margin = Math.round(settings.marginMm * MM_TO_PX * EXCEL_DPI_SCALE);
  const printableW = sheetW - margin * 2;
  const printableH = sheetH - margin * 2;

  // Build merge lookup maps so merged cells span cleanly without internal lines
  const merges = sheet.merges || [];
  const mergeByAnchor = new Map<string, ExcelMergeRange>();
  const mergedSlaveSet = new Set<string>();
  for (const m of merges) {
    mergeByAnchor.set(`${m.r1}:${m.c1}`, m);
    for (let r = m.r1; r <= m.r2; r++) {
      for (let c = m.c1; c <= m.c2; c++) {
        if (r !== m.r1 || c !== m.c1) {
          mergedSlaveSet.add(`${r}:${c}`);
        }
      }
    }
  }

  // Uniform scale converting 96-DPI native Excel coordinates -> 300-DPI canvas pixels
  // (300 / 96 = 3.125 exact native 100% print scale!)
  const NATIVE_PRINT_SCALE = 3.125;
  let uniformScale = NATIVE_PRINT_SCALE * Math.max(0.75, Math.min(1.8, settings.fontScale));

  if (settings.fitAllColumns && totalNativeWidth > 0) {
    const widthFitScale = printableW / totalNativeWidth;
    if (settings.fillFullPage) {
      // Scale uniformly up to fit width nicely without distorting proportions
      uniformScale = Math.min(widthFitScale, NATIVE_PRINT_SCALE * 1.45) * settings.fontScale;
      if (uniformScale * totalNativeWidth > printableW) {
        uniformScale = widthFitScale;
      }
    } else if (uniformScale * totalNativeWidth > printableW) {
      uniformScale = widthFitScale;
    }
  }

  if (settings.fitEntireSheet && totalNativeHeight > 0) {
    const heightFitScale = printableH / totalNativeHeight;
    uniformScale = Math.min(uniformScale, heightFitScale);
  }

  const finalColWidths = sheet.colWidthsPx.map((w) => w * uniformScale);
  const colStarts: number[] = [];
  let runningX = 0;
  for (let c = 0; c < finalColWidths.length; c++) {
    colStarts.push(runningX);
    runningX += finalColWidths[c];
  }

  const EXCEL_FONT_FAMILY = '"Calibri", "Arial", "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;

  const cellPadX = Math.max(4, Math.round(4.5 * uniformScale));
  const cellPadY = Math.max(2, Math.round(2.5 * uniformScale));

  // Build exact row layouts honoring Excel's native row heights, font sizes, wrapping, & line breaks
  const rowLayouts = sheet.rows.map((row, rIdx) => {
    const rowStyles = sheet.styles?.[rIdx];
    const nativeH = nativeRowHeightsPx[rIdx] * uniformScale;
    let requiredH = nativeH;

    const cellInfos = row.map((val, cIdx) => {
      if (mergedSlaveSet.has(`${rIdx}:${cIdx}`)) {
        return { lines: [] as string[], fontPx: bodyFontPt * PT_TO_CSS_PX * uniformScale, lineH: 0 };
      }
      const st = rowStyles?.[cIdx];
      const pt = st?.fontSizePt && st.fontSizePt > 0 ? st.fontSizePt : bodyFontPt;
      const fontPx = Math.max(5 * EXCEL_DPI_SCALE, pt * PT_TO_CSS_PX * uniformScale);
      const lineH = fontPx * 1.24;

      if (!val) {
        return { lines: [] as string[], fontPx, lineH };
      }

      const merge = mergeByAnchor.get(`${rIdx}:${cIdx}`);
      const endCol = merge ? Math.min(colCount - 1, merge.c2) : cIdx;
      let spanW = 0;
      for (let cc = cIdx; cc <= endCol; cc++) spanW += finalColWidths[cc] ?? 64;
      const avail = Math.max(6, spanW - cellPadX * 2);

      const weight = st?.bold ? '700' : '400';
      const stylePrefix = st?.italic ? 'italic ' : '';
      mCtx.font = `${stylePrefix}${weight} ${fontPx}px ${EXCEL_FONT_FAMILY}`;

      const hasExplicitBreak = val.includes('\n');
      const nextColHasContent =
        endCol + 1 < colCount && String(row[endCol + 1] ?? '').trim() !== '';
      const shouldWrap =
        Boolean(st?.wrapText) ||
        hasExplicitBreak ||
        (nextColHasContent && mCtx.measureText(val).width > avail + 2);

      const lines = wrapTextLines(mCtx, val, avail, 12, shouldWrap);
      if (!merge || merge.r2 === merge.r1) {
        const needed = lines.length * lineH + cellPadY * 2;
        if (st?.wrapText || hasExplicitBreak) {
          requiredH = Math.max(requiredH, needed);
        }
      }
      return { lines, fontPx, lineH };
    });

    return { rIdx, cellInfos, height: requiredH };
  });

  // If fitEntireSheet is enabled and wrapped rows pushed total height past printableH, scale heights cleanly
  if (settings.fitEntireSheet) {
    const sumH = rowLayouts.reduce((s, r) => s + r.height, 0);
    if (sumH > printableH && sumH > 0) {
      const shrink = printableH / sumH;
      for (const r of rowLayouts) {
        r.height *= shrink;
      }
    }
  }

  // Paginate rows across A4/A3 sheets
  const headerLayout = rowLayouts[0];
  const pagesRows: typeof rowLayouts[] = [];
  let currentRows: typeof rowLayouts = [];
  let currentY = 0;

  if (settings.fitEntireSheet) {
    pagesRows.push(rowLayouts);
  } else {
    for (let r = 0; r < rowLayouts.length; r++) {
      const rowObj = rowLayouts[r];
      if (currentY + rowObj.height > printableH && currentRows.length > 0) {
        pagesRows.push(currentRows);
        currentRows = [];
        currentY = 0;
        if (settings.repeatHeader && r > 0 && headerLayout) {
          currentRows.push(headerLayout);
          currentY += headerLayout.height;
        }
      }
      currentRows.push(rowObj);
      currentY += rowObj.height;
    }
    if (currentRows.length > 0) pagesRows.push(currentRows);
  }

  const totalTableW = Math.min(printableW, finalColWidths.reduce((a, b) => a + b, 0));
  const tableStartX = margin + Math.max(0, Math.round((printableW - totalTableW) / 2));

  // For .xlsx (styles parsed), show ONLY real customer borders unless user checks showGridlines.
  // For legacy .xls / .csv (no XML style data possible), show clean faint gridlines so tables stay legible.
  const hasParsedXlsxStyles = Boolean(sheet.styles);
  const forceAllGridlines = Boolean(settings.showGridlines);
  const drawFallbackGridlines = !hasParsedXlsxStyles && !forceAllGridlines;

  return pagesRows.map((pageRows, pageIndex) => {
    const canvas = document.createElement('canvas');
    canvas.width = sheetW;
    canvas.height = sheetH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sheetW, sheetH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(margin - 4, margin - 4, printableW + 8, printableH + 8);
    ctx.clip();

    const pageRowPos = new Map<number, { y: number; height: number }>();
    let yCursor = margin;
    const pageRowSlices = pageRows.map((rowObj) => {
      const y = yCursor;
      if (!pageRowPos.has(rowObj.rIdx)) {
        pageRowPos.set(rowObj.rIdx, { y, height: rowObj.height });
      }
      yCursor += rowObj.height;
      return { rowObj, y };
    });

    // Pass 1: Background fills / shading
    for (const { rowObj, y } of pageRowSlices) {
      const rowStyles = sheet.styles?.[rowObj.rIdx];
      for (let cIdx = 0; cIdx < colCount; cIdx++) {
        if (mergedSlaveSet.has(`${rowObj.rIdx}:${cIdx}`)) continue;
        const merge = mergeByAnchor.get(`${rowObj.rIdx}:${cIdx}`);
        const endCol = merge ? Math.min(colCount - 1, merge.c2) : cIdx;
        const x = tableStartX + (colStarts[cIdx] ?? 0);
        if (x >= tableStartX + totalTableW) break;

        let spanW = 0;
        for (let cc = cIdx; cc <= endCol; cc++) spanW += finalColWidths[cc] ?? 64;
        const clippedW = Math.min(spanW, tableStartX + totalTableW - x);

        let spanH = rowObj.height;
        if (merge && merge.r2 > merge.r1) {
          spanH = 0;
          for (let rr = merge.r1; rr <= merge.r2; rr++) {
            const p = pageRowPos.get(rr);
            if (p) spanH += p.height;
          }
          if (spanH <= 0) spanH = rowObj.height;
        }

        const st = rowStyles?.[cIdx];
        if (st?.fillHex) {
          ctx.fillStyle = st.fillHex;
          ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(clippedW) + 1, Math.ceil(spanH) + 1);
        }
      }
    }

    // Pass 2: Cell text (normal 400 weight, bold 700, native pt sizes, Excel vertical alignment)
    for (const { rowObj, y } of pageRowSlices) {
      const rowStyles = sheet.styles?.[rowObj.rIdx];
      for (let cIdx = 0; cIdx < colCount; cIdx++) {
        if (mergedSlaveSet.has(`${rowObj.rIdx}:${cIdx}`)) continue;
        const info = rowObj.cellInfos[cIdx];
        if (!info || info.lines.length === 0) continue;

        const merge = mergeByAnchor.get(`${rowObj.rIdx}:${cIdx}`);
        const endCol = merge ? Math.min(colCount - 1, merge.c2) : cIdx;
        const x = tableStartX + (colStarts[cIdx] ?? 0);
        if (x >= tableStartX + totalTableW) break;

        let spanW = 0;
        for (let cc = cIdx; cc <= endCol; cc++) spanW += finalColWidths[cc] ?? 64;
        const clippedW = Math.min(spanW, tableStartX + totalTableW - x);

        let spanH = rowObj.height;
        if (merge && merge.r2 > merge.r1) {
          spanH = 0;
          for (let rr = merge.r1; rr <= merge.r2; rr++) {
            const p = pageRowPos.get(rr);
            if (p) spanH += p.height;
          }
          if (spanH <= 0) spanH = rowObj.height;
        }

        const st = rowStyles?.[cIdx];
        const weight = st?.bold ? '700' : '400';
        const stylePrefix = st?.italic ? 'italic ' : '';
        ctx.font = `${stylePrefix}${weight} ${info.fontPx}px ${EXCEL_FONT_FAMILY}`;
        ctx.fillStyle = st?.textHex || '#000000';

        const rawText = info.lines.join(' ').trim();
        const isNumeric = /^-?[\d,.%₹$\s/-]+$/.test(rawText) && /\d/.test(rawText);
        const align = st?.align || (isNumeric && !merge ? 'right' : 'left');
        const valign = st?.valign || 'bottom';
        ctx.textAlign = align;

        const textX =
          align === 'center'
            ? x + clippedW / 2
            : align === 'right'
            ? x + clippedW - cellPadX
            : x + cellPadX;

        const textBlockH = info.lines.length * info.lineH;
        const firstBaselineY =
          valign === 'top'
            ? y + cellPadY + info.fontPx * 0.86
            : valign === 'center'
            ? y + (spanH - textBlockH) / 2 + info.fontPx * 0.88
            : y + spanH - cellPadY - (info.lines.length - 1) * info.lineH - info.fontPx * 0.16;

        // Allow subtle horizontal overflow onto empty adjacent cells just like Excel when not wrapped
        const nextOccupied =
          !merge && endCol + 1 < colCount && String(sheet.rows[rowObj.rIdx]?.[endCol + 1] ?? '').trim() !== '';
        const shouldClipRight = Boolean(st?.wrapText) || Boolean(merge) || nextOccupied || align !== 'left';
        ctx.save();
        if (shouldClipRight) {
          ctx.beginPath();
          ctx.rect(x + 1, y + 1, Math.max(0, clippedW - 2), Math.max(0, spanH - 2));
          ctx.clip();
        } else {
          ctx.beginPath();
          ctx.rect(x + 1, y + 1, Math.max(0, tableStartX + totalTableW - x), Math.max(0, spanH - 2));
          ctx.clip();
        }

        info.lines.forEach((ln, li) => {
          const ly = firstBaselineY + li * info.lineH;
          ctx.fillText(ln, textX, ly);
          if (st?.underline && ln.trim()) {
            const w = ctx.measureText(ln).width;
            const ux =
              align === 'center' ? textX - w / 2 : align === 'right' ? textX - w : textX;
            ctx.strokeStyle = st.textHex || '#000000';
            ctx.lineWidth = Math.max(1.2, info.fontPx * 0.06);
            ctx.beginPath();
            ctx.moveTo(ux, ly + info.fontPx * 0.14);
            ctx.lineTo(ux + w, ly + info.fontPx * 0.14);
            ctx.stroke();
          }
        });
        ctx.restore();
      }
    }

    // Pass 3: Draw ONLY real customer Excel borders (plus optional gridlines when requested or for legacy .xls/.csv)
    for (const { rowObj, y } of pageRowSlices) {
      const rowStyles = sheet.styles?.[rowObj.rIdx];
      for (let cIdx = 0; cIdx < colCount; cIdx++) {
        if (mergedSlaveSet.has(`${rowObj.rIdx}:${cIdx}`)) continue;
        const merge = mergeByAnchor.get(`${rowObj.rIdx}:${cIdx}`);
        const endCol = merge ? Math.min(colCount - 1, merge.c2) : cIdx;
        const x = tableStartX + (colStarts[cIdx] ?? 0);
        if (x >= tableStartX + totalTableW) break;

        let spanW = 0;
        for (let cc = cIdx; cc <= endCol; cc++) spanW += finalColWidths[cc] ?? 64;
        const clippedW = Math.min(spanW, tableStartX + totalTableW - x);

        let spanH = rowObj.height;
        if (merge && merge.r2 > merge.r1) {
          spanH = 0;
          for (let rr = merge.r1; rr <= merge.r2; rr++) {
            const p = pageRowPos.get(rr);
            if (p) spanH += p.height;
          }
          if (spanH <= 0) spanH = rowObj.height;
        }

        if (forceAllGridlines || drawFallbackGridlines) {
          ctx.strokeStyle = forceAllGridlines ? '#475569' : '#cbd5e1';
          ctx.lineWidth = forceAllGridlines ? 1.5 : 1.2;
          ctx.strokeRect(
            Math.round(x) + 0.5,
            Math.round(y) + 0.5,
            Math.round(clippedW),
            Math.round(spanH)
          );
        }

        if (merge) {
          const anchorBdr = sheet.styles?.[merge.r1]?.[merge.c1]?.borders;
          for (let cc = merge.c1; cc <= endCol; cc++) {
            const segX = tableStartX + (colStarts[cc] ?? 0);
            const segW = Math.min(finalColWidths[cc] ?? 64, tableStartX + totalTableW - segX);
            const topBdr = sheet.styles?.[merge.r1]?.[cc]?.borders ?? anchorBdr;
            if (topBdr?.top && topBdr.top !== 'none') {
              strokeBorderSegment(
                ctx,
                segX,
                y,
                segX + segW,
                y,
                topBdr.top,
                topBdr.topColor || topBdr.color || '#000000'
              );
            }
            const botBdr = sheet.styles?.[merge.r2]?.[cc]?.borders ?? anchorBdr;
            if (botBdr?.bottom && botBdr.bottom !== 'none') {
              strokeBorderSegment(
                ctx,
                segX,
                y + spanH,
                segX + segW,
                y + spanH,
                botBdr.bottom,
                botBdr.bottomColor || botBdr.color || '#000000'
              );
            }
          }
          let ry = y;
          for (let rr = merge.r1; rr <= merge.r2; rr++) {
            const rp = pageRowPos.get(rr);
            if (!rp) continue;
            const leftBdr = sheet.styles?.[rr]?.[merge.c1]?.borders ?? anchorBdr;
            if (leftBdr?.left && leftBdr.left !== 'none') {
              strokeBorderSegment(
                ctx,
                x,
                ry,
                x,
                ry + rp.height,
                leftBdr.left,
                leftBdr.leftColor || leftBdr.color || '#000000'
              );
            }
            const rightBdr = sheet.styles?.[rr]?.[endCol]?.borders ?? anchorBdr;
            if (rightBdr?.right && rightBdr.right !== 'none') {
              strokeBorderSegment(
                ctx,
                x + clippedW,
                ry,
                x + clippedW,
                ry + rp.height,
                rightBdr.right,
                rightBdr.rightColor || rightBdr.color || '#000000'
              );
            }
            ry += rp.height;
          }
        } else {
          const b = rowStyles?.[cIdx]?.borders;
          if (b) {
            if (b.top && b.top !== 'none') {
              strokeBorderSegment(ctx, x, y, x + clippedW, y, b.top, b.topColor || b.color || '#000000');
            }
            if (b.right && b.right !== 'none') {
              strokeBorderSegment(
                ctx,
                x + clippedW,
                y,
                x + clippedW,
                y + spanH,
                b.right,
                b.rightColor || b.color || '#000000'
              );
            }
            if (b.bottom && b.bottom !== 'none') {
              strokeBorderSegment(
                ctx,
                x,
                y + spanH,
                x + clippedW,
                y + spanH,
                b.bottom,
                b.bottomColor || b.color || '#000000'
              );
            }
            if (b.left && b.left !== 'none') {
              strokeBorderSegment(ctx, x, y, x, y + spanH, b.left, b.leftColor || b.color || '#000000');
            }
          }
        }
      }
    }

    ctx.restore();

    return {
      id: `excel-${paperSize.toLowerCase()}-${pageIndex + 1}`,
      label: `${sheet.name} (${pageIndex + 1}/${pagesRows.length})`,
      dataUrl: canvas.toDataURL('image/png'),
      orientation,
      paperSize,
    };
  });
}

function getFixedPhotoMm(settings: PhotoSettings): { wMm: number; hMm: number } | null {
  switch (settings.photoSizePreset) {
    case '3.5x5':
      return { wMm: 88.9, hMm: 127 };
    case '4x6':
      return { wMm: 101.6, hMm: 152.4 };
    case '5x7':
      return { wMm: 127, hMm: 177.8 };
    case 'passport-35x45':
      return { wMm: 35, hMm: 45 };
    case 'custom':
      return {
        wMm: Math.max(15, Math.min(400, settings.customWidthMm || 90)),
        hMm: Math.max(15, Math.min(400, settings.customHeightMm || 130)),
      };
    case 'auto-grid':
    default:
      return settings.preset === 'passport' ? { wMm: 35, hMm: 45 } : null;
  }
}

export async function buildPhotoA4Sheets(
  photos: PhotoItem[],
  settings: PhotoSettings,
  fallbackPaperSize: PaperSize = 'A4'
): Promise<PreparedA4Sheet[]> {
  if (photos.length === 0) return [];

  const targetPaper = settings.sheetSize || fallbackPaperSize;

  // Expand copies
  const expanded: HTMLImageElement[] = [];
  for (const p of photos) {
    const img = await loadImageElement(p.croppedPreviewUrl);
    for (let c = 0; c < Math.max(1, p.copies); c++) {
      expanded.push(img);
    }
  }
  if (expanded.length === 0) return [];

  const fixedMm = getFixedPhotoMm(settings);
  const marginMm = Math.max(0, Math.min(25, settings.marginMm));
  const gapMm = Math.max(0, Math.min(20, settings.gapMm ?? 6));

  let cols = 2;
  let rows = 2;
  let isFixedSize = Boolean(fixedMm);
  let forceLandscape: boolean | null = null;
  let fixedCellWMm = 0;
  let fixedCellHMm = 0;

  if (fixedMm) {
    const fitOnOrientation = (landscape: boolean) => {
      const { wMm: sW, hMm: sH } = getPaperDimensionsMm(targetPaper, landscape);
      const uW = Math.max(10, sW - marginMm * 2);
      const uH = Math.max(10, sH - marginMm * 2);
      const scale = Math.min(1, uW / fixedMm.wMm, uH / fixedMm.hMm);
      const cw = fixedMm.wMm * scale;
      const ch = fixedMm.hMm * scale;
      const c = Math.max(1, Math.floor((uW + gapMm + 0.08) / (cw + gapMm)));
      const r = Math.max(1, Math.floor((uH + gapMm + 0.08) / (ch + gapMm)));
      return { landscape, cols: c, rows: r, cap: c * r, cw, ch };
    };

    const pFit = fitOnOrientation(false);
    const lFit = fitOnOrientation(true);
    const chosen = lFit.cap > pFit.cap ? lFit : pFit;
    cols = chosen.cols;
    rows = chosen.rows;
    forceLandscape = chosen.landscape;
    fixedCellWMm = chosen.cw;
    fixedCellHMm = chosen.ch;
  } else {
    switch (settings.preset) {
      case '1-up':
        cols = 1;
        rows = 1;
        break;
      case '2-up':
        cols = 1;
        rows = 2;
        break;
      case '4-up':
        cols = 2;
        rows = 2;
        break;
      case '6-up':
        cols = 2;
        rows = 3;
        break;
      case '8-up':
        cols = 2;
        rows = 4;
        break;
      case 'passport':
        isFixedSize = true;
        fixedCellWMm = 35;
        fixedCellHMm = 45;
        cols = targetPaper === 'A3' ? 7 : targetPaper === 'A4' ? 4 : 3;
        rows = targetPaper === 'A3' ? 8 : targetPaper === 'A4' ? 5 : 2;
        break;
    }
  }

  const perSheet = Math.max(1, cols * rows);
  const sheets: PreparedA4Sheet[] = [];

  for (let i = 0; i < expanded.length; i += perSheet) {
    const chunk = expanded.slice(i, i + perSheet);
    const isLandscape =
      forceLandscape !== null
        ? forceLandscape
        : settings.preset === '1-up' &&
          chunk.length === 1 &&
          chunk[0].width > chunk[0].height * 1.15;
    const { w: sheetW, h: sheetH, pxPerMm } = getPaperPixels(
      targetPaper,
      isLandscape
    );
    const margin = marginMm * pxPerMm;
    const gap = gapMm * pxPerMm;

    const canvas = document.createElement('canvas');
    canvas.width = sheetW;
    canvas.height = sheetH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sheetW, sheetH);

    const cellW = isFixedSize
      ? fixedCellWMm * pxPerMm
      : (sheetW - margin * 2 - gap * (cols - 1)) / cols;
    const cellH = isFixedSize
      ? fixedCellHMm * pxPerMm
      : (sheetH - margin * 2 - gap * (rows - 1)) / rows;

    const activeCols = isFixedSize ? Math.min(cols, Math.max(1, chunk.length)) : cols;
    const activeRows = isFixedSize ? Math.ceil(chunk.length / cols) : rows;
    const totalGridW = activeCols * cellW + (activeCols - 1) * gap;
    const totalGridH = activeRows * cellH + (activeRows - 1) * gap;
    const startX = isFixedSize ? (sheetW - totalGridW) / 2 : margin;
    const startY = isFixedSize ? (sheetH - totalGridH) / 2 : margin;

    chunk.forEach((img, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const bx = startX + col * (cellW + gap);
      const by = startY + row * (cellH + gap);

      ctx.save();
      ctx.beginPath();
      ctx.rect(bx, by, cellW, cellH);
      ctx.clip();

      const imgRatio = img.width / img.height;
      const boxRatio = cellW / cellH;
      let dw = cellW;
      let dh = cellH;
      let dx = bx;
      let dy = by;

      if (settings.fitMode === 'cover') {
        if (imgRatio > boxRatio) {
          dh = cellH;
          dw = cellH * imgRatio;
          dx = bx - (dw - cellW) / 2;
        } else {
          dw = cellW;
          dh = cellW / imgRatio;
          dy = by - (dh - cellH) / 2;
        }
      } else {
        if (imgRatio > boxRatio) {
          dw = cellW;
          dh = cellW / imgRatio;
          dy = by + (cellH - dh) / 2;
        } else {
          dh = cellH;
          dw = cellH * imgRatio;
          dx = bx + (cellW - dw) / 2;
        }
      }

      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();

      if (settings.showCutMarks) {
        const tick = Math.min(Math.max(gap * 0.65, pxPerMm * 2), pxPerMm * 3);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = Math.max(1, pxPerMm * 0.16);
        const drawTick = (cx: number, cy: number, dxSign: number, dySign: number) => {
          ctx.beginPath();
          ctx.moveTo(cx + dxSign * 1.5, cy);
          ctx.lineTo(cx + dxSign * (1.5 + tick), cy);
          ctx.moveTo(cx, cy + dySign * 1.5);
          ctx.lineTo(cx, cy + dySign * (1.5 + tick));
          ctx.stroke();
        };
        drawTick(bx, by, -1, -1);
        drawTick(bx + cellW, by, 1, -1);
        drawTick(bx, by + cellH, -1, 1);
        drawTick(bx + cellW, by + cellH, 1, 1);
      }
    });

    sheets.push({
      id: `photo-${targetPaper.toLowerCase()}-${sheets.length + 1}`,
      label: `Photo Sheet (${targetPaper}) ${sheets.length + 1}`,
      dataUrl: canvas.toDataURL('image/jpeg', 0.94),
      orientation: isLandscape ? 'landscape' : 'portrait',
      paperSize: targetPaper,
    });
  }

  return sheets;
}

export interface PassportLayoutPlan {
  isLandscape: boolean;
  cols: number;
  rows: number;
  capacityPerSheet: number;
  cellWidthMm: number;
  cellHeightMm: number;
  photoWidthMm: number;
  photoHeightMm: number;
  scaledToFit: boolean;
}

function getEffectivePhotoSizeMm(settings: PassportPhotoSettings): {
  wMm: number;
  hMm: number;
} {
  if (settings.presetId === 'custom') {
    return {
      wMm: Math.max(10, Math.min(250, settings.customWidthMm || 35)),
      hMm: Math.max(10, Math.min(350, settings.customHeightMm || 45)),
    };
  }
  const preset = getPassportPreset(settings.presetId);
  return { wMm: preset.widthMm, hMm: preset.heightMm };
}

export function computePassportLayoutPlan(
  settings: PassportPhotoSettings,
  totalCopies: number
): PassportLayoutPlan {
  const { wMm: photoW, hMm: photoH } = getEffectivePhotoSizeMm(settings);
  const margin = Math.max(0, Math.min(20, settings.marginMm));
  const gap = Math.max(0, Math.min(12, settings.gapMm));

  const evalTrueFit = (landscape: boolean) => {
    const { wMm: sheetW, hMm: sheetH } = getPaperDimensionsMm(
      settings.sheetSize,
      landscape
    );
    const usableW = Math.max(10, sheetW - margin * 2);
    const usableH = Math.max(10, sheetH - margin * 2);
    const cols = Math.max(1, Math.floor((usableW + gap + 0.08) / (photoW + gap)));
    const rows = Math.max(1, Math.floor((usableH + gap + 0.08) / (photoH + gap)));
    const fitScale = Math.min(1, usableW / photoW, usableH / photoH);
    return {
      landscape,
      cols,
      rows,
      capacity: cols * rows,
      cellW: photoW * fitScale,
      cellH: photoH * fitScale,
      scaled: fitScale < 0.999,
    };
  };

  // Optional mode: Pack all N requested copies neatly onto 1 single sheet
  if (settings.packOnSingleSheet && totalCopies > 1) {
    const candidates: boolean[] =
      settings.orientation === 'portrait'
        ? [false]
        : settings.orientation === 'landscape'
        ? [true]
        : [false, true];

    let best: {
      landscape: boolean;
      cols: number;
      rows: number;
      scale: number;
    } | null = null;

    for (const landscape of candidates) {
      const { wMm: sheetW, hMm: sheetH } = getPaperDimensionsMm(
        settings.sheetSize,
        landscape
      );
      const usableW = Math.max(10, sheetW - margin * 2);
      const usableH = Math.max(10, sheetH - margin * 2);
      for (let cols = 1; cols <= Math.min(totalCopies, 20); cols++) {
        const rows = Math.ceil(totalCopies / cols);
        const availCellW = (usableW - (cols - 1) * gap) / cols;
        const availCellH = (usableH - (rows - 1) * gap) / rows;
        if (availCellW <= 2 || availCellH <= 2) continue;
        const scale = Math.min(1, availCellW / photoW, availCellH / photoH);
        if (
          !best ||
          scale > best.scale + 0.002 ||
          (Math.abs(scale - best.scale) <= 0.002 &&
            cols * rows - totalCopies < best.cols * best.rows - totalCopies)
        ) {
          best = { landscape, cols, rows, scale };
        }
      }
    }

    if (best) {
      return {
        isLandscape: best.landscape,
        cols: best.cols,
        rows: best.rows,
        capacityPerSheet: best.cols * best.rows,
        cellWidthMm: photoW * best.scale,
        cellHeightMm: photoH * best.scale,
        photoWidthMm: photoW,
        photoHeightMm: photoH,
        scaledToFit: best.scale < 0.995,
      };
    }
  }

  const pPlan = evalTrueFit(false);
  const lPlan = evalTrueFit(true);

  let chosen = pPlan;
  if (settings.orientation === 'landscape') {
    chosen = lPlan;
  } else if (settings.orientation === 'portrait') {
    chosen = pPlan;
  } else {
    // Auto orientation: maximize photos per sheet (e.g. 4x6 Landscape fits 8 Indian 35x45mm photos cleanly!)
    if (lPlan.capacity > pPlan.capacity) {
      chosen = lPlan;
    } else if (pPlan.capacity > lPlan.capacity) {
      chosen = pPlan;
    } else {
      chosen = photoW > photoH ? lPlan : pPlan;
    }
  }

  return {
    isLandscape: chosen.landscape,
    cols: chosen.cols,
    rows: chosen.rows,
    capacityPerSheet: chosen.capacity,
    cellWidthMm: chosen.cellW,
    cellHeightMm: chosen.cellH,
    photoWidthMm: photoW,
    photoHeightMm: photoH,
    scaledToFit: chosen.scaled,
  };
}

export async function buildPassportPhotoSheets(
  photos: PhotoItem[],
  settings: PassportPhotoSettings
): Promise<PreparedA4Sheet[]> {
  if (photos.length === 0) return [];

  const expanded: HTMLImageElement[] = [];
  for (const p of photos) {
    const img = await loadImageElement(p.croppedPreviewUrl);
    for (let c = 0; c < Math.max(1, p.copies); c++) {
      expanded.push(img);
    }
  }
  if (expanded.length === 0) return [];

  const plan = computePassportLayoutPlan(settings, expanded.length);
  const { w: sheetW, h: sheetH, pxPerMm } = getPaperPixels(
    settings.sheetSize,
    plan.isLandscape
  );

  const cellW = plan.cellWidthMm * pxPerMm;
  const cellH = plan.cellHeightMm * pxPerMm;
  const gap = Math.max(0, settings.gapMm) * pxPerMm;

  const sheets: PreparedA4Sheet[] = [];
  const perSheet = Math.max(1, plan.capacityPerSheet);

  for (let i = 0; i < expanded.length; i += perSheet) {
    const chunk = expanded.slice(i, i + perSheet);
    const canvas = document.createElement('canvas');
    canvas.width = sheetW;
    canvas.height = sheetH;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sheetW, sheetH);

    // Center the whole photo grid cleanly inside the sheet
    const activeCols = Math.min(plan.cols, Math.max(1, chunk.length));
    const activeRows = Math.ceil(chunk.length / plan.cols);
    const totalGridW = activeCols * cellW + (activeCols - 1) * gap;
    const totalGridH = activeRows * cellH + (activeRows - 1) * gap;
    const startX = (sheetW - totalGridW) / 2;
    const startY = (sheetH - totalGridH) / 2;

    chunk.forEach((img, idx) => {
      const col = idx % plan.cols;
      const row = Math.floor(idx / plan.cols);
      const bx = startX + col * (cellW + gap);
      const by = startY + row * (cellH + gap);

      // Cover crop neatly into exact passport/photo cell dimensions
      ctx.save();
      ctx.beginPath();
      ctx.rect(bx, by, cellW, cellH);
      ctx.clip();

      const imgRatio = img.width / img.height;
      const boxRatio = cellW / cellH;
      let dw = cellW;
      let dh = cellH;
      let dx = bx;
      let dy = by;

      if (imgRatio > boxRatio) {
        dh = cellH;
        dw = cellH * imgRatio;
        dx = bx - (dw - cellW) / 2;
      } else {
        dw = cellW;
        dh = cellW / imgRatio;
        dy = by - (dh - cellH) / 2;
      }

      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();

      if (settings.showBorder) {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = Math.max(1, pxPerMm * 0.18);
        ctx.strokeRect(bx, by, cellW, cellH);
      }

      if (settings.showCutMarks) {
        const tick = Math.min(gap * 0.65 || pxPerMm * 2.2, pxPerMm * 2.4);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = Math.max(1, pxPerMm * 0.16);

        const drawTick = (cx: number, cy: number, dxSign: number, dySign: number) => {
          ctx.beginPath();
          ctx.moveTo(cx + dxSign * 1.5, cy);
          ctx.lineTo(cx + dxSign * (1.5 + tick), cy);
          ctx.moveTo(cx, cy + dySign * 1.5);
          ctx.lineTo(cx, cy + dySign * (1.5 + tick));
          ctx.stroke();
        };

        drawTick(bx, by, -1, -1);
        drawTick(bx + cellW, by, 1, -1);
        drawTick(bx, by + cellH, -1, 1);
        drawTick(bx + cellW, by + cellH, 1, 1);
      }
    });

    sheets.push({
      id: `passport-${settings.sheetSize.toLowerCase()}-${sheets.length + 1}`,
      label: `Passport Print (${settings.sheetSize}) ${sheets.length + 1}`,
      dataUrl: canvas.toDataURL('image/jpeg', 0.95),
      orientation: plan.isLandscape ? 'landscape' : 'portrait',
      paperSize: settings.sheetSize,
    });
  }

  return sheets;
}

export async function exportSheetsToPdfBlob(
  sheets: PreparedA4Sheet[]
): Promise<Blob> {
  const doc = await PDFDocument.create();

  for (const sheet of sheets) {
    const { w: pageW, h: pageH } = getPaperPoints(
      sheet.paperSize,
      sheet.orientation === 'landscape'
    );
    const page = doc.addPage([pageW, pageH]);

    const res = await fetch(sheet.dataUrl);
    const bytes = await res.arrayBuffer();
    const embedded = sheet.dataUrl.includes('image/png')
      ? await doc.embedPng(bytes)
      : await doc.embedJpg(bytes);

    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
    });
  }

  const pdfBytes = await doc.save();
  const safeBytes = new Uint8Array(pdfBytes);
  return new Blob([safeBytes.buffer], { type: 'application/pdf' });
}

export async function prepareSheetsForPrint(
  sheets: PreparedA4Sheet[],
  options: {
    colorMode: 'color' | 'bw';
    marginMm: number;
    pageIndices: number[];
    copies: number;
  }
): Promise<PreparedA4Sheet[]> {
  const chosen = options.pageIndices
    .map((idx) => sheets[idx])
    .filter((s): s is PreparedA4Sheet => Boolean(s));

  if (chosen.length === 0) return [];

  const needsTransform = options.colorMode === 'bw' || options.marginMm > 0;
  const transformed: PreparedA4Sheet[] = [];

  for (const sheet of chosen) {
    if (!needsTransform) {
      transformed.push(sheet);
      continue;
    }

    const img = await loadImageElement(sheet.dataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const isExcelSheet = sheet.id.startsWith('excel-');
    const padPxPerMm = isExcelSheet ? MM_TO_PX * 1.5 : MM_TO_PX;
    const pad = Math.round(Math.max(0, options.marginMm) * padPxPerMm);
    const drawW = Math.max(32, canvas.width - pad * 2);
    const drawH = Math.max(32, canvas.height - pad * 2);
    ctx.drawImage(img, pad, pad, drawW, drawH);

    if (options.colorMode === 'bw') {
      // Pure natural grayscale across ALL sections so output matches the source file exactly
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        d[i] = d[i + 1] = d[i + 2] = lum;
      }
      ctx.putImageData(imgData, 0, 0);
    }

    transformed.push({
      ...sheet,
      dataUrl: isExcelSheet
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL('image/jpeg', 0.97),
    });
  }

  const totalCopies = Math.max(1, Math.min(50, options.copies));
  if (totalCopies === 1) return transformed;

  const expanded: PreparedA4Sheet[] = [];
  for (let c = 0; c < totalCopies; c++) {
    for (const sheet of transformed) {
      expanded.push({
        ...sheet,
        id: `${sheet.id}-copy-${c + 1}`,
      });
    }
  }
  return expanded;
}

export interface BatchModeExportEntry {
  modeKey: AppMode;
  folderName: string;
  sheets: PreparedA4Sheet[];
}

export type BatchZipFormat = 'both' | 'pdf' | 'images';

export async function exportActiveModesToZipBlob(
  entries: BatchModeExportEntry[],
  paperSize: PaperSize,
  format: BatchZipFormat = 'both'
): Promise<Blob> {
  const zip = new JSZip();
  const validEntries = entries.filter((e) => e.sheets.length > 0);
  if (validEntries.length === 0) {
    throw new Error('NO_SHEETS_TO_EXPORT');
  }

  const allCombinedSheets: PreparedA4Sheet[] = [];

  for (const entry of validEntries) {
    const folder = zip.folder(entry.folderName);
    if (!folder) continue;
    allCombinedSheets.push(...entry.sheets);

    if (format === 'both' || format === 'pdf') {
      const pdfBlob = await exportSheetsToPdfBlob(entry.sheets);
      folder.file(`${entry.folderName}_${paperSize}.pdf`, pdfBlob);
    }

    if (format === 'both' || format === 'images') {
      for (let i = 0; i < entry.sheets.length; i++) {
        const sheet = entry.sheets[i];
        const res = await fetch(sheet.dataUrl);
        const bytes = await res.arrayBuffer();
        const ext = sheet.dataUrl.includes('image/png') ? 'png' : 'jpg';
        folder.file(
          `Sheet_${String(i + 1).padStart(2, '0')}_${sheet.paperSize}.${ext}`,
          bytes
        );
      }
    }
  }

  if (validEntries.length > 1 && (format === 'both' || format === 'pdf')) {
    const combinedPdf = await exportSheetsToPdfBlob(allCombinedSheets);
    zip.file(`All_Modes_Combined_${paperSize}.pdf`, combinedPdf);
  }

  return zip.generateAsync({ type: 'blob' });
}
