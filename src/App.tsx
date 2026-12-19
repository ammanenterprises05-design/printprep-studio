import { useEffect, useRef, useState } from 'react';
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
  LogOut,
  MapPin,
  MessageCircle,
  MonitorDown,
  Phone,
  Play,
  QrCode,
  Shield,
  Store,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_TRANSFORM,
  type AppConfig,
  type AppMode,
  type ExcelSettings,
  type ExcelSheetParsed,
  type IdCardSettings,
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
  type ShopAccount,
  type ShopPrintRates,
} from './types/print';
import { TRANSLATIONS } from './utils/i18n';
import { WINDOWS_SETUP_EXE_URL } from './constants/downloads';
import {
  auth,
  checkIsAdmin,
  computeEffectiveAccess,
  DEFAULT_APP_CONFIG,
  DEFAULT_SHOP_RATES,
  ensureShopAccount,
  getAppConfig,
  getLocalDayKey,
  getLocalMonthKey,
  getShopRates,
  listShopEarningsByMonth,
  recordPrintEarning,
  signOutUser,
  subscribeToShopAccount,
  updateShopProfile,
} from './utils/firebase';
import {
  detectDocumentBounds,
  detectUniformMargins,
  isLikelyIdCardImage,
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
  exportActiveModesToZipBlob,
  exportSheetsToPdfBlob,
  loadPdfThumbnails,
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
import { GuideModal } from './components/GuideModal';
import {
  PrintModal,
  type PrintEarningSubmission,
} from './components/PrintModal';
import { AuthGate } from './components/AuthGate';
import { SubscriptionModal } from './components/SubscriptionModal';
import { AdminPanel } from './components/AdminPanel';
import { ShopOnboardingModal } from './components/ShopOnboardingModal';
import {
  BatchExportModal,
  type ActiveModeSummary,
} from './components/BatchExportModal';
import { CustomerSendPage } from './components/CustomerSendPage';
import { LiveInboxPanel } from './components/LiveInboxPanel';
import { ShopQrModal } from './components/ShopQrModal';
import { ShopEarningsModal } from './components/ShopEarningsModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  clearCustomerPwaMode,
  isCustomerPwaMode,
  loadLastDeskContext,
  loadLastDeskContextSync,
  type SavedDeskContext,
} from './utils/shareTargetStore';
import {
  classifyLiveFiles,
  clearDeskJobs,
  connectDeskInboxSocket,
  consumeDeskJob,
  deleteDeskJob,
  getCustomerSendParamsFromUrl,
  inferSuggestedMode,
  isExcelLiveFile,
  isImageLiveFile,
  isPdfLiveFile,
  liveFilesToPhotoItems,
  liveFileToDataUrl,
  liveFileToExcelSheets,
  liveFileToIdCardSide,
  liveFileToPdfData,
  playNewJobChime,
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
  const [printSheets, setPrintSheets] = useState<PreparedA4Sheet[] | null>(null);
  const mixedFileInputRef = useRef<HTMLInputElement>(null);

  // Auth, 3-Day Trial, Subscription, Shop Rates & Admin State
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [shopAccount, setShopAccount] = useState<ShopAccount | null>(null);
  const [appConfig, setAppConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  const [shopRates, setShopRates] = useState<ShopPrintRates>(() => ({
    shopUid: '',
    ...DEFAULT_SHOP_RATES,
    updatedAtMs: 0,
  }));
  const [todayEarningsTotal, setTodayEarningsTotal] = useState<number>(0);
  const [earningsModalOpen, setEarningsModalOpen] = useState(false);
  const [earningsModalTab, setEarningsModalTab] = useState<'report' | 'rates'>('report');
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [adminViewOpen, setAdminViewOpen] = useState(false);
  const [batchExportOpen, setBatchExportOpen] = useState(false);

  // Shop Counter QR & Live Customer Inbox State
  const [customerRouteParams] = useState(() => getCustomerSendParamsFromUrl());
  const [studioOverride] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('studio') === '1';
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
    if (params.get('shared') === '1' || params.get('studio') === '1') return null;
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
  const [activeJobPrintColor, setActiveJobPrintColor] = useState<'color' | 'bw'>('color');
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
  const [desktopWaVisible, setDesktopWaVisible] = useState<boolean>(true);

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
  const [pdfSettings, setPdfSettings] = useState<PdfSettings>({
    pagesPerSheet: 1,
    filter: 'original',
    trimMarginPct: 0,
    showBorders: false,
  });

  // 3. Excel State
  const [excelFileName, setExcelFileName] = useState('');
  const [excelSheets, setExcelSheets] = useState<ExcelSheetParsed[]>([]);
  const [activeExcelIdx, setActiveExcelIdx] = useState(0);
  const [excelSettings, setExcelSettings] = useState<ExcelSettings>({
    orientation: 'auto',
    fitAllColumns: true,
    fitEntireSheet: false,
    repeatHeader: true,
    showGridlines: true,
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

  const loadShopSession = async (user: User, isMounted?: () => boolean) => {
    setProfileLoading(true);
    setProfileLoadError(null);
    try {
      const [adminFlag, ensured, cfg, loadedRates] = await Promise.all([
        checkIsAdmin(user),
        ensureShopAccount(user),
        getAppConfig(),
        getShopRates(user.uid),
      ]);
      if (isMounted && !isMounted()) return;
      setIsAdmin(adminFlag);
      setShopAccount(ensured.shop);
      setAppConfig(cfg);
      setShopRates(loadedRates);
      void refreshTodayEarnings(user.uid);
    } catch (err) {
      if (isMounted && !isMounted()) return;
      const msg = err instanceof Error ? err.message : String(err);
      setProfileLoadError(msg);
    } finally {
      if (!isMounted || isMounted()) {
        setProfileLoading(false);
        setAuthReady(true);
      }
    }
  };

  // Listen to Firebase Auth state & provision/fetch shop trial profile (Multi-device allowed)
  useEffect(() => {
    let mounted = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!mounted) return;
      setAuthUser(user);
      if (!user) {
        setIsAdmin(false);
        setShopAccount(null);
        setProfileLoadError(null);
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

  // Real-time shop profile & subscription status sync across all logged-in devices
  useEffect(() => {
    if (!authReady || !authUser || profileLoadError || !shopAccount) return;
    const uid = authUser.uid;
    const unsubscribe = subscribeToShopAccount(uid, (latestShop) => {
      setShopAccount(latestShop);
    });
    return () => unsubscribe();
  }, [authReady, authUser?.uid, profileLoadError, Boolean(shopAccount)]);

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

    const unsubFile = bridge.onIncomingFile((incoming) => {
      try {
        const rawBytes =
          incoming.bytes instanceof Uint8Array
            ? incoming.bytes
            : new Uint8Array(incoming.bytes);
        const safeCopy = new Uint8Array(rawBytes.byteLength);
        safeCopy.set(rawBytes);
        const fileName = incoming.name || `WhatsApp_${Date.now()}`;
        const mimeType = incoming.mimeType || 'application/octet-stream';
        const file = new File([safeCopy], fileName, {
          type: mimeType,
          lastModified: incoming.lastModified || Date.now(),
        });
        playNewJobChime();
        const src = incoming.source || 'WhatsApp Desktop';
        showIntakeNotice(`${src}: ${fileName}`);
        void handleUploadMixedFilesRef.current([file], src);
      } catch {
        // Ignore malformed IPC payload
      }
    });

    return () => {
      mounted = false;
      unsubVis();
      unsubFile();
    };
  }, [customerRouteParams, authReady, authUser?.uid, onboardingReady, access.allowed]);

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

    const SUPPORTED_PASTE_EXT = /\.(jpe?g|png|webp|pdf|xlsx?|csv)$/i;
    const isSupportedPastedFile = (file: File): boolean =>
      file.type.startsWith('image/') ||
      file.type === 'application/pdf' ||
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

  // Recompute A4/A3 sheets whenever current mode's inputs or settings change
  useEffect(() => {
    if (customerRouteParams || !authReady || !authUser || !onboardingReady || !access.allowed) return;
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
        } else if (mode === 'pdf') {
          if (pdfDocs.some((d) => d.pages.some((p) => p.selected))) {
            sheets = await buildMultiPdfA4Sheets(pdfDocs, pdfSettings, paperSize);
          }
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
              : t.pdfLoadError;
          setWorkspaceError(msg);
          setPreparedSheets([]);
        }
      } finally {
        if (!cancelled) setBuilding(false);
      }
    };
    const timer = setTimeout(run, 80);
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

  const handleDownloadPdf = async () => {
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
    setPrintSheets(null);
    setPrintedModes([]);
    setAllottedSourceLabel(null);
    setActiveJobCustomerName(null);
    setActiveJobPrintColor('color');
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

  const handleOpenPrintCenter = () => {
    if (preparedSheets.length === 0) return;
    setPrintModalSheets(null);
    setPrintModalIsBatchAll(false);
    setPrintModalOpen(true);
  };

  const getBillForPrintModal = (
    billColor: 'color' | 'bw',
    billCopies: number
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
    const pdfCount = pdfDocs.reduce(
      (sum, doc) => sum + doc.pages.filter((p) => p.selected).length,
      0
    );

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
        excelSheets: excelSheetEst,
        photoSheets: photoSheetEst,
      },
    });
  };

  const saveBillEarning = async (opts: {
    amountInr: number;
    colorMode: 'color' | 'bw';
    copies: number;
  }) => {
    if (!shopAccount) return;
    const bill = getBillForPrintModal(opts.colorMode, opts.copies);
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

  const handleExecutePrint = (
    processedSheets: PreparedA4Sheet[],
    autoClearAfterPrint: boolean,
    earning?: PrintEarningSubmission
  ) => {
    if (earning?.save) {
      void saveBillEarning({
        amountInr: earning.amountInr,
        colorMode: earning.colorMode,
        copies: earning.copies,
      });
    }

    const printedMode = mode;
    const wasBatchAll = printModalIsBatchAll;
    const remainingActiveAfterThis = (
      ['idcard', 'passport', 'pdf', 'excel', 'photos'] as AppMode[]
    ).filter((m) => {
      if (m === printedMode) return false;
      if (m === 'idcard') return Boolean(idFront || idBack);
      if (m === 'passport') return passportPhotos.length > 0;
      if (m === 'pdf') return pdfDocs.some((d) => d.pages.some((p) => p.selected));
      if (m === 'excel') return Boolean(excelSheets[activeExcelIdx]?.rows.length);
      return photos.length > 0;
    });

    setPrintSheets(processedSheets);
    setPrintModalOpen(false);
    setPrintModalSheets(null);
    setPrintModalIsBatchAll(false);

    const cleanup = () => {
      setPrintSheets(null);
      if (autoClearAfterPrint) {
        if (wasBatchAll || remainingActiveAfterThis.length === 0) {
          clearAllCustomerFiles();
        } else {
          // Section-by-section printing: clear ONLY the printed section and jump to next ready section!
          clearSingleModeFiles(printedMode);
          setMode(remainingActiveAfterThis[0]);
        }
      } else {
        setPrintedModes((prev) =>
          prev.includes(printedMode) ? prev : [...prev, printedMode]
        );
      }
    };
    window.addEventListener('afterprint', cleanup, { once: true });
    triggerBrowserPrint();
  };

  const triggerBrowserPrint = () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const imgs = Array.from(
          document.querySelectorAll<HTMLImageElement>('.print-only-sheets img')
        );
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
          new Promise<void>((resolve) => setTimeout(resolve, 600)),
        ]).finally(() => {
          window.print();
        });
      });
    });
  };

  const scrollToWorkspace = (nextMode: AppMode) => {
    setAdminViewOpen(false);
    setMode(nextMode);
    setTimeout(() => {
      document.getElementById('workspace')?.scrollIntoView({ behavior: 'smooth' });
    }, 30);
  };

  const handleSignOut = async () => {
    clearAllCustomerFiles();
    await signOutUser();
  };

  // Compute active modes in requested order: ID Card -> Passport -> PDF -> Excel -> Photos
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
      modeKey: 'passport',
      title: t.tabPassport,
      detail: hasPassport
        ? `${passportPhotos.length} photo(s) · ${passportSettings.sheetSize}`
        : '—',
      active: hasPassport,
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
      if (hasPassport) {
        combined.push(
          ...(await buildPassportPhotoSheets(passportPhotos, passportSettings))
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
      if (combined.length > 0) {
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
    if (selectedModes.includes('passport') && hasPassport) {
      const sheets = await buildPassportPhotoSheets(
        passportPhotos,
        passportSettings
      );
      entries.push({ modeKey: 'passport', folderName: '02_Passport_Print', sheets });
    }
    if (selectedModes.includes('pdf') && hasPdf) {
      const sheets = await buildMultiPdfA4Sheets(
        pdfDocs,
        pdfSettings,
        paperSize
      );
      entries.push({ modeKey: 'pdf', folderName: '03_PDF_Pages', sheets });
    }
    if (selectedModes.includes('excel') && hasExcel && activeExcelSheet) {
      const sheets = buildExcelA4Sheets(
        activeExcelSheet,
        excelSettings,
        paperSize
      );
      entries.push({ modeKey: 'excel', folderName: '04_Excel_Fit', sheets });
    }
    if (selectedModes.includes('photos') && hasPhotos) {
      const sheets = await buildPhotoA4Sheets(
        photos,
        photoSettings,
        paperSize
      );
      entries.push({ modeKey: 'photos', folderName: '05_Photos', sheets });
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

      // Visually inspect uploaded photos to auto-detect ID cards (even with generic WhatsApp/phone filenames)
      const detectedIdFromPhotos: Array<{ file: File; dataUrl: string }> = [];
      const plainPhotoCandidates: Array<{ file: File; dataUrl: string }> = [];
      for (const item of classified.photoFiles) {
        const dataUrl = await readFileAsDataUrl(item.file);
        const likelyId = await isLikelyIdCardImage(dataUrl, item.file.name);
        if (likelyId) {
          detectedIdFromPhotos.push({ file: item.file, dataUrl });
        } else {
          plainPhotoCandidates.push({ file: item.file, dataUrl });
        }
      }

      // Companion-side pairing: if 1 ID card + 1 plain image, or 2 standalone plain images, pair as Front + Back
      if (classified.idCardFiles.length === 1 && plainPhotoCandidates.length === 1) {
        detectedIdFromPhotos.push(plainPhotoCandidates.shift()!);
      } else if (detectedIdFromPhotos.length === 1 && plainPhotoCandidates.length === 1) {
        detectedIdFromPhotos.push(plainPhotoCandidates.shift()!);
      } else if (
        classified.idCardFiles.length === 0 &&
        detectedIdFromPhotos.length === 0 &&
        classified.pdfFiles.length === 0 &&
        classified.excelFiles.length === 0 &&
        plainPhotoCandidates.length === 2
      ) {
        detectedIdFromPhotos.push(
          plainPhotoCandidates.shift()!,
          plainPhotoCandidates.shift()!
        );
      }

      const idQueue: Array<{ file: File; preloadedDataUrl?: string }> = [
        ...classified.idCardFiles.map((f) => ({ file: f.file })),
        ...detectedIdFromPhotos.map((p) => ({
          file: p.file,
          preloadedDataUrl: p.dataUrl,
        })),
      ];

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
          const autoCrop = await detectDocumentBounds(sourceDataUrl);
          const transform: ImageTransform = {
            ...DEFAULT_TRANSFORM,
            crop: autoCrop,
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
          errors.push(
            code === 'PDF_PASSWORD_PROTECTED' ? t.pdfPasswordError : t.pdfLoadError
          );
        }
      }

      if (classified.pdfFiles.length > 0) {
        const addedDocs: PdfDocumentItem[] = [];
        for (const item of classified.pdfFiles) {
          try {
            const bytes = new Uint8Array(await item.file.arrayBuffer());
            const thumbs = await loadPdfThumbnails(bytes);
            addedDocs.push({
              id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              fileName: item.file.name,
              bytes,
              pages: thumbs,
            });
          } catch (err) {
            const code = err instanceof Error ? err.message : '';
            errors.push(
              `${item.file.name}: ${
                code === 'PDF_PASSWORD_PROTECTED' ? t.pdfPasswordError : t.pdfLoadError
              }`
            );
          }
        }
        if (addedDocs.length > 0) {
          setPdfDocs((prev) => [...prev, ...addedDocs]);
          firstMode = firstMode ?? 'pdf';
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
        const addedPhotos: PhotoItem[] = [];
        for (const item of plainPhotoCandidates) {
          const dataUrl = item.dataUrl;
          const img = await loadImageElement(dataUrl);
          const autoCrop = await detectUniformMargins(dataUrl);
          const transform: ImageTransform = {
            ...DEFAULT_TRANSFORM,
            crop: autoCrop,
          };
          const preview = await renderTransformedImage(dataUrl, transform, 1400);
          addedPhotos.push({
            id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            fileName: item.file.name,
            sourceDataUrl: dataUrl,
            naturalWidth: img.width,
            naturalHeight: img.height,
            transform,
            croppedPreviewUrl: preview,
            copies: 1,
          });
        }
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

      const isBw = payload.printColor === 'bw';
      setActiveJobCustomerName(payload.customerName || null);
      setActiveJobPrintColor(isBw ? 'bw' : 'color');
      setActiveJobCopies(Math.max(1, payload.copies || 1));

      // Explicit single-tab override if user clicked ID / Passport / PDF / Excel / Photo pill
      if (forceMode) {
        if (forceMode === 'idcard') {
          const candidates = payload.files.filter(
            (f) => isImageLiveFile(f) || isPdfLiveFile(f)
          );
          if (candidates[0]) {
            setIdFront(await liveFileToIdCardSide(candidates[0], 'front', isBw));
          } else {
            setIdFront(null);
          }
          if (candidates[1]) {
            setIdBack(await liveFileToIdCardSide(candidates[1], 'back', isBw));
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
          setMode('passport');
        } else if (forceMode === 'pdf') {
          const allPdfs = payload.files.filter(isPdfLiveFile);
          if (allPdfs.length > 0) {
            const loadedDocs: PdfDocumentItem[] = [];
            for (const f of allPdfs) {
              const { fileName, bytes, thumbs } = await liveFileToPdfData(f);
              loadedDocs.push({
                id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                fileName,
                bytes,
                pages: thumbs,
              });
            }
            setPdfDocs(loadedDocs);
            setPdfSettings((prev) => ({
              ...prev,
              filter: isBw ? 'xerox-bw' : 'original',
            }));
            setMode('pdf');
          } else {
            const photoItems = await liveFilesToPhotoItems(
              payload.files,
              isBw,
              payload.copies
            );
            setPhotos(photoItems);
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

      // Visually inspect photoFiles for ID cards (works even alongside PDFs/Excel or with WhatsApp filenames)
      const detectedIdPhotos = [] as typeof classified.photoFiles;
      const remainingPlainPhotos = [] as typeof classified.photoFiles;
      for (const pf of classified.photoFiles) {
        const likelyId = await isLikelyIdCardImage(liveFileToDataUrl(pf), pf.name);
        if (likelyId) {
          detectedIdPhotos.push(pf);
        } else {
          remainingPlainPhotos.push(pf);
        }
      }

      if (classified.idCardFiles.length === 1 && remainingPlainPhotos.length === 1) {
        detectedIdPhotos.push(remainingPlainPhotos.shift()!);
      } else if (detectedIdPhotos.length === 1 && remainingPlainPhotos.length === 1) {
        detectedIdPhotos.push(remainingPlainPhotos.shift()!);
      } else if (
        classified.idCardFiles.length === 0 &&
        detectedIdPhotos.length === 0 &&
        classified.pdfFiles.length === 0 &&
        classified.excelFiles.length === 0 &&
        remainingPlainPhotos.length === 2
      ) {
        detectedIdPhotos.push(
          remainingPlainPhotos.shift()!,
          remainingPlainPhotos.shift()!
        );
      }

      const idCandidates = [...classified.idCardFiles, ...detectedIdPhotos];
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
          errors.push(
            `${idCandidates[0].name}: ${
              code === 'PDF_PASSWORD_PROTECTED' ? t.pdfPasswordError : t.pdfLoadError
            }`
          );
        }
      }
      if (idCandidates[1]) {
        try {
          nextIdBack = await liveFileToIdCardSide(idCandidates[1], 'back', isBw);
        } catch (err) {
          const code = err instanceof Error ? err.message : '';
          errors.push(
            `${idCandidates[1].name}: ${
              code === 'PDF_PASSWORD_PROTECTED' ? t.pdfPasswordError : t.pdfLoadError
            }`
          );
        }
      }

      const nextPdfDocs: PdfDocumentItem[] = [];
      for (const pf of classified.pdfFiles) {
        try {
          const { fileName, bytes, thumbs } = await liveFileToPdfData(pf);
          nextPdfDocs.push({
            id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            fileName,
            bytes,
            pages: thumbs,
          });
        } catch (err) {
          const code = err instanceof Error ? err.message : '';
          errors.push(
            `${pf.name}: ${
              code === 'PDF_PASSWORD_PROTECTED' ? t.pdfPasswordError : t.pdfLoadError
            }`
          );
        }
      }
      const nextPdfSettings: PdfSettings = {
        ...pdfSettings,
        filter: isBw ? 'xerox-bw' : 'original',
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

      const nextPhotos =
        remainingPlainPhotos.length > 0
          ? await liveFilesToPhotoItems(remainingPlainPhotos, isBw, payload.copies)
          : [];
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

      // If "Direct Print" was clicked, build all sheets right now and open PrintModal immediately!
      if (autoPrintAfterLoad) {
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
          setPrintModalSheets(combined);
          setPrintModalIsBatchAll(true);
          setPrintModalOpen(true);
        }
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
    setPrintSheets([posterSheet]);
    const cleanup = () => setPrintSheets(null);
    window.addEventListener('afterprint', cleanup, { once: true });
    triggerBrowserPrint();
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
      <CustomerSendPage
        deskCode={customerRouteParams.deskCode}
        shopName={customerRouteParams.shopName}
        whatsappPhone={customerRouteParams.whatsappPhone}
        lang={lang}
        onChangeLang={setLang}
        onSwitchToShopLogin={handleSwitchToShopLogin}
      />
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
        <CustomerSendPage
          deskCode={sharedFallbackDesk.deskCode}
          shopName={sharedFallbackDesk.shopName}
          whatsappPhone={sharedFallbackDesk.whatsappPhone}
          lang={lang}
          onChangeLang={setLang}
          onSwitchToShopLogin={handleSwitchToShopLogin}
        />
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
      <CustomerSendPage
        deskCode={customerHomeDesk.deskCode}
        shopName={customerHomeDesk.shopName}
        whatsappPhone={customerHomeDesk.whatsappPhone}
        lang={lang}
        onChangeLang={setLang}
        onSwitchToShopLogin={handleSwitchToShopLogin}
      />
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

  // Gate 2: Require Google Sign-In
  if (!authUser) {
    return (
      <AuthGate
        lang={lang}
        onChangeLang={setLang}
        t={t}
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
              onClick={() => void loadShopSession(authUser)}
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

  // Gate 3: Collect Name, Shop Name, Mobile Number & Address after login (for shops)
  if (!isAdmin && shopAccount && !shopAccount.profileCompleted) {
    return (
      <ShopOnboardingModal
        shop={shopAccount}
        lang={lang}
        onChangeLang={setLang}
        t={t}
        onCompleted={setShopAccount}
      />
    );
  }

  // Gate 4: Trial Expired / Account Suspended wall (non-admin shops)
  if (!access.allowed && shopAccount) {
    return (
      <SubscriptionModal
        shop={shopAccount}
        access={access}
        config={appConfig}
        lockedMode={true}
        t={t}
        onShopUpdated={setShopAccount}
      />
    );
  }

  return (
    <>
      <div
        className="no-print relative min-h-screen flex flex-col bg-[#F1F5F9] text-slate-900"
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
        {/* Top Bar Contract: [Brand title] — [4-5 concise single-line nav links] — [1 primary action] */}
        <header className="border-b border-slate-200/90 bg-white/95 backdrop-blur-xs shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-8 px-6 py-3.5">
            <a
              href="#top"
              onClick={() => setAdminViewOpen(false)}
              className="font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            >
              {shopAccount?.shopName || t.brand}
            </a>

            <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600">
              {(
                [
                  ['idcard', t.navIdCard],
                  ['passport', t.navPassport],
                  ['pdf', t.navPdf],
                  ['excel', t.navExcel],
                  ['photos', t.navPhotos],
                ] as const
              ).map(([mKey, mLabel]) => (
                <button
                  key={mKey}
                  type="button"
                  onClick={() => scrollToWorkspace(mKey)}
                  className={`transition-colors whitespace-nowrap shrink-0 underline-offset-4 hover:text-blue-700 hover:underline ${
                    mode === mKey && !adminViewOpen
                      ? 'text-blue-700 underline'
                      : ''
                  }`}
                >
                  {mLabel}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="transition-colors whitespace-nowrap shrink-0 underline-offset-4 hover:text-blue-700 hover:underline"
              >
                {t.navGuide}
              </button>
            </nav>

            <div className="shrink-0">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={preparedSheets.length === 0 || exporting}
                className="flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-blue-700/20 transition-all hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t.headerDownloadPdf}</span>
              </button>
            </div>
          </div>
        </header>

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
                <button
                  type="button"
                  onClick={() => {
                    setEarningsModalTab(
                      shopRates.ratesConfigured ? 'report' : 'rates'
                    );
                    setEarningsModalOpen(true);
                  }}
                  className="relative flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                >
                  <IndianRupee className="h-3.5 w-3.5 text-emerald-700" />
                  <span>{t.ratesEarningsBtn}</span>
                  <span className="font-mono-tabular font-bold text-emerald-700">
                    · ₹{todayEarningsTotal.toLocaleString('en-IN')}
                  </span>
                  {!shopRates.ratesConfigured && (
                    <span
                      title={t.ratesSetupSubtitle}
                      className="h-2 w-2 rounded-full bg-amber-500"
                    />
                  )}
                </button>
              )}

              {shopAccount?.deskCode && (
                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>{t.deskQrBtn}</span>
                </button>
              )}

              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => setAdminViewOpen((prev) => !prev)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    adminViewOpen
                      ? 'bg-slate-900 text-white'
                      : 'border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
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
                  className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{t.authUpgradeBtn}</span>
                </button>
              )}

              <div className="flex items-center rounded-lg bg-slate-100 p-1">
                <Languages className="ml-1.5 mr-1 h-3.5 w-3.5 text-slate-500" />
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`rounded-md px-2 py-0.5 text-xs font-semibold transition-colors whitespace-nowrap ${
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
                  className={`rounded-md px-2 py-0.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    lang === 'ta'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  தமிழ்
                </button>
              </div>

              {!isDesktopApp && (
                <a
                  href={WINDOWS_SETUP_EXE_URL}
                  download="PrintPrep-Studio-Setup.exe"
                  className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 transition-colors hover:bg-indigo-100 whitespace-nowrap"
                >
                  <MonitorDown className="h-3.5 w-3.5 shrink-0" />
                  <span>{lang === 'ta' ? 'Windows App (.exe)' : 'Windows App (.exe)'}</span>
                </a>
              )}

              <PWAInstallButton lang={lang} variant="compact" />

              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{t.authSignOutBtn}</span>
              </button>
            </div>
          </div>

          {adminViewOpen && isAdmin ? (
            <AdminPanel
              initialConfig={appConfig}
              t={t}
              onConfigUpdated={setAppConfig}
              onBackToStudio={() => setAdminViewOpen(false)}
            />
          ) : (
            <>
              {/* Prominent Shop Identity Banner */}
              <section className="atelier-banner rounded-2xl px-6 py-5 text-white shadow-lg shadow-slate-900/10">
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
                      accept="image/*,.pdf,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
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
                      className="flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-slate-900 shadow-sm transition-colors hover:bg-blue-50 whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5 text-blue-700" />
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
                        className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                          desktopWaVisible
                            ? 'border-emerald-300/60 bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/35'
                            : 'border-white/25 bg-white/15 text-white hover:bg-white/25'
                        }`}
                        title="Show / Hide WhatsApp Web Panel (Ctrl+Shift+W)"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-200" />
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
                        className="flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-white/25 whitespace-nowrap"
                      >
                        <FolderSearch className="h-3.5 w-3.5 text-emerald-200" />
                        <span>{t.watchDownloadsBtn}</span>
                      </button>
                    )}

                    <div className="flex items-center rounded-lg border border-white/15 bg-slate-950/35 p-1">
                      <span className="px-2 text-[11px] font-semibold text-blue-100/80 whitespace-nowrap">
                        {t.paperSizeLabel}:
                      </span>
                      {(['A4', 'A3'] as PaperSize[]).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setPaperSize(sz)}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                            paperSize === sz
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-blue-100 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setGuideOpen(true)}
                      className="flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-blue-200" />
                      <span>{t.navGuide}</span>
                    </button>
                  </div>
                </div>
              </section>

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

                {/* Segmented Mode Selector: 1. ID Card -> 2. Passport -> 3. PDF -> 4. Excel -> 5. Photos */}
                <div className="studio-card grid grid-cols-2 gap-2 p-1.5 sm:grid-cols-5">
                  {(
                    [
                      [
                        'idcard',
                        t.tabIdCard,
                        CreditCard,
                        hasIdCard,
                        hasIdCard ? (idFront && idBack ? '2' : '1') : '',
                      ],
                      [
                        'passport',
                        t.tabPassport,
                        Camera,
                        hasPassport,
                        hasPassport ? `${passportPhotos.length}` : '',
                      ],
                      [
                        'pdf',
                        t.tabPdf,
                        FileText,
                        hasPdf,
                        hasPdf ? `${selectedPdfCount}p` : '',
                      ],
                      [
                        'excel',
                        t.tabExcel,
                        FileSpreadsheet,
                        hasExcel,
                        hasExcel ? `${excelSheets.length}` : '',
                      ],
                      [
                        'photos',
                        t.tabPhotos,
                        Images,
                        hasPhotos,
                        hasPhotos ? `${photos.length}` : '',
                      ],
                    ] as const
                  ).map(([key, label, Icon, hasLoaded, countBadge]) => {
                    const active = mode === key;
                    return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMode(key)}
                    className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                      active
                        ? 'bg-blue-700 text-white shadow-md shadow-blue-700/20'
                        : hasLoaded
                        ? 'border border-emerald-200 bg-emerald-50/85 text-emerald-900 hover:bg-emerald-100/80'
                        : 'text-slate-700 hover:bg-slate-100/90 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{label}</span>
                    {hasLoaded && (
                      <span
                        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold shrink-0 ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-emerald-600 text-white'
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
                    t={t}
                    onChangeFront={setIdFront}
                    onChangeBack={setIdBack}
                    onChangeSettings={setIdSettings}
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
                    t={t}
                    onChangePhotos={setPhotos}
                    onChangeSettings={setPhotoSettings}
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
                                  const autoCrop = await detectDocumentBounds(
                                    photo.sourceDataUrl
                                  );
                                  const transform: ImageTransform = {
                                    ...DEFAULT_TRANSFORM,
                                    crop: autoCrop,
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
                onChangePaperSize={(sz) => {
                  if (mode === 'passport') {
                    setPassportSettings((prev) => ({ ...prev, sheetSize: sz }));
                  } else if (mode === 'photos') {
                    setPhotoSettings((prev) => ({ ...prev, sheetSize: sz }));
                  } else {
                    setPaperSize(sz);
                  }
                }}
                onDownloadPdf={handleDownloadPdf}
                onPrint={handleOpenPrintCenter}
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
      <div className="print-only-sheets">
        {(printSheets ?? preparedSheets).map((sheet) => (
          <div
            key={sheet.id}
            className={`print-sheet-page size-${sheet.paperSize.toLowerCase()}-${sheet.orientation}`}
          >
            <img src={sheet.dataUrl} alt={sheet.label} />
          </div>
        ))}
      </div>

      {printModalOpen && (
        <PrintModal
          sheets={printModalSheets ?? preparedSheets}
          paperSize={
            mode === 'passport'
              ? passportSettings.sheetSize
              : mode === 'photos'
              ? photoSettings.sheetSize
              : paperSize
          }
          clearLabel={
            !printModalIsBatchAll && activeModesCount > 1
              ? t.clearSectionOnlyLabel
              : undefined
          }
          initialColorMode={activeJobPrintColor}
          initialCopies={activeJobCopies}
          calculateBill={getBillForPrintModal}
          onConfirmBillOnly={saveBillEarning}
          t={t}
          onChangePaperSize={(sz) => {
            if (mode === 'passport') {
              setPassportSettings((prev) => ({ ...prev, sheetSize: sz }));
            } else if (mode === 'photos') {
              setPhotoSettings((prev) => ({ ...prev, sheetSize: sz }));
            } else {
              setPaperSize(sz);
            }
          }}
          onExecutePrint={handleExecutePrint}
          onDownloadConfiguredPdf={async (processed) => {
            await downloadPdfFromSheets(processed);
          }}
          onClose={() => {
            setPrintModalOpen(false);
            setPrintModalSheets(null);
            setPrintModalIsBatchAll(false);
          }}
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

      {guideOpen && (
        <GuideModal t={t} onClose={() => setGuideOpen(false)} />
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
          t={t}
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
            lang={lang}
            isPreview={true}
            onChangeLang={setLang}
          />
        </div>
      )}
      <OfflineIndicator lang={lang} />
    </>
  );
}
