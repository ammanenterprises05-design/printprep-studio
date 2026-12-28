import React, { lazy, Suspense, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ExternalLink,
  FilePlus2,
  FileText,
  Printer,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  FilterPreset,
  Lang,
  PdfDocumentItem,
  PdfPageCleanOptions,
  PdfPageThumb,
  PdfPagesPerSheet,
  PdfSettings,
} from '../types/print';
import type { Translations } from '../utils/i18n';
import { createSamplePdfBytes } from '../utils/imageProcessing';
import { DEFAULT_SCAN_CLEAN } from '../utils/pdfScanClean';
import { loadPdfWithSignatureInfo } from '../utils/pdfTools';

const PdfPageCleanModal = lazy(() =>
  import('./PdfPageCleanModal').then((m) => ({
    default: m.PdfPageCleanModal,
  }))
);

interface PdfStudioProps {
  docs: PdfDocumentItem[];
  settings: PdfSettings;
  lang?: Lang;
  t: Translations;
  onAddDocs: (newDocs: PdfDocumentItem[]) => void;
  onUpdateDocPages: (docId: string, pages: PdfPageThumb[]) => void;
  onRemoveDoc: (docId: string) => void;
  onChangeSettings: (settings: PdfSettings) => void;
  onImportWordFiles?: (files: File[]) => Promise<void>;
  onRequestPasswordUnlock?: (fileName: string, bytes: Uint8Array) => void;
  onOpenPdfInAdobe?: (doc: PdfDocumentItem) => void;
  onPrintSingleDoc?: (doc: PdfDocumentItem) => void;
  onChangeDocSides?: (docId: string, sides: 'single' | 'double') => void;
  onClear: () => void;
}

function parsePageRange(input: string, maxPages: number): Set<number> {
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
        for (let p = start; p <= end; p++) chosen.add(p);
      }
    } else {
      const p = parseInt(part, 10);
      if (!Number.isNaN(p) && p >= 1 && p <= maxPages) chosen.add(p);
    }
  }
  return chosen;
}

