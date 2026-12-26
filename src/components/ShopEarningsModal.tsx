import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  IndianRupee,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  PrintEarningEntry,
  ShopAccount,
  ShopPrintRates,
} from '../types/print';
import {
  deletePrintEarning,
  getLocalDayKey,
  getLocalMonthKey,
  listShopEarningsByMonth,
  recordPrintEarning,
  saveShopRates,
} from '../utils/firebase';
import type { Translations } from '../utils/i18n';
import { BLUEPRINT_LIMITS, clampInt } from '../utils/validation';

interface ShopEarningsModalProps {
  shop: ShopAccount;
  rates: ShopPrintRates;
  initialTab?: 'report' | 'rates';
  t: Translations;
  onRatesUpdated: (next: ShopPrintRates) => void;
  onEntryRecorded: () => void;
  onClose: () => void;
}

export const ShopEarningsModal: React.FC<ShopEarningsModalProps> = ({
  shop,
  rates,
  initialTab = 'report',
  t,
  onRatesUpdated,
  onEntryRecorded,
  onClose,
}) => {
  const [tab, setTab] = useState<'report' | 'rates'>(initialTab);
  const [monthKey, setMonthKey] = useState<string>(() => getLocalMonthKey());
  const [entries, setEntries] = useState<PrintEarningEntry[]>([]);
  const [loading, setLoading] = useState(false);

  // Print Rate form state
  const [rateDraft, setRateDraft] = useState<
    Omit<ShopPrintRates, 'shopUid' | 'updatedAtMs'>
  >(() => ({
    idCardColorRateInr: rates.idCardColorRateInr,
    idCardBwRateInr: rates.idCardBwRateInr,
    bwPageRateInr: rates.bwPageRateInr,
    bwDoublePageRateInr: rates.bwDoublePageRateInr,
    colorPageRateInr: rates.colorPageRateInr,
    colorDoublePageRateInr: rates.colorDoublePageRateInr,
    passportSheetRateInr: rates.passportSheetRateInr,
    photoSheetRateInr: rates.photoSheetRateInr,
    ratesConfigured: rates.ratesConfigured,
  }));
  const [savingRates, setSavingRates] = useState(false);
  const [ratesMsg, setRatesMsg] = useState<string | null>(null);

  // Manual Walk-in bill entry state
  const [addingManual, setAddingManual] = useState(false);
  const [manualCustomer, setManualCustomer] = useState('');
  const [manualSummary, setManualSummary] = useState('');
  const [manualColor, setManualColor] = useState<'color' | 'bw'>('color');
  const [manualAmount, setManualAmount] = useState<number>(20);
  const [savingManual, setSavingManual] = useState(false);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listShopEarningsByMonth(shop.uid, monthKey);
      setEntries(list);
    } finally {
      setLoading(false);
    }
  }, [shop.uid, monthKey]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const todayKey = getLocalDayKey();

  const stats = useMemo(() => {
    let todayTotal = 0;
    let todayCount = 0;
    let monthTotal = 0;
    let colorTotal = 0;
    let bwTotal = 0;
    const byDay = new Map<
      string,
      { dayKey: string; count: number; colorInr: number; bwInr: number; totalInr: number }
    >();

    for (const e of entries) {
      monthTotal += e.amountInr;
      if (e.colorMode === 'bw') bwTotal += e.amountInr;
      else colorTotal += e.amountInr;

      if (e.dayKey === todayKey) {
        todayTotal += e.amountInr;
        todayCount += 1;
      }

      const prev = byDay.get(e.dayKey) ?? {
        dayKey: e.dayKey,
        count: 0,
        colorInr: 0,
        bwInr: 0,
        totalInr: 0,
      };
      prev.count += 1;
      if (e.colorMode === 'bw') prev.bwInr += e.amountInr;
      else prev.colorInr += e.amountInr;
      prev.totalInr += e.amountInr;
      byDay.set(e.dayKey, prev);
    }

    const dailyRows = Array.from(byDay.values()).sort((a, b) =>
      b.dayKey.localeCompare(a.dayKey)
    );

    return {
      todayTotal,
      todayCount,
      monthTotal,
      monthCount: entries.length,
      colorTotal,
      bwTotal,
      dailyRows,
    };
  }, [entries, todayKey]);

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRates(true);
    setRatesMsg(null);
    try {
      const saved = await saveShopRates(shop.uid, {
        ...rateDraft,
        ratesConfigured: true,
      });
      onRatesUpdated(saved);
      setRateDraft((prev) => ({ ...prev, ratesConfigured: true }));
      setRatesMsg(t.ratesSavedMsg);
    } finally {
      setSavingRates(false);
    }
  };

  const handleAddManualBill = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingManual(true);
    try {
      const created = await recordPrintEarning({
        shop,
        customerName: manualCustomer.trim() || 'Walk-in Customer',
        source: 'manual',
        category: 'mixed',
        colorMode: manualColor,
        sheetCount: 1,
        itemSummary: manualSummary.trim() || 'Counter Print',
        amountInr: clampInt(manualAmount, 0, BLUEPRINT_LIMITS.amountMax, 0),
      });
      if (created.monthKey === monthKey) {
        setEntries((prev) => [created, ...prev]);
      }
      onEntryRecorded();
      setManualCustomer('');
      setManualSummary('');
      setManualAmount(20);
      setAddingManual(false);
    } finally {
      setSavingManual(false);
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    await deletePrintEarning(entryId);
    setEntries((prev) => prev.filter((item) => item.entryId !== entryId));
    onEntryRecorded();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <IndianRupee className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {shop.shopName || t.brand} · {t.ratesEarningsBtn}
              </h3>
              <p className="text-xs text-slate-500">
                {rates.ratesConfigured
                  ? `Color ₹${rates.colorPageRateInr}/₹${rates.colorDoublePageRateInr} · B&W ₹${rates.bwPageRateInr}/₹${rates.bwDoublePageRateInr} · ID ₹${rates.idCardColorRateInr}/₹${rates.idCardBwRateInr}`
                  : t.ratesSetupSubtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label={t.guideClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('report')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'report'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>{t.earningsReportTab}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('rates')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'rates'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{t.printRatesTab}</span>
            </button>
          </div>

          {tab === 'report' && (
            <div className="flex items-center gap-2">
              <input
                type="month"
                value={monthKey}
                onChange={(e) => setMonthKey(e.target.value || getLocalMonthKey())}
                aria-label={t.selectMonthLabel}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-mono-tabular font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void loadEntries()}
                disabled={loading}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                title={t.adminRefreshBtn}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'report' ? (
            <div className="space-y-5">
              {/* 3 KPI Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                  <div className="text-[11px] font-semibold text-emerald-800">
                    {t.todayEarningsLabel} ({todayKey})
                  </div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                    ₹{stats.todayTotal.toLocaleString('en-IN')}
                  </div>
                  <div className="mt-0.5 text-[11px] text-emerald-700 font-mono-tabular">
                    {stats.todayCount} {t.jobsCountLabel}
                  </div>
                </div>

                <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
                  <div className="text-[11px] font-semibold text-blue-800">
                    {t.monthEarningsLabel} ({monthKey})
                  </div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                    ₹{stats.monthTotal.toLocaleString('en-IN')}
                  </div>
                  <div className="mt-0.5 text-[11px] text-blue-700 font-mono-tabular">
                    {stats.monthCount} {t.jobsCountLabel}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Color vs B&amp;W ({monthKey})
                  </div>
                  <div className="mt-1.5 space-y-1 font-mono-tabular text-xs">
                    <div className="flex items-center justify-between text-blue-800">
                      <span>{t.colorFull}</span>
                      <strong>₹{stats.colorTotal.toLocaleString('en-IN')}</strong>
                    </div>
                    <div className="flex items-center justify-between text-slate-700">
                      <span>B&amp;W</span>
                      <strong>₹{stats.bwTotal.toLocaleString('en-IN')}</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Add Manual Walk-in Bill Toggle */}
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {t.dailyBreakdownTitle}
                </h4>
                <button
                  type="button"
                  onClick={() => setAddingManual((v) => !v)}
                  className="flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.addManualBillBtn}</span>
                </button>
              </div>

              {addingManual && (
                <form
                  onSubmit={handleAddManualBill}
                  className="grid grid-cols-1 gap-2.5 rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 sm:grid-cols-5"
                >
                  <input
                    type="text"
                    value={manualCustomer}
                    maxLength={BLUEPRINT_LIMITS.customerNameMax}
                    onChange={(e) => setManualCustomer(e.target.value)}
                    placeholder={t.customerNameLabel}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                  <input
                    type="text"
                    value={manualSummary}
                    maxLength={BLUEPRINT_LIMITS.itemSummaryMax}
                    onChange={(e) => setManualSummary(e.target.value)}
                    placeholder="e.g. 2 ID Card + 5p PDF"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 sm:col-span-2"
                  />
                  <select
                    value={manualColor}
                    onChange={(e) =>
                      setManualColor(e.target.value === 'bw' ? 'bw' : 'color')
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                  >
                    <option value="color">Color</option>
                    <option value="bw">B&amp;W</option>
                  </select>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={BLUEPRINT_LIMITS.amountMax}
                      value={manualAmount}
                      onChange={(e) => setManualAmount(Number(e.target.value) || 0)}
                      className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono-tabular text-xs font-bold text-slate-900"
                    />
                    <button
                      type="submit"
                      disabled={savingManual}
                      className="flex-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      OK
                    </button>
                  </div>
                </form>
              )}

              {/* Daily Breakdown Table */}
              {stats.dailyRows.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 py-8 text-center text-xs text-slate-500">
                  {t.noEarningsYet}
                </div>
              ) : (
                <>
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] font-semibold text-slate-600">
                        <tr>
                          <th className="px-3.5 py-2.5">Date</th>
                          <th className="px-3.5 py-2.5 text-right">{t.jobsCountLabel}</th>
                          <th className="px-3.5 py-2.5 text-right">Color (₹)</th>
                          <th className="px-3.5 py-2.5 text-right">B&amp;W (₹)</th>
                          <th className="px-3.5 py-2.5 text-right">Total (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white font-mono-tabular">
                        {stats.dailyRows.map((row) => (
                          <tr
                            key={row.dayKey}
                            className={row.dayKey === todayKey ? 'bg-emerald-50/40 font-semibold' : ''}
                          >
                            <td className="px-3.5 py-2 text-slate-900">
                              {row.dayKey}
                              {row.dayKey === todayKey && (
                                <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 font-sans text-[10px] font-bold text-emerald-800">
                                  Today
                                </span>
                              )}
                            </td>
                            <td className="px-3.5 py-2 text-right text-slate-600">{row.count}</td>
                            <td className="px-3.5 py-2 text-right text-blue-700">
                              ₹{row.colorInr.toLocaleString('en-IN')}
                            </td>
                            <td className="px-3.5 py-2 text-right text-slate-700">
                              ₹{row.bwInr.toLocaleString('en-IN')}
                            </td>
                            <td className="px-3.5 py-2 text-right font-bold text-slate-900">
                              ₹{row.totalInr.toLocaleString('en-IN')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Recent Bills Ledger */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {t.recentBillsTitle}
                    </h4>
                    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                      {entries.map((item) => (
                        <div
                          key={item.entryId}
                          className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
                              <span className="truncate">{item.customerName}</span>
                              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 border border-slate-200">
                                {item.colorMode === 'bw' ? 'B&W' : 'Color'}
                              </span>
                              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-blue-700">
                                {item.source}
                              </span>
                            </div>
                            <div className="truncate text-[11px] text-slate-500">
                              {item.itemSummary} · {item.dayKey}{' '}
                              {new Date(item.createdAtMs).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono-tabular text-sm font-bold text-emerald-700">
                              ₹{item.amountInr.toLocaleString('en-IN')}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteEntry(item.entryId)}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              aria-label={t.removeBtn}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <form onSubmit={handleSaveRates} className="space-y-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {t.ratesSetupTitle}
                </h4>
                <p className="mt-0.5 text-xs text-slate-500">
                  {t.ratesSetupSubtitle}
                </p>
              </div>

              {ratesMsg && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>{ratesMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {(
                  [
                    ['colorPageRateInr', t.rateColorPage],
                    ['colorDoublePageRateInr', t.rateColorDoublePage],
                    ['bwPageRateInr', t.rateBwPage],
                    ['bwDoublePageRateInr', t.rateBwDoublePage],
                    ['idCardColorRateInr', t.rateIdCardColor],
                    ['idCardBwRateInr', t.rateIdCardBw],
                    ['passportSheetRateInr', t.ratePassportSheet],
                    ['photoSheetRateInr', t.ratePhotoSheet],
                  ] as const
                ).map(([field, label]) => (
                  <div
                    key={field}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {label}
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-mono-tabular text-xs font-bold text-slate-500">
                        ₹
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={BLUEPRINT_LIMITS.rateMax}
                        value={rateDraft[field]}
                        onChange={(e) =>
                          setRateDraft((prev) => ({
                            ...prev,
                            [field]: clampInt(
                              e.target.value,
                              0,
                              BLUEPRINT_LIMITS.rateMax,
                              0
                            ),
                          }))
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-7 font-mono-tabular text-sm font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingRates}
                  className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  <span>{t.saveRatesOkBtn}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
