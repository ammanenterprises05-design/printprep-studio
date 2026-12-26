import React from 'react';
import {
  Camera,
  CreditCard,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Images,
  IndianRupee,
  Printer,
  QrCode,
  Radio,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppMode,
  LiveCustomerJobMeta,
  ShopPrintRates,
} from '../types/print';
import type { Translations } from '../utils/i18n';
import {
  classifyLiveFiles,
  inferSuggestedMode,
  isExcelLiveFile,
  isImageLiveFile,
  isPdfLiveFile,
} from '../utils/deskTransfer';
import { DEFAULT_SHOP_RATES } from '../utils/firebase';
import { estimateLiveJobBill } from '../utils/pricing';

interface LiveInboxPanelProps {
  deskCode: string;
  connected: boolean;
  jobs: LiveCustomerJobMeta[];
  loadingJobId: string | null;
  rates?: ShopPrintRates;
  t: Translations;
  onOpenQrModal: () => void;
  onLoadJob: (job: LiveCustomerJobMeta, forceMode?: AppMode) => void;
  onDirectPrintJob: (job: LiveCustomerJobMeta) => void;
  onDismissJob: (jobId: string) => void;
  onClearAll: () => void;
}

function formatTimeAgo(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  return `${mins}m ago`;
}

export const LiveInboxPanel: React.FC<LiveInboxPanelProps> = ({
  deskCode,
  connected,
  jobs,
  loadingJobId,
  rates,
  t,
  onOpenQrModal,
  onLoadJob,
  onDirectPrintJob,
  onDismissJob,
  onClearAll,
}) => {
  const effectiveRates: ShopPrintRates = rates ?? {
    shopUid: '',
    ...DEFAULT_SHOP_RATES,
    updatedAtMs: 0,
  };
  return (
    <section className="studio-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <Radio
              className={`h-4 w-4 ${
                connected ? 'text-emerald-600' : 'text-amber-500'
              }`}
            />
            <h2 className="font-display text-sm font-bold text-slate-900">
              {t.liveInboxTitle}
            </h2>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
              connected
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connected ? 'bg-emerald-600' : 'bg-amber-500'
              }`}
            />
            {connected ? t.liveInboxConnected : t.liveInboxConnecting}
          </span>

          <span className="font-mono text-[11px] text-slate-400">
            {deskCode}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {jobs.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="btn-3d btn-3d-white inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t.clearInboxBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenQrModal}
            className="btn-3d btn-3d-violet inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span>{t.deskQrBtn}</span>
          </button>
        </div>
      </div>

      {jobs.length === 0 ? (
        <p className="mt-2.5 text-xs text-slate-500">{t.liveInboxEmpty}</p>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {jobs.map((job) => {
            const suggested = inferSuggestedMode(job);
            const classified = classifyLiveFiles(job.files);
            const hasImagesOrPdf = job.files.some(
              (f) => isImageLiveFile(f) || isPdfLiveFile(f) || classified.wordFiles.includes(f)
            );
            const hasPdf = job.files.some(isPdfLiveFile) || classified.wordFiles.length > 0;
            const hasExcel = job.files.some(isExcelLiveFile);
            const isLoading = loadingJobId === job.jobId;

            const typeBreakdown = [
              classified.idCardFiles.length > 0
                ? `${classified.idCardFiles.length} ID`
                : '',
              classified.pdfFiles.length > 0
                ? `${classified.pdfFiles.length} PDF`
                : '',
              classified.wordFiles.length > 0
                ? `${classified.wordFiles.length} Word`
                : '',
              classified.photoFiles.length > 0
                ? `${classified.photoFiles.length} Photo`
                : '',
              classified.excelFiles.length > 0
                ? `${classified.excelFiles.length} Excel`
                : '',
            ]
              .filter(Boolean)
              .join(' · ');

            const estimatedBill = estimateLiveJobBill(job, effectiveRates);

            return (
              <div
                key={job.jobId}
                className="card-3d flex flex-col justify-between gap-2.5 rounded-2xl border-blue-200 border-b-blue-500 bg-gradient-to-br from-blue-50/75 via-white to-teal-50/55 p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-bold text-slate-900">
                        {job.customerName}
                      </span>
                      <span
                        title={estimatedBill.summary}
                        className="inline-flex items-center gap-0.5 rounded-md bg-teal-100 px-1.5 py-0.5 font-mono-tabular text-xs font-bold text-teal-800"
                      >
                        <IndianRupee className="h-3 w-3" />
                        {estimatedBill.amountInr}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-600">
                      <span>{typeBreakdown || `${job.files.length} file(s)`}</span>
                      <span>·</span>
                      <span
                        className={
                          job.printColor === 'bw'
                            ? 'font-semibold text-slate-800'
                            : 'font-semibold text-blue-700'
                        }
                      >
                        {job.printColor === 'bw' ? 'B&W' : 'Color'}
                      </span>
                      <span>·</span>
                      <span>
                        {job.copies} {t.copiesShort}
                      </span>
                      <span>·</span>
                      <span className="text-slate-400">
                        {formatTimeAgo(job.createdAtMs)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDismissJob(job.jobId)}
                    disabled={isLoading}
                    title={t.dismissJobBtn}
                    className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-red-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {job.files.some(
                  (f) => f.printColor || f.copies || f.printSides
                ) ? (
                  <div className="space-y-1 rounded-lg border border-blue-200/70 bg-white/80 px-2.5 py-1.5">
                    {job.files.map((f) => {
                      const fColor = f.printColor ?? job.printColor;
                      const fCopies = f.copies ?? job.copies;
                      return (
                        <div
                          key={f.id}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="min-w-0 truncate font-medium text-slate-700">
                            {f.name}
                          </span>
                          <span className="shrink-0 font-mono-tabular font-bold text-slate-900">
                            {fColor === 'bw' ? 'B&W' : 'Color'} · {fCopies}x
                            {f.printSides === 'double'
                              ? ' · 2-Side'
                              : f.printSides === 'single'
                              ? ' · 1-Side'
                              : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="truncate text-[11px] text-slate-500">
                    {job.files.map((f) => f.name).join(', ')}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => onDirectPrintJob(job)}
                    className="btn-3d btn-3d-emerald flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-50 whitespace-nowrap"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>
                      {isLoading ? t.buildingPreview : t.directPrintBtn}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => onLoadJob(job)}
                    className="btn-3d btn-3d-blue flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-50 whitespace-nowrap"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>{t.openAllBtn}</span>
                  </button>
                </div>

                {/* Colorful 3D quick-route buttons */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {hasImagesOrPdf && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => onLoadJob(job, 'idcard')}
                      className={`btn-3d inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                        suggested === 'idcard'
                          ? 'btn-3d-blue'
                          : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                      }`}
                      title={t.navIdCard}
                    >
                      <CreditCard className="h-3 w-3" />
                      <span>ID</span>
                    </button>
                  )}

                  {hasImagesOrPdf && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => onLoadJob(job, 'passport')}
                      className={`btn-3d inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                        suggested === 'passport'
                          ? 'btn-3d-violet'
                          : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                      }`}
                      title={t.navPassport}
                    >
                      <Camera className="h-3 w-3" />
                      <span>Passport</span>
                    </button>
                  )}

                  {hasPdf && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => onLoadJob(job, 'pdf')}
                      className={`btn-3d inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                        suggested === 'pdf'
                          ? 'btn-3d-rose'
                          : 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                      }`}
                      title={t.navPdf}
                    >
                      <FileText className="h-3 w-3" />
                      <span>PDF</span>
                    </button>
                  )}

                  {hasExcel && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => onLoadJob(job, 'excel')}
                      className={`btn-3d inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                        suggested === 'excel'
                          ? 'btn-3d-emerald'
                          : 'border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100'
                      }`}
                      title={t.navExcel}
                    >
                      <FileSpreadsheet className="h-3 w-3" />
                      <span>Excel</span>
                    </button>
                  )}

                  {hasImagesOrPdf && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => onLoadJob(job, 'photos')}
                      className={`btn-3d inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                        suggested === 'photos'
                          ? 'btn-3d-amber'
                          : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      }`}
                      title={t.navPhotos}
                    >
                      <Images className="h-3 w-3" />
                      <span>Photo</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