export const PdfStudio: React.FC<PdfStudioProps> = ({
  docs,
  settings,
  lang = 'en',
  t,
  onAddDocs,
  onUpdateDocPages,
  onRemoveDoc,
  onChangeSettings,
  onImportWordFiles,
  onRequestPasswordUnlock,
  onOpenPdfInAdobe,
  onPrintSingleDoc,
  onChangeDocSides,
  onClear,
}) => {
  const isTa = lang === 'ta';
  const inputRef = useRef<HTMLInputElement>(null);
  const docsRef = useRef<PdfDocumentItem[]>(docs);
  docsRef.current = docs;
  const [rangeTexts, setRangeTexts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cleanTarget, setCleanTarget] = useState<{
    docId: string;
    pageNumber: number;
  } | null>(null);

  const customCleanedPageCount = docs.reduce(
    (sum, d) => sum + d.pages.filter((p) => Boolean(p.clean)).length,
    0
  );

  const handleApplySingleClean = (
    docId: string,
    pageNumber: number,
    opts: PdfPageCleanOptions | undefined
  ) => {
    const targetDoc = docs.find((d) => d.id === docId);
    if (!targetDoc) return;
    const nextPages = targetDoc.pages.map((p) =>
      p.pageNumber === pageNumber ? { ...p, clean: opts } : p
    );
    onUpdateDocPages(docId, nextPages);
  };

  const handleApplyAllClean = (opts: PdfPageCleanOptions | undefined) => {
    // Clear per-page overrides so the new global choice applies uniformly across all pages
    for (const d of docs) {
      if (d.pages.some((p) => p.clean)) {
        onUpdateDocPages(
          d.id,
          d.pages.map((p) => ({ ...p, clean: undefined }))
        );
      }
    }
    onChangeSettings({ ...settings, scanClean: opts });
  };

  const openCleanForFirstSelected = () => {
    for (const d of docs) {
      const first = d.pages.find((p) => p.selected) ?? d.pages[0];
      if (first) {
        setCleanTarget({ docId: d.id, pageNumber: first.pageNumber });
        return;
      }
    }
  };

  const formatPdfErr = (err: unknown, fileName?: string) => {
    const code = err instanceof Error ? err.message : '';
    const base =
      code === 'PDF_PASSWORD_PROTECTED' ? t.pdfPasswordError : t.pdfLoadError;
    return fileName ? `${fileName}: ${base}` : base;
  };

  const handleFiles = async (fileList: FileList) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const pdfFiles: File[] = [];
      const wordFiles: File[] = [];
      const errors: string[] = [];
      for (const file of Array.from(fileList)) {
        const isWord =
          file.type ===
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
          file.type === 'application/msword' ||
          /\.docx?$/i.test(file.name);
        if (isWord) {
          wordFiles.push(file);
          continue;
        }
        const isPdf =
          file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        if (isPdf) {
          pdfFiles.push(file);
        }
      }

      const PDF_CONCURRENCY = 4;
      for (let i = 0; i < pdfFiles.length; i += PDF_CONCURRENCY) {
        const chunk = pdfFiles.slice(i, i + PDF_CONCURRENCY);
        await Promise.all(
          chunk.map(async (file) => {
            const buf = await file.arrayBuffer();
            const bytes = new Uint8Array(buf);
            try {
              const id = `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
              const { thumbs, hasDigitalSignature } = await loadPdfWithSignatureInfo(
                bytes,
                undefined,
                (updatedThumbs) => {
                  const curDoc = docsRef.current.find((d) => d.id === id);
                  const merged = updatedThumbs.map((ut) => {
                    const prev = curDoc?.pages.find((p) => p.pageNumber === ut.pageNumber);
                    return prev
                      ? {
                          ...ut,
                          selected: prev.selected,
                          rotation: prev.rotation,
                          clean: prev.clean,
                        }
                      : ut;
                  });
                  onUpdateDocPages(id, merged);
                }
              );
              if (thumbs.length === 0) {
                errors.push(formatPdfErr(new Error('PDF_INVALID_OR_CORRUPT'), file.name));
                return;
              }
              setRangeTexts((prev) => ({
                ...prev,
                [id]: `1-${thumbs.length}`,
              }));
              onAddDocs([
                {
                  id,
                  fileName: file.name,
                  bytes,
                  pages: thumbs,
                  hasDigitalSignature,
                },
              ]);
            } catch (err) {
              const code = err instanceof Error ? err.message : '';
              if (code === 'PDF_PASSWORD_PROTECTED' && onRequestPasswordUnlock) {
                onRequestPasswordUnlock(file.name, bytes);
              } else {
                errors.push(formatPdfErr(err, file.name));
              }
            }
          })
        );
      }

      if (wordFiles.length > 0 && onImportWordFiles) {
        await onImportWordFiles(wordFiles);
      }
      if (errors.length > 0) {
        setErrorMsg(errors[0]);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSample = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const bytes = await createSamplePdfBytes();
      const { thumbs } = await loadPdfWithSignatureInfo(bytes);
      const id = `sample-pdf-${Date.now()}`;
      const preSelected = thumbs.map((p) => ({
        ...p,
        selected: p.pageNumber !== 4,
      }));
      setRangeTexts((prev) => ({ ...prev, [id]: '1-3, 5' }));
      onClear();
      onAddDocs([
        {
          id,
          fileName: 'Sample_Document_5Pages.pdf',
          bytes,
          pages: preSelected,
        },
      ]);
    } catch (err) {
      setErrorMsg(formatPdfErr(err));
    } finally {
      setLoading(false);
    }
  };

  const applyRangeText = (doc: PdfDocumentItem, val: string) => {
    setRangeTexts((prev) => ({ ...prev, [doc.id]: val }));
    if (!val.trim()) return;
    const set = parsePageRange(val, doc.pages.length);
    if (set.size > 0) {
      onUpdateDocPages(
        doc.id,
        doc.pages.map((p) => ({ ...p, selected: set.has(p.pageNumber) }))
      );
    }
  };

  const quickSelect = (
    doc: PdfDocumentItem,
    mode: 'all' | 'odd' | 'even' | 'none'
  ) => {
    const next = doc.pages.map((p) => ({
      ...p,
      selected:
        mode === 'all'
          ? true
          : mode === 'none'
          ? false
          : mode === 'odd'
          ? p.pageNumber % 2 === 1
          : p.pageNumber % 2 === 0,
    }));
    onUpdateDocPages(doc.id, next);
    const nums = next.filter((p) => p.selected).map((p) => p.pageNumber);
    setRangeTexts((prev) => ({ ...prev, [doc.id]: nums.join(', ') }));
  };

  const togglePage = (doc: PdfDocumentItem, pageNumber: number) => {
    onUpdateDocPages(
      doc.id,
      doc.pages.map((p) =>
        p.pageNumber === pageNumber ? { ...p, selected: !p.selected } : p
      )
    );
  };

  const rotatePage = (
    doc: PdfDocumentItem,
    pageNumber: number,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    onUpdateDocPages(
      doc.id,
      doc.pages.map((p) =>
        p.pageNumber === pageNumber
          ? {
              ...p,
              rotation: (((p.rotation + 90) % 360) as 0 | 90 | 180 | 270),
            }
          : p
      )
    );
  };

  const totalSelectedPages = docs.reduce(
    (sum, d) => sum + d.pages.filter((p) => p.selected).length,
    0
  );
  const totalPages = docs.reduce((sum, d) => sum + d.pages.length, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900">{t.pdfTitle}</h2>
          <p className="mt-1 text-sm text-slate-600">{t.pdfSubtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap"
          >
            {t.trySample}
          </button>
          {docs.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 whitespace-nowrap"
            >
              {t.clearAll}
            </button>
          )}
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept="application/pdf,.pdf,.docx,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {errorMsg && (
        <div className="flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="rounded p-0.5 text-red-500 hover:bg-red-100 hover:text-red-800"
            aria-label={t.guideClose}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {docs.length === 0 ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files?.length) {
              void handleFiles(e.dataTransfer.files);
            }
          }}
          className="flex min-h-[200px] w-full flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-blue-200 bg-gradient-to-b from-blue-50/45 to-slate-50/50 px-6 py-10 text-center transition-colors hover:border-blue-500 hover:from-blue-50/85 hover:to-blue-50/35"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100/80 text-blue-700 shadow-2xs">
            <Upload className="h-6 w-6" />
          </span>
          <span className="text-sm font-semibold text-slate-800">
            {loading ? t.buildingPreview : t.uploadPdfPrompt}
          </span>
          <span className="text-xs text-slate-500">{t.uploadPdfHint}</span>
        </button>
      ) : (
        <>
          {/* Multi-PDF Summary Header */}
          <div className="studio-card flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <FileText className="h-4 w-4 text-blue-700" />
              <span>
                {docs.length} PDF(s) · {totalSelectedPages}/{totalPages}{' '}
                {t.selectedPagesCount}
              </span>
            </div>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>{t.addMorePdfsBtn}</span>
            </button>
          </div>

          {/* Each Uploaded PDF Card */}
          <div className="space-y-4">
            {docs.map((doc, docIdx) => {
              const selectedCount = doc.pages.filter((p) => p.selected).length;
              const rangeVal =
                rangeTexts[doc.id] ?? `1-${Math.max(1, doc.pages.length)}`;
              return (
                <div
                  key={doc.id}
                  className="studio-card p-4 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-50 font-mono-tabular text-xs font-bold text-blue-700">
                        {docIdx + 1}
                      </span>
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {doc.fileName}
                      </span>
                      <span className="text-xs text-slate-500 font-mono-tabular shrink-0">
                        · {selectedCount}/{doc.pages.length} {t.selectedPagesCount}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {doc.printColor && (
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                            doc.printColor === 'color'
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : 'bg-slate-900 text-white'
                          }`}
                        >
                          {doc.printColor === 'color' ? (isTa ? 'கலர்' : 'Color') : 'B&W'}
                        </span>
                      )}
                      {typeof doc.copies === 'number' && doc.copies > 1 && (
                        <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-blue-800 whitespace-nowrap">
                          {doc.copies}x {t.copiesShort}
                        </span>
                      )}
                      {onChangeDocSides && (
                        <div
                          className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold"
                          role="group"
                          aria-label={isTa ? 'பிரிண்ட் பக்க முறை' : 'Print sides'}
                        >
                          <button
                            type="button"
                            onClick={() => onChangeDocSides(doc.id, 'single')}
                            className={`rounded-md px-2 py-0.5 transition-colors whitespace-nowrap ${
                              (doc.printSides ?? 'single') === 'single'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {isTa ? '1-Side' : '1-Side'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeDocSides(doc.id, 'double')}
                            className={`rounded-md px-2 py-0.5 transition-colors whitespace-nowrap ${
                              doc.printSides === 'double'
                                ? 'bg-indigo-700 text-white shadow-2xs'
                                : 'text-slate-500 hover:text-indigo-700'
                            }`}
                          >
                            {isTa ? '2-Side' : '2-Side'}
                          </button>
                        </div>
                      )}
                      {onPrintSingleDoc && docs.length >= 2 && selectedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => onPrintSingleDoc(doc)}
                          className="flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1 text-xs font-bold text-white shadow-2xs hover:bg-blue-800 whitespace-nowrap"
                          title={
                            isTa
                              ? 'இந்த PDF-ஐ மட்டும் தனியாகப் பிரிண்ட் செய்யவும்'
                              : 'Print only this PDF separately'
                          }
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>{isTa ? 'பிரிண்ட்' : 'Print'}</span>
                        </button>
                      )}
                      {onOpenPdfInAdobe && !doc.hasDigitalSignature && (
                        <button
                          type="button"
                          onClick={() => onOpenPdfInAdobe(doc)}
                          className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 whitespace-nowrap"
                          title={isTa ? 'Adobe Reader-இல் திறக்கவும்' : 'Open in Adobe Reader'}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Adobe</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveDoc(doc.id)}
                        className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t.removeBtn}</span>
                      </button>
                    </div>
                  </div>

                  {doc.hasDigitalSignature && (
                    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50/90 px-3.5 py-2.5">
                      <div className="flex items-start gap-2 min-w-0">
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-emerald-900">
                            {isTa
                              ? 'Digital Signature உள்ளது (கிரீன் டிக் சர்டிபிகேட்)'
                              : 'Digital Signature detected (Green Tick certificate)'}
                          </div>
                          <div className="text-[11px] text-emerald-800/90">
                            {isTa
                              ? 'உண்மையான கிரீன் டிக் உடன் பிரிண்ட் எடுக்க Adobe Reader-இல் திறக்கவும்.'
                              : 'Open in Adobe Reader to verify & print with the genuine Green Tick.'}
                          </div>
                        </div>
                      </div>
                      {onOpenPdfInAdobe && (
                        <button
                          type="button"
                          onClick={() => onOpenPdfInAdobe(doc)}
                          className="btn-3d btn-3d-emerald inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>
                            {isTa ? 'Adobe-இல் திற (Green Tick)' : 'Open in Adobe (Green Tick)'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="flex-1 min-w-[180px]">
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        {t.pageRangeLabel}
                      </label>
                      <input
                        type="text"
                        value={rangeVal}
                        onChange={(e) => applyRangeText(doc, e.target.value)}
                        placeholder={t.pageRangePlaceholder}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono-tabular text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          ['all', t.selectAll],
                          ['odd', t.selectOdd],
                          ['even', t.selectEven],
                          ['none', t.selectNone],
                        ] as const
                      ).map(([qMode, lbl]) => (
                        <button
                          key={qMode}
                          type="button"
                          onClick={() => quickSelect(doc, qMode)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Thumbnail Grid */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 max-h-[260px] overflow-y-auto pr-1 pt-1">
                    {doc.pages.map((pg) => (
                      <div
                        key={pg.pageNumber}
                        onClick={() => togglePage(doc, pg.pageNumber)}
                        className={`group relative cursor-pointer rounded-lg border p-2 transition-colors ${
                          pg.selected
                            ? 'border-blue-600 bg-blue-50/50 shadow-2xs'
                            : 'border-slate-200 bg-slate-50 opacity-60 hover:opacity-95'
                        }`}
                      >
                        <div className="relative flex h-24 items-center justify-center overflow-hidden rounded bg-white border border-slate-100">
                          {pg.thumbnailUrl ? (
                            <img
                              src={pg.thumbnailUrl}
                              alt={`Page ${pg.pageNumber}`}
                              style={{ transform: `rotate(${pg.rotation}deg)` }}
                              className="max-h-full max-w-full object-contain transition-transform"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-slate-100 animate-pulse text-xs font-bold text-slate-400">
                              {pg.pageNumber}
                            </div>
                          )}
                          <div
                            className={`absolute top-1.5 left-1.5 flex h-5 w-5 items-center justify-center rounded border ${
                              pg.selected
                                ? 'border-blue-700 bg-blue-700 text-white'
                                : 'border-slate-300 bg-white text-transparent'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </div>
                          <button
                            type="button"
                            onClick={(e) => rotatePage(doc, pg.pageNumber, e)}
                            title={t.rotateBtn}
                            className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white/95 text-slate-600 opacity-90 hover:text-slate-900"
                          >
                            <RotateCw className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCleanTarget({
                                docId: doc.id,
                                pageNumber: pg.pageNumber,
                              });
                            }}
                            title={
                              isTa
                                ? 'இந்தப் பக்கத்தைத் தெளிவாக்கு (Scan Clean)'
                                : 'Clean this scanned page'
                            }
                            className={`absolute right-1.5 bottom-1.5 flex h-6 w-6 items-center justify-center rounded border shadow-2xs transition-colors ${
                              pg.clean
                                ? 'border-teal-700 bg-teal-700 text-white'
                                : settings.scanClean
                                ? 'border-teal-300 bg-teal-50 text-teal-800'
                                : 'border-slate-200 bg-white/95 text-slate-600 hover:border-teal-400 hover:text-teal-700'
                            }`}
                          >
                            <Sparkles className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="mt-1 flex items-center justify-center gap-1 font-mono-tabular text-[11px] font-medium text-slate-700">
                          <span>#{pg.pageNumber}</span>
                          {pg.clean && (
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-teal-600"
                              title={isTa ? 'தெளிவாக்கப்பட்டது' : 'Cleaned'}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* A4 Layout & Edge Trim Options */}
          <div className="studio-card p-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {t.pagesPerA4Label}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      [1, t.page1PerA4, 'btn-3d-rose', 'border-rose-200 bg-rose-50/70 text-rose-900 hover:bg-rose-100/80'],
                      [2, t.page2PerA4, 'btn-3d-blue', 'border-blue-200 bg-blue-50/70 text-blue-900 hover:bg-blue-100/80'],
                      [4, t.page4PerA4, 'btn-3d-emerald', 'border-teal-200 bg-teal-50/70 text-teal-900 hover:bg-teal-100/80'],
                    ] as [PdfPagesPerSheet, string, string, string][]
                  ).map(([val, lbl, active3d, idleStyle]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        onChangeSettings({ ...settings, pagesPerSheet: val })
                      }
                      className={`btn-3d rounded-xl px-2 py-2 text-xs font-bold truncate ${
                        settings.pagesPerSheet === val ? active3d : idleStyle
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {t.printToneLabel}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['original', t.toneOriginal, 'btn-3d-sky', 'border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100/80'],
                      ['xerox-bw', t.toneBw, 'btn-3d-dark', 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'],
                      ['enhanced', t.toneEnhanced, 'btn-3d-violet', 'border-indigo-200 bg-indigo-50/70 text-indigo-900 hover:bg-indigo-100/80'],
                    ] as [FilterPreset, string, string, string][]
                  ).map(([val, lbl, active3d, idleStyle]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        onChangeSettings({
                          ...settings,
                          filter: val,
                          scanClean: undefined,
                        })
                      }
                      className={`btn-3d rounded-xl px-2 py-2 text-xs font-bold truncate ${
                        !settings.scanClean && settings.filter === val
                          ? active3d
                          : idleStyle
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {/* Scanned PDF Magic White (All Pages OR Single Page) */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="h-4 w-4 shrink-0 text-teal-700" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-teal-950 truncate">
                        {isTa
                          ? 'ஸ்கேன் PDF தெளிவு (Magic White)'
                          : 'Scan Clean (Magic White)'}
                      </div>
                      <div className="text-[10px] text-teal-800">
                        {settings.scanClean
                          ? isTa
                            ? 'அனைத்துப் பக்கங்களுக்கும் ON'
                            : 'Active on all pages'
                          : customCleanedPageCount > 0
                          ? isTa
                            ? `${customCleanedPageCount} பக்கம் மட்டும் மாற்றப்பட்டுள்ளது`
                            : `${customCleanedPageCount} page(s) cleaned`
                          : isTa
                          ? 'மங்கிய/நிழல் ஸ்கேனுக்கு ஏற்றது'
                          : 'Best for dull or shadowed scans'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleApplyAllClean(
                          settings.scanClean ? undefined : { ...DEFAULT_SCAN_CLEAN }
                        )
                      }
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                        settings.scanClean
                          ? 'bg-teal-700 text-white hover:bg-teal-800'
                          : 'border border-teal-300 bg-white text-teal-800 hover:bg-teal-100'
                      }`}
                    >
                      {settings.scanClean
                        ? isTa
                          ? 'All: ON'
                          : 'All: ON'
                        : isTa
                        ? 'All-க்கு ON'
                        : 'Apply All'}
                    </button>
                    <button
                      type="button"
                      onClick={openCleanForFirstSelected}
                      className="rounded-lg border border-teal-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
                    >
                      {isTa ? 'அட்ஜஸ்ட்' : 'Adjust'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3">
              <div className="flex-1 min-w-[200px]">
                <div className="mb-1 flex justify-between text-xs font-medium text-slate-700">
                  <span>{t.trimEdgeLabel}</span>
                  <span className="font-mono-tabular">
                    {settings.trimMarginPct}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={1}
                  value={settings.trimMarginPct}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      trimMarginPct: parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full accent-blue-700"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.showBorders}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, showBorders: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-blue-700"
                />
                <span>{t.borderToggle}</span>
              </label>
            </div>
          </div>
        </>
      )}

      {cleanTarget &&
        (() => {
          const targetDoc = docs.find((d) => d.id === cleanTarget.docId);
          const targetPage = targetDoc?.pages.find(
            (p) => p.pageNumber === cleanTarget.pageNumber
          );
          if (!targetDoc || !targetPage) return null;
          return (
            <Suspense fallback={null}>
              <PdfPageCleanModal
                doc={targetDoc}
                page={targetPage}
                globalClean={settings.scanClean}
                lang={lang}
                onApplySingle={handleApplySingleClean}
                onApplyAll={handleApplyAllClean}
                onClose={() => setCleanTarget(null)}
              />
            </Suspense>
          );
        })()}
    </div>
  );
};
