import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  MonitorDown,
  Phone,
  Printer,
  X,
} from 'lucide-react';
import type { AppConfig, Lang } from '../types/print';
import {
  WINDOWS_PORTABLE_EXE_URL,
  WINDOWS_SETUP_EXE_URL,
} from '../constants/downloads';
import { WorkflowDemoShowcase } from './WorkflowDemoShowcase';

interface LandingPageProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  config: AppConfig;
  onOpenLogin: () => void;
}

const CONTACT_PHONE_RAW = '9361074947';
const CONTACT_PHONE_DISPLAY = '+91 93610 74947';
const CONTACT_EMAIL = 'ammanenterprises05@gmail.com';
const WHATSAPP_SUPPORT_URL = `https://wa.me/91${CONTACT_PHONE_RAW}?text=${encodeURIComponent(
  'Hi PrintPrep Studio, I would like to know more about the Xerox shop software and pricing.'
)}`;

const HERO_IMAGE_SRC = '/src/assets/images/hero_print_counter_1797690375346.jpg';
const DESK_IMAGE_SRC = '/src/assets/images/print_desk_closeup_1797690374313.jpg';

const formatInr = (value: number) =>
  `₹${new Intl.NumberFormat('en-IN').format(Math.max(0, Math.round(value)))}`;

