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
} as const;

export function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

export function normalizeActivationCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_\-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.codeMax);
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-${ts}-${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64);
}

export function generateActivationCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) => {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  };
  return `PPS-${seg(4)}-${seg(4)}`;
}

export function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}
