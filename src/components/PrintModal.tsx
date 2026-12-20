import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  IndianRupee,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type { DesktopPrinterInfo } from '../types/desktop';
import type { PaperSize, PreparedA4Sheet, PrinterDevice } from '../types/print';
import type { Translations } from '../utils/i18n';
import { prepareSheetsForPrint } from '../utils/pdfTools';
import type { BillCalculationResult } from '../utils/pricing';
import { BLUEPRINT_LIMITS, clampInt } from '../utils/validation';

export interface PrintEarningSubmission {
  save: boolean;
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
  onConfirmBillOnly?: (opts: {
    amountInr: number;
    colorMode: 'color' | 'bw';
    copies: number;
  }) => Promise<void>;
  t: Translations;
  onChangePaperSize: (size: PaperSize) => void;
  onExecutePrint: (
    processedSheets: PreparedA4Sheet[],
    autoClearAfterPrint: boolean,
    earning?: PrintEarningSubmission,
    targetPrinter?: { deviceName?: string; silent: boolean; color: boolean }
  ) => void;
  onDownloadConfiguredPdf: (processedSheets: PreparedA4Sheet[]) => Promise<void>;
  onClose: () => void;
}

const STORAGE_KEY = 'printprep_saved_printers_v1';
const LAST_DEVICE_KEY = 'printprep_last_device_v1';
const SILENT_PREF_KEY = 'printprep_silent_print_v1';

const NETWORK_PORT_RE = /^(IP_|IPP|WSD|\\\\|https?:|tcp|socket|lpr|smb|bjnp|cnbjnp|brn|brw|ep[a-f0-9]|npi|net)/i;
const NETWORK_TEXT_RE = /\b\d{1,3}(?:\.\d{1,3}){3}\b|\b(wi-?fi|wireless|network|lan|ethernet|shared|airprint|eprint|ipp|wsd|epsonnet|bjnp|cnbjnp)\b|\\\\[^\\]+\\[^\\]+/i;
const VIRTUAL_PRINTER_RE = /(microsoft print to pdf|microsoft xps|onenote|fax|send to onenote|pdf24|foxit pdf|adobe pdf|cutepdf)/i;

function isDesktopPrinterNetwork(p: DesktopPrinterInfo): boolean {
  if (typeof p.isNetwork === 'boolean' && p.isNetwork) return true;
  if (p.serverName && p.serverName.trim()) return true;
  if (p.name?.trim().startsWith('\\\\')) return true;
  const port = (p.portName || '').trim();
  if (port && (NETWORK_PORT_RE.test(port) || NETWORK_TEXT_RE.test(port))) return true;
  const hay = `${p.name || ''} ${p.displayName || ''} ${p.description || ''}`;
  if (NETWORK_TEXT_RE.test(hay)) return true;
  return Boolean(p.isNetwork);
}

function isOlderThanV13(version?: string): boolean {
  if (!version) return true;
  const parts = version.split('.').map((n) => parseInt(n, 10) || 0);
  const [maj = 0, min = 0] = parts;
  return maj < 1 || (maj === 1 && min < 3);
}

function parsePrintRange(input: string, maxPages: number): number[] {
  const chosen = new Set<number>();
  const parts = input.split(',').map((s) => s.trim());
  for (const part of parts) {
    if (!part) continue;
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-');
      const a = parseInt(aStr, 10);
      const b = parseInt(bStr, 10);
      if (!Number.isNaN(a) && !Number.isNaN(b)) {
        const start = Math.max(1, Math.min(a, b));
        const end = Math.min(maxPages, Math.max(a, b));
        for (let p = start; p <= end; p++) chosen.add(p - 1);
      }
    } else {
      const p = parseInt(part, 10);
      if (!Number.isNaN(p) && p >= 1 && p <= maxPages) chosen.add(p - 1);
    }
  }
  return Array.from(chosen).sort((a, b) => a - b);
}

