export const BLUEPRINT_LIMITS = {
  idPattern: /^[a-zA-Z0-9_\-]+$/,
  uidMax: 128,
  emailMax: 160,
  displayNameMax: 100,
  ownerNameMax: 100,
  shopNameMax: 120,
  phoneMax: 30,
  addressMax: 260,
  sessionIdMax: 64,
  deviceLabelMax: 80,
  maxDevicesMin: 1,
  maxDevicesMax: 20,
  deskCodeMax: 64,
  deskSecretMax: 64,
  customerNameMax: 60,
  paymentNoteMax: 200,
  adminNoteMax: 200,
  keyNoteMax: 120,
  codeMin: 4,
  codeMax: 64,
  upiMax: 80,
  supportNoteMax: 240,
  durationMin: 1,
  durationMax: 730,
  priceMaxMonthly: 50000,
  priceMaxQuarterly: 100000,
  priceMaxYearly: 250000,
  trialDaysMin: 1,
  trialDaysMax: 30,
  rateMax: 10000,
  amountMax: 500000,
  sheetCountMax: 5000,
  itemSummaryMax: 160,
  dayKeyPattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  monthKeyPattern: /^[0-9]{4}-[0-9]{2}$/,
  upiPattern: /^[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z]{2,32}$/,
  distributorCodePattern: /^[A-Z0-9_\-]{3,24}$/,
  distributorCodeMin: 3,
  distributorCodeMax: 24,
  commissionPctMax: 80,
} as const;

export function normalizeDistributorCode(raw: unknown): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9_\-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.distributorCodeMax);
}

export function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

export function isValidUpiId(raw: string): boolean {
  const clean = String(raw ?? '').trim();
  return (
    clean.length >= 5 &&
    clean.length <= BLUEPRINT_LIMITS.upiMax &&
    BLUEPRINT_LIMITS.upiPattern.test(clean)
  );
}

export function buildSafeUpiPaymentUri(params: {
  upiId: string;
  payeeName: string;
  amountInr: number;
  note: string;
}): string | null {
  const cleanUpi = String(params.upiId ?? '').trim();
  if (!isValidUpiId(cleanUpi)) return null;

  const amount = Number(params.amountInr);
  if (!Number.isFinite(amount) || amount < 1 || amount > BLUEPRINT_LIMITS.priceMaxYearly) {
    return null;
  }

  const cleanPayee = String(params.payeeName || 'PrintPrep Studio')
    .replace(/[^a-zA-Z0-9 .\-]/g, '')
    .trim()
    .slice(0, 50) || 'PrintPrep Studio';

  const cleanNote = String(params.note || 'PrintPrep Renewal')
    .replace(/[^a-zA-Z0-9 .\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 45) || 'PrintPrep Renewal';

  const query = new URLSearchParams({
    pa: cleanUpi,
    pn: cleanPayee,
    am: amount.toFixed(2),
    cu: 'INR',
    tn: cleanNote,
  });

  return `upi://pay?${query.toString()}`;
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-${ts}-${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64);
}

export function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}
