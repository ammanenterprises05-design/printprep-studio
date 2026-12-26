import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Link2,
  MapPin,
  Phone,
  RefreshCw,
  Send,
  Store,
  User,
  Users,
} from 'lucide-react';
import type {
  AppConfig,
  DistributorAccount,
  Lang,
  PaidPlanOption,
  ShopAccount,
  SubscriptionRequest,
} from '../types/print';
import {
  distributorListMyRequests,
  distributorListMyShops,
  distributorSubmitActivationRequest,
  TRIAL_DURATION_DAYS,
} from '../utils/firebase';
import { BLUEPRINT_LIMITS } from '../utils/validation';

interface DistributorPanelProps {
  distributor: DistributorAccount;
  config: AppConfig;
  lang: Lang;
  onBackToStudio?: () => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const DistributorPanel: React.FC<DistributorPanelProps> = ({
  distributor,
  config,
  lang,
  onBackToStudio,
}) => {
  const [loading, setLoading] = useState(true);
  const [shops, setShops] = useState<ShopAccount[]>([]);
  const [requests, setRequests] = useState<SubscriptionRequest[]>([]);
  const [copied, setCopied] = useState(false);
  const [reqModalShop, setReqModalShop] = useState<ShopAccount | null>(null);
  const [reqPlan, setReqPlan] = useState<PaidPlanOption>('monthly');
  const [reqNote, setReqNote] = useState('');
  const [reqSaving, setReqSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refLink = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/?ref=${distributor.code}`;
  }, [distributor.code]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [s, r] = await Promise.all([
        distributorListMyShops(distributor.code),
        distributorListMyRequests(distributor.code),
      ]);
      setShops(s);
      setRequests(r);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load distributor data.'
      );
    } finally {
      setLoading(false);
    }
  }, [distributor.code]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const now = Date.now();
  const stats = useMemo(() => {
    let active = 0;
    let trial = 0;
    let expired = 0;
    for (const s of shops) {
      const trialEnd = s.createdAtMs + TRIAL_DURATION_DAYS * DAY_MS;
      if (s.status === 'active' && s.subscriptionExpiresAtMs > now) {
        active += 1;
      } else if (s.status === 'trial' && now < trialEnd) {
        trial += 1;
      } else {
        expired += 1;
      }
    }
    const pendingReqs = requests.filter((r) => r.status === 'pending').length;
    const estMonthlyCommission =
      distributor.commissionPct > 0
        ? Math.round(
            (active * config.monthlyPriceInr * distributor.commissionPct) / 100
          )
        : Math.max(0, active * (config.monthlyPriceInr - distributor.wholesaleMonthlyInr));
    return { active, trial, expired, pendingReqs, estMonthlyCommission };
  }, [shops, requests, distributor, config.monthlyPriceInr, now]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(refLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked fallback ignored
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqModalShop) return;
    setReqSaving(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await distributorSubmitActivationRequest({
        distributor,
        shop: reqModalShop,
        planRequested: reqPlan,
        paymentMethodNote: reqNote,
      });
      setReqModalShop(null);
      setReqNote('');
      setFeedback(
        lang === 'ta'
          ? 'அட்மின் ஒப்புதலுக்கு ஆக்டிவேஷன் கோரிக்கை அனுப்பப்பட்டது.'
          : 'Activation request sent to Super Admin for approval.'
      );
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to submit activation request.'
      );
    } finally {
      setReqSaving(false);
    }
  };

  const pendingShopUids = useMemo(() => {
    const set = new Set<string>();
    for (const r of requests) {
      if (r.status === 'pending') set.add(r.shopUid);
    }
    return set;
  }, [requests]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-indigo-200 bg-white p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Users className="h-5 w-5 text-indigo-700" />
            <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
              {lang === 'ta' ? 'டிஸ்ட்ரிபியூட்டர் டேஷ்போர்டு' : 'Distributor Dashboard'}
            </h1>
            <span className="rounded-md bg-indigo-100 px-2 py-0.5 font-mono text-xs font-bold text-indigo-800">
              {distributor.code}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {distributor.name} · {distributor.email} ·{' '}
            {lang === 'ta' ? 'கமிஷன்' : 'Commission'}:{' '}
            <strong>{distributor.commissionPct}%</strong>
            {distributor.wholesaleMonthlyInr > 0
              ? ` · Wholesale ₹${distributor.wholesaleMonthlyInr}/mo`
              : ''}
            {distributor.wholesaleQuarterlyInr > 0
              ? ` · ₹${distributor.wholesaleQuarterlyInr}/qtr`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{lang === 'ta' ? 'புதுப்பி' : 'Refresh'}</span>
          </button>
          {onBackToStudio && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              {lang === 'ta' ? 'ஸ்டுடியோவுக்கு திரும்பு' : 'Back to Studio'}
            </button>
          )}
        </div>
      </div>

      {/* Shareable Referral Link Box */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3.5">
        <div className="min-w-[220px] flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-900">
            {lang === 'ta'
              ? 'உங்கள் ஷாப் பதிவு இணைப்பு (Referral Link)'
              : 'Your Shop Signup Referral Link'}
          </p>
          <div className="mt-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-indigo-800">
            <Link2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{refLink}</span>
          </div>
          <p className="mt-1 text-[11px] text-indigo-700/90">
            {lang === 'ta'
              ? `இந்த லிங்க் வழியாக அல்லது "${distributor.code}" கோடு மூலம் இணையும் கடைகள் தானாகவே உங்கள் கீழ் சேர்க்கப்படும்.`
              : `Shops signing up with this link or code "${distributor.code}" are tagged automatically under you.`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? (lang === 'ta' ? 'காப்பி ஆனது!' : 'Copied!') : (lang === 'ta' ? 'லிங்க் காப்பி' : 'Copy Link')}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          [lang === 'ta' ? 'மொத்த கடைகள்' : 'My Shops', shops.length, 'text-slate-900'],
          [lang === 'ta' ? 'ஆக்டிவ்' : 'Active', stats.active, 'text-emerald-700'],
          [lang === 'ta' ? 'டிரையல்' : 'Trial', stats.trial, 'text-amber-700'],
          [lang === 'ta' ? 'காலாவதி' : 'Expired', stats.expired, 'text-rose-700'],
          [
            lang === 'ta' ? 'மதிப்பீட்டு மார்ஜின்/மாதம்' : 'Est. Monthly Margin',
            `₹${stats.estMonthlyCommission.toLocaleString('en-IN')}`,
            'text-indigo-700',
          ],
        ].map(([label, val, colorCls]) => (
          <div
            key={String(label)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3.5"
          >
            <div className="truncate text-[11px] font-medium text-slate-500">
              {label}
            </div>
            <div className={`mt-1 font-mono-tabular text-lg font-bold ${colorCls}`}>
              {val}
            </div>
          </div>
        ))}
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      {/* My Tagged Shops */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
            <Store className="h-3.5 w-3.5 text-indigo-700" />
            <span>
              {lang === 'ta' ? 'உங்கள் கடைகள்' : 'Tagged Shops'} ({shops.length})
            </span>
          </h2>
          <span className="text-[11px] text-slate-500">
            {lang === 'ta'
              ? 'ஆக்டிவேஷன் கோரிக்கை மட்டும் அனுப்பலாம்; அட்மின் ஒப்புதல் அளிப்பார்.'
              : 'Submit activation requests; Super Admin approves & activates.'}
          </span>
        </div>

        <div className="p-4 space-y-2.5">
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-500">Loading...</p>
          ) : shops.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              {lang === 'ta'
                ? 'இன்னும் எந்தக் கடையும் உங்கள் ரெஃபரல் கோடு மூலம் இணையவில்லை.'
                : 'No shops have signed up with your referral link yet.'}
            </p>
          ) : (
            shops.map((s) => {
              const trialEnd = s.createdAtMs + TRIAL_DURATION_DAYS * DAY_MS;
              const isActive =
                s.status === 'active' && s.subscriptionExpiresAtMs > now;
              const isTrial = s.status === 'trial' && now < trialEnd;
              const hasPending = pendingShopUids.has(s.uid);
              return (
                <div
                  key={s.uid}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5"
                >
                  <div className="min-w-[240px] flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900">
                      <span>{s.shopName || 'Unnamed Shop'}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : isTrial
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {isActive
                          ? 'Active'
                          : isTrial
                          ? 'Trial'
                          : s.status === 'suspended'
                          ? 'Suspended'
                          : 'Expired'}
                      </span>
                      {hasPending && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                          <Clock className="h-2.5 w-2.5" />
                          Pending Request
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3 w-3 text-slate-400" />
                        {s.ownerName || s.displayName || '—'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-tabular">
                        <Phone className="h-3 w-3 text-slate-400" />
                        {s.phone || '—'}
                      </span>
                      {s.address && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-slate-400" />
                          {s.address}
                        </span>
                      )}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-slate-500">
                      Plan: <strong>{s.planName}</strong> ·{' '}
                      {isActive
                        ? `Expires ${new Date(s.subscriptionExpiresAtMs).toLocaleDateString()}`
                        : `Trial ends ${new Date(trialEnd).toLocaleDateString()}`}{' '}
                      · Last updated {new Date(s.updatedAtMs).toLocaleDateString()}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setReqModalShop(s);
                      setReqPlan('monthly');
                      setReqNote('');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>
                      {lang === 'ta' ? 'ஆக்டிவேஷன் கோரிக்கை' : 'Request Activation'}
                    </span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* My Submitted Requests */}
      {requests.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              {lang === 'ta' ? 'ஆக்டிவேஷன் கோரிக்கைகள்' : 'Activation Requests'} ({requests.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {requests.slice(0, 25).map((r) => (
              <div
                key={r.requestId}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
              >
                <div>
                  <span className="font-bold text-slate-900">{r.shopName}</span>{' '}
                  <span className="text-slate-500 uppercase">· {r.planRequested}</span>
                  {r.paymentMethodNote && (
                    <span className="text-slate-500"> · {r.paymentMethodNote}</span>
                  )}
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    r.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-800'
                      : r.status === 'rejected'
                      ? 'bg-red-100 text-red-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {r.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Activation Request Modal */}
      {reqModalShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSubmitRequest}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {lang === 'ta'
                  ? 'ஆக்டிவேஷன் கோரிக்கை அனுப்பு'
                  : 'Submit Activation Request'}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                {reqModalShop.shopName} ({reqModalShop.email})
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {lang === 'ta' ? 'பிளான் தேர்வு' : 'Select Plan'}
              </label>
              <select
                value={reqPlan}
                onChange={(e) => setReqPlan(e.target.value as PaidPlanOption)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
              >
                <option value="monthly">
                  Monthly (₹{config.monthlyPriceInr}
                  {distributor.wholesaleMonthlyInr > 0
                    ? ` · Wholesale ₹${distributor.wholesaleMonthlyInr}`
                    : ''}
                  )
                </option>
                <option value="quarterly">
                  Quarterly (₹{config.quarterlyPriceInr}
                  {distributor.wholesaleQuarterlyInr > 0
                    ? ` · Wholesale ₹${distributor.wholesaleQuarterlyInr}`
                    : ''}
                  )
                </option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {lang === 'ta'
                  ? 'பேமெண்ட் / குறிப்பு (UTR, Cash, GPay)'
                  : 'Payment / Reference Note'}
              </label>
              <input
                type="text"
                value={reqNote}
                maxLength={BLUEPRINT_LIMITS.paymentNoteMax}
                onChange={(e) => setReqNote(e.target.value)}
                placeholder="e.g. GPay UTR 4321... received by distributor"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReqModalShop(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {lang === 'ta' ? 'ரத்து' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={reqSaving}
                className="rounded-lg bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
              >
                {reqSaving
                  ? '...'
                  : lang === 'ta'
                  ? 'அட்மினுக்கு அனுப்பு'
                  : 'Send to Admin'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
