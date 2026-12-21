import React, { useMemo, useState } from 'react';
import { Download, IndianRupee, Printer, X } from 'lucide-react';
import type { PaperSize, PreparedA4Sheet } from '../types/print';
import type { Translations } from '../utils/i18n';
import { prepareSheetsForPrint } from '../utils/pdfTools';
import type { BillCalculationResult } from '../utils/pricing';
import { BLUEPRINT_LIMITS, clampInt } from '../utils/validation';

export interface PrintEarningSubmission {
  amountInr: number;
  colorMode: 'color' | 'bw';
  copies: number;
}

interface PrintModalProps {
  sheets: PreparedA4Sheet[];
  paperSize: PaperSize;
  clearLabel?: string;
  initialColorMode?: 'color' | 'bw';
  initialCopies?: number;
  calculateBill?: (colorMode: 'color' | 'bw', copies: number) => BillCalculationResult;
  t: Translations;
  onExecutePrint: (
    processedSheets: PreparedA4Sheet[],
    autoClearAfterPrint: boolean,
    earning?: PrintEarningSubmission
  ) => void;
  onDownloadConfiguredPdf: (processedSheets: PreparedA4Sheet[]) => Promise<void>;
  onClose: () => void;
}

export const PrintModal: React.FC<PrintModalProps> = ({
  sheets,
  paperSize,
  clearLabel,
  initialColorMode = 'bw',
  initialCopies = 1,
  calculateBill,
  t,
  onExecutePrint,
  onDownloadConfiguredPdf,
  onClose,
}) => {
  const [colorMode, setColorMode] = useState<'color' | 'bw'>(initialColorMode);
  const [autoClearAfterPrint, setAutoClearAfterPrint] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<'print' | 'pdf' | null>(null);
  const [manualBillOverride, setManualBillOverride] = useState<number | null>(null);

  const safeCopies = Math.max(1, initialCopies);
  const allIndices = useMemo(() => sheets.map((_, i) => i), [sheets]);

  const autoBill = useMemo(
    () => (calculateBill ? calculateBill(colorMode, safeCopies) : null),
    [calculateBill, colorMode, safeCopies]
  );
  const displayedBillAmount =
    manualBillOverride !== null
      ? manualBillOverride
      : autoBill?.amountInr ?? 0;

  const handleSelectColor = (next: 'color' | 'bw') => {
    setColorMode(next);
    setManualBillOverride(null);
  };

  const handlePrintClick = async () => {
    if (sheets.length === 0) return;
    setBusyAction('print');
    try {
      const processed = await prepareSheetsForPrint(sheets, {
        colorMode,
        marginMm: 0,
        pageIndices: allIndices,
        copies: 1,
      });
      onExecutePrint(
        processed,
        autoClearAfterPrint,
        calculateBill
          ? {
              amountInr: displayedBillAmount,
              colorMode,
              copies: safeCopies,
            }
          : undefined
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadClick = async () => {
    if (sheets.length === 0) return;
    setBusyAction('pdf');
    try {
      const processed = await prepareSheetsForPrint(sheets, {
        colorMode,
        marginMm: 0,
        pageIndices: allIndices,
        copies: safeCopies,
      });
      await onDownloadConfiguredPdf(processed);
    } finally {
      setBusyAction(null);
    }
  };

  const displayPaper = sheets[0]?.paperSize ?? paperSize;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]">
      <div className="flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <Printer className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {t.simplePrintTitle}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {t.simplePrintSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label={t.guideClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Paper & Sheet Count Summary */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700">
            <span>
              {t.printQuickPaperHint}: {displayPaper}
            </span>
            <span className="font-mono-tabular text-slate-900">
              {sheets.length} sheet{sheets.length === 1 ? '' : 's'}
            </span>
          </div>

          {/* Color vs B&W Toggle */}
          <div>
            <label className="mb-2 block text-xs font-bold text-slate-700">
              {t.colorModeLabel}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleSelectColor('bw')}
                className={`rounded-xl border-2 px-3 py-3 text-xs font-bold transition-all ${
                  colorMode === 'bw'
                    ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.colorBw}
              </button>
              <button
                type="button"
                onClick={() => handleSelectColor('color')}
                className={`rounded-xl border-2 px-3 py-3 text-xs font-bold transition-all ${
                  colorMode === 'color'
                    ? 'border-blue-700 bg-blue-700 text-white shadow-sm shadow-blue-700/20'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.colorFull}
              </button>
            </div>
          </div>

          {/* Amount Preview (Saved ONLY after Windows print dialog closes & user clicks OK) */}
          {autoBill && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/55 p-4 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                    <IndianRupee className="h-3.5 w-3.5" />
                    <span>{t.billAmountLabel}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-emerald-800">
                    {autoBill.summary} ({colorMode === 'bw' ? 'B&W' : 'Color'})
                  </div>
                </div>
                <div className="relative shrink-0">
                  <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 font-mono-tabular text-xs font-bold text-emerald-700">
                    ₹
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={BLUEPRINT_LIMITS.amountMax}
                    value={displayedBillAmount}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) =>
                      setManualBillOverride(
                        clampInt(
                          e.target.value,
                          0,
                          BLUEPRINT_LIMITS.amountMax,
                          0
                        )
                      )
                    }
                    className="h-10 w-24 rounded-lg border border-emerald-300 bg-white pr-2.5 pl-6 font-mono-tabular text-sm font-extrabold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Auto-clear after print */}
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-medium text-slate-800">
            <input
              type="checkbox"
              checked={autoClearAfterPrint}
              onChange={(e) => setAutoClearAfterPrint(e.target.checked)}
              className="h-4 w-4 rounded accent-blue-700"
            />
            <span>{clearLabel || t.autoClearAfterPrintLabel}</span>
          </label>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            onClick={() => void handleDownloadClick()}
            disabled={sheets.length === 0 || busyAction !== null}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t.downloadA4Pdf}</span>
          </button>
          <button
            type="button"
            onClick={() => void handlePrintClick()}
            disabled={sheets.length === 0 || busyAction !== null}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm shadow-blue-700/20 hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            <span>{t.openPrintWindowBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
