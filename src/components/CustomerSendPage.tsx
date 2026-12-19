import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Languages,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { Lang } from '../types/print';
import { TRANSLATIONS } from '../utils/i18n';
import {
  buildWhatsappShareUrl,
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
  lang: Lang;
  isPreview?: boolean;
  onChangeLang: (lang: Lang) => void;
  onSwitchToShopLogin?: () => void;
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
  lang,
  isPreview = false,
  onChangeLang,
  onSwitchToShopLogin,
}) => {
  const t = TRANSLATIONS[lang];
  const isTa = lang === 'ta';
  const photoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [customerName, setCustomerName] = useState('');
  // Default Print Type = Black & White (B&W); customer can tap to switch to Color
  const [printColor, setPrintColor] = useState<'color' | 'bw'>('bw');
  const [copies, setCopies] = useState(1);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sentSummary, setSentSummary] = useState<{
    name: string;
    color: 'color' | 'bw';
    copies: number;
    count: number;
  } | null>(null);
  const [sharedNoticeCount, setSharedNoticeCount] = useState(0);
  const [showWaHelp, setShowWaHelp] = useState(false);

  const cleanWaPhone = normalizeWhatsappNumber(whatsappPhone);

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
      setSelectedFiles((prev) => [...prev, ...files].slice(0, MAX_UPLOAD_FILES));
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
    if (!list) return;
    setError('');
    const incoming = Array.from(list);
    setSelectedFiles((prev) => [...prev, ...incoming].slice(0, MAX_UPLOAD_FILES));
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== index));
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
    try {
      const count = selectedFiles.length;
      await sendFilesToShopDesk({
        deskCode,
        customerName: cleanName,
        printColor,
        copies,
        files: selectedFiles,
      });
      setSentSummary({
        name: cleanName,
        color: printColor,
        copies,
        count,
      });
      setSelectedFiles([]);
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
            ? 'ஆதரிக்கப்படும் ஃபைல்கள்: JPG, PNG, WEBP, PDF, Excel, CSV.'
            : 'Supported files: JPG, PNG, WEBP, PDF, Excel (.xlsx/.xls), CSV.'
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
    }
  };

  return (
    <div className="min-h-screen bg-[#F1F5F9] px-3.5 py-4 text-slate-900 sm:px-4 sm:py-6">
      <div className="mx-auto max-w-md space-y-3.5">
        {/* Clean Shop Header Banner */}
        <div className="atelier-banner flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-white shadow-md shadow-slate-900/10">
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
          <div className="studio-card rounded-2xl border-emerald-200 p-6 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-lg font-bold text-slate-900">
                {t.customerSentSuccessTitle}
              </h1>
              <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800">
                <span className="text-blue-700">{sentSummary.name}</span>
                <span className="text-slate-300">•</span>
                <span>{sentSummary.count} {isTa ? 'ஃபைல்' : sentSummary.count === 1 ? 'file' : 'files'}</span>
                <span className="text-slate-300">•</span>
                <span>{sentSummary.color === 'bw' ? 'B&W' : isTa ? 'கலர்' : 'Color'}</span>
                <span className="text-slate-300">•</span>
                <span>{sentSummary.copies}x</span>
              </div>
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
              className="w-full rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-700/20 transition-colors hover:bg-blue-800"
            >
              {t.customerSendMoreBtn}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="studio-card rounded-2xl p-4 sm:p-5 space-y-5">
            {sharedNoticeCount > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  {isTa
                    ? `WhatsApp-லிருந்து ${sharedNoticeCount} ஃபைல் பெறப்பட்டது! பெயர் உள்ளிட்டு அனுப்பு அழுத்தவும்.`
                    : `Loaded ${sharedNoticeCount} file(s)! Enter your name and tap Send.`}
                </span>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                {error}
              </div>
            )}

            {/* STEP 1: Customer Name */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-700 font-mono-tabular text-[11px] font-bold text-white">
                  1
                </span>
                <label
                  htmlFor="customer-name-input"
                  className="text-xs font-bold text-slate-900"
                >
                  {t.customerNameLabel} <span className="text-red-600">*</span>
                </label>
              </div>
              <input
                id="customer-name-input"
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.customerNameMax}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={t.customerNamePlaceholder}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none sm:text-sm"
              />
            </div>

            {/* STEP 2: Pick Photos / PDF / Camera */}
            <div className="space-y-2.5 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-700 font-mono-tabular text-[11px] font-bold text-white">
                    2
                  </span>
                  <span className="text-xs font-bold text-slate-900">
                    {isTa ? 'ஃபைல் அல்லது போட்டோ தேர்வு' : 'Choose Files or Photo'}
                  </span>
                </div>
                <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
                  {selectedFiles.length}/{MAX_UPLOAD_FILES}
                </span>
              </div>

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
                accept="application/pdf,.pdf,.xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                className="hidden"
                onChange={(e) => {
                  handleAddFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  handleAddFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              {/* Clean 3-Tile Action Grid */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-2 py-3.5 text-center transition-colors hover:border-blue-400 hover:bg-blue-50 active:scale-[0.98]"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-blue-700 shadow-2xs ring-1 ring-blue-100">
                    <ImageIcon className="h-4.5 w-4.5" />
                  </span>
                  <span className="text-[11px] font-bold leading-tight text-slate-900">
                    {isTa ? 'போட்டோ / ID' : 'Photo / ID'}
                  </span>
                  <span className="text-[10px] text-slate-500">Gallery</span>
                </button>

                <button
                  type="button"
                  onClick={() => docInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2 py-3.5 text-center transition-colors hover:border-emerald-400 hover:bg-emerald-50 active:scale-[0.98]"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-emerald-700 shadow-2xs ring-1 ring-emerald-100">
                    <FileText className="h-4.5 w-4.5" />
                  </span>
                  <span className="text-[11px] font-bold leading-tight text-slate-900">
                    {isTa ? 'PDF / Excel' : 'PDF / Excel'}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {isTa ? 'ஆவணம்' : 'Documents'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-2 py-3.5 text-center transition-colors hover:border-indigo-400 hover:bg-indigo-50 active:scale-[0.98]"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-indigo-700 shadow-2xs ring-1 ring-indigo-100">
                    <Camera className="h-4.5 w-4.5" />
                  </span>
                  <span className="text-[11px] font-bold leading-tight text-slate-900">
                    {isTa ? 'கேமரா' : 'Camera'}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {isTa ? 'படம் எடு' : 'Take Photo'}
                  </span>
                </button>
              </div>

              {/* Selected Files List */}
              {selectedFiles.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/75 p-2">
                  {selectedFiles.map((file, idx) => {
                    const isPdf = file.name.toLowerCase().endsWith('.pdf');
                    const isExcel = /\.(xlsx?|csv)$/i.test(file.name);
                    return (
                      <div
                        key={`${file.name}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-2 shadow-2xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isPdf ? (
                            <FileText className="h-4 w-4 shrink-0 text-red-600" />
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
                    );
                  })}
                </div>
              )}

              {/* Collapsible WhatsApp File Help (Keeps UI Clean by Default) */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/70">
                <button
                  type="button"
                  onClick={() => setShowWaHelp((prev) => !prev)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-semibold text-slate-700 hover:text-slate-900"
                >
                  <span className="flex items-center gap-1.5">
                    <HelpCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>{t.customerWhatsappGuideTitle}</span>
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
                      showWaHelp ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {showWaHelp && (
                  <div className="border-t border-slate-200/80 px-3 py-2.5 space-y-1.5 text-[11px] leading-relaxed text-slate-600">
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

            {/* STEP 3: Print Type (B&W Default) & Copies */}
            <div className="space-y-2.5 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-700 font-mono-tabular text-[11px] font-bold text-white">
                  3
                </span>
                <span className="text-xs font-bold text-slate-900">
                  {isTa ? 'பிரிண்ட் வகை & நகல்கள்' : 'Print Type & Copies'}
                </span>
              </div>

              <div className="grid grid-cols-[1.4fr_1fr] gap-2.5">
                {/* Print Type: B&W selected by default, easy 1-tap Color switch */}
                <div>
                  <span className="block text-[11px] font-semibold text-slate-600">
                    {t.customerPrintTypeLabel}
                  </span>
                  <div className="mt-1 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setPrintColor('bw')}
                      className={`rounded-lg py-2 text-xs font-bold transition-all ${
                        printColor === 'bw'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      B&amp;W
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrintColor('color')}
                      className={`rounded-lg py-2 text-xs font-bold transition-all ${
                        printColor === 'color'
                          ? 'bg-blue-700 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isTa ? 'கலர்' : 'Color'}
                    </button>
                  </div>
                </div>

                {/* Touch-Friendly Copies Stepper */}
                <div>
                  <span className="block text-[11px] font-semibold text-slate-600">
                    {t.customerCopiesLabel}
                  </span>
                  <div className="mt-1 flex items-center justify-between rounded-xl border border-slate-200 bg-white p-1">
                    <button
                      type="button"
                      onClick={() => setCopies((c) => Math.max(1, c - 1))}
                      disabled={copies <= 1}
                      aria-label="Decrease copies"
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 transition-colors hover:bg-slate-200 disabled:opacity-40"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="font-mono-tabular text-sm font-bold text-slate-900">
                      {copies}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCopies((c) => Math.min(99, c + 1))}
                      disabled={copies >= 99}
                      aria-label="Increase copies"
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 transition-colors hover:bg-slate-200 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Primary Send Button */}
            <button
              type="submit"
              disabled={sending}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3.5 text-sm font-bold text-white shadow-md shadow-blue-700/20 transition-colors hover:bg-blue-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Send className="h-4 w-4" />
              <span>
                {sending
                  ? t.customerSendingBtn
                  : selectedFiles.length > 0
                  ? `${t.customerSendBtn} (${selectedFiles.length})`
                  : t.customerSendBtn}
              </span>
            </button>

            {/* Compact Shop WhatsApp Fallback (Optional) */}
            {waShareUrl && (
              <div className="border-t border-slate-100 pt-3.5 space-y-2">
                {selectedFiles.length > 0 &&
                typeof navigator !== 'undefined' &&
                typeof navigator.canShare === 'function' &&
                navigator.canShare({ files: selectedFiles }) ? (
                  <button
                    type="button"
                    onClick={() => {
                      const cleanName = customerName.trim() || 'Customer';
                      const toneText = printColor === 'bw' ? 'B&W' : 'Color';
                      void navigator
                        .share({
                          files: selectedFiles,
                          title: shopName || t.brand,
                          text: `Name: ${cleanName} | ${toneText} | ${copies} Copies (${shopName || t.brand})`,
                        })
                        .catch(() => {});
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-4 w-4 shrink-0 text-emerald-700" />
                    <span>
                      {isTa
                        ? `ஃபைலை WhatsApp-ல் அனுப்பு (${selectedFiles.length})`
                        : `Send via WhatsApp (${selectedFiles.length} file${selectedFiles.length > 1 ? 's' : ''})`}
                    </span>
                  </button>
                ) : (
                  <a
                    href={waShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-4 w-4 shrink-0 text-emerald-700" />
                    <span>
                      {t.customerWhatsappFallbackBtn} (+{cleanWaPhone})
                    </span>
                  </a>
                )}
              </div>
            )}

            <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-snug text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>{t.customerPrivacyNote}</span>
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
