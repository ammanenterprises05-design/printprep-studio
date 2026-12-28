import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  enableNetwork,
  getDoc,
  getDocs,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AppConfig,
  DeviceSession,
  DistributorAccount,
  DistributorCodeRecord,
  DistributorInvite,
  DistributorStatus,
  EffectiveAccessState,
  PaidPlanOption,
  PlanName,
  PrintEarningCategory,
  PrintEarningEntry,
  PrintEarningSource,
  ShopAccount,
  ShopPrintRates,
  ShopStatus,
  SubscriptionRequest,
} from '../types/print';
import {
  BLUEPRINT_LIMITS,
  clampInt,
  clampStr,
  generateSafeId,
  normalizeDistributorCode,
} from './validation';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  {
    experimentalAutoDetectLongPolling: true,
  },
  firebaseConfig.firestoreDatabaseId
);

export function isOfflineFirestoreError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /client is offline|unavailable|backend didn't respond|network/i.test(msg);
}

export async function retryFirestoreConnection(): Promise<void> {
  try {
    await enableNetwork(db);
  } catch {
    // Non-fatal network nudge
  }
}
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAP_ADMIN_EMAIL = 'ammanenterprises05@gmail.com';
export const TRIAL_DURATION_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_STORAGE_KEY = 'pps_active_session_id';
const DEVICE_ID_STORAGE_KEY = 'pps_device_id_v1';
const REFERRAL_CODE_STORAGE_KEY = 'pps_distributor_ref_code_v1';
let pendingFreshLoginClaim = false;

export function captureReferralCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('ref') || params.get('dist') || '';
    const cleaned = normalizeDistributorCode(raw);
    if (cleaned && BLUEPRINT_LIMITS.distributorCodePattern.test(cleaned)) {
      window.localStorage.setItem(REFERRAL_CODE_STORAGE_KEY, cleaned);
      return cleaned;
    }
  } catch {
    // Ignore storage/URL read errors
  }
  return getStoredReferralCode();
}

export function getStoredReferralCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    const stored = normalizeDistributorCode(
      window.localStorage.getItem(REFERRAL_CODE_STORAGE_KEY) || ''
    );
    return BLUEPRINT_LIMITS.distributorCodePattern.test(stored) ? stored : '';
  } catch {
    return '';
  }
}

export function clearStoredReferralCode(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(REFERRAL_CODE_STORAGE_KEY);
  } catch {
    // Ignore storage clear errors
  }
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && BLUEPRINT_LIMITS.idPattern.test(existing) && existing.length <= 64) {
      return existing;
    }
  } catch {
    // Ignore storage read error
  }
  const fresh = (
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `DEV-${crypto.randomUUID()}`
      : `DEV-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  )
    .replace(/[^a-zA-Z0-9_\-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.sessionIdMax);
  try {
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, fresh);
  } catch {
    // Ignore storage write error
  }
  return fresh;
}

export function detectDeviceLabel(): string {
  if (typeof window === 'undefined') return 'Counter PC';
  const isDesktop = Boolean(window.printprepDesktop?.isDesktop);
  const ua = navigator.userAgent || '';
  const os = /Windows/i.test(ua)
    ? 'Windows PC'
    : /Mac OS|Macintosh/i.test(ua)
    ? 'Mac'
    : /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad/i.test(ua)
    ? 'iOS'
    : /Linux/i.test(ua)
    ? 'Linux PC'
    : 'Computer';
  if (isDesktop) return clampStr(`${os} · Desktop App`, BLUEPRINT_LIMITS.deviceLabelMax);
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
    ? 'Chrome'
    : /Firefox\//i.test(ua)
    ? 'Firefox'
    : /Safari\//i.test(ua)
    ? 'Safari'
    : 'Browser';
  return clampStr(`${os} · ${browser}`, BLUEPRINT_LIMITS.deviceLabelMax);
}

function createSessionToken(): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `SES-${crypto.randomUUID()}`
      : `SES-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, BLUEPRINT_LIMITS.sessionIdMax);
}

export function getLocalSessionId(): string {
  try {
    return window.sessionStorage.getItem(SESSION_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function issueLocalSessionId(): string {
  const token = createSessionToken();
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, token);
  } catch {
    // Ignore storage block fallback
  }
  return token;
}

export function clearLocalSessionId(): void {
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage block fallback
  }
}

async function deriveDeskCodeFromSecret(secret: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(secret);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    return `DK-${hex.slice(0, 16)}`;
  }
  // Defensive fallback should never run in modern HTTPS browsers
  let hash = 2166136261;
  for (let i = 0; i < secret.length; i++) {
    hash ^= secret.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `DK-${(hash >>> 0).toString(16).padStart(8, '0').toUpperCase()}00000000`;
}

