import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import * as XLSX from 'xlsx';
import type {
  AppMode,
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
  const rawCtx = rawCanvas.getContext('2d');
  if (!rawCtx) {
    throw new Error('CANVAS_CONTEXT_FAILED');
  }
  rawCtx.fillStyle = '#ffffff';
  rawCtx.fillRect(0, 0, w, h);

  await page.render({ canvasContext: rawCtx, viewport: vp }).promise;

  const whiteCanvas = document.createElement('canvas');
  whiteCanvas.width = w;
  whiteCanvas.height = h;
  const wCtx = whiteCanvas.getContext('2d');
  if (!wCtx) {
    throw new Error('CANVAS_CONTEXT_FAILED');
  }
  wCtx.fillStyle = '#ffffff';
  wCtx.fillRect(0, 0, w, h);
  wCtx.drawImage(rawCanvas, 0, 0);

  return {
    canvas: whiteCanvas,
    widthPt: vp1.width,
    heightPt: vp1.height,
  };
}

export async function loadPdfThumbnails(
  pdfBytes: Uint8Array
): Promise<PdfPageThumb[]> {
  const copy = assertValidPdfBytes(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  let pdf: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    pdf = await loadingTask.promise;
    const thumbs: PdfPageThumb[] = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      try {
        const vp1 = page.getViewport({ scale: 1 });
        const thumbScale = Math.min(0.45, 280 / Math.max(1, vp1.width, vp1.height));
        const { canvas } = await renderPdfPageToWhiteCanvas(page, thumbScale);

        thumbs.push({
          pageNumber: p,
          widthPt: vp1.width,
          heightPt: vp1.height,
          thumbnailUrl: canvas.toDataURL('image/jpeg', 0.84),
          selected: true,
          rotation: 0,
        });
      } finally {
        page.cleanup();
      }
    }

    return thumbs;
  } catch (err) {
    throw normalizePdfError(err);
  } finally {
    if (pdf) {
      await pdf.cleanup().catch(() => undefined);
    }
    await loadingTask.destroy().catch(() => undefined);
  }
}

