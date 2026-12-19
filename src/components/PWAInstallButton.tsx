import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import type { Lang } from '../types/print';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  lang?: Lang;
  variant?: 'banner' | 'compact';
  chromeIntentUrl?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang = 'en',
  variant = 'compact',
  chromeIntentUrl,
}) => {
  const { canInstall, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) return null;

  const isTa = lang === 'ta';

  const handleClick = () => {
    if (canInstall) {
      void install();
    } else {
      setShowGuideModal(true);
    }
  };

  const handleCopyCurrentUrl = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard blocked fallback
    }
  };

  return (
    <>
      {variant === 'banner' ? (
        <div className="rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 via-indigo-50/70 to-white px-3.5 py-3 shadow-2xs">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white shadow-xs">
                <Smartphone className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900">
                  {isTa
                    ? 'WhatsApp-லிருந்து நேரடியாக Share செய்ய'
                    : 'Share directly from WhatsApp'}
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                  {isTa
                    ? 'இதை Install (Add to Home Screen) செய்தால், WhatsApp-ல் இருந்து "Share → PrintPrep" என ஃபைலை நேரடியாக அனுப்பலாம்!'
                    : 'Install once to send files straight from WhatsApp via Share → PrintPrep without searching folders.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClick}
              className="shrink-0 flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-blue-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isTa ? 'Install செய்' : 'Install App'}</span>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{isTa ? 'ஆப் Install / Share' : 'Install App'}</span>
        </button>
      )}

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900">
                {isIOS
                  ? isTa
                    ? 'iPhone-ல் Install செய்வது எப்படி?'
                    : 'Install on iPhone / iPad'
                  : isTa
                  ? 'App Install & WhatsApp Share'
                  : 'Install App & WhatsApp Share'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs leading-relaxed text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">
                    1
                  </span>
                  <span>
                    {isTa ? 'Safari கீழே உள்ள ' : 'Tap the '}
                    <Share className="mx-0.5 inline h-3.5 w-3.5 text-blue-700" />
                    <strong>{isTa ? 'Share' : 'Share'}</strong>
                    {isTa ? ' ஐகானை அழுத்தவும்.' : ' button in Safari.'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">
                    2
                  </span>
                  <span>
                    <PlusSquare className="mr-1 inline h-3.5 w-3.5 text-blue-700" />
                    <strong>"Add to Home Screen"</strong>
                    {isTa ? ' தேர்வு செய்து Add அழுத்தவும்.' : ' and tap Add.'}
                  </span>
                </li>
              </ol>
            ) : (
              <div className="space-y-2.5 text-xs leading-relaxed text-slate-700">
                {chromeIntentUrl && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-950 space-y-2">
                    <p>
                      {isTa
                        ? 'இது Chrome-க்கு வெளியே (In-app / வேறு Browser) திறந்துள்ளது. முதலில் கீழே உள்ள "Chrome-ல் திற" அழுத்தி பிறகு Install செய்யவும்.'
                        : 'This opened outside regular Chrome. Tap "Open in Chrome" first, then tap Install.'}
                    </p>
                    <a
                      href={chromeIntentUrl}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{isTa ? 'Chrome-ல் திற' : 'Open in Chrome'}</span>
                    </a>
                  </div>
                )}

                {isInIframe && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-950 space-y-2">
                    <p>
                      {isTa
                        ? 'நீங்கள் இப்போது Preview Frame-க்குள் பார்க்கிறீர்கள். PWA Install & WhatsApp Share Target நேரடி Browser Tab (அல்லது போன் QR Scan) மூலம் மட்டுமே செயல்படும்.'
                        : 'You are viewing inside an embedded preview frame. Open this link in a regular Chrome tab (or scan the Shop QR on your phone) to install.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCopyCurrentUrl()}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      {copiedUrl ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span>{isTa ? 'லிங்க் நகலெடுக்கப்பட்டது!' : 'Link Copied!'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>{isTa ? 'Browser லிங்க் நகலெடு' : 'Copy Browser Link'}</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                <ol className="space-y-2">
                  <li className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">
                      1
                    </span>
                    <span>
                      {isTa ? 'Chrome மேலே வலதுபுறம் உள்ள ' : 'Tap the '}
                      <MoreVertical className="inline h-3.5 w-3.5 text-slate-700" />
                      <strong>
                        {isTa
                          ? ' மெனு → "Add to Home screen" / "Install app"'
                          : ' Chrome menu → "Add to Home screen" / "Install app"'}
                      </strong>
                      {isTa ? ' அழுத்தவும்.' : '.'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">
                      2
                    </span>
                    <span>
                      {isTa
                        ? 'Install ஆன பிறகு, WhatsApp-ல் எந்த PDF / Photo-வையும் Open செய்து Share → "PrintPrep" தேர்வு செய்தால் ஃபைல் நேரடியாக இங்கே வரும்!'
                        : 'Once installed, open any PDF or photo in WhatsApp and tap Share → PrintPrep to send straight to the counter.'}
                    </span>
                  </li>
                </ol>

                <p className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-600">
                  {isTa
                    ? 'குறிப்பு: Install செய்யாமலும் கீழே உள்ள "போட்டோ / PDF" பொத்தான்கள் மூலம் இப்போதே நேரடியாக அனுப்பலாம்.'
                    : 'Note: Installing is optional — you can still upload and send files directly on this page right now.'}
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {isTa ? 'சரி, புரிந்தது' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
