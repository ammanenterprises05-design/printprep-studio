import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, IndianRupee, Minus, Plus, Printer, RefreshCw, X } from 'lucide-react';
import type { DesktopPrinterInfo } from '../types/desktop';
import type { Lang, PaperSize, PreparedA4Sheet } from '../types/print';
import type { Translations } from '../utils/i18n';
import { prepareSheetsForPrint } from '../utils/pdfTools';
import type { BillCalculationResult } from '../utils/pricing';
import { BLUEPRINT_LIMITS, clampInt } from '../utils/validation';

const PRINTER_PREF_KEY_LEGACY = 'printprep_selected_printer';
const PRINTER_PREF_KEY_BW = 'printprep_printer_bw';
const PRINTER_PREF_KEY_COLOR = 'printprep_printer_color';
const MANUAL_DIALOG_SENTINEL = '__manual__';

function getPrinterPrefKey(mode: 'color' | 'bw'): string {
  return mode === 'color' ? PRINTER_PREF_KEY_COLOR : PRINTER_PREF_KEY_BW;
}

function resolveSavedPrinterForMode(
  mode: 'color' | 'bw',
  validPrinters: DesktopPrinterInfo[]
): string {
  let saved = '';
  try {
    saved =
      window.localStorage.getItem(getPrinterPrefKey(mode)) ||
      window.localStorage.getItem(PRINTER_PREF_KEY_LEGACY) ||
      '';
  } catch {
    saved = '';
  }
  if (saved === MANUAL_DIALOG_SENTINEL) {
    return '';
  }
  if (saved && validPrinters.some((p) => p.name === saved)) {
    return saved;
  }
  const def = validPrinters.find((p) => p.isDefault);
  return def?.name ?? '';
}

function isDesktopDuplexSupported(version?: string): boolean {
  if (!version) return false;
  const parts = version.split('.').map((p) => parseInt(p, 10) || 0);
  const [maj = 0, min = 0, pat = 0] = parts;
  if (maj !== 1) return maj > 1;
  if (min !== 3) return min > 3;
  return pat >= 9;
}

async function createBlankSheetMatching(
  template: PreparedA4Sheet
): Promise<PreparedA4Sheet> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = template.dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(16, img.naturalWidth || img.width || 1240);
  canvas.height = Math.max(16, img.naturalHeight || img.height || 1754);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return {
    ...template,
    id: `${template.id}-blank-sep`,
    label: 'Blank separator',
    dataUrl: canvas.toDataURL('image/png'),
  };
}

async function fitSheetToOrientation(
  sheet: PreparedA4Sheet,
  targetOrientation: 'portrait' | 'landscape'
): Promise<PreparedA4Sheet> {
  if (sheet.orientation === targetOrientation) return sheet;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = sheet.dataUrl;
  });
  const srcW = Math.max(16, img.naturalWidth || img.width || 1240);
  const srcH = Math.max(16, img.naturalHeight || img.height || 1754);
  const longSide = Math.max(srcW, srcH);
  const shortSide = Math.min(srcW, srcH);
  const outW = targetOrientation === 'landscape' ? longSide : shortSide;
  const outH = targetOrientation === 'landscape' ? shortSide : longSide;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    const scale = Math.min(outW / srcW, outH / srcH);
    const dw = srcW * scale;
    const dh = srcH * scale;
    const dx = (outW - dw) / 2;
    const dy = (outH - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
  }
  return {
    ...sheet,
    orientation: targetOrientation,
    dataUrl: sheet.dataUrl.startsWith('data:image/png')
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', 0.97),
  };
}

export interface PrintEarningSubmission {
  amountInr: number;
  colorMode: 'color' | 'bw';
  copies: number;
  sidesOverride?: 'single' | 'double';
}

export interface DesktopDirectPrintTarget {
  deviceName: string;
  color: boolean;
  pageSize?: string;
  landscape?: boolean;
  duplexMode: 'simplex' | 'longEdge' | 'shortEdge';
}

