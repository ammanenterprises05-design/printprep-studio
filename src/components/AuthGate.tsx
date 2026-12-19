import React, { useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Images,
  Languages,
  MonitorDown,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import type { Lang } from '../types/print';
import type { Translations } from '../utils/i18n';
import { signInWithGoogle } from '../utils/firebase';
import { WINDOWS_SETUP_EXE_URL } from '../constants/downloads';

interface AuthGateProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  t: Translations;
  sessionReplaced?: boolean;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  lang,
  onChangeLang,
  t,
  sessionReplaced = false,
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
    <div className="min-h-screen flex flex-col bg-[#F1F5F9] text-slate-900">
      <header className="border-b border-slate-200/90 bg-white">
        <div className="mx-auto flex max-w-[1160px] items-center justify-between px-6 py-4">
          <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">
            {t.brand}
          </span>
          <div className="flex items-center rounded-lg bg-slate-100 p-1">
            <Languages className="ml-1.5 mr-1 h-3.5 w-3.5 text-slate-500" />
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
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
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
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
        <div className="studio-card grid w-full grid-cols-1 gap-8 rounded-2xl p-8 lg:grid-cols-[1.15fr_0.85fr] lg:p-10">
          {/* Left: Product Overview */}
          <div className="flex flex-col justify-between space-y-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                {t.authTrialBadge}
              </p>
              <h1 className="font-display mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl text-balance">
                {t.authSignInTitle}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                {t.authSignInSubtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50/50 p-3.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                  <CreditCard className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    {t.navIdCard}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    Front + Back 4-corner &amp; A4/A3 scale
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    {t.navPdf}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    1, 2 or 4 pages per A4/A3 sheet
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                  <FileSpreadsheet className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    {t.navExcel}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    Auto-fit all columns cleanly on 1 width
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                  <Images className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    {t.navPhotos}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    Auto Color Fix &amp; Passport 35×45mm grid
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{t.authOneTimeFeature}</span>
            </div>
          </div>

          {/* Right: Midnight Sapphire Login Card */}
          <div className="atelier-banner flex flex-col justify-center rounded-2xl p-6 text-white shadow-xl shadow-slate-900/15 sm:p-7">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25">
                <Printer className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-white">{t.brand}</h2>
                <p className="text-xs text-blue-200">
                  3-Day Free Trial · Multi-Device Ready
                </p>
              </div>
            </div>

            <ul className="mt-6 space-y-3 text-xs text-blue-50/95">
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                <span>Instant 72-hour free trial upon sign in</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                <span>Live QR customer upload + auto ₹ billing</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                <span>A4, A3 &amp; 4×6 Passport print layouts</span>
              </li>
            </ul>

            {errorMsg && (
              <div className="mt-4 rounded-lg border border-red-300/40 bg-red-950/60 px-3 py-2 text-xs text-red-100">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              onClick={handleLogin}
              disabled={signingIn}
              className="mt-7 flex w-full items-center justify-center gap-2.5 rounded-xl bg-white px-4 py-3 text-sm font-bold text-slate-900 shadow-md transition-colors hover:bg-blue-50 disabled:opacity-60"
            >
              <span>{signingIn ? '...' : t.authGoogleBtn}</span>
            </button>

            <a
              href={WINDOWS_SETUP_EXE_URL}
              download="PrintPrep-Studio-Setup.exe"
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <MonitorDown className="h-4 w-4 shrink-0 text-emerald-300" />
              <span>
                {lang === 'ta'
                  ? 'Windows Desktop App (.exe) Download'
                  : 'Download Windows App (.exe)'}
              </span>
            </a>
            <p className="mt-2 text-center text-[11px] text-blue-200/85">
              {lang === 'ta'
                ? 'WhatsApp Web Split-Screen + ஆட்டோ Download இணைப்புடன்'
                : 'Built-in WhatsApp Web split screen & auto file bridge'}
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