export const LandingPage: React.FC<LandingPageProps> = ({
  lang,
  onChangeLang,
  config,
  onOpenLogin,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [deskImgFailed, setDeskImgFailed] = useState(false);
  const [copiedField, setCopiedField] = useState<'phone' | 'email' | null>(null);
  const [selectedPcCount, setSelectedPcCount] = useState<number>(2);

  const isTa = lang === 'ta';
  const contactPhoneDisplay = config.adminContactPhone?.trim()
    ? config.adminContactPhone.trim()
    : CONTACT_PHONE_DISPLAY;
  const contactDigits = contactPhoneDisplay.replace(/\D/g, '').slice(-10) || CONTACT_PHONE_RAW;
  const whatsappUrl = `https://wa.me/91${contactDigits}?text=${encodeURIComponent(
    isTa
      ? 'வணக்கம், PrintPrep Studio மென்பொருள் மற்றும் கட்டண விவரங்கள் தெரிந்துகொள்ள வேண்டும்.'
      : 'Hi PrintPrep Studio, I would like to know more about the shop software and plans.'
  )}`;

  const trialDays = Math.max(1, config.trialDays || 3);
  const monthlyPrice = config.monthlyPriceInr || 199;
  const quarterlyPrice = config.quarterlyPriceInr || 499;
  const yearlyPrice = config.yearlyPriceInr || 1499;
  const addonMonthlyPrice = config.addonMonthlyPriceInr ?? 99;
  const addonYearlyPrice = config.addonYearlyPriceInr ?? 799;

  const extraPcCount = Math.max(0, selectedPcCount - 1);
  const totalAddonMonthly = monthlyPrice + extraPcCount * addonMonthlyPrice;
  const totalAddonYearly = yearlyPrice + extraPcCount * addonYearlyPrice;

  const quarterlySavings = Math.max(0, monthlyPrice * 3 - quarterlyPrice);
  const yearlySavings = Math.max(0, monthlyPrice * 12 - yearlyPrice);

  const navLinks = [
    { href: '#home', label: isTa ? 'முகப்பு' : 'Home' },
    { href: '#features', label: isTa ? 'வசதிகள்' : 'Features' },
    { href: '#pricing', label: isTa ? 'விலை' : 'Pricing' },
    { href: '#about', label: isTa ? 'எங்களை பற்றி' : 'About' },
    { href: '#contact', label: isTa ? 'தொடர்புக்கு' : 'Contact' },
  ];

  const handleCopy = async (value: string, field: 'phone' | 'email') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    } catch {
      setCopiedField(null);
    }
  };

  return (
    <div className="min-h-screen vibrant-canvas text-slate-900">
      {/* Sticky Top Header — Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-indigo-100 bg-white/95 backdrop-blur-md shadow-xs">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-6 py-4">
          {/* Zone 1: Bold, stylish brand emblem + wordmark */}
          <a
            href="#home"
            className="group flex shrink-0 items-center gap-3 whitespace-nowrap"
          >
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-b-[3px] border-indigo-950 bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/25 transition-transform group-hover:-translate-y-0.5">
              <Printer className="h-5.5 w-5.5" strokeWidth={2.4} />
              <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full border-2 border-white bg-amber-400 shadow-xs" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="font-display text-xl font-black tracking-tight sm:text-[26px]">
                <span className="bg-gradient-to-r from-blue-700 via-indigo-700 to-violet-600 bg-clip-text text-transparent">
                  PrintPrep
                </span>{' '}
                <span className="text-slate-900">Studio</span>
              </span>
              <span className="mt-0.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-indigo-600">
                {isTa ? 'ஜெராக்ஸ் & பிரிண்ட் ஆப்' : 'Smart Print Counter'}
              </span>
            </span>
          </a>

          {/* Zone 2: Primary navigation links (desktop) */}
          <nav
            aria-label={isTa ? 'முதன்மை வழிசெலுத்தல்' : 'Primary navigation'}
            className="hidden items-center gap-7 md:flex"
          >
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="whitespace-nowrap shrink-0 text-sm font-semibold text-slate-700 transition-colors hover:text-blue-700"
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={onOpenLogin}
              className="btn-3d btn-3d-blue whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-bold"
            >
              {isTa ? 'கடை லாகின்' : 'Shop Login'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-slate-200 bg-white px-6 py-4 md:hidden"
          >
            <div className="flex flex-col space-y-3">
              {navLinks.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-sm font-medium text-slate-700 hover:text-blue-700"
                >
                  {item.label}
                </a>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main>
        {/* HERO SECTION */}
        <section id="home" className="border-b border-indigo-100 vibrant-canvas">
          <div className="mx-auto max-w-[1200px] px-6 py-12 lg:py-20">
            {/* Quiet regional line + Language switch */}
            <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
              <p className="text-xs font-bold text-indigo-700">
                {isTa
                  ? 'தாம்பரம், சென்னை · ஜெராக்ஸ் & பிரிண்ட் கடைகளுக்காக'
                  : 'Tambaram, Chennai · Built for Xerox & Print Shops'}
              </p>
              <div
                role="group"
                aria-label="Language"
                className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => onChangeLang('en')}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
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
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    lang === 'ta'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  தமிழ்
                </button>
              </div>
            </div>

            {/* Balanced 2-Column Hero */}
            <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
              <div className="flex flex-col justify-center">
                <h1
                  className="font-display font-bold tracking-tight text-slate-900 text-balance"
                  style={{
                    fontSize: 'clamp(2.2rem, 4vw, 3.45rem)',
                    lineHeight: 1.08,
                  }}
                >
                  {isTa
                    ? 'WhatsApp முதல் A4 பிரிண்ட் வரை ஒரே திரையில்.'
                    : 'Print faster from WhatsApp to A4 on one screen.'}
                </h1>
                <p className="mt-5 max-w-[54ch] text-base leading-relaxed text-slate-600">
                  {isTa
                    ? 'ஆதார் அட்டை முன்-பின், முழு A4 Excel பிரிண்ட், பாஸ்போர்ட் போட்டோ ஷீட், பல PDF பக்கத் தேர்வு மற்றும் கஸ்டமர் QR பதிவேற்றம் அனைத்தையும் உங்கள் Windows கம்ப்யூட்டரில் மிக வேகமாக முடித்திடுங்கள்.'
                    : 'Prepare Aadhaar front-and-back cards, crisp full-A4 Excel tables, passport photo sheets, multi-PDF layouts, and live customer QR uploads directly from your Windows desk.'}
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <a
                    href={WINDOWS_SETUP_EXE_URL}
                    download="PrintPrep-Studio-Setup.exe"
                    className="btn-3d btn-3d-emerald inline-flex items-center gap-2.5 rounded-xl px-5 py-3 text-sm font-bold whitespace-nowrap"
                  >
                    <MonitorDown className="h-4 w-4 shrink-0" />
                    <span>
                      {isTa
                        ? 'Windows App (.exe) பதிவிறக்கம்'
                        : 'Download Windows App (.exe)'}
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="btn-3d btn-3d-violet inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold whitespace-nowrap"
                  >
                    <span>{isTa ? 'கடை லாகின்' : 'Shop Login'}</span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
                  <a
                    href={WINDOWS_PORTABLE_EXE_URL}
                    download="PrintPrep-Studio-Portable.exe"
                    className="font-semibold text-blue-700 underline underline-offset-4 transition-colors hover:text-indigo-700"
                  >
                    {isTa ? 'Portable .exe (இன்ஸ்டால் தேவையில்லை)' : 'Download Portable .exe'}
                  </a>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <a
                    href="#demo"
                    className="font-semibold text-indigo-700 underline underline-offset-4 transition-colors hover:text-blue-700"
                  >
                    {isTa ? '3 எளிய படிகளில் பார்' : 'See how it works (3 steps)'}
                  </a>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>
                    {isTa
                      ? `${trialDays} நாட்கள் இலவச சோதனை · Windows 10/11`
                      : `${trialDays}-day free trial · Windows 10 & 11`}
                  </span>
                </div>
              </div>

              {/* Hero Image Carrier */}
              <div className="card-3d relative overflow-hidden rounded-2xl border-blue-200 border-b-blue-600 bg-[#0b132b] min-h-[260px] lg:min-h-[380px]">
                {!heroImgFailed ? (
                  <img
                    src={HERO_IMAGE_SRC}
                    alt={
                      isTa
                        ? 'நவீன ஜெராக்ஸ் மற்றும் பிரிண்ட் கடை கவுண்டர்'
                        : 'Modern print and copy shop counter desk with laptop and A4 laser printer'
                    }
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center p-8 text-center text-white">
                    <Printer className="h-12 w-12 text-blue-300" />
                    <p className="font-display mt-4 text-xl font-bold">
                      PrintPrep Studio
                    </p>
                    <p className="mt-1 text-sm text-blue-200">
                      WhatsApp Web + A4 Print Workspace
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* INTERACTIVE LIVE WORKFLOW DEMO */}
        <WorkflowDemoShowcase lang={lang} onOpenLogin={onOpenLogin} />

        {/* CORE CAPABILITIES — Colorful 3D Bento Grid */}
        <section id="features" className="border-b border-indigo-100 bg-white/75 py-16 lg:py-24">
          <div className="mx-auto max-w-[1200px] px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-bold text-indigo-700">
                {isTa ? 'முக்கிய வசதிகள்' : 'Capabilities'}
              </p>
              <h2 className="font-display mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl text-balance">
                {isTa
                  ? 'தினசரி கவுண்டர் வேலைகளை வேகமாக்க வடிவமைக்கப்பட்டது'
                  : 'Built around real Xerox counter workflows'}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                {isTa
                  ? 'பல ஆப்ஸ் மாற்றி மாற்றித் திறக்க வேண்டாம். ஒவ்வொரு கோப்பும் நேராக A4 பிரிண்ட் பிரிவியூவிற்கு வரும்.'
                  : 'Stop jumping between folders, editors, and browser tabs. Prepare every customer document cleanly in one place.'}
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {/* 01 — Marquee Wide Card */}
              <article className="card-3d card-3d-interactive atelier-banner-vibrant flex flex-col justify-between rounded-2xl border-indigo-700 border-b-slate-950 p-7 text-white md:col-span-2">
                <div>
                  <span className="font-mono text-xs font-bold text-blue-200 tabular-nums">
                    01.
                  </span>
                  <h3 className="font-display mt-2.5 text-xl font-extrabold tracking-tight sm:text-2xl">
                    {isTa
                      ? 'WhatsApp Split-Screen Windows App (.exe)'
                      : 'WhatsApp Split-Screen Windows App'}
                  </h3>
                  <p className="mt-3 max-w-[58ch] text-sm leading-relaxed text-blue-100">
                    {isTa
                      ? 'இடது புறம் WhatsApp Web, வலது புறம் PrintPrep Studio. வாடிக்கையாளர் அனுப்பும் PDF, Excel அல்லது போட்டோவை Download செய்த உடனே தானாக வலது புற பிரிண்ட் பிரிவியூவில் சேர்ந்துவிடும்.'
                      : 'Run WhatsApp Web on the left and PrintPrep Studio on the right inside one desktop window. Downloaded PDFs, images, and spreadsheets route straight into your active print workspace automatically.'}
                  </p>
                </div>
                <div className="mt-6 pt-5 border-t border-white/15 flex flex-wrap items-center justify-between gap-4">
                  <span className="text-xs font-medium text-blue-100/90">
                    {isTa
                      ? 'Downloads ஃபோல்டரில் தேட வேண்டிய அவசியம் இல்லை'
                      : 'Zero manual dragging from the Downloads folder'}
                  </span>
                  <a
                    href={WINDOWS_SETUP_EXE_URL}
                    download="PrintPrep-Studio-Setup.exe"
                    className="btn-3d btn-3d-emerald inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap"
                  >
                    <MonitorDown className="h-3.5 w-3.5" />
                    <span>{isTa ? '.exe பதிவிறக்கம்' : 'Get .exe installer'}</span>
                  </a>
                </div>
              </article>

              {/* 02 — Aadhaar & ID Card */}
              <article className="card-3d card-3d-interactive flex flex-col justify-between rounded-2xl border-blue-200 border-b-blue-600 bg-gradient-to-br from-blue-50 to-white p-7">
                <div>
                  <span className="font-mono text-xs font-bold text-blue-700 tabular-nums">
                    02.
                  </span>
                  <h3 className="font-display mt-2.5 text-lg font-extrabold tracking-tight text-slate-900">
                    {isTa ? 'ஆதார் & ID அட்டை முன்-பின்' : 'Aadhaar & ID Auto Front-Back'}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                    {isTa
                      ? 'கோணலான போட்டோக்களை 4-மூலை நேராக்கம் செய்து, A4/A3 தாளில் துல்லியமான அட்டை அளவில் முன்-பின் பிரிண்ட் எடுக்கலாம்.'
                      : 'Straighten tilted card photos with 4-corner crop and place crisp front-and-back copies at exact print scale on A4 or A3.'}
                  </p>
                </div>
              </article>

              {/* 03 — Excel Dark Full-A4 */}
              <article className="card-3d card-3d-interactive flex flex-col justify-between rounded-2xl border-teal-200 border-b-teal-600 bg-gradient-to-br from-teal-50/90 to-white p-7">
                <div>
                  <span className="font-mono text-xs font-bold text-teal-700 tabular-nums">
                    03.
                  </span>
                  <h3 className="font-display mt-2.5 text-lg font-extrabold tracking-tight text-slate-900">
                    {isTa ? 'Excel முழு A4 டார்க் பிரிண்ட்' : 'Full-A4 Dark Excel Printing'}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                    {isTa
                      ? 'சிறிய அட்டவணைகளையும் தானாக A4 தாள் முழுவதும் பெரிதாக்கி, 300 DPI கருப்பு எழுத்து மற்றும் தெளிவான கட்டங்களுடன் பிரிண்ட் செய்யும்.'
                      : 'Render crisp 300 DPI pure-black text and sharp gridlines. Compact 10×10 sheets auto-expand to fill the full A4 page cleanly.'}
                  </p>
                </div>
              </article>

              {/* 04 — Live Counter QR Wide Card with Desk Photo */}
              <article className="card-3d card-3d-interactive grid grid-cols-1 overflow-hidden rounded-2xl border-indigo-200 border-b-indigo-600 bg-gradient-to-br from-indigo-50/90 to-white md:col-span-2 sm:grid-cols-[1.15fr_0.85fr]">
                <div className="flex flex-col justify-between p-7">
                  <div>
                    <span className="font-mono text-xs font-bold text-indigo-700 tabular-nums">
                      04.
                    </span>
                    <h3 className="font-display mt-2.5 text-xl font-extrabold tracking-tight text-slate-900">
                      {isTa
                        ? 'கஸ்டமர் QR அப்லோட் & WhatsApp இணைப்பு'
                        : 'Live Customer Counter QR & WhatsApp Link'}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                      {isTa
                        ? 'வாடிக்கையாளர்கள் QR Scan செய்து தங்கள் பெயரை உள்ளிட்டு கோப்புகளை அனுப்பலாம் அல்லது ஒரே கிளிக்கில் உங்கள் கடை WhatsApp-க்கு நேரடியாக அனுப்பலாம்.'
                        : 'Customers scan your counter QR once, enter their name, upload files straight to your Live Inbox, or tap Send to WhatsApp to message your pre-saved shop number directly.'}
                    </p>
                  </div>
                  <p className="mt-5 text-xs font-semibold text-indigo-700">
                    {isTa
                      ? 'பிரிண்ட் எடுத்த உடனே தற்காலிக கோப்பு தானாக நீக்கப்படும்.'
                      : 'Temporary relay jobs clear immediately once opened or printed.'}
                  </p>
                </div>
                <div className="relative min-h-[200px] border-t border-indigo-100 bg-slate-100 sm:border-l sm:border-t-0">
                  {!deskImgFailed ? (
                    <img
                      src={DESK_IMAGE_SRC}
                      alt={
                        isTa
                          ? 'தெளிவான கருப்பு-வெள்ளை Excel A4 பிரிண்ட் தாள்கள்'
                          : 'Crisp black-and-white A4 spreadsheet printouts prepared on a print desk'
                      }
                      referrerPolicy="no-referrer"
                      onError={() => setDeskImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-slate-100 p-6 text-slate-400">
                      <Printer className="h-10 w-10" />
                    </div>
                  )}
                </div>
              </article>

              {/* 05 & 06 — Passport & PDF */}
              <article className="card-3d card-3d-interactive flex flex-col justify-between rounded-2xl border-amber-200 border-b-amber-600 bg-gradient-to-br from-amber-50/75 via-white to-rose-50/75 p-7 lg:col-span-2">
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-amber-700 tabular-nums">
                      05.
                    </span>
                    <h3 className="font-display mt-2.5 text-lg font-extrabold tracking-tight text-slate-900">
                      {isTa ? 'பாஸ்போர்ட் & போட்டோ ஷீட்கள்' : 'Passport & Photo Print Sheets'}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                      {isTa
                        ? '4×6 அல்லது A4 தாளில் 35×45mm பாஸ்போர்ட் போட்டோ கட்டம் மற்றும் ஆட்டோ கலர் மேம்பாடு.'
                        : 'Arrange 35×45mm passport photo grids on 4×6 or A4 sheets with built-in brightness and color balancing.'}
                    </p>
                  </div>
                  <div className="sm:border-l sm:border-amber-200/80 sm:pl-6">
                    <span className="font-mono text-xs font-bold text-rose-700 tabular-nums">
                      06.
                    </span>
                    <h3 className="font-display mt-2.5 text-lg font-extrabold tracking-tight text-slate-900">
                      {isTa ? 'பல PDF தேர்வு & தினசரி கணக்கு' : 'Multi-PDF N-Up & Daily Billing'}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                      {isTa
                        ? '1, 2, அல்லது 4 பக்கங்களை ஒரே தாளில் இணைத்து பிரிண்ட் செய்யலாம். உங்கள் கடை கட்டணத்தில் தினசரி வருமானக் கணக்கு தானாகப் பதிவாகும்.'
                        : 'Select specific pages across PDFs, print 1, 2, or 4 pages per sheet, and track daily shop revenue using your own custom print rates.'}
                    </p>
                  </div>
                </div>
              </article>

              {/* Compact local processing card */}
              <article className="card-3d card-3d-interactive flex flex-col justify-between rounded-2xl border-sky-700 border-b-sky-950 bg-gradient-to-br from-sky-600 to-blue-800 p-7 text-white">
                <div>
                  <p className="text-xs font-bold text-sky-200">
                    {isTa ? 'வேகமான செயல்முறை' : 'Local Processing'}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-sky-50">
                    {isTa
                      ? 'அனைத்து PDF, Excel மற்றும் படங்களும் உங்கள் கம்ப்யூட்டரிலேயே செயலாக்கப்படுகின்றன — எனவே வேகமும் பாதுகாப்பும் அதிகம்.'
                      : 'All documents, spreadsheets, and photos are processed locally inside your browser for fast prints and customer privacy.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="btn-3d btn-3d-amber mt-6 inline-flex w-fit items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold whitespace-nowrap"
                >
                  <span>{isTa ? 'இலவச சோதனையை தொடங்கு' : 'Start free trial'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </article>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS — 3 Quiet Editorial Steps */}
        <section className="border-b border-slate-200 bg-white py-14 lg:py-20">
          <div className="mx-auto max-w-[1200px] px-6">
            <p className="text-xs font-semibold text-[#1d4ed8]">
              {isTa ? 'எப்படி தொடங்குவது?' : 'How It Works'}
            </p>
            <div className="mt-6 grid grid-cols-1 gap-8 border-t border-slate-300 pt-8 md:grid-cols-3">
              <div>
                <span className="font-mono text-xs font-bold text-slate-500 tabular-nums">
                  01
                </span>
                <h3 className="font-display mt-2 text-lg font-bold text-slate-900">
                  {isTa ? 'Windows App பதிவிறக்கவும்' : 'Install the Windows App'}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {isTa
                    ? 'Setup .exe அல்லது Portable .exe-ஐ உங்கள் கடை கம்ப்யூட்டரில் பதிவிறக்கித் திறக்கவும்.'
                    : 'Download PrintPrep-Studio-Setup.exe (or Portable) on your counter PC running Windows 10 or 11.'}
                </p>
              </div>
              <div>
                <span className="font-mono text-xs font-bold text-slate-500 tabular-nums">
                  02
                </span>
                <h3 className="font-display mt-2 text-lg font-bold text-slate-900">
                  {isTa ? 'Sign In & QR அமைப்பு' : 'Sign In & Link WhatsApp'}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {isTa
                    ? 'Google கணக்கில் லாகின் செய்து உங்கள் கடையின் WhatsApp எண்ணையும் QR போஸ்டரையும் அமைக்கவும்.'
                    : 'Sign in with Google to activate your 3-day free trial, save your shop WhatsApp number, and print your counter QR poster.'}
                </p>
              </div>
              <div>
                <span className="font-mono text-xs font-bold text-slate-500 tabular-nums">
                  03
                </span>
                <h3 className="font-display mt-2 text-lg font-bold text-slate-900">
                  {isTa ? 'பிரிண்ட் & கணக்கு' : 'Print & Track Earnings'}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {isTa
                    ? 'WhatsApp மற்றும் QR கோப்புகளை உடனுக்குடன் பிரிண்ட் எடுத்து தினசரி வசூலைக் கவனியுங்கள்.'
                    : 'Print incoming WhatsApp and QR documents in seconds while keeping an automatic tally of daily counter jobs.'}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* PRICING SECTION */}
        <section id="pricing" className="border-b border-indigo-100 vibrant-canvas py-16 lg:py-24">
          <div className="mx-auto max-w-[1200px] px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-bold text-indigo-700">
                {isTa ? 'கட்டண விவரம்' : 'Pricing'}
              </p>
              <h2 className="font-display mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl text-balance">
                {isTa
                  ? 'ஒவ்வொரு ஜெராக்ஸ் கடைக்கும் எளிமையான கட்டணம்'
                  : 'Simple, transparent pricing for every shop'}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                {isTa
                  ? `${trialDays} நாட்கள் இலவச சோதனையுடன் தொடங்குங்கள். மறைமுகக் கட்டணங்கள் எதுவுமில்லை.`
                  : `Start with a full ${trialDays}-day free trial on Google Sign-In. Upgrade whenever you are ready.`}
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {/* Trial Plan — Teal */}
              <div className="card-3d card-3d-interactive flex flex-col justify-between rounded-2xl border-teal-200 border-b-teal-600 bg-gradient-to-br from-teal-50/80 to-white p-6">
                <div>
                  <h3 className="font-display text-base font-extrabold text-teal-900">
                    {isTa ? 'இலவச சோதனை' : 'Free Trial'}
                  </h3>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="font-display text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                      ₹0
                    </span>
                    <span className="text-xs font-semibold text-teal-700">
                      / {trialDays} {isTa ? 'நாட்கள்' : 'days'}
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-600">
                    {isTa
                      ? 'உங்கள் கடையில் அனைத்து வசதிகளையும் முழுமையாகப் பரிசோதிக்கவும்.'
                      : 'Try every feature live at your shop counter before paying.'}
                  </p>
                  <ul className="mt-5 space-y-2.5 text-xs text-slate-700">
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                      <span>{isTa ? 'முழு 72 மணிநேர அணுகல்' : `Full ${trialDays * 24}-hour access`}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                      <span>{isTa ? 'Windows Split-Screen .exe' : 'Windows split-screen .exe'}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                      <span>{isTa ? 'ஆதார், Excel, PDF & போட்டோ' : 'ID, Excel, PDF & Photo tools'}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                      <span>{isTa ? 'கஸ்டமர் QR Live Inbox' : 'Customer QR Live Inbox'}</span>
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="btn-3d btn-3d-emerald mt-7 w-full rounded-xl px-4 py-2.5 text-xs font-bold"
                >
                  {isTa ? 'இலவசமாக தொடங்கு' : 'Start Free Trial'}
                </button>
              </div>

              {/* Monthly Plan — Blue */}
              <div className="card-3d card-3d-interactive flex flex-col justify-between rounded-2xl border-blue-200 border-b-blue-600 bg-gradient-to-br from-blue-50/80 to-white p-6">
                <div>
                  <h3 className="font-display text-base font-extrabold text-blue-900">
                    {isTa ? 'மாதாந்திரம்' : 'Monthly'}
                  </h3>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="font-display text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                      {formatInr(monthlyPrice)}
                    </span>
                    <span className="text-xs font-semibold text-blue-700">
                      / {isTa ? 'மாதம்' : 'month'}
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-600">
                    {isTa
                      ? 'சிறிய கடைகள் மற்றும் புதிய கவுண்டர்களுக்கு ஏற்ற மாதத் திட்டம்.'
                      : 'Flexible month-to-month billing with full shop access.'}
                  </p>
                  <ul className="mt-5 space-y-2.5 text-xs text-slate-700">
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                      <span>{isTa ? 'அனைத்து பிரிண்ட் கருவிகளும்' : 'All print preparation tools'}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                      <span>{isTa ? 'WhatsApp Split-Screen .exe' : 'WhatsApp desktop bridge'}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                      <span>{isTa ? 'தமிழ் & English ஆதரவு' : 'Tamil & English interface'}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                      <span>{isTa ? 'தினசரி வருமானக் கணக்கு' : 'Daily rates & earnings log'}</span>
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="btn-3d btn-3d-blue mt-7 w-full rounded-xl px-4 py-2.5 text-xs font-bold"
                >
                  {isTa ? 'திட்டத்தை தேர்வு செய்' : 'Choose Monthly'}
                </button>
              </div>

              {/* Quarterly Plan — Vibrant Indigo/Amber Highlight */}
              <div className="card-3d card-3d-interactive atelier-banner-vibrant flex flex-col justify-between rounded-2xl border-indigo-700 border-b-slate-950 p-6 text-white">
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-extrabold text-white">
                      {isTa ? 'காலாண்டு (3 மாதங்கள்)' : 'Quarterly'}
                    </h3>
                    {quarterlySavings > 0 && (
                      <span className="text-[11px] font-bold text-amber-300 tabular-nums">
                        {isTa ? `சேமிப்பு ${formatInr(quarterlySavings)}` : `Save ${formatInr(quarterlySavings)}`}
                      </span>
                    )}
                  </div>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="font-display text-3xl font-extrabold tracking-tight text-white tabular-nums">
                      {formatInr(quarterlyPrice)}
                    </span>
                    <span className="text-xs font-medium text-blue-200">
                      / 3 {isTa ? 'மாதங்கள்' : 'months'}
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-blue-100">
                    {isTa
                      ? 'பெரும்பாலான ஜெராக்ஸ் கடைகள் விரும்பும் சிக்கனத் திட்டம்.'
                      : 'Balanced 90-day plan for steady daily copy counters.'}
                  </p>
                  <ul className="mt-5 space-y-2.5 text-xs text-slate-100">
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <span>{isTa ? 'மாதாந்திரத் திட்டத்தின் அனைத்தும்' : 'Everything in Monthly'}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <span>
                        {isTa
                          ? `மாதம் சுமார் ${formatInr(quarterlyPrice / 3)} மட்டுமே`
                          : `About ${formatInr(quarterlyPrice / 3)} per month`}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <span>{isTa ? 'இலவச .exe அப்டேட்கள்' : 'All Windows app updates'}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <span>{isTa ? 'WhatsApp நேரடி உதவி' : 'Priority WhatsApp support'}</span>
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="btn-3d btn-3d-amber mt-7 w-full rounded-xl px-4 py-2.5 text-xs font-bold"
                >
                  {isTa ? 'காலாண்டு தேர்வு செய்' : 'Choose Quarterly'}
                </button>
              </div>

              {/* Yearly Plan — Indigo */}
              <div className="card-3d card-3d-interactive flex flex-col justify-between rounded-2xl border-indigo-200 border-b-indigo-600 bg-gradient-to-br from-indigo-50/80 to-white p-6">
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-extrabold text-indigo-900">
                      {isTa ? 'வருடாந்திரம்' : 'Yearly'}
                    </h3>
                    {yearlySavings > 0 && (
                      <span className="text-[11px] font-bold text-indigo-700 tabular-nums">
                        {isTa ? `சேமிப்பு ${formatInr(yearlySavings)}` : `Save ${formatInr(yearlySavings)}`}
                      </span>
                    )}
                  </div>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="font-display text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                      {formatInr(yearlyPrice)}
                    </span>
                    <span className="text-xs font-semibold text-indigo-700">
                      / {isTa ? 'வருடம்' : 'year'}
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-600">
                    {isTa
                      ? 'வருடம் முழுவதும் கவலையில்லாமல் பயன்படுத்த மிகக் குறைந்த கட்டணம்.'
                      : 'Lowest effective rate for established print and browsing shops.'}
                  </p>
                  <ul className="mt-5 space-y-2.5 text-xs text-slate-700">
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                      <span>{isTa ? 'காலாண்டுத் திட்டத்தின் அனைத்தும்' : 'Everything in Quarterly'}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                      <span>
                        {isTa
                          ? `மாதம் சுமார் ${formatInr(yearlyPrice / 12)} மட்டுமே`
                          : `About ${formatInr(yearlyPrice / 12)} per month`}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                      <span>{isTa ? 'முழு 12 மாத சேவை' : 'Full 365-day license'}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                      <span>{isTa ? 'நேரடி நிறுவல் உதவி' : 'Direct setup assistance'}</span>
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="btn-3d btn-3d-violet mt-7 w-full rounded-xl px-4 py-2.5 text-xs font-bold"
                >
                  {isTa ? 'வருடாந்திரம் தேர்வு செய்' : 'Choose Yearly'}
                </button>
              </div>
            </div>

            {/* Multi-PC Shop Add-On Calculator */}
            <div className="card-3d mt-8 rounded-2xl border-indigo-200 border-b-indigo-600 bg-gradient-to-br from-indigo-50 via-white to-blue-50/80 p-6 sm:p-7">
              <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                <div className="max-w-xl">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-indigo-700">
                    {isTa ? '2 அல்லது 3+ சிஸ்டம் கடைகளுக்கு' : 'Multi-PC Shop Add-On'}
                  </p>
                  <h3 className="font-display mt-1.5 text-xl font-black text-slate-900 sm:text-2xl">
                    {isTa
                      ? `கூடுதல் சிஸ்டத்திற்கு வெறும் +${formatInr(addonMonthlyPrice)} / மாதம் மட்டுமே!`
                      : `Add extra shop computers for just +${formatInr(addonMonthlyPrice)} / PC per month`}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
                    {isTa
                      ? `ஒரே கடை ID-யில் எத்தனை சிஸ்டம் வேண்டுமானாலும் சேர்க்கலாம் (+${formatInr(addonYearlyPrice)}/PC வருடத்திற்கு). கம்ப்யூட்டர் மாற்றினால் பழைய சிஸ்டத்தில் Logout செய்துவிட்டு புதிய சிஸ்டத்தில் உடனே Login செய்யலாம்!`
                      : `Run the same shop ID on 2, 3, or more counters simultaneously (+${formatInr(addonYearlyPrice)}/PC yearly). Switching laptops? Just sign out on the old PC and sign in on the new one anytime.`}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {[1, 2, 3, 4].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setSelectedPcCount(count)}
                        className={`btn-3d rounded-xl px-4 py-2 text-xs font-extrabold ${
                          selectedPcCount === count
                            ? 'btn-3d-violet'
                            : 'border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-50'
                        }`}
                      >
                        {count} {count === 1 ? 'PC' : 'PCs'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid shrink-0 grid-cols-2 gap-3 sm:min-w-[300px]">
                  <div className="rounded-xl border border-blue-200 bg-white p-4 text-center shadow-2xs">
                    <p className="text-[11px] font-bold text-blue-700">
                      {selectedPcCount} PC · {isTa ? 'மாதம்' : 'Monthly'}
                    </p>
                    <p className="font-display mt-1 text-2xl font-black text-slate-900 tabular-nums">
                      {formatInr(totalAddonMonthly)}
                    </p>
                    <p className="mt-0.5 text-[10px] font-semibold text-slate-500">
                      {extraPcCount > 0
                        ? `${formatInr(monthlyPrice)} + ${extraPcCount}×${formatInr(addonMonthlyPrice)}`
                        : isTa
                        ? 'அடிப்படை பிளான்'
                        : 'Base plan'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-center shadow-2xs">
                    <p className="text-[11px] font-bold text-emerald-800">
                      {selectedPcCount} PC · {isTa ? 'வருடம்' : 'Yearly'}
                    </p>
                    <p className="font-display mt-1 text-2xl font-black text-emerald-950 tabular-nums">
                      {formatInr(totalAddonYearly)}
                    </p>
                    <p className="mt-0.5 text-[10px] font-semibold text-emerald-700">
                      {extraPcCount > 0
                        ? `${formatInr(yearlyPrice)} + ${extraPcCount}×${formatInr(addonYearlyPrice)}`
                        : isTa
                        ? 'சிறந்த சேமிப்பு'
                        : 'Best value'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-6 text-xs text-slate-500">
              {isTa
                ? `GPay / PhonePe / Cash மூலம் உடனடி செயல்படுத்தல். உதவிக்கு WhatsApp: ${contactPhoneDisplay}`
                : `Activate easily via GPay, PhonePe, or Cash after login. Support WhatsApp: ${contactPhoneDisplay}`}
            </p>
          </div>
        </section>

        {/* ABOUT SECTION */}
        <section id="about" className="border-b border-slate-200 bg-white py-16 lg:py-24">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-6 lg:grid-cols-[1fr_1.15fr] lg:items-start">
            <div>
              <p className="text-xs font-semibold text-[#1d4ed8]">
                {isTa ? 'எங்களை பற்றி' : 'About'}
              </p>
              <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-balance">
                {isTa
                  ? 'கடை உரிமையாளர்களின் நேரத்தை மிச்சப்படுத்த உருவாக்கப்பட்ட கருவி'
                  : 'Designed specifically for daily counter speed'}
              </h2>
            </div>
            <div className="space-y-4 text-sm leading-relaxed text-slate-600 sm:text-base">
              <p>
                {isTa
                  ? 'தமிழ்நாடு மற்றும் இந்தியா முழுவதும் உள்ள ஜெராக்ஸ் கடைகள், பிரவுசிங் சென்டர்கள், இ-சேவை மையங்கள் மற்றும் போட்டோ ஸ்டுடியோக்களின் அன்றாடத் தேவைகளுக்காக PrintPrep Studio உருவாக்கப்பட்டுள்ளது.'
                  : 'PrintPrep Studio is built for Xerox shops, browsing centers, e-Sevai desks, and photo print counters across Tamil Nadu and India. Instead of juggling Photoshop, Paint, Excel print scaling, and WhatsApp Web separately, your staff handles every job from one clean screen.'}
              </p>
              <p>
                {isTa
                  ? 'கோப்புகள் உங்கள் கம்ப்யூட்டரிலேயே செயலாக்கப்படுவதால் வேகம் குறையாது; வாடிக்கையாளர்களின் தனிப்பட்ட ஆவணங்களும் பாதுகாப்பாக இருக்கும்.'
                  : 'Because PDF rendering, ID card cropping, Excel auto-fitting, and photo grids happen locally on your PC, print preparation stays responsive even during busy morning queues.'}
              </p>
              <div className="pt-3 flex flex-wrap items-center gap-6 border-t border-slate-200 text-sm">
                <a
                  href={WINDOWS_SETUP_EXE_URL}
                  download="PrintPrep-Studio-Setup.exe"
                  className="inline-flex items-center gap-2 font-semibold text-[#1d4ed8] hover:text-[#1e40af]"
                >
                  <MonitorDown className="h-4 w-4" />
                  <span>{isTa ? 'Windows .exe பதிவிறக்கம்' : 'Download Windows .exe'}</span>
                </a>
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="font-semibold text-slate-700 hover:text-slate-900"
                >
                  {isTa ? 'ஏற்கனவே கணக்கு உள்ளதா? லாகின்' : 'Already have an account? Sign in'}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* CONTACT SECTION */}
        <section id="contact" className="vibrant-canvas py-16 lg:py-24">
          <div className="mx-auto max-w-[1200px] px-6">
            <div className="max-w-xl">
              <p className="text-xs font-bold text-indigo-700">
                {isTa ? 'தொடர்புக்கு' : 'Contact'}
              </p>
              <h2 className="font-display mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl text-balance">
                {isTa
                  ? 'நிறுவல் மற்றும் திட்டச் செயல்படுத்தலுக்குத் தொடர்பு கொள்ளவும்'
                  : 'Setup help & plan activation'}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                {isTa
                  ? 'Windows App அமைப்பு, WhatsApp இணைப்பு அல்லது கட்டணச் செயல்படுத்தலுக்கு நேரடியாக அழைக்கவோ WhatsApp செய்யவோ முடியும்.'
                  : 'Reach out directly for Windows installer setup, shop QR onboarding, or subscription activation.'}
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
              {/* Phone & WhatsApp — Emerald */}
              <div className="card-3d card-3d-interactive flex flex-col justify-between rounded-2xl border-emerald-200 border-b-emerald-600 bg-gradient-to-br from-emerald-50/80 to-white p-6">
                <div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                    <Phone className="h-4.5 w-4.5" />
                  </div>
                  <p className="mt-4 text-xs font-bold text-emerald-700">
                    {isTa ? 'தொலைபேசி / WhatsApp' : 'Phone & WhatsApp'}
                  </p>
                  <a
                    href={`tel:+91${contactDigits}`}
                    className="font-display mt-1 block text-lg font-extrabold text-slate-900 tabular-nums hover:text-emerald-700"
                  >
                    {contactPhoneDisplay}
                  </a>
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <a
                    href={whatsappUrl || WHATSAPP_SUPPORT_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-3d btn-3d-whatsapp inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>WhatsApp</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopy(contactDigits, 'phone')}
                    className="btn-3d btn-3d-white inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                  >
                    {copiedField === 'phone' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>{isTa ? 'நகலெடுக்கப்பட்டது' : 'Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>{isTa ? 'நகலெடு' : 'Copy'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Email — Blue */}
              <div className="card-3d card-3d-interactive flex flex-col justify-between rounded-2xl border-blue-200 border-b-blue-600 bg-gradient-to-br from-blue-50/80 to-white p-6">
                <div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                    <Mail className="h-4.5 w-4.5" />
                  </div>
                  <p className="mt-4 text-xs font-bold text-blue-700">
                    {isTa ? 'மின்னஞ்சல்' : 'Email'}
                  </p>
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="mt-1 block break-all text-sm font-extrabold text-slate-900 hover:text-blue-700 sm:text-base"
                  >
                    {CONTACT_EMAIL}
                  </a>
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="btn-3d btn-3d-blue inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>{isTa ? 'மெயில் அனுப்பு' : 'Send Email'}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopy(CONTACT_EMAIL, 'email')}
                    className="btn-3d btn-3d-white inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                  >
                    {copiedField === 'email' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>{isTa ? 'நகலெடுக்கப்பட்டது' : 'Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>{isTa ? 'நகலெடு' : 'Copy'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Address — Indigo */}
              <div className="card-3d card-3d-interactive flex flex-col justify-between rounded-2xl border-indigo-200 border-b-indigo-600 bg-gradient-to-br from-indigo-50/80 to-white p-6">
                <div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                    <MapPin className="h-4.5 w-4.5" />
                  </div>
                  <p className="mt-4 text-xs font-bold text-indigo-700">
                    {isTa ? 'முகவரி' : 'Location'}
                  </p>
                  <p className="font-display mt-1 text-lg font-extrabold text-slate-900">
                    {isTa ? 'தாம்பரம், சென்னை' : 'Tambaram, Chennai'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {isTa ? 'தமிழ்நாடு, இந்தியா' : 'Tamil Nadu, India'}
                  </p>
                </div>
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="btn-3d btn-3d-violet inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                  >
                    <span>{isTa ? 'கடை லாகின் பக்கம்' : 'Open Shop Login'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-[#0b132b] text-slate-300">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-6 px-6 py-10 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-b-2 border-slate-950 bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-500 text-white shadow-md">
                <Printer className="h-5 w-5" strokeWidth={2.4} />
              </span>
              <p className="font-display text-xl font-black tracking-tight text-white sm:text-2xl">
                <span className="bg-gradient-to-r from-sky-300 via-blue-200 to-violet-300 bg-clip-text text-transparent">
                  PrintPrep
                </span>{' '}
                Studio
              </p>
            </div>
            <p className="mt-2 text-xs text-slate-400">
              {isTa ? 'தாம்பரம், சென்னை · ' : 'Tambaram, Chennai · '}
              {contactPhoneDisplay} · {CONTACT_EMAIL}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-slate-300 transition-colors hover:text-white"
              >
                {item.label}
              </a>
            ))}
            <a
              href={WINDOWS_SETUP_EXE_URL}
              download="PrintPrep-Studio-Setup.exe"
              className="text-emerald-300 transition-colors hover:text-emerald-200"
            >
              Windows .exe
            </a>
            <button
              type="button"
              onClick={onOpenLogin}
              className="font-semibold text-white hover:text-blue-200"
            >
              {isTa ? 'லாகின்' : 'Login'}
            </button>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto max-w-[1200px] px-6 py-4 text-[11px] text-slate-400">
            © {new Date().getFullYear()} PrintPrep Studio.{' '}
            {isTa
              ? 'அனைத்து உரிமைகளும் பாதுகாக்கப்பட்டவை.'
              : 'All rights reserved.'}
          </div>
        </div>
      </footer>
    </div>
  );
};
