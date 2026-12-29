import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  ClipboardPaste,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  FolderCheck,
  FolderSearch,
  Images,
  IndianRupee,
  KeyRound,
  Languages,
  Loader2,
  LogOut,
  MapPin,
  MessageCircle,
  Phone,
  Play,
  Printer,
  QrCode,
  Shield,
  Store,
  Trash2,
  Upload,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_TRANSFORM,
  type AppConfig,
  type AppMode,
  type ExcelSettings,
  type ExcelSheetParsed,
  type IdCardSettings,
  type DeviceSession,
  type DistributorAccount,
  type IdCardSide,
  type ImageTransform,
  type Lang,
  type LiveCustomerJobMeta,
  type PaperSize,
  type PassportPhotoSettings,
  type PdfDocumentItem,
  type PdfSettings,
  type PhotoItem,
  type PhotoLayoutPreset,
  type PhotoSettings,
  type PreparedA4Sheet,
  type PrintEarningCategory,
  type ShopAccount,
  type ShopPrintRates,
} from './types/print';
import { TRANSLATIONS } from './utils/i18n';
import {
  auth,
  captureReferralCodeFromUrl,
  checkIsAdmin,
  claimDeviceSession,
  computeEffectiveAccess,
  DEFAULT_APP_CONFIG,
  DEFAULT_SHOP_RATES,
  ensureShopAccount,
  getAppConfig,
  getLocalDayKey,
  getLocalMonthKey,
  getOrClaimDistributorAccount,
  getPublicPricing,
  getShopRates,
  isOfflineFirestoreError,
  listShopEarningsByMonth,
  recordPrintEarning,
  releaseDeviceSession,
  retryFirestoreConnection,
  signOutUser,
  subscribeToOwnDeviceSession,
  subscribeToShopAccount,
  updateShopProfile,
  updateShopQrOptions,
} from './utils/firebase';
import {
  loadImageElement,
  readFileAsDataUrl,
  renderTransformedImage,
} from './utils/imageProcessing';
import {
  buildExcelA4Sheets,
  buildIdCardA4Sheets,
  buildMultiPdfA4Sheets,
  buildPassportPhotoSheets,
  buildPhotoA4Sheets,
  detectPdfPaperSize,
  exportActiveModesToZipBlob,
  exportSheetsToPdfBlob,
  loadPdfWithSignatureInfo,
  parseExcelFile,
  renderPdfPageAsImage,
  type BatchModeExportEntry,
  type BatchZipFormat,
} from './utils/pdfTools';
import { calculateWorkspaceBill } from './utils/pricing';
import { IdCardStudio } from './components/IdCardStudio';
import { PdfStudio } from './components/PdfStudio';
import { ExcelStudio } from './components/ExcelStudio';
import { PassportPhotoStudio } from './components/PassportPhotoStudio';
import { PhotoStudio } from './components/PhotoStudio';
import { A4PreviewPanel } from './components/A4PreviewPanel';
import type {
  DesktopDirectPrintTarget,
  PrintEarningSubmission,
} from './components/PrintModal';
import { AuthGate } from './components/AuthGate';
import { LandingPage } from './components/LandingPage';
import type { ActiveModeSummary } from './components/BatchExportModal';
import { LiveInboxPanel } from './components/LiveInboxPanel';
import { OfflineIndicator } from './components/OfflineIndicator';

const GuideModal = lazy(() =>
  import('./components/GuideModal').then((m) => ({ default: m.GuideModal }))
);
const PrintModal = lazy(() =>
  import('./components/PrintModal').then((m) => ({ default: m.PrintModal }))
);
const PaymentConfirmModal = lazy(() =>
  import('./components/PaymentConfirmModal').then((m) => ({
    default: m.PaymentConfirmModal,
  }))
);
const PdfPasswordModal = lazy(() =>
  import('./components/PdfPasswordModal').then((m) => ({
    default: m.PdfPasswordModal,
  }))
);
const SubscriptionModal = lazy(() =>
  import('./components/SubscriptionModal').then((m) => ({
    default: m.SubscriptionModal,
  }))
);
const AdminPanel = lazy(() =>
  import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);
const DistributorPanel = lazy(() =>
  import('./components/DistributorPanel').then((m) => ({
    default: m.DistributorPanel,
  }))
);
const ShopOnboardingModal = lazy(() =>
  import('./components/ShopOnboardingModal').then((m) => ({
    default: m.ShopOnboardingModal,
  }))
);
const BatchExportModal = lazy(() =>
  import('./components/BatchExportModal').then((m) => ({
    default: m.BatchExportModal,
  }))
);
const CustomerSendPage = lazy(() =>
  import('./components/CustomerSendPage').then((m) => ({
    default: m.CustomerSendPage,
  }))
);
const ShopQrModal = lazy(() =>
  import('./components/ShopQrModal').then((m) => ({ default: m.ShopQrModal }))
);
const ShopEarningsModal = lazy(() =>
  import('./components/ShopEarningsModal').then((m) => ({
    default: m.ShopEarningsModal,
  }))
);
const XeroxCounterModal = lazy(() =>
  import('./components/XeroxCounterModal').then((m) => ({
    default: m.XeroxCounterModal,
  }))
);
import {
  clearCustomerPwaMode,
  isCustomerPwaMode,
  loadLastDeskContext,
  loadLastDeskContextSync,
  type SavedDeskContext,
} from './utils/shareTargetStore';
import {
  base64ToUint8Array,
  classifyLiveFiles,
  clearDeskJobs,
  connectDeskInboxSocket,
  consumeDeskJob,
  deleteDeskJob,
  getCustomerSendParamsFromUrl,
  getLiveFileBytes,
  inferSuggestedMode,
  isExcelLiveFile,
  isImageLiveFile,
  isPdfLiveFile,
  isWordLiveFile,
  liveFilesToPhotoItems,
  liveFileToDataUrl,
  liveFileToExcelSheets,
  liveFileToIdCardSide,
  liveFileToPdfData,
  playNewJobChime,
  pushDeskQrSettings,
  uint8ToBase64,
} from './utils/deskTransfer';
import {
  clearSavedWatchHandle,
  loadSavedWatchHandle,
  pickWatchDirectory,
  queryWatchPermission,
  requestWatchPermission,
  saveWatchHandle,
  scanNewWatchFiles,
  seedInitialWatchFiles,
  type WatchDirectoryHandle,
} from './utils/folderWatcher';

