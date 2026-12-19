import React, { useState } from 'react';
import { CheckSquare, FileArchive, Square, X } from 'lucide-react';
import type { AppMode, PaperSize } from '../types/print';
import type { Translations } from '../utils/i18n';
import type { BatchZipFormat } from '../utils/pdfTools';

export interface ActiveModeSummary {
  modeKey: AppMode;
  title: string;
  detail: string;
  active: boolean;
}

interface BatchExportModalProps {
  modes: ActiveModeSummary[];
  paperSize: PaperSize;
  t: Translations;
  onExportZip: (
    selectedModes: AppMode[],
    format: BatchZipFormat
  ) => Promise<void>;
  onClose: () => void;
}

export const BatchExportModal: React.FC<BatchExportModalProps> = ({
  modes,
  paperSize,
  t,
  onExportZip,
  onClose,
}) => {
  const [selectedModes, setSelectedModes] = useState<AppMode[]>(() =>
    modes.filter((m) => m.active).map((m) => m.modeKey)
  );
  const [format, setFormat] = useState<BatchZipFormat>('both');
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleMode = (key: AppMode) => {
    setSelectedModes((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleDownload = async () => {
    if (selectedModes.length === 0) {
      setErrorMsg(t.batchNoActiveModes);
      return;
    }
    setExporting(true);
    setErrorMsg(null);
    try {
      await onExportZip(selectedModes, format);
      onClose();
    } catch {
      setErrorMsg('Failed to generate ZIP archive. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <FileArchive className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t.batchModalTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {t.batchModalSubtitle}
              </p>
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
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
              {errorMsg}
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>{t.batchSelectModesLabel}</span>
              <span className="font-mono-tabular text-slate-500">{paperSize}</span>
            </div>
            <div className="space-y-2">
              {modes.map((m) => {
                const checked = selectedModes.includes(m.modeKey);
                return (
                  <button
                    key={m.modeKey}
                    type="button"
                    disabled={!m.active}
                    onClick={() => toggleMode(m.modeKey)}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                      !m.active
                        ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-50'
                        : checked
                        ? 'border-blue-600 bg-blue-50/70 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {checked ? (
                        <CheckSquare className="h-4 w-4 shrink-0 text-blue-700" />
                      ) : (
                        <Square className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <div>
                        <div className="text-xs font-semibold">{m.title}</div>
                        <div className="text-[11px] text-slate-500">{m.detail}</div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-700">
              {t.batchContentLabel}
            </label>
            <div className="space-y-1.5">
              {(
                [
                  ['both', t.batchOptBoth],
                  ['pdf', t.batchOptPdfOnly],
                  ['images', t.batchOptImagesOnly],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setFormat(val)}
                  className={`flex w-full items-center justify-between rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                    format === val
                      ? 'border-blue-600 bg-blue-50 text-blue-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {t.cropCancel}
          </button>
          <button
            type="button"
            disabled={exporting || selectedModes.length === 0}
            onClick={() => void handleDownload()}
            className="flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <FileArchive className="h-4 w-4" />
            <span>
              {exporting ? t.batchGeneratingBtn : t.batchDownloadBtn}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
