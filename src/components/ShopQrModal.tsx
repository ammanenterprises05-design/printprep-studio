import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  Printer,
  QrCode,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { Lang, PreparedA4Sheet } from '../types/print';
import type { Translations } from '../utils/i18n';
import { buildCustomerSendUrl, normalizeWhatsappNumber } from '../utils/deskTransfer';

interface ShopQrModalProps {
  deskCode: string;
  shopName: string;
  shopPhone?: string;
  perFileOptions?: boolean;
  lang?: Lang;
  t: Translations;
  onSaveShopPhone?: (phone: string) => Promise<void>;
  onTogglePerFileOptions?: (enabled: boolean) => Promise<void>;
  onPrintPosterSheet: (sheet: PreparedA4Sheet) => void;
  onOpenCustomerPreview: () => void;
  onClose: () => void;
}

async function buildA4PosterDataUrl(params: {
  qrDataUrl: string;
  shopName: string;
  deskCode: string;
  sendUrl: string;
}): Promise<string> {
  const w = 1654;
  const h = 2339;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  // Outer poster frame
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 10;
  ctx.strokeRect(56, 56, w - 112, h - 112);

  // Top blue banner
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(56, 56, w - 112, 260);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 64px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  ctx.fillText(params.shopName || 'PrintPrep Studio', w / 2, 168, w - 200);

  ctx.fillStyle = '#dbeafe';
  ctx.font = '600 34px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  ctx.fillText('SCAN & SEND FILES TO PRINT  •  ஸ்கேன் செய்து ஃபைல் அனுப்புங்கள்', w / 2, 245, w - 180);

  // Headline
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 46px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  ctx.fillText('Send Photos, Aadhaar, PDF or Excel Directly', w / 2, 420, w - 180);

  ctx.fillStyle = '#475569';
  ctx.font = '600 32px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  ctx.fillText('No WhatsApp  •  No PIN  •  No Login Needed', w / 2, 480, w - 180);

  // QR Box
  const qrSize = 860;
  const qrX = (w - qrSize) / 2;
  const qrY = 550;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(qrX - 42, qrY - 42, qrSize + 84, qrSize + 84);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(qrX - 42, qrY - 42, qrSize + 84, qrSize + 84);

  const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('QR_IMG_ERR'));
    img.src = params.qrDataUrl;
  });
  ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

  // Desk code badge
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px "JetBrains Mono", monospace';
  ctx.fillText(`DESK ID: ${params.deskCode}`, w / 2, qrY + qrSize + 108);

  // 3 Simple Bilingual Steps Box
  const stepBoxY = 1620;
  ctx.fillStyle = '#eff6ff';
  ctx.fillRect(120, stepBoxY, w - 240, 480);
  ctx.strokeStyle = '#bfdbfe';
  ctx.lineWidth = 3;
  ctx.strokeRect(120, stepBoxY, w - 240, 480);

  ctx.textAlign = 'left';
  const sx = 175;
  ctx.fillStyle = '#1e3a8a';
  ctx.font = 'bold 36px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  ctx.fillText('1. Scan QR Code with Phone Camera / Google Lens', sx, stepBoxY + 85);
  ctx.fillStyle = '#334155';
  ctx.font = '500 30px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  ctx.fillText('    போன் கேமரா மூலம் மேலே உள்ள QR Code-ஐ Scan செய்யவும்', sx, stepBoxY + 132);

  ctx.fillStyle = '#1e3a8a';
  ctx.font = 'bold 36px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  ctx.fillText('2. Enter Your Name & Select Photo / Aadhaar / PDF / Excel', sx, stepBoxY + 225);
  ctx.fillStyle = '#334155';
  ctx.font = '500 30px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  ctx.fillText('    உங்கள் பெயரை உள்ளிட்டு தேவையான கோப்புகளை தேர்வு செய்யவும்', sx, stepBoxY + 272);

  ctx.fillStyle = '#1e3a8a';
  ctx.font = 'bold 36px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  ctx.fillText('3. Tap "Send to Shop" — Received Live at Counter!', sx, stepBoxY + 365);
  ctx.fillStyle = '#334155';
  ctx.font = '500 30px "Plus Jakarta Sans", "Noto Sans Tamil", sans-serif';
  ctx.fillText('    "Send" அழுத்திய உடனே கடை கணினியில் நேரடியாக வந்துவிடும்!', sx, stepBoxY + 412);

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(params.sendUrl, w / 2, 2210, w - 160);

  return canvas.toDataURL('image/png');
}

