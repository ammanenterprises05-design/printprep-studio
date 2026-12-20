import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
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
  User,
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

  const [step, setStep] = useState<1 | 2>(1);
  const [customerName, setCustomerName] = useState('');

  // Default Print Type = Black & White (B&W); customer can tap to switch to Color
  const [printColor, setPrintColor] = useState<'color' | 'bw'>('bw');
  const [copies, setCopies] = useState(1);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [sendStage, setSendStage] = useState<'preparing' | 'uploading' | null>(null);
  const [sendProgress, setSendProgress] = useState(0);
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

  const handleNextStep = () => {
    setError('');
    const cleanName = customerName.trim().slice(0, BLUEPRINT_LIMITS.customerNameMax);
    if (!cleanName) {
      setError(t.customerErrorName);
      return;
    }
    setCustomerName(cleanName);
    setStep(2);
  };

  const handleAddFiles = (list: FileList | null) => {
    if (!list) return;
    setError('');
    const incoming = Array.from(list);
    setSelectedFiles((prev) => [...prev, ...incoming].slice(0, MAX_UPLOAD_FILES));
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleDirectWhatsApp = () => {
    if (!waShareUrl) return;
    if (
      selectedFiles.length > 0 &&
      typeof navigator !== 'undefined' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: selectedFiles })
    ) {
      const cleanName = customerName.trim() || 'Customer';
      const toneText = printColor === 'bw' ? 'B&W' : 'Color';
      void navigator
        .share({
          files: selectedFiles,
          title: shopName || t.brand,
          text: `Name: ${cleanName} | ${toneText} | ${copies} Copies (${shopName || t.brand})`,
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

    if (step === 1) {
      handleNextStep();
      return;
    }

    const cleanName = customerName.trim().slice(0, BLUEPRINT_LIMITS.customerNameMax);
    if (!cleanName) {
      setStep(1);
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
      await sendFilesToShopDesk({
        deskCode,
        customerName: cleanName,
        printColor,
        copies,
        files: selectedFiles,
        onStageChange: setSendStage,
        onProgress: setSendProgress,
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
              <p className="text-xs leading-relaxed text-slate-600">
                {t.customerSentSuccessDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSentSummary(null);
                setError('');
                setStep(2);
              }}
              className="btn-3d btn-3d-blue w-full min-h-[48px] rounded-xl px-4 py-3 text-sm font-bold"
            >
              {t.customerSendMoreBtn}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="card-3d rounded-2xl border-indigo-200 border-b-indigo-500 bg-white/95 p-4 sm:p-5 space-y-4">
            {/* Compact 2-Step Progress Indicator */}
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  step === 1
                    ? 'bg-[#0f172a] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span className="font-mono-tabular">1</span>
                <span>{isTa ? 'உங்கள் பெயர்' : 'Your Name'}</span>
              </button>
              <div className="h-0.5 flex-1 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full rounded-full bg-[#1d4ed8] transition-all ${
                    step === 2 ? 'w-full' : 'w-1/3'
                  }`}
                />
              </div>
              <button
                type="button"
                disabled={!customerName.trim()}
                onClick={handleNextStep}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  step === 2
                    ? 'bg-[#0f172a] text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                <span className="font-mono-tabular">2</span>
                <span>{isTa ? 'ஃபைல் & அனுப்பு' : 'Files & Send'}</span>
              </button>
            </div>

            {sharedNoticeCount > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  {step === 1
                    ? isTa
                      ? `WhatsApp-லிருந்து ${sharedNoticeCount} ஃபைல் தயாராக உள்ளது! உங்கள் பெயரை உள்ளிட்டு Next அழுத்தவும்.`
                      : `${sharedNoticeCount} file(s) ready! Enter your name and tap Next.`
                    : isTa
                    ? `WhatsApp-லிருந்து ${sharedNoticeCount} ஃபைல் இணைக்கப்பட்டது! அனுப்பு அழுத்தவும்.`
                    : `Loaded ${sharedNoticeCount} file(s)! Tap Send to continue.`}
                </span>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {step === 1 ? (
              /* PAGE 1: Customer Name + Next */
              <div className="space-y-4 py-2">
                <div className="space-y-1.5 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
                    <User className="h-6 w-6" />
                  </div>
                  <h1 className="font-display pt-1 text-xl font-extrabold text-slate-900">
                    {isTa ? 'உங்கள் பெயரை உள்ளிடவும்' : 'Enter Your Name'}
                  </h1>
                  <p className="text-xs text-slate-500">
                    {isTa
                      ? 'கடை கவுண்டரில் உங்கள் பிரிண்டை உடனே அடையாளம் காண பெயர் உதவும்.'
                      : 'So the counter can identify your print order immediately.'}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="customer-name-input"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    {t.customerNameLabel} <span className="text-red-600">*</span>
                  </label>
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
                    className="w-full min-h-[48px] rounded-xl border border-indigo-200 bg-white px-4 py-3 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-3 focus:ring-blue-600/15 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  className="btn-3d btn-3d-blue flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold"
                >
                  <span>{isTa ? 'அடுத்து (Next)' : 'Next'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-snug text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{t.customerPrivacyNote}</span>
                </div>
              </div>
            ) : (
              /* PAGE 2: Files + Print Options + Send + Direct Send to WhatsApp */
              <div className="space-y-4">
                {/* Compact Name Bar with Edit */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <User className="h-4 w-4 shrink-0 text-blue-700" />
                    <span className="truncate text-xs font-bold text-slate-900">
                      {customerName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setStep(1);
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    <span>{isTa ? 'பெயர் மாற்று' : 'Edit'}</span>
                  </button>
                </div>

                {/* File Selection */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      {isTa ? 'ஃபைல் அல்லது போட்டோ தேர்வு' : 'Choose Files or Photo'}
                    </span>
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

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="btn-3d btn-3d-sky flex flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-4 text-center"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 text-white">
                        <ImageIcon className="h-5 w-5" />
                      </span>
                      <span className="text-xs font-bold leading-tight text-white">
                        {isTa ? 'போட்டோ / ID' : 'Photo / ID'}
                      </span>
                      <span className="text-[10px] font-medium text-sky-100">Gallery</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => docInputRef.current?.click()}
                      className="btn-3d btn-3d-rose flex flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-4 text-center"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 text-white">
                        <FileText className="h-5 w-5" />
                      </span>
                      <span className="text-xs font-bold leading-tight text-white">
                        PDF / Excel
                      </span>
                      <span className="text-[10px] font-medium text-rose-100">
                        {isTa ? 'ஆவணம்' : 'Documents'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="btn-3d btn-3d-violet flex flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-4 text-center"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 text-white">
                        <Camera className="h-5 w-5" />
                      </span>
                      <span className="text-xs font-bold leading-tight text-white">
                        {isTa ? 'கேமரா' : 'Camera'}
                      </span>
                      <span className="text-[10px] font-medium text-indigo-100">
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

                  {/* Collapsible WhatsApp File Help */}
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

                {/* Print Type & Copies — Colorful 3D Touch Controls */}
                <div className="grid grid-cols-[1.35fr_1fr] gap-3 border-t border-slate-100 pt-3.5">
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

                {/* Primary Send to Shop Counter Button + Live Gradient Progress */}
                <div className="space-y-2 pt-1">
                  <button
                    type="submit"
                    disabled={sending}
                    className="btn-3d btn-3d-blue relative flex w-full min-h-[50px] items-center justify-center gap-2 overflow-hidden rounded-xl px-4 py-3.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-85"
                  >
                    {sending && (
                      <div
                        className="absolute inset-y-0 left-0 bg-white/25 transition-all duration-150"
                        style={{ width: `${Math.max(6, sendProgress)}%` }}
                      />
                    )}
                    <Send className="relative h-4 w-4" />
                    <span className="relative tabular-nums">
                      {sending
                        ? sendStage === 'preparing'
                          ? isTa
                            ? 'ஃபைல் தயாராகிறது...'
                            : 'Preparing files...'
                          : isTa
                          ? `அனுப்புகிறது ${sendProgress}%`
                          : `Sending ${sendProgress}%`
                        : selectedFiles.length > 0
                        ? `${t.customerSendBtn} (${selectedFiles.length})`
                        : t.customerSendBtn}
                    </span>
                  </button>
                  {sending && (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-600 via-indigo-500 to-teal-500 transition-all duration-150"
                        style={{ width: `${Math.max(6, sendProgress)}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Direct "Send to WhatsApp" Button (number pre-configured from Shop Panel) */}
                {waShareUrl && (
                  <button
                    type="button"
                    onClick={handleDirectWhatsApp}
                    className="btn-3d btn-3d-whatsapp flex w-full min-h-[48px] items-center justify-center gap-2.5 rounded-xl px-4 py-3 text-sm font-bold"
                  >
                    <MessageCircle className="h-4.5 w-4.5 shrink-0" />
                    <span>Send to WhatsApp</span>
                  </button>
                )}

                <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-snug text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{t.customerPrivacyNote}</span>
                </div>
              </div>
            )}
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
