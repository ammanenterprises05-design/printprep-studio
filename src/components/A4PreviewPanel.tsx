import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  FileCheck2,
  FileText,
  Printer,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PaperSize, PreparedA4Sheet } from '../types/print';
import type { Translations } from '../utils/i18n';
import { getPaperDimensionsMm } from '../utils/passportPresets';

export interface PdfFastSummary {
  docCount: number;
  selectedPages: number;
  totalPages: number;
  pagesPerSheet: number;
  filterLabel: string;
}

interface A4PreviewPanelProps {
  sheets: PreparedA4Sheet[];
  paperSize: PaperSize;
  building: boolean;
  exporting: boolean;
  activeModesCount: number;
  t: Translations;
  previewSkipped?: boolean;
  pdfSummary?: PdfFastSummary | null;
  onChangePaperSize: (size: PaperSize) => void;
  onDownloadPdf: () => void;
  onPrint: () => void;
  onPrintAllActive: () => void;
  onOpenBatchExport: () => void;
}

export const A4PreviewPanel: React.FC<A4PreviewPanelProps> = ({
  sheets,
  paperSize,
  building,
  exporting,
  activeModesCount,
  t,
  previewSkipped = false,
  pdfSummary = null,
  onChangePaperSize,
  onDownloadPdf,
  onPrint,
  onPrintAllActive,
  onOpenBatchExport,
}) => {
  const [pageIdx, setPageIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (pageIdx >= sheets.length) {
      setPageIdx(Math.max(0, sheets.length - 1));
    }
  }, [sheets.length, pageIdx]);

  const activeSheet = sheets[pageIdx] ?? null;
  const activePaper = activeSheet?.paperSize ?? paperSize;
  const isLandscape = activeSheet?.orientation === 'landscape';
  const { wMm, hMm } = getPaperDimensionsMm(activePaper, isLandscape);
  const dimLabel = `${Math.round(wMm)} × ${Math.round(hMm)} mm`;
  const sheetAspect = `${wMm} / ${hMm}`;
  const isPhotoSheetMode =
    activePaper === '4x6' || activePaper === '5x7' || activePaper === '6x8';

  const estPdfSheets =
    pdfSummary && pdfSummary.selectedPages > 0
      ? Math.ceil(pdfSummary.selectedPages / Math.max(1, pdfSummary.pagesPerSheet))
      : 0;
  const canAction = previewSkipped
    ? Boolean(pdfSummary && pdfSummary.selectedPages > 0)
    : sheets.length > 0;

  return (
    <aside className="studio-card flex flex-col overflow-hidden lg:sticky lg:top-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/60 px-4 py-3">
        <div>
          <h3 className="font-display text-sm font-bold text-slate-900">
            {previewSkipped ? t.pdfFastModeTitle : t.previewTitle}
          </h3>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 font-mono-tabular">
            <span>{dimLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{activePaper}</span>
            {previewSkipped ? (
              estPdfSheets > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {estPdfSheets} {t.pdfSummaryEstSheetsLabel}
                  </span>
                </>
              )
            ) : (
              sheets.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {t.pageOf} {pageIdx + 1} / {sheets.length}
                  </span>
                </>
              )
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Quick Paper Switcher */}
          {!isPhotoSheetMode && (
            <div className="flex rounded-lg bg-slate-100 p-0.5">
              {(['A4', 'A3'] as PaperSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onChangePaperSize(sz)}
                  className={`rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
                    paperSize === sz
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          )}

          {sheets.length > 1 && (
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
                disabled={pageIdx === 0}
                className="flex h-8 w-8 items-center justify-center text-slate-600 hover:text-slate-900 disabled:opacity-35"
                aria-label="Previous sheet"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-1.5 font-mono-tabular text-xs font-medium text-slate-700">
                {pageIdx + 1}/{sheets.length}
              </span>
              <button
                type="button"
                onClick={() =>
                  setPageIdx((i) => Math.min(sheets.length - 1, i + 1))
                }
                disabled={pageIdx >= sheets.length - 1}
                className="flex h-8 w-8 items-center justify-center text-slate-600 hover:text-slate-900 disabled:opacity-35"
                aria-label="Next sheet"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {activeSheet && (
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              className="flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              {zoomed ? (
                <>
                  <ZoomOut className="h-3.5 w-3.5" />
                  <span>{t.zoomFit}</span>
                </>
              ) : (
                <>
                  <ZoomIn className="h-3.5 w-3.5" />
                  <span>{t.zoomLarge}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Drafting Desk Canvas / Fast PDF Summary */}
      <div
        className={`flex items-center justify-center overflow-auto p-5 ${
          previewSkipped ? 'min-h-[260px] bg-slate-50/40' : 'desk-grid-bg min-h-[430px] max-h-[64vh]'
        }`}
      >
        {building ? (
          <div className="text-center text-sm font-medium text-slate-600">
            {t.buildingPreview}
          </div>
        ) : previewSkipped ? (
          pdfSummary && pdfSummary.selectedPages > 0 ? (
            <div className="w-full max-w-[360px] space-y-4 rounded-2xl border border-blue-200/80 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 border border-blue-100">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {t.pdfFastModeTitle}
                  </p>
                  <p className="text-xs text-slate-500">
                    {activePaper} · {pdfSummary.pagesPerSheet}/sheet · {pdfSummary.filterLabel}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2.5">
                  <div className="font-mono-tabular text-base font-extrabold text-slate-900">
                    {pdfSummary.docCount}
                  </div>
                  <div className="mt-0.5 text-[10px] font-semibold text-slate-500 leading-tight">
                    {t.pdfSummaryFilesLabel}
                  </div>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50/60 px-2 py-2.5">
                  <div className="font-mono-tabular text-base font-extrabold text-blue-800">
                    {pdfSummary.selectedPages}/{pdfSummary.totalPages}
                  </div>
                  <div className="mt-0.5 text-[10px] font-semibold text-blue-700 leading-tight">
                    {t.pdfSummarySelectedPagesLabel}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-2 py-2.5">
                  <div className="font-mono-tabular text-base font-extrabold text-emerald-800">
                    {estPdfSheets}
                  </div>
                  <div className="mt-0.5 text-[10px] font-semibold text-emerald-700 leading-tight">
                    {t.pdfSummaryEstSheetsLabel}
                  </div>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-600">
                {t.pdfFastModeDesc}
              </p>
            </div>
          ) : (
            <div className="flex max-w-[280px] flex-col items-center text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-blue-100 bg-blue-50/70 text-blue-600 shadow-2xs">
                <FileText className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800">
                {t.pdfFastModeTitle}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {t.pdfFastModeEmptyDesc}
              </p>
            </div>
          )
        ) : !activeSheet ? (
          <div className="flex max-w-[260px] flex-col items-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-blue-100 bg-blue-50/70 text-blue-600 shadow-2xs">
              <FileCheck2 className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800">
              {t.noPreviewTitle}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {t.noPreviewDesc}
            </p>
          </div>
        ) : (
          <div
            className={`transition-transform duration-150 ${
              zoomed ? 'w-[140%] max-w-none' : 'w-full max-w-[390px]'
            }`}
          >
            <div
              className="w-full overflow-hidden border border-slate-300 bg-white shadow-[0_14px_34px_rgba(15,23,42,0.16)]"
              style={{ aspectRatio: sheetAspect }}
            >
              <img
                src={activeSheet.dataUrl}
                alt={activeSheet.label}
                className="h-full w-full object-contain"
              />
            </div>
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50/80 px-4 py-3">
        <button
          type="button"
          onClick={onDownloadPdf}
          disabled={!canAction || exporting || building}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue-700 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-blue-700/20 transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          <span>{t.downloadA4Pdf}</span>
        </button>

        <button
          type="button"
          onClick={onPrint}
          disabled={!canAction || building}
          className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
        >
          <Printer className="h-4 w-4" />
          <span>{t.printNow}</span>
        </button>

        {activeModesCount >= 2 && (
          <button
            type="button"
            onClick={onPrintAllActive}
            disabled={building}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-emerald-600/20 transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            <span>
              {t.printAllActiveBtn} ({activeModesCount})
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenBatchExport}
          disabled={activeModesCount === 0}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
        >
          <FileArchive className="h-4 w-4" />
          <span>
            {t.batchExportBtn}
            {activeModesCount > 0 ? ` (${activeModesCount})` : ''}
          </span>
        </button>
      </div>
    </aside>
  );
};