export const ShopQrModal: React.FC<ShopQrModalProps> = ({
  deskCode,
  shopName,
  shopPhone = '',
  perFileOptions = false,
  lang = 'en',
  t,
  onSaveShopPhone,
  onTogglePerFileOptions,
  onPrintPosterSheet,
  onOpenCustomerPreview,
  onClose,
}) => {
  const isTa = lang === 'ta';
  const [phoneInput, setPhoneInput] = useState(shopPhone);
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneSaved, setPhoneSaved] = useState(false);
  const [savingOpts, setSavingOpts] = useState(false);
  const [optsSaved, setOptsSaved] = useState(false);

  useEffect(() => {
    setPhoneInput(shopPhone);
  }, [shopPhone]);

  const sendUrl = buildCustomerSendUrl(deskCode, shopName, shopPhone, perFileOptions);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [buildingPoster, setBuildingPoster] = useState(false);

  const handleToggleOpts = async () => {
    if (!onTogglePerFileOptions || savingOpts) return;
    setSavingOpts(true);
    try {
      await onTogglePerFileOptions(!perFileOptions);
      setOptsSaved(true);
      setTimeout(() => setOptsSaved(false), 1800);
    } finally {
      setSavingOpts(false);
    }
  };

  const handleSavePhone = async () => {
    if (!onSaveShopPhone) return;
    setSavingPhone(true);
    try {
      await onSaveShopPhone(phoneInput.trim());
      setPhoneSaved(true);
      setTimeout(() => setPhoneSaved(false), 1800);
    } finally {
      setSavingPhone(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(sendUrl, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    }).then((url) => {
      if (!cancelled) setQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [sendUrl]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(sendUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked fallback
    }
  };

  const handlePrintPoster = async () => {
    if (!qrDataUrl) return;
    setBuildingPoster(true);
    try {
      const posterUrl = await buildA4PosterDataUrl({
        qrDataUrl,
        shopName,
        deskCode,
        sendUrl,
      });
      onPrintPosterSheet({
        id: `qr-poster-${deskCode}`,
        label: `${shopName || 'Shop'} Counter QR Poster`,
        dataUrl: posterUrl,
        orientation: 'portrait',
        paperSize: 'A4',
      });
    } finally {
      setBuildingPoster(false);
    }
  };

  const handleDownloadPoster = async () => {
    if (!qrDataUrl) return;
    setBuildingPoster(true);
    try {
      const posterUrl = await buildA4PosterDataUrl({
        qrDataUrl,
        shopName,
        deskCode,
        sendUrl,
      });
      const a = document.createElement('a');
      a.href = posterUrl;
      a.download = `Counter_QR_Poster_${deskCode}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setBuildingPoster(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t.deskPosterTitle}
              </h2>
              <p className="text-xs text-slate-500">{t.deskPosterSubtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-[260px_1fr]">
          {/* QR Display */}
          <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Shop Counter QR Code"
                className="h-52 w-52 rounded-lg border border-slate-200 bg-white p-2"
              />
            ) : (
              <div className="flex h-52 w-52 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs text-slate-400">
                QR...
              </div>
            )}
            <div className="mt-3 text-xs font-bold text-slate-900">
              {shopName || t.brand}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-500">
              {deskCode}
            </div>
          </div>

          {/* Instructions & Actions */}
          <div className="flex flex-col justify-between space-y-4">
            <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-4 space-y-2">
              <div className="text-xs font-bold text-blue-900">
                {t.deskScanStepsTitle}
              </div>
              <p className="text-xs text-slate-700">{t.deskStep1}</p>
              <p className="text-xs text-slate-700">{t.deskStep2}</p>
              <p className="text-xs text-slate-700">{t.deskStep3}</p>
            </div>

            {onTogglePerFileOptions && (
              <div
                className={`rounded-xl border p-3.5 transition-colors ${
                  perFileOptions
                    ? 'border-amber-300 bg-amber-50/75'
                    : 'border-slate-200 bg-slate-50/80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <SlidersHorizontal
                        className={`h-4 w-4 shrink-0 ${
                          perFileOptions ? 'text-amber-600' : 'text-slate-500'
                        }`}
                      />
                      <span>
                        {isTa
                          ? 'தனித்தனி ஃபைல் ஆப்ஷன்கள் (QR)'
                          : 'Per-File Options on QR Page'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                      {isTa
                        ? perFileOptions
                          ? 'ON: கஸ்டமர் ஒவ்வொரு PDF/ஃபைலுக்கும் தனித்தனியாக B&W/Color, Copies, 1-Side/2-Side தேர்வு செய்யலாம்.'
                          : 'OFF: கஸ்டமர் எல்லா ஃபைலுக்கும் ஒரே மாதிரி நேரடியாக அனுப்புவார்.'
                        : perFileOptions
                        ? 'ON: Customers can pick B&W/Color, Copies & 1-Side/2-Side separately for each file.'
                        : 'OFF: Simple mode — customers send files directly with one common option.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingOpts}
                    onClick={() => void handleToggleOpts()}
                    aria-pressed={perFileOptions}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition-all disabled:opacity-60 ${
                      perFileOptions
                        ? 'bg-amber-500 text-slate-950 shadow-xs hover:bg-amber-400'
                        : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                    }`}
                  >
                    {savingOpts ? '...' : optsSaved ? '✓ OK' : perFileOptions ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            )}

            {onSaveShopPhone && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                  <MessageCircle className="h-4 w-4 text-emerald-700" />
                  <span>{t.deskWhatsappFallbackLabel}</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="tel"
                    inputMode="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="9876543210"
                    className="flex-1 rounded-lg border border-emerald-300 bg-white px-3 py-2 font-mono-tabular text-xs font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingPhone || phoneInput.trim() === shopPhone.trim()}
                    onClick={() => void handleSavePhone()}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:bg-slate-300 whitespace-nowrap"
                  >
                    {phoneSaved ? '✓ OK' : savingPhone ? '...' : 'OK / Save'}
                  </button>
                </div>
                {normalizeWhatsappNumber(shopPhone) ? (
                  <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>
                      Send to WhatsApp → +{normalizeWhatsappNumber(shopPhone)}
                    </span>
                  </p>
                ) : (
                  <p className="text-[11px] text-emerald-800">{t.deskWhatsappFallbackHint}</p>
                )}
              </div>
            )}

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="truncate font-mono text-[11px] text-slate-600">
                {sendUrl}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handlePrintPoster()}
                disabled={!qrDataUrl || buildingPoster}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:bg-slate-300"
              >
                <Printer className="h-4 w-4" />
                <span>{t.printQrPosterBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadPoster()}
                disabled={!qrDataUrl || buildingPoster}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>PNG</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span>{t.adminCopiedBtn}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>{t.copyQrLinkBtn}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onOpenCustomerPreview}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{t.openSendTestBtn}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
