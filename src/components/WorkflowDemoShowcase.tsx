import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Camera,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  MessageCircle,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { Lang } from '../types/print';

interface WorkflowDemoShowcaseProps {
  lang: Lang;
  onOpenLogin: () => void;
}

export const WorkflowDemoShowcase: React.FC<WorkflowDemoShowcaseProps> = ({
  lang,
  onOpenLogin,
}) => {
  const isTa = lang === 'ta';
  const [activeStep, setActiveStep] = useState(0);

  // Gently cycle highlight across Step 1 -> Step 2 -> Step 3 so the page feels alive yet calm
  useEffect(() => {
    const id = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % 3);
    }, 2800);
    return () => window.clearInterval(id);
  }, []);

  const stepCardRing = (idx: number, activeClasses: string, idleClasses: string) =>
    activeStep === idx
      ? `${activeClasses} -translate-y-1 shadow-xl`
      : `${idleClasses}`;

  return (
    <section
      id="demo"
      className="border-b border-indigo-100 bg-white/80 py-14 lg:py-20"
    >
      <div className="mx-auto max-w-[1200px] px-6">
        {/* Clean, unmistakable heading */}
        <div className="mx-auto max-w-2xl text-center">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1 text-xs font-extrabold text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {isTa ? 'மிக எளிமையான வேலை முறை' : 'Simple 3-Step Counter Flow'}
            </span>
          </p>
          <h2 className="font-display mt-3 text-2xl font-black tracking-tight text-slate-900 sm:text-4xl text-balance">
            {isTa
              ? 'பார்த்த உடனே புரியும் — 3 எளிய படிகள்!'
              : 'How your Xerox shop works with PrintPrep'}
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base">
            {isTa
              ? 'கஸ்டமர் ஃபைல் அனுப்பியதிலிருந்து பிரிண்ட் + ₹ கணக்கு வரை — எந்தக் குழப்பமும் இல்லை.'
              : 'From customer phone to ready print and daily ₹ tally — zero technical skill needed.'}
          </p>
        </div>

        {/* 3 BIG VISUAL STEP CARDS WITH CLEAR ARROWS */}
        <div className="mt-10 grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[1fr_auto_1fr_auto_1fr] lg:gap-3">
          {/* STEP 1: Customer Sends */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setActiveStep(0)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveStep(0);
              }
            }}
            className={`card-3d flex cursor-pointer flex-col justify-between rounded-2xl border-2 bg-gradient-to-b from-blue-50 via-white to-blue-50/40 p-6 transition-all duration-300 ${stepCardRing(
              0,
              'border-blue-600 ring-4 ring-blue-200/70',
              'border-blue-200 border-b-blue-500'
            )}`}
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 font-display text-lg font-black text-white shadow-md">
                  1
                </span>
                <span className="rounded-lg bg-blue-100 px-2.5 py-1 text-[11px] font-extrabold text-blue-800">
                  {isTa ? 'ஃபைல் வரும்' : 'Receive'}
                </span>
              </div>

              <h3 className="font-display mt-4 text-xl font-black text-slate-900">
                {isTa ? 'கஸ்டமர் ஃபைல் அனுப்புவார்' : 'Customer Sends File'}
              </h3>
              <p className="mt-1.5 text-sm font-medium text-slate-600">
                {isTa
                  ? 'கடை QR ஸ்கேன் செய்தோ அல்லது WhatsApp-லேயோ அனுப்பலாம்.'
                  : 'By scanning your shop QR or sending on WhatsApp.'}
              </p>

              {/* Big unmistakable icon pair */}
              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <div className="flex flex-col items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3 py-3.5 text-center shadow-2xs">
                  <QrCode className="h-8 w-8 text-blue-700" />
                  <span className="text-xs font-extrabold text-slate-800">
                    {isTa ? 'QR ஸ்கேன்' : 'QR Scan'}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-3.5 text-center shadow-2xs">
                  <MessageCircle className="h-8 w-8 text-emerald-600" />
                  <span className="text-xs font-extrabold text-slate-800">
                    WhatsApp
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2 rounded-xl bg-blue-600/10 px-3 py-2 text-xs font-bold text-blue-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-700" />
              <span>
                {isTa
                  ? 'Downloads-ல் தேடவே வேண்டாம்!'
                  : 'Zero searching in Downloads!'}
              </span>
            </div>
          </div>

          {/* Connector Arrow 1 -> 2 */}
          <div className="flex items-center justify-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md lg:h-11 lg:w-11">
              <ArrowDown className="h-5 w-5 lg:hidden" />
              <ArrowRight className="hidden h-5 w-5 lg:block" />
            </span>
          </div>

          {/* STEP 2: Auto Ready */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setActiveStep(1)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveStep(1);
              }
            }}
            className={`card-3d flex cursor-pointer flex-col justify-between rounded-2xl border-2 bg-gradient-to-b from-indigo-50 via-white to-violet-50/40 p-6 transition-all duration-300 ${stepCardRing(
              1,
              'border-indigo-600 ring-4 ring-indigo-200/70',
              'border-indigo-200 border-b-indigo-500'
            )}`}
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 font-display text-lg font-black text-white shadow-md">
                  2
                </span>
                <span className="rounded-lg bg-indigo-100 px-2.5 py-1 text-[11px] font-extrabold text-indigo-800">
                  {isTa ? 'ஆட்டோ ரெடி' : '1-Click Fix'}
                </span>
              </div>

              <h3 className="font-display mt-4 text-xl font-black text-slate-900">
                {isTa ? 'ஆப் தானாக ரெடி பண்ணும்' : 'Software Fixes It'}
              </h3>
              <p className="mt-1.5 text-sm font-medium text-slate-600">
                {isTa
                  ? 'Word / Paint தேவையில்லை — ஒரே கிளிக்கில் A4 செட் ஆகும்.'
                  : 'No Word or Paint needed — exact A4 layout in 1 tap.'}
              </p>

              {/* 4 unmistakably familiar shop jobs */}
              <div className="mt-5 grid grid-cols-2 gap-2">
                <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-2.5 py-2.5 shadow-2xs">
                  <CreditCard className="h-5 w-5 shrink-0 text-indigo-600" />
                  <div className="leading-tight">
                    <p className="text-[11px] font-extrabold text-slate-900">
                      {isTa ? 'ஆதார் / ID' : 'Aadhaar / ID'}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500">
                      {isTa ? 'முன் + பின்' : 'Front + Back'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-white px-2.5 py-2.5 shadow-2xs">
                  <FileSpreadsheet className="h-5 w-5 shrink-0 text-teal-600" />
                  <div className="leading-tight">
                    <p className="text-[11px] font-extrabold text-slate-900">
                      Excel
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500">
                      {isTa ? 'முழு A4' : 'Full A4 Fit'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-white px-2.5 py-2.5 shadow-2xs">
                  <Camera className="h-5 w-5 shrink-0 text-amber-600" />
                  <div className="leading-tight">
                    <p className="text-[11px] font-extrabold text-slate-900">
                      {isTa ? 'பாஸ்போர்ட்' : 'Passport'}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500">
                      {isTa ? '8 போட்டோ' : '8 on 4×6'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-2.5 py-2.5 shadow-2xs">
                  <FileText className="h-5 w-5 shrink-0 text-rose-600" />
                  <div className="leading-tight">
                    <p className="text-[11px] font-extrabold text-slate-900">
                      PDF
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500">
                      {isTa ? '1 / 2 / 4' : '1 / 2 / 4 Up'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2 rounded-xl bg-indigo-600/10 px-3 py-2 text-xs font-bold text-indigo-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-700" />
              <span>
                {isTa
                  ? 'ஒரு கஸ்டமருக்கு 2–3 நிமிடம் மிச்சம்!'
                  : 'Saves 2–3 minutes per customer!'}
              </span>
            </div>
          </div>

          {/* Connector Arrow 2 -> 3 */}
          <div className="flex items-center justify-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md lg:h-11 lg:w-11">
              <ArrowDown className="h-5 w-5 lg:hidden" />
              <ArrowRight className="hidden h-5 w-5 lg:block" />
            </span>
          </div>

          {/* STEP 3: Print & Track ₹ */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setActiveStep(2)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveStep(2);
              }
            }}
            className={`card-3d flex cursor-pointer flex-col justify-between rounded-2xl border-2 bg-gradient-to-b from-emerald-50 via-white to-teal-50/40 p-6 transition-all duration-300 ${stepCardRing(
              2,
              'border-emerald-600 ring-4 ring-emerald-200/70',
              'border-emerald-200 border-b-emerald-600'
            )}`}
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-600 font-display text-lg font-black text-white shadow-md">
                  3
                </span>
                <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800">
                  {isTa ? 'பிரிண்ட் & ₹' : 'Print & ₹'}
                </span>
              </div>

              <h3 className="font-display mt-4 text-xl font-black text-slate-900">
                {isTa ? 'பிரிண்ட் எடுத்து காசு வாங்குங்கள்' : 'Print & Track Earnings'}
              </h3>
              <p className="mt-1.5 text-sm font-medium text-slate-600">
                {isTa
                  ? 'USB & Wi-Fi பிரிண்டரில் உடனே பிரிண்ட் வரும்; கணக்கும் தானாகச் சேரும்.'
                  : 'Prints on USB or Wi-Fi printers and logs your bill automatically.'}
              </p>

              {/* Clear outcome pair */}
              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <div className="flex flex-col items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-3.5 text-center shadow-2xs">
                  <Printer className="h-8 w-8 text-emerald-600" />
                  <span className="text-xs font-extrabold text-slate-800">
                    {isTa ? '1-கிளிக் பிரிண்ட்' : '1-Click Print'}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5 rounded-xl border border-amber-200 bg-white px-3 py-3.5 text-center shadow-2xs">
                  <IndianRupee className="h-8 w-8 text-amber-600" />
                  <span className="text-xs font-extrabold text-slate-800">
                    {isTa ? 'தினசரி ₹ கணக்கு' : 'Daily ₹ Tally'}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2 rounded-xl bg-emerald-600/10 px-3 py-2 text-xs font-bold text-emerald-900">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>
                {isTa
                  ? 'பிரிண்ட் முடிந்ததும் ஃபைல் ஆட்டோ டெலிட்!'
                  : 'Temp file auto-deletes after print!'}
              </span>
            </div>
          </div>
        </div>

        {/* DEAD-SIMPLE BEFORE vs AFTER COMPARISON — Immediately convinces shop owners */}
        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Before */}
          <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-6">
            <p className="text-xs font-extrabold uppercase tracking-wide text-rose-700">
              {isTa ? 'இல்லையென்றால் (இப்போது)' : 'Without PrintPrep (Old Way)'}
            </p>
            <ul className="mt-4 space-y-2.5 text-sm font-semibold text-slate-700">
              <li className="flex items-start gap-2.5">
                <XCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-rose-500" />
                <span>
                  {isTa
                    ? 'WhatsApp-லிருந்து டவுன்லோட் பண்ணி ஃபோல்டரில் தேடணும்'
                    : 'Keep searching Downloads folder for every customer file'}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <XCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-rose-500" />
                <span>
                  {isTa
                    ? 'ஆதார் முன்-பின் Paint/Word-ல் சைஸ் பண்ணி ஒட்டணும்'
                    : 'Manually crop and paste Aadhaar front-back in Word/Paint'}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <XCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-rose-500" />
                <span>
                  {isTa
                    ? 'Excel அட்டவணை சின்னதாகவோ கட் ஆகியோ பிரிண்ட் ஆகும்'
                    : 'Excel tables print tiny or cut off on the right side'}
                </span>
              </li>
            </ul>
          </div>

          {/* After */}
          <div className="card-3d atelier-banner-vibrant rounded-2xl border-indigo-700 border-b-slate-950 p-6 text-white">
            <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-300">
              {isTa ? 'PrintPrep Studio இருந்தால்' : 'With PrintPrep Studio'}
            </p>
            <ul className="mt-4 space-y-2.5 text-sm font-semibold text-blue-50">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-300" />
                <span>
                  {isTa
                    ? 'QR & WhatsApp ஃபைல்கள் நேராக திரையில் உடனே வரும்'
                    : 'QR & WhatsApp files appear right on screen automatically'}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-300" />
                <span>
                  {isTa
                    ? 'ஆதார், பாஸ்போர்ட், Excel எல்லாம் ஒரே கிளிக்கில் A4 ரெடி'
                    : 'Aadhaar, Passport & crisp full-A4 Excel ready in 1 click'}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-300" />
                <span>
                  {isTa
                    ? 'USB / Wi-Fi பிரிண்டர் + தினசரி ₹ கணக்கு தானாகச் சேமிப்பு'
                    : 'USB & Wi-Fi printers + automatic daily ₹ earnings tally'}
                </span>
              </li>
            </ul>
          </div>
        </div>

        {/* Clear Action Strip */}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3.5">
          <button
            type="button"
            onClick={onOpenLogin}
            className="btn-3d btn-3d-emerald inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-extrabold whitespace-nowrap"
          >
            <span>
              {isTa
                ? '3 நாட்கள் இலவசமாக முயற்சி செய்'
                : 'Start 3-Day Free Trial'}
            </span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <a
            href="#pricing"
            className="btn-3d btn-3d-blue inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-extrabold whitespace-nowrap"
          >
            <span>
              {isTa ? 'விலை விவரம் பார் (₹199/மாதம்)' : 'See Plans (from ₹199/mo)'}
            </span>
          </a>
        </div>
      </div>
    </section>
  );
};
