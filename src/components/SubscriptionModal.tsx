import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  PhoneCall,
  Send,
  ShieldAlert,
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
  redeemActivationKey,
  refreshShopAccount,
  signOutUser,
  submitSubscriptionRequest,
  updateShopProfile,
} from '../utils/firebase';
import type { Translations } from '../utils/i18n';
import { BLUEPRINT_LIMITS, normalizeActivationCode } from '../utils/validation';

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
  const [activeTab, setActiveTab] = useState<'request' | 'key'>('request');
  const [ownerName, setOwnerName] = useState(shop.ownerName || shop.displayName);
  const [shopName, setShopName] = useState(shop.shopName);
  const [phone, setPhone] = useState(shop.phone);
  const [address, setAddress] = useState(shop.address);
  const [planRequested, setPlanRequested] = useState<PaidPlanOption>('monthly');
  const [paymentNote, setPaymentNote] = useState('');
  const [keyInput, setKeyInput] = useState('');

  const [myRequests, setMyRequests] = useState<SubscriptionRequest[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);
  const [submittingReq, setSubmittingReq] = useState(false);
  const [activatingKey, setActivatingKey] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    fetchMySubscriptionRequests(shop.uid)
      .then(setMyRequests)
      .catch(() => {
        // Handled quietly if initial list fails
      });
  }, [shop.uid]);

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
      const created = await submitSubscriptionRequest({
        shop,
        ownerName,
        shopName,
        phone,
        address,
        planRequested,
        paymentMethodNote: paymentNote,
      });
      setMyRequests((prev) => [created, ...prev]);
      setPaymentNote('');
      setFeedback({ type: 'success', text: t.subRequestSentSuccess });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Unable to submit request. Please try again.',
      });
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleRedeemKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setActivatingKey(true);
    setFeedback(null);
    try {
      const updated = await redeemActivationKey(shop, keyInput);
      onShopUpdated(updated);
      setKeyInput('');
      setFeedback({ type: 'success', text: t.subKeySuccess });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      const text =
        code === 'KEY_NOT_FOUND'
          ? t.subKeyNotFound
          : code === 'KEY_ALREADY_USED'
          ? t.subKeyUsed
          : t.subKeyInvalid;
      setFeedback({ type: 'error', text });
    } finally {
      setActivatingKey(false);
    }
  };

  const planCards: { id: PaidPlanOption; title: string; price: number }[] = [
    { id: 'monthly', title: t.subPlanMonthly, price: config.monthlyPriceInr },
    { id: 'quarterly', title: t.subPlanQuarterly, price: config.quarterlyPriceInr },
    { id: 'yearly', title: t.subPlanYearly, price: config.yearlyPriceInr },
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
      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {feedback && (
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

        {/* Mode Switch Tabs */}
        {!isSuspended && (
          <>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('request')}
                className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                  activeTab === 'request'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Send className="h-3.5 w-3.5" />
                <span>{t.subTabRequest}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('key')}
                className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                  activeTab === 'key'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{t.subTabKey}</span>
              </button>
            </div>

            {activeTab === 'request' ? (
              <form onSubmit={handleSubmitRequest} className="space-y-4">
                {/* Admin Contact / UPI Info */}
                {(config.adminContactPhone ||
                  config.upiId ||
                  config.supportNote) && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 text-xs text-slate-700 space-y-1">
                    {config.supportNote && <p>{config.supportNote}</p>}
                    <div className="flex flex-wrap items-center gap-4 pt-1 font-mono-tabular text-slate-900 font-semibold">
                      {config.adminContactPhone && (
                        <span className="flex items-center gap-1">
                          <PhoneCall className="h-3.5 w-3.5 text-blue-700" />
                          {config.adminContactPhone}
                        </span>
                      )}
                      {config.upiId && <span>UPI: {config.upiId}</span>}
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {t.subSelectPlanLabel}
                  </label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {planCards.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPlanRequested(p.id)}
                        className={`rounded-lg border p-3 text-left transition-colors ${
                          planRequested === p.id
                            ? 'border-blue-600 bg-blue-50 text-blue-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-semibold">{p.title}</div>
                        <div className="mt-1 font-mono-tabular text-sm font-bold text-slate-900">
                          ₹{p.price}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    {t.subPaymentNoteLabel}
                  </label>
                  <input
                    type="text"
                    value={paymentNote}
                    maxLength={BLUEPRINT_LIMITS.paymentNoteMax}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    placeholder={t.subPaymentNotePlaceholder}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingReq}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{t.subSubmitRequestBtn}</span>
                </button>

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
            ) : (
              <form onSubmit={handleRedeemKey} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {t.subKeyInputLabel}
                  </label>
                  <input
                    type="text"
                    value={keyInput}
                    maxLength={BLUEPRINT_LIMITS.codeMax}
                    onChange={(e) =>
                      setKeyInput(normalizeActivationCode(e.target.value))
                    }
                    placeholder={t.subKeyInputPlaceholder}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono-tabular text-sm font-bold tracking-wider text-slate-900 uppercase focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={activatingKey || keyInput.trim().length < 4}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{t.subActivateKeyBtn}</span>
                </button>
              </form>
            )}
          </>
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
