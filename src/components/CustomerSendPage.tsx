import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Languages,
  Minus,
  Plus,
  Printer,
  ShieldCheck,
  Upload,
  User,
  X,
} from 'lucide-react';
import type { Lang } from '../types/print';
import { TRANSLATIONS } from '../utils/i18n';
import {
  buildWhatsappShareUrl,
  type CustomerFilePrintOptions,
  fetchCustomerQrSettings,
  MAX_UPLOAD_FILES,
  normalizeWhatsappNumber,
  sendFilesToShopDesk,
} from '../utils/deskTransfer';
import {
  consumePendingSharedFiles,
  saveLastDeskContext,
} from '../utils/shareTargetStore';
import { BLUEPRINT_LIMITS } from '../utils/validation';
import { OfflineIndicator } from './OfflineIndicator';

interface CustomerSendPageProps {
  deskCode: string;
  shopName: string;
  whatsappPhone?: string;
  perFileOptions?: boolean;
  lang: Lang;
  isPreview?: boolean;
  onChangeLang: (lang: Lang) => void;
  onSwitchToShopLogin?: () => void;
}

function defaultOptionsForFile(file: File): CustomerFilePrintOptions {
  const lower = file.name.toLowerCase();
  const isDoc = /\.(pdf|docx?|xlsx?|csv)$/i.test(lower);
  const isPagedDoc = /\.(pdf|docx?)$/i.test(lower);
  return {
    printColor: isDoc ? 'bw' : 'color',
    copies: 1,
    ...(isPagedDoc ? { printSides: 'single' as const } : {}),
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const CustomerSendPage: React.FC<CustomerSendPageProps> = ({
  deskCode,
  shopName,
  whatsappPhone,
  perFileOptions: perFileOptionsProp,
  lang,
  isPreview = false,
  onChangeLang,
  onSwitchToShopLogin,
}) => {
  const t = TRANSLATIONS[lang];
  const isTa = lang === 'ta';
  const photoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const sendSectionRef = useRef<HTMLDivElement>(null);

  const draftKey = deskCode ? `pps_cust_draft_${deskCode}` : '';
  const loadDraft = () => {
    if (!draftKey || isPreview || typeof sessionStorage === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem(draftKey);
      return raw
        ? (JSON.parse(raw) as { name?: string; color?: 'color' | 'bw'; copies?: number })
        : null;
    } catch {
      return null;
    }
  };
  const initialDraft = loadDraft();

  const [customerName, setCustomerName] = useState(initialDraft?.name ?? '');
  const hasName = customerName.trim().length > 0;

  // Default Print Type = Black & White (B&W); customer can tap to switch to Color
  const [printColor, setPrintColor] = useState<'color' | 'bw'>(
    initialDraft?.color === 'color' ? 'color' : 'bw'
  );
  const [copies, setCopies] = useState(
    typeof initialDraft?.copies === 'number' && initialDraft.copies >= 1 && initialDraft.copies <= 99
      ? initialDraft.copies
      : 1
  );

  useEffect(() => {
    if (!draftKey || isPreview || typeof sessionStorage === 'undefined') return;
    try {
      sessionStorage.setItem(
        draftKey,
        JSON.stringify({ name: customerName, color: printColor, copies })
      );
    } catch {
      // Ignore storage quota/privacy restrictions
    }
  }, [draftKey, isPreview, customerName, printColor, copies]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [fileOptions, setFileOptions] = useState<CustomerFilePrintOptions[]>([]);
  const [perFileOptionsEnabled, setPerFileOptionsEnabled] = useState<boolean>(
    Boolean(perFileOptionsProp)
  );
  const [sending, setSending] = useState(false);
  const [sendStage, setSendStage] = useState<'preparing' | 'uploading' | null>(null);
  const [sendProgress, setSendProgress] = useState(0);
  const [error, setError] = useState('');
  const [sentSummary, setSentSummary] = useState<{
    name: string;
    color: 'color' | 'bw';
    copies: number;
    count: number;
    items?: Array<{
      name: string;
      printColor: 'color' | 'bw';
      copies: number;
      printSides?: 'single' | 'double';
    }>;
  } | null>(null);
  const [sharedNoticeCount, setSharedNoticeCount] = useState(0);
  const [showWaHelp, setShowWaHelp] = useState(false);

  const cleanWaPhone = normalizeWhatsappNumber(whatsappPhone);

  // Sync per-file options flag from preview prop or live server setting (works with already-printed QR posters!)
  useEffect(() => {
    if (isPreview) {
      setPerFileOptionsEnabled(Boolean(perFileOptionsProp));
      return;
    }
    if (perFileOptionsProp) {
      setPerFileOptionsEnabled(true);
    }
    if (!deskCode) return;
    let active = true;
    void fetchCustomerQrSettings(deskCode).then((res) => {
      if (!active || !res) return;
      setPerFileOptionsEnabled(res.perFileOptions);
    });
    return () => {
      active = false;
    };
  }, [deskCode, isPreview, perFileOptionsProp]);

  useEffect(() => {
    if (!deskCode || isPreview) return;
    void saveLastDeskContext({
      deskCode,
      shopName: shopName || '',
      whatsappPhone: cleanWaPhone,
    });
  }, [deskCode, shopName, cleanWaPhone, isPreview]);

  useEffect(() => {
    let active = true;
    void consumePendingSharedFiles().then((files) => {
      if (!active || files.length === 0) return;
      setSelectedFiles((prev) => {
        const room = Math.max(0, MAX_UPLOAD_FILES - prev.length);
        const added = files.slice(0, room);
        if (added.length > 0) {
          setFileOptions((optPrev) => [
            ...optPrev,
            ...added.map(defaultOptionsForFile),
          ]);
        }
        return [...prev, ...added];
      });
      setSharedNoticeCount(files.length);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (url.searchParams.has('shared')) {
          url.searchParams.delete('shared');
          window.history.replaceState({}, '', url.toString());
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const waShareUrl = cleanWaPhone
    ? buildWhatsappShareUrl({
        phone: cleanWaPhone,
        shopName: shopName || t.brand,
        deskCode,
        customerName,
        printColor,
        copies,
      })
    : '';

  const handleAddFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setError('');
    const incoming = Array.from(list);
    setSelectedFiles((prev) => {
      const room = Math.max(0, MAX_UPLOAD_FILES - prev.length);
      const added = incoming.slice(0, room);
      if (added.length > 0) {
        setFileOptions((optPrev) => [
          ...optPrev,
          ...added.map(defaultOptionsForFile),
        ]);
      }
      return [...prev, ...added];
    });
    // Guide customer's eyes straight to the highlighted "Send to Counter" button
    window.setTimeout(() => {
      sendSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 180);
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== index));
    setFileOptions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const updateFileOption = (
    index: number,
    patch: Partial<CustomerFilePrintOptions>
  ) => {
    setFileOptions((prev) => {
      const next = [...prev];
      const base =
        next[index] ??
        (selectedFiles[index]
          ? defaultOptionsForFile(selectedFiles[index])
          : { printColor: 'bw' as const, copies: 1 });
      next[index] = { ...base, ...patch };
      return next;
    });
  };

  const handleDirectWhatsApp = () => {
    if (!waShareUrl) return;
    if (
      selectedFiles.length > 0 &&
      typeof navigator !== 'undefined' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: selectedFiles })
    ) {
      const shopLabel = (shopName || t.brand).trim();
      void navigator
        .share({
          files: selectedFiles,
          title: shopLabel,
          text: `Hi ${shopLabel}`,
        })
        .catch(() => {
          window.location.href = waShareUrl;
        });
      return;
    }

    window.location.href = waShareUrl;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = customerName.trim().slice(0, BLUEPRINT_LIMITS.customerNameMax);
    if (!cleanName) {
      setError(t.customerErrorName);
      return;
    }
    if (selectedFiles.length === 0) {
      setError(t.customerErrorFiles);
      return;
    }

    setSending(true);
    setSendStage('preparing');
    setSendProgress(5);
    try {
      const count = selectedFiles.length;
      const resolvedFileOptions = perFileOptionsEnabled
        ? selectedFiles.map(
            (f, idx) => fileOptions[idx] ?? defaultOptionsForFile(f)
          )
        : undefined;
      const jobColor: 'color' | 'bw' = resolvedFileOptions
        ? resolvedFileOptions.some((o) => o.printColor === 'color')
          ? 'color'
          : 'bw'
        : printColor;
      const jobCopies = resolvedFileOptions ? 1 : copies;

      await sendFilesToShopDesk({
        deskCode,
        customerName: cleanName,
        printColor: jobColor,
        copies: jobCopies,
        files: selectedFiles,
        fileOptions: resolvedFileOptions,
        onStageChange: setSendStage,
        onProgress: setSendProgress,
      });
      setSentSummary({
        name: cleanName,
        color: jobColor,
        copies: jobCopies,
        count,
        items: resolvedFileOptions
          ? selectedFiles.map((f, idx) => ({
              name: f.name,
              ...resolvedFileOptions[idx],
            }))
          : undefined,
      });
      setSelectedFiles([]);
      setFileOptions([]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (
        msg === 'FILES_TOO_LARGE' ||
        msg === 'FILE_TOO_LARGE' ||
        msg === 'TOTAL_PAYLOAD_TOO_LARGE'
      ) {
        setError(
          isTa
            ? 'மொத்த ஃபைல் அளவு 24 MB-ஐ விட அதிகமாக உள்ளது. குறைந்த ஃபைல்களாக அனுப்பவும்.'
            : 'Total file size exceeds 24 MB. Please send fewer files at once.'
        );
      } else if (msg === 'UNSUPPORTED_FILE_TYPE') {
        setError(
          isTa
            ? 'ஆதரிக்கப்படும் ஃபைல்கள்: JPG, PNG, WEBP, PDF, Word (.docx/.doc), Excel, CSV.'
            : 'Supported files: JPG, PNG, WEBP, PDF, Word (.docx/.doc), Excel (.xlsx/.xls), CSV.'
        );
      } else {
        setError(
          isTa
            ? 'அனுப்ப முடியவில்லை. இணைய இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'
            : 'Failed to send files. Please check your internet connection and try again.'
        );
      }
    } finally {
      setSending(false);
      setSendStage(null);
      setSendProgress(0);
    }
  };

  return (
    <div className="min-h-screen vibrant-canvas px-3.5 py-4 text-slate-900 sm:px-4 sm:py-8">
      <div className="mx-auto max-w-md space-y-3.5">
        {/* Vibrant 3D Shop Header */}
        <div className="card-3d atelier-banner-vibrant flex items-center justify-between gap-3 rounded-2xl border-indigo-700 border-b-slate-950 px-4 py-3.5 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/20">
              <Printer className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display truncate text-base font-bold text-white">
                {shopName || t.brand}
              </div>
              <div className="text-[11px] font-medium text-blue-100/90">
                {isTa ? 'விரைவு பிரிண்ட் அனுப்புதல்' : 'Quick File Send to Counter'}
              </div>
            </div>
          </div>

          <div className="flex items-center rounded-lg border border-white/15 bg-slate-950/35 p-1 shrink-0">
            <Languages className="ml-1 mr-1 h-3.5 w-3.5 text-blue-200" />
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-blue-100'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('ta')}
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                lang === 'ta' ? 'bg-white text-slate-900 shadow-xs' : 'text-blue-100'
              }`}
            >
              தமிழ்
            </button>
          </div>
        </div>

        {sentSummary ? (
          <div className="card-3d rounded-2xl border-teal-200 border-b-teal-600 bg-gradient-to-b from-teal-50 to-white p-6 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-teal-100 text-teal-600 ring-1 ring-teal-200">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-xl font-extrabold text-slate-900">
                {t.customerSentSuccessTitle}
              </h1>
              {sentSummary.items && sentSummary.items.length > 0 ? (
                <div className="mx-auto max-w-sm space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-left">
                  <div className="text-[11px] font-bold text-slate-800">
                    {sentSummary.name} · {sentSummary.count}{' '}
                    {isTa ? 'ஃபைல்' : sentSummary.count === 1 ? 'file' : 'files'}
                  </div>
                  {sentSummary.items.map((item, idx) => (
                    <div
                      key={`${item.name}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px] shadow-2xs"
                    >
                      <span className="min-w-0 truncate font-medium text-slate-700">
                        {item.name}
                      </span>
                      <span className="shrink-0 font-mono-tabular font-bold text-slate-900">
                        {item.printColor === 'bw' ? 'B&W' : 'Color'} · {item.copies}x
                        {item.printSides === 'double'
                          ? ' · 2-Side'
                          : item.printSides === 'single'
                          ? ' · 1-Side'
                          : ''}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="inline-flex flex-wrap items-center justify-center gap-2 text-xs font-medium text-slate-600">
                  <span className="font-semibold text-slate-900">{sentSummary.name}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="tabular-nums">
                    {sentSummary.count}{' '}
                    {isTa ? 'ஃபைல்' : sentSummary.count === 1 ? 'file' : 'files'}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>
                    {sentSummary.color === 'bw' ? 'B&W' : isTa ? 'கலர்' : 'Color'}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="tabular-nums">{sentSummary.copies}x</span>
                </div>
              )}
              <p className="text-xs leading-relaxed text-slate-600">
                {t.customerSentSuccessDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSentSummary(null);
                setError('');
              }}
              className="btn-3d btn-3d-blue w-full min-h-[48px] rounded-xl px-4 py-3 text-sm font-bold"
            >
              {t.customerSendMoreBtn}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="card-3d rounded-2xl border-indigo-200 border-b-indigo-500 bg-white/95 p-4 sm:p-5 space-y-4">
            {/* Hidden file inputs */}
            <input
              ref={photoInputRef}
              type="file"
              multiple
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                handleAddFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={docInputRef}
              type="file"
              multiple
              accept="application/pdf,.pdf,.docx,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword,.xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              className="hidden"
              onChange={(e) => {
                handleAddFiles(e.target.files);
                e.target.value = '';
              }}
            />

            {sharedNoticeCount > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  {!hasName
                    ? isTa
                      ? `WhatsApp-லிருந்து ${sharedNoticeCount} ஃபைல் தயார்! கீழே உங்கள் பெயரை எழுதுங்கள்.`
                      : `${sharedNoticeCount} file(s) ready! Type your name below.`
                    : isTa
                    ? `WhatsApp-லிருந்து ${sharedNoticeCount} ஃபைல் இணைக்கப்பட்டது! அனுப்பு அழுத்தவும்.`
                    : `Loaded ${sharedNoticeCount} file(s)! Tap Send below.`}
                </span>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {/* Live Single-Screen Flow: 1. Name -> 2. File Buttons reveal dynamically -> 3. Send */}
            <div className="space-y-4">
              {/* STEP 1: Customer Name */}
              <div className="space-y-2">
                <label
                  htmlFor="customer-name-input"
                  className="flex items-center gap-2 text-xs font-extrabold text-slate-900"
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono-tabular text-[11px] font-extrabold transition-colors ${
                      hasName ? 'bg-emerald-600 text-white' : 'bg-blue-700 text-white'
                    }`}
                  >
                    {hasName ? '✓' : '1'}
                  </span>
                  <span>
                    {isTa ? 'உங்கள் பெயர்' : 'Your Name'}
                    <span className="ml-0.5 text-red-600">*</span>
                  </span>
                </label>

                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-blue-600" />
                  <input
                    id="customer-name-input"
                    type="text"
                    required
                    autoFocus
                    maxLength={BLUEPRINT_LIMITS.customerNameMax}
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder={t.customerNamePlaceholder}
                    className="w-full min-h-[52px] rounded-xl border-2 border-indigo-200 bg-white pl-10 pr-4 py-3 text-base font-semibold text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-3 focus:ring-blue-600/15 focus:outline-none"
                  />
                </div>

                {!hasName && selectedFiles.length === 0 && (
                  <p className="pt-0.5 text-center text-[11px] font-medium text-slate-500">
                    {isTa
                      ? 'பெயரை எழுதிய உடனே ஃபைல் பட்டன்கள் இங்கே வரும்'
                      : 'File buttons appear right here as you type your name'}
                  </p>
                )}
              </div>

              {/* STEP 2: Dynamically revealed the instant the customer types their name */}
              {(hasName || selectedFiles.length > 0) && (
                <div className="reveal-step space-y-3 border-t border-slate-100 pt-3.5">

                {/* EXACTLY TWO unmistakable solid 3D buttons with attention cue & glow */}
                <div className="space-y-3">
                  {selectedFiles.length === 0 ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-blue-800">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-700 font-mono-tabular text-[11px] text-white">
                          2
                        </span>
                        <span>
                          {isTa ? 'இங்கே ஃபைலை சேர்க்கவும்' : 'Add your file here'}
                        </span>
                        <span className="arrow-nudge inline-block text-sm font-black text-blue-700">
                          ↓
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => photoInputRef.current?.click()}
                          className="btn-3d btn-3d-sky pick-glow-sky flex min-h-[136px] flex-col items-center justify-center gap-2 rounded-2xl border-b-[5px] px-3 py-4 text-center active:translate-y-0.5"
                        >
                          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/25 text-white ring-1 ring-white/30">
                            <ImageIcon className="h-7 w-7" />
                          </span>
                          <span className="font-display text-base font-extrabold leading-tight text-white">
                            {isTa ? 'போட்டோ' : 'Photos'}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-white/25 px-2.5 py-0.5 text-[11px] font-bold text-white">
                            <Upload className="h-3 w-3" />
                            <span>{isTa ? 'தொடுக' : 'Tap'}</span>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => docInputRef.current?.click()}
                          className="btn-3d btn-3d-rose pick-glow-rose flex min-h-[136px] flex-col items-center justify-center gap-2 rounded-2xl border-b-[5px] px-3 py-4 text-center active:translate-y-0.5"
                        >
                          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/25 text-white ring-1 ring-white/30">
                            <FileText className="h-7 w-7" />
                          </span>
                          <span className="font-display text-[15px] font-extrabold leading-snug text-white">
                            PDF / Word / Excel
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-white/25 px-2.5 py-0.5 text-[11px] font-bold text-white">
                            <Upload className="h-3 w-3" />
                            <span>{isTa ? 'தொடுக' : 'Tap'}</span>
                          </span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Selected Files List + Ready cue + compact 2-button "+ Add more" row */
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
                        <span className="flex items-center gap-2 min-w-0">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          <span className="truncate">
                            {isTa
                              ? `${selectedFiles.length} ஃபைல் தயார்! கீழே அனுப்பு அழுத்தவும்.`
                              : `${selectedFiles.length} file(s) ready! Tap Send below.`}
                          </span>
                        </span>
                        <span className="font-mono-tabular text-[11px] font-semibold text-emerald-700 shrink-0">
                          {selectedFiles.length}/{MAX_UPLOAD_FILES}
                        </span>
                      </div>

                      <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/75 p-2">
                        {selectedFiles.map((file, idx) => {
                          const isPdf = file.name.toLowerCase().endsWith('.pdf');
                          const isWord = /\.docx?$/i.test(file.name);
                          const isExcel = /\.(xlsx?|csv)$/i.test(file.name);
                          const isPagedDoc = isPdf || isWord;
                          const opt = fileOptions[idx] ?? defaultOptionsForFile(file);
                          return (
                            <div
                              key={`${file.name}-${idx}`}
                              className="rounded-lg bg-white px-2.5 py-2 shadow-2xs space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  {isPdf ? (
                                    <FileText className="h-4 w-4 shrink-0 text-red-600" />
                                  ) : isWord ? (
                                    <FileText className="h-4 w-4 shrink-0 text-blue-600" />
                                  ) : isExcel ? (
                                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-600" />
                                  ) : (
                                    <ImageIcon className="h-4 w-4 shrink-0 text-blue-700" />
                                  )}
                                  <div className="min-w-0">
                                    <div className="truncate text-xs font-semibold text-slate-800">
                                      {file.name}
                                    </div>
                                    <div className="text-[10px] text-slate-500">
                                      {formatBytes(file.size)}
                                    </div>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => handleRemoveFile(idx)}
                                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                  aria-label="Remove file"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>

                              {perFileOptionsEnabled && (
                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateFileOption(idx, { printColor: 'bw' })
                                      }
                                      className={`rounded-md px-2 py-1 transition-colors ${
                                        opt.printColor === 'bw'
                                          ? 'bg-slate-900 text-white shadow-2xs'
                                          : 'text-slate-600 hover:text-slate-900'
                                      }`}
                                    >
                                      B&amp;W
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateFileOption(idx, { printColor: 'color' })
                                      }
                                      className={`rounded-md px-2 py-1 transition-colors ${
                                        opt.printColor === 'color'
                                          ? 'bg-amber-400 text-slate-950 shadow-2xs'
                                          : 'text-slate-600 hover:text-slate-900'
                                      }`}
                                    >
                                      {isTa ? 'கலர்' : 'Color'}
                                    </button>
                                  </div>

                                  {isPagedDoc && (
                                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateFileOption(idx, { printSides: 'single' })
                                        }
                                        className={`rounded-md px-2 py-1 transition-colors ${
                                          (opt.printSides ?? 'single') === 'single'
                                            ? 'bg-white text-slate-900 shadow-2xs'
                                            : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                      >
                                        1-Side
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateFileOption(idx, { printSides: 'double' })
                                        }
                                        className={`rounded-md px-2 py-1 transition-colors ${
                                          opt.printSides === 'double'
                                            ? 'bg-indigo-700 text-white shadow-2xs'
                                            : 'text-slate-600 hover:text-indigo-700'
                                        }`}
                                      >
                                        2-Side
                                      </button>
                                    </div>
                                  )}

                                  <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateFileOption(idx, {
                                          copies: Math.max(1, opt.copies - 1),
                                        })
                                      }
                                      disabled={opt.copies <= 1}
                                      aria-label="Decrease file copies"
                                      className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-slate-700 shadow-2xs disabled:opacity-40"
                                    >
                                      <Minus className="h-3.5 w-3.5" />
                                    </button>
                                    <span className="min-w-[22px] text-center font-mono-tabular text-xs font-extrabold text-slate-900">
                                      {opt.copies}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateFileOption(idx, {
                                          copies: Math.min(99, opt.copies + 1),
                                        })
                                      }
                                      disabled={opt.copies >= 99}
                                      aria-label="Increase file copies"
                                      className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-600 text-white shadow-2xs disabled:opacity-40"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Same 2 buttons compactly for adding more files */}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => photoInputRef.current?.click()}
                          className="btn-3d btn-3d-sky flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>{isTa ? 'போட்டோ' : 'Photos'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => docInputRef.current?.click()}
                          className="btn-3d btn-3d-rose flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span className="truncate">PDF / Word / Excel</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Collapsible WhatsApp File Help */}
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50/60">
                    <button
                      type="button"
                      onClick={() => setShowWaHelp((prev) => !prev)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-semibold text-amber-900 hover:text-amber-950"
                    >
                      <span className="flex items-center gap-1.5">
                        <HelpCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span>{t.customerWhatsappGuideTitle}</span>
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 shrink-0 text-amber-600 transition-transform ${
                          showWaHelp ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {showWaHelp && (
                      <div className="border-t border-amber-200/70 px-3 py-2.5 space-y-1.5 text-[11px] leading-relaxed text-amber-950/90">
                        <div className="flex items-start gap-2">
                          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500 font-mono-tabular text-[10px] font-bold text-white">
                            1
                          </span>
                          <span>{t.customerWhatsappGuideStep1}</span>
                        </div>
                        <div className="flex items-start gap-2">
                          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500 font-mono-tabular text-[10px] font-bold text-white">
                            2
                          </span>
                          <span>{t.customerWhatsappGuideStep2}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Print Type, Copies & Send — revealed once files are attached */}
                {selectedFiles.length > 0 && (
                  <div className="reveal-step space-y-3.5 border-t border-slate-100 pt-3.5">
                    {!perFileOptionsEnabled && (
                    <div className="grid grid-cols-[1.35fr_1fr] gap-3">
                      <div>
                        <span className="block text-[11px] font-bold text-slate-700">
                          {t.customerPrintTypeLabel}
                        </span>
                        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPrintColor('bw')}
                            className={`btn-3d min-h-[44px] rounded-xl text-xs font-bold ${
                              printColor === 'bw'
                                ? 'btn-3d-dark'
                                : 'btn-3d-white text-slate-700'
                            }`}
                          >
                            B&amp;W
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintColor('color')}
                            className={`btn-3d min-h-[44px] rounded-xl text-xs font-bold ${
                              printColor === 'color'
                                ? 'btn-3d-amber'
                                : 'border-amber-200 bg-amber-50/75 text-amber-900 hover:bg-amber-100/80'
                            }`}
                          >
                            {isTa ? 'கலர்' : 'Color'}
                          </button>
                        </div>
                      </div>

                      <div>
                        <span className="block text-[11px] font-bold text-slate-700">
                          {t.customerCopiesLabel}
                        </span>
                        <div className="mt-1.5 flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => setCopies((c) => Math.max(1, c - 1))}
                            disabled={copies <= 1}
                            aria-label="Decrease copies"
                            className="btn-3d btn-3d-white flex h-[44px] w-[44px] items-center justify-center rounded-xl disabled:opacity-40"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="font-mono-tabular text-base font-extrabold text-slate-900">
                            {copies}
                          </span>
                          <button
                            type="button"
                            onClick={() => setCopies((c) => Math.min(99, c + 1))}
                            disabled={copies >= 99}
                            aria-label="Increase copies"
                            className="btn-3d btn-3d-emerald flex h-[44px] w-[44px] items-center justify-center rounded-xl disabled:opacity-40"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                    )}

                    {/* Primary Hero 3D Green "Print" Button — Sticky & high-contrast so customers spot it immediately */}
                    <div
                      ref={sendSectionRef}
                      className="sticky bottom-3 z-30 -mx-1 space-y-2 rounded-2xl border-2 border-emerald-300 bg-white/95 p-2.5 shadow-[0_14px_34px_rgba(22,163,74,0.28)] backdrop-blur-sm"
                    >
                      {!sending && (
                        <div className="flex items-center justify-center gap-1.5 text-[12px] font-extrabold text-emerald-800">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 font-mono-tabular text-[11px] text-white shadow-xs">
                            3
                          </span>
                          <span>
                            {isTa
                              ? 'கடைசி படி: Print அழுத்தவும்'
                              : 'Final step: Tap Print'}
                          </span>
                          <span className="arrow-nudge inline-block text-sm font-black text-emerald-600">
                            ↓
                          </span>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={sending}
                        className={`relative flex min-h-[66px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-emerald-500 border-b-[5px] border-b-emerald-800 bg-gradient-to-b from-green-500 via-emerald-500 to-emerald-700 px-4 py-3.5 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_10px_24px_rgba(22,163,74,0.45)] transition-all duration-150 hover:brightness-105 hover:-translate-y-[1px] active:translate-y-[3px] active:border-b-2 disabled:opacity-80 ${
                          !sending ? 'send-ready-pulse-green' : ''
                        }`}
                      >
                        {sending && (
                          <div
                            className="absolute inset-y-0 left-0 bg-white/25 transition-all duration-150"
                            style={{ width: `${Math.max(6, sendProgress)}%` }}
                          />
                        )}
                        <span className="relative flex items-center gap-2 text-[18px] font-extrabold tracking-tight tabular-nums drop-shadow-[0_1px_1px_rgba(0,0,0,0.2)]">
                          <Printer className="h-5 w-5" />
                          <span>
                            {sending
                              ? sendStage === 'preparing'
                                ? isTa
                                  ? 'ஃபைல் தயாராகிறது...'
                                  : 'Preparing files...'
                                : isTa
                                ? `அனுப்புகிறது ${sendProgress}%`
                                : `Sending ${sendProgress}%`
                              : selectedFiles.length > 1
                              ? `${t.customerSendBtn} (${selectedFiles.length})`
                              : t.customerSendBtn}
                          </span>
                          {!sending && <ArrowRight className="h-5 w-5" />}
                        </span>
                        {!sending && (
                          <span className="relative mt-0.5 text-[11px] font-semibold text-emerald-50">
                            {isTa
                              ? 'நேரடியாக கடை கம்ப்யூட்டருக்கு உடனே செல்லும்'
                              : 'Instant · Goes straight to the shop counter PC'}
                          </span>
                        )}
                      </button>

                      {sending && (
                        <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-100">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-green-500 via-emerald-500 to-emerald-600 transition-all duration-150"
                            style={{ width: `${Math.max(6, sendProgress)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              )}

              {/* Compact round WhatsApp logo icon button */}
              {waShareUrl && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={handleDirectWhatsApp}
                    aria-label={isTa ? 'WhatsApp வழியாக அனுப்பு' : 'Send via WhatsApp'}
                    title={isTa ? 'WhatsApp' : 'WhatsApp'}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-[#25D366] text-white shadow-sm ring-1 ring-black/5 transition-transform hover:scale-105 hover:bg-[#20ba5a] active:scale-95"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5 fill-current"
                      aria-hidden="true"
                    >
                      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2Zm5.8 14.08c-.24.68-1.42 1.3-1.95 1.38-.5.07-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.2-1.18-1.57-1.18-2.99s.74-2.12 1.01-2.41c.26-.29.58-.36.77-.36h.55c.18 0 .42-.07.65.5.24.58.82 2 .89 2.14.07.15.12.32.02.52-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.75 1.24 1.62 2.01 1.11.99 2.05 1.3 2.34 1.44.29.15.46.12.63-.07.17-.2.73-.85.92-1.14.19-.29.39-.24.65-.15.27.1 1.68.79 1.97.94.29.14.48.21.55.33.07.12.07.7-.17 1.38Z" />
                    </svg>
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-snug text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>{t.customerPrivacyNote}</span>
              </div>
            </div>
          </form>
        )}

        {!isPreview && onSwitchToShopLogin && (
          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={onSwitchToShopLogin}
              className="text-[11px] font-medium text-slate-400 underline underline-offset-4 hover:text-slate-600"
            >
              {isTa
                ? 'நீங்கள் கடை உரிமையாளரா? கடை லாகின் பக்கம் செல்'
                : 'Shop owner? Switch to Shop Login'}
            </button>
          </div>
        )}
      </div>
      <OfflineIndicator lang={lang} />
    </div>
  );
};
