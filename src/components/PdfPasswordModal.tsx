import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, Lock, X } from 'lucide-react';
import type { Lang } from '../types/print';

interface PdfPasswordModalProps {
  fileName: string;
  queueCount: number;
  lang: Lang;
  submitting: boolean;
  errorMsg: string | null;
  onUnlock: (password: string) => void;
  onSkip: () => void;
}

export const PdfPasswordModal: React.FC<PdfPasswordModalProps> = ({
  fileName,
  queueCount,
  lang,
  submitting,
  errorMsg,
  onUnlock,
  onSkip,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const isTa = lang === 'ta';

  useEffect(() => {
    setPassword('');
    setShowPassword(false);
  }, [fileName]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || submitting) return;
    onUnlock(password);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-unlock-title"
    >
      <form
        onSubmit={handleSubmit}
        className="card-3d w-full max-w-md rounded-2xl border-indigo-200 border-b-indigo-500 bg-white p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 ring-1 ring-amber-200">
              <Lock className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="pdf-unlock-title"
                className="font-display text-base font-extrabold text-slate-900"
              >
                {isTa ? 'பாஸ்வேர்ட் உள்ள PDF' : 'Password-Protected PDF'}
              </h2>
              <p className="mt-0.5 truncate text-xs font-semibold text-slate-600">
                {fileName}
                {queueCount > 1 ? ` (+${queueCount - 1})` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSkip}
            disabled={submitting}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            aria-label={isTa ? 'தவிர்க்க' : 'Skip'}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="rounded-xl border border-blue-200/80 bg-blue-50/75 px-3 py-2.5 text-[11px] leading-relaxed text-blue-900 space-y-0.5">
          <div className="font-bold">
            {isTa ? 'பாஸ்வேர்ட் குறிப்பு:' : 'Common password hints:'}
          </div>
          <div>
            {isTa
              ? '• e-Aadhaar: பெயரின் முதல் 4 பெரிய எழுத்து + பிறந்த வருடம் (உ-ம்: RAVI1995)'
              : '• e-Aadhaar: First 4 CAPITAL letters of name + birth year (e.g. RAVI1995)'}
          </div>
          <div>
            {isTa
              ? '• e-PAN / Bank PDF: பிறந்த தேதி (DDMMYYYY)'
              : '• e-PAN / Bank PDF: Date of birth (DDMMYYYY)'}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="pdf-password-input"
            className="block text-xs font-bold text-slate-800"
          >
            {isTa ? 'PDF பாஸ்வேர்ட்' : 'PDF Password'}
          </label>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="pdf-password-input"
              type={showPassword ? 'text' : 'password'}
              autoFocus
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isTa ? 'பாஸ்வேர்ட் உள்ளிடவும்...' : 'Enter PDF password...'}
              className="w-full min-h-[46px] rounded-xl border-2 border-slate-200 bg-slate-50 pl-9 pr-10 py-2.5 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-slate-200/70"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
          {errorMsg && (
            <p className="text-xs font-semibold text-red-600">{errorMsg}</p>
          )}
        </div>

        <p className="text-[11px] text-slate-500">
          {isTa
            ? 'பாஸ்வேர்ட் இந்த கணினியில் மட்டுமே திறக்கப் பயன்படுத்தப்படும்; எங்கும் சேமிக்கப்படாது.'
            : 'Used locally in memory to unlock this file. Never saved or uploaded.'}
        </p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onSkip}
            disabled={submitting}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {isTa ? 'தவிர்க்க' : 'Skip'}
          </button>
          <button
            type="submit"
            disabled={!password.trim() || submitting}
            className="btn-3d btn-3d-blue inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold disabled:opacity-55"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{isTa ? 'திறக்கிறது...' : 'Unlocking...'}</span>
              </>
            ) : (
              <>
                <KeyRound className="h-3.5 w-3.5" />
                <span>{isTa ? 'திற (Unlock)' : 'Unlock PDF'}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
