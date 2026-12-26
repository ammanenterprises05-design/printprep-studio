import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  IndianRupee,
  Link2,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Store,
  User,
  Users,
  X,
} from 'lucide-react';
import type {
  AppConfig,
  DistributorInvite,
  PlanName,
  PrintEarningEntry,
  ShopAccount,
  ShopPrintRates,
  SubscriptionRequest,
} from '../types/print';
import {
  adminApproveRequest,
  adminListDistributors,
  adminListEarningsByMonth,
  adminListRequests,
  adminListShopRates,
  adminListShops,
  adminRejectRequest,
  adminResetShopSessions,
  adminSaveAppConfig,
  adminSaveDistributor,
  adminSetDistributorStatus,
  adminUpdateShopMaxDevices,
  adminUpdateShopSubscription,
  DEFAULT_SHOP_RATES,
  getLocalDayKey,
  getLocalMonthKey,
  TRIAL_DURATION_DAYS,
} from '../utils/firebase';
import type { Translations } from '../utils/i18n';
import {
  BLUEPRINT_LIMITS,
  clampInt,
  isValidUpiId,
  normalizeDistributorCode,
} from '../utils/validation';

interface AdminPanelProps {
  initialConfig: AppConfig;
  t: Translations;
  onConfigUpdated: (config: AppConfig) => void;
  onBackToStudio: () => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const AdminPanel: React.FC<AdminPanelProps> = ({
  initialConfig,
  t,
  onConfigUpdated,
  onBackToStudio,
}) => {
  const [tab, setTab] = useState<
    'requests' | 'shops' | 'distributors' | 'earnings' | 'settings'
  >('requests');
  const [loading, setLoading] = useState(true);
  const [shops, setShops] = useState<ShopAccount[]>([]);
  const [requests, setRequests] = useState<SubscriptionRequest[]>([]);
  const [distributors, setDistributors] = useState<DistributorInvite[]>([]);
  const [shopRatesList, setShopRatesList] = useState<ShopPrintRates[]>([]);
  const [earnings, setEarnings] = useState<PrintEarningEntry[]>([]);
  const [earningsMonth, setEarningsMonth] = useState<string>(() =>
    getLocalMonthKey()
  );
  const [selectedEarningsShopUid, setSelectedEarningsShopUid] = useState<
    string | null
  >(null);
  const [config, setConfig] = useState<AppConfig>(initialConfig);
  const [shopSearch, setShopSearch] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Distributor form state
  const [editingDist, setEditingDist] = useState<DistributorInvite | null>(null);
  const [distName, setDistName] = useState('');
  const [distEmail, setDistEmail] = useState('');
  const [distPhone, setDistPhone] = useState('');
  const [distCode, setDistCode] = useState('');
  const [distCommissionPct, setDistCommissionPct] = useState(20);
  const [distWholesaleMonthly, setDistWholesaleMonthly] = useState(
    initialConfig.monthlyPriceInr || 199
  );
  const [distWholesaleQuarterly, setDistWholesaleQuarterly] = useState(
    initialConfig.quarterlyPriceInr || 499
  );
  const [distSaving, setDistSaving] = useState(false);
  const [distError, setDistError] = useState<string | null>(null);
  const [distCopiedCode, setDistCopiedCode] = useState<string | null>(null);

  const coreLoadedRef = React.useRef(false);

  const loadEarningsOnly = useCallback(async (monthKey: string) => {
    try {
      const earn = await adminListEarningsByMonth(monthKey);
      setEarnings(earn);
    } catch {
      // Preserve previous earnings on transient error
    }
  }, []);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [s, r, dists, rates, earn] = await Promise.all([
        adminListShops(),
        adminListRequests(),
        adminListDistributors(),
        adminListShopRates(),
        adminListEarningsByMonth(earningsMonth),
      ]);
      setShops(s);
      setRequests(r);
      setDistributors(dists);
      setShopRatesList(rates);
      setEarnings(earn);
      coreLoadedRef.current = true;
    } finally {
      setLoading(false);
    }
  }, [earningsMonth]);

  useEffect(() => {
    if (!coreLoadedRef.current) {
      void loadAllData();
    } else {
      void loadEarningsOnly(earningsMonth);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [earningsMonth]);

  const now = Date.now();
  const todayKey = getLocalDayKey();
  const activeCount = shops.filter(
    (s) => s.status === 'active' && s.subscriptionExpiresAtMs > now
  ).length;
  const trialCount = shops.filter(
    (s) =>
      s.status === 'trial' &&
      s.createdAtMs + TRIAL_DURATION_DAYS * DAY_MS > now
  ).length;
  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const totalTodayRevenue = earnings
    .filter((e) => e.dayKey === todayKey)
    .reduce((sum, e) => sum + e.amountInr, 0);
  const totalMonthRevenue = earnings.reduce((sum, e) => sum + e.amountInr, 0);

  const shopStatsByUid = useMemo(() => {
    const map = new Map<
      string,
      {
        todayInr: number;
        todayCount: number;
        monthInr: number;
        monthCount: number;
        lastUsedMs: number;
        lastUsedDayKey: string;
      }
    >();
    for (const e of earnings) {
      const prev = map.get(e.shopUid) ?? {
        todayInr: 0,
        todayCount: 0,
        monthInr: 0,
        monthCount: 0,
        lastUsedMs: 0,
        lastUsedDayKey: '',
      };
      prev.monthInr += e.amountInr;
      prev.monthCount += 1;
      if (e.dayKey === todayKey) {
        prev.todayInr += e.amountInr;
        prev.todayCount += 1;
      }
      if (e.createdAtMs >= prev.lastUsedMs) {
        prev.lastUsedMs = e.createdAtMs;
        prev.lastUsedDayKey = e.dayKey;
      }
      map.set(e.shopUid, prev);
    }
    return map;
  }, [earnings, todayKey]);

  const handleApproveReq = async (
    req: SubscriptionRequest,
    days: number,
    plan: PlanName
  ) => {
    const targetShop = shops.find((s) => s.uid === req.shopUid);
    await adminApproveRequest({
      request: req,
      shop: targetShop,
      durationDays: days,
      planName: plan,
      adminNote: `Approved ${days} days`,
    });
    await loadAllData();
  };

  const handleRejectReq = async (req: SubscriptionRequest) => {
    await adminRejectRequest(req, 'Declined by Admin');
    await loadAllData();
  };

  const handleExtendShop = async (
    shop: ShopAccount,
    days: number,
    planName: PlanName
  ) => {
    const base = Math.max(now, shop.subscriptionExpiresAtMs);
    await adminUpdateShopSubscription(shop.uid, {
      status: 'active',
      planName,
      subscriptionExpiresAtMs: base + days * DAY_MS,
    });
    await loadAllData();
  };

  const handleSetShopStatus = async (
    shop: ShopAccount,
    nextStatus: 'expired' | 'suspended' | 'trial'
  ) => {
    await adminUpdateShopSubscription(shop.uid, {
      status: nextStatus,
      planName: nextStatus === 'trial' ? 'trial-3d' : shop.planName,
      subscriptionExpiresAtMs: nextStatus === 'expired' ? 0 : shop.subscriptionExpiresAtMs,
    });
    await loadAllData();
  };

  const handleAdjustMaxDevices = async (shop: ShopAccount, nextCount: number) => {
    const clamped = Math.max(1, Math.min(20, nextCount));
    if (clamped === (shop.maxDevices || 1)) return;
    await adminUpdateShopMaxDevices(shop.uid, clamped);
    setShops((prev) =>
      prev.map((s) => (s.uid === shop.uid ? { ...s, maxDevices: clamped } : s))
    );
    setStatusMessage(`${shop.shopName || shop.email}: PC limit set to ${clamped}`);
  };

  const handleResetShopSessions = async (shop: ShopAccount) => {
    const cleared = await adminResetShopSessions(shop.uid);
    setStatusMessage(
      `${shop.shopName || shop.email}: Cleared ${cleared} active PC session(s)`
    );
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    const trimmedUpi = (config.upiId || '').trim();
    if (trimmedUpi && !isValidUpiId(trimmedUpi)) {
      setStatusMessage(t.adminInvalidUpiError);
      return;
    }
    const cleanConfig = { ...config, upiId: trimmedUpi };
    await adminSaveAppConfig(cleanConfig);
    setConfig(cleanConfig);
    onConfigUpdated(cleanConfig);
    setStatusMessage(t.adminConfigSaved);
  };

  const resetDistForm = () => {
    setEditingDist(null);
    setDistName('');
    setDistEmail('');
    setDistPhone('');
    setDistCode('');
    setDistCommissionPct(20);
    setDistWholesaleMonthly(config.monthlyPriceInr || 199);
    setDistWholesaleQuarterly(config.quarterlyPriceInr || 499);
    setDistError(null);
  };

  const handleEditDist = (d: DistributorInvite) => {
    setEditingDist(d);
    setDistName(d.name);
    setDistEmail(d.email);
    setDistPhone(d.phone);
    setDistCode(d.code);
    setDistCommissionPct(d.commissionPct);
    setDistWholesaleMonthly(d.wholesaleMonthlyInr);
    setDistWholesaleQuarterly(d.wholesaleQuarterlyInr);
    setDistError(null);
  };

  const handleSaveDist = async (e: React.FormEvent) => {
    e.preventDefault();
    setDistError(null);
    setDistSaving(true);
    try {
      await adminSaveDistributor({
        email: distEmail,
        name: distName,
        phone: distPhone,
        code: editingDist ? editingDist.code : distCode,
        commissionPct: distCommissionPct,
        wholesaleMonthlyInr: distWholesaleMonthly,
        wholesaleQuarterlyInr: distWholesaleQuarterly,
        status: editingDist?.status ?? 'active',
        existing: editingDist,
      });
      resetDistForm();
      await loadAllData();
      setStatusMessage('Distributor saved successfully.');
    } catch (err) {
      setDistError(err instanceof Error ? err.message : 'Unable to save distributor.');
    } finally {
      setDistSaving(false);
    }
  };

  const handleToggleDistStatus = async (d: DistributorInvite) => {
    const next = d.status === 'active' ? 'suspended' : 'active';
    await adminSetDistributorStatus(d, next);
    await loadAllData();
  };

  const handleCopyDistLink = async (code: string) => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    const link = `${origin}/?ref=${code}`;
    try {
      await navigator.clipboard.writeText(link);
      setDistCopiedCode(code);
      setTimeout(() => setDistCopiedCode((prev) => (prev === code ? null : prev)), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const distShopStats = useMemo(() => {
    const map = new Map<
      string,
      { total: number; active: number; trial: number; expired: number; pendingReqs: number }
    >();
    const ts = Date.now();
    for (const s of shops) {
      const code = normalizeDistributorCode(s.distributorCode || '');
      if (!code) continue;
      const cur = map.get(code) ?? {
        total: 0,
        active: 0,
        trial: 0,
        expired: 0,
        pendingReqs: 0,
      };
      cur.total += 1;
      const trialEnd = s.createdAtMs + TRIAL_DURATION_DAYS * DAY_MS;
      if (s.status === 'active' && s.subscriptionExpiresAtMs > ts) {
        cur.active += 1;
      } else if (s.status === 'trial' && ts < trialEnd) {
        cur.trial += 1;
      } else {
        cur.expired += 1;
      }
      map.set(code, cur);
    }
    for (const r of requests) {
      const code = normalizeDistributorCode(r.distributorCode || '');
      if (!code || r.status !== 'pending') continue;
      const cur = map.get(code) ?? {
        total: 0,
        active: 0,
        trial: 0,
        expired: 0,
        pendingReqs: 0,
      };
      cur.pendingReqs += 1;
      map.set(code, cur);
    }
    return map;
  }, [shops, requests]);

  const filteredShops = shops.filter((s) => {
    const q = shopSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.ownerName.toLowerCase().includes(q) ||
      s.shopName.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      s.phone.toLowerCase().includes(q) ||
      s.address.toLowerCase().includes(q) ||
      (s.distributorCode || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.adminTitle}</h1>
          <p className="mt-1 text-xs text-slate-600">{t.adminSubtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAllData()}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.adminRefreshBtn}</span>
          </button>
          <button
            type="button"
            onClick={onBackToStudio}
            className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            {t.authBackToStudioBtn}
          </button>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          [t.adminStatShops, shops.length],
          [t.adminStatActive, activeCount],
          [t.adminStatTrial, trialCount],
          [t.adminStatPending, pendingCount],
          [
            t.adminTotalTodayRevenue,
            `₹${totalTodayRevenue.toLocaleString('en-IN')}`,
          ],
          [
            t.adminTotalMonthRevenue,
            `₹${totalMonthRevenue.toLocaleString('en-IN')}`,
          ],
        ].map(([label, val]) => (
          <div
            key={String(label)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3.5"
          >
            <div className="text-[11px] font-medium text-slate-500 truncate">
              {label}
            </div>
            <div className="mt-1 font-mono-tabular text-lg font-bold text-slate-900">
              {val}
            </div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50 p-2">
          {(
            [
              ['requests', `${t.adminTabRequests} (${pendingCount})`, Store],
              ['shops', `${t.adminTabShops} (${shops.length})`, Store],
              ['distributors', `Distributors (${distributors.length})`, Users],
              ['earnings', t.adminTabEarnings, IndianRupee],
              ['settings', t.adminTabSettings, Settings],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                tab === id
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="p-5">
          {/* TAB 1: Manual Subscription Requests */}
          {tab === 'requests' && (
            <div className="space-y-3">
              {requests.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No manual activation requests yet.
                </p>
              ) : (
                  requests.map((r) => (
                  <div
                    key={r.requestId}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/60 p-4"
                  >
                    <div className="space-y-1.5 min-w-[240px] flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900">
                        <span>{r.shopName || 'Unnamed Shop'}</span>
                        {r.ownerName && (
                          <span className="font-semibold text-blue-800">
                            · {r.ownerName}
                          </span>
                        )}
                        <span className="font-normal text-slate-500">
                          · {r.shopEmail}
                        </span>
                        {r.distributorCode && (
                          <span className="rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                            DIST: {r.distributorCode}
                            {r.submittedByRole === 'distributor' ? ' · Partner Req' : ''}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                        {r.phone && (
                          <span className="inline-flex items-center gap-1 font-mono-tabular font-medium text-slate-800">
                            <Phone className="h-3 w-3 text-slate-400" />
                            {r.phone}
                          </span>
                        )}
                        {r.address && (
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                            {r.address}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600">
                        Plan: <strong className="uppercase">{r.planRequested}</strong>
                        {r.paymentMethodNote ? ` · Note: ${r.paymentMethodNote}` : ''} ·{' '}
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
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleApproveReq(r, 30, 'monthly')}
                        className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        {t.adminApprove30}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleApproveReq(r, 90, 'quarterly')}
                        className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                      >
                        {t.adminApprove90}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleApproveReq(r, 365, 'yearly')}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                      >
                        {t.adminApprove365}
                      </button>
                      {r.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleRejectReq(r)}
                          className="flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>{t.adminRejectBtn}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 2: Registered Shops */}
          {tab === 'shops' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={shopSearch}
                    onChange={(e) => setShopSearch(e.target.value)}
                    placeholder="Search shop name, email, or phone..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-600">
                    Earnings Month:
                  </span>
                  <input
                    type="month"
                    value={earningsMonth}
                    onChange={(e) =>
                      setEarningsMonth(e.target.value || getLocalMonthKey())
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-tabular text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                {filteredShops.map((s) => {
                  const trialEnd = s.createdAtMs + TRIAL_DURATION_DAYS * DAY_MS;
                  const stat = shopStatsByUid.get(s.uid);
                  const todayInr = stat?.todayInr ?? 0;
                  const todayCount = stat?.todayCount ?? 0;
                  const monthInr = stat?.monthInr ?? 0;
                  const monthCount = stat?.monthCount ?? 0;
                  const usedToday = todayCount > 0;
                  const usedThisMonth = monthCount > 0;
                  return (
                    <div
                      key={s.uid}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5"
                    >
                      <div className="space-y-1.5 min-w-[260px] flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900">
                          <span>{s.shopName || 'Unnamed Shop'}</span>
                          <span className="font-normal text-slate-500">
                            · {s.email}
                          </span>
                          {s.distributorCode && (
                            <span className="rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                              DIST: {s.distributorCode}
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              usedToday
                                ? 'bg-emerald-100 text-emerald-800'
                                : usedThisMonth
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {usedToday
                              ? 'Active Today'
                              : usedThisMonth
                              ? `Last: ${stat?.lastUsedDayKey}`
                              : 'Inactive'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-700">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <User className="h-3 w-3 text-slate-400" />
                            {s.ownerName || s.displayName || '—'}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono-tabular font-medium">
                            <Phone className="h-3 w-3 text-slate-400" />
                            {s.phone || '—'}
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                            {s.address || '—'}
                          </span>
                        </div>
                        {/* Inline Live Usage & Earnings Strip */}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-emerald-800">
                            <IndianRupee className="h-3 w-3" />
                            Today: ₹{todayInr.toLocaleString('en-IN')} ({todayCount})
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-blue-800">
                            {earningsMonth}: ₹{monthInr.toLocaleString('en-IN')} ({monthCount})
                          </span>
                          {usedThisMonth && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedEarningsShopUid(s.uid);
                                setTab('earnings');
                              }}
                              className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300"
                            >
                              View Bills →
                            </button>
                          )}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-slate-500">
                          Status: <strong className="uppercase text-slate-700">{s.status}</strong> · Plan:{' '}
                          {s.planName} ·{' '}
                          <strong className="text-indigo-700">
                            {s.maxDevices || 1} PC{(s.maxDevices || 1) > 1 ? 's' : ''}
                          </strong>{' '}
                          ·{' '}
                          {s.status === 'active' && s.subscriptionExpiresAtMs > 0
                            ? `Expires ${new Date(
                                s.subscriptionExpiresAtMs
                              ).toLocaleDateString()}`
                            : `Trial ends ${new Date(trialEnd).toLocaleDateString()}`}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {/* Simultaneous PC Limit Stepper (Add-On Control) */}
                        <div className="inline-flex items-center rounded border border-indigo-200 bg-indigo-50 text-[11px] font-bold text-indigo-800">
                          <button
                            type="button"
                            onClick={() =>
                              void handleAdjustMaxDevices(s, (s.maxDevices || 1) - 1)
                            }
                            className="px-2 py-1 hover:bg-indigo-100"
                            title="Decrease PC limit"
                          >
                            −
                          </button>
                          <span className="px-1.5 font-mono-tabular">
                            {s.maxDevices || 1} PC
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleAdjustMaxDevices(s, (s.maxDevices || 1) + 1)
                            }
                            className="px-2 py-1 hover:bg-indigo-100"
                            title="Add extra PC Add-On slot"
                          >
                            +
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleResetShopSessions(s)}
                          className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                          title="Force logout all active PCs for this shop"
                        >
                          Reset PCs
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExtendShop(s, 30, 'monthly')}
                          className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          +30d
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExtendShop(s, 90, 'quarterly')}
                          className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                        >
                          +90d
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExtendShop(s, 365, 'yearly')}
                          className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                        >
                          +1yr
                        </button>
                        {s.status !== 'suspended' ? (
                          <button
                            type="button"
                            onClick={() => void handleSetShopStatus(s, 'suspended')}
                            className="rounded border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                          >
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleSetShopStatus(s, 'trial')}
                            className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Restore
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2B: Distributors / Resellers */}
          {tab === 'distributors' && (
            <div className="space-y-5">
              <form
                onSubmit={handleSaveDist}
                className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-900">
                    <Plus className="h-3.5 w-3.5" />
                    <span>
                      {editingDist
                        ? `Edit Distributor (${editingDist.code})`
                        : 'Add New Distributor / Reseller'}
                    </span>
                  </h3>
                  {editingDist && (
                    <button
                      type="button"
                      onClick={resetDistForm}
                      className="text-xs font-semibold text-slate-600 hover:underline"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                {distError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                    {distError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      Partner Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={distName}
                      maxLength={BLUEPRINT_LIMITS.ownerNameMax}
                      onChange={(e) => setDistName(e.target.value)}
                      placeholder="e.g. Karthik Agencies"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      Google Email *
                    </label>
                    <input
                      type="email"
                      required
                      disabled={Boolean(editingDist)}
                      value={distEmail}
                      maxLength={BLUEPRINT_LIMITS.emailMax}
                      onChange={(e) => setDistEmail(e.target.value)}
                      placeholder="partner@gmail.com"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      Phone / WhatsApp
                    </label>
                    <input
                      type="tel"
                      value={distPhone}
                      maxLength={BLUEPRINT_LIMITS.phoneMax}
                      onChange={(e) => setDistPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      Unique Code *
                    </label>
                    <input
                      type="text"
                      required
                      disabled={Boolean(editingDist)}
                      value={distCode}
                      maxLength={BLUEPRINT_LIMITS.distributorCodeMax}
                      onChange={(e) =>
                        setDistCode(normalizeDistributorCode(e.target.value))
                      }
                      placeholder="DIST01"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold uppercase text-indigo-800 disabled:bg-slate-100 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-4 items-end">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      Commission (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={BLUEPRINT_LIMITS.commissionPctMax}
                      value={distCommissionPct}
                      onChange={(e) =>
                        setDistCommissionPct(
                          clampInt(e.target.value, 0, BLUEPRINT_LIMITS.commissionPctMax, 20)
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      Wholesale Monthly (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={BLUEPRINT_LIMITS.priceMaxMonthly}
                      value={distWholesaleMonthly}
                      onChange={(e) =>
                        setDistWholesaleMonthly(
                          clampInt(e.target.value, 0, BLUEPRINT_LIMITS.priceMaxMonthly, 0)
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      Wholesale Quarterly (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={BLUEPRINT_LIMITS.priceMaxQuarterly}
                      value={distWholesaleQuarterly}
                      onChange={(e) =>
                        setDistWholesaleQuarterly(
                          clampInt(e.target.value, 0, BLUEPRINT_LIMITS.priceMaxQuarterly, 0)
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-xs text-slate-900"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={distSaving}
                    className="rounded-lg bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
                  >
                    {distSaving
                      ? 'Saving...'
                      : editingDist
                      ? 'Update Distributor'
                      : 'Create Distributor'}
                  </button>
                </div>
              </form>

              {distributors.length === 0 ? (
                <p className="rounded-lg border border-slate-200 bg-slate-50 py-8 text-center text-xs text-slate-500">
                  No distributors added yet. Add a partner Gmail above to issue their referral link & dashboard.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {distributors.map((d) => {
                    const stats = distShopStats.get(d.code) ?? {
                      total: 0,
                      active: 0,
                      trial: 0,
                      expired: 0,
                      pendingReqs: 0,
                    };
                    const refLink = `${
                      typeof window !== 'undefined' ? window.location.origin : ''
                    }/?ref=${d.code}`;
                    return (
                      <div
                        key={d.inviteId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4"
                      >
                        <div className="min-w-[260px] flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900">
                            <span>{d.name}</span>
                            <span className="rounded-md bg-indigo-100 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-800">
                              {d.code}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                d.status === 'active'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {d.status}
                            </span>
                            <span className="text-[10px] font-semibold text-slate-500">
                              {d.claimedUid ? '· Logged in' : '· Waiting for first login'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                            <span>{d.email}</span>
                            {d.phone && (
                              <span className="font-mono-tabular">{d.phone}</span>
                            )}
                            <span>
                              Commission: <strong>{d.commissionPct}%</strong>
                            </span>
                            <span>
                              Wholesale: <strong>₹{d.wholesaleMonthlyInr}/mo</strong> ·{' '}
                              <strong>₹{d.wholesaleQuarterlyInr}/qtr</strong>
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                            <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono-tabular font-semibold text-slate-800">
                              Shops: {stats.total}
                            </span>
                            <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono-tabular font-semibold text-emerald-800">
                              Active: {stats.active}
                            </span>
                            <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono-tabular font-semibold text-amber-800">
                              Trial: {stats.trial}
                            </span>
                            <span className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono-tabular font-semibold text-rose-800">
                              Expired: {stats.expired}
                            </span>
                            {stats.pendingReqs > 0 && (
                              <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono-tabular font-bold text-blue-800">
                                Pending Reqs: {stats.pendingReqs}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-indigo-700">
                            <Link2 className="h-3 w-3 shrink-0" />
                            <span className="truncate font-mono">{refLink}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopyDistLink(d.code)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-50"
                          >
                            {distCopiedCode === d.code ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            <span>{distCopiedCode === d.code ? 'Copied' : 'Copy Link'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditDist(d)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleDistStatus(d)}
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                              d.status === 'active'
                                ? 'border-red-200 bg-white text-red-700 hover:bg-red-50'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            }`}
                          >
                            {d.status === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2.5: Shop Daily & Monthly Earnings Overview */}
          {tab === 'earnings' && (() => {
            const ratesByUid = new Map<string, ShopPrintRates>();
            for (const r of shopRatesList) {
              ratesByUid.set(r.shopUid, r);
            }
            const aggMap = new Map<
              string,
              {
                uid: string;
                shopName: string;
                ownerName: string;
                email: string;
                todayInr: number;
                todayCount: number;
                monthInr: number;
                monthCount: number;
              }
            >();
            for (const s of shops) {
              aggMap.set(s.uid, {
                uid: s.uid,
                shopName: s.shopName || 'Unnamed Shop',
                ownerName: s.ownerName || s.displayName || '',
                email: s.email,
                todayInr: 0,
                todayCount: 0,
                monthInr: 0,
                monthCount: 0,
              });
            }
            for (const e of earnings) {
              const row = aggMap.get(e.shopUid) ?? {
                uid: e.shopUid,
                shopName: e.shopName || 'Shop',
                ownerName: '',
                email: e.shopEmail,
                todayInr: 0,
                todayCount: 0,
                monthInr: 0,
                monthCount: 0,
              };
              row.monthInr += e.amountInr;
              row.monthCount += 1;
              if (e.dayKey === todayKey) {
                row.todayInr += e.amountInr;
                row.todayCount += 1;
              }
              aggMap.set(e.shopUid, row);
            }
            const q = shopSearch.trim().toLowerCase();
            const shopRows = Array.from(aggMap.values())
              .filter(
                (row) =>
                  !q ||
                  row.shopName.toLowerCase().includes(q) ||
                  row.ownerName.toLowerCase().includes(q) ||
                  row.email.toLowerCase().includes(q)
              )
              .sort(
                (a, b) =>
                  b.monthInr - a.monthInr ||
                  b.todayInr - a.todayInr ||
                  a.shopName.localeCompare(b.shopName)
              );

            const filteredBills = selectedEarningsShopUid
              ? earnings.filter((e) => e.shopUid === selectedEarningsShopUid)
              : earnings;

            return (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[220px] max-w-sm">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={shopSearch}
                      onChange={(e) => setShopSearch(e.target.value)}
                      placeholder="Filter shop or email..."
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold text-slate-600">
                      {t.selectMonthLabel}:
                    </label>
                    <input
                      type="month"
                      value={earningsMonth}
                      onChange={(e) =>
                        setEarningsMonth(e.target.value || getLocalMonthKey())
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-tabular text-xs font-semibold text-slate-800"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5">Shop Login</th>
                        <th className="px-3.5 py-2.5">Rates (ID / C / BW / PP)</th>
                        <th className="px-3.5 py-2.5 text-right">
                          {t.todayEarningsLabel} ({todayKey})
                        </th>
                        <th className="px-3.5 py-2.5 text-right">
                          {t.monthEarningsLabel} ({earningsMonth})
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {shopRows.map((row) => {
                        const r = ratesByUid.get(row.uid);
                        const activeFilter = selectedEarningsShopUid === row.uid;
                        return (
                          <tr
                            key={row.uid}
                            onClick={() =>
                              setSelectedEarningsShopUid(
                                activeFilter ? null : row.uid
                              )
                            }
                            className={`cursor-pointer transition-colors ${
                              activeFilter
                                ? 'bg-blue-50/70'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="px-3.5 py-2.5">
                              <div className="font-bold text-slate-900">
                                {row.shopName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {row.ownerName ? `${row.ownerName} · ` : ''}
                                {row.email}
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 font-mono-tabular text-[11px] text-slate-600">
                              {r ? (
                                `ID ₹${r.idCardColorRateInr}/₹${r.idCardBwRateInr} · C ₹${r.colorPageRateInr} · BW ₹${r.bwPageRateInr} · PP ₹${r.passportSheetRateInr}`
                              ) : (
                                <span className="text-slate-400">
                                  Default (₹{DEFAULT_SHOP_RATES.idCardColorRateInr}/₹{DEFAULT_SHOP_RATES.colorPageRateInr}/₹{DEFAULT_SHOP_RATES.bwPageRateInr})
                                </span>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono-tabular">
                              <div className="font-bold text-emerald-700">
                                ₹{row.todayInr.toLocaleString('en-IN')}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {row.todayCount} {t.jobsCountLabel}
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono-tabular">
                              <div className="font-bold text-slate-900">
                                ₹{row.monthInr.toLocaleString('en-IN')}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {row.monthCount} {t.jobsCountLabel}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Recent Bills for All / Selected Shop */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {t.recentBillsTitle} ({filteredBills.length})
                    </h4>
                    {selectedEarningsShopUid && (
                      <button
                        type="button"
                        onClick={() => setSelectedEarningsShopUid(null)}
                        className="text-xs font-semibold text-blue-700 hover:underline"
                      >
                        Show All Shops
                      </button>
                    )}
                  </div>
                  {filteredBills.length === 0 ? (
                    <p className="rounded-lg border border-slate-200 bg-slate-50 py-6 text-center text-xs text-slate-500">
                      {t.noEarningsYet}
                    </p>
                  ) : (
                    <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                      {filteredBills.slice(0, 60).map((b) => (
                        <div
                          key={b.entryId}
                          className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
                              <span>{b.shopName || b.shopEmail}</span>
                              <span className="text-slate-400">→</span>
                              <span>{b.customerName}</span>
                              <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] uppercase text-slate-600">
                                {b.colorMode === 'bw' ? 'B&W' : 'Color'}
                              </span>
                            </div>
                            <div className="truncate text-[11px] text-slate-500">
                              {b.itemSummary} · {b.dayKey}{' '}
                              {new Date(b.createdAtMs).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>
                          <span className="shrink-0 font-mono-tabular text-sm font-bold text-emerald-700">
                            ₹{b.amountInr.toLocaleString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* TAB 3: Plan Pricing, UPI & Contact Settings */}
          {tab === 'settings' && (
            <form onSubmit={handleSaveConfig} className="max-w-xl space-y-4">
              {statusMessage && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                    statusMessage === t.adminInvalidUpiError
                      ? 'border-red-200 bg-red-50 text-red-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  {statusMessage}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Admin WhatsApp / Phone
                  </label>
                  <input
                    type="text"
                    value={config.adminContactPhone}
                    maxLength={BLUEPRINT_LIMITS.phoneMax}
                    onChange={(e) =>
                      setConfig({ ...config, adminContactPhone: e.target.value })
                    }
                    placeholder="+91 98XXXXXXXX"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Manual GPay / UPI ID (Auto QR)
                  </label>
                  <input
                    type="text"
                    value={config.upiId}
                    maxLength={BLUEPRINT_LIMITS.upiMax}
                    onChange={(e) =>
                      setConfig({ ...config, upiId: e.target.value })
                    }
                    placeholder="yourshop@okaxis"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1 text-[10px] text-slate-500">
                    Admin-only protected. Generates exact-amount UPI QR locally inside shop browser.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Monthly (₹)
                  </label>
                  <input
                    type="number"
                    value={config.monthlyPriceInr}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        monthlyPriceInr: clampInt(e.target.value, 0, 50000, 199),
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Quarterly (₹)
                  </label>
                  <input
                    type="number"
                    value={config.quarterlyPriceInr}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        quarterlyPriceInr: clampInt(e.target.value, 0, 100000, 499),
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Yearly (₹)
                  </label>
                  <input
                    type="number"
                    value={config.yearlyPriceInr}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        yearlyPriceInr: clampInt(e.target.value, 0, 250000, 1499),
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-indigo-700">
                    Extra PC Add-On Monthly (₹ / PC)
                  </label>
                  <input
                    type="number"
                    value={config.addonMonthlyPriceInr ?? 99}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        addonMonthlyPriceInr: clampInt(e.target.value, 0, 50000, 99),
                      })
                    }
                    className="w-full rounded-lg border border-indigo-200 bg-indigo-50/40 px-3 py-2 font-mono-tabular text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-indigo-700">
                    Extra PC Add-On Yearly (₹ / PC)
                  </label>
                  <input
                    type="number"
                    value={config.addonYearlyPriceInr ?? 799}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        addonYearlyPriceInr: clampInt(e.target.value, 0, 250000, 799),
                      })
                    }
                    className="w-full rounded-lg border border-indigo-200 bg-indigo-50/40 px-3 py-2 font-mono-tabular text-xs text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Customer Payment / Support Instructions
                </label>
                <textarea
                  rows={2}
                  value={config.supportNote}
                  maxLength={BLUEPRINT_LIMITS.supportNoteMax}
                  onChange={(e) =>
                    setConfig({ ...config, supportNote: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="rounded-lg bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                {t.adminSaveConfigBtn}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
