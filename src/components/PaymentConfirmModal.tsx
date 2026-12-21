import React, { useEffect, useRef, useState } from 'react';
import { Check, IndianRupee, Printer, X } from 'lucide-react';
import type { Translations } from '../utils/i18n';
import { BLUEPRINT_LIMITS, clampInt } from '../utils/validation';

interface PaymentConfirmModalProps {
  summary: string;
  colorMode: 'color' | 'bw';
  initialAmountInr: number;
  isSaving?: boolean;
  t: Translations;
  onConfirm: (finalAmountInr: number, shouldSave: boolean) => void;
  onSkip: () => void;
}

export const PaymentConfirmModal: React.FC<PaymentConfirmModalProps> = ({
  summary,
  colorMode,
  initialAmountInr,
  isSaving = false,
  t,
  onConfirm,
  onSkip,
}) => {
  const [amount, setAmount] = useState<number>(Math.max(0, Math.round(initialAmountInr)));
  const [paidChecked, setPaidChecked] = useState<boolean>(true);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-focus and highlight the amount right after the Windows print window closes
  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 60);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSaving, onSkip]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    onConfirm(amount, paidChecked);
  };

  return (
    <div className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[2px]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-emerald-50/70 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm shadow-emerald-600/20">
              <IndianRupee className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {t.paymentConfirmTitle}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                {t.paymentConfirmSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onSkip}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-40"
            aria-label={t.guideClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-slate-700 font-medium">
              <Printer className="h-4 w-4 shrink-0 text-slate-500" />
              <span className="truncate">{summary}</span>
            </div>
            <span
              className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                colorMode === 'bw'
                  ? 'bg-slate-800 text-white'
                  : 'bg-blue-100 text-blue-800'
              }`}
            >
              {colorMode === 'bw' ? 'B&W' : 'Color'}
            </span>
          </div>

          <div>
            <label
              htmlFor="post-print-amount"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              {t.paymentFinalAmountLabel}
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-mono-tabular text-lg font-extrabold text-emerald-700">
                ₹
              </span>
              <input
                id="post-print-amount"
                ref={inputRef}
                type="number"
                min={0}
                max={BLUEPRINT_LIMITS.amountMax}
                value={amount}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) =>
                  setAmount(
                    clampInt(e.target.value, 0, BLUEPRINT_LIMITS.amountMax, 0)
                  )
                }
                className="h-12 w-full rounded-xl border-2 border-emerald-400 bg-white pr-4 pl-9 font-mono-tabular text-xl font-extrabold text-slate-900 shadow-xs focus:border-emerald-600 focus:outline-none focus:ring-4 focus:ring-emerald-100"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-3 text-xs font-bold text-emerald-950 transition-colors hover:bg-emerald-50">
            <input
              type="checkbox"
              checked={paidChecked}
              onChange={(e) => setPaidChecked(e.target.checked)}
              className="h-4.5 w-4.5 rounded accent-emerald-700"
            />
            <span>{t.paymentReceivedCheck}</span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            disabled={isSaving}
            onClick={onSkip}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
          >
            {t.paymentSkipBtn}
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm shadow-emerald-700/20 hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Check className="h-4 w-4" />
            <span>{t.paymentOkBtn}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
