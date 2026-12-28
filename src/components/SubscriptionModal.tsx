import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  BellRing,
  Check,
  Clock,
  Copy,
  LogOut,
  MessageCircle,
  Monitor,
  PhoneCall,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  AppConfig,
  EffectiveAccessState,
  PaidPlanOption,
  ShopAccount,
  SubscriptionRequest,
} from '../types/print';
import {
  fetchMySubscriptionRequests,
  refreshShopAccount,
  signOutUser,
  submitSubscriptionRequest,
  updateShopProfile,
} from '../utils/firebase';
import { normalizeWhatsappNumber } from '../utils/deskTransfer';
import type { Translations } from '../utils/i18n';
import {
  BLUEPRINT_LIMITS,
  buildSafeUpiPaymentUri,
  clampStr,
  isValidUpiId,
} from '../utils/validation';

interface SubscriptionModalProps {
  shop: ShopAccount;
  access: EffectiveAccessState;
  config: AppConfig;
  lockedMode: boolean; // True when 3-day trial expired or account suspended
  t: Translations;
  onShopUpdated: (shop: ShopAccount) => void;
  onClose?: () => void;
}

function formatDurationMs(ms: number): string {
  if (ms <= 0) return '0h';
  const totalHours = Math.floor(ms / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return days > 0 ? `${days}d ${hours}h` : `${Math.max(1, hours)}h`;
}

export const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
  shop,
  access,
  config,
  lockedMode,
  t,
  onShopUpdated,
  onClose,
}) => {
  const [ownerName, setOwnerName] = useState(shop.ownerName || shop.displayName);
  const [shopName, setShopName] = useState(shop.shopName);
  const [phone, setPhone] = useState(shop.phone);
  const [address, setAddress] = useState(shop.address);
  const [planRequested, setPlanRequested] = useState<PaidPlanOption>('monthly');
  const [pcCount, setPcCount] = useState<number>(
    Math.min(4, Math.max(1, shop.maxDevices || 1))
  );
  const [utrRef, setUtrRef] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [upiQrDataUrl, setUpiQrDataUrl] = useState('');
  const [upiCopied, setUpiCopied] = useState(false);

  const [myRequests, setMyRequests] = useState<SubscriptionRequest[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);
  const [submittingReq, setSubmittingReq] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [lastSubmittedAlert, setLastSubmittedAlert] = useState<{
    url: string;
    summary: string;
  } | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchMySubscriptionRequests(shop.uid)
      .then(setMyRequests)
      .catch(() => {
        // Handled quietly if initial list fails
      });
  }, [shop.uid]);

  const addonMonthly = config.addonMonthlyPriceInr ?? 29;
  const extraPcs = Math.max(0, pcCount - 1);
  const monthlyBase = config.monthlyPriceInr || 199;
  const quarterlyBase = config.quarterlyPriceInr || 499;

  const selectedPlanBasePrice =
    planRequested === 'quarterly' ? quarterlyBase : monthlyBase;

  const extraPcUnitPrice =
    planRequested === 'quarterly' ? addonMonthly * 3 : addonMonthly;

  const extraPcCost = extraPcs * extraPcUnitPrice;

  const totalPayableInr = selectedPlanBasePrice + extraPcCost;

  const cleanAdminUpi = (config.upiId || '').trim();
  const hasValidUpi = isValidUpiId(cleanAdminUpi);

  const safeUpiUri = useMemo(() => {
    if (!hasValidUpi) return null;
    const noteLabel = `${shopName || shop.shopName || 'Shop'} ${planRequested} ${pcCount}PC`;
    return buildSafeUpiPaymentUri({
      upiId: cleanAdminUpi,
      payeeName: 'PrintPrep Studio',
      amountInr: totalPayableInr,
      note: noteLabel,
    });
  }, [hasValidUpi, cleanAdminUpi, shopName, shop.shopName, planRequested, pcCount, totalPayableInr]);

  useEffect(() => {
    let cancelled = false;
    if (!safeUpiUri) {
      setUpiQrDataUrl('');
      return;
    }
    QRCode.toDataURL(safeUpiUri, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setUpiQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setUpiQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [safeUpiUri]);

  const handleCopyUpi = async () => {
    if (!hasValidUpi) return;
    try {
      await navigator.clipboard.writeText(cleanAdminUpi);
      setUpiCopied(true);
      window.setTimeout(() => setUpiCopied(false), 1800);
    } catch {
      // Clipboard blocked fallback ignored cleanly
    }
  };

  const adminWaNumber = normalizeWhatsappNumber(config.adminContactPhone);
  const adminApproveUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?admin=1` : '';

  const buildWhatsappAlertUrl = (params: {
    plan: PaidPlanOption;
    pcs: number;
    amount: number;
    utr: string;
    extraNote?: string;
    owner?: string;
    shopTitle?: string;
    shopPhone?: string;
  }) => {
    if (!adminWaNumber) return '';
    const planText =
      params.plan === 'quarterly' ? 'Quarterly' : 'Monthly';
    const lines = [
      'New Renewal Request!',
      `Shop: ${params.shopTitle || shop.shopName || shop.displayName}`,
      `Owner: ${params.owner || shop.ownerName || shop.displayName}${
        params.shopPhone ? ` (${params.shopPhone})` : ''
      }`,
      `Email: ${shop.email}`,
      `Plan: ${planText} (${params.pcs} PC${params.pcs > 1 ? 's' : ''})`,
      `Amount: Rs.${params.amount}`,
      params.utr ? `UTR / Ref: ${params.utr}` : 'Payment screenshot / confirmation attached.',
      params.extraNote ? `Note: ${params.extraNote}` : '',
      adminApproveUrl ? `\nApprove Here:\n${adminApproveUrl}` : '',
    ].filter(Boolean);
    return `https://wa.me/${adminWaNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  const whatsappScreenshotUrl = useMemo(
    () =>
      buildWhatsappAlertUrl({
        plan: planRequested,
        pcs: pcCount,
        amount: totalPayableInr,
        utr: utrRef.trim(),
        extraNote: paymentNote.trim(),
        owner: ownerName.trim(),
        shopTitle: shopName.trim(),
        shopPhone: phone.trim(),
      }),
    [adminWaNumber, planRequested, pcCount, totalPayableInr, utrRef, paymentNote, ownerName, shopName, phone, shop.shopName, shop.ownerName, shop.displayName, shop.email, adminApproveUrl]
  );

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    setFeedback(null);
    try {
      await updateShopProfile(shop.uid, {
        ownerName,
        shopName,
        phone,
        address,
        displayName: ownerName || shop.displayName,
        profileCompleted: Boolean(
          ownerName.trim() && shopName.trim() && phone.trim() && address.trim()
        ),
      });
      const latest = await refreshShopAccount(shop.uid);
      if (latest) onShopUpdated(latest);
      setFeedback({ type: 'success', text: t.subProfileSaved });
    } catch {
      setFeedback({ type: 'error', text: 'Could not save profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReq(true);
    setFeedback(null);
    try {
      if (
        ownerName !== shop.ownerName ||
        shopName !== shop.shopName ||
        phone !== shop.phone ||
        address !== shop.address
      ) {
        await updateShopProfile(shop.uid, {
          ownerName,
          shopName,
          phone,
          address,
          displayName: ownerName || shop.displayName,
          profileCompleted: Boolean(
            ownerName.trim() && shopName.trim() && phone.trim() && address.trim()
          ),
        });
      }
      const cleanUtr = utrRef.replace(/[^a-zA-Z0-9]/g, '').slice(0, 32);
      const composedNote = clampStr(
        [
          `${pcCount} PC${pcCount > 1 ? 's' : ''}`,
          `Rs.${totalPayableInr}`,
          cleanUtr ? `UTR:${cleanUtr}` : '',
          paymentNote.trim(),
        ]
          .filter(Boolean)
          .join(' | '),
        BLUEPRINT_LIMITS.paymentNoteMax
      );
      const created = await submitSubscriptionRequest({
        shop,
        ownerName,
        shopName,
        phone,
        address,
        planRequested,
        paymentMethodNote: composedNote,
      });
      const alertUrl = buildWhatsappAlertUrl({
        plan: planRequested,
        pcs: pcCount,
        amount: totalPayableInr,
        utr: cleanUtr,
        extraNote: paymentNote.trim(),
        owner: ownerName.trim(),
        shopTitle: shopName.trim(),
        shopPhone: phone.trim(),
      });
      setMyRequests((prev) => [created, ...prev]);
      if (alertUrl) {
        setLastSubmittedAlert({
          url: alertUrl,
          summary: `${planRequested.toUpperCase()} · ${pcCount} PC${pcCount > 1 ? 's' : ''} · ₹${totalPayableInr}${cleanUtr ? ` · UTR: ${cleanUtr}` : ''}`,
        });
      }
      setPaymentNote('');
      setUtrRef('');
      setFeedback({ type: 'success', text: t.subRequestSentSuccess });
      bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Unable to submit request. Please try again.',
      });
    } finally {
      setSubmittingReq(false);
    }
  };

  const planCards: {
    id: PaidPlanOption;
    title: string;
    price: number;
    addonNote: string;
  }[] = [
    {
      id: 'monthly',
      title: t.subPlanMonthly,
      price: monthlyBase,
      addonNote: `+₹${addonMonthly} / extra PC`,
    },
    {
      id: 'quarterly',
      title: t.subPlanQuarterly,
      price: quarterlyBase,
      addonNote: `+₹${addonMonthly * 3} / extra PC`,
    },
  ];

  const isSuspended = access.state === 'suspended';

  const cardContent = (
    <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              isSuspended
                ? 'bg-red-50 text-red-700'
                : access.state === 'expired'
                ? 'bg-amber-50 text-amber-700'
                : 'bg-blue-50 text-blue-700'
            }`}
          >
            {isSuspended || access.state === 'expired' ? (
              <ShieldAlert className="h-5 w-5" />
            ) : (
              <Clock className="h-5 w-5" />
            )}
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {isSuspended
                ? t.authSuspendedTitle
                : access.state === 'expired'
                ? t.authTrialExpiredTitle
                : t.subModalTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {isSuspended
                ? t.authSuspendedSubtitle
                : access.state === 'expired'
                ? t.authTrialExpiredSubtitle
                : access.state === 'active'
                ? `${t.authActiveUntil}: ${new Date(
                    access.activeEndsAtMs
                  ).toLocaleDateString()}`
                : `${t.authTrialLeft}: ${formatDurationMs(access.remainingMs)} · ${
                    shop.email
                  }`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {lockedMode && (
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t.authSignOutBtn}</span>
            </button>
          )}
          {!lockedMode && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label={t.guideClose}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div ref={bodyScrollRef} className="flex-1 overflow-y-auto p-6 space-y-5">
        {lastSubmittedAlert && (
          <div className="card-3d rounded-2xl border-emerald-300 border-b-emerald-600 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
                  <BellRing className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-emerald-950">
                    {t.subAlertBoxTitle}
                  </h3>
                  <p className="mt-0.5 text-[11px] font-semibold text-emerald-800">
                    {lastSubmittedAlert.summary}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {t.subAlertBoxDesc}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLastSubmittedAlert(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-700"
                aria-label={t.subAlertDismissBtn}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <a
              href={lastSubmittedAlert.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-3d btn-3d-emerald flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-extrabold"
            >
              <MessageCircle className="h-4 w-4" />
              <span>{t.subAlertWhatsappBtn}</span>
            </a>
          </div>
        )}

        {feedback && !lastSubmittedAlert && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
              feedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Shop Identity Grid */}
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {t.subOwnerNameLabel}
              </label>
              <input
                type="text"
                value={ownerName}
                maxLength={BLUEPRINT_LIMITS.ownerNameMax}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {t.subPhoneLabel}
              </label>
              <input
                type="tel"
                value={phone}
                maxLength={BLUEPRINT_LIMITS.phoneMax}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1.4fr_auto] items-end">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {t.subShopNameLabel}
              </label>
              <input
                type="text"
                value={shopName}
                maxLength={BLUEPRINT_LIMITS.shopNameMax}
                onChange={(e) => setShopName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {t.subAddressLabel}
              </label>
              <input
                type="text"
                value={address}
                maxLength={BLUEPRINT_LIMITS.addressMax}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveProfile}
              disabled={savingProfile}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              {t.subSaveProfileBtn}
            </button>
          </div>
        </div>

        {/* Direct Renewal Form (UPI QR + UTR + WhatsApp Alert) */}
        {!isSuspended && (
          <form onSubmit={handleSubmitRequest} className="space-y-4">
                {/* Admin Contact / Support Note */}
                {(config.adminContactPhone || config.supportNote) && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 text-xs text-slate-700 space-y-1">
                    {config.supportNote && <p>{config.supportNote}</p>}
                    {config.adminContactPhone && (
                      <div className="flex items-center gap-1.5 pt-0.5 font-mono-tabular font-semibold text-slate-900">
                        <PhoneCall className="h-3.5 w-3.5 text-blue-700" />
                        <span>{config.adminContactPhone}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Plan Picker */}
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {t.subSelectPlanLabel}
                  </label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {planCards.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPlanRequested(p.id)}
                        className={`card-3d rounded-xl p-3 text-left transition-all ${
                          planRequested === p.id
                            ? 'border-blue-500 border-b-blue-700 bg-blue-50 text-blue-950'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-semibold">{p.title}</div>
                        <div className="mt-1 flex items-baseline justify-between gap-2">
                          <span className="font-mono-tabular text-sm font-extrabold text-slate-900">
                            ₹{p.price}
                          </span>
                          <span className="font-mono-tabular text-[10px] font-semibold text-indigo-700">
                            {p.addonNote}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* PC Count Selector */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Monitor className="h-3.5 w-3.5 text-indigo-600" />
                    <span>{t.subPcCountLabel}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setPcCount(count)}
                        className={`btn-3d rounded-lg px-2.5 py-1 text-xs font-bold ${
                          pcCount === count
                            ? 'btn-3d-blue'
                            : 'btn-3d-white text-slate-700'
                        }`}
                      >
                        {count} PC
                      </button>
                    ))}
                  </div>
                </div>

                {/* Secure Local Dynamic UPI QR Box */}
                {hasValidUpi ? (
                  <div className="card-3d rounded-2xl border-emerald-200 border-b-emerald-500 bg-gradient-to-br from-emerald-50/70 via-white to-blue-50/60 p-4">
                    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                      <div className="shrink-0 rounded-2xl border-2 border-slate-200 bg-white p-2.5 shadow-sm">
                        {upiQrDataUrl ? (
                          <img
                            src={upiQrDataUrl}
                            alt="UPI Payment QR Code"
                            className="h-40 w-40 object-contain"
                          />
                        ) : (
                          <div className="flex h-40 w-40 items-center justify-center text-xs font-medium text-slate-400">
                            QR...
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                            {t.subTotalLabel}
                          </div>
                          <div className="font-mono-tabular text-2xl font-black text-slate-900">
                            ₹{totalPayableInr.toLocaleString('en-IN')}
                          </div>
                          <div className="text-[11px] font-medium text-slate-600">
                            {planRequested === 'quarterly'
                              ? t.subPlanQuarterly
                              : t.subPlanMonthly}{' '}
                            · {pcCount} PC{pcCount > 1 ? 's' : ''}
                            {extraPcCost > 0
                              ? ` (₹${selectedPlanBasePrice} + ${extraPcs}×₹${extraPcUnitPrice})`
                              : ''}
                          </div>
                        </div>

                        <div className="text-xs font-bold text-slate-900">
                          {t.subUpiScanTitle}
                        </div>

                        <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900">
                            {cleanAdminUpi}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyUpi()}
                            className="btn-3d btn-3d-white inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-blue-700"
                          >
                            {upiCopied ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            <span>{upiCopied ? t.subUpiCopiedBtn : t.subUpiCopyBtn}</span>
                          </button>
                        </div>

                        <p className="text-[11px] leading-relaxed text-slate-600">
                          {t.subUpiScanHint}
                        </p>

                        <div className="flex items-start gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/90 p-2 text-left text-[11px] font-medium text-emerald-900">
                          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                          <span>{t.subUpiVerifyHint}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                    {t.subNoUpiConfigured}
                  </div>
                )}

                {/* UTR + Optional Note */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      {t.subUtrLabel}
                    </label>
                    <input
                      type="text"
                      value={utrRef}
                      maxLength={32}
                      onChange={(e) =>
                        setUtrRef(e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 32))
                      }
                      placeholder={t.subUtrPlaceholder}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-xs font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                    <p className="mt-1 text-[10px] text-slate-500">{t.subUtrHelper}</p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      {t.subPaymentNoteLabel}
                    </label>
                    <input
                      type="text"
                      value={paymentNote}
                      maxLength={120}
                      onChange={(e) => setPaymentNote(e.target.value)}
                      placeholder={t.subPaymentNotePlaceholder}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="submit"
                    disabled={submittingReq}
                    className="btn-3d btn-3d-blue flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{t.subSubmitRequestBtn}</span>
                  </button>

                  {whatsappScreenshotUrl && (
                    <a
                      href={whatsappScreenshotUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-3d btn-3d-emerald inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold whitespace-nowrap"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>{t.subWhatsappScreenshotBtn}</span>
                    </a>
                  )}
                </div>

                {myRequests.length > 0 && (
                  <div className="border-t border-slate-200 pt-3">
                    <div className="mb-2 text-xs font-semibold text-slate-700">
                      {t.subRecentRequestsLabel}
                    </div>
                    <div className="space-y-1.5">
                      {myRequests.slice(0, 4).map((r) => (
                        <div
                          key={r.requestId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-slate-800">
                            {r.planRequested.toUpperCase()}
                            {r.paymentMethodNote ? ` · ${r.paymentMethodNote}` : ''}
                          </span>
                          <span
                            className={`font-semibold uppercase ${
                              r.status === 'approved'
                                ? 'text-emerald-700'
                                : r.status === 'rejected'
                                ? 'text-red-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {r.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </form>
        )}
      </div>
    </div>
  );

  if (lockedMode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F6F8] p-4">
        {cardContent}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]">
      {cardContent}
    </div>
  );
};