export async function renderPdfPageAsImage(
  pdfBytes: Uint8Array,
  pageNumber = 1,
  targetWidth = 1400
): Promise<{ dataUrl: string; width: number; height: number }> {
  const copy = assertValidPdfBytes(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({ data: copy });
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
  const renderedCanvases: HTMLCanvasElement[] = [];
  const resScale = paperSize === 'A3' ? 1.35 : 1;
  const targetRes = Math.round(
    (settings.pagesPerSheet === 1 ? 2250 : settings.pagesPerSheet === 2 ? 1650 : 1200) *
      resScale
  );

  for (const doc of docs) {
    const activePages = doc.pages.filter((p) => p.selected);
    if (activePages.length === 0) continue;

    const copy = assertValidPdfBytes(doc.bytes);
    const loadingTask = pdfjsLib.getDocument({ data: copy });
    let pdf: pdfjsLib.PDFDocumentProxy | null = null;
    try {
      pdf = await loadingTask.promise;

      for (const item of activePages) {
        const page = await pdf.getPage(item.pageNumber);
        try {
          const vp1 = page.getViewport({ scale: 1, rotation: item.rotation });
          const scale = Math.min(
            3.5,
            targetRes / Math.max(1, Math.max(vp1.width, vp1.height))
          );
          const { canvas: rawCanvas } = await renderPdfPageToWhiteCanvas(
            page,
            scale,
            item.rotation
          );

          const trim = Math.max(0, Math.min(0.15, settings.trimMarginPct / 100));
          const sx = Math.round(rawCanvas.width * trim);
          const sy = Math.round(rawCanvas.height * trim);
          const sw = Math.max(10, rawCanvas.width - sx * 2);
          const sh = Math.max(10, rawCanvas.height - sy * 2);

          const cleanCanvas = document.createElement('canvas');
          cleanCanvas.width = sw;
          cleanCanvas.height = sh;
          const cCtx = cleanCanvas.getContext('2d')!;
          cCtx.fillStyle = '#ffffff';
          cCtx.fillRect(0, 0, sw, sh);
          cCtx.drawImage(rawCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
          applyCanvasToneFilter(cCtx, sw, sh, settings.filter);
          renderedCanvases.push(cleanCanvas);
        } finally {
          page.cleanup();
        }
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

  if (renderedCanvases.length === 0) return [];

  const sheets: PreparedA4Sheet[] = [];
  const perSheet = settings.pagesPerSheet;
  const margin = 48;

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
      id: `pdf-${paperSize.toLowerCase()}-${sheets.length + 1}`,
      label: `PDF Sheet ${sheets.length + 1}`,
      dataUrl:
        settings.filter === 'xerox-bw'
          ? sheetCanvas.toDataURL('image/png')
          : sheetCanvas.toDataURL('image/jpeg', 0.97),
      orientation: isLandscape ? 'landscape' : 'portrait',
      paperSize,
    });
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

export async function parseExcelFile(
  buffer: ArrayBuffer
): Promise<ExcelSheetParsed[]> {
  const wb = XLSX.read(buffer, { type: 'array' });
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (mCtx) {
    mCtx.font = '600 18px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  }

  return wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const raw = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(ws, {
      header: 1,
      defval: '',
    });

    // Trim leading & trailing completely empty rows
    let firstNonEmptyRow = 0;
    while (
      firstNonEmptyRow < raw.length &&
      raw[firstNonEmptyRow].every((cell) => String(cell ?? '').trim() === '')
    ) {
      firstNonEmptyRow++;
    }
    let lastNonEmptyRow = raw.length - 1;
    while (
      lastNonEmptyRow >= firstNonEmptyRow &&
      raw[lastNonEmptyRow].every((cell) => String(cell ?? '').trim() === '')
    ) {
      lastNonEmptyRow--;
    }
    const cleanRows = raw.slice(firstNonEmptyRow, Math.max(firstNonEmptyRow, lastNonEmptyRow + 1));

    // Find true first & last non-empty columns (ignores blank formatted Excel columns)
    const rawMaxCols = cleanRows.reduce((m, r) => Math.max(m, r.length), 0);
    let firstCol = rawMaxCols;
    let lastCol = -1;
    for (const r of cleanRows) {
      for (let c = 0; c < r.length; c++) {
        if (String(r[c] ?? '').trim() !== '') {
          if (c < firstCol) firstCol = c;
          if (c > lastCol) lastCol = c;
        }
      }
    }

    if (lastCol < firstCol || cleanRows.length === 0) {
      return { name, rows: [], colWidthsPx: [] };
    }

    const maxCols = lastCol - firstCol + 1;
    const normalizedRows = cleanRows.map((r) => {
      const padded = new Array<string>(maxCols).fill('');
      for (let c = 0; c < maxCols; c++) {
        const val = r[firstCol + c];
        padded[c] = val === null || val === undefined ? '' : String(val);
      }
      return padded;
    });

    // Measure actual pixel widths for each column so proportional scaling is exact
    const colWidthsPx = new Array<number>(maxCols).fill(72);
    for (let c = 0; c < maxCols; c++) {
      let maxW = 52;
      for (let r = 0; r < Math.min(normalizedRows.length, 100); r++) {
        const txt = normalizedRows[r][c];
        if (!txt) continue;
        const measured = mCtx ? mCtx.measureText(txt).width : txt.length * 10.5;
        maxW = Math.max(maxW, Math.min(360, measured + 26));
      }
      colWidthsPx[c] = maxW;
    }

    return {
      name,
      rows: normalizedRows,
      colWidthsPx,
    };
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLinesLimit = 3
): string[] {
  if (!text) return [''];
  if (maxWidth <= 8) return [text.slice(0, 4)];
  const words = text.split(/\s+/);
  const lines: string[] = [];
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
  return lines.slice(0, maxLinesLimit);
}

export function buildExcelA4Sheets(
  sheet: ExcelSheetParsed | null,
  settings: ExcelSettings,
  paperSize: PaperSize = 'A4'
): PreparedA4Sheet[] {
  if (!sheet || sheet.rows.length === 0 || sheet.colWidthsPx.length === 0) return [];

  const totalRawWidth = sheet.colWidthsPx.reduce((a, b) => a + b, 0);
  const colCount = sheet.colWidthsPx.length;
  const rowCount = sheet.rows.length;
  const estimatedRawHeight = rowCount * 36;
  const sheetAspect = totalRawWidth / Math.max(1, estimatedRawHeight);

  // Smart auto-orientation based on actual sheet aspect ratio (wide -> landscape, tall -> portrait)
  const orientation: 'portrait' | 'landscape' =
    settings.orientation === 'auto'
      ? sheetAspect >= 1.15 || colCount >= 7
        ? 'landscape'
        : 'portrait'
      : settings.orientation;

  const shouldFillFullPage = settings.fillFullPage !== false;

  // Render Excel at sharp 300 DPI (1.5x over base 200 DPI) + lossless PNG so prints match native Excel darkness
  const EXCEL_DPI_SCALE = 1.5;
  const { w: baseW, h: baseH } = getPaperPixels(
    paperSize,
    orientation === 'landscape'
  );
  const sheetW = Math.round(baseW * EXCEL_DPI_SCALE);
  const sheetH = Math.round(baseH * EXCEL_DPI_SCALE);
  const margin = Math.round(settings.marginMm * MM_TO_PX * EXCEL_DPI_SCALE);
  const printableW = sheetW - margin * 2;
  const printableH = sheetH - margin * 2 - Math.round(44 * EXCEL_DPI_SCALE);

  // Expand compact tables proportionally up to 5x so small sheets (e.g. 10x10) span full printable width
  const widthScale = settings.fitAllColumns
    ? Math.min(5.0 * EXCEL_DPI_SCALE, printableW / Math.max(1, totalRawWidth))
    : EXCEL_DPI_SCALE;
  const finalColWidths = sheet.colWidthsPx.map((w) => w * widthScale);

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;

  const computeLayoutForFont = (fontPx: number, padRatio = 0.38) => {
    const lineH = Math.round(fontPx * 1.28);
    const cellPadX = Math.max(4, Math.round(fontPx * 0.38));
    const cellPadY = Math.max(3, Math.round(fontPx * padRatio));

    const rowLayouts = sheet.rows.map((row, rIdx) => {
      const isHeader = rIdx === 0;
      mCtx.font = `${isHeader ? '800' : '600'} ${fontPx}px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif`;
      let maxLines = 1;
      const cellLines = row.map((val, cIdx) => {
        const cw = finalColWidths[cIdx] ?? 90;
        const avail = Math.max(8, cw - cellPadX * 2);
        const wrapped = wrapTextLines(mCtx, val, avail, settings.fitEntireSheet ? 2 : 3);
        maxLines = Math.max(maxLines, wrapped.length);
        return wrapped;
      });
      const height = maxLines * lineH + cellPadY * 2;
      return { cellLines, height, isHeader };
    });

    return { rowLayouts, lineH, cellPadX, cellPadY };
  };

  // Start with proportional crisp font size scaled cleanly with column expansion
  const effectiveRelScale = widthScale / EXCEL_DPI_SCALE;
  const titleBarH = Math.round(52 * EXCEL_DPI_SCALE);
  const maxAllowedAutoFont = Math.round(42 * EXCEL_DPI_SCALE * settings.fontScale);
  const minAllowedFont = Math.round(7 * EXCEL_DPI_SCALE);

  let baseFontPx = Math.round(
    Math.max(
      11 * EXCEL_DPI_SCALE,
      Math.min(
        maxAllowedAutoFont,
        21 * Math.min(2.2, Math.max(0.7, effectiveRelScale * 1.05)) * settings.fontScale * EXCEL_DPI_SCALE
      )
    )
  );
  let layout = computeLayoutForFont(baseFontPx);

  // If "Auto-Fill Full Page" is enabled and sheet naturally fits on 1 page, grow text so it fills A4 crisply
  if (shouldFillFullPage) {
    let totalH = titleBarH + layout.rowLayouts.reduce((s, r) => s + r.height, 0);
    if (totalH < printableH * 0.9) {
      const growthCeiling = Math.min(
        Math.round(46 * EXCEL_DPI_SCALE),
        Math.round(baseFontPx * Math.max(1.2, settings.fontScale * 1.9))
      );
      let candidate = baseFontPx;
      while (candidate + 2 <= growthCeiling) {
        const nextFont = candidate + 2;
        const nextLayout = computeLayoutForFont(nextFont, 0.44);
        const nextH = titleBarH + nextLayout.rowLayouts.reduce((s, r) => s + r.height, 0);
        // Stop growing if table overflows 1 page or starts wrapping heavily on short rows
        const avgLines =
          nextLayout.rowLayouts.reduce(
            (acc, r) => acc + Math.max(...r.cellLines.map((cl) => cl.length)),
            0
          ) / Math.max(1, nextLayout.rowLayouts.length);
        if (nextH > printableH * 0.93 || avgLines > 2.3) break;
        candidate = nextFont;
        layout = nextLayout;
        totalH = nextH;
      }
      baseFontPx = candidate;
    }
  }

  // If "Fit entire sheet onto 1 A4 page" is active, shrink font/padding until everything fits 1 page
  if (settings.fitEntireSheet) {
    let totalH = titleBarH + layout.rowLayouts.reduce((s, r) => s + r.height, 0);
    while (totalH > printableH && baseFontPx > minAllowedFont) {
      baseFontPx -= 1;
      layout = computeLayoutForFont(baseFontPx, 0.24);
      totalH = titleBarH + layout.rowLayouts.reduce((s, r) => s + r.height, 0);
    }
  }

  let { rowLayouts } = layout;
  const { lineH, cellPadX } = layout;

  // Paginate rows across A4 sheets
  const headerLayout = rowLayouts[0];
  const pagesRows: typeof rowLayouts[] = [];
  let currentRows: typeof rowLayouts = [];
  let currentY = titleBarH;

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

  // If this is a single-page sheet and still short (e.g. 10x10 with brief text), stretch row heights proportionally
  // up to 2.6x so the printed table fills the A4 paper cleanly instead of occupying a tiny quarter strip.
  if (shouldFillFullPage && pagesRows.length === 1 && rowLayouts.length > 0) {
    const rawRowsH = rowLayouts.reduce((s, r) => s + r.height, 0);
    const availRowsH = printableH - titleBarH;
    if (rawRowsH > 0 && rawRowsH < availRowsH * 0.88) {
      const targetStretch = Math.min(2.6, (availRowsH * 0.94) / rawRowsH);
      rowLayouts = rowLayouts.map((r) => ({
        ...r,
        height: Math.round(r.height * targetStretch),
      }));
      pagesRows[0] = rowLayouts;
    }
  }

  const totalTableW = Math.min(printableW, finalColWidths.reduce((a, b) => a + b, 0));
  const tableStartX = margin + Math.max(0, Math.round((printableW - totalTableW) / 2));

  return pagesRows.map((pageRows, pageIndex) => {
    const canvas = document.createElement('canvas');
    canvas.width = sheetW;
    canvas.height = sheetH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sheetW, sheetH);

    // Clip entire table drawing strictly within printable frame
    ctx.save();
    ctx.beginPath();
    ctx.rect(margin - 3, margin - 3, printableW + 6, printableH + 12);
    ctx.clip();

    const pageContentH =
      (pageIndex === 0 ? titleBarH : 0) + pageRows.reduce((s, r) => s + r.height, 0);
    const verticalOffset =
      shouldFillFullPage && pagesRows.length === 1 && pageContentH < printableH * 0.92
        ? Math.round((printableH - pageContentH) * 0.32)
        : 0;

    let y = margin + verticalOffset;

    if (pageIndex === 0) {
      ctx.fillStyle = '#000000';
      ctx.font = `800 ${Math.round(24 * EXCEL_DPI_SCALE)}px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(sheet.name, tableStartX, y + Math.round(28 * EXCEL_DPI_SCALE));
      ctx.fillStyle = '#111827';
      ctx.font = `600 ${Math.round(16 * EXCEL_DPI_SCALE)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(
        `${sheet.rows.length} rows × ${colCount} cols · ${paperSize} ${orientation.toUpperCase()}`,
        tableStartX + totalTableW,
        y + Math.round(28 * EXCEL_DPI_SCALE)
      );
      y += titleBarH;
    }

    for (const rowObj of pageRows) {
      let x = tableStartX;
      if (rowObj.isHeader) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(tableStartX, y, totalTableW, rowObj.height);
      }

      rowObj.cellLines.forEach((lines, cIdx) => {
        const cw = finalColWidths[cIdx] ?? 90;
        if (x >= tableStartX + totalTableW) return;
        const clippedW = Math.min(cw, tableStartX + totalTableW - x);

        if (settings.showGridlines) {
          ctx.strokeStyle = rowObj.isHeader ? '#000000' : '#334155';
          ctx.lineWidth = rowObj.isHeader ? 2.6 : 1.9;
          ctx.strokeRect(x, y, clippedW, rowObj.height);
        }

        // Strict per-cell clipping so text never spills outside cell or A4 sheet
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 1, y + 1, Math.max(0, clippedW - 2), Math.max(0, rowObj.height - 2));
        ctx.clip();

        ctx.fillStyle = '#000000';
        ctx.font = `${rowObj.isHeader ? '800' : '600'} ${baseFontPx}px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif`;

        const rawText = lines.join(' ');
        const isNumeric = cIdx > 0 && !rowObj.isHeader && /^-?[\d,.]+$/.test(rawText.trim());
        ctx.textAlign = isNumeric ? 'right' : 'left';
        const textX = isNumeric ? x + clippedW - cellPadX : x + cellPadX;

        // Vertically center wrapped text inside each cell for balanced full-page tables
        const textBlockH = lines.length * lineH;
        const firstBaselineY = y + (rowObj.height - textBlockH) / 2 + baseFontPx * 0.88;

        lines.forEach((ln, li) => {
          ctx.fillText(ln, textX, firstBaselineY + li * lineH);
        });

        ctx.restore();
        x += cw;
      });
      y += rowObj.height;
    }

    ctx.restore();

    // Footer page indicator (crisp dark text)
    ctx.fillStyle = '#111827';
    ctx.font = `600 ${Math.round(16 * EXCEL_DPI_SCALE)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(
      `${sheet.name} — Page ${pageIndex + 1} of ${pagesRows.length}`,
      sheetW / 2,
      sheetH - margin / 2
    );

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
      if (isExcelSheet) {
        // Pure crisp grayscale for Excel without brightness wash so text & gridlines stay jet-black
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          const sharpened = lum < 195 ? Math.max(0, Math.round(lum * 0.5)) : lum > 235 ? 255 : lum;
          d[i] = d[i + 1] = d[i + 2] = sharpened;
        }
        ctx.putImageData(imgData, 0, 0);
      } else {
        applyCanvasToneFilter(ctx, canvas.width, canvas.height, 'xerox-bw');
      }
    }

    transformed.push({
      ...sheet,
      dataUrl:
        isExcelSheet || options.colorMode === 'bw'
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
