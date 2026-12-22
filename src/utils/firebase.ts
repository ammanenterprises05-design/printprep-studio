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
  getDocFromServer,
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
let pendingFreshLoginClaim = false;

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
  addonMonthlyPriceInr: 99,
  addonYearlyPriceInr: 799,
  trialDays: 3,
  supportNote:
    'Transfer via GPay / PhonePe / Cash and submit a Manual Activation Request, or enter an Activation Code shared by Admin.',
};

export const DEFAULT_SHOP_RATES: Omit<ShopPrintRates, 'shopUid' | 'updatedAtMs'> = {
  idCardColorRateInr: 30,
  idCardBwRateInr: 15,
  bwPageRateInr: 2,
  colorPageRateInr: 10,
  passportSheetRateInr: 50,
  photoSheetRateInr: 40,
  ratesConfigured: false,
};

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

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
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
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

  try {
    await updateDoc(doc(db, 'shops', uid), {
      ownerName: cleanOwner,
      shopName: cleanShop,
      phone: cleanPhone,
      address: cleanAddr,
      displayName: clampStr(profile.displayName || cleanOwner, BLUEPRINT_LIMITS.displayNameMax),
      profileCompleted: completed,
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
    return {
      adminContactPhone: String(d.adminContactPhone ?? ''),
      upiId: String(d.upiId ?? ''),
      monthlyPriceInr: Number(d.monthlyPriceInr ?? 199),
      quarterlyPriceInr: Number(d.quarterlyPriceInr ?? 499),
      yearlyPriceInr: Number(d.yearlyPriceInr ?? 1499),
      addonMonthlyPriceInr: Number(d.addonMonthlyPriceInr ?? 99),
      addonYearlyPriceInr: Number(d.addonYearlyPriceInr ?? 799),
      trialDays: Number(d.trialDays ?? 3),
      supportNote: String(d.supportNote ?? DEFAULT_APP_CONFIG.supportNote),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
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
    await setDoc(doc(db, 'appSettings', 'config'), {
      adminContactPhone: clampStr(
        config.adminContactPhone,
        BLUEPRINT_LIMITS.phoneMax
      ),
      upiId: clampStr(config.upiId, BLUEPRINT_LIMITS.upiMax),
      monthlyPriceInr: clampInt(
        config.monthlyPriceInr,
        0,
        BLUEPRINT_LIMITS.priceMaxMonthly,
        199
      ),
      quarterlyPriceInr: clampInt(
        config.quarterlyPriceInr,
        0,
        BLUEPRINT_LIMITS.priceMaxQuarterly,
        499
      ),
      yearlyPriceInr: clampInt(
        config.yearlyPriceInr,
        0,
        BLUEPRINT_LIMITS.priceMaxYearly,
        1499
      ),
      addonMonthlyPriceInr: clampInt(
        config.addonMonthlyPriceInr,
        0,
        BLUEPRINT_LIMITS.priceMaxMonthly,
        99
      ),
      addonYearlyPriceInr: clampInt(
        config.addonYearlyPriceInr,
        0,
        BLUEPRINT_LIMITS.priceMaxYearly,
        799
      ),
      trialDays: clampInt(
        config.trialDays,
        BLUEPRINT_LIMITS.trialDaysMin,
        BLUEPRINT_LIMITS.trialDaysMax,
        3
      ),
      supportNote: clampStr(config.supportNote, BLUEPRINT_LIMITS.supportNoteMax),
      updatedAt: serverTimestamp(),
    });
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
  return {
    shopUid: String(data.shopUid ?? uid),
    idCardColorRateInr: Number(data.idCardColorRateInr ?? DEFAULT_SHOP_RATES.idCardColorRateInr),
    idCardBwRateInr: Number(data.idCardBwRateInr ?? DEFAULT_SHOP_RATES.idCardBwRateInr),
    bwPageRateInr: Number(data.bwPageRateInr ?? DEFAULT_SHOP_RATES.bwPageRateInr),
    colorPageRateInr: Number(data.colorPageRateInr ?? DEFAULT_SHOP_RATES.colorPageRateInr),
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
    colorPageRateInr: clampInt(rates.colorPageRateInr, 0, BLUEPRINT_LIMITS.rateMax, 10),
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