async function generateDeskCredentials(): Promise<{
  deskCode: string;
  deskSecret: string;
}> {
  let rawSecret = '';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint8Array(18);
    crypto.getRandomValues(buf);
    rawSecret = Array.from(buf)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } else {
    rawSecret = `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32, '0');
  }
  const deskSecret = `DKS-${rawSecret.slice(0, 32).toUpperCase()}`.slice(
    0,
    BLUEPRINT_LIMITS.deskSecretMax
  );
  const deskCode = (await deriveDeskCodeFromSecret(deskSecret)).slice(
    0,
    BLUEPRINT_LIMITS.deskCodeMax
  );
  return { deskCode, deskSecret };
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  adminContactPhone: '',
  upiId: '',
  monthlyPriceInr: 199,
  quarterlyPriceInr: 499,
  yearlyPriceInr: 1499,
  addonMonthlyPriceInr: 29,
  addonYearlyPriceInr: 799,
  trialDays: 3,
  supportNote:
    'Transfer via GPay / PhonePe / Cash and submit a Manual Activation Request, or enter an Activation Code shared by Admin.',
};

export const DEFAULT_SHOP_RATES: Omit<ShopPrintRates, 'shopUid' | 'updatedAtMs'> = {
  idCardColorRateInr: 30,
  idCardBwRateInr: 15,
  bwPageRateInr: 2,
  bwDoublePageRateInr: 3,
  colorPageRateInr: 10,
  colorDoublePageRateInr: 15,
  passportSheetRateInr: 50,
  photoSheetRateInr: 40,
  ratesConfigured: false,
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function mapShopDoc(data: Record<string, unknown>, id: string): ShopAccount {
  return {
    uid: String(data.uid ?? id),
    email: String(data.email ?? ''),
    displayName: String(data.displayName ?? ''),
    ownerName: String(data.ownerName ?? ''),
    shopName: String(data.shopName ?? ''),
    phone: String(data.phone ?? ''),
    address: String(data.address ?? ''),
    profileCompleted: Boolean(data.profileCompleted ?? false),
    activeSessionId: String(data.activeSessionId ?? ''),
    deskCode: String(data.deskCode ?? ''),
    deskSecret: String(data.deskSecret ?? ''),
    status: (data.status as ShopStatus) ?? 'trial',
    planName: (data.planName as PlanName) ?? 'trial-3d',
    subscriptionExpiresAtMs: Number(data.subscriptionExpiresAtMs ?? 0),
    lastKeyUsed: String(data.lastKeyUsed ?? ''),
    maxDevices: clampInt(
      data.maxDevices,
      BLUEPRINT_LIMITS.maxDevicesMin,
      BLUEPRINT_LIMITS.maxDevicesMax,
      1
    ),
    distributorCode: String(data.distributorCode ?? ''),
    distributorUid: String(data.distributorUid ?? ''),
    qrPerFileOptions: Boolean(data.qrPerFileOptions ?? false),
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

function mapDeviceSessionDoc(
  data: Record<string, unknown>,
  id: string,
  shopUid: string
): DeviceSession {
  return {
    deviceId: String(data.deviceId ?? id),
    shopUid: String(data.shopUid ?? shopUid),
    label: String(data.label ?? 'Counter PC'),
    createdAtMs: tsToMs(data.createdAt),
    lastSeenAtMs: tsToMs(data.lastSeenAt),
  };
}

function mapRequestDoc(
  data: Record<string, unknown>,
  id: string
): SubscriptionRequest {
  return {
    requestId: String(data.requestId ?? id),
    shopUid: String(data.shopUid ?? ''),
    shopEmail: String(data.shopEmail ?? ''),
    ownerName: String(data.ownerName ?? ''),
    shopName: String(data.shopName ?? ''),
    phone: String(data.phone ?? ''),
    address: String(data.address ?? ''),
    planRequested: (data.planRequested as PaidPlanOption) ?? 'monthly',
    paymentMethodNote: String(data.paymentMethodNote ?? ''),
    status: (data.status as 'pending' | 'approved' | 'rejected') ?? 'pending',
    adminNote: String(data.adminNote ?? ''),
    distributorCode: String(data.distributorCode ?? ''),
    distributorUid: String(data.distributorUid ?? ''),
    submittedByRole:
      data.submittedByRole === 'distributor' ? 'distributor' : 'shop',
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

function mapDistributorInviteDoc(
  data: Record<string, unknown>,
  id: string
): DistributorInvite {
  return {
    inviteId: String(data.inviteId ?? id),
    email: String(data.email ?? '').toLowerCase(),
    name: String(data.name ?? ''),
    phone: String(data.phone ?? ''),
    code: normalizeDistributorCode(data.code),
    commissionPct: clampInt(
      data.commissionPct,
      0,
      BLUEPRINT_LIMITS.commissionPctMax,
      20
    ),
    wholesaleMonthlyInr: clampInt(
      data.wholesaleMonthlyInr,
      0,
      BLUEPRINT_LIMITS.priceMaxMonthly,
      0
    ),
    wholesaleQuarterlyInr: clampInt(
      data.wholesaleQuarterlyInr,
      0,
      BLUEPRINT_LIMITS.priceMaxQuarterly,
      0
    ),
    wholesaleYearlyInr: clampInt(
      data.wholesaleYearlyInr,
      0,
      BLUEPRINT_LIMITS.priceMaxYearly,
      0
    ),
    status: data.status === 'suspended' ? 'suspended' : 'active',
    claimedUid: String(data.claimedUid ?? ''),
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

function mapDistributorAccountDoc(
  data: Record<string, unknown>,
  id: string
): DistributorAccount {
  return {
    uid: String(data.uid ?? id),
    inviteId: String(data.inviteId ?? ''),
    email: String(data.email ?? '').toLowerCase(),
    name: String(data.name ?? ''),
    phone: String(data.phone ?? ''),
    code: normalizeDistributorCode(data.code),
    commissionPct: clampInt(
      data.commissionPct,
      0,
      BLUEPRINT_LIMITS.commissionPctMax,
      20
    ),
    wholesaleMonthlyInr: clampInt(
      data.wholesaleMonthlyInr,
      0,
      BLUEPRINT_LIMITS.priceMaxMonthly,
      0
    ),
    wholesaleQuarterlyInr: clampInt(
      data.wholesaleQuarterlyInr,
      0,
      BLUEPRINT_LIMITS.priceMaxQuarterly,
      0
    ),
    wholesaleYearlyInr: clampInt(
      data.wholesaleYearlyInr,
      0,
      BLUEPRINT_LIMITS.priceMaxYearly,
      0
    ),
    status: data.status === 'suspended' ? 'suspended' : 'active',
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

export async function computeDistributorInviteId(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(normalized);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `DINV-${hex.slice(0, 24).toUpperCase()}`;
  }
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `DINV-${(hash >>> 0).toString(16).padStart(8, '0').toUpperCase()}`;
}

export async function lookupDistributorCode(
  rawCode: string
): Promise<DistributorCodeRecord | null> {
  const code = normalizeDistributorCode(rawCode);
  if (!BLUEPRINT_LIMITS.distributorCodePattern.test(code)) return null;
  try {
    const snap = await getDoc(doc(db, 'distributorCodes', code));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      code: normalizeDistributorCode(d.code ?? snap.id),
      distributorUid: String(d.distributorUid ?? ''),
      distributorName: String(d.distributorName ?? ''),
      status: d.status === 'suspended' ? 'suspended' : 'active',
      updatedAtMs: tsToMs(d.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function signInWithGoogle() {
  pendingFreshLoginClaim = true;
  issueLocalSessionId();
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    pendingFreshLoginClaim = false;
    clearLocalSessionId();
    throw err;
  }
}

export async function signOutUser() {
  pendingFreshLoginClaim = false;
  clearLocalSessionId();
  return signOut(auth);
}

export async function checkIsAdmin(user: User): Promise<boolean> {
  if (
    user.emailVerified &&
    user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()
  ) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureShopAccount(user: User): Promise<{
  shop: ShopAccount;
  sessionConflict: boolean;
}> {
  const path = `shops/${user.uid}`;
  const ref = doc(db, 'shops', user.uid);

  const hadLocalSid = Boolean(getLocalSessionId());
  pendingFreshLoginClaim = false;
  const localSid = hadLocalSid ? getLocalSessionId() : issueLocalSessionId();

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (snap.exists()) {
    const raw = snap.data();
    const mapped = mapShopDoc(raw, snap.id);
    const missingDeskCreds =
      !('deskCode' in raw) ||
      !('deskSecret' in raw) ||
      !mapped.deskCode ||
      !mapped.deskSecret;
    const missingSchemaFields =
      !('ownerName' in raw) ||
      !('address' in raw) ||
      !('profileCompleted' in raw) ||
      !('activeSessionId' in raw) ||
      missingDeskCreds;

    // Multi-device login enabled: only write if schema fields or desk credentials are missing
    if (!mapped.activeSessionId || missingSchemaFields) {
      const updatePayload: Record<string, unknown> = {
        activeSessionId: mapped.activeSessionId || localSid,
        updatedAt: serverTimestamp(),
      };
      if (missingDeskCreds) {
        const creds = await generateDeskCredentials();
        updatePayload.deskCode = creds.deskCode;
        updatePayload.deskSecret = creds.deskSecret;
      }
      if (missingSchemaFields) {
        updatePayload.ownerName = clampStr(
          mapped.ownerName || mapped.displayName,
          BLUEPRINT_LIMITS.ownerNameMax
        );
        updatePayload.address = clampStr(mapped.address, BLUEPRINT_LIMITS.addressMax);
        updatePayload.profileCompleted = Boolean(
          mapped.ownerName && mapped.shopName && mapped.phone && mapped.address
        );
      }
      try {
        await updateDoc(ref, updatePayload);
        const refreshed = await getDoc(ref);
        if (refreshed.exists()) {
          return {
            shop: mapShopDoc(refreshed.data(), refreshed.id),
            sessionConflict: false,
          };
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }

    return { shop: mapped, sessionConflict: false };
  }

  const displayName = clampStr(
    user.displayName || user.email?.split('@')[0] || 'Print Shop',
    BLUEPRINT_LIMITS.displayNameMax
  );
  const shopName = clampStr(
    user.displayName ? `${user.displayName} Shop` : 'Xerox & Print Shop',
    BLUEPRINT_LIMITS.shopNameMax
  );
  const deskCreds = await generateDeskCredentials();
  const storedRef = getStoredReferralCode();
  let verifiedDistCode = '';
  let verifiedDistUid = '';
  if (storedRef) {
    const rec = await lookupDistributorCode(storedRef);
    if (rec && rec.status === 'active') {
      verifiedDistCode = rec.code;
      verifiedDistUid = rec.distributorUid || '';
    }
  }

  try {
    await setDoc(ref, {
      uid: user.uid,
      email: clampStr(user.email || '', BLUEPRINT_LIMITS.emailMax),
      displayName,
      ownerName: clampStr(user.displayName || '', BLUEPRINT_LIMITS.ownerNameMax),
      shopName,
      phone: '',
      address: '',
      profileCompleted: false,
      activeSessionId: localSid,
      deskCode: deskCreds.deskCode,
      deskSecret: deskCreds.deskSecret,
      status: 'trial',
      planName: 'trial-3d',
      subscriptionExpiresAtMs: 0,
      lastKeyUsed: '',
      maxDevices: 1,
      distributorCode: verifiedDistCode,
      distributorUid: verifiedDistUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (verifiedDistCode) {
      clearStoredReferralCode();
    }
    const created = await getDoc(ref);
    if (created.exists()) {
      return {
        shop: mapShopDoc(created.data(), created.id),
        sessionConflict: false,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    shop: {
      uid: user.uid,
      email: user.email || '',
      displayName,
      ownerName: clampStr(user.displayName || '', BLUEPRINT_LIMITS.ownerNameMax),
      shopName,
      phone: '',
      address: '',
      profileCompleted: false,
      activeSessionId: localSid,
      deskCode: deskCreds.deskCode,
      deskSecret: deskCreds.deskSecret,
      status: 'trial',
      planName: 'trial-3d',
      subscriptionExpiresAtMs: 0,
      lastKeyUsed: '',
      maxDevices: 1,
      distributorCode: verifiedDistCode,
      distributorUid: verifiedDistUid,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    },
    sessionConflict: false,
  };
}

export function subscribeToShopAccount(
  uid: string,
  onShopUpdate: (shop: ShopAccount) => void
): () => void {
  const path = `shops/${uid}`;
  return onSnapshot(
    doc(db, 'shops', uid),
    (snap) => {
      if (snap.exists()) {
        onShopUpdate(mapShopDoc(snap.data(), snap.id));
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function refreshShopAccount(uid: string): Promise<ShopAccount | null> {
  const path = `shops/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'shops', uid));
    return snap.exists() ? mapShopDoc(snap.data(), snap.id) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listShopDeviceSessions(uid: string): Promise<DeviceSession[]> {
  const path = `shops/${uid}/sessions`;
  try {
    const q = query(collection(db, 'shops', uid, 'sessions'), limit(25));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDeviceSessionDoc(d.data(), d.id, uid))
      .sort((a, b) => a.lastSeenAtMs - b.lastSeenAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function claimDeviceSession(
  uid: string,
  maxDevices: number,
  options?: { replaceOldest?: boolean }
): Promise<{
  allowed: boolean;
  currentDeviceId: string;
  sessions: DeviceSession[];
}> {
  const currentDeviceId = getOrCreateDeviceId();
  const safeLimit = clampInt(
    maxDevices,
    BLUEPRINT_LIMITS.maxDevicesMin,
    BLUEPRINT_LIMITS.maxDevicesMax,
    1
  );
  const label = detectDeviceLabel();
  const sessions = await listShopDeviceSessions(uid);
  const existingSelf = sessions.find((s) => s.deviceId === currentDeviceId);
  const selfRef = doc(db, 'shops', uid, 'sessions', currentDeviceId);

  if (existingSelf) {
    try {
      await updateDoc(selfRef, {
        label,
        lastSeenAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal heartbeat refresh error
    }
    return { allowed: true, currentDeviceId, sessions };
  }

  let others = sessions.filter((s) => s.deviceId !== currentDeviceId);
  if (others.length >= safeLimit) {
    if (!options?.replaceOldest) {
      return { allowed: false, currentDeviceId, sessions: others };
    }
    const toRemoveCount = others.length - safeLimit + 1;
    const toRemove = others.slice(0, toRemoveCount);
    for (const old of toRemove) {
      try {
        await deleteDoc(doc(db, 'shops', uid, 'sessions', old.deviceId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `shops/${uid}/sessions/${old.deviceId}`);
      }
    }
    others = others.slice(toRemoveCount);
  }

  try {
    await setDoc(selfRef, {
      deviceId: currentDeviceId,
      shopUid: uid,
      label,
      createdAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `shops/${uid}/sessions/${currentDeviceId}`);
  }

  return {
    allowed: true,
    currentDeviceId,
    sessions: [
      ...others,
      {
        deviceId: currentDeviceId,
        shopUid: uid,
        label,
        createdAtMs: Date.now(),
        lastSeenAtMs: Date.now(),
      },
    ],
  };
}

export async function releaseDeviceSession(uid: string): Promise<void> {
  const deviceId = getOrCreateDeviceId();
  try {
    await deleteDoc(doc(db, 'shops', uid, 'sessions', deviceId));
  } catch {
    // Non-fatal on sign out
  }
}

export function subscribeToOwnDeviceSession(
  uid: string,
  deviceId: string,
  onRevoked: () => void
): () => void {
  let seenExists = false;
  return onSnapshot(
    doc(db, 'shops', uid, 'sessions', deviceId),
    (snap) => {
      if (snap.exists()) {
        seenExists = true;
      } else if (seenExists) {
        onRevoked();
      }
    },
    () => {
      // Ignore transient listener errors
    }
  );
}

export async function updateShopProfile(
  uid: string,
  profile: {
    ownerName: string;
    shopName: string;
    phone: string;
    address: string;
    displayName: string;
    profileCompleted?: boolean;
    distributorCode?: string;
    distributorUid?: string;
  }
): Promise<void> {
  const path = `shops/${uid}`;
  const cleanOwner = clampStr(profile.ownerName, BLUEPRINT_LIMITS.ownerNameMax);
  const cleanShop = clampStr(profile.shopName, BLUEPRINT_LIMITS.shopNameMax);
  const cleanPhone = clampStr(profile.phone, BLUEPRINT_LIMITS.phoneMax);
  const cleanAddr = clampStr(profile.address, BLUEPRINT_LIMITS.addressMax);
  const completed =
    profile.profileCompleted ??
    Boolean(cleanOwner && cleanShop && cleanPhone && cleanAddr);

  const payload: Record<string, unknown> = {
    ownerName: cleanOwner,
    shopName: cleanShop,
    phone: cleanPhone,
    address: cleanAddr,
    displayName: clampStr(profile.displayName || cleanOwner, BLUEPRINT_LIMITS.displayNameMax),
    profileCompleted: completed,
    updatedAt: serverTimestamp(),
  };

  if (profile.distributorCode !== undefined) {
    const cleanCode = normalizeDistributorCode(profile.distributorCode);
    if (cleanCode && BLUEPRINT_LIMITS.distributorCodePattern.test(cleanCode)) {
      payload.distributorCode = cleanCode;
      payload.distributorUid = clampStr(
        profile.distributorUid || '',
        BLUEPRINT_LIMITS.uidMax
      );
    }
  }

  try {
    await updateDoc(doc(db, 'shops', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateShopQrOptions(
  uid: string,
  qrPerFileOptions: boolean
): Promise<void> {
  const path = `shops/${uid}`;
  try {
    await updateDoc(doc(db, 'shops', uid), {
      qrPerFileOptions: Boolean(qrPerFileOptions),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getAppConfig(): Promise<AppConfig> {
  const path = 'appSettings/config';
  try {
    const snap = await getDoc(doc(db, 'appSettings', 'config'));
    if (!snap.exists()) return DEFAULT_APP_CONFIG;
    const d = snap.data();
    const updatedAtMs = d.updatedAt ? tsToMs(d.updatedAt) : 0;
    const LEGACY_ADDON_CUTOFF_MS = Date.UTC(2026, 11, 28, 9, 45, 0);
    const rawAddonMonthly = Number(d.addonMonthlyPriceInr ?? 29);
    const normalizedAddonMonthly =
      rawAddonMonthly === 99 && (updatedAtMs <= 0 || updatedAtMs < LEGACY_ADDON_CUTOFF_MS)
        ? 29
        : rawAddonMonthly;
    return {
      adminContactPhone: String(d.adminContactPhone ?? ''),
      upiId: String(d.upiId ?? ''),
      monthlyPriceInr: Number(d.monthlyPriceInr ?? 199),
      quarterlyPriceInr: Number(d.quarterlyPriceInr ?? 499),
      yearlyPriceInr: Number(d.yearlyPriceInr ?? 1499),
      addonMonthlyPriceInr: normalizedAddonMonthly,
      addonYearlyPriceInr: Number(d.addonYearlyPriceInr ?? 799),
      trialDays: Number(d.trialDays ?? 3),
      supportNote: String(d.supportNote ?? DEFAULT_APP_CONFIG.supportNote),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getPublicPricing(): Promise<Partial<AppConfig> | null> {
  try {
    const snap = await getDoc(doc(db, 'publicSettings', 'pricing'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      monthlyPriceInr: Number(d.monthlyPriceInr ?? 199),
      quarterlyPriceInr: Number(d.quarterlyPriceInr ?? 499),
      yearlyPriceInr: Number(d.yearlyPriceInr ?? 1499),
      addonMonthlyPriceInr: Number(d.addonMonthlyPriceInr ?? 29),
      addonYearlyPriceInr: Number(d.addonYearlyPriceInr ?? 799),
      trialDays: Number(d.trialDays ?? 3),
    };
  } catch {
    return null;
  }
}

export async function submitSubscriptionRequest(params: {
  shop: ShopAccount;
  ownerName: string;
  shopName: string;
  phone: string;
  address: string;
  planRequested: PaidPlanOption;
  paymentMethodNote: string;
}): Promise<SubscriptionRequest> {
  const requestId = generateSafeId('REQ');
  const path = `subscriptionRequests/${requestId}`;
  const reqRef = doc(db, 'subscriptionRequests', requestId);

  const cleanOwner = clampStr(
    params.ownerName || params.shop.ownerName,
    BLUEPRINT_LIMITS.ownerNameMax
  );
  const cleanShopName = clampStr(
    params.shopName || params.shop.shopName,
    BLUEPRINT_LIMITS.shopNameMax
  );
  const cleanPhone = clampStr(
    params.phone || params.shop.phone,
    BLUEPRINT_LIMITS.phoneMax
  );
  const cleanAddress = clampStr(
    params.address || params.shop.address,
    BLUEPRINT_LIMITS.addressMax
  );
  const cleanNote = clampStr(
    params.paymentMethodNote,
    BLUEPRINT_LIMITS.paymentNoteMax
  );

  const distCode = normalizeDistributorCode(params.shop.distributorCode || '');
  const distUid = clampStr(params.shop.distributorUid || '', BLUEPRINT_LIMITS.uidMax);

  try {
    await setDoc(reqRef, {
      requestId,
      shopUid: params.shop.uid,
      shopEmail: clampStr(params.shop.email, BLUEPRINT_LIMITS.emailMax),
      ownerName: cleanOwner,
      shopName: cleanShopName,
      phone: cleanPhone,
      address: cleanAddress,
      planRequested: params.planRequested,
      paymentMethodNote: cleanNote,
      status: 'pending',
      adminNote: '',
      distributorCode: distCode,
      distributorUid: distUid,
      submittedByRole: 'shop',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(reqRef);
    return snap.exists()
      ? mapRequestDoc(snap.data(), snap.id)
      : {
          requestId,
          shopUid: params.shop.uid,
          shopEmail: params.shop.email,
          ownerName: cleanOwner,
          shopName: cleanShopName,
          phone: cleanPhone,
          address: cleanAddress,
          planRequested: params.planRequested,
          paymentMethodNote: cleanNote,
          status: 'pending',
          adminNote: '',
          distributorCode: distCode,
          distributorUid: distUid,
          submittedByRole: 'shop',
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
        };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchMySubscriptionRequests(
  uid: string
): Promise<SubscriptionRequest[]> {
  const path = 'subscriptionRequests';
  try {
    const q = query(
      collection(db, path),
      where('shopUid', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapRequestDoc(d.data(), d.id))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function computeEffectiveAccess(
  shop: ShopAccount | null,
  isAdmin: boolean,
  nowMs = Date.now()
): EffectiveAccessState {
  if (isAdmin) {
    return {
      allowed: true,
      state: 'admin',
      remainingMs: Number.MAX_SAFE_INTEGER,
      trialEndsAtMs: 0,
      activeEndsAtMs: 0,
    };
  }
  if (!shop) {
    return {
      allowed: false,
      state: 'expired',
      remainingMs: 0,
      trialEndsAtMs: 0,
      activeEndsAtMs: 0,
    };
  }
  if (shop.status === 'suspended') {
    return {
      allowed: false,
      state: 'suspended',
      remainingMs: 0,
      trialEndsAtMs: 0,
      activeEndsAtMs: 0,
    };
  }

  const trialEndsAtMs = shop.createdAtMs + TRIAL_DURATION_DAYS * DAY_MS;
  const activeEndsAtMs = shop.subscriptionExpiresAtMs;

  if (shop.status === 'active' && activeEndsAtMs > nowMs) {
    return {
      allowed: true,
      state: 'active',
      remainingMs: activeEndsAtMs - nowMs,
      trialEndsAtMs,
      activeEndsAtMs,
    };
  }

  if (shop.status === 'trial' && nowMs < trialEndsAtMs) {
    return {
      allowed: true,
      state: 'trial',
      remainingMs: trialEndsAtMs - nowMs,
      trialEndsAtMs,
      activeEndsAtMs,
    };
  }

  return {
    allowed: false,
    state: 'expired',
    remainingMs: 0,
    trialEndsAtMs,
    activeEndsAtMs,
  };
}

// ---------- Admin API Functions ----------

export async function adminListShops(): Promise<ShopAccount[]> {
  const path = 'shops';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapShopDoc(d.data(), d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListRequests(): Promise<SubscriptionRequest[]> {
  const path = 'subscriptionRequests';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapRequestDoc(d.data(), d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateShopSubscription(
  uid: string,
  updates: {
    status: ShopStatus;
    planName: PlanName;
    subscriptionExpiresAtMs: number;
  }
): Promise<void> {
  const path = `shops/${uid}`;
  try {
    await updateDoc(doc(db, 'shops', uid), {
      status: updates.status,
      planName: updates.planName,
      subscriptionExpiresAtMs: Math.max(0, Math.round(updates.subscriptionExpiresAtMs)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateShopMaxDevices(
  uid: string,
  maxDevices: number
): Promise<void> {
  const path = `shops/${uid}`;
  const safeMax = clampInt(
    maxDevices,
    BLUEPRINT_LIMITS.maxDevicesMin,
    BLUEPRINT_LIMITS.maxDevicesMax,
    1
  );
  try {
    await updateDoc(doc(db, 'shops', uid), {
      maxDevices: safeMax,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminResetShopSessions(uid: string): Promise<number> {
  const sessions = await listShopDeviceSessions(uid);
  for (const s of sessions) {
    try {
      await deleteDoc(doc(db, 'shops', uid, 'sessions', s.deviceId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `shops/${uid}/sessions/${s.deviceId}`);
    }
  }
  return sessions.length;
}

export async function adminApproveRequest(params: {
  request: SubscriptionRequest;
  shop: ShopAccount | undefined;
  durationDays: number;
  planName: PlanName;
  adminNote: string;
}): Promise<void> {
  const now = Date.now();
  const baseStart =
    params.shop && params.shop.subscriptionExpiresAtMs > now
      ? params.shop.subscriptionExpiresAtMs
      : now;
  const newExpiry =
    baseStart + clampInt(params.durationDays, 1, 730, 30) * DAY_MS;

  const reqRef = doc(db, 'subscriptionRequests', params.request.requestId);
  const shopRef = doc(db, 'shops', params.request.shopUid);

  const batch = writeBatch(db);
  batch.update(reqRef, {
    status: 'approved',
    adminNote: clampStr(params.adminNote, BLUEPRINT_LIMITS.adminNoteMax),
    ownerName: clampStr(
      params.request.ownerName || params.shop?.ownerName || '',
      BLUEPRINT_LIMITS.ownerNameMax
    ),
    address: clampStr(
      params.request.address || params.shop?.address || '',
      BLUEPRINT_LIMITS.addressMax
    ),
    updatedAt: serverTimestamp(),
  });
  batch.update(shopRef, {
    status: 'active',
    planName: params.planName,
    subscriptionExpiresAtMs: newExpiry,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `subscriptionRequests/${params.request.requestId} + shops/${params.request.shopUid}`
    );
  }
}

export async function adminRejectRequest(
  request: SubscriptionRequest,
  adminNote: string
): Promise<void> {
  const path = `subscriptionRequests/${request.requestId}`;
  try {
    await updateDoc(doc(db, 'subscriptionRequests', request.requestId), {
      status: 'rejected',
      adminNote: clampStr(adminNote, BLUEPRINT_LIMITS.adminNoteMax),
      ownerName: clampStr(request.ownerName, BLUEPRINT_LIMITS.ownerNameMax),
      address: clampStr(request.address, BLUEPRINT_LIMITS.addressMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSaveAppConfig(config: AppConfig): Promise<void> {
  const path = 'appSettings/config';
  try {
    const monthlyPriceInr = clampInt(
      config.monthlyPriceInr,
      0,
      BLUEPRINT_LIMITS.priceMaxMonthly,
      199
    );
    const quarterlyPriceInr = clampInt(
      config.quarterlyPriceInr,
      0,
      BLUEPRINT_LIMITS.priceMaxQuarterly,
      499
    );
    const yearlyPriceInr = clampInt(
      config.yearlyPriceInr,
      0,
      BLUEPRINT_LIMITS.priceMaxYearly,
      1499
    );
    const addonMonthlyPriceInr = clampInt(
      config.addonMonthlyPriceInr,
      0,
      BLUEPRINT_LIMITS.priceMaxMonthly,
      29
    );
    const addonYearlyPriceInr = clampInt(
      config.addonYearlyPriceInr,
      0,
      BLUEPRINT_LIMITS.priceMaxYearly,
      799
    );
    const trialDays = clampInt(
      config.trialDays,
      BLUEPRINT_LIMITS.trialDaysMin,
      BLUEPRINT_LIMITS.trialDaysMax,
      3
    );

    const batch = writeBatch(db);
    batch.set(doc(db, 'appSettings', 'config'), {
      adminContactPhone: clampStr(
        config.adminContactPhone,
        BLUEPRINT_LIMITS.phoneMax
      ),
      upiId: clampStr(config.upiId, BLUEPRINT_LIMITS.upiMax),
      monthlyPriceInr,
      quarterlyPriceInr,
      yearlyPriceInr,
      addonMonthlyPriceInr,
      addonYearlyPriceInr,
      trialDays,
      supportNote: clampStr(config.supportNote, BLUEPRINT_LIMITS.supportNoteMax),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'publicSettings', 'pricing'), {
      monthlyPriceInr,
      quarterlyPriceInr,
      yearlyPriceInr,
      addonMonthlyPriceInr,
      addonYearlyPriceInr,
      trialDays,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------- Shop Print Rates & Earnings API Functions ----------

export function getLocalDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalMonthKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function mapShopRatesDoc(data: Record<string, unknown>, uid: string): ShopPrintRates {
  const bwSingle = Number(data.bwPageRateInr ?? DEFAULT_SHOP_RATES.bwPageRateInr);
  const colorSingle = Number(data.colorPageRateInr ?? DEFAULT_SHOP_RATES.colorPageRateInr);
  return {
    shopUid: String(data.shopUid ?? uid),
    idCardColorRateInr: Number(data.idCardColorRateInr ?? DEFAULT_SHOP_RATES.idCardColorRateInr),
    idCardBwRateInr: Number(data.idCardBwRateInr ?? DEFAULT_SHOP_RATES.idCardBwRateInr),
    bwPageRateInr: bwSingle,
    bwDoublePageRateInr: Number(
      data.bwDoublePageRateInr ?? Math.min(BLUEPRINT_LIMITS.rateMax, bwSingle * 2)
    ),
    colorPageRateInr: colorSingle,
    colorDoublePageRateInr: Number(
      data.colorDoublePageRateInr ?? Math.min(BLUEPRINT_LIMITS.rateMax, colorSingle * 2)
    ),
    passportSheetRateInr: Number(data.passportSheetRateInr ?? DEFAULT_SHOP_RATES.passportSheetRateInr),
    photoSheetRateInr: Number(data.photoSheetRateInr ?? DEFAULT_SHOP_RATES.photoSheetRateInr),
    ratesConfigured: Boolean(data.ratesConfigured ?? false),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

function mapEarningDoc(data: Record<string, unknown>, id: string): PrintEarningEntry {
  return {
    entryId: String(data.entryId ?? id),
    shopUid: String(data.shopUid ?? ''),
    shopName: String(data.shopName ?? ''),
    shopEmail: String(data.shopEmail ?? ''),
    customerName: String(data.customerName ?? ''),
    source: (data.source as PrintEarningSource) ?? 'studio',
    category: (data.category as PrintEarningCategory) ?? 'mixed',
    colorMode: data.colorMode === 'bw' ? 'bw' : 'color',
    sheetCount: Number(data.sheetCount ?? 1),
    itemSummary: String(data.itemSummary ?? ''),
    amountInr: Number(data.amountInr ?? 0),
    dayKey: String(data.dayKey ?? getLocalDayKey()),
    monthKey: String(data.monthKey ?? getLocalMonthKey()),
    createdAtMs: tsToMs(data.createdAt),
  };
}

export async function getShopRates(uid: string): Promise<ShopPrintRates> {
  const path = `shopRates/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'shopRates', uid));
    if (!snap.exists()) {
      return {
        shopUid: uid,
        ...DEFAULT_SHOP_RATES,
        updatedAtMs: Date.now(),
      };
    }
    return mapShopRatesDoc(snap.data(), snap.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveShopRates(
  uid: string,
  rates: Omit<ShopPrintRates, 'shopUid' | 'updatedAtMs'>
): Promise<ShopPrintRates> {
  const path = `shopRates/${uid}`;
  const payload = {
    shopUid: clampStr(uid, BLUEPRINT_LIMITS.uidMax),
    idCardColorRateInr: clampInt(rates.idCardColorRateInr, 0, BLUEPRINT_LIMITS.rateMax, 30),
    idCardBwRateInr: clampInt(rates.idCardBwRateInr, 0, BLUEPRINT_LIMITS.rateMax, 15),
    bwPageRateInr: clampInt(rates.bwPageRateInr, 0, BLUEPRINT_LIMITS.rateMax, 2),
    bwDoublePageRateInr: clampInt(rates.bwDoublePageRateInr, 0, BLUEPRINT_LIMITS.rateMax, 3),
    colorPageRateInr: clampInt(rates.colorPageRateInr, 0, BLUEPRINT_LIMITS.rateMax, 10),
    colorDoublePageRateInr: clampInt(rates.colorDoublePageRateInr, 0, BLUEPRINT_LIMITS.rateMax, 15),
    passportSheetRateInr: clampInt(rates.passportSheetRateInr, 0, BLUEPRINT_LIMITS.rateMax, 50),
    photoSheetRateInr: clampInt(rates.photoSheetRateInr, 0, BLUEPRINT_LIMITS.rateMax, 40),
    ratesConfigured: Boolean(rates.ratesConfigured),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'shopRates', uid), payload);
    return {
      ...payload,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordPrintEarning(params: {
  shop: ShopAccount;
  customerName: string;
  source: PrintEarningSource;
  category: PrintEarningCategory;
  colorMode: 'color' | 'bw';
  sheetCount: number;
  itemSummary: string;
  amountInr: number;
}): Promise<PrintEarningEntry> {
  const entryId = generateSafeId('ERN');
  const path = `earnings/${entryId}`;
  const now = new Date();
  const dayKey = getLocalDayKey(now);
  const monthKey = getLocalMonthKey(now);

  const payload = {
    entryId,
    shopUid: clampStr(params.shop.uid, BLUEPRINT_LIMITS.uidMax),
    shopName: clampStr(
      params.shop.shopName || params.shop.displayName || 'Print Shop',
      BLUEPRINT_LIMITS.shopNameMax
    ),
    shopEmail: clampStr(params.shop.email, BLUEPRINT_LIMITS.emailMax),
    customerName: clampStr(
      params.customerName || 'Walk-in Customer',
      BLUEPRINT_LIMITS.customerNameMax
    ),
    source: params.source,
    category: params.category,
    colorMode: (params.colorMode === 'bw' ? 'bw' : 'color') as 'color' | 'bw',
    sheetCount: clampInt(params.sheetCount, 1, BLUEPRINT_LIMITS.sheetCountMax, 1),
    itemSummary: clampStr(params.itemSummary || 'Print Job', BLUEPRINT_LIMITS.itemSummaryMax),
    amountInr: clampInt(params.amountInr, 0, BLUEPRINT_LIMITS.amountMax, 0),
    dayKey,
    monthKey,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'earnings', entryId), payload);
    return {
      ...payload,
      createdAtMs: now.getTime(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listShopEarningsByMonth(
  uid: string,
  monthKey: string
): Promise<PrintEarningEntry[]> {
  const path = 'earnings';
  const safeMonth = BLUEPRINT_LIMITS.monthKeyPattern.test(monthKey)
    ? monthKey
    : getLocalMonthKey();
  try {
    const q = query(
      collection(db, path),
      where('shopUid', '==', uid),
      where('monthKey', '==', safeMonth),
      limit(400)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapEarningDoc(d.data(), d.id))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deletePrintEarning(entryId: string): Promise<void> {
  const path = `earnings/${entryId}`;
  try {
    await deleteDoc(doc(db, 'earnings', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminListShopRates(): Promise<ShopPrintRates[]> {
  const path = 'shopRates';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapShopRatesDoc(d.data(), d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListEarningsByMonth(
  monthKey: string
): Promise<PrintEarningEntry[]> {
  const path = 'earnings';
  const safeMonth = BLUEPRINT_LIMITS.monthKeyPattern.test(monthKey)
    ? monthKey
    : getLocalMonthKey();
  try {
    const q = query(
      collection(db, path),
      where('monthKey', '==', safeMonth),
      limit(500)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapEarningDoc(d.data(), d.id))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---------- Distributor / Reseller API Functions ----------

export async function getOrClaimDistributorAccount(
  user: User
): Promise<DistributorAccount | null> {
  if (!user.emailVerified || !user.email) return null;
  const distRef = doc(db, 'distributors', user.uid);
  try {
    const existingSnap = await getDoc(distRef);
    if (existingSnap.exists()) {
      return mapDistributorAccountDoc(existingSnap.data(), existingSnap.id);
    }
  } catch {
    return null;
  }

  const normalizedEmail = user.email.trim().toLowerCase();
  const inviteId = await computeDistributorInviteId(normalizedEmail);
  const inviteRef = doc(db, 'distributorInvites', inviteId);
  let inviteSnap;
  try {
    inviteSnap = await getDoc(inviteRef);
  } catch {
    return null;
  }
  if (!inviteSnap.exists()) return null;

  const invite = mapDistributorInviteDoc(inviteSnap.data(), inviteSnap.id);
  if (invite.status !== 'active' || invite.email !== normalizedEmail) {
    return null;
  }

  const codeRef = doc(db, 'distributorCodes', invite.code);
  const batch = writeBatch(db);
  batch.set(distRef, {
    uid: user.uid,
    inviteId: invite.inviteId,
    email: normalizedEmail,
    name: clampStr(invite.name, BLUEPRINT_LIMITS.ownerNameMax),
    phone: clampStr(invite.phone, BLUEPRINT_LIMITS.phoneMax),
    code: invite.code,
    commissionPct: invite.commissionPct,
    wholesaleMonthlyInr: invite.wholesaleMonthlyInr,
    wholesaleQuarterlyInr: invite.wholesaleQuarterlyInr,
    wholesaleYearlyInr: invite.wholesaleYearlyInr,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(inviteRef, {
    claimedUid: user.uid,
    updatedAt: serverTimestamp(),
  });
  batch.update(codeRef, {
    distributorUid: user.uid,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    const claimed = await getDoc(distRef);
    if (claimed.exists()) {
      return mapDistributorAccountDoc(claimed.data(), claimed.id);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `distributors/${user.uid}`);
  }
  return null;
}

export async function adminListDistributors(): Promise<DistributorInvite[]> {
  const path = 'distributorInvites';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDistributorInviteDoc(d.data(), d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveDistributor(params: {
  email: string;
  name: string;
  phone: string;
  code: string;
  commissionPct: number;
  wholesaleMonthlyInr: number;
  wholesaleQuarterlyInr: number;
  wholesaleYearlyInr?: number;
  status: DistributorStatus;
  existing?: DistributorInvite | null;
}): Promise<DistributorInvite> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = clampStr(params.name, BLUEPRINT_LIMITS.ownerNameMax);
  const cleanPhone = clampStr(params.phone, BLUEPRINT_LIMITS.phoneMax);
  const cleanCode = normalizeDistributorCode(params.code);
  const commissionPct = clampInt(
    params.commissionPct,
    0,
    BLUEPRINT_LIMITS.commissionPctMax,
    20
  );
  const wholesaleMonthlyInr = clampInt(
    params.wholesaleMonthlyInr,
    0,
    BLUEPRINT_LIMITS.priceMaxMonthly,
    0
  );
  const wholesaleQuarterlyInr = clampInt(
    params.wholesaleQuarterlyInr,
    0,
    BLUEPRINT_LIMITS.priceMaxQuarterly,
    0
  );
  const wholesaleYearlyInr = clampInt(
    params.wholesaleYearlyInr ?? params.existing?.wholesaleYearlyInr ?? 0,
    0,
    BLUEPRINT_LIMITS.priceMaxYearly,
    0
  );
  const status: DistributorStatus =
    params.status === 'suspended' ? 'suspended' : 'active';

  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid Google email address.');
  }
  if (!cleanName || cleanName.length < 2) {
    throw new Error('Please enter distributor name.');
  }
  if (!BLUEPRINT_LIMITS.distributorCodePattern.test(cleanCode)) {
    throw new Error('Referral code must be 3–24 chars (A-Z, 0-9, _ or -).');
  }

  const inviteId = params.existing?.inviteId || (await computeDistributorInviteId(cleanEmail));
  const inviteRef = doc(db, 'distributorInvites', inviteId);
  const codeRef = doc(db, 'distributorCodes', cleanCode);

  // Prevent accidentally hijacking another distributor's code
  if (!params.existing || params.existing.code !== cleanCode) {
    const codeSnap = await getDoc(codeRef);
    if (codeSnap.exists()) {
      throw new Error(`Code "${cleanCode}" is already taken by another distributor.`);
    }
  }

  const claimedUid = params.existing?.claimedUid || '';
  const batch = writeBatch(db);

  if (params.existing) {
    batch.update(inviteRef, {
      name: cleanName,
      phone: cleanPhone,
      code: cleanCode,
      commissionPct,
      wholesaleMonthlyInr,
      wholesaleQuarterlyInr,
      wholesaleYearlyInr,
      status,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(inviteRef, {
      inviteId,
      email: clampStr(cleanEmail, BLUEPRINT_LIMITS.emailMax),
      name: cleanName,
      phone: cleanPhone,
      code: cleanCode,
      commissionPct,
      wholesaleMonthlyInr,
      wholesaleQuarterlyInr,
      wholesaleYearlyInr,
      status,
      claimedUid: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(codeRef, {
    code: cleanCode,
    distributorUid: claimedUid,
    distributorName: cleanName,
    status,
    updatedAt: serverTimestamp(),
  });

  if (claimedUid) {
    const distRef = doc(db, 'distributors', claimedUid);
    batch.update(distRef, {
      name: cleanName,
      phone: cleanPhone,
      code: cleanCode,
      commissionPct,
      wholesaleMonthlyInr,
      wholesaleQuarterlyInr,
      wholesaleYearlyInr,
      status,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      inviteId,
      email: cleanEmail,
      name: cleanName,
      phone: cleanPhone,
      code: cleanCode,
      commissionPct,
      wholesaleMonthlyInr,
      wholesaleQuarterlyInr,
      wholesaleYearlyInr,
      status,
      claimedUid,
      createdAtMs: params.existing?.createdAtMs || Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `distributorInvites/${inviteId}`);
  }
}

export async function adminSetDistributorStatus(
  invite: DistributorInvite,
  status: DistributorStatus
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'distributorInvites', invite.inviteId), {
    status,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'distributorCodes', invite.code), {
    status,
    updatedAt: serverTimestamp(),
  });
  if (invite.claimedUid) {
    batch.update(doc(db, 'distributors', invite.claimedUid), {
      status,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `distributorInvites/${invite.inviteId}`
    );
  }
}

export async function distributorListMyShops(
  distributorCode: string
): Promise<ShopAccount[]> {
  const cleanCode = normalizeDistributorCode(distributorCode);
  if (!BLUEPRINT_LIMITS.distributorCodePattern.test(cleanCode)) return [];
  const path = 'shops';
  try {
    const q = query(
      collection(db, path),
      where('distributorCode', '==', cleanCode),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapShopDoc(d.data(), d.id))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function distributorListMyRequests(
  distributorCode: string
): Promise<SubscriptionRequest[]> {
  const cleanCode = normalizeDistributorCode(distributorCode);
  if (!BLUEPRINT_LIMITS.distributorCodePattern.test(cleanCode)) return [];
  const path = 'subscriptionRequests';
  try {
    const q = query(
      collection(db, path),
      where('distributorCode', '==', cleanCode),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapRequestDoc(d.data(), d.id))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function distributorSubmitActivationRequest(params: {
  distributor: DistributorAccount;
  shop: ShopAccount;
  planRequested: PaidPlanOption;
  paymentMethodNote: string;
}): Promise<SubscriptionRequest> {
  const requestId = generateSafeId('REQ');
  const path = `subscriptionRequests/${requestId}`;
  const reqRef = doc(db, 'subscriptionRequests', requestId);
  const cleanNote = clampStr(
    params.paymentMethodNote || `Submitted by Distributor ${params.distributor.code}`,
    BLUEPRINT_LIMITS.paymentNoteMax
  );
  const payload = {
    requestId,
    shopUid: params.shop.uid,
    shopEmail: clampStr(params.shop.email, BLUEPRINT_LIMITS.emailMax),
    ownerName: clampStr(
      params.shop.ownerName || params.shop.displayName,
      BLUEPRINT_LIMITS.ownerNameMax
    ),
    shopName: clampStr(params.shop.shopName, BLUEPRINT_LIMITS.shopNameMax),
    phone: clampStr(params.shop.phone, BLUEPRINT_LIMITS.phoneMax),
    address: clampStr(params.shop.address, BLUEPRINT_LIMITS.addressMax),
    planRequested: params.planRequested,
    paymentMethodNote: cleanNote,
    status: 'pending' as const,
    adminNote: '',
    distributorCode: params.distributor.code,
    distributorUid: params.distributor.uid,
    submittedByRole: 'distributor' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(reqRef, payload);
    return {
      ...payload,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
