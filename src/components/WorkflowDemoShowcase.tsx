import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  MessageCircle,
  Pause,
  Play,
  Printer,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User,
} from 'lucide-react';
import type { Lang } from '../types/print';

interface WorkflowDemoShowcaseProps {
  lang: Lang;
  onOpenLogin: () => void;
}

interface DemoScene {
  id: string;
  stepNum: string;
  durationMs: number;
  labelEn: string;
  labelTa: string;
  titleEn: string;
  titleTa: string;
  descEn: string;
  descTa: string;
  tipEn: string;
  tipTa: string;
  icon: React.FC<{ className?: string }>;
  activeBtn: string;
  idleBtn: string;
  accentBar: string;
  badgeClass: string;
}

const DEMO_SCENES: DemoScene[] = [
  {
    id: 'receive',
    stepNum: '01',
    durationMs: 4800,
    labelEn: 'QR & WhatsApp',
    labelTa: 'QR & WhatsApp',
    titleEn: 'Receive customer files in 1 second',
    titleTa: 'கஸ்டமர் ஃபைல் நொடியில் வரும்',
    descEn:
      'Customers scan your counter QR or send files on WhatsApp. No searching inside Downloads — everything pops directly into your Live Inbox with name, copies, and B&W/Color.',
    descTa:
      'கஸ்டமர் உங்கள் கடை QR-ஐ ஸ்கேன் செய்தோ அல்லது WhatsApp வழியாகவோ அனுப்பலாம். Downloads-ல் தேட வேண்டாம் — பெயர், காப்பி எண்ணிக்கை, கலர்/B&W உடன் உடனே Live Inbox-ல் வந்துவிடும்.',
    tipEn: 'Auto-detected: ID · PDF · Excel · Photo',
    tipTa: 'தானியங்கி பிரிப்பு: ID · PDF · Excel · Photo',
    icon: QrCode,
    activeBtn: 'btn-3d-blue',
    idleBtn: 'border-blue-200 bg-blue-50/75 text-blue-900 hover:bg-blue-100/80',
    accentBar: 'from-blue-500 to-indigo-500',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  {
    id: 'idcard',
    stepNum: '02',
    durationMs: 4800,
    labelEn: 'Aadhaar & ID',
    labelTa: 'ஆதார் & ID',
    titleEn: 'Tilted ID photo → Straight A4 Front-Back',
    titleTa: 'கோணலான ID போட்டோ → நேராக்கிய A4 முன்-பின்',
    descEn:
      'Drop messy phone photos of Aadhaar, PAN, or Voter ID. PrintPrep automatically straightens both sides and aligns them on A4 or A3 at exact card size — ready to print.',
    descTa:
      'போனில் கோணலாக எடுத்த ஆதார், PAN, Voter ID போட்டோவைப் போடுங்கள். தானாக நேராக்கி, துல்லியமான அட்டை அளவில் A4/A3 தாளில் முன்-பின் அடுக்கி பிரிண்டிற்குத் தயாராக்கும்.',
    tipEn: 'Saves 2–3 minutes per ID customer',
    tipTa: 'ஒரு கஸ்டமருக்கு 2–3 நிமிடம் மிச்சம்',
    icon: CreditCard,
    activeBtn: 'btn-3d-violet',
    idleBtn: 'border-indigo-200 bg-indigo-50/75 text-indigo-900 hover:bg-indigo-100/80',
    accentBar: 'from-indigo-500 to-violet-500',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  },
  {
    id: 'excel',
    stepNum: '03',
    durationMs: 4800,
    labelEn: 'Excel A4 Fit',
    labelTa: 'Excel A4 பிரிண்ட்',
    titleEn: 'Small or wide Excel → Crisp Full-A4 Sheet',
    titleTa: 'சிறிய / அகலமான Excel → முழு A4 டார்க் பிரிண்ட்',
    descEn:
      'No more cut-off columns or tiny unreadable prints! Every sheet auto-fits cleanly onto A4 with bold dark gridlines and sharp black text at 300 DPI.',
    descTa:
      'நெடுவரிசைகள் வெட்டுப்படாமல், மிகச் சிறிதாகவும் இல்லாமல் — ஒவ்வொரு Excel அட்டவணையும் முழு A4 தாளில் தெளிவான கருப்பு எழுத்து மற்றும் கட்டங்களுடன் அச்சாகும்.',
    tipEn: 'Auto-fit columns + repeat headers',
    tipTa: 'அனைத்து columns ஆட்டோ-பிட் + தெளிவான கட்டம்',
    icon: FileSpreadsheet,
    activeBtn: 'btn-3d-emerald',
    idleBtn: 'border-teal-200 bg-teal-50/75 text-teal-900 hover:bg-teal-100/80',
    accentBar: 'from-teal-500 to-emerald-500',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200',
  },
  {
    id: 'passport',
    stepNum: '04',
    durationMs: 4800,
    labelEn: 'Passport Sheet',
    labelTa: 'பாஸ்போர்ட் போட்டோ',
    titleEn: 'One photo → Ready 4×6 or A4 Passport Grid',
    titleTa: 'ஒரு போட்டோ → 4×6 / A4 பாஸ்போர்ட் ஷீட்',
    descEn:
      'Pick 4, 6, 8, or fill the full sheet in one tap. PrintPrep arranges exact 35×45 mm photos with cut marks and optional auto color brightness.',
    descTa:
      '4, 6, 8 அல்லது முழு ஷீட் என்று ஒரே கிளிக்கில் தேர்வு செய்யுங்கள். 35×45 mm அளவில் கட்-மார்க் மற்றும் ஆட்டோ கலர் மேம்பாட்டுடன் உடனே ரெடி!',
    tipEn: '4×6 · 5×7 · 6×8 · A4 · A3',
    tipTa: '4×6 · 5×7 · 6×8 · A4 · A3',
    icon: Camera,
    activeBtn: 'btn-3d-amber',
    idleBtn: 'border-amber-200 bg-amber-50/75 text-amber-900 hover:bg-amber-100/80',
    accentBar: 'from-amber-500 to-orange-500',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
  },
  {
    id: 'print',
    stepNum: '05',
    durationMs: 4800,
    labelEn: 'Print & ₹ Log',
    labelTa: 'பிரிண்ட் & கணக்கு',
    titleEn: 'Print once, auto-clear & track daily ₹',
    titleTa: 'பிரிண்ட், ஆட்டோ கிளியர் & தினசரி ₹ கணக்கு',
    descEn:
      'One click sends your clean sheet to the printer, wipes the temporary customer file automatically for privacy, and logs the bill into your daily earnings report.',
    descTa:
      'ஒரே கிளிக்கில் பிரிண்ட் எடுத்து முடித்ததும் தற்காலிக கோப்பு தானாக நீக்கப்படும். அன்றைய வசூல் கணக்கும் உங்கள் கடை கட்டணத்தில் தானாகப் பதிவாகிவிடும்.',
    tipEn: 'Privacy safe + zero manual tally',
    tipTa: 'பாதுகாப்பானது + கையில் கணக்கு எழுத வேண்டாம்',
    icon: IndianRupee,
    activeBtn: 'btn-3d-rose',
    idleBtn: 'border-rose-200 bg-rose-50/75 text-rose-900 hover:bg-rose-100/80',
    accentBar: 'from-rose-500 to-pink-500',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
];

const TICK_MS = 100;

export const WorkflowDemoShowcase: React.FC<WorkflowDemoShowcaseProps> = ({
  lang,
  onOpenLogin,
}) => {
  const isTa = lang === 'ta';
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [progressMs, setProgressMs] = useState(0);
  const [animKey, setAnimKey] = useState(0);

  const activeScene = DEMO_SCENES[activeIndex];
  const progressPct = Math.min(100, (progressMs / activeScene.durationMs) * 100);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setProgressMs((prev) => {
        const next = prev + TICK_MS;
        if (next >= activeScene.durationMs) {
          setActiveIndex((idx) => (idx + 1) % DEMO_SCENES.length);
          setAnimKey((k) => k + 1);
          return 0;
        }
        return next;
      });
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [isPlaying, activeScene.durationMs]);

  const selectScene = (idx: number) => {
    setActiveIndex((idx + DEMO_SCENES.length) % DEMO_SCENES.length);
    setProgressMs(0);
    setAnimKey((k) => k + 1);
  };

  const handleRestart = () => {
    setActiveIndex(0);
    setProgressMs(0);
    setAnimKey((k) => k + 1);
    setIsPlaying(true);
  };

  const renderStageVisual = () => {
    if (activeScene.id === 'receive') {
      return (
        <div
          key={`receive-${animKey}`}
          className="demo-scene-enter flex h-full w-full flex-col items-center justify-center gap-4 p-5 sm:flex-row sm:gap-5 sm:p-7"
        >
          {/* Customer Mobile Phone */}
          <div className="w-[148px] shrink-0 rounded-2xl border-2 border-slate-700 bg-slate-900 p-2.5 shadow-xl">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-700" />
            <div className="space-y-2 rounded-xl bg-white p-2.5 text-slate-900">
              <div className="flex items-center gap-1.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white">
                  <Smartphone className="h-3.5 w-3.5" />
                </span>
                <div className="leading-tight">
                  <p className="text-[10px] font-extrabold text-slate-900">
                    {isTa ? 'கஸ்டமர் போன்' : 'Customer Phone'}
                  </p>
                  <p className="text-[9px] text-slate-500">QR / WhatsApp</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 rounded-lg border border-blue-100 bg-blue-50 px-2 py-1.5 text-[10px] font-bold text-blue-800">
                <FileText className="h-3 w-3 shrink-0 text-rose-500" />
                <span className="truncate">Aadhaar.pdf</span>
              </div>
              <div className="flex items-center justify-between text-[9px] font-bold text-slate-600">
                <span>B&amp;W · 2x</span>
                <span className="text-emerald-600">Ready</span>
              </div>
              <div className="rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 py-1.5 text-center text-[10px] font-bold text-white shadow-sm">
                {isTa ? 'அனுப்பு ✓' : 'Send Now ✓'}
              </div>
            </div>
          </div>

          {/* Flying packets connector */}
          <div className="relative flex w-16 flex-col items-center justify-center gap-1.5 sm:w-24">
            <div className="hidden h-0.5 w-full bg-gradient-to-r from-blue-400/30 via-teal-400 to-indigo-400/30 sm:block" />
            <div className="demo-fly-packet flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-[10px] font-bold text-white shadow-lg">
              <MessageCircle className="h-3 w-3" />
              <span>1s</span>
            </div>
            <span className="text-[9px] font-semibold tracking-wide text-blue-200">
              {isTa ? 'நேரடி இணைப்பு' : 'Instant Sync'}
            </span>
          </div>

          {/* Shop Live Inbox Card */}
          <div className="w-full max-w-[235px] rounded-2xl border border-teal-400/40 bg-white p-3.5 text-slate-900 shadow-2xl demo-pulse-ring">
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[11px] font-extrabold text-slate-900">
                  {isTa ? 'Live Inbox (கடை)' : 'Shop Live Inbox'}
                </span>
              </div>
              <span className="rounded-md bg-teal-100 px-1.5 py-0.5 font-mono-tabular text-[10px] font-extrabold text-teal-800">
                ₹20
              </span>
            </div>

            <div className="rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50 to-teal-50/60 p-2.5">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                <User className="h-3.5 w-3.5 text-blue-600" />
                <span>{isTa ? 'கார்த்திக்' : 'Karthik'}</span>
                <span className="ml-auto text-[10px] font-bold text-emerald-700">
                  {isTa ? 'இப்போது' : 'Just now'}
                </span>
              </div>
              <p className="mt-1 text-[10px] font-semibold text-slate-600">
                1 PDF · B&amp;W · 2 {isTa ? 'காப்பி' : 'copies'}
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                <div className="rounded-lg bg-teal-600 py-1.5 text-center text-[10px] font-bold text-white">
                  {isTa ? 'பிரிண்ட்' : 'Print'}
                </div>
                <div className="rounded-lg bg-blue-600 py-1.5 text-center text-[10px] font-bold text-white">
                  {isTa ? 'திற' : 'Open'}
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (activeScene.id === 'idcard') {
      return (
        <div
          key={`idcard-${animKey}`}
          className="demo-scene-enter flex h-full w-full flex-col items-center justify-center p-5 sm:p-7"
        >
          <div className="relative flex w-full max-w-[330px] flex-col items-center rounded-xl border border-indigo-200 bg-white p-4 shadow-2xl">
            <div className="mb-3 flex w-full items-center justify-between text-[10px] font-bold text-slate-500">
              <span>A4 · 210 × 297 mm</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">
                <Sparkles className="h-3 w-3" />
                {isTa ? 'நேராக்கப்பட்டது' : 'Auto-Straightened'}
              </span>
            </div>

            <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Front ID card */}
              <div className="demo-straighten-left rounded-lg border-2 border-dashed border-indigo-300 bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-2.5 shadow-md">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                    FRONT
                  </span>
                  <span className="text-[9px] font-bold text-slate-500">85×54 mm</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-10 w-8 rounded bg-slate-200 ring-1 ring-slate-300" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-2 w-full rounded bg-slate-700/80" />
                    <div className="h-1.5 w-3/4 rounded bg-slate-400" />
                    <div className="h-1.5 w-1/2 rounded bg-orange-400/80" />
                  </div>
                </div>
              </div>

              {/* Back ID card */}
              <div className="demo-straighten-right rounded-lg border-2 border-dashed border-violet-300 bg-gradient-to-br from-indigo-50 via-white to-violet-50 p-2.5 shadow-md">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                    BACK
                  </span>
                  <span className="text-[9px] font-bold text-slate-500">85×54 mm</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 space-y-1.5">
                    <div className="h-1.5 w-full rounded bg-slate-600/75" />
                    <div className="h-1.5 w-5/6 rounded bg-slate-400" />
                    <div className="h-1.5 w-4/6 rounded bg-slate-400" />
                  </div>
                  <div className="h-9 w-9 rounded bg-slate-800 p-1">
                    <div className="grid h-full w-full grid-cols-3 gap-0.5">
                      {[...Array(9)].map((_, i) => (
                        <span
                          key={i}
                          className={i % 2 === 0 ? 'bg-white' : 'bg-slate-800'}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-3 flex w-full items-center justify-between border-t border-slate-100 pt-2 text-[10px] font-bold text-indigo-700">
              <span>{isTa ? 'முன் + பின் ஒரே தாளில்' : 'Front + Back on 1 Sheet'}</span>
              <span className="text-emerald-700">100% Scale ✓</span>
            </div>
          </div>
        </div>
      );
    }

    if (activeScene.id === 'excel') {
      const headers = ['Item', 'Qty', 'Rate', 'Total'];
      const rows = [
        ['A4 B&W Copy', '12', '₹2', '₹24'],
        ['ID Front-Back', '3', '₹10', '₹30'],
        ['Color PDF', '4', '₹10', '₹40'],
        ['Passport (8)', '1', '₹50', '₹50'],
        ['Spiral Bind', '1', '₹35', '₹35'],
      ];
      return (
        <div
          key={`excel-${animKey}`}
          className="demo-scene-enter flex h-full w-full flex-col items-center justify-center p-5 sm:p-7"
        >
          <div className="demo-excel-expand w-full max-w-[330px] rounded-xl border border-teal-200 bg-white p-3.5 shadow-2xl">
            <div className="mb-2 flex items-center justify-between text-[10px] font-bold">
              <span className="inline-flex items-center gap-1 text-teal-800">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Shop_Bill_A4.xlsx
              </span>
              <span className="rounded-full bg-teal-100 px-2 py-0.5 text-teal-800">
                300 DPI · Full A4
              </span>
            </div>

            <table className="w-full border-collapse border border-slate-900 text-left text-[10px]">
              <thead>
                <tr className="bg-slate-900 text-white">
                  {headers.map((h) => (
                    <th key={h} className="border border-slate-900 px-2 py-1 font-bold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className={rIdx % 2 === 0 ? 'bg-white' : 'bg-teal-50/40'}
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="border border-slate-800 px-2 py-1 font-semibold text-slate-900 tabular-nums"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-2.5 flex items-center justify-between text-[10px] font-bold">
              <span className="text-slate-600">
                {isTa ? 'அனைத்து columns நேராகப் பொருந்தியது' : 'Zero cut-off columns'}
              </span>
              <span className="text-teal-700">Auto-Fit ✓</span>
            </div>
          </div>
        </div>
      );
    }

    if (activeScene.id === 'passport') {
      return (
        <div
          key={`passport-${animKey}`}
          className="demo-scene-enter flex h-full w-full flex-col items-center justify-center p-5 sm:p-7"
        >
          <div className="w-full max-w-[310px] rounded-xl border border-amber-200 bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between text-[10px] font-bold">
              <span className="text-amber-800">4 × 6 Glossy Sheet</span>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">
                8 Photos · 35×45 mm
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  style={{ animationDelay: `${idx * 75}ms` }}
                  className="demo-tile-pop flex aspect-[7/9] flex-col items-center justify-end overflow-hidden rounded-md border border-dashed border-slate-400 bg-gradient-to-b from-sky-200 via-sky-100 to-white p-1"
                >
                  <div className="mb-0.5 h-3.5 w-3.5 rounded-full bg-amber-700/80" />
                  <div className="h-3.5 w-6 rounded-t-full bg-indigo-700/85" />
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-[10px] font-bold text-slate-600">
              <span>{isTa ? 'கட் மார்க் + ஆட்டோ கலர்' : 'Cut marks + Auto Color'}</span>
              <span className="text-emerald-700">Ready to print ✓</span>
            </div>
          </div>
        </div>
      );
    }

    // Scene 5: Print & Daily Earnings
    return (
      <div
        key={`print-${animKey}`}
        className="demo-scene-enter flex h-full w-full flex-col items-center justify-center gap-4 p-5 sm:flex-row sm:gap-5 sm:p-7"
      >
        {/* Printer output visual */}
        <div className="flex w-[165px] shrink-0 flex-col items-center">
          <div className="z-10 flex w-full items-center justify-between rounded-t-xl bg-slate-800 px-3 py-2 text-white shadow-lg">
            <div className="flex items-center gap-1.5">
              <Printer className="h-4 w-4 text-rose-300" />
              <span className="text-[10px] font-bold">Laser Printer</span>
            </div>
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
          </div>
          <div className="w-[140px] overflow-hidden rounded-b-lg border border-t-0 border-slate-300 bg-white px-2.5 py-3 shadow-xl demo-sheet-print">
            <div className="space-y-1.5">
              <div className="h-2 w-3/4 rounded bg-slate-800" />
              <div className="h-1.5 w-full rounded bg-slate-300" />
              <div className="h-1.5 w-5/6 rounded bg-slate-300" />
              <div className="mt-2 flex items-center gap-1 text-[9px] font-bold text-emerald-700">
                <CheckCircle2 className="h-3 w-3" />
                <span>{isTa ? 'பிரிண்ட் முடிந்தது' : 'Printed!'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Auto-clear + Revenue Card */}
        <div className="w-full max-w-[225px] space-y-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-emerald-300/40 bg-emerald-500/20 px-3 py-2 text-[11px] font-bold text-emerald-100 backdrop-blur-xs">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-300" />
            <span>
              {isTa ? 'தற்காலிக கோப்பு ஆட்டோ கிளியர்' : 'Temp file auto-cleared'}
            </span>
          </div>

          <div className="rounded-2xl border border-rose-200 bg-white p-3.5 text-slate-900 shadow-2xl">
            <p className="text-[10px] font-bold text-slate-500">
              {isTa ? 'இன்றைய கடை வசூல்' : "Today's Shop Earnings"}
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                ₹680
              </span>
              <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                +₹40
              </span>
            </div>
            <div className="mt-2.5 flex items-center gap-1.5 text-[10px] font-bold text-emerald-700">
              <Check className="h-3.5 w-3.5" />
              <span>
                {isTa ? 'கணக்கில் சேர்க்கப்பட்டது' : 'Saved automatically to report'}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section
      id="demo"
      className="border-b border-indigo-100 vibrant-canvas py-14 lg:py-20"
    >
      <div className="mx-auto max-w-[1200px] px-6">
        {/* Section Heading */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-bold text-indigo-700">
              {isTa ? 'நேரடி செயல்முறை டெமோ' : 'Interactive Walkthrough'}
            </p>
            <h2 className="font-display mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl text-balance">
              {isTa
                ? 'உங்கள் கடையில் இது எப்படி வேலை செய்கிறது? பாருங்கள்'
                : 'See how PrintPrep Studio works in 25 seconds'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
              {isTa
                ? 'வீடியோ போல தானாக ஓடும் இந்த டெமோவில் 5 முக்கிய வசதிகளையும் ஒரு கிளிக்கில் பார்க்கலாம்.'
                : 'Watch the auto-playing preview or tap any step below to see each counter workflow live.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="btn-3d btn-3d-blue inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>{isTa ? 'நிறுத்து' : 'Pause'}</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>{isTa ? 'இயக்கு' : 'Play'}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              title={isTa ? 'மீண்டும் தொடங்கு' : 'Restart demo'}
              className="btn-3d btn-3d-white inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {isTa ? 'மீண்டும்' : 'Restart'}
              </span>
            </button>
          </div>
        </div>

        {/* Clickable Colorful 3D Chapter Tabs */}
        <div
          role="tablist"
          aria-label={isTa ? 'டெமோ படிகள்' : 'Demo steps'}
          className="mt-7 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
        >
          {DEMO_SCENES.map((scene, idx) => {
            const Icon = scene.icon;
            const active = idx === activeIndex;
            return (
              <button
                key={scene.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => selectScene(idx)}
                className={`btn-3d flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-bold transition-all ${
                  active ? scene.activeBtn : scene.idleBtn
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <div className="min-w-0">
                  <div className="font-mono-tabular text-[10px] opacity-80">
                    {scene.stepNum}
                  </div>
                  <div className="truncate">
                    {isTa ? scene.labelTa : scene.labelEn}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Main Video-Style Interactive Player Frame */}
        <div className="card-3d mt-5 overflow-hidden rounded-2xl border-indigo-200 border-b-indigo-500 bg-white">
          <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_0.75fr]">
            {/* Left: Animated Live Stage */}
            <div className="atelier-banner-vibrant relative flex min-h-[290px] flex-col justify-between overflow-hidden sm:min-h-[320px]">
              {/* Top stage status bar */}
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-[11px] font-semibold text-blue-100">
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-rose-400" />
                  <span className="h-2 w-2 rounded-full bg-amber-300" />
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span className="ml-2 font-mono-tabular text-[10px] text-blue-200">
                    PrintPrep Studio · {activeScene.stepNum}/0{DEMO_SCENES.length}
                  </span>
                </div>
                <span className="text-[10px] font-bold text-teal-200">
                  {isPlaying
                    ? isTa
                      ? '● இயங்குகிறது'
                      : '● Playing'
                    : isTa
                    ? 'இடைநிறுத்தம்'
                    : 'Paused'}
                </span>
              </div>

              {/* Animated scene canvas */}
              <div className="flex flex-1 items-center justify-center">
                {renderStageVisual()}
              </div>

              {/* Segmented Video Progress Bar */}
              <div className="grid grid-cols-5 gap-1.5 px-4 pb-3">
                {DEMO_SCENES.map((scene, idx) => {
                  const fillPct =
                    idx < activeIndex ? 100 : idx === activeIndex ? progressPct : 0;
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => selectScene(idx)}
                      aria-label={`Jump to ${scene.labelEn}`}
                      className="h-1.5 overflow-hidden rounded-full bg-white/20 transition-all hover:h-2"
                    >
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${scene.accentBar} transition-all duration-100`}
                        style={{ width: `${fillPct}%` }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Plain-Language Shop Owner Caption Card */}
            <div className="flex flex-col justify-between p-6 sm:p-7">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${activeScene.badgeClass}`}
                  >
                    <span>
                      {isTa ? 'படி' : 'Step'} {activeScene.stepNum}
                    </span>
                    <span>·</span>
                    <span>{isTa ? activeScene.labelTa : activeScene.labelEn}</span>
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => selectScene(activeIndex - 1)}
                      aria-label={isTa ? 'முந்தைய படி' : 'Previous step'}
                      className="btn-3d btn-3d-white flex h-8 w-8 items-center justify-center rounded-lg"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => selectScene(activeIndex + 1)}
                      aria-label={isTa ? 'அடுத்த படி' : 'Next step'}
                      className="btn-3d btn-3d-white flex h-8 w-8 items-center justify-center rounded-lg"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <h3 className="font-display mt-4 text-xl font-extrabold tracking-tight text-slate-900">
                  {isTa ? activeScene.titleTa : activeScene.titleEn}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                  {isTa ? activeScene.descTa : activeScene.descEn}
                </p>

                <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
                  <span>{isTa ? activeScene.tipTa : activeScene.tipEn}</span>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-5">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="btn-3d btn-3d-emerald inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold whitespace-nowrap"
                >
                  <span>
                    {isTa ? 'இலவச 3-நாள் சோதனை' : 'Start 3-Day Free Trial'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href="#pricing"
                  className="btn-3d btn-3d-white inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-xs font-bold whitespace-nowrap"
                >
                  {isTa ? 'விலை பார்' : 'View Plans'}
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
