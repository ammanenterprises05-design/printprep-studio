import React, { useEffect, useRef, useState } from 'react';
import { Check, IndianRupee, X } from 'lucide-react';
import type { Lang, ShopAccount } from '../types/print';
import { recordPrintEarning } from '../utils/firebase';
import { BLUEPRINT_LIMITS, clampInt } from '../utils/validation';

interface XeroxCounterModalProps {
  shop: ShopAccount;
  lang: Lang;
  onSaved: (amountInr: number, label: string) => void;
  onClose: () => void;
}

export const XeroxCounterModal: React.FC<XeroxCounterModalProps> = ({
  shop,
  lang,
  onSaved,
  onClose,
}) => {
  const isTa = lang === 'ta';
  const [amountInput, setAmountInput] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const parsedAmount = clampInt(amountInput, 0, BLUEPRINT_LIMITS.amountMax, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || parsedAmount <= 0) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await recordPrintEarning({
        shop,
        customerName: 'Walk-in Customer',
        source: 'manual',
        category: 'mixed',
        colorMode: 'bw',
        sheetCount: 1,
        itemSummary: 'Xerox',
        amountInr: parsedAmount,
      });

      onSaved(parsedAmount, isTa ? 'ஜெராக்ஸ்' : 'Xerox');
      onClose();
    } catch {
      setErrorMsg(
        isTa
          ? 'சேமிக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.'
          : 'Could not save. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-xs overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-rose-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-600 text-white">
              <IndianRupee className="h-4 w-4" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">
              {isTa ? 'ஜெராக்ஸ் தொகை' : 'Xerox Amount'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-100 hover:text-slate-900"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Single Amount Input */}
        <div className="space-y-3 p-5">
          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800">
              {errorMsg}
            </div>
          )}

          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 font-mono-tabular text-2xl font-bold text-slate-400">
              ₹
            </span>
            <input
              ref={inputRef}
              type="number"
              inputMode="numeric"
              min={1}
              max={BLUEPRINT_LIMITS.amountMax}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0"
              className="h-14 w-full rounded-xl border-2 border-slate-300 bg-slate-50 pr-4 pl-10 font-mono-tabular text-2xl font-extrabold text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving || parsedAmount <= 0}
            className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            <span>
              {saving
                ? isTa
                  ? 'சேமிக்கிறது...'
                  : 'Saving...'
                : isTa
                ? 'சேர் (Submit)'
                : 'Submit'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