function formatCompactDuration(ms: number): string {
  if (ms <= 0) return '0h';
  const totalHours = Math.floor(ms / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return days > 0 ? `${days}d ${hours}h` : `${Math.max(1, hours)}h`;
}

export default function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [mode, setMode] = useState<AppMode>('idcard');
  const [paperSize, setPaperSize] = useState<PaperSize>('A4');
  const [guideOpen, setGuideOpen] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printModalSheets, setPrintModalSheets] = useState<PreparedA4Sheet[] | null>(null);
  const [printModalIsBatchAll, setPrintModalIsBatchAll] = useState(false);
  const [printModalSinglePdfDocId, setPrintModalSinglePdfDocId] = useState<string | null>(null);
  const [printSheets, setPrintSheets] = useState<PreparedA4Sheet[] | null>(null);
  const [printJobSeq, setPrintJobSeq] = useState(0);
  const printJobSeqRef = useRef(0);
  const activeAfterPrintRef = useRef<(() => void) | null>(null);
  const activeBeforePrintRef = useRef<(() => void) | null>(null);
  const activePrintRetryTimerRef = useRef<number | null>(null);
  const [pendingPayment, setPendingPayment] = useState<{
    amountInr: number;
    colorMode: 'color' | 'bw';
    sheetCount: number;
    category: PrintEarningCategory;
    itemSummary: string;
    customerName: string;
    source: 'qr' | 'studio';
    autoClearAfterPrint: boolean;
    printedMode: AppMode;
    wasBatchAll: boolean;
    remainingActiveAfterThis: AppMode[];
    singlePdfDocId?: string | null;
  } | null>(null);
  const [savingPendingPayment, setSavingPendingPayment] = useState(false);
  const mixedFileInputRef = useRef<HTMLInputElement>(null);

  // Auth, 3-Day Trial, Subscription, Shop Rates & Admin State
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [shopAccount, setShopAccount] = useState<ShopAccount | null>(null);
  const [appConfig, setAppConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  useEffect(() => {
    let active = true;
    void getPublicPricing().then((pricing) => {
      if (!active || !pricing) return;
      setAppConfig((prev) => ({
        ...prev,
        ...pricing,
      }));
    });
    return () => {
      active = false;
    };
  }, []);
  const [shopRates, setShopRates] = useState<ShopPrintRates>(() => ({
    shopUid: '',
    ...DEFAULT_SHOP_RATES,
    updatedAtMs: 0,
  }));
  const [todayEarningsTotal, setTodayEarningsTotal] = useState<number>(0);
  const [earningsModalOpen, setEarningsModalOpen] = useState(false);
  const [earningsModalTab, setEarningsModalTab] = useState<'report' | 'rates'>('report');
  const [xeroxModalOpen, setXeroxModalOpen] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [activeDeviceId, setActiveDeviceId] = useState<string>('');
  const [deviceLimitBlocked, setDeviceLimitBlocked] = useState<{
    sessions: DeviceSession[];
    maxDevices: number;
  } | null>(null);
  const [deviceActionBusy, setDeviceActionBusy] = useState(false);
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [adminViewOpen, setAdminViewOpen] = useState(false);
  const [distributorAccount, setDistributorAccount] =
    useState<DistributorAccount | null>(null);
  const [batchExportOpen, setBatchExportOpen] = useState(false);

  // Shop Counter QR & Live Customer Inbox State
  const [customerRouteParams] = useState(() => getCustomerSendParamsFromUrl());
  const [studioOverride] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = new URLSearchParams(window.location.search);
    return p.get('studio') === '1' || p.get('admin') === '1';
  });
  const [adminLinkRequested, setAdminLinkRequested] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('admin') === '1';
  });
  const [sharedTargetLaunch, setSharedTargetLaunch] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('shared') === '1';
  });
  const [sharedDeskLoading, setSharedDeskLoading] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      !getCustomerSendParamsFromUrl() &&
      new URLSearchParams(window.location.search).get('shared') === '1'
    );
  });
  const [sharedFallbackDesk, setSharedFallbackDesk] = useState<SavedDeskContext | null>(null);
  const [customerHomeDesk, setCustomerHomeDesk] = useState<SavedDeskContext | null>(() => {
    if (typeof window === 'undefined') return null;
    if (getCustomerSendParamsFromUrl()) return null;
    const params = new URLSearchParams(window.location.search);
    if (params.get('shared') === '1' || params.get('studio') === '1' || params.get('admin') === '1') return null;
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    return isStandalone && isCustomerPwaMode() ? loadLastDeskContextSync() : null;
  });
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [customerPreviewOpen, setCustomerPreviewOpen] = useState(false);
  const [deskConnected, setDeskConnected] = useState(false);
  const [liveJobs, setLiveJobs] = useState<LiveCustomerJobMeta[]>([]);
  const [loadingJobId, setLoadingJobId] = useState<string | null>(null);
  const [activeJobCustomerName, setActiveJobCustomerName] = useState<string | null>(null);
  const [activeJobPrintColor, setActiveJobPrintColor] = useState<'color' | 'bw'>('bw');
  const [activeJobHasExplicitColor, setActiveJobHasExplicitColor] = useState<boolean>(false);
  const [activeJobCopies, setActiveJobCopies] = useState<number>(1);
  const [billToast, setBillToast] = useState<string | null>(null);
  const [intakeNotice, setIntakeNotice] = useState<string | null>(null);
  const intakeTimerRef = useRef<number | null>(null);

  // Watch Downloads Folder + Global Ctrl+V Paste + Workspace Drag-Drop State
  const [watchHandle, setWatchHandle] = useState<WatchDirectoryHandle | null>(null);
  const [watchFolderName, setWatchFolderName] = useState<string | null>(null);
  const [watchActive, setWatchActive] = useState(false);
  const [watchNeedsResume, setWatchNeedsResume] = useState(false);
  const watchStartedAtRef = useRef<number>(0);
  const watchSeenKeysRef = useRef<Set<string>>(new Set());
  const watchScanningRef = useRef<boolean>(false);
  const studioDragDepthRef = useRef<number>(0);
  const [studioDragging, setStudioDragging] = useState(false);

  // Desktop App (Electron) embedded WhatsApp Web split-pane bridge
  const [isDesktopApp] = useState<boolean>(() =>
    typeof window !== 'undefined' && Boolean(window.printprepDesktop?.isDesktop)
  );
  const [showLoginView, setShowLoginView] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const isDesktop = Boolean(window.printprepDesktop?.isDesktop);
    const params = new URLSearchParams(window.location.search);
    return isDesktop || params.get('studio') === '1' || params.get('login') === '1';
  });
  const [desktopWaVisible, setDesktopWaVisible] = useState<boolean>(true);
  const [waQueueMode, setWaQueueMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('printprep_wa_queue_mode') === '1';
    } catch {
      return false;
    }
  });
  const waQueueModeRef = useRef<boolean>(waQueueMode);
  waQueueModeRef.current = waQueueMode;

  const [waAutoGrab, setWaAutoGrab] = useState<boolean>(() => {
    try {
      return localStorage.getItem('printprep_wa_auto_grab') === '1';
    } catch {
      return false;
    }
  });
  const [waGrabBusy, setWaGrabBusy] = useState<boolean>(false);
  const [waQueueItems, setWaQueueItems] = useState<
    Array<{
      id: string;
      customerName: string;
      files: File[];
      receivedAtMs: number;
    }>
  >([]);

  // 1. ID Card State
  const [idFront, setIdFront] = useState<IdCardSide | null>(null);
  const [idBack, setIdBack] = useState<IdCardSide | null>(null);
  const [idSettings, setIdSettings] = useState<IdCardSettings>({
    sizePreset: 'large',
    scalePct: 140,
    layoutPreset: 'vertical',
    copies: 1,
    showCutMarks: false,
    showLabels: false,
    gapMm: 12,
  });

  // 2. Multi-PDF Selector State
  const [pdfDocs, setPdfDocs] = useState<PdfDocumentItem[]>([]);
  const pdfDocsRef = useRef<PdfDocumentItem[]>([]);
  useEffect(() => {
    pdfDocsRef.current = pdfDocs;
  }, [pdfDocs]);
  const checkedPaperDocIdsRef = useRef<Set<string>>(new Set());
  const [pdfSettings, setPdfSettings] = useState<PdfSettings>({
    pagesPerSheet: 1,
    filter: 'original',
    trimMarginPct: 0,
    showBorders: false,
  });

  // Auto-detect A3 PDFs from ANY source (upload, WhatsApp, QR, unlock) without fighting manual A4 override
  useEffect(() => {
    const activeIds = new Set(pdfDocs.map((d) => d.id));
    for (const id of checkedPaperDocIdsRef.current) {
      if (!activeIds.has(id)) {
        checkedPaperDocIdsRef.current.delete(id);
      }
    }

    let foundA3 = false;
    for (const docItem of pdfDocs) {
      if (checkedPaperDocIdsRef.current.has(docItem.id)) continue;
      checkedPaperDocIdsRef.current.add(docItem.id);
      if (detectPdfPaperSize(docItem.pages) === 'A3') {
        foundA3 = true;
      }
    }

    if (foundA3 && paperSize !== 'A3') {
      setPaperSize('A3');
      setBillToast(
        lang === 'ta'
          ? 'A3 PDF கண்டறியப்பட்டது · A3-க்கு மாற்றப்பட்டது'
          : 'A3 PDF detected · Switched to A3'
      );
      setTimeout(() => setBillToast(null), 3500);
    }
  }, [pdfDocs, paperSize, lang]);

  // 3. Excel State
  const [excelFileName, setExcelFileName] = useState('');
  const [excelSheets, setExcelSheets] = useState<ExcelSheetParsed[]>([]);
  const [activeExcelIdx, setActiveExcelIdx] = useState(0);
  const [excelSettings, setExcelSettings] = useState<ExcelSettings>({
    orientation: 'auto',
    fitAllColumns: true,
    fitEntireSheet: false,
    fillFullPage: false,
    repeatHeader: false,
    showGridlines: false,
    fontScale: 1,
    marginMm: 10,
  });

  // 4. Passport & Photo Print State
  const [passportPhotos, setPassportPhotos] = useState<PhotoItem[]>([]);
  const [passportSettings, setPassportSettings] = useState<PassportPhotoSettings>({
    presetId: 'in-passport',
    customWidthMm: 35,
    customHeightMm: 45,
    sheetSize: '4x6',
    orientation: 'auto',
    gapMm: 2,
    marginMm: 2,
    showCutMarks: true,
    showBorder: true,
    packOnSingleSheet: false,
  });

  // 5. Multi-Photo State
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [photoSettings, setPhotoSettings] = useState<PhotoSettings>({
    sheetSize: 'A4',
    preset: '4-up',
    photoSizePreset: 'auto-grid',
    customWidthMm: 90,
    customHeightMm: 130,
    fitMode: 'contain',
    showCutMarks: false,
    marginMm: 8,
    gapMm: 6,
  });

  // Live A4 Preview Output & Workspace Status
  const [preparedSheets, setPreparedSheets] = useState<PreparedA4Sheet[]>([]);
  const [building, setBuilding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [printedModes, setPrintedModes] = useState<AppMode[]>([]);
  const [allottedSourceLabel, setAllottedSourceLabel] = useState<string | null>(null);
  const [pendingPdfUnlocks, setPendingPdfUnlocks] = useState<
    Array<{
      id: string;
      fileName: string;
      bytes: Uint8Array;
      target: 'pdf' | 'idcard';
      side?: 'front' | 'back';
      bwTone?: boolean;
    }>
  >([]);
  const [pdfUnlockBusy, setPdfUnlockBusy] = useState(false);
  const [pdfUnlockError, setPdfUnlockError] = useState<string | null>(null);

  const t = TRANSLATIONS[lang];
  const access = computeEffectiveAccess(shopAccount, isAdmin);
  const onboardingReady = Boolean(isAdmin || shopAccount?.profileCompleted);

  const refreshTodayEarnings = async (uid: string) => {
    try {
      const entries = await listShopEarningsByMonth(uid, getLocalMonthKey());
      const todayKey = getLocalDayKey();
      const total = entries
        .filter((e) => e.dayKey === todayKey)
        .reduce((sum, e) => sum + e.amountInr, 0);
      setTodayEarningsTotal(total);
    } catch {
      // Non-fatal if earnings not fetched yet
    }
  };

  const loadShopSession = async (
    user: User,
    isMounted?: () => boolean,
    attempt = 0
  ): Promise<void> => {
    setProfileLoading(true);
    setProfileLoadError(null);
    try {
      // Fetch app config in parallel without blocking login speed
      const cfgPromise = getAppConfig();
      void cfgPromise
        .then((cfg) => {
          if (!isMounted || isMounted()) setAppConfig(cfg);
        })
        .catch(() => {});

      const [adminFlag, distAcct] = await Promise.all([
        checkIsAdmin(user),
        getOrClaimDistributorAccount(user),
      ]);
      if (isMounted && !isMounted()) return;
      setIsAdmin(adminFlag);
      setDistributorAccount(distAcct);

      // Dedicated Distributor login: skip shop creation, trial, rates, earnings & PC session limits
      if (!adminFlag && distAcct) {
        setShopAccount(null);
        setActiveDeviceId('');
        setDeviceLimitBlocked(null);
        return;
      }

      // Regular shop or Admin login
      const ratesPromise = getShopRates(user.uid);
      void ratesPromise
        .then((loadedRates) => {
          if (!isMounted || isMounted()) setShopRates(loadedRates);
        })
        .catch(() => {});

      const ensured = await ensureShopAccount(user);
      if (isMounted && !isMounted()) return;
      setShopAccount(ensured.shop);
      if (!adminFlag) {
        const claim = await claimDeviceSession(user.uid, ensured.shop.maxDevices || 1);
        if (isMounted && !isMounted()) return;
        setActiveDeviceId(claim.currentDeviceId);
        setDeviceLimitBlocked(
          claim.allowed
            ? null
            : {
                sessions: claim.sessions,
                maxDevices: ensured.shop.maxDevices || 1,
              }
        );
      } else {
        setActiveDeviceId('');
        setDeviceLimitBlocked(null);
      }
      void refreshTodayEarnings(user.uid);
    } catch (err) {
      if (isMounted && !isMounted()) return;
      if (attempt < 1 && isOfflineFirestoreError(err)) {
        await retryFirestoreConnection();
        await new Promise((resolve) => setTimeout(resolve, 1200));
        if (isMounted && !isMounted()) return;
        return loadShopSession(user, isMounted, attempt + 1);
      }
      const msg = err instanceof Error ? err.message : String(err);
      setProfileLoadError(msg);
    } finally {
      if (!isMounted || isMounted()) {
        setProfileLoading(false);
        setAuthReady(true);
      }
    }
  };

  // Capture referral code from ?ref=CODE on first load
  useEffect(() => {
    captureReferralCodeFromUrl();
  }, []);

  // Listen to Firebase Auth state & provision/fetch shop trial profile
  useEffect(() => {
    let mounted = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!mounted) return;
      setAuthUser(user);
      if (!user) {
        setIsAdmin(false);
        setDistributorAccount(null);
        setShopAccount(null);
        setProfileLoadError(null);
        setActiveDeviceId('');
        setDeviceLimitBlocked(null);
        setAdminViewOpen(false);
        setSubModalOpen(false);
        setEarningsModalOpen(false);
        setTodayEarningsTotal(0);
        setProfileLoading(false);
        setAuthReady(true);
        return;
      }

      if (!customerRouteParams && !sharedTargetLaunch) {
        clearCustomerPwaMode();
      }
      await loadShopSession(user, () => mounted);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Real-time shop profile & subscription status sync across logged-in devices
  useEffect(() => {
    if (!authReady || !authUser || profileLoadError || !shopAccount) return;
    const uid = authUser.uid;
    const unsubscribe = subscribeToShopAccount(uid, (latestShop) => {
      setShopAccount(latestShop);
    });
    return () => unsubscribe();
  }, [authReady, authUser?.uid, profileLoadError, Boolean(shopAccount)]);

  // Open Admin Panel automatically when verified Admin opens a /?admin=1 WhatsApp alert link
  useEffect(() => {
    if (!adminLinkRequested || !authReady || !authUser || !shopAccount) return;
    if (isAdmin) {
      setAdminViewOpen(true);
    }
    setAdminLinkRequested(false);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('admin');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history API issues
    }
  }, [adminLinkRequested, authReady, authUser, shopAccount, isAdmin]);

  // Watch own PC session doc: if replaced by another PC or reset by Admin, sign out cleanly
  useEffect(() => {
    if (
      !authReady ||
      !authUser ||
      isAdmin ||
      !shopAccount ||
      !activeDeviceId ||
      deviceLimitBlocked
    ) {
      return;
    }
    const uid = authUser.uid;
    const unsubscribe = subscribeToOwnDeviceSession(uid, activeDeviceId, () => {
      clearAllCustomerFiles();
      setDeviceLimitBlocked(null);
      void signOutUser();
    });
    return () => unsubscribe();
  }, [
    authReady,
    authUser?.uid,
    isAdmin,
    Boolean(shopAccount),
    activeDeviceId,
    Boolean(deviceLimitBlocked),
  ]);

  // Live Customer Inbox WebSocket connection (RAM relay, 0 permanent storage)
  useEffect(() => {
    if (
      customerRouteParams ||
      !authReady ||
      !authUser ||
      !onboardingReady ||
      !access.allowed ||
      !shopAccount?.deskCode ||
      !shopAccount?.deskSecret
    ) {
      setDeskConnected(false);
      setLiveJobs([]);
      return;
    }

    const disconnect = connectDeskInboxSocket({
      deskCode: shopAccount.deskCode,
      deskSecret: shopAccount.deskSecret,
      onStatusChange: setDeskConnected,
      onJobsSnapshot: (jobs) => {
        setLiveJobs(jobs);
      },
      onJobAdded: (job) => {
        setLiveJobs((prev) => [job, ...prev.filter((j) => j.jobId !== job.jobId)]);
        playNewJobChime();
      },
      onJobRemoved: (jobId) => {
        setLiveJobs((prev) => prev.filter((j) => j.jobId !== jobId));
      },
    });

    return () => disconnect();
  }, [
    customerRouteParams,
    authReady,
    authUser?.uid,
    onboardingReady,
    access.allowed,
    shopAccount?.deskCode,
    shopAccount?.deskSecret,
  ]);

  // Keep server's live QR per-file options flag synced with this shop's Firestore setting
  useEffect(() => {
    if (
      customerRouteParams ||
      !authReady ||
      !authUser ||
      !access.allowed ||
      !shopAccount?.deskCode ||
      !shopAccount?.deskSecret
    ) {
      return;
    }
    void pushDeskQrSettings(
      shopAccount.deskCode,
      shopAccount.deskSecret,
      Boolean(shopAccount.qrPerFileOptions)
    );
  }, [
    customerRouteParams,
    authReady,
    authUser?.uid,
    access.allowed,
    shopAccount?.deskCode,
    shopAccount?.deskSecret,
    shopAccount?.qrPerFileOptions,
  ]);

  const showIntakeNotice = (msg: string) => {
    setIntakeNotice(msg);
    if (intakeTimerRef.current !== null) {
      window.clearTimeout(intakeTimerRef.current);
    }
    intakeTimerRef.current = window.setTimeout(() => {
      setIntakeNotice(null);
      intakeTimerRef.current = null;
    }, 4500);
  };

  // Restore saved Watch Downloads handle from IndexedDB if user granted permission earlier
  useEffect(() => {
    if (customerRouteParams || !authReady || !authUser || !onboardingReady || !access.allowed) {
      return;
    }
    let cancelled = false;
    const restoreWatch = async () => {
      const saved = await loadSavedWatchHandle();
      if (cancelled || !saved) return;
      const perm = await queryWatchPermission(saved);
      if (cancelled) return;
      if (perm === 'granted') {
        watchSeenKeysRef.current.clear();
        const ok = await seedInitialWatchFiles(saved, watchSeenKeysRef.current);
        if (cancelled) return;
        setWatchHandle(saved);
        setWatchFolderName(saved.name || 'Downloads');
        if (ok) {
          watchStartedAtRef.current = Date.now() - 1000;
          setWatchActive(true);
          setWatchNeedsResume(false);
        } else {
          setWatchActive(false);
          setWatchNeedsResume(true);
        }
      } else if (perm === 'prompt') {
        setWatchHandle(saved);
        setWatchFolderName(saved.name || 'Downloads');
        setWatchActive(false);
        setWatchNeedsResume(true);
      } else {
        void clearSavedWatchHandle();
      }
    };
    void restoreWatch();
    return () => {
      cancelled = true;
    };
  }, [customerRouteParams, authReady, authUser?.uid, onboardingReady, access.allowed]);

  const handleStartOrResumeWatch = async () => {
    setWorkspaceError(null);
    if (watchHandle && watchNeedsResume) {
      const granted = await requestWatchPermission(watchHandle);
      if (granted) {
        watchSeenKeysRef.current.clear();
        await seedInitialWatchFiles(watchHandle, watchSeenKeysRef.current);
        watchStartedAtRef.current = Date.now() - 1000;
        setWatchActive(true);
        setWatchNeedsResume(false);
        return;
      }
    }

    const picked = await pickWatchDirectory();
    if (picked.status === 'cancelled') return;
    if (picked.status === 'iframe-blocked') {
      setWorkspaceError(t.watchIframeHint);
      return;
    }
    if (picked.status === 'unsupported') {
      setWorkspaceError(t.watchUnsupportedHint);
      return;
    }
    if (picked.status === 'error') {
      setWorkspaceError(picked.message || t.watchPickError);
      return;
    }

    const handle = picked.handle;
    watchSeenKeysRef.current.clear();
    await seedInitialWatchFiles(handle, watchSeenKeysRef.current);
    await saveWatchHandle(handle);
    watchStartedAtRef.current = Date.now() - 1000;
    setWatchHandle(handle);
    setWatchFolderName(handle.name || 'Downloads');
    setWatchActive(true);
    setWatchNeedsResume(false);
  };

  const handleStopWatch = () => {
    setWatchActive(false);
    setWatchNeedsResume(false);
    setWatchHandle(null);
    setWatchFolderName(null);
    watchSeenKeysRef.current.clear();
    void clearSavedWatchHandle();
  };

  // Poll watched folder every 2 seconds for newly saved WhatsApp Web PDFs / Photos / Excel files
  useEffect(() => {
    if (
      !watchActive ||
      !watchHandle ||
      customerRouteParams ||
      !authReady ||
      !authUser ||
      !onboardingReady ||
      !access.allowed
    ) {
      return;
    }

    const pollTimer = window.setInterval(() => {
      if (watchScanningRef.current) return;
      watchScanningRef.current = true;
      void (async () => {
        try {
          const { files, permissionLost } = await scanNewWatchFiles(
            watchHandle,
            watchStartedAtRef.current,
            watchSeenKeysRef.current
          );
          if (permissionLost) {
            setWatchActive(false);
            setWatchNeedsResume(true);
            return;
          }
          if (files.length > 0) {
            playNewJobChime();
            const label =
              files.length === 1
                ? `${t.watchImportedLabel}: ${files[0].name}`
                : `${t.watchImportedLabel}: ${files.length} files`;
            showIntakeNotice(label);
            await handleUploadMixedFilesRef.current(files, watchFolderName || 'Downloads');
          }
        } finally {
          watchScanningRef.current = false;
        }
      })();
    }, 2000);

    return () => {
      window.clearInterval(pollTimer);
    };
  }, [
    watchActive,
    watchHandle,
    watchFolderName,
    customerRouteParams,
    authReady,
    authUser?.uid,
    onboardingReady,
    access.allowed,
    t.watchImportedLabel,
  ]);

  // Electron Desktop App Bridge: receive downloads directly from the embedded left WhatsApp Web pane
  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? window.printprepDesktop : undefined;
    if (
      !bridge?.isDesktop ||
      customerRouteParams ||
      !authReady ||
      !authUser ||
      !onboardingReady ||
      !access.allowed
    ) {
      return;
    }

    let mounted = true;
    void bridge
      .getWhatsAppVisible()
      .then((vis) => {
        if (mounted) setDesktopWaVisible(Boolean(vis));
      })
      .catch(() => {});

    const unsubVis = bridge.onWhatsAppVisibilityChange((vis) => {
      setDesktopWaVisible(Boolean(vis));
    });

    const toArrayBufferBytes = (source: ArrayLike<number>): Uint8Array<ArrayBuffer> => {
      const out = new Uint8Array(source.length);
      out.set(source);
      return out;
    };

    const extractDesktopBytes = (payload: {
      bytes?: unknown;
      bytesBase64?: unknown;
    }): Uint8Array<ArrayBuffer> => {
      if (typeof payload.bytesBase64 === 'string' && payload.bytesBase64.length > 0) {
        const binary = window.atob(payload.bytesBase64);
        const out = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          out[i] = binary.charCodeAt(i);
        }
        return out;
      }
      const raw = payload.bytes;
      if (!raw) return new Uint8Array(0);
      if (raw instanceof Uint8Array) {
        return toArrayBufferBytes(raw);
      }
      if (raw instanceof ArrayBuffer) {
        return new Uint8Array(raw.slice(0));
      }
      if (ArrayBuffer.isView(raw)) {
        return toArrayBufferBytes(
          new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
        );
      }
      if (Array.isArray(raw)) {
        return toArrayBufferBytes(raw);
      }
      if (
        typeof raw === 'object' &&
        'type' in raw &&
        (raw as { type?: unknown }).type === 'Buffer' &&
        'data' in raw &&
        Array.isArray((raw as { data?: unknown }).data)
      ) {
        return toArrayBufferBytes((raw as { data: number[] }).data);
      }
      if (typeof raw === 'object' && 'byteLength' in raw) {
        try {
          return toArrayBufferBytes(new Uint8Array(raw as ArrayBufferLike));
        } catch {
          return new Uint8Array(0);
        }
      }
      return new Uint8Array(0);
    };

    const pendingQueue: Array<{ file: File; source: string }> = [];
    let flushTimer: number | null = null;
    let flushing = false;

    const flushPendingQueue = () => {
      if (flushing || pendingQueue.length === 0) return;
      flushing = true;
      const batch = pendingQueue.splice(0, pendingQueue.length);
      const batchFiles = batch.map((entry) => entry.file);
      const src = batch[0]?.source || 'WhatsApp Desktop';
      playNewJobChime();
      showIntakeNotice(
        batchFiles.length === 1
          ? `${src}: ${batchFiles[0].name}`
          : `${src}: ${batchFiles.length} files`
      );
      void handleUploadMixedFilesRef
        .current(batchFiles, src)
        .finally(() => {
          flushing = false;
          if (pendingQueue.length > 0 && mounted) {
            flushTimer = window.setTimeout(flushPendingQueue, 15);
          }
        });
    };

    const unsubStart = bridge.onIncomingDownloadStart?.((info) => {
      if (!info?.name) return;
      const who = info.customerName ? `${info.customerName} ↓ ` : 'WhatsApp ↓ ';
      showIntakeNotice(`${who}${info.name}...`);
      if (/\.pdf$/i.test(info.name) && !waQueueModeRef.current) {
        setMode('pdf');
      }
    });

    const unsubFile = bridge.onIncomingFile((incoming) => {
      try {
        const safeCopy = extractDesktopBytes(incoming);
        const fileName = incoming.name || `WhatsApp_${Date.now()}`;
        const inferredMime =
          incoming.mimeType && incoming.mimeType !== 'application/octet-stream'
            ? incoming.mimeType
            : /\.pdf$/i.test(fileName)
            ? 'application/pdf'
            : /\.docx$/i.test(fileName)
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : /\.doc$/i.test(fileName)
            ? 'application/msword'
            : /\.png$/i.test(fileName)
            ? 'image/png'
            : /\.webp$/i.test(fileName)
            ? 'image/webp'
            : /\.jpe?g$/i.test(fileName)
            ? 'image/jpeg'
            : 'application/octet-stream';
        if (safeCopy.byteLength === 0) {
          setWorkspaceError(`${fileName}: ${t.pdfLoadError} (0 bytes)`);
          return;
        }
        const file = new File([safeCopy], fileName, {
          type: inferredMime,
          lastModified: incoming.lastModified || Date.now(),
        });
        const customerName =
          (incoming.customerName || '').trim() ||
          (incoming.source?.startsWith('WhatsApp: ')
            ? incoming.source.replace(/^WhatsApp:\s*/, '').trim()
            : '') ||
          'WhatsApp Customer';

        if (waQueueModeRef.current) {
          playNewJobChime();
          setWaQueueItems((prev) => {
            const norm = customerName.toLowerCase();
            const existingIdx = prev.findIndex(
              (item) => item.customerName.toLowerCase() === norm
            );
            if (existingIdx >= 0) {
              const target = prev[existingIdx];
              const alreadyHas = target.files.some(
                (f) => f.name === file.name && f.size === file.size
              );
              const nextFiles = alreadyHas ? target.files : [...target.files, file];
              const updated = {
                ...target,
                files: nextFiles,
                receivedAtMs: Date.now(),
              };
              const copy = [...prev];
              copy[existingIdx] = updated;
              return copy;
            }
            return [
              {
                id: `waq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                customerName,
                files: [file],
                receivedAtMs: Date.now(),
              },
              ...prev,
            ].slice(0, 20);
          });
          showIntakeNotice(`${customerName}: ${file.name} (${lang === 'ta' ? 'வரிசை' : 'Queued'})`);
          return;
        }

        pendingQueue.push({
          file,
          source: incoming.source || `WhatsApp: ${customerName}`,
        });
        if (flushTimer !== null) {
          window.clearTimeout(flushTimer);
          flushTimer = null;
        }
        if (!flushing && pendingQueue.length === 1) {
          // Open single WhatsApp drops immediately with zero debounce lag
          flushPendingQueue();
        } else {
          flushTimer = window.setTimeout(flushPendingQueue, 10);
        }
      } catch {
        // Ignore malformed IPC payload
      }
    });

    return () => {
      mounted = false;
      if (flushTimer !== null) window.clearTimeout(flushTimer);
      unsubStart?.();
      unsubVis();
      unsubFile();
    };
  }, [customerRouteParams, authReady, authUser?.uid, onboardingReady, access.allowed]);

  // Keep desktop main-process Auto-Grab watcher synced with this shop PC's toggle
  useEffect(() => {
    if (!isDesktopApp) return;
    const bridge = window.printprepDesktop;
    if (typeof bridge?.setWhatsAppAutoGrab !== 'function') return;
    void bridge.setWhatsAppAutoGrab(waAutoGrab).catch(() => {});
  }, [isDesktopApp, waAutoGrab]);

  // Show live feedback when Auto-Grab grabs files or finishes scanning a chat
  useEffect(() => {
    if (!isDesktopApp) return;
    const bridge = window.printprepDesktop;
    if (typeof bridge?.onWhatsAppAutoStatus !== 'function') return;
    const unsub = bridge.onWhatsAppAutoStatus((info) => {
      if (!info) return;
      const who = info.chatName || 'WhatsApp';
      if (info.status === 'grabbed' && (info.count || 0) > 0) {
        showIntakeNotice(
          lang === 'ta'
            ? `${who}: ${info.count} ஃபைல்கள் தானாக வருகின்றன!`
            : `${who}: Auto-grabbing ${info.count} file(s)!`
        );
      } else if (info.status === 'empty' && (info.docCandidates || 0) > 0) {
        showIntakeNotice(
          lang === 'ta'
            ? `${who}: டாகுமெண்ட் கிடைத்தது, ஆனால் டவுன்லோட் பட்டன் தெரியவில்லை. ஒருமுறை மேனுவலாக டவுன்லோட் செய்யுங்கள்.`
            : `${who}: Document detected, click its Download icon once to send.`
        );
      }
    });
    return () => unsub();
  }, [isDesktopApp, lang]);

  const handleToggleWaQueueMode = () => {
    setWaQueueMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('printprep_wa_queue_mode', next ? '1' : '0');
      } catch {
        // Storage unavailable
      }
      showIntakeNotice(
        lang === 'ta'
          ? next
            ? 'WhatsApp கஸ்டமர் வரிசை: ON'
            : 'WhatsApp கஸ்டமர் வரிசை: OFF (நேரடியாகத் திறக்கும்)'
          : next
          ? 'WhatsApp Customer Queue: ON'
          : 'WhatsApp Customer Queue: OFF (Direct Open)'
      );
      return next;
    });
  };

  const handleToggleWaAutoGrab = () => {
    const bridge = window.printprepDesktop;
    if (typeof bridge?.setWhatsAppAutoGrab !== 'function') {
      showIntakeNotice(
        lang === 'ta'
          ? 'Auto-Grab வசதிக்கு புதிய Windows .exe v1.4.6 இன்ஸ்டால் செய்யவும்.'
          : 'Install Windows .exe v1.4.6 to use Auto-Grab.'
      );
      return;
    }
    setWaAutoGrab((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('printprep_wa_auto_grab', next ? '1' : '0');
      } catch {
        // Storage unavailable
      }
      showIntakeNotice(
        lang === 'ta'
          ? next
            ? 'WhatsApp Auto-Grab: ON (சேட் திறந்தால் ஃபைல்கள் வரும்)'
            : 'WhatsApp Auto-Grab: OFF'
          : next
          ? 'WhatsApp Auto-Grab: ON'
          : 'WhatsApp Auto-Grab: OFF'
      );
      return next;
    });
  };

  const handleGrabWaChatFiles = async () => {
    const bridge = window.printprepDesktop;
    if (typeof bridge?.grabWhatsAppChatFiles !== 'function') {
      showIntakeNotice(
        lang === 'ta'
          ? 'Grab Chat Files வசதிக்கு புதிய Windows .exe v1.4.6 இன்ஸ்டால் செய்யவும்.'
          : 'Install Windows .exe v1.4.6 to use Grab Chat Files.'
      );
      return;
    }
    setWaGrabBusy(true);
    try {
      const res = await bridge.grabWhatsAppChatFiles();
      if (!res?.ok) {
        const reasonTag = res?.reason ? ` (${res.reason.slice(0, 40)})` : '';
        const msg =
          res?.reason === 'NO_CHAT_OPEN'
            ? lang === 'ta'
              ? 'முதலில் WhatsApp-ல் ஒரு கஸ்டமர் சேட்டைத் திறக்கவும்.'
              : 'Open a customer chat in WhatsApp first.'
            : lang === 'ta'
            ? `சேட் ஃபைல்களை எடுக்க முடியவில்லை${reasonTag}. மீண்டும் முயற்சிக்கவும்.`
            : `Could not grab chat files${reasonTag}. Please try again.`;
        showIntakeNotice(msg);
        return;
      }
      const total = (res.docsTriggered || 0) + (res.imagesGrabbed || 0);
      const who = res.chatName || 'WhatsApp';
      showIntakeNotice(
        total > 0
          ? lang === 'ta'
            ? `${who}: ${total} ஃபைல்கள் எடுக்கப்படுகின்றன!`
            : `${who}: Grabbing ${total} file(s)!`
          : lang === 'ta'
          ? `${who}: புதிய ஃபைல்கள் எதுவும் கிடைக்கவில்லை.`
          : `${who}: No downloadable files found in recent messages.`
      );
    } catch {
      showIntakeNotice(
        lang === 'ta'
          ? 'WhatsApp சேட் இணைப்பு பிழை.'
          : 'Could not connect to WhatsApp chat.'
      );
    } finally {
      setWaGrabBusy(false);
    }
  };

  const handleOpenWaQueueCard = async (cardId: string) => {
    const card = waQueueItems.find((item) => item.id === cardId);
    if (!card) return;
    setWaQueueItems((prev) => prev.filter((item) => item.id !== cardId));
    await handleUploadMixedFiles(card.files, `WhatsApp: ${card.customerName}`);
  };

  const handleDismissWaQueueCard = (cardId: string) => {
    setWaQueueItems((prev) => prev.filter((item) => item.id !== cardId));
  };

  // Global Ctrl+V Paste listener anywhere inside Shop Studio (works with WhatsApp Web Copy Image / Files)
  useEffect(() => {
    if (
      customerRouteParams ||
      sharedTargetLaunch ||
      customerHomeDesk ||
      !authReady ||
      !authUser ||
      !onboardingReady ||
      !access.allowed ||
      adminViewOpen ||
      customerPreviewOpen ||
      qrModalOpen ||
      printModalOpen ||
      subModalOpen ||
      earningsModalOpen ||
      batchExportOpen ||
      guideOpen
    ) {
      return;
    }

    const SUPPORTED_PASTE_EXT = /\.(jpe?g|png|webp|pdf|xlsx?|csv|docx?)$/i;
    const isSupportedPastedFile = (file: File): boolean =>
      file.type.startsWith('image/') ||
      file.type === 'application/pdf' ||
      file.type ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      file.type === 'application/msword' ||
      SUPPORTED_PASTE_EXT.test(file.name);

    const normalizeClipboardFile = (file: File, index: number): File => {
      const lower = (file.name || '').toLowerCase();
      if (!lower || lower === 'image.png' || lower === 'blob') {
        const ext = file.type.includes('jpeg')
          ? 'jpg'
          : file.type.includes('webp')
          ? 'webp'
          : file.type === 'application/pdf'
          ? 'pdf'
          : 'png';
        const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
        return new File([file], `WhatsApp_Paste_${stamp}_${index + 1}.${ext}`, {
          type: file.type || 'image/png',
          lastModified: Date.now(),
        });
      }
      return file;
    };

    const onPaste = (e: ClipboardEvent) => {
      const cd = e.clipboardData;
      if (!cd) return;

      const rawFiles: File[] = [];
      if (cd.items && cd.items.length > 0) {
        for (let i = 0; i < cd.items.length; i += 1) {
          const item = cd.items[i];
          if (item.kind === 'file') {
            const f = item.getAsFile();
            if (f) rawFiles.push(f);
          }
        }
      }
      if (rawFiles.length === 0 && cd.files && cd.files.length > 0) {
        for (let i = 0; i < cd.files.length; i += 1) {
          rawFiles.push(cd.files[i]);
        }
      }

      const validFiles = rawFiles
        .filter(isSupportedPastedFile)
        .map((f, idx) => normalizeClipboardFile(f, idx));

      if (validFiles.length === 0) {
        return; // Allow normal text pasting inside inputs/ranges
      }

      e.preventDefault();
      playNewJobChime();
      showIntakeNotice(
        validFiles.length === 1
          ? `${t.pasteImportedLabel}: ${validFiles[0].name}`
          : `${t.pasteImportedLabel} (${validFiles.length} files)`
      );
      void handleUploadMixedFilesRef.current(validFiles, 'Ctrl+V Paste');
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [
    customerRouteParams,
    sharedTargetLaunch,
    customerHomeDesk,
    authReady,
    authUser?.uid,
    onboardingReady,
    access.allowed,
    adminViewOpen,
    customerPreviewOpen,
    qrModalOpen,
    printModalOpen,
    subModalOpen,
    earningsModalOpen,
    batchExportOpen,
    guideOpen,
    t.pasteImportedLabel,
  ]);

  // Recompute A4/A3 sheets whenever current mode's inputs or settings change (skip live preview in PDF mode for speed)
  useEffect(() => {
    if (customerRouteParams || !authReady || !authUser || !onboardingReady || !access.allowed) return;
    if (mode === 'pdf') {
      setPreparedSheets([]);
      setWorkspaceError(null);
      setBuilding(false);
      return;
    }
    let cancelled = false;
    const run = async () => {
      setBuilding(true);
      setWorkspaceError(null);
      try {
        let sheets: PreparedA4Sheet[] = [];
        if (mode === 'idcard') {
          sheets = await buildIdCardA4Sheets(idFront, idBack, idSettings, paperSize);
        } else if (mode === 'passport') {
          sheets = await buildPassportPhotoSheets(passportPhotos, passportSettings);
        } else if (mode === 'excel') {
          const active = excelSheets[activeExcelIdx] ?? null;
          sheets = buildExcelA4Sheets(active, excelSettings, paperSize);
        } else if (mode === 'photos') {
          sheets = await buildPhotoA4Sheets(photos, photoSettings, paperSize);
        }
        if (!cancelled) {
          setPreparedSheets(sheets);
        }
      } catch (err) {
        if (!cancelled) {
          const code = err instanceof Error ? err.message : '';
          const msg =
            code === 'PDF_PASSWORD_PROTECTED'
              ? t.pdfPasswordError
              : code === 'PDF_EMPTY_FILE'
              ? `${t.pdfLoadError} (0 bytes)`
              : t.pdfLoadError;
          setWorkspaceError(msg);
          setPreparedSheets([]);
        }
      } finally {
        if (!cancelled) setBuilding(false);
      }
    };
    const timer = setTimeout(run, 15);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    customerRouteParams,
    authReady,
    authUser,
    onboardingReady,
    access.allowed,
    mode,
    paperSize,
    idFront,
    idBack,
    idSettings,
    passportPhotos,
    passportSettings,
    pdfDocs,
    pdfSettings,
    excelSheets,
    activeExcelIdx,
    excelSettings,
    photos,
    photoSettings,
    t.pdfPasswordError,
    t.pdfLoadError,
  ]);

  const downloadPdfFromSheets = async (targetSheets: PreparedA4Sheet[]) => {
    if (targetSheets.length === 0) return;
    setExporting(true);
    try {
      const blob = await exportSheetsToPdfBlob(targetSheets);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const sz = targetSheets[0]?.paperSize ?? paperSize;
      const prefix =
        mode === 'idcard'
          ? `ID_Card_${sz}`
          : mode === 'pdf'
          ? `Selected_PDF_${sz}`
          : mode === 'excel'
          ? `Excel_Fit_${sz}`
          : mode === 'passport'
          ? `Passport_Print_${sz}`
          : `Photos_Sheet_${sz}`;
      a.download = `${prefix}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  const buildPdfSheetsOnDemand = async (): Promise<PreparedA4Sheet[]> => {
    if (!pdfDocs.some((d) => d.pages.some((p) => p.selected))) return [];
    setBuilding(true);
    setWorkspaceError(null);
    try {
      return await buildMultiPdfA4Sheets(pdfDocs, pdfSettings, paperSize);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      const msg =
        code === 'PDF_PASSWORD_PROTECTED'
          ? t.pdfPasswordError
          : code === 'PDF_EMPTY_FILE'
          ? `${t.pdfLoadError} (0 bytes)`
          : t.pdfLoadError;
      setWorkspaceError(msg);
      return [];
    } finally {
      setBuilding(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (mode === 'pdf') {
      const sheets = await buildPdfSheetsOnDemand();
      if (sheets.length > 0) {
        await downloadPdfFromSheets(sheets);
      }
      return;
    }
    await downloadPdfFromSheets(preparedSheets);
  };

  const clearAllCustomerFiles = () => {
    setIdFront(null);
    setIdBack(null);
    setPassportPhotos([]);
    setPdfDocs([]);
    setExcelFileName('');
    setExcelSheets([]);
    setActiveExcelIdx(0);
    setPhotos([]);
    setPreparedSheets([]);
    setPrintModalSheets(null);
    setPrintModalIsBatchAll(false);
    setPrintModalSinglePdfDocId(null);
    setPrintSheets(null);
    setPrintedModes([]);
    setAllottedSourceLabel(null);
    setActiveJobCustomerName(null);
    setActiveJobPrintColor('bw');
    setActiveJobHasExplicitColor(false);
    setActiveJobCopies(1);
  };

  const clearSingleModeFiles = (target: AppMode) => {
    if (target === 'idcard') {
      setIdFront(null);
      setIdBack(null);
    } else if (target === 'passport') {
      setPassportPhotos([]);
    } else if (target === 'pdf') {
      setPdfDocs([]);
    } else if (target === 'excel') {
      setExcelFileName('');
      setExcelSheets([]);
      setActiveExcelIdx(0);
    } else if (target === 'photos') {
      setPhotos([]);
    }
  };

  const handleOpenPrintCenter = async () => {
    if (mode === 'pdf') {
      const sheets = await buildPdfSheetsOnDemand();
      if (sheets.length === 0) return;
      setPrintModalSinglePdfDocId(null);
      setPrintModalSheets(sheets);
      setPrintModalIsBatchAll(false);
      setPrintModalOpen(true);
      return;
    }
    if (preparedSheets.length === 0) return;
    setPrintModalSinglePdfDocId(null);
    setPrintModalSheets(null);
    setPrintModalIsBatchAll(false);
    setPrintModalOpen(true);
  };

  const getBillForPrintModal = (
    billColor: 'color' | 'bw',
    billCopies: number,
    sidesOverride?: 'single' | 'double'
  ) => {
    const passportSheetEst =
      mode === 'passport' && !printModalIsBatchAll
        ? Math.max(1, preparedSheets.length)
        : passportPhotos.length > 0
        ? Math.max(
            1,
            Math.ceil(
              passportPhotos.reduce((sum, p) => sum + p.copies, 0) / 8
            )
          )
        : 0;
    const photoSheetEst =
      mode === 'photos' && !printModalIsBatchAll
        ? Math.max(1, preparedSheets.length)
        : photos.length > 0
        ? Math.max(
            1,
            Math.ceil(photos.reduce((sum, p) => sum + p.copies, 0) / 4)
          )
        : 0;
    const currentExcelSheet = excelSheets[activeExcelIdx] ?? null;
    const excelSheetEst =
      mode === 'excel' && !printModalIsBatchAll
        ? Math.max(1, preparedSheets.length)
        : currentExcelSheet && currentExcelSheet.rows.length > 0
        ? buildExcelA4Sheets(currentExcelSheet, excelSettings, paperSize).length
        : 0;
    const targetPdfDocs =
      mode === 'pdf' && printModalSinglePdfDocId && !printModalIsBatchAll
        ? pdfDocs.filter((d) => d.id === printModalSinglePdfDocId)
        : pdfDocs;
    const pdfDocItems = targetPdfDocs.map((doc) => ({
      pages: doc.pages.filter((p) => p.selected).length,
      sides:
        (printModalSinglePdfDocId || pdfDocs.length === 1) &&
        !printModalIsBatchAll &&
        sidesOverride
          ? sidesOverride
          : sidesOverride === 'double'
          ? 'double'
          : doc.printSides ?? 'single',
    }));
    const pdfCount = pdfDocItems.reduce((sum, item) => sum + item.pages, 0);

    return calculateWorkspaceBill({
      mode,
      includeAllActive: printModalIsBatchAll,
      colorMode: billColor,
      copies: billCopies,
      rates: shopRates,
      counts: {
        hasIdCard: Boolean(idFront || idBack),
        idCardCopiesPerSheet: idSettings.copies,
        passportSheets: passportSheetEst,
        selectedPdfPages: pdfCount,
        pdfDocItems,
        excelSheets: excelSheetEst,
        photoSheets: photoSheetEst,
      },
    });
  };

  const saveBillEarning = async (opts: {
    amountInr: number;
    colorMode: 'color' | 'bw';
    copies: number;
    sidesOverride?: 'single' | 'double';
  }) => {
    if (!shopAccount) return;
    const bill = getBillForPrintModal(opts.colorMode, opts.copies, opts.sidesOverride);
    await recordPrintEarning({
      shop: shopAccount,
      customerName:
        activeJobCustomerName || allottedSourceLabel || 'Walk-in Customer',
      source: activeJobCustomerName ? 'qr' : 'studio',
      category: bill.category,
      colorMode: opts.colorMode,
      sheetCount: bill.sheetCount,
      itemSummary: bill.summary,
      amountInr: opts.amountInr,
    });
    setTodayEarningsTotal(
      (prev) => prev + Math.max(0, Math.round(opts.amountInr))
    );
    setBillToast(`${t.billSavedToast}: ₹${Math.round(opts.amountInr)}`);
    setTimeout(() => setBillToast(null), 3500);
  };

  const handlePrintSinglePdfDoc = async (doc: PdfDocumentItem) => {
    if (!doc.pages.some((p) => p.selected)) return;
    setBuilding(true);
    setWorkspaceError(null);
    try {
      const sheets = await buildMultiPdfA4Sheets([doc], pdfSettings, paperSize);
      if (sheets.length === 0) return;
      setPrintModalSheets(sheets);
      setPrintModalIsBatchAll(false);
      setPrintModalSinglePdfDocId(doc.id);
      setPrintModalOpen(true);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setWorkspaceError(
        code === 'PDF_PASSWORD_PROTECTED' ? t.pdfPasswordError : t.pdfLoadError
      );
    } finally {
      setBuilding(false);
    }
  };

  const finalizeAfterPrint = (meta: {
    autoClearAfterPrint: boolean;
    printedMode: AppMode;
    wasBatchAll: boolean;
    remainingActiveAfterThis: AppMode[];
    singlePdfDocId?: string | null;
  }) => {
    if (meta.autoClearAfterPrint) {
      if (meta.singlePdfDocId) {
        const remainingDocs = pdfDocsRef.current.filter(
          (d) => d.id !== meta.singlePdfDocId
        );
        if (remainingDocs.length > 0) {
          setPdfDocs((prev) => prev.filter((d) => d.id !== meta.singlePdfDocId));
          return;
        }
        // Last PDF was printed — if another section still has files, move there; else clear all
        if (meta.remainingActiveAfterThis.length > 0) {
          setPdfDocs([]);
          setMode(meta.remainingActiveAfterThis[0]);
        } else {
          clearAllCustomerFiles();
        }
        return;
      }
      if (meta.wasBatchAll || meta.remainingActiveAfterThis.length === 0) {
        clearAllCustomerFiles();
      } else {
        // Section-by-section printing: clear ONLY the printed section and jump to next ready section!
        clearSingleModeFiles(meta.printedMode);
        setMode(meta.remainingActiveAfterThis[0]);
      }
    } else if (!meta.singlePdfDocId) {
      setPrintedModes((prev) =>
        prev.includes(meta.printedMode) ? prev : [...prev, meta.printedMode]
      );
    }
  };

  const handleConfirmPendingPayment = async (
    finalAmountInr: number,
    shouldSave: boolean
  ) => {
    const snap = pendingPayment;
    if (!snap) return;
    setSavingPendingPayment(true);
    try {
      if (shouldSave && finalAmountInr > 0 && shopAccount) {
        await recordPrintEarning({
          shop: shopAccount,
          customerName: snap.customerName,
          source: snap.source,
          category: snap.category,
          colorMode: snap.colorMode,
          sheetCount: snap.sheetCount,
          itemSummary: snap.itemSummary,
          amountInr: finalAmountInr,
        });
        setTodayEarningsTotal(
          (prev) => prev + Math.max(0, Math.round(finalAmountInr))
        );
        setBillToast(`${t.billSavedToast}: ₹${Math.round(finalAmountInr)}`);
        setTimeout(() => setBillToast(null), 3500);
      }
      setPendingPayment(null);
      finalizeAfterPrint(snap);
    } finally {
      setSavingPendingPayment(false);
    }
  };

  const handleSkipPendingPayment = () => {
    const snap = pendingPayment;
    setPendingPayment(null);
    if (snap) {
      finalizeAfterPrint(snap);
    }
  };

  const clearPendingPrintListeners = () => {
    if (activePrintRetryTimerRef.current !== null) {
      window.clearTimeout(activePrintRetryTimerRef.current);
      activePrintRetryTimerRef.current = null;
    }
    if (activeBeforePrintRef.current) {
      window.removeEventListener('beforeprint', activeBeforePrintRef.current);
      activeBeforePrintRef.current = null;
    }
    if (activeAfterPrintRef.current) {
      window.removeEventListener('afterprint', activeAfterPrintRef.current);
      activeAfterPrintRef.current = null;
    }
  };

  const runSystemPrintWithRetry = (
    sheetsToPrint: PreparedA4Sheet[],
    onAfterPrint: () => void,
    desktopPrint?: DesktopDirectPrintTarget
  ) => {
    clearPendingPrintListeners();
    const jobId = printJobSeqRef.current + 1;
    printJobSeqRef.current = jobId;
    setPrintJobSeq(jobId);
    setPrintSheets(sheetsToPrint);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (activePrintRetryTimerRef.current !== null) {
        window.clearTimeout(activePrintRetryTimerRef.current);
        activePrintRetryTimerRef.current = null;
      }
      if (activeBeforePrintRef.current) {
        window.removeEventListener('beforeprint', activeBeforePrintRef.current);
        activeBeforePrintRef.current = null;
      }
      if (activeAfterPrintRef.current === cleanup) {
        activeAfterPrintRef.current = null;
      }
      if (printJobSeqRef.current === jobId) {
        setPrintSheets(null);
      }
      onAfterPrint();
    };

    const invokeManualWindowPrint = () => {
      if (cleaned || printJobSeqRef.current !== jobId) return;
      let beforePrintSeen = false;
      const onBeforePrint = () => {
        beforePrintSeen = true;
      };
      activeBeforePrintRef.current = onBeforePrint;
      activeAfterPrintRef.current = cleanup;
      window.addEventListener('beforeprint', onBeforePrint, { once: true });
      window.addEventListener('afterprint', cleanup, { once: true });
      const startedAt = Date.now();
      try {
        window.focus();
      } catch {
        // Ignore focus restriction
      }
      window.print();
      const elapsed = Date.now() - startedAt;
      if (!beforePrintSeen && elapsed < 120) {
        activePrintRetryTimerRef.current = window.setTimeout(() => {
          activePrintRetryTimerRef.current = null;
          if (activeBeforePrintRef.current === onBeforePrint) {
            window.removeEventListener('beforeprint', onBeforePrint);
            activeBeforePrintRef.current = null;
          }
          if (cleaned || beforePrintSeen || printJobSeqRef.current !== jobId) return;
          try {
            window.focus();
          } catch {
            // Ignore focus restriction
          }
          window.print();
        }, 180);
      } else {
        if (activeBeforePrintRef.current === onBeforePrint) {
          window.removeEventListener('beforeprint', onBeforePrint);
          activeBeforePrintRef.current = null;
        }
      }
    };

    // Use Electron direct silent print with native duplexMode when a desktop printer is chosen;
    // otherwise (or on any driver failure), fall back seamlessly to the manual Windows Print dialog.
    triggerBrowserPrint(
      async () => {
        if (cleaned || printJobSeqRef.current !== jobId) return;
        const desktopBridge =
          typeof window !== 'undefined' ? window.printprepDesktop : undefined;
        if (desktopPrint && desktopBridge?.printToDevice) {
          try {
            const res = await desktopBridge.printToDevice({
              deviceName: desktopPrint.deviceName,
              silent: true,
              color: desktopPrint.color,
              copies: 1,
              ...(desktopPrint.pageSize ? { pageSize: desktopPrint.pageSize } : {}),
              ...(typeof desktopPrint.landscape === 'boolean'
                ? { landscape: desktopPrint.landscape }
                : {}),
              duplexMode: desktopPrint.duplexMode,
            });
            if (cleaned || printJobSeqRef.current !== jobId) return;
            if (res?.ok || res?.error === 'CANCELLED') {
              cleanup();
              return;
            }
          } catch {
            if (cleaned || printJobSeqRef.current !== jobId) return;
          }
        }
        invokeManualWindowPrint();
      },
      sheetsToPrint.length,
      jobId,
      sheetsToPrint
    );
  };

  const handleExecutePrint = (
    processedSheets: PreparedA4Sheet[],
    autoClearAfterPrint: boolean,
    earning?: PrintEarningSubmission,
    desktopPrint?: DesktopDirectPrintTarget
  ) => {
    const printedMode = mode;
    const wasBatchAll = printModalIsBatchAll;
    const singlePdfDocId = printModalSinglePdfDocId;
    const remainingActiveAfterThis = (
      ['idcard', 'pdf', 'excel', 'photos', 'passport'] as AppMode[]
    ).filter((m) => {
      if (m === printedMode) return false;
      if (m === 'idcard') return Boolean(idFront || idBack);
      if (m === 'pdf') return pdfDocs.some((d) => d.pages.some((p) => p.selected));
      if (m === 'excel') return Boolean(excelSheets[activeExcelIdx]?.rows.length);
      if (m === 'photos') return photos.length > 0;
      return passportPhotos.length > 0;
    });

    // Snapshot billing details now; the Payment Confirmation modal opens ONLY after Windows print closes
    const billSnapshot =
      earning && shopAccount
        ? (() => {
            const bill = getBillForPrintModal(
              earning.colorMode,
              earning.copies,
              earning.sidesOverride
            );
            return {
              amountInr: earning.amountInr,
              colorMode: earning.colorMode,
              sheetCount: bill.sheetCount,
              category: bill.category,
              itemSummary: bill.summary,
              customerName:
                activeJobCustomerName || allottedSourceLabel || 'Walk-in Customer',
              source: (activeJobCustomerName ? 'qr' : 'studio') as 'qr' | 'studio',
              autoClearAfterPrint,
              printedMode,
              wasBatchAll,
              remainingActiveAfterThis,
              singlePdfDocId,
            };
          })()
        : null;

    setPrintModalOpen(false);
    setPrintModalSheets(null);
    setPrintModalIsBatchAll(false);
    setPrintModalSinglePdfDocId(null);

    runSystemPrintWithRetry(
      processedSheets,
      () => {
        if (billSnapshot) {
          setPendingPayment(billSnapshot);
        } else {
          finalizeAfterPrint({
            autoClearAfterPrint,
            printedMode,
            wasBatchAll,
            remainingActiveAfterThis,
            singlePdfDocId,
          });
        }
      },
      desktopPrint
    );
  };

  const triggerBrowserPrint = (
    customPrintFn?: () => Promise<void> | void,
    expectedSheetCount = 0,
    expectedJobId?: number,
    expectedSheets?: PreparedA4Sheet[]
  ) => {
    const runWhenReady = (attemptsLeft: number) => {
      requestAnimationFrame(() => {
        if (
          expectedJobId !== undefined &&
          printJobSeqRef.current !== expectedJobId
        ) {
          return;
        }
        const container = document.querySelector<HTMLElement>('.print-only-sheets');
        const imgs = Array.from(
          container?.querySelectorAll<HTMLImageElement>('img') ?? []
        );
        const jobMatches =
          expectedJobId === undefined ||
          container?.dataset.printJob === String(expectedJobId);
        const countMatches =
          expectedSheetCount <= 0 || imgs.length === expectedSheetCount;
        const srcMatches =
          !expectedSheets ||
          (imgs.length === expectedSheets.length &&
            expectedSheets.every(
              (sheet, idx) => imgs[idx]?.getAttribute('src') === sheet.dataUrl
            ));

        // Wait until React strictly mounts this exact print job's sheets (never print stale DOM images)
        if ((!jobMatches || !countMatches || !srcMatches) && attemptsLeft > 0) {
          setTimeout(() => runWhenReady(attemptsLeft - 1), 35);
          return;
        }
        if (!jobMatches || !countMatches || !srcMatches) {
          return;
        }
        const decodePromises = imgs.map((img) => {
          if (img.complete && img.naturalWidth > 0) {
            return typeof img.decode === 'function'
              ? img.decode().catch(() => undefined)
              : Promise.resolve();
          }
          return new Promise<void>((resolve) => {
            const done = () => resolve();
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
          });
        });
        Promise.race([
          Promise.all(decodePromises),
          new Promise<void>((resolve) => setTimeout(resolve, 1500)),
        ]).finally(() => {
          requestAnimationFrame(() => {
            if (
              expectedJobId !== undefined &&
              printJobSeqRef.current !== expectedJobId
            ) {
              return;
            }
            if (customPrintFn) {
              void customPrintFn();
            } else {
              window.print();
            }
          });
        });
      });
    };
    runWhenReady(60);
  };

  const handleSignOut = async () => {
    clearAllCustomerFiles();
    if (authUser && !isAdmin && !distributorAccount) {
      await releaseDeviceSession(authUser.uid);
    }
    setActiveDeviceId('');
    setDeviceLimitBlocked(null);
    await signOutUser();
  };

  const handleReplaceOldDeviceSession = async () => {
    if (!authUser || !shopAccount) return;
    setDeviceActionBusy(true);
    try {
      const claim = await claimDeviceSession(
        authUser.uid,
        shopAccount.maxDevices || 1,
        { replaceOldest: true }
      );
      if (claim.allowed) {
        setActiveDeviceId(claim.currentDeviceId);
        setDeviceLimitBlocked(null);
      }
    } finally {
      setDeviceActionBusy(false);
    }
  };

  // Compute active modes in requested order: ID Card -> PDF -> Excel -> Photos -> Passport
  const hasIdCard = Boolean(idFront || idBack);
  const hasPassport = passportPhotos.length > 0;
  const selectedPdfCount = pdfDocs.reduce(
    (sum, doc) => sum + doc.pages.filter((p) => p.selected).length,
    0
  );
  const hasPdf = selectedPdfCount > 0;
  const activeExcelSheet = excelSheets[activeExcelIdx] ?? null;
  const hasExcel = Boolean(activeExcelSheet && activeExcelSheet.rows.length > 0);
  const hasPhotos = photos.length > 0;

  // Guard against accidental scroll-refresh / Ctrl+R / tab close wiping open customer files
  const hasLoadedCustomerFiles =
    hasIdCard ||
    hasPassport ||
    pdfDocs.length > 0 ||
    excelSheets.length > 0 ||
    hasPhotos ||
    pendingPdfUnlocks.length > 0;

  useEffect(() => {
    if (!hasLoadedCustomerFiles || customerRouteParams) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasLoadedCustomerFiles, customerRouteParams]);

  const activeModesList: ActiveModeSummary[] = [
    {
      modeKey: 'idcard',
      title: t.tabIdCard,
      detail: hasIdCard
        ? [idFront ? t.frontSide : '', idBack ? t.backSide : '']
            .filter(Boolean)
            .join(' + ')
        : '—',
      active: hasIdCard,
    },
    {
      modeKey: 'pdf',
      title: t.tabPdf,
      detail: hasPdf
        ? `${pdfDocs.length} PDF(s) (${selectedPdfCount} pages)`
        : '—',
      active: hasPdf,
    },
    {
      modeKey: 'excel',
      title: t.tabExcel,
      detail: hasExcel
        ? `${excelFileName || 'Workbook'} · ${activeExcelSheet?.name ?? ''}`
        : '—',
      active: hasExcel,
    },
    {
      modeKey: 'photos',
      title: t.tabPhotos,
      detail: hasPhotos ? `${photos.length} photo(s)` : '—',
      active: hasPhotos,
    },
    {
      modeKey: 'passport',
      title: t.tabPassport,
      detail: hasPassport
        ? `${passportPhotos.length} photo(s) · ${passportSettings.sheetSize}`
        : '—',
      active: hasPassport,
    },
  ];
  const activeModesCount = activeModesList.filter((m) => m.active).length;

  const handlePrintAllActiveModes = async () => {
    setBuilding(true);
    try {
      const combined: PreparedA4Sheet[] = [];
      if (hasIdCard) {
        combined.push(
          ...(await buildIdCardA4Sheets(idFront, idBack, idSettings, paperSize))
        );
      }
      if (hasPdf) {
        combined.push(
          ...(await buildMultiPdfA4Sheets(pdfDocs, pdfSettings, paperSize))
        );
      }
      if (hasExcel && activeExcelSheet) {
        combined.push(
          ...buildExcelA4Sheets(activeExcelSheet, excelSettings, paperSize)
        );
      }
      if (hasPhotos) {
        combined.push(
          ...(await buildPhotoA4Sheets(photos, photoSettings, paperSize))
        );
      }
      if (hasPassport) {
        combined.push(
          ...(await buildPassportPhotoSheets(passportPhotos, passportSettings))
        );
      }
      if (combined.length > 0) {
        setPrintModalSinglePdfDocId(null);
        setPrintModalSheets(combined);
        setPrintModalIsBatchAll(true);
        setPrintModalOpen(true);
      }
    } finally {
      setBuilding(false);
    }
  };

  const handleBatchExportZip = async (
    selectedModes: AppMode[],
    format: BatchZipFormat
  ) => {
    const entries: BatchModeExportEntry[] = [];
    if (selectedModes.includes('idcard') && hasIdCard) {
      const sheets = await buildIdCardA4Sheets(
        idFront,
        idBack,
        idSettings,
        paperSize
      );
      entries.push({ modeKey: 'idcard', folderName: '01_ID_Card', sheets });
    }
    if (selectedModes.includes('pdf') && hasPdf) {
      const sheets = await buildMultiPdfA4Sheets(
        pdfDocs,
        pdfSettings,
        paperSize
      );
      entries.push({ modeKey: 'pdf', folderName: '02_PDF_Pages', sheets });
    }
    if (selectedModes.includes('excel') && hasExcel && activeExcelSheet) {
      const sheets = buildExcelA4Sheets(
        activeExcelSheet,
        excelSettings,
        paperSize
      );
      entries.push({ modeKey: 'excel', folderName: '03_Excel_Fit', sheets });
    }
    if (selectedModes.includes('photos') && hasPhotos) {
      const sheets = await buildPhotoA4Sheets(
        photos,
        photoSettings,
        paperSize
      );
      entries.push({ modeKey: 'photos', folderName: '04_Photos', sheets });
    }
    if (selectedModes.includes('passport') && hasPassport) {
      const sheets = await buildPassportPhotoSheets(
        passportPhotos,
        passportSettings
      );
      entries.push({ modeKey: 'passport', folderName: '05_Passport_Print', sheets });
    }

    const zipBlob = await exportActiveModesToZipBlob(entries, paperSize, format);
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    a.download = `PrintPrep_Batch_${paperSize}_${stamp}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const pickSmartPhotoPreset = (count: number): PhotoLayoutPreset => {
    if (count <= 1) return '1-up';
    if (count === 2) return '2-up';
    if (count <= 4) return '4-up';
    if (count <= 6) return '6-up';
    return '8-up';
  };

  const handleMoveIdCardToPhotos = async () => {
    const sides = [idFront, idBack].filter((s): s is IdCardSide => Boolean(s));
    if (sides.length === 0) return;
    setBuilding(true);
    try {
      const converted: PhotoItem[] = [];
      for (let i = 0; i < sides.length; i += 1) {
        const side = sides[i];
        const transform: ImageTransform = {
          ...DEFAULT_TRANSFORM,
          rotation: side.transform.rotation,
          crop: { ...side.transform.crop },
          filter: side.transform.filter,
          autoColor: side.transform.autoColor,
        };
        const preview = await renderTransformedImage(
          side.sourceDataUrl,
          transform,
          1400
        );
        converted.push({
          id: `ph-id-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          fileName: side.fileName,
          sourceDataUrl: side.sourceDataUrl,
          naturalWidth: side.naturalWidth,
          naturalHeight: side.naturalHeight,
          transform,
          croppedPreviewUrl: preview,
          copies: 1,
        });
      }
      setPhotos((prev) => {
        const next = [...converted, ...prev];
        const totalCopies = next.reduce((sum, p) => sum + p.copies, 0);
        setPhotoSettings((ps) => ({
          ...ps,
          photoSizePreset: 'auto-grid',
          preset: pickSmartPhotoPreset(totalCopies),
        }));
        return next;
      });
      setIdFront(null);
      setIdBack(null);
      setMode('photos');
    } finally {
      setBuilding(false);
    }
  };

  const triggerWordDownloadFallback = (
    name: string,
    mimeType: string,
    bytes: Uint8Array
  ) => {
    const safeBytes = new Uint8Array(bytes);
    const blob = new Blob([safeBytes], {
      type:
        mimeType && mimeType !== 'application/octet-stream'
          ? mimeType
          : name.toLowerCase().endsWith('.doc')
          ? 'application/msword'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const resolveWordEntriesToPdf = async (
    entries: Array<{ name: string; mimeType: string; bytes: Uint8Array }>
  ): Promise<{ docs: PdfDocumentItem[]; notices: string[] }> => {
    const docs: PdfDocumentItem[] = [];
    const notices: string[] = [];
    const bridge = window.printprepDesktop;
    const canConvert = typeof bridge?.convertWordToPdf === 'function';

    for (const entry of entries) {
      if (entry.bytes.byteLength === 0) {
        notices.push(`${entry.name}: ${t.pdfLoadError} (0 bytes)`);
        continue;
      }

      if (canConvert && bridge?.convertWordToPdf) {
        showIntakeNotice(
          lang === 'ta'
            ? `MS Word → PDF மாற்றுகிறது: ${entry.name}...`
            : `Converting Word → PDF: ${entry.name}...`
        );
        const bytesBase64 = uint8ToBase64(entry.bytes);
        const res = await bridge.convertWordToPdf({
          fileName: entry.name,
          bytesBase64,
        });

        if (res.ok && res.pdfBase64) {
          try {
            const pdfBytes = base64ToUint8Array(res.pdfBase64);
            const { thumbs, hasDigitalSignature } = await loadPdfWithSignatureInfo(
              pdfBytes
            );
            if (thumbs.length > 0) {
              const outName =
                res.fileName || entry.name.replace(/\.docx?$/i, '.pdf');
              docs.push({
                id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                fileName: outName,
                bytes: pdfBytes,
                pages: thumbs,
                hasDigitalSignature,
              });
              showIntakeNotice(
                lang === 'ta'
                  ? `Word தயார் (${thumbs.length} பக்கம்): ${outName}`
                  : `Word ready (${thumbs.length}p): ${outName}`
              );
              continue;
            }
          } catch (err) {
            const code = err instanceof Error ? err.message : '';
            notices.push(
              `${entry.name}: ${code === 'PDF_PASSWORD_PROTECTED' ? t.pdfPasswordError : t.pdfLoadError}`
            );
            continue;
          }
        }

        if (res.error === 'WORD_PASSWORD_PROTECTED') {
          notices.push(
            lang === 'ta'
              ? `${entry.name}: பாஸ்வேர்ட் உள்ள Word ஃபைல். MS Word-இல் திறக்கவும்.`
              : `${entry.name}: Password-protected Word file. Open in MS Word.`
          );
          if (typeof bridge.openWordFile === 'function') {
            await bridge.openWordFile({ fileName: entry.name, bytesBase64 });
          }
          continue;
        }

        if (typeof bridge.openWordFile === 'function') {
          const opened = await bridge.openWordFile({
            fileName: entry.name,
            bytesBase64,
          });
          if (opened.ok) {
            const reason = res.message ? ` (${res.message.slice(0, 90)})` : '';
            notices.push(
              lang === 'ta'
                ? `${entry.name}: PDF மாற்ற முடியவில்லை — MS Word-இல் திறக்கப்பட்டுள்ளது.${reason}`
                : `${entry.name}: Could not auto-convert — opened in MS Word.${reason}`
            );
            continue;
          }
        }

        triggerWordDownloadFallback(entry.name, entry.mimeType, entry.bytes);
        notices.push(
          lang === 'ta'
            ? `${entry.name}: MS Word கிடைக்கவில்லை. டவுன்லோட் செய்யப்பட்டது — Word-இல் திறந்து பிரிண்ட் கொடுக்கவும்.${res.message ? ` (${res.message.slice(0, 80)})` : ''}`
            : `${entry.name}: MS Word not found. Downloaded — open in Word to print.${res.message ? ` (${res.message.slice(0, 80)})` : ''}`
        );
        continue;
      }

      // Old Desktop .exe without Word bridge OR plain browser mode
      triggerWordDownloadFallback(entry.name, entry.mimeType, entry.bytes);
      if (bridge?.isDesktop) {
        const ver = bridge.appVersion ? `v${bridge.appVersion}` : 'old';
        notices.push(
          lang === 'ta'
            ? `${entry.name}: நீங்கள் பழைய .exe (${ver}) பயன்படுத்துகிறீர்கள்! புதிய .exe v1.3.6 இன்ஸ்டால் செய்தால் Word தானாக PDF-ஆக மாறும். இப்போது டவுன்லோட் செய்யப்பட்டது.`
            : `${entry.name}: Outdated desktop .exe (${ver})! Install v1.3.6 to auto-convert Word → PDF. Downloaded for now.`
        );
      } else {
        notices.push(
          lang === 'ta'
            ? `${entry.name}: டவுன்லோட் செய்யப்பட்டது — MS Word-இல் திறந்து பிரிண்ட் கொடுக்கவும். (Desktop .exe v1.3.6 தானாக PDF-ஆக மாற்றும்)`
            : `${entry.name}: Downloaded — open in MS Word to print. (Desktop .exe v1.3.6 auto-converts to PDF)`
        );
      }
    }

    return { docs, notices };
  };

  const handleUnlockPendingPdf = async (password: string) => {
    const active = pendingPdfUnlocks[0];
    if (!active) return;
    setPdfUnlockBusy(true);
    setPdfUnlockError(null);
    try {
      if (active.target === 'idcard') {
        const side: 'front' | 'back' = active.side ?? 'front';
        const rendered = await renderPdfPageAsImage(active.bytes, 1, 1500, password);
        const transform: ImageTransform = {
          ...DEFAULT_TRANSFORM,
          filter: 'original',
        };
        const croppedPreviewUrl = await renderTransformedImage(
          rendered.dataUrl,
          transform,
          1600
        );
        const idSide: IdCardSide = {
          id: side,
          fileName: active.fileName,
          sourceDataUrl: rendered.dataUrl,
          naturalWidth: rendered.width,
          naturalHeight: rendered.height,
          transform,
          croppedPreviewUrl,
        };
        if (side === 'front') setIdFront(idSide);
        else setIdBack(idSide);
        setMode('idcard');
      } else {
        const { thumbs, hasDigitalSignature } = await loadPdfWithSignatureInfo(
          active.bytes,
          password
        );
        if (thumbs.length === 0) {
          setPdfUnlockError(t.pdfLoadError);
          return;
        }
        setPdfDocs((prev) => [
          ...prev,
          {
            id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            fileName: active.fileName,
            bytes: active.bytes,
            pages: thumbs,
            password,
            hasDigitalSignature,
          },
        ]);
        setMode('pdf');
      }

      setPendingPdfUnlocks((prev) => prev.slice(1));
      setWorkspaceError(null);
      showIntakeNotice(
        lang === 'ta'
          ? `PDF திறக்கப்பட்டது: ${active.fileName}`
          : `PDF unlocked: ${active.fileName}`
      );
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'PDF_PASSWORD_PROTECTED') {
        setPdfUnlockError(
          lang === 'ta'
            ? 'தவறான பாஸ்வேர்ட். மீண்டும் முயற்சிக்கவும்.'
            : 'Incorrect password. Please try again.'
        );
      } else {
        setPdfUnlockError(t.pdfLoadError);
      }
    } finally {
      setPdfUnlockBusy(false);
    }
  };

  const handleOpenPdfInAdobe = async (doc: PdfDocumentItem) => {
    const bridge = window.printprepDesktop;
    if (typeof bridge?.openPdfExternal === 'function') {
      const res = await bridge.openPdfExternal({
        fileName: doc.fileName,
        bytesBase64: uint8ToBase64(doc.bytes),
      });
      if (res.ok) {
        showIntakeNotice(
          res.viewer === 'adobe'
            ? lang === 'ta'
              ? `Adobe Reader-இல் திறக்கப்பட்டது: ${doc.fileName}`
              : `Opened in Adobe Reader: ${doc.fileName}`
            : lang === 'ta'
            ? `PDF viewer-இல் திறக்கப்பட்டது (கிரீன் டிக்-க்கு Adobe Reader நிறுவவும்): ${doc.fileName}`
            : `Opened in default PDF viewer (install Adobe Reader for Green Tick): ${doc.fileName}`
        );
        return;
      }
    }

    const safeBytes = new Uint8Array(doc.bytes);
    const blob = new Blob([safeBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    setWorkspaceError(
      lang === 'ta'
        ? `${doc.fileName}: டவுன்லோட் செய்யப்பட்டது — உண்மையான கிரீன் டிக் உடன் பிரிண்ட் எடுக்க Adobe Reader-இல் திறக்கவும்.`
        : `${doc.fileName}: Downloaded — open in Adobe Reader to verify & print the Green Tick.`
    );
  };

  const handleUploadMixedFiles = async (
    fileList: FileList | File[],
    sourceTag?: string
  ) => {
    const allFiles = Array.isArray(fileList) ? fileList : Array.from(fileList);
    if (allFiles.length === 0) return;
    setBuilding(true);
    setWorkspaceError(null);
    try {
      const classified = classifyLiveFiles(
        allFiles.map((f) => ({
          name: f.name,
          mimeType: f.type || '',
          file: f,
        }))
      );

      let firstMode: AppMode | null = null;
      const errors: string[] = [];

      // Generic photos (including WhatsApp downloads) always land in Multi Photo first.
      // Shop owners can tap "Use as ID Card" when 2 photos are present, or "Move to Multi Photo" from ID Card.
      const plainPhotoCandidates: Array<{ file: File; dataUrl: string }> =
        await Promise.all(
          classified.photoFiles.map(async (item) => ({
            file: item.file,
            dataUrl: await readFileAsDataUrl(item.file),
          }))
        );

      const idQueue: Array<{ file: File; preloadedDataUrl?: string }> =
        classified.idCardFiles.map((f) => ({ file: f.file }));

      // Max 2 sides belong to ID Card (Front + Back); any extras remain in regular photos
      if (idQueue.length > 2) {
        const overflow = idQueue.splice(2);
        for (const extra of overflow) {
          const dataUrl =
            extra.preloadedDataUrl ?? (await readFileAsDataUrl(extra.file));
          plainPhotoCandidates.push({ file: extra.file, dataUrl });
        }
      }

      if (idQueue.length > 0) {
        const readSide = async (
          entry: { file: File; preloadedDataUrl?: string },
          side: 'front' | 'back'
        ): Promise<IdCardSide> => {
          let sourceDataUrl: string;
          let width = 0;
          let height = 0;
          if (
            /\.pdf$/i.test(entry.file.name) ||
            entry.file.type === 'application/pdf'
          ) {
            const bytes = new Uint8Array(await entry.file.arrayBuffer());
            const rendered = await renderPdfPageAsImage(bytes, 1, 1500);
            sourceDataUrl = rendered.dataUrl;
            width = rendered.width;
            height = rendered.height;
          } else {
            sourceDataUrl =
              entry.preloadedDataUrl ?? (await readFileAsDataUrl(entry.file));
            const img = await loadImageElement(sourceDataUrl);
            width = img.width;
            height = img.height;
          }
          const transform: ImageTransform = {
            ...DEFAULT_TRANSFORM,
          };
          const croppedPreviewUrl = await renderTransformedImage(
            sourceDataUrl,
            transform,
            1600
          );
          return {
            id: side,
            fileName: entry.file.name,
            sourceDataUrl,
            naturalWidth: width,
            naturalHeight: height,
            transform,
            croppedPreviewUrl,
          };
        };

        try {
          if (idQueue.length === 1 && idFront && !idBack) {
            setIdBack(await readSide(idQueue[0], 'back'));
          } else {
            if (idQueue[0]) {
              setIdFront(await readSide(idQueue[0], 'front'));
            }
            if (idQueue[1]) {
              setIdBack(await readSide(idQueue[1], 'back'));
            }
          }
          firstMode = firstMode ?? 'idcard';
        } catch (err) {
          const code = err instanceof Error ? err.message : '';
          if (code === 'PDF_PASSWORD_PROTECTED') {
            for (let i = 0; i < Math.min(idQueue.length, 2); i++) {
              const entry = idQueue[i];
              if (
                /\.pdf$/i.test(entry.file.name) ||
                entry.file.type === 'application/pdf'
              ) {
                const lockedBytes = new Uint8Array(await entry.file.arrayBuffer());
                const side: 'front' | 'back' =
                  idQueue.length === 1 && idFront && !idBack
                    ? 'back'
                    : i === 0
                    ? 'front'
                    : 'back';
                setPendingPdfUnlocks((prev) => [
                  ...prev,
                  {
                    id: `lock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    fileName: entry.file.name,
                    bytes: lockedBytes,
                    target: 'idcard',
                    side,
                  },
                ]);
              }
            }
          } else {
            errors.push(t.pdfLoadError);
          }
        }
      }

      if (classified.pdfFiles.length > 0) {
        if (!firstMode) {
          firstMode = 'pdf';
          setMode('pdf');
        }
        const PDF_CONCURRENCY = 4;
        for (let i = 0; i < classified.pdfFiles.length; i += PDF_CONCURRENCY) {
          const chunk = classified.pdfFiles.slice(i, i + PDF_CONCURRENCY);
          await Promise.all(
            chunk.map(async (item) => {
              const bytes = new Uint8Array(await item.file.arrayBuffer());
              const docId = `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
              try {
                const { thumbs, hasDigitalSignature } = await loadPdfWithSignatureInfo(
                  bytes,
                  undefined,
                  (updatedThumbs) => {
                    setPdfDocs((prev) =>
                      prev.map((d) =>
                        d.id === docId
                          ? {
                              ...d,
                              pages: updatedThumbs.map((ut) => {
                                const cur = d.pages.find((p) => p.pageNumber === ut.pageNumber);
                                return cur
                                  ? {
                                      ...ut,
                                      selected: cur.selected,
                                      rotation: cur.rotation,
                                      clean: cur.clean,
                                    }
                                  : ut;
                              }),
                            }
                          : d
                      )
                    );
                  }
                );
                const doc: PdfDocumentItem = {
                  id: docId,
                  fileName: item.file.name,
                  bytes,
                  pages: thumbs,
                  hasDigitalSignature,
                };
                // Show each PDF the instant Page 1 renders instead of waiting for all pages
                setPdfDocs((prev) => [...prev, doc]);
              } catch (err) {
                const code = err instanceof Error ? err.message : '';
                if (code === 'PDF_PASSWORD_PROTECTED') {
                  setPendingPdfUnlocks((prev) => [
                    ...prev,
                    {
                      id: `lock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      fileName: item.file.name,
                      bytes,
                      target: 'pdf',
                    },
                  ]);
                  return;
                }
                const detail =
                  code === 'PDF_EMPTY_FILE'
                    ? `${t.pdfLoadError} (0 bytes)`
                    : code && code !== 'PDF_INVALID_OR_CORRUPT'
                    ? `${t.pdfLoadError} (${code.slice(0, 80)})`
                    : t.pdfLoadError;
                errors.push(`${item.file.name}: ${detail}`);
              }
            })
          );
        }
      }

      if (classified.wordFiles.length > 0) {
        const wordEntries = await Promise.all(
          classified.wordFiles.map(async (item) => ({
            name: item.file.name,
            mimeType: item.file.type || '',
            bytes: new Uint8Array(await item.file.arrayBuffer()),
          }))
        );
        const { docs: wordDocs, notices } = await resolveWordEntriesToPdf(wordEntries);
        if (wordDocs.length > 0) {
          setPdfDocs((prev) => [...prev, ...wordDocs]);
          firstMode = firstMode ?? 'pdf';
        }
        if (notices.length > 0) {
          errors.push(...notices);
        }
      }

      if (classified.excelFiles.length > 0) {
        const multiExcel = classified.excelFiles.length > 1;
        const mergedSheets: ExcelSheetParsed[] = [];
        for (const item of classified.excelFiles) {
          const buf = await item.file.arrayBuffer();
          const parsed = await parseExcelFile(buf);
          parsed.forEach((sh) => {
            mergedSheets.push(
              multiExcel
                ? { ...sh, name: `${item.file.name.replace(/\.[^.]+$/, '')} · ${sh.name}` }
                : sh
            );
          });
        }
        if (mergedSheets.length > 0) {
          setExcelFileName(
            multiExcel
              ? `${classified.excelFiles.length} Excel files`
              : classified.excelFiles[0].file.name
          );
          setExcelSheets(mergedSheets);
          setActiveExcelIdx(0);
          firstMode = firstMode ?? 'excel';
        }
      }

      if (plainPhotoCandidates.length > 0) {
        const addedPhotos: PhotoItem[] = await Promise.all(
          plainPhotoCandidates.map(async (item) => {
            const dataUrl = item.dataUrl;
            const img = await loadImageElement(dataUrl);
            const transform: ImageTransform = {
              ...DEFAULT_TRANSFORM,
            };
            const preview = await renderTransformedImage(dataUrl, transform, 1400);
            return {
              id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              fileName: item.file.name,
              sourceDataUrl: dataUrl,
              naturalWidth: img.width,
              naturalHeight: img.height,
              transform,
              croppedPreviewUrl: preview,
              copies: 1,
            };
          })
        );
        if (addedPhotos.length > 0) {
          setPhotos((prev) => {
            const next = [...prev, ...addedPhotos];
            setPhotoSettings((ps) => ({
              ...ps,
              photoSizePreset: 'auto-grid',
              preset: pickSmartPhotoPreset(next.length),
            }));
            return next;
          });
          firstMode = firstMode ?? 'photos';
        }
      }

      setPrintedModes([]);
      if (sourceTag) {
        setAllottedSourceLabel(
          allFiles.length > 1 ? `${sourceTag} · ${allFiles.length} files` : sourceTag
        );
      } else {
        setAllottedSourceLabel(allFiles.length > 1 ? `${allFiles.length} files` : null);
      }
      if (errors.length > 0) {
        setWorkspaceError(errors[0]);
      }
      if (firstMode) {
        setMode(firstMode);
      }
    } finally {
      setBuilding(false);
    }
  };

  const handleUploadMixedFilesRef = useRef(handleUploadMixedFiles);
  handleUploadMixedFilesRef.current = handleUploadMixedFiles;

  const handleLoadLiveJob = async (
    jobMeta: LiveCustomerJobMeta,
    forceMode?: AppMode,
    autoPrintAfterLoad = false
  ) => {
    if (!shopAccount?.deskCode || !shopAccount?.deskSecret) return;
    setLoadingJobId(jobMeta.jobId);
    try {
      const payload = await consumeDeskJob(
        shopAccount.deskCode,
        shopAccount.deskSecret,
        jobMeta.jobId
      );
      setLiveJobs((prev) => prev.filter((j) => j.jobId !== jobMeta.jobId));

      // Clear ALL leftover files/settings from the previous customer before loading the new customer
      clearAllCustomerFiles();
      setPendingPdfUnlocks([]);
      setPdfUnlockError(null);
      setPrintModalOpen(false);
      setPaperSize('A4');
      setPdfSettings((prev) => ({ ...prev, scanClean: undefined }));

      const isBw = payload.printColor === 'bw';
      setActiveJobCustomerName(payload.customerName || null);
      setAllottedSourceLabel(payload.customerName || null);
      setActiveJobPrintColor(isBw ? 'bw' : 'color');
      setActiveJobHasExplicitColor(true);
      setActiveJobCopies(Math.max(1, payload.copies || 1));

      // Explicit single-tab override if user clicked ID / Passport / PDF / Excel / Photo pill
      if (forceMode) {
        if (forceMode === 'idcard') {
          const candidates = payload.files.filter(
            (f) => isImageLiveFile(f) || isPdfLiveFile(f)
          );
          if (candidates[0]) {
            try {
              setIdFront(await liveFileToIdCardSide(candidates[0], 'front', isBw));
            } catch (err) {
              const code = err instanceof Error ? err.message : '';
              if (code === 'PDF_PASSWORD_PROTECTED') {
                setPendingPdfUnlocks((prev) => [
                  ...prev,
                  {
                    id: `lock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    fileName: candidates[0].name,
                    bytes: getLiveFileBytes(candidates[0]),
                    target: 'idcard',
                    side: 'front',
                    bwTone: isBw,
                  },
                ]);
              } else {
                setWorkspaceError(`${candidates[0].name}: ${t.pdfLoadError}`);
              }
            }
          } else {
            setIdFront(null);
          }
          if (candidates[1]) {
            try {
              setIdBack(await liveFileToIdCardSide(candidates[1], 'back', isBw));
            } catch (err) {
              const code = err instanceof Error ? err.message : '';
              if (code === 'PDF_PASSWORD_PROTECTED') {
                setPendingPdfUnlocks((prev) => [
                  ...prev,
                  {
                    id: `lock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    fileName: candidates[1].name,
                    bytes: getLiveFileBytes(candidates[1]),
                    target: 'idcard',
                    side: 'back',
                    bwTone: isBw,
                  },
                ]);
              } else {
                setWorkspaceError(`${candidates[1].name}: ${t.pdfLoadError}`);
              }
            }
          } else {
            setIdBack(null);
          }
          setMode('idcard');
        } else if (forceMode === 'passport') {
          const photoItems = await liveFilesToPhotoItems(
            payload.files,
            isBw,
            payload.copies > 1 ? payload.copies : 8
          );
          setPassportPhotos(photoItems);
          setActiveJobCopies(1);
          setMode('passport');
        } else if (forceMode === 'pdf') {
          const allPdfs = payload.files.filter(isPdfLiveFile);
          const allWords = payload.files.filter(isWordLiveFile);
          if (allPdfs.length > 0 || allWords.length > 0) {
            const loadedDocs: PdfDocumentItem[] = [];
            for (const f of allPdfs) {
              try {
                const { fileName, bytes, thumbs, hasDigitalSignature } =
                  await liveFileToPdfData(f);
                loadedDocs.push({
                  id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  fileName,
                  bytes,
                  pages: thumbs,
                  hasDigitalSignature,
                  ...(f.printSides ? { printSides: f.printSides } : {}),
                  ...(f.printColor ? { printColor: f.printColor } : {}),
                  ...(typeof f.copies === 'number' ? { copies: f.copies } : {}),
                });
              } catch (err) {
                const code = err instanceof Error ? err.message : '';
                if (code === 'PDF_PASSWORD_PROTECTED') {
                  setPendingPdfUnlocks((prev) => [
                    ...prev,
                    {
                      id: `lock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      fileName: f.name,
                      bytes: getLiveFileBytes(f),
                      target: 'pdf',
                    },
                  ]);
                } else {
                  setWorkspaceError(`${f.name}: ${t.pdfLoadError}`);
                }
              }
            }
            if (allWords.length > 0) {
              for (const wf of allWords) {
                const { docs: wordDocs, notices } = await resolveWordEntriesToPdf([
                  {
                    name: wf.name,
                    mimeType: wf.mimeType,
                    bytes: getLiveFileBytes(wf),
                  },
                ]);
                for (const wd of wordDocs) {
                  loadedDocs.push({
                    ...wd,
                    ...(wf.printSides ? { printSides: wf.printSides } : {}),
                    ...(wf.printColor ? { printColor: wf.printColor } : {}),
                    ...(typeof wf.copies === 'number' ? { copies: wf.copies } : {}),
                  });
                }
                if (notices.length > 0) {
                  setWorkspaceError(notices[0]);
                }
              }
            }
            if (loadedDocs.length > 0) {
              setPdfDocs(loadedDocs);
              setPdfSettings((prev) => ({
                ...prev,
                filter: 'original',
              }));
              setMode('pdf');
            }
          } else {
            const photoItems = await liveFilesToPhotoItems(
              payload.files,
              isBw,
              payload.copies
            );
            setPhotos(photoItems);
            setActiveJobCopies(1);
            setMode('photos');
          }
        } else if (forceMode === 'excel') {
          const excelFile = payload.files.find(isExcelLiveFile);
          if (excelFile) {
            const { fileName, sheets } = await liveFileToExcelSheets(excelFile);
            setExcelFileName(fileName);
            setExcelSheets(sheets);
            setActiveExcelIdx(0);
            setMode('excel');
          }
        } else {
          const photoItems = await liveFilesToPhotoItems(
            payload.files,
            isBw,
            payload.copies
          );
          setPhotos(photoItems);
          setActiveJobCopies(1);
          setPhotoSettings((prev) => ({
            ...prev,
            preset: pickSmartPhotoPreset(
              photoItems.reduce((s, p) => s + p.copies, 0)
            ),
          }));
          setMode('photos');
        }
        setAdminViewOpen(false);
        return;
      }

      // Smart All-in-One Open / Direct Print: distribute ALL PDFs, Excel, ID cards & Photos together!
      setWorkspaceError(null);
      const errors: string[] = [];
      const classified = classifyLiveFiles(payload.files);

      // Generic photos always land in Multi Photo first (same clean behavior as QR & WhatsApp downloads).
      const remainingPlainPhotos = [...classified.photoFiles];
      const idCandidates = [...classified.idCardFiles];
      if (idCandidates.length > 2) {
        remainingPlainPhotos.unshift(...idCandidates.splice(2));
      }

      let nextIdFront: IdCardSide | null = null;
      let nextIdBack: IdCardSide | null = null;

      if (idCandidates[0]) {
        try {
          nextIdFront = await liveFileToIdCardSide(idCandidates[0], 'front', isBw);
        } catch (err) {
          const code = err instanceof Error ? err.message : '';
          if (code === 'PDF_PASSWORD_PROTECTED') {
            setPendingPdfUnlocks((prev) => [
              ...prev,
              {
                id: `lock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                fileName: idCandidates[0].name,
                bytes: getLiveFileBytes(idCandidates[0]),
                target: 'idcard',
                side: 'front',
                bwTone: isBw,
              },
            ]);
          } else {
            errors.push(`${idCandidates[0].name}: ${t.pdfLoadError}`);
          }
        }
      }
      if (idCandidates[1]) {
        try {
          nextIdBack = await liveFileToIdCardSide(idCandidates[1], 'back', isBw);
        } catch (err) {
          const code = err instanceof Error ? err.message : '';
          if (code === 'PDF_PASSWORD_PROTECTED') {
            setPendingPdfUnlocks((prev) => [
              ...prev,
              {
                id: `lock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                fileName: idCandidates[1].name,
                bytes: getLiveFileBytes(idCandidates[1]),
                target: 'idcard',
                side: 'back',
                bwTone: isBw,
              },
            ]);
          } else {
            errors.push(`${idCandidates[1].name}: ${t.pdfLoadError}`);
          }
        }
      }

      const nextPdfDocs: PdfDocumentItem[] = [];
      for (const pf of classified.pdfFiles) {
        try {
          const { fileName, bytes, thumbs, hasDigitalSignature } =
            await liveFileToPdfData(pf);
          nextPdfDocs.push({
            id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            fileName,
            bytes,
            pages: thumbs,
            hasDigitalSignature,
            ...(pf.printSides ? { printSides: pf.printSides } : {}),
            ...(pf.printColor ? { printColor: pf.printColor } : {}),
            ...(typeof pf.copies === 'number' ? { copies: pf.copies } : {}),
          });
        } catch (err) {
          const code = err instanceof Error ? err.message : '';
          if (code === 'PDF_PASSWORD_PROTECTED') {
            setPendingPdfUnlocks((prev) => [
              ...prev,
              {
                id: `lock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                fileName: pf.name,
                bytes: getLiveFileBytes(pf),
                target: 'pdf',
              },
            ]);
          } else {
            errors.push(`${pf.name}: ${t.pdfLoadError}`);
          }
        }
      }
      if (classified.wordFiles.length > 0) {
        for (const wf of classified.wordFiles) {
          const { docs: wordDocs, notices } = await resolveWordEntriesToPdf([
            {
              name: wf.name,
              mimeType: wf.mimeType,
              bytes: getLiveFileBytes(wf),
            },
          ]);
          for (const wd of wordDocs) {
            nextPdfDocs.push({
              ...wd,
              ...(wf.printSides ? { printSides: wf.printSides } : {}),
              ...(wf.printColor ? { printColor: wf.printColor } : {}),
              ...(typeof wf.copies === 'number' ? { copies: wf.copies } : {}),
            });
          }
          if (notices.length > 0) {
            errors.push(...notices);
          }
        }
      }
      const nextPdfSettings: PdfSettings = {
        ...pdfSettings,
        filter: 'original',
        scanClean: undefined,
      };

      let nextExcelName = '';
      let nextExcelSheets: ExcelSheetParsed[] = [];
      if (classified.excelFiles.length > 0) {
        const multiExcel = classified.excelFiles.length > 1;
        for (const ef of classified.excelFiles) {
          const parsed = await liveFileToExcelSheets(ef);
          parsed.sheets.forEach((sh) => {
            nextExcelSheets.push(
              multiExcel
                ? { ...sh, name: `${parsed.fileName.replace(/\.[^.]+$/, '')} · ${sh.name}` }
                : sh
            );
          });
        }
        nextExcelName = multiExcel
          ? `${classified.excelFiles.length} Excel files`
          : classified.excelFiles[0].name;
      }

      const hasNonPhotoDocs =
        Boolean(nextIdFront || nextIdBack) ||
        nextPdfDocs.length > 0 ||
        nextExcelSheets.length > 0;
      const nextPhotos =
        remainingPlainPhotos.length > 0
          ? await liveFilesToPhotoItems(
              remainingPlainPhotos,
              isBw,
              hasNonPhotoDocs ? 1 : payload.copies
            )
          : [];
      if (!hasNonPhotoDocs && nextPhotos.length > 0) {
        setActiveJobCopies(1);
      }
      const totalPhotoCopies = nextPhotos.reduce((s, p) => s + p.copies, 0);
      const nextPhotoSettings: PhotoSettings = {
        ...photoSettings,
        photoSizePreset: 'auto-grid',
        preset: pickSmartPhotoPreset(totalPhotoCopies),
      };

      // Update studio state across all populated modes
      setIdFront(nextIdFront);
      setIdBack(nextIdBack);
      setPassportPhotos([]);
      setPdfDocs(nextPdfDocs);
      setPdfSettings(nextPdfSettings);
      setExcelFileName(nextExcelName);
      setExcelSheets(nextExcelSheets);
      setActiveExcelIdx(0);
      setPhotos(nextPhotos);
      setPhotoSettings(nextPhotoSettings);
      setPrintedModes([]);
      setAllottedSourceLabel(payload.customerName || null);

      if (errors.length > 0) {
        setWorkspaceError(errors[0]);
      }

      const suggested = inferSuggestedMode(jobMeta);
      if (nextIdFront) setMode('idcard');
      else if (nextPdfDocs.length > 0) setMode('pdf');
      else if (nextExcelSheets.length > 0) setMode('excel');
      else if (nextPhotos.length > 0) setMode('photos');
      else setMode(suggested);

      setAdminViewOpen(false);

      // If "Direct Print" was clicked, check if PDFs have per-file settings that cannot be combined safely
      if (autoPrintAfterLoad) {
        const hasOtherModesWithPdf =
          nextPdfDocs.length > 0 &&
          (Boolean(nextIdFront || nextIdBack) ||
            nextExcelSheets.length > 0 ||
            nextPhotos.length > 0);
        const hasMixedPerFilePdfSettings = (() => {
          if (nextPdfDocs.length === 0) return false;
          if (hasOtherModesWithPdf) {
            return nextPdfDocs.some(
              (d) =>
                (typeof d.copies === 'number' && d.copies !== (payload.copies ?? 1)) ||
                (d.printColor && d.printColor !== (isBw ? 'bw' : 'color')) ||
                d.printSides === 'double'
            );
          }
          if (nextPdfDocs.length <= 1) return false;
          const baseColor = nextPdfDocs[0].printColor ?? (isBw ? 'bw' : 'color');
          const baseCopies = nextPdfDocs[0].copies ?? payload.copies ?? 1;
          const baseSides = nextPdfDocs[0].printSides ?? 'single';
          return nextPdfDocs.some(
            (d) =>
              (d.printColor ?? (isBw ? 'bw' : 'color')) !== baseColor ||
              (d.copies ?? payload.copies ?? 1) !== baseCopies ||
              (d.printSides ?? 'single') !== baseSides
          );
        })();

        if (hasMixedPerFilePdfSettings) {
          setMode('pdf');
          showIntakeNotice(
            lang === 'ta'
              ? 'ஒவ்வொரு PDF-க்கும் தனித்தனி ஆப்ஷன் (Copies / 1-Side / 2-Side / Color) உள்ளது — ஒவ்வொன்றின் Print பட்டனை அழுத்தித் தனித்தனியாகப் பிரிண்ட் செய்யவும்.'
              : 'PDFs have different settings (Copies / Sides / Color) — click Print on each PDF separately.'
          );
        } else {
          const combined: PreparedA4Sheet[] = [];
          if (nextIdFront || nextIdBack) {
            combined.push(
              ...(await buildIdCardA4Sheets(
                nextIdFront,
                nextIdBack,
                idSettings,
                paperSize
              ))
            );
          }
          if (nextPdfDocs.length > 0) {
            combined.push(
              ...(await buildMultiPdfA4Sheets(
                nextPdfDocs,
                nextPdfSettings,
                paperSize
              ))
            );
          }
          if (nextExcelSheets[0]) {
            combined.push(
              ...buildExcelA4Sheets(nextExcelSheets[0], excelSettings, paperSize)
            );
          }
          if (nextPhotos.length > 0) {
            combined.push(
              ...(await buildPhotoA4Sheets(
                nextPhotos,
                nextPhotoSettings,
                paperSize
              ))
            );
          }
          if (combined.length > 0) {
            const pdfOnlyJob =
              nextPdfDocs.length > 0 &&
              !nextIdFront &&
              !nextIdBack &&
              nextExcelSheets.length === 0 &&
              nextPhotos.length === 0;
            if (pdfOnlyJob) {
              const firstPdf = nextPdfDocs[0];
              const sharedCopies = firstPdf.copies ?? payload.copies ?? 1;
              const sharedColor = firstPdf.printColor ?? (isBw ? 'bw' : 'color');
              setActiveJobCopies(Math.max(1, sharedCopies));
              setActiveJobPrintColor(sharedColor);
              setActiveJobHasExplicitColor(true);
              setPrintModalSinglePdfDocId(
                nextPdfDocs.length === 1 ? firstPdf.id : null
              );
              setPrintModalSheets(combined);
              setPrintModalIsBatchAll(false);
              setPrintModalOpen(true);
            } else {
              setPrintModalSinglePdfDocId(null);
              setPrintModalSheets(combined);
              setPrintModalIsBatchAll(true);
              setPrintModalOpen(true);
            }
          }
        }
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'HTTP_404') {
        setLiveJobs((prev) => prev.filter((j) => j.jobId !== jobMeta.jobId));
        showIntakeNotice(
          lang === 'ta'
            ? 'இந்த ஃபைலை வேற சிஸ்டம் ஏற்கனவே திறந்துவிட்டது.'
            : 'This file was already opened on another PC.'
        );
      } else {
        setWorkspaceError(
          lang === 'ta'
            ? 'ஃபைலைத் திறப்பதில் சிக்கல். மீண்டும் முயற்சிக்கவும்.'
            : 'Could not open this customer file. Please try again.'
        );
      }
    } finally {
      setLoadingJobId(null);
    }
  };

  const handleDismissLiveJob = async (jobId: string) => {
    if (!shopAccount?.deskCode || !shopAccount?.deskSecret) return;
    setLiveJobs((prev) => prev.filter((j) => j.jobId !== jobId));
    await deleteDeskJob(shopAccount.deskCode, shopAccount.deskSecret, jobId);
  };

  const handleClearLiveInbox = async () => {
    if (!shopAccount?.deskCode || !shopAccount?.deskSecret) return;
    setLiveJobs([]);
    await clearDeskJobs(shopAccount.deskCode, shopAccount.deskSecret);
  };

  const handlePrintQrPosterSheet = (posterSheet: PreparedA4Sheet) => {
    setQrModalOpen(false);
    runSystemPrintWithRetry([posterSheet], () => {
      // Poster print complete
    });
  };

  useEffect(() => {
    if (studioOverride || customerRouteParams || sharedTargetLaunch || customerHomeDesk) {
      return;
    }
    const isStandalone =
      typeof window !== 'undefined' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as Navigator & { standalone?: boolean }).standalone === true);
    if (!isStandalone || !isCustomerPwaMode()) return;

    let active = true;
    void loadLastDeskContext().then((ctx) => {
      if (active && ctx) {
        setCustomerHomeDesk(ctx);
      }
    });
    return () => {
      active = false;
    };
  }, [studioOverride, customerRouteParams, sharedTargetLaunch, customerHomeDesk]);

  const handleSwitchToShopLogin = () => {
    clearCustomerPwaMode();
    setCustomerHomeDesk(null);
    setSharedTargetLaunch(false);
    setShowLoginView(true);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('send');
      url.searchParams.delete('s');
      url.searchParams.delete('wa');
      url.searchParams.delete('shared');
      window.history.replaceState({}, '', url.toString());
    }
  };

  useEffect(() => {
    if (!sharedTargetLaunch || customerRouteParams) {
      setSharedDeskLoading(false);
      return;
    }
    let active = true;
    void loadLastDeskContext().then((ctx) => {
      if (!active) return;
      setSharedFallbackDesk(ctx);
      setSharedDeskLoading(false);
    });
    return () => {
      active = false;
    };
  }, [sharedTargetLaunch, customerRouteParams]);

  // Gate 0: Customer Mobile Scan & Send Route (No Login, No PIN, Name + Files only)
  if (customerRouteParams) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9]">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
          </div>
        }
      >
        <CustomerSendPage
          deskCode={customerRouteParams.deskCode}
          shopName={customerRouteParams.shopName}
          whatsappPhone={customerRouteParams.whatsappPhone}
          perFileOptions={customerRouteParams.perFileOptionsHint}
          lang={lang}
          onChangeLang={setLang}
          onSwitchToShopLogin={handleSwitchToShopLogin}
        />
      </Suspense>
    );
  }

  // Gate 0B: Shared via WhatsApp Share Target without query params -> restore last scanned shop desk
  if (sharedTargetLaunch) {
    if (sharedDeskLoading) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9]">
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-xs font-semibold text-slate-700 shadow-xs">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
            <span>{t.brand}...</span>
          </div>
        </div>
      );
    }

    if (sharedFallbackDesk) {
      return (
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9]">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
            </div>
          }
        >
          <CustomerSendPage
            deskCode={sharedFallbackDesk.deskCode}
            shopName={sharedFallbackDesk.shopName}
            whatsappPhone={sharedFallbackDesk.whatsappPhone}
            lang={lang}
            onChangeLang={setLang}
            onSwitchToShopLogin={handleSwitchToShopLogin}
          />
        </Suspense>
      );
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9] p-4">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-lg space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <QrCode className="h-6 w-6" />
          </div>
          <h1 className="font-display text-lg font-bold text-slate-900">
            {lang === 'ta'
              ? 'முதலில் கடையின் QR-ஐ 1 முறை Scan செய்யவும்'
              : 'Scan the Shop QR Code Once First'}
          </h1>
          <p className="text-xs leading-relaxed text-slate-600">
            {lang === 'ta'
              ? 'எந்த ஜெராக்ஸ் கடைக்கு அனுப்ப வேண்டும் என்பதை அறிய, உங்கள் கடையின் Counter QR-ஐ 1 முறை Scan செய்யவும். அதன் பிறகு WhatsApp-லிருந்து நேரடியாக Share செய்யலாம்!'
              : 'Scan the print shop counter QR code once so we know which shop counter to send your WhatsApp files to.'}
          </p>
          <button
            type="button"
            onClick={handleSwitchToShopLogin}
            className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            {lang === 'ta' ? 'கடை லாகின் பக்கம் செல்' : 'Go to Shop Login'}
          </button>
        </div>
      </div>
    );
  }

  // Gate 0C: Installed Customer PWA Home Screen launch -> open last scanned shop directly
  if (customerHomeDesk) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9]">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
          </div>
        }
      >
        <CustomerSendPage
          deskCode={customerHomeDesk.deskCode}
          shopName={customerHomeDesk.shopName}
          whatsappPhone={customerHomeDesk.whatsappPhone}
          lang={lang}
          onChangeLang={setLang}
          onSwitchToShopLogin={handleSwitchToShopLogin}
        />
      </Suspense>
    );
  }

  // Gate 1: Auth readiness spinner
  if (!authReady || (authUser && profileLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F6F8]">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-xs font-semibold text-slate-700 shadow-xs">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
          <span>{t.brand}...</span>
        </div>
      </div>
    );
  }

  // Gate 2: Public Main Landing Page (web visitors) or direct Shop Login (desktop .exe / ?studio=1)
  if (!authUser) {
    if (!showLoginView && !isDesktopApp && !studioOverride) {
      return (
        <LandingPage
          lang={lang}
          onChangeLang={setLang}
          config={appConfig}
          onOpenLogin={() => {
            setShowLoginView(true);
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
      );
    }

    return (
      <AuthGate
        lang={lang}
        onChangeLang={setLang}
        t={t}
        onBackToHome={
          !isDesktopApp ? () => setShowLoginView(false) : undefined
        }
      />
    );
  }

  // Gate 2B: Firestore temporarily offline or failed to load profile -> clean Retry screen
  if (profileLoadError && !shopAccount) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9] p-4">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-lg space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="font-display text-lg font-bold text-slate-900">
            {lang === 'ta'
              ? 'சர்வர் இணைப்பு கிடைக்கவில்லை'
              : 'Unable to Reach Database'}
          </h1>
          <p className="text-xs leading-relaxed text-slate-600">
            {lang === 'ta'
              ? 'இணைய இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'
              : 'Please check your internet connection and retry loading your shop profile.'}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                void retryFirestoreConnection().finally(() => {
                  void loadShopSession(authUser);
                });
              }}
              className="flex-1 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              {lang === 'ta' ? 'மீண்டும் முயற்சி' : 'Retry Connection'}
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {t.authSignOutBtn}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Gate 2C: Simultaneous PC limit reached (Add-On control)
  if (!isAdmin && shopAccount && deviceLimitBlocked) {
    const addonPhone =
      (appConfig.adminContactPhone || '9361074947').replace(/\D/g, '').slice(-10) ||
      '9361074947';
    const addonPriceMo = appConfig.addonMonthlyPriceInr ?? 29;
    const addonWaUrl = `https://wa.me/91${addonPhone}?text=${encodeURIComponent(
      lang === 'ta'
        ? `வணக்கம், ${shopAccount.shopName || 'Shop'} (${shopAccount.email}) கணக்கில் கூடுதல் PC Add-On (+₹${addonPriceMo}/PC) சேர்க்க வேண்டும்.`
        : `Hi, I need an extra PC Add-On (+₹${addonPriceMo}/PC/mo) for ${shopAccount.shopName || 'my shop'} (${shopAccount.email}).`
    )}`;
    return (
      <div className="flex min-h-screen items-center justify-center vibrant-canvas p-4">
        <div className="card-3d w-full max-w-md rounded-2xl border-indigo-200 border-b-indigo-600 bg-white p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-md">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="font-display text-xl font-black text-slate-900">
            {lang === 'ta'
              ? `சிஸ்டம் வரம்பு (${deviceLimitBlocked.maxDevices} PC) முடிந்துவிட்டது`
              : `System Limit Reached (${deviceLimitBlocked.maxDevices} PC)`}
          </h1>
          <p className="text-xs leading-relaxed text-slate-600">
            {lang === 'ta'
              ? `உங்கள் பிளானில் ஒரே நேரத்தில் ${deviceLimitBlocked.maxDevices} சிஸ்டம் மட்டுமே பயன்படுத்த முடியும். பழைய சிஸ்டத்தில் Logout செய்துவிட்டு இங்கே தொடரலாம், அல்லது கூடுதல் PC Add-On சேர்க்கலாம்.`
              : `Your current plan allows ${deviceLimitBlocked.maxDevices} active system(s) at a time. Log out the old system to continue here, or add an extra PC slot.`}
          </p>

          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-left">
            <p className="text-[11px] font-bold text-slate-500">
              {lang === 'ta' ? 'தற்போது Login-ல் உள்ள சிஸ்டம்:' : 'Currently active system(s):'}
            </p>
            {deviceLimitBlocked.sessions.map((s) => (
              <div
                key={s.deviceId}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800"
              >
                <span className="truncate">{s.label}</span>
                <span className="shrink-0 font-mono-tabular text-[10px] text-slate-500">
                  {new Date(s.lastSeenAtMs).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              disabled={deviceActionBusy}
              onClick={() => void handleReplaceOldDeviceSession()}
              className="btn-3d btn-3d-blue w-full rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-60"
            >
              {deviceActionBusy
                ? lang === 'ta'
                  ? 'மாற்றுகிறது...'
                  : 'Switching...'
                : lang === 'ta'
                ? 'பழைய சிஸ்டத்தை Logout செய்து இங்கே Login செய்'
                : 'Log out old system & use this PC'}
            </button>
            <a
              href={addonWaUrl}
              target="_blank"
              rel="noreferrer"
              className="btn-3d btn-3d-emerald w-full rounded-xl px-4 py-2.5 text-xs font-bold"
            >
              {lang === 'ta'
                ? `கூடுதல் PC Add-On சேர் (+₹${addonPriceMo}/மாதம்)`
                : `Add Extra PC Slot (+₹${addonPriceMo}/mo)`}
            </a>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="btn-3d btn-3d-white w-full rounded-xl px-4 py-2 text-xs font-bold"
            >
              {t.authSignOutBtn}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Gate 2.5: Dedicated Distributor-only Portal (no Print Studio / Xerox / Rates / Upgrade tools)
  if (!isAdmin && distributorAccount) {
    return (
      <div className="min-h-screen flex flex-col vibrant-canvas text-slate-900">
        <header className="border-b border-indigo-100 bg-white/95 shadow-xs backdrop-blur-xs">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-6 py-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-700 text-white">
                <Users className="h-4 w-4" />
              </span>
              <span className="font-display text-base font-extrabold tracking-tight text-slate-900">
                {t.brand}
              </span>
              <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                {lang === 'ta' ? 'டிஸ்ட்ரிபியூட்டர் போர்டல்' : 'Distributor Portal'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                <Languages className="ml-1.5 mr-1 h-3.5 w-3.5 text-slate-500" />
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`rounded-lg px-2.5 py-0.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    lang === 'en'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLang('ta')}
                  className={`rounded-lg px-2.5 py-0.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    lang === 'ta'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  தமிழ்
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="btn-3d btn-3d-white inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-rose-600 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{t.authSignOutBtn}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-6 py-6">
          {distributorAccount.status === 'suspended' ? (
            <div className="mx-auto max-w-md rounded-2xl border border-red-200 bg-white p-7 text-center shadow-sm space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-100 text-red-700">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-bold text-slate-900">
                {lang === 'ta'
                  ? 'டிஸ்ட்ரிபியூட்டர் கணக்கு நிறுத்தி வைக்கப்பட்டுள்ளது'
                  : 'Distributor Account Suspended'}
              </h1>
              <p className="text-xs leading-relaxed text-slate-600">
                {lang === 'ta'
                  ? 'உங்கள் பார்ட்னர் கணக்கை மீண்டும் செயல்படுத்த Super Admin-ஐ தொடர்பு கொள்ளவும்.'
                  : 'Please contact Super Admin to reactivate your distributor partner account.'}
              </p>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="btn-3d btn-3d-white mt-2 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-rose-600"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{t.authSignOutBtn}</span>
              </button>
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="flex items-center justify-center py-20">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-700 border-t-transparent" />
                </div>
              }
            >
              <DistributorPanel
                distributor={distributorAccount}
                config={appConfig}
                lang={lang}
              />
            </Suspense>
          )}
        </main>
      </div>
    );
  }

  // Gate 3: Collect Name, Shop Name, Mobile Number & Address after login (for shops)
  if (!isAdmin && shopAccount && !shopAccount.profileCompleted) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9]">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
          </div>
        }
      >
        <ShopOnboardingModal
          shop={shopAccount}
          lang={lang}
          onChangeLang={setLang}
          t={t}
          onCompleted={setShopAccount}
        />
      </Suspense>
    );
  }

  // Gate 4: Trial Expired / Account Suspended wall (non-admin shops)
  if (!access.allowed && shopAccount) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9]">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
          </div>
        }
      >
        <SubscriptionModal
          shop={shopAccount}
          access={access}
          config={appConfig}
          lockedMode={true}
          t={t}
          onShopUpdated={setShopAccount}
        />
      </Suspense>
    );
  }

  return (
    <>
      <div
        className="no-print relative min-h-screen flex flex-col vibrant-canvas text-slate-900"
        onDragEnter={(e) => {
          if (adminViewOpen || customerPreviewOpen) return;
          if (!e.dataTransfer?.types?.includes('Files')) return;
          e.preventDefault();
          studioDragDepthRef.current += 1;
          setStudioDragging(true);
        }}
        onDragOver={(e) => {
          if (adminViewOpen || customerPreviewOpen) return;
          if (!e.dataTransfer?.types?.includes('Files')) return;
          e.preventDefault();
        }}
        onDragLeave={(e) => {
          if (!e.dataTransfer?.types?.includes('Files')) return;
          studioDragDepthRef.current = Math.max(0, studioDragDepthRef.current - 1);
          if (studioDragDepthRef.current === 0) {
            setStudioDragging(false);
          }
        }}
        onDrop={(e) => {
          studioDragDepthRef.current = 0;
          setStudioDragging(false);
          if (adminViewOpen || customerPreviewOpen) return;
          if (e.isDefaultPrevented()) return;
          const dropped = e.dataTransfer?.files;
          if (!dropped || dropped.length === 0) return;
          e.preventDefault();
          playNewJobChime();
          showIntakeNotice(
            dropped.length === 1
              ? `Drag & Drop: ${dropped[0].name}`
              : `Drag & Drop (${dropped.length} files)`
          );
          void handleUploadMixedFilesRef.current(dropped, 'Drag & Drop');
        }}
      >
        {studioDragging && (
          <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-blue-950/35 p-6 backdrop-blur-[2px]">
            <div className="flex max-w-md flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-white bg-blue-900/90 px-8 py-8 text-center text-white shadow-2xl">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15">
                <Upload className="h-7 w-7 text-blue-100" />
              </div>
              <p className="font-display text-lg font-extrabold">
                {t.dropOverlayTitle}
              </p>
              <p className="text-xs text-blue-100/90">
                {t.dropOverlaySubtitle}
              </p>
            </div>
          </div>
        )}
        {/* Main Workspace Container */}
        <main id="top" className="mx-auto w-full max-w-[1360px] flex-1 px-6 py-5 space-y-5">
          {/* Account Status + Admin / Subscription / Paper / Language Bar */}
          <div className="studio-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-slate-900">
                {shopAccount?.shopName || authUser.email}
              </span>
              <span className="text-slate-300">|</span>
              {isAdmin ? (
                <span className="font-semibold text-blue-700">
                  Admin · {authUser.email}
                </span>
              ) : access.state === 'active' ? (
                <span className="font-semibold text-emerald-700">
                  {t.authActiveUntil}:{' '}
                  {new Date(access.activeEndsAtMs).toLocaleDateString()}
                </span>
              ) : (
                <span className="font-semibold text-amber-700">
                  {t.authTrialLeft}: {formatCompactDuration(access.remainingMs)}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {shopAccount && (
                <>
                  <button
                    type="button"
                    onClick={() => setXeroxModalOpen(true)}
                    className="btn-3d btn-3d-rose inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap"
                  >
                    <IndianRupee className="h-3.5 w-3.5 text-rose-100" />
                    <span>{lang === 'ta' ? '+ ஜெராக்ஸ்' : '+ Xerox'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEarningsModalTab(
                        shopRates.ratesConfigured ? 'report' : 'rates'
                      );
                      setEarningsModalOpen(true);
                    }}
                    className="btn-3d btn-3d-emerald inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap"
                  >
                    <IndianRupee className="h-3.5 w-3.5 text-emerald-100" />
                    <span>{t.ratesEarningsBtn}</span>
                    <span className="rounded-md bg-white/20 px-1.5 py-0.5 font-mono-tabular font-bold text-white">
                      ₹{todayEarningsTotal.toLocaleString('en-IN')}
                    </span>
                    {!shopRates.ratesConfigured && (
                      <span
                        title={t.ratesSetupSubtitle}
                        className="h-2 w-2 rounded-full bg-amber-300"
                      />
                    )}
                  </button>
                </>
              )}

              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => setAdminViewOpen((prev) => !prev)}
                  className={`btn-3d inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                    adminViewOpen
                      ? 'btn-3d-dark'
                      : 'btn-3d-violet'
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>
                    {adminViewOpen ? t.authBackToStudioBtn : t.authAdminBtn}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSubModalOpen(true)}
                  className="btn-3d btn-3d-amber inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{t.authUpgradeBtn}</span>
                </button>
              )}

              <div className="flex items-center rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                <Languages className="ml-1.5 mr-1 h-3.5 w-3.5 text-slate-500" />
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`rounded-lg px-2.5 py-0.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    lang === 'en'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLang('ta')}
                  className={`rounded-lg px-2.5 py-0.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    lang === 'ta'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  தமிழ்
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="btn-3d btn-3d-white inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-rose-600 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{t.authSignOutBtn}</span>
              </button>
            </div>
          </div>

          {adminViewOpen && isAdmin ? (
            <Suspense
              fallback={
                <div className="flex items-center justify-center py-16">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
                </div>
              }
            >
              <AdminPanel
                initialConfig={appConfig}
                t={t}
                onConfigUpdated={setAppConfig}
                onBackToStudio={() => setAdminViewOpen(false)}
              />
            </Suspense>
          ) : (
            <>
              {/* Prominent Shop Identity Banner */}
              <section className="card-3d atelier-banner-vibrant rounded-2xl border-violet-600 border-b-slate-950 px-6 py-5 text-white">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/12 text-blue-100 ring-1 ring-white/20 backdrop-blur-xs">
                      <Store className="h-6 w-6" />
                    </div>
                    <div className="min-w-0">
                      <h1 className="font-display truncate text-2xl font-extrabold tracking-tight text-white sm:text-3xl text-balance">
                        {shopAccount?.shopName || shopAccount?.displayName || t.brand}
                      </h1>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-blue-100/85">
                        {(shopAccount?.ownerName || shopAccount?.displayName) && (
                          <span>
                            {shopAccount.ownerName || shopAccount.displayName}
                          </span>
                        )}
                        {shopAccount?.phone && (
                          <span className="inline-flex items-center gap-1 text-emerald-200">
                            <Phone className="h-3 w-3" />
                            {shopAccount.phone}
                          </span>
                        )}
                        {shopAccount?.address && (
                          <span className="inline-flex items-center gap-1 text-blue-100/75">
                            <MapPin className="h-3 w-3" />
                            {shopAccount.address}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Paper Size, Mixed File Upload & Guide in Workspace Toolbar */}
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <input
                      ref={mixedFileInputRef}
                      type="file"
                      multiple
                      accept="image/*,.pdf,.docx,.doc,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          void handleUploadMixedFiles(e.target.files);
                        }
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => mixedFileInputRef.current?.click()}
                      className="btn-3d btn-3d-whatsapp inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>{t.uploadMixedBtn}</span>
                    </button>

                    {isDesktopApp ? (
                      <button
                        type="button"
                        onClick={() => {
                          const bridge = window.printprepDesktop;
                          if (!bridge) return;
                          void bridge.toggleWhatsApp().then((vis) => {
                            setDesktopWaVisible(Boolean(vis));
                          });
                        }}
                        className={`btn-3d inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap ${
                          desktopWaVisible
                            ? 'btn-3d-whatsapp'
                            : 'btn-3d-white text-emerald-700'
                        }`}
                        title="Show / Hide WhatsApp Web Panel (Ctrl+Shift+W)"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>
                          {lang === 'ta'
                            ? desktopWaVisible
                              ? 'WhatsApp மறை'
                              : 'WhatsApp திற'
                            : desktopWaVisible
                            ? 'Hide WhatsApp'
                            : 'Show WhatsApp'}
                        </span>
                      </button>
                    ) : watchActive ? (
                      <div className="flex items-center rounded-lg border border-emerald-300/60 bg-emerald-500/20 text-xs font-bold text-emerald-100 shadow-sm backdrop-blur-xs">
                        <span className="flex items-center gap-1.5 pl-3 pr-2 py-2 whitespace-nowrap">
                          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-300" />
                          <FolderCheck className="h-3.5 w-3.5 text-emerald-200" />
                          <span>
                            {t.watchDownloadsWatching}
                            {watchFolderName ? ` (${watchFolderName})` : ''}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={handleStopWatch}
                          title={t.watchDownloadsStop}
                          aria-label={t.watchDownloadsStop}
                          className="mr-1 rounded-md p-1 text-emerald-200 transition-colors hover:bg-white/15 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : watchNeedsResume ? (
                      <div className="flex items-center rounded-lg border border-amber-300/60 bg-amber-500/25 text-xs font-bold text-amber-100 shadow-sm backdrop-blur-xs">
                        <button
                          type="button"
                          onClick={() => void handleStartOrResumeWatch()}
                          className="flex items-center gap-1.5 pl-3 pr-2 py-2 whitespace-nowrap hover:text-white"
                        >
                          <Play className="h-3.5 w-3.5 text-amber-200" />
                          <span>
                            {t.watchDownloadsResume}
                            {watchFolderName ? ` (${watchFolderName})` : ''}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={handleStopWatch}
                          title={t.watchDownloadsStop}
                          aria-label={t.watchDownloadsStop}
                          className="mr-1 rounded-md p-1 text-amber-200 transition-colors hover:bg-white/15 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleStartOrResumeWatch()}
                        className="btn-3d btn-3d-sky inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap"
                      >
                        <FolderSearch className="h-3.5 w-3.5" />
                        <span>{t.watchDownloadsBtn}</span>
                      </button>
                    )}

                    <div className="flex items-center gap-1 rounded-xl border border-white/20 bg-slate-950/35 p-0.5">
                      <span className="px-2 text-[11px] font-medium text-blue-100 whitespace-nowrap">
                        {t.paperSizeLabel}:
                      </span>
                      {(['A4', 'A3'] as PaperSize[]).map((sz) => {
                        const active = paperSize === sz;
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setPaperSize(sz)}
                            className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                              active
                                ? sz === 'A4'
                                  ? 'btn-3d btn-3d-sky'
                                  : 'btn-3d btn-3d-violet'
                                : 'text-blue-100 hover:bg-white/15 hover:text-white'
                            }`}
                          >
                            {sz}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() => setGuideOpen(true)}
                      className="btn-3d btn-3d-white inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-violet-700 whitespace-nowrap"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>{t.navGuide}</span>
                    </button>
                    {isDesktopApp && (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-300/35 bg-slate-950/35 p-1">
                        <button
                          type="button"
                          disabled={waGrabBusy}
                          onClick={() => void handleGrabWaChatFiles()}
                          className="btn-3d btn-3d-emerald inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap disabled:opacity-60"
                          title={
                            lang === 'ta'
                              ? 'திறந்துள்ள WhatsApp சேட்டின் கடைசி ஃபைல்களை ஒரே கிளிக்கில் எடு'
                              : 'Grab all latest attachments from the open WhatsApp chat'
                          }
                        >
                          {waGrabBusy ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Download className="h-3 w-3" />
                          )}
                          <span>{lang === 'ta' ? 'சேட் ஃபைல்கள்' : 'Grab Chat Files'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleToggleWaQueueMode}
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold whitespace-nowrap transition-colors ${
                            waQueueMode
                              ? 'bg-sky-500 text-white shadow-xs'
                              : 'bg-white/10 text-blue-100 hover:bg-white/20'
                          }`}
                          title={
                            lang === 'ta'
                              ? 'ON செய்தால் ஒவ்வொரு கஸ்டமர் ஃபைல்களும் பெயருடன் தனித்தனி வரிசையாக வரும்'
                              : 'When ON, incoming WhatsApp files are grouped by customer name in a queue'
                          }
                        >
                          <Users className="h-3 w-3" />
                          <span>
                            {lang === 'ta'
                              ? `வரிசை: ${waQueueMode ? 'ON' : 'OFF'}`
                              : `Queue: ${waQueueMode ? 'ON' : 'OFF'}`}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={handleToggleWaAutoGrab}
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold whitespace-nowrap transition-colors ${
                            waAutoGrab
                              ? 'bg-amber-400 text-slate-950 shadow-xs'
                              : 'bg-white/10 text-blue-100 hover:bg-white/20'
                          }`}
                          title={
                            lang === 'ta'
                              ? 'ON செய்தால் WhatsApp சேட் திறந்த உடனே புதிய ஃபைல்கள் தானாக உள்ளே வரும்'
                              : 'When ON, opening a WhatsApp chat auto-grabs recent customer attachments'
                          }
                        >
                          <Zap className="h-3 w-3" />
                          <span>
                            {lang === 'ta'
                              ? `ஆட்டோ: ${waAutoGrab ? 'ON' : 'OFF'}`
                              : `Auto: ${waAutoGrab ? 'ON' : 'OFF'}`}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* WhatsApp Customer Queue Strip (grouped by customer name when Queue Mode is ON) */}
              {waQueueItems.length > 0 && (
                <section className="card-3d rounded-2xl border-emerald-200 border-b-emerald-500 bg-gradient-to-r from-emerald-50/90 via-white to-sky-50/80 px-4 py-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-900">
                      <MessageCircle className="h-4 w-4 text-emerald-600" />
                      <span>
                        {lang === 'ta'
                          ? `WhatsApp கஸ்டமர் வரிசை (${waQueueItems.length})`
                          : `WhatsApp Customer Queue (${waQueueItems.length})`}
                      </span>
                    </div>
                    {waQueueItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setWaQueueItems([])}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>{lang === 'ta' ? 'அனைத்தையும் அழி' : 'Clear All'}</span>
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {waQueueItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 shadow-2xs"
                      >
                        <button
                          type="button"
                          onClick={() => void handleOpenWaQueueCard(item.id)}
                          className="flex items-center gap-2 text-left hover:opacity-80"
                        >
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-xs font-black text-emerald-800">
                            {item.customerName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="max-w-[140px] truncate text-xs font-bold text-slate-900">
                              {item.customerName}
                            </div>
                            <div className="font-mono-tabular text-[10px] font-semibold text-emerald-700">
                              {item.files.length} {item.files.length === 1 ? 'file' : 'files'} ·{' '}
                              {new Date(item.receivedAtMs).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDismissWaQueueCard(item.id)}
                          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          aria-label="Remove customer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Live QR Customer Inbox */}
              {shopAccount?.deskCode && (
                <LiveInboxPanel
                  deskCode={shopAccount.deskCode}
                  connected={deskConnected}
                  jobs={liveJobs}
                  loadingJobId={loadingJobId}
                  rates={shopRates}
                  t={t}
                  onOpenQrModal={() => setQrModalOpen(true)}
                  onLoadJob={(job, forceMode) => void handleLoadLiveJob(job, forceMode, false)}
                  onDirectPrintJob={(job) => void handleLoadLiveJob(job, undefined, true)}
                  onDismissJob={(jobId) => void handleDismissLiveJob(jobId)}
                  onClearAll={() => void handleClearLiveInbox()}
                />
              )}

              {/* Tool Selector + Two-Column Studio & A4 Preview */}
              <section id="workspace" className="space-y-5">
                <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-2 text-[11px] font-medium text-slate-600">
                  <ClipboardPaste className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                  <span>{t.pasteHintBar}</span>
                </div>

                {intakeNotice && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-900">
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-blue-700" />
                      <span>{intakeNotice}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIntakeNotice(null)}
                      className="rounded p-0.5 text-blue-600 hover:bg-blue-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {billToast && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{billToast}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBillToast(null)}
                      className="rounded p-0.5 text-emerald-600 hover:bg-emerald-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {workspaceError && (
                  <div className="flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                      <span>{workspaceError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWorkspaceError(null)}
                      className="rounded p-0.5 text-red-500 hover:bg-red-100 hover:text-red-800"
                      aria-label={t.guideClose}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Allotted Sections Quick Bar (for section-by-section printing) */}
                {activeModesCount >= 2 && (() => {
                  const activeOrder = activeModesList.filter((m) => m.active);
                  const currentIdx = activeOrder.findIndex((m) => m.modeKey === mode);
                  const nextReady =
                    activeOrder.find(
                      (m, idx) => idx > currentIdx && !printedModes.includes(m.modeKey)
                    ) ??
                    activeOrder.find((m) => m.modeKey !== mode) ??
                    null;

                  return (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-blue-900">
                          {allottedSourceLabel ? `${allottedSourceLabel} · ` : ''}
                          {t.allottedSectionsLabel}:
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {activeOrder.map((m) => {
                            const isCurrent = mode === m.modeKey;
                            const isPrinted = printedModes.includes(m.modeKey);
                            return (
                              <button
                                key={m.modeKey}
                                type="button"
                                onClick={() => setMode(m.modeKey)}
                                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                                  isCurrent
                                    ? 'border-blue-700 bg-blue-700 text-white'
                                    : isPrinted
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                    : 'border-blue-200 bg-white text-blue-900 hover:bg-blue-100'
                                }`}
                              >
                                {isPrinted && <Check className="h-3 w-3 shrink-0" />}
                                <span>{m.title}</span>
                                <span className="opacity-75 font-mono-tabular text-[11px]">
                                  ({m.detail})
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      {nextReady && (
                        <button
                          type="button"
                          onClick={() => setMode(nextReady.modeKey)}
                          className="flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                        >
                          <span>{t.nextSectionBtn}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })()}

                {/* Colorful 3D Segmented Mode Selector: 1. ID Card -> 2. PDF -> 3. Excel -> 4. Photos -> 5. Passport */}
                <div className="studio-card grid grid-cols-2 gap-2 p-2 sm:grid-cols-5">
                  {(
                    [
                      ['idcard', t.tabIdCard, CreditCard, hasIdCard, hasIdCard ? (idFront && idBack ? '2' : '1') : '', 'btn-3d-blue', 'border-blue-200 bg-blue-50/75 text-blue-900 hover:bg-blue-100/80', 'text-blue-600'],
                      ['pdf', t.tabPdf, FileText, hasPdf, hasPdf ? `${selectedPdfCount}p` : '', 'btn-3d-rose', 'border-rose-200 bg-rose-50/75 text-rose-900 hover:bg-rose-100/80', 'text-rose-600'],
                      ['excel', t.tabExcel, FileSpreadsheet, hasExcel, hasExcel ? `${excelSheets.length}` : '', 'btn-3d-emerald', 'border-teal-200 bg-teal-50/75 text-teal-900 hover:bg-teal-100/80', 'text-teal-600'],
                      ['photos', t.tabPhotos, Images, hasPhotos, hasPhotos ? `${photos.length}` : '', 'btn-3d-amber', 'border-amber-200 bg-amber-50/75 text-amber-900 hover:bg-amber-100/80', 'text-amber-600'],
                      ['passport', t.tabPassport, Camera, hasPassport, hasPassport ? `${passportPhotos.length}` : '', 'btn-3d-violet', 'border-indigo-200 bg-indigo-50/75 text-indigo-900 hover:bg-indigo-100/80', 'text-indigo-600'],
                    ] as const
                  ).map(([key, label, Icon, hasLoaded, countBadge, active3d, idleStyle, iconColor]) => {
                    const active = mode === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setMode(key)}
                        className={`btn-3d flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold whitespace-nowrap ${
                          active ? active3d : idleStyle
                        }`}
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : iconColor}`} />
                        <span className="truncate">{label}</span>
                        {hasLoaded && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold shrink-0 ${
                              active ? 'bg-white/25 text-white' : 'bg-white text-slate-800 shadow-2xs'
                            }`}
                          >
                            {countBadge}
                          </span>
                        )}
                      </button>
                    );
                  })}
            </div>

            {/* 2-Column Workspace */}
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.15fr_0.85fr]">
              <div>
                {mode === 'idcard' && (
                  <IdCardStudio
                    front={idFront}
                    back={idBack}
                    settings={idSettings}
                    lang={lang}
                    t={t}
                    onChangeFront={setIdFront}
                    onChangeBack={setIdBack}
                    onChangeSettings={setIdSettings}
                    onMoveToPhotos={() => void handleMoveIdCardToPhotos()}
                    onRequestPasswordUnlock={(fileName, bytes, side) => {
                      setPdfUnlockError(null);
                      setPendingPdfUnlocks((prev) => [
                        ...prev,
                        {
                          id: `lock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          fileName,
                          bytes,
                          target: 'idcard',
                          side,
                        },
                      ]);
                    }}
                  />
                )}

                {mode === 'passport' && (
                  <PassportPhotoStudio
                    photos={passportPhotos}
                    settings={passportSettings}
                    lang={lang}
                    t={t}
                    onChangePhotos={setPassportPhotos}
                    onChangeSettings={setPassportSettings}
                  />
                )}

                {mode === 'pdf' && (
                  <PdfStudio
                    docs={pdfDocs}
                    settings={pdfSettings}
                    lang={lang}
                    t={t}
                    onAddDocs={(newDocs) =>
                      setPdfDocs((prev) => [...prev, ...newDocs])
                    }
                    onUpdateDocPages={(docId, nextPages) =>
                      setPdfDocs((prev) =>
                        prev.map((d) =>
                          d.id === docId ? { ...d, pages: nextPages } : d
                        )
                      )
                    }
                    onRemoveDoc={(docId) =>
                      setPdfDocs((prev) => prev.filter((d) => d.id !== docId))
                    }
                    onChangeSettings={setPdfSettings}
                    onImportWordFiles={async (files) => {
                      await handleUploadMixedFiles(files);
                    }}
                    onRequestPasswordUnlock={(fileName, bytes) => {
                      setPdfUnlockError(null);
                      setPendingPdfUnlocks((prev) => [
                        ...prev,
                        {
                          id: `lock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          fileName,
                          bytes,
                          target: 'pdf',
                        },
                      ]);
                    }}
                    onOpenPdfInAdobe={(doc) => {
                      void handleOpenPdfInAdobe(doc);
                    }}
                    onPrintSingleDoc={(doc) => {
                      void handlePrintSinglePdfDoc(doc);
                    }}
                    onChangeDocSides={(docId, sides) =>
                      setPdfDocs((prev) =>
                        prev.map((d) =>
                          d.id === docId ? { ...d, printSides: sides } : d
                        )
                      )
                    }
                    onClear={() => setPdfDocs([])}
                  />
                )}

                {mode === 'excel' && (
                  <ExcelStudio
                    fileName={excelFileName}
                    sheets={excelSheets}
                    activeSheetIndex={activeExcelIdx}
                    settings={excelSettings}
                    t={t}
                    onLoadWorkbook={(name, parsed) => {
                      setExcelFileName(name);
                      setExcelSheets(parsed);
                      setActiveExcelIdx(0);
                    }}
                    onSelectSheet={setActiveExcelIdx}
                    onChangeSettings={setExcelSettings}
                    onClear={() => {
                      setExcelFileName('');
                      setExcelSheets([]);
                      setActiveExcelIdx(0);
                    }}
                  />
                )}

                {mode === 'photos' && (
                  <PhotoStudio
                    photos={photos}
                    settings={photoSettings}
                    lang={lang}
                    t={t}
                    onChangePhotos={setPhotos}
                    onChangeSettings={setPhotoSettings}
                    idCardCount={(idFront ? 1 : 0) + (idBack ? 1 : 0)}
                    onMergeFromIdCard={() => void handleMoveIdCardToPhotos()}
                    onMoveToIdCard={
                      photos.length === 2
                        ? () => {
                            void (async () => {
                              setBuilding(true);
                              try {
                                const convertSide = async (
                                  photo: PhotoItem,
                                  side: 'front' | 'back'
                                ): Promise<IdCardSide> => {
                                  const transform: ImageTransform = {
                                    ...DEFAULT_TRANSFORM,
                                    rotation: photo.transform.rotation,
                                    crop: { ...photo.transform.crop },
                                    filter: photo.transform.filter,
                                    autoColor: photo.transform.autoColor,
                                  };
                                  const croppedPreviewUrl =
                                    await renderTransformedImage(
                                      photo.sourceDataUrl,
                                      transform,
                                      1600
                                    );
                                  return {
                                    id: side,
                                    fileName: photo.fileName,
                                    sourceDataUrl: photo.sourceDataUrl,
                                    naturalWidth: photo.naturalWidth,
                                    naturalHeight: photo.naturalHeight,
                                    transform,
                                    croppedPreviewUrl,
                                  };
                                };
                                const front = await convertSide(photos[0], 'front');
                                const back = photos[1]
                                  ? await convertSide(photos[1], 'back')
                                  : null;
                                setIdFront(front);
                                setIdBack(back);
                                setPhotos([]);
                                setMode('idcard');
                              } finally {
                                setBuilding(false);
                              }
                            })();
                          }
                        : undefined
                    }
                  />
                )}
              </div>

              <A4PreviewPanel
                sheets={preparedSheets}
                paperSize={
                  mode === 'passport'
                    ? passportSettings.sheetSize
                    : mode === 'photos'
                    ? photoSettings.sheetSize
                    : paperSize
                }
                building={building}
                exporting={exporting}
                activeModesCount={activeModesCount}
                t={t}
                previewSkipped={mode === 'pdf'}
                pdfSummary={
                  mode === 'pdf'
                    ? {
                        docCount: pdfDocs.length,
                        selectedPages: selectedPdfCount,
                        totalPages: pdfDocs.reduce(
                          (sum, d) => sum + d.pages.length,
                          0
                        ),
                        pagesPerSheet: pdfSettings.pagesPerSheet,
                        filterLabel:
                          pdfSettings.filter === 'xerox-bw'
                            ? t.toneBw
                            : pdfSettings.filter === 'auto-color'
                            ? t.toneAutoColor
                            : pdfSettings.filter === 'enhanced'
                            ? t.toneEnhanced
                            : t.toneOriginal,
                      }
                    : null
                }
                onChangePaperSize={(sz) => {
                  if (mode === 'passport') {
                    setPassportSettings((prev) => ({ ...prev, sheetSize: sz }));
                  } else if (mode === 'photos') {
                    setPhotoSettings((prev) => ({ ...prev, sheetSize: sz }));
                  } else {
                    setPaperSize(sz);
                  }
                }}
                onDownloadPdf={() => void handleDownloadPdf()}
                onPrint={() => void handleOpenPrintCenter()}
                onPrintAllActive={() => void handlePrintAllActiveModes()}
                onOpenBatchExport={() => setBatchExportOpen(true)}
              />
            </div>
          </section>
            </>
          )}
        </main>

        <footer className="border-t border-slate-200 bg-white">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-4 px-6 py-4 text-xs text-slate-500">
            <span>{t.brand} · {t.privacyOneTimeNote}</span>
            <span>A4 (210 × 297 mm) &amp; A3 (297 × 420 mm) Print-Ready PDF Generator</span>
          </div>
        </footer>
      </div>

      {/* Dynamic @page size so browser print dialog pre-selects A4, A3, 4x6, 5x7, or 6x8 */}
      {(printSheets ?? preparedSheets).length > 0 && (() => {
        const first = (printSheets ?? preparedSheets)[0];
        const cssSize =
          first.paperSize === '4x6'
            ? first.orientation === 'landscape'
              ? '6in 4in'
              : '4in 6in'
            : first.paperSize === '5x7'
            ? first.orientation === 'landscape'
              ? '7in 5in'
              : '5in 7in'
            : first.paperSize === '6x8'
            ? first.orientation === 'landscape'
              ? '8in 6in'
              : '6in 8in'
            : `${first.paperSize} ${first.orientation}`;
        return (
          <style>{`@media print { @page { size: ${cssSize}; margin: 0; } }`}</style>
        );
      })()}

      {/* Print-only A4/A3 Sheets rendered cleanly for window.print() */}
      <div
        className="print-only-sheets"
        data-print-job={printSheets ? String(printJobSeq) : 'preview'}
      >
        {(printSheets ?? preparedSheets).map((sheet, idx) => (
          <div
            key={`${printSheets ? `job-${printJobSeq}` : 'prev'}-${idx}-${sheet.id}`}
            className={`print-sheet-page size-${sheet.paperSize.toLowerCase()}-${sheet.orientation}`}
          >
            <img
              src={sheet.dataUrl}
              alt={sheet.label}
              data-print-job={printSheets ? String(printJobSeq) : 'preview'}
              data-sheet-idx={idx}
            />
          </div>
        ))}
      </div>

      <Suspense fallback={null}>
        {printModalOpen && (() => {
          const sharedPdfSides: 'single' | 'double' | undefined = (() => {
            if (mode !== 'pdf' || printModalIsBatchAll) return undefined;
            if (printModalSinglePdfDocId) {
              return (
                pdfDocs.find((d) => d.id === printModalSinglePdfDocId)?.printSides ??
                'single'
              );
            }
            if (pdfDocs.length === 1) {
              return pdfDocs[0]?.printSides ?? 'single';
            }
            if (pdfDocs.length > 1) {
              const firstSides = pdfDocs[0]?.printSides ?? 'single';
              return pdfDocs.every((d) => (d.printSides ?? 'single') === firstSides)
                ? firstSides
                : undefined;
            }
            return undefined;
          })();
          const canShowSidesToggle =
            mode === 'pdf' &&
            !printModalIsBatchAll &&
            Boolean(
              printModalSinglePdfDocId ||
                pdfDocs.length === 1 ||
                (pdfDocs.length > 1 && sharedPdfSides !== undefined)
            );
          const resolvedInitialColor: 'color' | 'bw' =
            mode === 'pdf' && !printModalIsBatchAll
              ? (() => {
                  const targetDoc = printModalSinglePdfDocId
                    ? pdfDocs.find((d) => d.id === printModalSinglePdfDocId)
                    : pdfDocs.length === 1
                    ? pdfDocs[0]
                    : undefined;
                  if (targetDoc?.printColor) return targetDoc.printColor;
                  return activeJobHasExplicitColor ? activeJobPrintColor : 'bw';
                })()
              : activeJobHasExplicitColor
              ? activeJobPrintColor
              : mode === 'passport' || mode === 'photos'
              ? 'color'
              : 'bw';
          const resolvedInitialCopies =
            mode === 'pdf' && !printModalIsBatchAll
              ? (() => {
                  const targetDoc = printModalSinglePdfDocId
                    ? pdfDocs.find((d) => d.id === printModalSinglePdfDocId)
                    : pdfDocs.length === 1
                    ? pdfDocs[0]
                    : undefined;
                  return targetDoc?.copies ?? activeJobCopies;
                })()
              : activeJobCopies;
          return (
          <PrintModal
            key={`${printModalSinglePdfDocId ?? 'all'}-${printModalIsBatchAll ? 'b' : 's'}-${resolvedInitialColor}-${sharedPdfSides ?? 'none'}-${resolvedInitialCopies}-${(printModalSheets ?? preparedSheets).length}`}
            sheets={printModalSheets ?? preparedSheets}
            paperSize={
              mode === 'passport'
                ? passportSettings.sheetSize
                : mode === 'photos'
                ? photoSettings.sheetSize
                : paperSize
            }
            lang={lang}
            clearLabel={
              printModalSinglePdfDocId
                ? lang === 'ta'
                  ? 'இந்த PDF-ஐ மட்டும் நீக்கு (மற்ற PDF இருக்கும்)'
                  : 'Clear only this PDF after printing (keep others)'
                : !printModalIsBatchAll && activeModesCount > 1
                ? t.clearSectionOnlyLabel
                : undefined
            }
            initialColorMode={resolvedInitialColor}
            initialSides={sharedPdfSides}
            showSidesToggle={canShowSidesToggle}
            initialCopies={resolvedInitialCopies}
            calculateBill={getBillForPrintModal}
            t={t}
            onExecutePrint={handleExecutePrint}
            onDownloadConfiguredPdf={async (processed) => {
              await downloadPdfFromSheets(processed);
            }}
            onClose={() => {
              setPrintModalOpen(false);
              setPrintModalSheets(null);
              setPrintModalIsBatchAll(false);
              setPrintModalSinglePdfDocId(null);
            }}
          />
          );
        })()}

        {pendingPayment && (
          <PaymentConfirmModal
            summary={pendingPayment.itemSummary}
            colorMode={pendingPayment.colorMode}
            initialAmountInr={pendingPayment.amountInr}
            isSaving={savingPendingPayment}
            t={t}
            onConfirm={(finalAmt, shouldSave) =>
              void handleConfirmPendingPayment(finalAmt, shouldSave)
            }
            onSkip={handleSkipPendingPayment}
          />
        )}

        {earningsModalOpen && shopAccount && (
          <ShopEarningsModal
            shop={shopAccount}
            rates={shopRates}
            initialTab={earningsModalTab}
            t={t}
            onRatesUpdated={setShopRates}
            onEntryRecorded={() => {
              void refreshTodayEarnings(shopAccount.uid);
            }}
            onClose={() => setEarningsModalOpen(false)}
          />
        )}

        {xeroxModalOpen && shopAccount && (
          <XeroxCounterModal
            shop={shopAccount}
            lang={lang}
            onSaved={(amountInr, label) => {
              setTodayEarningsTotal((prev) => prev + Math.max(0, Math.round(amountInr)));
              setBillToast(`${label} · ₹${Math.round(amountInr)}`);
              setTimeout(() => setBillToast(null), 3200);
            }}
            onClose={() => setXeroxModalOpen(false)}
          />
        )}

        {guideOpen && (
          <GuideModal t={t} onClose={() => setGuideOpen(false)} />
        )}

        {pendingPdfUnlocks.length > 0 && (
          <PdfPasswordModal
            fileName={pendingPdfUnlocks[0].fileName}
            queueCount={pendingPdfUnlocks.length}
            lang={lang}
            submitting={pdfUnlockBusy}
            errorMsg={pdfUnlockError}
            onUnlock={(pw) => void handleUnlockPendingPdf(pw)}
            onSkip={() => {
              setPdfUnlockError(null);
              setPendingPdfUnlocks((prev) => prev.slice(1));
            }}
          />
        )}

        {subModalOpen && shopAccount && (
          <SubscriptionModal
            shop={shopAccount}
            access={access}
            config={appConfig}
            lockedMode={false}
            t={t}
            onShopUpdated={setShopAccount}
            onClose={() => setSubModalOpen(false)}
          />
        )}

        {batchExportOpen && (
          <BatchExportModal
            modes={activeModesList}
            paperSize={paperSize}
            t={t}
            onExportZip={handleBatchExportZip}
            onClose={() => setBatchExportOpen(false)}
          />
        )}

        {qrModalOpen && shopAccount?.deskCode && (
          <ShopQrModal
            deskCode={shopAccount.deskCode}
            shopName={shopAccount.shopName || shopAccount.displayName}
            shopPhone={shopAccount.phone}
            perFileOptions={Boolean(shopAccount.qrPerFileOptions)}
            lang={lang}
            t={t}
            onTogglePerFileOptions={async (enabled) => {
              await updateShopQrOptions(shopAccount.uid, enabled);
              setShopAccount((prev) =>
                prev ? { ...prev, qrPerFileOptions: enabled } : prev
              );
              if (shopAccount.deskCode && shopAccount.deskSecret) {
                void pushDeskQrSettings(
                  shopAccount.deskCode,
                  shopAccount.deskSecret,
                  enabled
                );
              }
            }}
            onSaveShopPhone={async (nextPhone) => {
              await updateShopProfile(shopAccount.uid, {
                ownerName: shopAccount.ownerName,
                shopName: shopAccount.shopName,
                phone: nextPhone,
                address: shopAccount.address,
                displayName: shopAccount.displayName,
                profileCompleted: shopAccount.profileCompleted,
              });
              setShopAccount((prev) =>
                prev ? { ...prev, phone: nextPhone } : prev
              );
            }}
            onPrintPosterSheet={handlePrintQrPosterSheet}
            onOpenCustomerPreview={() => {
              setQrModalOpen(false);
              setCustomerPreviewOpen(true);
            }}
            onClose={() => setQrModalOpen(false)}
          />
        )}

        {customerPreviewOpen && shopAccount?.deskCode && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-[#F1F5F9]">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5">
              <span className="text-xs font-bold text-slate-700">
                {t.openSendTestBtn} ({shopAccount.deskCode})
              </span>
              <button
                type="button"
                onClick={() => setCustomerPreviewOpen(false)}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {t.authBackToStudioBtn}
              </button>
            </div>
            <CustomerSendPage
              deskCode={shopAccount.deskCode}
              shopName={shopAccount.shopName || shopAccount.displayName}
              whatsappPhone={shopAccount.phone}
              perFileOptions={Boolean(shopAccount.qrPerFileOptions)}
              lang={lang}
              isPreview={true}
              onChangeLang={setLang}
            />
          </div>
        )}
      </Suspense>
      <OfflineIndicator lang={lang} />
    </>
  );
}
