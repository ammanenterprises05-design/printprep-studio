import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Eye,
  Layers,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Lang,
  PdfDocumentItem,
  PdfPageCleanOptions,
  PdfPageThumb,
} from '../types/print';
import { loadImageElement } from '../utils/imageProcessing';
import { renderPdfPageAsImage } from '../utils/pdfTools';
import {
  applyScanCleanToCanvas,
  DEFAULT_SCAN_CLEAN,
  SCAN_CLEAN_PRESETS,
} from '../utils/pdfScanClean';

interface PdfPageCleanModalProps {
  doc: PdfDocumentItem;
  page: PdfPageThumb;
  globalClean?: PdfPageCleanOptions;
  lang: Lang;
  onApplySingle: (docId: string, pageNumber: number, opts: PdfPageCleanOptions | undefined) => void;
  onApplyAll: (opts: PdfPageCleanOptions | undefined) => void;
  onClose: () => void;
}

const PREVIEW_MAX_WIDTH = 900;

export const PdfPageCleanModal: React.FC<PdfPageCleanModalProps> = ({
  doc,
  page,
  globalClean,
  lang,
  onApplySingle,
  onApplyAll,
  onClose,
}) => {
  const isTa = lang === 'ta';
  const [opts, setOpts] = useState<PdfPageCleanOptions>(
    page.clean
      ? { ...page.clean }
      : globalClean
      ? { ...globalClean }
      : { ...DEFAULT_SCAN_CLEAN }
  );
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [compareOriginal, setCompareOriginal] = useState<boolean>(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Load crisp preview of this PDF page once
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    void renderPdfPageAsImage(doc.bytes, page.pageNumber, PREVIEW_MAX_WIDTH, doc.password)
      .then((res) => loadImageElement(res.dataUrl))
      .then((img) => {
        if (!active) return;
        setSourceImg(img);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoadError(
          isTa
            ? 'இந்தப் பக்கத்தை Preview செய்ய முடியவில்லை.'
            : 'Could not render page preview.'
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [doc.bytes, doc.password, page.pageNumber, isTa]);

  // Escape key closes cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Live preview render whenever sliders/compare change
  useEffect(() => {
    if (!sourceImg || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const maxDim = 820;
    const scale = Math.min(1, maxDim / Math.max(1, sourceImg.width, sourceImg.height));
    const w = Math.max(1, Math.round(sourceImg.width * scale));
    const h = Math.max(1, Math.round(sourceImg.height * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(sourceImg, 0, 0, w, h);

    if (!compareOriginal) {
      applyScanCleanToCanvas(ctx, w, h, opts);
    }
  }, [sourceImg, opts, compareOriginal]);

  const hasExistingClean = Boolean(page.clean || globalClean);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-teal-50/70 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white shadow-xs">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display truncate text-base font-bold text-slate-900">
                {isTa
                  ? `ஸ்கேன் PDF தெளிவு · பக்கம் #${page.pageNumber}`
                  : `Clean Scanned PDF · Page #${page.pageNumber}`}
              </h2>
              <p className="truncate text-[11px] text-slate-600">{doc.fileName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-teal-100 hover:text-slate-900"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-4 sm:p-5 md:grid-cols-[1.2fr_1fr]">
          {/* Left: Live Preview */}
          <div className="flex flex-col items-center gap-3">
            <div className="flex min-h-[300px] w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 p-3 sm:min-h-[400px]">
              {loading ? (
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" />
              ) : loadError ? (
                <p className="text-xs font-semibold text-red-700">{loadError}</p>
              ) : (
                <canvas
                  ref={canvasRef}
                  style={{ transform: `rotate(${page.rotation}deg)` }}
                  className="max-h-[430px] w-auto max-w-full rounded bg-white shadow-md transition-transform"
                />
              )}
            </div>

            <div className="flex w-full items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setCompareOriginal((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  compareOriginal
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>
                  {compareOriginal
                    ? isTa
                      ? 'அசல் (Original)'
                      : 'Showing Original'
                    : isTa
                    ? 'அசலுடன் ஒப்பிடு'
                    : 'Compare Original'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCompareOriginal(false);
                  setOpts({ ...DEFAULT_SCAN_CLEAN });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{isTa ? 'ரீசெட்' : 'Reset'}</span>
              </button>
            </div>
          </div>

          {/* Right: Presets + Sliders */}
          <div className="space-y-4">
            {/* 1-Tap Presets */}
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="text-xs font-bold text-slate-800">
                {isTa ? 'வேகமாகத் தேர்ந்தெடுக்க (Presets)' : 'Quick Presets'}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {SCAN_CLEAN_PRESETS.map((preset) => {
                  const active =
                    opts.whitenBg === preset.values.whitenBg &&
                    opts.darkness === preset.values.darkness &&
                    opts.contrast === preset.values.contrast &&
                    opts.brightness === preset.values.brightness;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setCompareOriginal(false);
                        setOpts({ ...preset.values });
                      }}
                      className={`rounded-xl border px-2 py-2 text-[11px] font-bold transition-all ${
                        active
                          ? 'border-teal-700 bg-teal-700 text-white shadow-xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300'
                      }`}
                    >
                      {isTa ? preset.labelTa : preset.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sliders */}
            <div className="space-y-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div>
                <div className="mb-1 flex justify-between text-xs font-semibold text-slate-800">
                  <span>
                    {isTa ? 'பேக்ரவுண்ட் வெள்ளையாக்கு' : 'Whiten Background'}
                  </span>
                  <span className="font-mono-tabular text-teal-700">
                    {opts.whitenBg}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={opts.whitenBg}
                  onChange={(e) =>
                    setOpts((p) => ({ ...p, whitenBg: Number(e.target.value) }))
                  }
                  className="w-full accent-teal-700"
                />
                <p className="mt-0.5 text-[10px] text-slate-500">
                  {isTa
                    ? 'சாம்பல்/மஞ்சள் நிழலை நீக்கி வெள்ளைப் பேப்பராக்கும்'
                    : 'Removes grey/yellow scanner shadows & keeps stamps colored'}
                </p>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs font-semibold text-slate-800">
                  <span>{isTa ? 'எழுத்து அடர்த்தி' : 'Text Darkness'}</span>
                  <span className="font-mono-tabular text-teal-700">
                    {opts.darkness}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={opts.darkness}
                  onChange={(e) =>
                    setOpts((p) => ({ ...p, darkness: Number(e.target.value) }))
                  }
                  className="w-full accent-teal-700"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs font-semibold text-slate-800">
                  <span>{isTa ? 'கான்ட்ராஸ்ட் (Contrast)' : 'Contrast'}</span>
                  <span className="font-mono-tabular text-teal-700">
                    {opts.contrast > 0 ? `+${opts.contrast}` : opts.contrast}
                  </span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={80}
                  value={opts.contrast}
                  onChange={(e) =>
                    setOpts((p) => ({ ...p, contrast: Number(e.target.value) }))
                  }
                  className="w-full accent-teal-700"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs font-semibold text-slate-800">
                  <span>{isTa ? 'வெளிச்சம் (Brightness)' : 'Brightness'}</span>
                  <span className="font-mono-tabular text-teal-700">
                    {opts.brightness > 0 ? `+${opts.brightness}` : opts.brightness}
                  </span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={50}
                  value={opts.brightness}
                  onChange={(e) =>
                    setOpts((p) => ({ ...p, brightness: Number(e.target.value) }))
                  }
                  className="w-full accent-teal-700"
                />
              </div>
            </div>

            {hasExistingClean && (
              <div className="flex flex-wrap gap-2">
                {page.clean && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplySingle(doc.id, page.pageNumber, undefined);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>
                      {isTa ? 'இந்தப் பக்கத்தை அசல் ஆக்கு' : 'Clear This Page'}
                    </span>
                  </button>
                )}
                {globalClean && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplyAll(undefined);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>
                      {isTa ? 'அனைத்தையும் அசல் ஆக்கு' : 'Clear All Pages'}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer: Single Page vs All Pages */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {isTa ? 'ரத்து' : 'Cancel'}
          </button>

          <button
            type="button"
            disabled={loading || Boolean(loadError)}
            onClick={() => {
              onApplySingle(doc.id, page.pageNumber, { ...opts });
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-teal-800 disabled:opacity-60"
          >
            <Check className="h-4 w-4" />
            <span>
              {isTa
                ? `இந்தப் பக்கம் மட்டும் (#${page.pageNumber})`
                : `This Page Only (#${page.pageNumber})`}
            </span>
          </button>

          <button
            type="button"
            disabled={loading || Boolean(loadError)}
            onClick={() => {
              onApplyAll({ ...opts });
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-800 disabled:opacity-60"
          >
            <Layers className="h-4 w-4" />
            <span>{isTa ? 'அனைத்துப் பக்கங்களுக்கும் (All)' : 'Apply All Pages'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