function loadSavedPrinters(): PrinterDevice[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const PrintModal: React.FC<PrintModalProps> = ({
  sheets,
  paperSize,
  clearLabel,
  initialColorMode = 'color',
  initialCopies = 1,
  calculateBill,
  onConfirmBillOnly,
  t,
  onChangePaperSize,
  onExecutePrint,
  onDownloadConfiguredPdf,
  onClose,
}) => {
  const [savedPrinters, setSavedPrinters] = useState<PrinterDevice[]>(() =>
    loadSavedPrinters()
  );
  const [detectedPrinters, setDetectedPrinters] = useState<DesktopPrinterInfo[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState<boolean>(false);
  const [silentDirectPrint, setSilentDirectPrint] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SILENT_PREF_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [selectedPrinterId, setSelectedPrinterId] = useState<string>(() => {
    try {
      const last = localStorage.getItem(LAST_DEVICE_KEY);
      return last ? `win:${last}` : 'system-all';
    } catch {
      return 'system-all';
    }
  });

  const desktopBridge =
    typeof window !== 'undefined' ? window.printprepDesktop : undefined;
  const isDesktopApp = Boolean(desktopBridge?.isDesktop);
  const supportsDirectDevicePrint = Boolean(desktopBridge?.printToDevice);
  const isOutdatedDesktopExe =
    isDesktopApp && isOlderThanV13(desktopBridge?.appVersion);

  const [addingProfile, setAddingProfile] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfilePaper, setNewProfilePaper] = useState<PaperSize>(paperSize);
  const [newProfileColor, setNewProfileColor] = useState<'color' | 'bw'>('color');

  const [copies, setCopies] = useState<number>(Math.max(1, initialCopies));
  const [colorMode, setColorMode] = useState<'color' | 'bw'>(initialColorMode);
  const [pageMode, setPageMode] = useState<'all' | 'odd' | 'even' | 'custom'>('all');
  const [customRange, setCustomRange] = useState<string>(`1-${Math.max(1, sheets.length)}`);
  const [marginMm, setMarginMm] = useState<number>(0);
  const [autoClearAfterPrint, setAutoClearAfterPrint] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<'print' | 'pdf' | 'bill' | null>(null);
  const [recordToEarnings, setRecordToEarnings] = useState<boolean>(true);
  const [manualBillOverride, setManualBillOverride] = useState<number | null>(null);
  const [billSavedOk, setBillSavedOk] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedPrinters));
    } catch {
      // Ignore storage quota issues
    }
  }, [savedPrinters]);

  useEffect(() => {
    try {
      localStorage.setItem(SILENT_PREF_KEY, silentDirectPrint ? '1' : '0');
    } catch {
      // Ignore storage issues
    }
  }, [silentDirectPrint]);

  const refreshWindowsPrinters = async () => {
    if (!desktopBridge?.listPrinters) return;
    setLoadingPrinters(true);
    try {
      const list = await desktopBridge.listPrinters();
      if (Array.isArray(list)) {
        const sorted = [...list].sort((a, b) => {
          if (Boolean(a.isDefault) !== Boolean(b.isDefault)) return a.isDefault ? -1 : 1;
          const aVirt = VIRTUAL_PRINTER_RE.test(a.name || '');
          const bVirt = VIRTUAL_PRINTER_RE.test(b.name || '');
          if (aVirt !== bVirt) return aVirt ? 1 : -1;
          const aNet = isDesktopPrinterNetwork(a);
          const bNet = isDesktopPrinterNetwork(b);
          if (aNet !== bNet) return aNet ? -1 : 1;
          return (a.displayName || a.name).localeCompare(b.displayName || b.name);
        });
        setDetectedPrinters(sorted);
        setSelectedPrinterId((prev) => {
          if (prev.startsWith('win:')) {
            const prevName = prev.slice(4);
            if (sorted.some((p) => p.name === prevName)) return prev;
          }
          if (prev.startsWith('saved-')) return prev;
          const def = sorted.find((p) => p.isDefault && !VIRTUAL_PRINTER_RE.test(p.name));
          return def ? `win:${def.name}` : prev;
        });
      }
    } catch {
      // Keep previous list on transient IPC error
    } finally {
      setLoadingPrinters(false);
    }
  };

  useEffect(() => {
    if (isDesktopApp) {
      void refreshWindowsPrinters();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktopApp]);

  const systemDevice: PrinterDevice = useMemo(
    () => ({
      id: 'system-all',
      name: t.systemPrintersName,
      kind: 'system',
      subtitle: t.systemPrintersDesc,
      defaultPaper: paperSize,
      defaultColor: 'color',
      defaultMarginMm: 0,
    }),
    [t.systemPrintersName, t.systemPrintersDesc, paperSize]
  );

  const allPrinters = useMemo(
    () => [systemDevice, ...savedPrinters],
    [systemDevice, savedPrinters]
  );

  const handleSelectPrinter = (dev: PrinterDevice) => {
    setSelectedPrinterId(dev.id);
    try {
      if (dev.id.startsWith('win:')) {
        localStorage.setItem(LAST_DEVICE_KEY, dev.id.slice(4));
      } else {
        localStorage.removeItem(LAST_DEVICE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    if (dev.kind === 'saved') {
      if (dev.defaultPaper !== paperSize) {
        onChangePaperSize(dev.defaultPaper);
      }
      setColorMode(dev.defaultColor);
      setMarginMm(dev.defaultMarginMm);
    }
  };

  const handleAddProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProfileName.trim();
    if (!trimmed) return;
    const profile: PrinterDevice = {
      id: `saved-${Date.now()}`,
      name: trimmed,
      kind: 'saved',
      subtitle: `${newProfilePaper} · ${newProfileColor === 'bw' ? 'B&W' : 'Color'}`,
      defaultPaper: newProfilePaper,
      defaultColor: newProfileColor,
      defaultMarginMm: marginMm,
    };
    setSavedPrinters((prev) => [...prev, profile]);
    setSelectedPrinterId(profile.id);
    if (newProfilePaper !== paperSize) {
      onChangePaperSize(newProfilePaper);
    }
    setColorMode(newProfileColor);
    setNewProfileName('');
    setAddingProfile(false);
  };

  const selectedIndices = useMemo(() => {
    const all = sheets.map((_, i) => i);
    if (pageMode === 'all') return all;
    if (pageMode === 'odd') return all.filter((i) => (i + 1) % 2 === 1);
    if (pageMode === 'even') {
      const evens = all.filter((i) => (i + 1) % 2 === 0);
      return evens.length > 0 ? evens : all;
    }
    const parsed = parsePrintRange(customRange, sheets.length);
    return parsed.length > 0 ? parsed : all;
  }, [sheets, pageMode, customRange]);

  const autoBill = useMemo(
    () => (calculateBill ? calculateBill(colorMode, copies) : null),
    [calculateBill, colorMode, copies]
  );
  const displayedBillAmount =
    manualBillOverride !== null
      ? manualBillOverride
      : autoBill?.amountInr ?? 0;

  const handlePrintClick = async () => {
    if (sheets.length === 0) return;
    setBusyAction('print');
    try {
      const processed = await prepareSheetsForPrint(sheets, {
        colorMode,
        marginMm,
        pageIndices: selectedIndices,
        copies,
      });
      const selectedWinDevice = selectedPrinterId.startsWith('win:')
        ? selectedPrinterId.slice(4)
        : undefined;
      onExecutePrint(
        processed,
        autoClearAfterPrint,
        calculateBill && !billSavedOk
          ? {
              save: recordToEarnings,
              amountInr: displayedBillAmount,
              colorMode,
              copies,
            }
          : undefined,
        supportsDirectDevicePrint
          ? {
              deviceName: selectedWinDevice,
              silent: Boolean(silentDirectPrint && selectedWinDevice),
              color: colorMode === 'color',
            }
          : undefined
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSystemDialogClick = async () => {
    if (sheets.length === 0) return;
    setBusyAction('print');
    try {
      const processed = await prepareSheetsForPrint(sheets, {
        colorMode,
        marginMm,
        pageIndices: selectedIndices,
        copies,
      });
      onExecutePrint(
        processed,
        autoClearAfterPrint,
        calculateBill && !billSavedOk
          ? {
              save: recordToEarnings,
              amountInr: displayedBillAmount,
              colorMode,
              copies,
            }
          : undefined,
        supportsDirectDevicePrint
          ? {
              silent: false,
              color: colorMode === 'color',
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
        marginMm,
        pageIndices: selectedIndices,
        copies,
      });
      await onDownloadConfiguredPdf(processed);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveBillOnly = async () => {
    if (!onConfirmBillOnly) return;
    setBusyAction('bill');
    try {
      await onConfirmBillOnly({
        amountInr: displayedBillAmount,
        colorMode,
        copies,
      });
      setBillSavedOk(true);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <Printer className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {t.printCenterTitle}
              </h3>
              <p className="text-xs text-slate-500">{t.printCenterSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label={t.guideClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Printer & Device Selector */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                {t.selectPrinterLabel}
              </label>
              <div className="flex items-center gap-2">
                {isDesktopApp && (
                  <button
                    type="button"
                    disabled={loadingPrinters}
                    onClick={() => void refreshWindowsPrinters()}
                    className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${loadingPrinters ? 'animate-spin' : ''}`}
                    />
                    <span>{t.refreshPrintersBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAddingProfile((v) => !v)}
                  className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap"
                >
                  {t.addPrinterProfileBtn}
                </button>
              </div>
            </div>

            {addingProfile && (
              <form
                onSubmit={handleAddProfile}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/40 p-3"
              >
                <input
                  type="text"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  placeholder={t.printerNamePlaceholder}
                  className="flex-1 min-w-[180px] rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <select
                  value={newProfilePaper}
                  onChange={(e) => setNewProfilePaper(e.target.value as PaperSize)}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                >
                  <option value="A4">A4</option>
                  <option value="A3">A3</option>
                </select>
                <select
                  value={newProfileColor}
                  onChange={(e) =>
                    setNewProfileColor(e.target.value as 'color' | 'bw')
                  }
                  className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                >
                  <option value="color">{t.colorFull}</option>
                  <option value="bw">{t.colorBw}</option>
                </select>
                <button
                  type="submit"
                  className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  {t.savePrinterBtn}
                </button>
              </form>
            )}

            {isDesktopApp && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500">
                  {loadingPrinters && detectedPrinters.length === 0
                    ? t.loadingPrintersLabel
                    : `${t.windowsPrintersFoundLabel} (${detectedPrinters.length})`}
                </div>
                {!loadingPrinters && detectedPrinters.length === 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] font-medium text-amber-900">
                    {t.noPrintersFoundHint}
                  </div>
                )}
                {detectedPrinters.map((wp) => {
                  const id = `win:${wp.name}`;
                  const selected = selectedPrinterId === id;
                  const isNet = isDesktopPrinterNetwork(wp);
                  const isVirt = VIRTUAL_PRINTER_RE.test(wp.name || '');
                  const serverHint =
                    wp.serverName && !String(wp.portName || '').includes(wp.serverName)
                      ? wp.serverName
                      : '';
                  const devObj: PrinterDevice = {
                    id,
                    name: wp.displayName || wp.name,
                    kind: 'system',
                    subtitle: [serverHint, wp.portName, wp.driverName || wp.description, wp.status]
                      .filter(Boolean)
                      .join(' · '),
                    defaultPaper: paperSize,
                    defaultColor: colorMode,
                    defaultMarginMm: marginMm,
                  };
                  return (
                    <div
                      key={id}
                      onClick={() => handleSelectPrinter(devObj)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectPrinter(devObj);
                        }
                      }}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
                        selected
                          ? isNet
                            ? 'border-emerald-600 bg-emerald-50/75'
                            : 'border-blue-600 bg-blue-50/75'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
                            selected
                              ? isNet
                                ? 'bg-emerald-600 text-white'
                                : 'bg-blue-700 text-white'
                              : isNet
                              ? 'bg-emerald-100 text-emerald-700'
                              : isVirt
                              ? 'bg-slate-100 text-slate-400'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {isNet ? (
                            <Wifi className="h-3.5 w-3.5" />
                          ) : (
                            <Printer className="h-3.5 w-3.5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-xs font-semibold text-slate-900">
                              {wp.displayName || wp.name}
                            </span>
                            {!isVirt && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                                  isNet
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-blue-100 text-blue-800'
                                }`}
                              >
                                {isNet ? t.networkPrinterBadge : t.localPrinterBadge}
                              </span>
                            )}
                            {wp.isDefault && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-amber-800">
                                {t.defaultPrinterBadge}
                              </span>
                            )}
                            {wp.workOffline && (
                              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-rose-800">
                                {t.offlinePrinterBadge}
                              </span>
                            )}
                          </div>
                          {devObj.subtitle && (
                            <div className="truncate text-[11px] text-slate-500">
                              {devObj.subtitle}
                            </div>
                          )}
                        </div>
                      </div>
                      {selected && (
                        <Check
                          className={`h-4 w-4 shrink-0 ${
                            isNet ? 'text-emerald-700' : 'text-blue-700'
                          }`}
                        />
                      )}
                    </div>
                  );
                })}
                {supportsDirectDevicePrint && selectedPrinterId.startsWith('win:') && (
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/50 px-3 py-2 text-xs font-medium text-blue-950">
                    <input
                      type="checkbox"
                      checked={silentDirectPrint}
                      onChange={(e) => setSilentDirectPrint(e.target.checked)}
                      className="h-4 w-4 rounded accent-blue-700"
                    />
                    <span>{t.directSilentPrintLabel}</span>
                  </label>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              {allPrinters.map((dev) => {
                const selected = selectedPrinterId === dev.id;
                return (
                  <div
                    key={dev.id}
                    onClick={() => handleSelectPrinter(dev)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectPrinter(dev);
                      }
                    }}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
                          selected
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {dev.kind === 'system' ? (
                          <Wifi className="h-3.5 w-3.5" />
                        ) : (
                          <Printer className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-900">
                          {dev.name}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {dev.subtitle}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {dev.kind === 'saved' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSavedPrinters((prev) =>
                              prev.filter((p) => p.id !== dev.id)
                            );
                            if (selectedPrinterId === dev.id) {
                              setSelectedPrinterId('system-all');
                            }
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          aria-label={t.removeBtn}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {selected && <Check className="h-4 w-4 text-blue-700" />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Print Configuration Grid */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
            {/* Paper Size */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t.paperSizeLabel}
              </label>
              {sheets[0]?.paperSize === '4x6' ||
              sheets[0]?.paperSize === '5x7' ||
              sheets[0]?.paperSize === '6x8' ? (
                <div className="rounded-lg border border-blue-600 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800">
                  {sheets[0].paperSize} Photo Sheet ({sheets[0].orientation})
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {(['A4', 'A3'] as PaperSize[]).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => onChangePaperSize(sz)}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                        paperSize === sz
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {sz} ({sz === 'A4' ? '210×297' : '297×420'})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Copies */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t.copiesCountLabel}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCopies((c) => Math.max(1, c - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  aria-label="Decrease copies"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={copies}
                  onChange={(e) =>
                    setCopies(
                      Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1))
                    )
                  }
                  className="h-9 w-20 rounded-lg border border-slate-200 bg-white text-center font-mono-tabular text-xs font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setCopies((c) => Math.min(50, c + 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  aria-label="Increase copies"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Color Mode */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t.colorModeLabel}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['color', t.colorFull],
                    ['bw', t.colorBw],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setColorMode(val)}
                    className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors truncate ${
                      colorMode === val
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* Print Scale & Margin */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t.marginModeLabel}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setMarginMm(0)}
                  className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors truncate ${
                    marginMm === 0
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t.marginActualSize}
                </button>
                <button
                  type="button"
                  onClick={() => setMarginMm(5)}
                  className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors truncate ${
                    marginMm === 5
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t.marginSafeFit}
                </button>
              </div>
            </div>

            {/* Pages to Print */}
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t.pageRangePrintLabel} ({selectedIndices.length} / {sheets.length})
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', t.allPagesLabel],
                    ['odd', t.oddPagesLabel],
                    ['even', t.evenPagesLabel],
                    ['custom', t.customPagesLabel],
                  ] as const
                ).map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPageMode(m)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      pageMode === m
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
                {pageMode === 'custom' && (
                  <input
                    type="text"
                    value={customRange}
                    onChange={(e) => setCustomRange(e.target.value)}
                    placeholder="1-3, 5"
                    className="ml-1 w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                )}
              </div>
            </div>
            {/* Auto-clear after print (One-time use) */}
            <div className="sm:col-span-2 border-t border-slate-200/80 pt-3">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={autoClearAfterPrint}
                  onChange={(e) => setAutoClearAfterPrint(e.target.checked)}
                  className="h-4 w-4 rounded accent-blue-700"
                />
                <span>{clearLabel || t.autoClearAfterPrintLabel}</span>
              </label>
            </div>
          </div>

          {autoBill && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                    <IndianRupee className="h-3.5 w-3.5" />
                    <span>{t.billAmountLabel}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-emerald-800">
                    {autoBill.summary} ({colorMode === 'bw' ? 'B&W' : 'Color'})
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 font-mono-tabular text-xs font-bold text-emerald-700">
                      ₹
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={BLUEPRINT_LIMITS.amountMax}
                      value={displayedBillAmount}
                      onChange={(e) => {
                        setBillSavedOk(false);
                        setManualBillOverride(
                          clampInt(
                            e.target.value,
                            0,
                            BLUEPRINT_LIMITS.amountMax,
                            0
                          )
                        );
                      }}
                      className="h-9 w-24 rounded-lg border border-emerald-300 bg-white pr-2.5 pl-6 font-mono-tabular text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  {onConfirmBillOnly && (
                    <button
                      type="button"
                      disabled={busyAction !== null || billSavedOk}
                      onClick={() => void handleSaveBillOnly()}
                      className="flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:bg-emerald-600/75 whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>
                        {billSavedOk ? t.billSavedToast : t.saveBillOnlyBtn}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-emerald-900">
                <input
                  type="checkbox"
                  checked={recordToEarnings}
                  onChange={(e) => setRecordToEarnings(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-700"
                />
                <span>{t.recordEarningsToggle}</span>
              </label>
            </div>
          )}

          <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 space-y-1 text-xs leading-relaxed text-blue-950">
            <p className="font-medium">
              {isDesktopApp && !supportsDirectDevicePrint && selectedPrinterId.startsWith('win:')
                ? t.v11PrinterFallbackHint
                : t.printerSystemHint}
            </p>
            {isOutdatedDesktopExe && (
              <p className="text-[11px] font-semibold text-amber-800">{t.v13UpdateHint}</p>
            )}
            <p className="text-[11px] text-slate-600">{t.privacyOneTimeNote}</p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            onClick={handleDownloadClick}
            disabled={sheets.length === 0 || busyAction !== null}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t.downloadPrintPdfBtn}</span>
          </button>
          {isDesktopApp && supportsDirectDevicePrint && (
            <button
              type="button"
              onClick={handleSystemDialogClick}
              disabled={sheets.length === 0 || busyAction !== null}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
            >
              <Wifi className="h-3.5 w-3.5" />
              <span>{t.systemPrintDialogBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePrintClick}
            disabled={sheets.length === 0 || busyAction !== null}
            className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{t.openSystemPrintBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
