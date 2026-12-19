import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  IndianRupee,
  KeyRound,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Store,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  ActivationKey,
  AppConfig,
  PlanName,
  PrintEarningEntry,
  ShopAccount,
  ShopPrintRates,
  SubscriptionRequest,
} from '../types/print';
import {
  adminApproveRequest,
  adminCreateActivationKey,
  adminDeleteActivationKey,
  adminListEarningsByMonth,
  adminListKeys,
  adminListRequests,
  adminListShopRates,
  adminListShops,
  adminRejectRequest,
  adminSaveAppConfig,
  adminUpdateShopSubscription,
  DEFAULT_SHOP_RATES,
  getLocalDayKey,
  getLocalMonthKey,
  TRIAL_DURATION_DAYS,
} from '../utils/firebase';
import type { Translations } from '../utils/i18n';
import { BLUEPRINT_LIMITS, clampInt } from '../utils/validation';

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
    'requests' | 'shops' | 'earnings' | 'keys' | 'settings'
  >('requests');
  const [loading, setLoading] = useState(true);
  const [shops, setShops] = useState<ShopAccount[]>([]);
  const [requests, setRequests] = useState<SubscriptionRequest[]>([]);
  const [keys, setKeys] = useState<ActivationKey[]>([]);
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

  // Key Generator state
  const [keyDurationDays, setKeyDurationDays] = useState<number>(30);
  const [keyPlanName, setKeyPlanName] = useState<
    'monthly' | 'quarterly' | 'yearly' | 'custom'
  >('monthly');
  const [keyNote, setKeyNote] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [s, r, k, rates, earn] = await Promise.all([
        adminListShops(),
        adminListRequests(),
        adminListKeys(),
        adminListShopRates(),
        adminListEarningsByMonth(earningsMonth),
      ]);
      setShops(s);
      setRequests(r);
      setKeys(k);
      setShopRatesList(rates);
      setEarnings(earn);
    } finally {
      setLoading(false);
    }
  }, [earningsMonth]);

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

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
  const unusedKeysCount = keys.filter((k) => !k.used).length;
  const totalTodayRevenue = earnings
    .filter((e) => e.dayKey === todayKey)
    .reduce((sum, e) => sum + e.amountInr, 0);
  const totalMonthRevenue = earnings.reduce((sum, e) => sum + e.amountInr, 0);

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

  const handleGenerateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await adminCreateActivationKey({
      durationDays: keyDurationDays,
      planName: keyPlanName,
      note: keyNote,
    });
    setKeys((prev) => [created, ...prev]);
    setKeyNote('');
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1600);
    } catch {
      // Clipboard blocked fallback ignored cleanly
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    await adminSaveAppConfig(config);
    onConfigUpdated(config);
    setStatusMessage(t.adminConfigSaved);
  };

  const filteredShops = shops.filter((s) => {
    const q = shopSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.ownerName.toLowerCase().includes(q) ||
      s.shopName.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      s.phone.toLowerCase().includes(q) ||
      s.address.toLowerCase().includes(q)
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
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {[
          [t.adminStatShops, shops.length],
          [t.adminStatActive, activeCount],
          [t.adminStatTrial, trialCount],
          [t.adminStatPending, pendingCount],
          [t.adminStatKeys, unusedKeysCount],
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
              ['earnings', t.adminTabEarnings, IndianRupee],
              ['keys', `${t.adminTabKeys} (${unusedKeysCount})`, KeyRound],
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
              <div className="relative max-w-sm">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={shopSearch}
                  onChange={(e) => setShopSearch(e.target.value)}
                  placeholder="Search shop name, email, or phone..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="space-y-2.5">
                {filteredShops.map((s) => {
                  const trialEnd = s.createdAtMs + TRIAL_DURATION_DAYS * DAY_MS;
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
                        <div className="font-mono-tabular text-[11px] text-slate-500">
                          Status: <strong className="uppercase text-slate-700">{s.status}</strong> · Plan:{' '}
                          {s.planName} ·{' '}
                          {s.status === 'active' && s.subscriptionExpiresAtMs > 0
                            ? `Expires ${new Date(
                                s.subscriptionExpiresAtMs
                              ).toLocaleDateString()}`
                            : `Trial ends ${new Date(trialEnd).toLocaleDateString()}`}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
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

          {/* TAB 3: One-Time Manual Activation Keys */}
          {tab === 'keys' && (
            <div className="space-y-5">
              <form
                onSubmit={handleGenerateKey}
                className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
              >
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Duration
                  </label>
                  <select
                    value={keyDurationDays}
                    onChange={(e) => {
                      const d = parseInt(e.target.value, 10);
                      setKeyDurationDays(d);
                      setKeyPlanName(
                        d === 30
                          ? 'monthly'
                          : d === 90
                          ? 'quarterly'
                          : d === 365
                          ? 'yearly'
                          : 'custom'
                      );
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                  >
                    <option value={30}>30 Days (Monthly)</option>
                    <option value={90}>90 Days (Quarterly)</option>
                    <option value={365}>365 Days (Yearly)</option>
                    <option value={7}>7 Days (Bonus Extension)</option>
                  </select>
                </div>

                <div className="flex-1 min-w-[200px]">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Customer / Shop Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={keyNote}
                    maxLength={BLUEPRINT_LIMITS.keyNoteMax}
                    onChange={(e) => setKeyNote(e.target.value)}
                    placeholder="e.g. Sri Murugan Xerox Madurai"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.adminGenerateKeyBtn}</span>
                </button>
              </form>

              <div className="space-y-2">
                {keys.map((k) => (
                  <div
                    key={k.code}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular text-sm font-bold text-slate-900">
                          {k.code}
                        </span>
                        <span className="font-mono-tabular text-xs text-slate-600">
                          · {k.durationDays} days ({k.planName})
                        </span>
                        {k.note && (
                          <span className="text-xs text-slate-500">· {k.note}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {k.used
                          ? `Redeemed by ${k.usedByEmail || k.usedByUid}`
                          : 'Available (Not used yet)'}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {!k.used && (
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(k.code)}
                          className="flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          {copiedCode === k.code ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              <span>{t.adminCopiedBtn}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>{t.adminCopyBtn}</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await adminDeleteActivationKey(k.code);
                          setKeys((prev) => prev.filter((item) => item.code !== k.code));
                        }}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        aria-label="Delete key"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: Plan Pricing, UPI & Contact Settings */}
          {tab === 'settings' && (
            <form onSubmit={handleSaveConfig} className="max-w-xl space-y-4">
              {statusMessage && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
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
                    Manual GPay / UPI ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={config.upiId}
                    maxLength={BLUEPRINT_LIMITS.upiMax}
                    onChange={(e) =>
                      setConfig({ ...config, upiId: e.target.value })
                    }
                    placeholder="yourshop@okaxis"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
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
