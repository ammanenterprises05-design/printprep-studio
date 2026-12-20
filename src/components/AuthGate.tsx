import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Images,
  Languages,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import type { Lang } from '../types/print';
import type { Translations } from '../utils/i18n';
import { signInWithGoogle } from '../utils/firebase';

interface AuthGateProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  t: Translations;
  sessionReplaced?: boolean;
  onBackToHome?: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  lang,
  onChangeLang,
  t,
  sessionReplaced = false,
  onBackToHome,
}) => {
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async () => {
    setSigningIn(true);
    setErrorMsg(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col vibrant-canvas text-slate-900">
      <header className="border-b border-indigo-100 bg-white/95 shadow-xs backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-4">
            {onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                className="btn-3d btn-3d-white inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{lang === 'ta' ? 'முகப்பு' : 'Home'}</span>
              </button>
            )}
            <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">
              {t.brand}
            </span>
          </div>
          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-100 p-0.5">
            <Languages className="ml-1.5 mr-1 h-3.5 w-3.5 text-slate-500" />
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                lang === 'en'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('ta')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                lang === 'ta'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              தமிழ்
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1060px] flex-1 items-center justify-center px-6 py-10">
        <div className="card-3d grid w-full grid-cols-1 gap-8 rounded-2xl border-indigo-100 border-b-indigo-200 bg-white/95 p-8 lg:grid-cols-[1.15fr_0.85fr] lg:p-10">
          {/* Left: Product Overview */}
          <div className="flex flex-col justify-between space-y-6">
            <div>
              <p className="text-xs font-bold text-indigo-700">
                {t.authTrialBadge}
              </p>
              <h1 className="font-display mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl text-balance">
                {t.authSignInTitle}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                {t.authSignInSubtitle}
              </p>
              {sessionReplaced && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
                  {lang === 'ta'
                    ? 'இந்த கணக்கு வேறு சாதனத்தில் திறக்கப்பட்டது. தொடர மீண்டும் லாகின் செய்யவும்.'
                    : 'Your session was signed in on another device. Sign in again to continue.'}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="card-3d flex items-start gap-3 rounded-xl border-blue-200 border-b-blue-600 bg-gradient-to-br from-blue-50 to-white p-3.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                  <CreditCard className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-blue-950">
                    {t.navIdCard}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    Front + Back 4-corner &amp; A4/A3 scale
                  </div>
                </div>
              </div>
              <div className="card-3d flex items-start gap-3 rounded-xl border-rose-200 border-b-rose-600 bg-gradient-to-br from-rose-50 to-white p-3.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-rose-950">
                    {t.navPdf}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    1, 2 or 4 pages per A4/A3 sheet
                  </div>
                </div>
              </div>
              <div className="card-3d flex items-start gap-3 rounded-xl border-teal-200 border-b-teal-600 bg-gradient-to-br from-teal-50 to-white p-3.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
                  <FileSpreadsheet className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-teal-950">
                    {t.navExcel}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    Auto-fit all columns cleanly on 1 width
                  </div>
                </div>
              </div>
              <div className="card-3d flex items-start gap-3 rounded-xl border-amber-200 border-b-amber-600 bg-gradient-to-br from-amber-50 to-white p-3.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                  <Images className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-amber-950">
                    {t.navPhotos}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    Auto Color Fix &amp; Passport 35×45mm grid
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 shrink-0 text-teal-600" />
              <span>{t.authOneTimeFeature}</span>
            </div>
          </div>

          {/* Right: Vibrant Indigo 3D Login Card */}
          <div className="card-3d atelier-banner-vibrant flex flex-col justify-center rounded-2xl border-indigo-700 border-b-slate-950 p-6 text-white sm:p-7">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25">
                <Printer className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-extrabold text-white">{t.brand}</h2>
                <p className="text-xs text-blue-200">
                  3-Day Free Trial · Multi-Device Ready
                </p>
              </div>
            </div>

            <ul className="mt-6 space-y-3 text-xs text-blue-50">
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-300" />
                <span>Instant 72-hour free trial upon sign in</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-300" />
                <span>Live QR customer upload + auto ₹ billing</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-300" />
                <span>A4, A3 &amp; 4×6 Passport print layouts</span>
              </li>
            </ul>

            {errorMsg && (
              <div className="mt-4 rounded-xl border border-rose-400/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-100">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              onClick={handleLogin}
              disabled={signingIn}
              className="btn-3d btn-3d-amber mt-7 flex w-full items-center justify-center gap-2.5 rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-60"
            >
              <span>{signingIn ? '...' : t.authGoogleBtn}</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