interface PrintModalProps {
  sheets: PreparedA4Sheet[];
  paperSize: PaperSize;
  lang?: Lang;
  clearLabel?: string;
  initialColorMode?: 'color' | 'bw';
  initialSides?: 'single' | 'double';
  showSidesToggle?: boolean;
  initialCopies?: number;
  calculateBill?: (
    colorMode: 'color' | 'bw',
    copies: number,
    sidesOverride?: 'single' | 'double'
  ) => BillCalculationResult;
  t: Translations;
  onExecutePrint: (
    processedSheets: PreparedA4Sheet[],
    autoClearAfterPrint: boolean,
    earning?: PrintEarningSubmission,
    desktopPrint?: DesktopDirectPrintTarget
  ) => void;
  onDownloadConfiguredPdf: (processedSheets: PreparedA4Sheet[]) => Promise<void>;
  onClose: () => void;
}

export const PrintModal: React.FC<PrintModalProps> = ({
  sheets,
  paperSize,
  lang = 'en',
  clearLabel,
  initialColorMode = 'bw',
  initialSides,
  showSidesToggle = false,
  initialCopies = 1,
  calculateBill,
  t,
  onExecutePrint,
  onDownloadConfiguredPdf,
  onClose,
}) => {
  const isTa = lang === 'ta';
  const requestedCopies = Math.max(1, Math.min(50, Math.round(initialCopies || 1)));
  const desktopBridge =
    typeof window !== 'undefined' ? window.printprepDesktop : undefined;
  const isDesktop = Boolean(desktopBridge?.isDesktop && desktopBridge?.printToDevice);
  const supportsDuplex =
    isDesktop && isDesktopDuplexSupported(desktopBridge?.appVersion);

  const [colorMode, setColorMode] = useState<'color' | 'bw'>(initialColorMode);
  const [sidesOverride, setSidesOverride] = useState<'single' | 'double' | undefined>(
    showSidesToggle ? initialSides ?? 'single' : initialSides
  );
  const [printOrientation, setPrintOrientation] = useState<'portrait' | 'landscape'>(() =>
    sheets[0]?.orientation === 'landscape' ? 'landscape' : 'portrait'
  );
  const [duplexFlip, setDuplexFlip] = useState<'longEdge' | 'shortEdge'>(() =>
    sheets[0]?.orientation === 'landscape' ? 'shortEdge' : 'longEdge'
  );
  const [printCopies, setPrintCopies] = useState<number>(requestedCopies);
  const [autoClearAfterPrint, setAutoClearAfterPrint] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<'print' | 'manual' | 'pdf' | null>(null);
  const [manualBillOverride, setManualBillOverride] = useState<number | null>(null);
  const [printers, setPrinters] = useState<DesktopPrinterInfo[]>([]);
  const [selectedPrinter, setSelectedPrinter] = useState<string>('');
  const [refreshingPrinters, setRefreshingPrinters] = useState(false);

  useEffect(() => {
    setPrintCopies(requestedCopies);
    setManualBillOverride(null);
  }, [requestedCopies]);

  useEffect(() => {
    setSidesOverride(showSidesToggle ? initialSides ?? 'single' : initialSides);
    setManualBillOverride(null);
  }, [initialSides, showSidesToggle]);

  const loadPrinters = useCallback(
    async (modeForDefault: 'color' | 'bw') => {
      if (!isDesktop || !desktopBridge?.listPrinters) return;
      setRefreshingPrinters(true);
      try {
        const list = await desktopBridge.listPrinters();
        const valid = (Array.isArray(list) ? list : []).filter(
          (p) => typeof p?.name === 'string' && p.name.trim().length > 0
        );
        setPrinters(valid);
        setSelectedPrinter(resolveSavedPrinterForMode(modeForDefault, valid));
      } catch {
        setPrinters([]);
        setSelectedPrinter('');
      } finally {
        setRefreshingPrinters(false);
      }
    },
    [isDesktop, desktopBridge]
  );

  useEffect(() => {
    if (!isDesktop || !desktopBridge?.listPrinters) return;
    let cancelled = false;
    desktopBridge
      .listPrinters()
      .then((list) => {
        if (cancelled) return;
        const valid = (Array.isArray(list) ? list : []).filter(
          (p) => typeof p?.name === 'string' && p.name.trim().length > 0
        );
        setPrinters(valid);
        setSelectedPrinter(resolveSavedPrinterForMode(colorMode, valid));
      })
      .catch(() => {
        if (!cancelled) {
          setPrinters([]);
          setSelectedPrinter('');
        }
      });
    return () => {
      cancelled = true;
    };
    // Initial load only; subsequent color changes use handleSelectColor to switch saved printer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktop, desktopBridge]);

  const handlePrinterChange = (next: string) => {
    setSelectedPrinter(next);
    try {
      window.localStorage.setItem(
        getPrinterPrefKey(colorMode),
        next || MANUAL_DIALOG_SENTINEL
      );
    } catch {
      // Ignore storage failures
    }
  };

  const allIndices = useMemo(() => sheets.map((_, i) => i), [sheets]);

  const autoBill = useMemo(
    () =>
      calculateBill
        ? calculateBill(colorMode, printCopies, sidesOverride)
        : null,
    [calculateBill, colorMode, printCopies, sidesOverride]
  );
  const displayedBillAmount =
    manualBillOverride !== null
      ? manualBillOverride
      : autoBill?.amountInr ?? 0;

  const handleSelectColor = (next: 'color' | 'bw') => {
    setColorMode(next);
    setManualBillOverride(null);
    if (isDesktop && printers.length > 0) {
      setSelectedPrinter(resolveSavedPrinterForMode(next, printers));
    }
  };

  const handleSelectSides = (next: 'single' | 'double') => {
    setSidesOverride(next);
    setManualBillOverride(null);
  };

  const handleChangeCopies = (next: number) => {
    const safe = Math.max(1, Math.min(50, Math.round(next || 1)));
    setPrintCopies(safe);
    setManualBillOverride(null);
  };

  const handleSelectOrientation = (next: 'portrait' | 'landscape') => {
    setPrintOrientation(next);
    setDuplexFlip(next === 'landscape' ? 'shortEdge' : 'longEdge');
  };

  const handlePrintClick = async (forceManualDialog = false) => {
    if (sheets.length === 0) return;
    setBusyAction(forceManualDialog ? 'manual' : 'print');
    try {
      const preparedBase = await prepareSheetsForPrint(sheets, {
        colorMode,
        marginMm: 0,
        pageIndices: allIndices,
        copies: 1,
      });
      const baseProcessed = await Promise.all(
        preparedBase.map((s) => fitSheetToOrientation(s, printOrientation))
      );

      let processed = baseProcessed;
      if (baseProcessed.length > 0 && (sidesOverride === 'double' || printCopies > 1)) {
        const groups: PreparedA4Sheet[][] = [];
        if (sidesOverride === 'double' && baseProcessed.some((s) => Boolean(s.groupId))) {
          for (const sheet of baseProcessed) {
            const last = groups[groups.length - 1];
            if (last && last[0].groupId === sheet.groupId) {
              last.push(sheet);
            } else {
              groups.push([sheet]);
            }
          }
        } else {
          groups.push(baseProcessed);
        }

        const spacerCache = new Map<string, PreparedA4Sheet>();
        const expanded: PreparedA4Sheet[] = [];
        for (let c = 0; c < printCopies; c++) {
          for (let gIdx = 0; gIdx < groups.length; gIdx++) {
            const group = groups[gIdx];
            for (const sheet of group) {
              expanded.push({
                ...sheet,
                id: `${sheet.id}-copy-${c + 1}`,
              });
            }
            const isLastOverall = c === printCopies - 1 && gIdx === groups.length - 1;
            if (sidesOverride === 'double' && !isLastOverall && group.length % 2 === 1) {
              const template = group[group.length - 1];
              const sizeKey = `${template.paperSize}-${template.orientation}`;
              let spacer = spacerCache.get(sizeKey);
              if (!spacer) {
                spacer = await createBlankSheetMatching(template);
                spacerCache.set(sizeKey, spacer);
              }
              expanded.push({
                ...spacer,
                id: `${spacer.id}-copy-${c + 1}-g-${gIdx + 1}`,
              });
            }
          }
        }
        processed = expanded;
      }

      const resolvedPaperSize = sheets[0]?.paperSize ?? paperSize;
      const wantDouble = sidesOverride === 'double' && processed.length > 1;
      const canUseDirectPrint =
        !forceManualDialog &&
        isDesktop &&
        Boolean(selectedPrinter) &&
        (supportsDuplex || sidesOverride !== 'double');
      const desktopPrint: DesktopDirectPrintTarget | undefined = canUseDirectPrint
        ? {
            deviceName: selectedPrinter,
            color: colorMode === 'color',
            pageSize: resolvedPaperSize,
            landscape: printOrientation === 'landscape',
            duplexMode: wantDouble ? duplexFlip : 'simplex',
          }
        : undefined;

      onExecutePrint(
        processed,
        autoClearAfterPrint,
        calculateBill
          ? {
              amountInr: displayedBillAmount,
              colorMode,
              copies: printCopies,
              sidesOverride,
            }
          : undefined,
        desktopPrint
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadClick = async () => {
    if (sheets.length === 0) return;
    setBusyAction('pdf');
    try {
      const rawProcessed = await prepareSheetsForPrint(sheets, {
        colorMode,
        marginMm: 0,
        pageIndices: allIndices,
        copies: printCopies,
      });
      const processed = await Promise.all(
        rawProcessed.map((s) => fitSheetToOrientation(s, printOrientation))
      );
      await onDownloadConfiguredPdf(processed);
    } finally {
      setBusyAction(null);
    }
  };

  const displayPaper = sheets[0]?.paperSize ?? paperSize;
  const isDirectPrintActive =
    isDesktop &&
    Boolean(selectedPrinter) &&
    (supportsDuplex || sidesOverride !== 'double');

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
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
        <div className="overflow-y-auto p-5 space-y-4">
          {/* Paper & Sheet Count Summary */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700">
            <span>
              {t.printQuickPaperHint}: {displayPaper}
            </span>
            <span className="font-mono-tabular text-slate-900">
              {printCopies > 1
                ? `${sheets.length} × ${printCopies} = ${sheets.length * printCopies} sheets`
                : `${sheets.length} sheet${sheets.length === 1 ? '' : 's'}`}
            </span>
          </div>

          {/* Windows Desktop Printer Selector (Per-mode B&W / Color memory + Auto-Duplex) */}
          {isDesktop && printers.length > 0 && (
            <div
              className={`rounded-xl border p-3 ${
                selectedPrinter
                  ? 'border-blue-200 bg-blue-50/55'
                  : 'border-slate-200 bg-slate-50/80'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Printer className="h-3.5 w-3.5 text-blue-700" />
                  <span>
                    {isTa
                      ? `${colorMode === 'color' ? 'Color' : 'B&W'} பிரிண்டர் (${printers.length})`
                      : `${colorMode === 'color' ? 'Color' : 'B&W'} Printer (${printers.length})`}
                  </span>
                </label>
                <div className="flex items-center gap-1.5">
                  {selectedPrinter && (
                    <button
                      type="button"
                      onClick={() => void handlePrintClick(true)}
                      disabled={sheets.length === 0 || busyAction !== null}
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                      title={
                        isTa
                          ? 'இந்த ஒரு பிரிண்டுக்கு மட்டும் Windows Print விண்டோவைத் திறக்கவும்'
                          : 'Open Windows Print dialog for this print only'
                      }
                    >
                      {isTa ? 'Windows விண்டோ' : 'Windows Dialog'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void loadPrinters(colorMode)}
                    disabled={refreshingPrinters}
                    className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                    aria-label={isTa ? 'பிரிண்டர் பட்டியலைப் புதுப்பிக்கவும்' : 'Refresh printers'}
                    title={isTa ? 'பிரிண்டர் பட்டியலைப் புதுப்பிக்கவும்' : 'Refresh printers'}
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${refreshingPrinters ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>
              </div>
              <select
                value={selectedPrinter}
                onChange={(e) => handlePrinterChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="">
                  {isTa
                    ? 'Windows Print விண்டோ (ஒவ்வொரு முறையும் தேர்வு செய்)'
                    : 'Windows Print Dialog (Ask every time)'}
                </option>
                {printers.map((p) => {
                  const label = p.displayName || p.name;
                  return (
                    <option key={p.name} value={p.name}>
                      {p.isDefault ? `${label} (Default)` : label}
                    </option>
                  );
                })}
              </select>
              <p className="mt-1.5 text-[11px] font-medium text-slate-600">
                {selectedPrinter
                  ? isTa
                    ? 'B&W மற்றும் Color பிரிண்டர்கள் தனித்தனியாக சேமிக்கப்படும். வேற பிரிண்டரில் எடுக்க மேலே மாற்றவும்.'
                    : 'B&W and Color printers are saved separately. Switch above anytime for another printer.'
                  : isTa
                  ? 'பிரிண்ட் அழுத்தினால் Windows Print விண்டோ திறக்கும் — அதில் பிரிண்டரைத் தேர்வு செய்யலாம்.'
                  : 'Clicking Print opens the Windows Print dialog so you can pick any printer.'}
              </p>
            </div>
          )}

          {/* Copies Control (Auto-loaded from Customer QR Request) */}
          <div
            className={`rounded-xl border px-3.5 py-2.5 ${
              requestedCopies > 1 || printCopies > 1
                ? 'border-amber-300 bg-amber-50/75'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-800">
                  {t.copiesCountLabel}
                </div>
                {requestedCopies > 1 && (
                  <div className="mt-0.5 text-[11px] font-semibold text-amber-800">
                    {isTa
                      ? `கஸ்டமர் கேட்டது: ${requestedCopies} காப்பீஸ்`
                      : `Customer requested: ${requestedCopies} copies`}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleChangeCopies(printCopies - 1)}
                  disabled={printCopies <= 1}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  aria-label="Decrease copies"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={printCopies}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) =>
                    handleChangeCopies(clampInt(e.target.value, 1, 50, 1))
                  }
                  className="h-8 w-14 rounded-lg border border-slate-300 bg-white text-center font-mono-tabular text-sm font-extrabold text-slate-900 focus:border-blue-600 focus:outline-none"
                  aria-label={t.copiesCountLabel}
                />
                <button
                  type="button"
                  onClick={() => handleChangeCopies(printCopies + 1)}
                  disabled={printCopies >= 50}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  aria-label="Increase copies"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {printCopies > 1 && (
              <p className="mt-1.5 text-[11px] font-medium text-amber-900">
                {isDirectPrintActive
                  ? isTa
                    ? `${printCopies} காப்பீஸும் தேர்ந்தெடுத்த பிரிண்டருக்கு நேரடியாக அனுப்பப்படும்.`
                    : `${printCopies} copies will be sent directly to the selected printer.`
                  : isTa
                  ? `${printCopies} காப்பீஸும் நேரடியாகத் தயாரிக்கப்பட்டுவிட்டது. Windows Print விண்டோவில் Copies-ஐ 1 என வைக்கவும்.`
                  : `${printCopies} copies are already prepared. Keep Copies at 1 in the Windows Print dialog.`}
              </p>
            )}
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

          {/* Portrait vs Landscape Orientation Toggle */}
          <div>
            <label className="mb-2 block text-xs font-bold text-slate-700">
              {isTa ? 'பக்கத் திசை (Orientation)' : 'Page Orientation'}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleSelectOrientation('portrait')}
                className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-xs font-bold transition-all ${
                  printOrientation === 'portrait'
                    ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-4 w-3 rounded-[2px] border-2 ${
                    printOrientation === 'portrait' ? 'border-white' : 'border-slate-500'
                  }`}
                />
                <span>{isTa ? 'Portrait (நேராக)' : 'Portrait'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectOrientation('landscape')}
                className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-xs font-bold transition-all ${
                  printOrientation === 'landscape'
                    ? 'border-blue-700 bg-blue-700 text-white shadow-sm shadow-blue-700/20'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-3 w-4 rounded-[2px] border-2 ${
                    printOrientation === 'landscape' ? 'border-white' : 'border-slate-500'
                  }`}
                />
                <span>{isTa ? 'Landscape (அகலமாக)' : 'Landscape'}</span>
              </button>
            </div>
          </div>

          {/* Optional Single-Side vs Double-Side Toggle (for billing) */}
          {showSidesToggle && (
            <div>
              <label className="mb-2 block text-xs font-bold text-slate-700">
                {isTa ? 'பிரிண்ட் பக்க முறை (பில் கணக்கு)' : 'Print Sides (Billing)'}
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSelectSides('single')}
                  className={`rounded-xl border-2 px-3 py-2.5 text-xs font-bold transition-all ${
                    (sidesOverride ?? 'single') === 'single'
                      ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {isTa ? 'Single-Side (1 பக்கம்)' : 'Single-Side (1-Side)'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectSides('double')}
                  className={`rounded-xl border-2 px-3 py-2.5 text-xs font-bold transition-all ${
                    sidesOverride === 'double'
                      ? 'border-indigo-700 bg-indigo-700 text-white shadow-sm shadow-indigo-700/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {isTa ? 'Double-Side (முன் & பின்)' : 'Double-Side (Front & Back)'}
                </button>
              </div>
              {sidesOverride === 'double' && (
                <div className="mt-2.5 space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/55 p-3">
                  <div className="text-[11px] font-bold text-indigo-900">
                    {isTa ? 'திருப்பும் திசை (Duplex Flip)' : 'Flip Direction (Duplex Binding)'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDuplexFlip('longEdge')}
                      className={`rounded-lg border-2 px-2.5 py-2 text-[11px] font-bold transition-all ${
                        duplexFlip === 'longEdge'
                          ? 'border-indigo-700 bg-indigo-700 text-white shadow-sm'
                          : 'border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-50'
                      }`}
                    >
                      {isTa ? 'Flip on Long Edge' : 'Flip on Long Edge'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuplexFlip('shortEdge')}
                      className={`rounded-lg border-2 px-2.5 py-2 text-[11px] font-bold transition-all ${
                        duplexFlip === 'shortEdge'
                          ? 'border-indigo-700 bg-indigo-700 text-white shadow-sm'
                          : 'border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-50'
                      }`}
                    >
                      {isTa ? 'Flip on Short Edge' : 'Flip on Short Edge'}
                    </button>
                  </div>
                  <p className="text-[11px] font-medium text-indigo-800">
                    {duplexFlip === 'longEdge'
                      ? isTa
                        ? 'புத்தகம் போல் பக்கவாட்டில் திருப்பும் (நேரான / Portrait PDF-க்கு சிறந்தது).'
                        : 'Book-style side flip (best for portrait PDFs).'
                      : isTa
                      ? 'மேலே/கீழே திருப்பும் (அகலமான / Landscape & 2-up PDF-க்கு சிறந்தது).'
                      : 'Top-edge flip (best for landscape & 2-up PDFs).'}
                  </p>
                  <p
                    className={`text-[11px] font-semibold ${
                      selectedPrinter && !supportsDuplex
                        ? 'text-amber-700'
                        : 'text-indigo-700'
                    }`}
                  >
                    {selectedPrinter && supportsDuplex
                      ? isTa
                        ? 'Auto Front & Back (நேரடி டூப்ளக்ஸ்) — தானாகவே முன் & பின் பிரிண்ட் ஆகும்!'
                        : 'Auto Front & Back (Direct Duplex) — will print both sides automatically.'
                      : selectedPrinter && !supportsDuplex
                      ? isTa
                        ? 'தானாக Front & Back வர Windows App v1.3.9 அப்டேட் தேவை. இப்போது Manual Windows Print விண்டோ திறக்கும் — அதில் Two-sided ON செய்யவும்.'
                        : 'Automatic Front & Back needs Windows App v1.3.9. Opening manual Windows Print dialog — turn on Two-sided there.'
                      : isTa
                      ? 'Double-Side விலை கணக்கிடப்படும். Windows Print விண்டோவில் Two-sided ON செய்யவும்.'
                      : 'Double-side rate applied. Select Two-sided in Windows Print dialog.'}
                  </p>
                </div>
              )}
            </div>
          )}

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
            onClick={() => void handlePrintClick(false)}
            disabled={sheets.length === 0 || busyAction !== null}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm shadow-blue-700/20 hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            <span>
              {isDirectPrintActive
                ? printCopies > 1
                  ? isTa
                    ? `நேரடி பிரிண்ட் (${printCopies} காப்பி)`
                    : `Print Direct (${printCopies} copies)`
                  : isTa
                  ? 'நேரடி பிரிண்ட்'
                  : 'Print Direct'
                : printCopies > 1
                ? isTa
                  ? `பிரிண்ட் (${printCopies} காப்பி)`
                  : `Print (${printCopies} copies)`
                : t.openPrintWindowBtn}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
