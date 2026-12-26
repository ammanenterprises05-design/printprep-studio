import type { Lang } from '../types/print';

export interface Translations {
  brand: string;
  navIdCard: string;
  navPdf: string;
  navExcel: string;
  navPhotos: string;
  navGuide: string;
  headerDownloadPdf: string;
  heroTitle: string;
  heroSubtitle: string;
  step1Title: string;
  step1Desc: string;
  step2Title: string;
  step2Desc: string;
  step3Title: string;
  step3Desc: string;
  trySample: string;
  clearAll: string;
  paperSizeLabel: string;
  autoColorFixBtn: string;
  autoColorFixAllBtn: string;
  autoColorOn: string;
  // Tabs
  tabIdCard: string;
  tabPdf: string;
  tabExcel: string;
  tabPhotos: string;
  // ID Card Studio
  idTitle: string;
  idSubtitle: string;
  frontSide: string;
  backSide: string;
  uploadFrontPrompt: string;
  uploadBackPrompt: string;
  uploadHintId: string;
  cropPreviewBtn: string;
  autoTrimBtn: string;
  rotateBtn: string;
  replaceBtn: string;
  removeBtn: string;
  cardSizeLabel: string;
  sizeStandard: string;
  sizeLarge: string;
  sizeMax: string;
  cardScaleLabel: string;
  arrangementLabel: string;
  arrangeVertical: string;
  arrangeHorizontal: string;
  copiesLabel: string;
  copies1Set: string;
  copies2Sets: string;
  cutMarksLabel: string;
  labelsToggle: string;
  // PDF Studio
  pdfTitle: string;
  pdfSubtitle: string;
  uploadPdfPrompt: string;
  uploadPdfHint: string;
  pageRangeLabel: string;
  pageRangePlaceholder: string;
  selectAll: string;
  selectOdd: string;
  selectEven: string;
  selectNone: string;
  pagesPerA4Label: string;
  page1PerA4: string;
  page2PerA4: string;
  page4PerA4: string;
  printToneLabel: string;
  toneOriginal: string;
  toneAutoColor: string;
  toneBw: string;
  toneEnhanced: string;
  trimEdgeLabel: string;
  borderToggle: string;
  selectedPagesCount: string;
  // Excel Studio
  excelTitle: string;
  excelSubtitle: string;
  uploadExcelPrompt: string;
  uploadExcelHint: string;
  chooseSheetLabel: string;
  orientationLabel: string;
  orientAuto: string;
  orientPortrait: string;
  orientLandscape: string;
  fitColumnsLabel: string;
  fitEntireSheetLabel: string;
  fillFullPageLabel: string;
  repeatHeaderLabel: string;
  gridlinesLabel: string;
  fontScaleLabel: string;
  rowsColsSummary: string;
  // Photo Studio
  photosTitle: string;
  photosSubtitle: string;
  uploadPhotosPrompt: string;
  uploadPhotosHint: string;
  addMorePhotos: string;
  photoLayoutLabel: string;
  layout1Up: string;
  layout2Up: string;
  layout4Up: string;
  layout6Up: string;
  layout8Up: string;
  layoutPassport: string;
  autoCroppedText: string;
  fitModeLabel: string;
  fitContain: string;
  fitCover: string;
  copiesShort: string;
  // Crop Modal
  cropModalTitle: string;
  cropModalHint: string;
  crop4CornerHint: string;
  cropModeRect: string;
  cropMode4Corner: string;
  cropRatioLabel: string;
  ratioFree: string;
  ratioIdCard: string;
  ratioPassport: string;
  ratioA4: string;
  cropAutoDetect: string;
  cropReset: string;
  cropTiltLabel: string;
  cropBrightnessLabel: string;
  cropContrastLabel: string;
  cropApply: string;
  cropCancel: string;
  liveCroppedResult: string;
  // Preview Panel
  previewTitle: string;
  noPreviewTitle: string;
  noPreviewDesc: string;
  buildingPreview: string;
  downloadA4Pdf: string;
  printNow: string;
  pageOf: string;
  zoomFit: string;
  zoomLarge: string;
  pdfFastModeTitle: string;
  pdfFastModeDesc: string;
  pdfFastModeEmptyDesc: string;
  pdfSummaryFilesLabel: string;
  pdfSummarySelectedPagesLabel: string;
  pdfSummaryEstSheetsLabel: string;
  simplePrintTitle: string;
  simplePrintSubtitle: string;
  openPrintWindowBtn: string;
  printQuickPaperHint: string;
  paymentConfirmTitle: string;
  paymentConfirmSubtitle: string;
  paymentReceivedCheck: string;
  paymentFinalAmountLabel: string;
  paymentOkBtn: string;
  paymentSkipBtn: string;
  // Print Center Modal
  printCenterTitle: string;
  printCenterSubtitle: string;
  selectPrinterLabel: string;
  systemPrintersName: string;
  systemPrintersDesc: string;
  scanUsbBtn: string;
  usbUnsupportedMsg: string;
  addPrinterProfileBtn: string;
  printerNamePlaceholder: string;
  savePrinterBtn: string;
  copiesCountLabel: string;
  colorModeLabel: string;
  colorFull: string;
  colorBw: string;
  pageRangePrintLabel: string;
  allPagesLabel: string;
  oddPagesLabel: string;
  evenPagesLabel: string;
  customPagesLabel: string;
  marginModeLabel: string;
  marginActualSize: string;
  marginSafeFit: string;
  openSystemPrintBtn: string;
  downloadPrintPdfBtn: string;
  printerSystemHint: string;
  refreshPrintersBtn: string;
  loadingPrintersLabel: string;
  windowsPrintersFoundLabel: string;
  networkPrinterBadge: string;
  localPrinterBadge: string;
  defaultPrinterBadge: string;
  offlinePrinterBadge: string;
  directSilentPrintLabel: string;
  v11PrinterFallbackHint: string;
  v13UpdateHint: string;
  systemPrintDialogBtn: string;
  noPrintersFoundHint: string;
  autoClearAfterPrintLabel: string;
  privacyOneTimeNote: string;
  // Guide Modal
  guideTitle: string;
  guideClose: string;
  guideSection1Title: string;
  guideSection1Points: string[];
  guideSection2Title: string;
  guideSection2Points: string[];
  guideSection3Title: string;
  guideSection3Points: string[];
  guidePrinterTipTitle: string;
  guidePrinterTipBody: string;
  // Auth & Trial
  authSignInTitle: string;
  authSignInSubtitle: string;
  authGoogleBtn: string;
  authTrialBadge: string;
  authOneTimeFeature: string;
  authTrialLeft: string;
  authActiveUntil: string;
  authTrialExpiredTitle: string;
  authTrialExpiredSubtitle: string;
  authSuspendedTitle: string;
  authSuspendedSubtitle: string;
  authUpgradeBtn: string;
  authSignOutBtn: string;
  authAdminBtn: string;
  authBackToStudioBtn: string;
  authSessionReplacedNotice: string;
  // Shop Onboarding Form
  onboardTitle: string;
  onboardSubtitle: string;
  onboardOwnerNameLabel: string;
  onboardOwnerNamePlaceholder: string;
  onboardShopNameLabel: string;
  onboardShopNamePlaceholder: string;
  onboardPhoneLabel: string;
  onboardPhonePlaceholder: string;
  onboardAddressLabel: string;
  onboardAddressPlaceholder: string;
  onboardSaveContinueBtn: string;
  onboardErrorRequired: string;
  // Manual Subscription & Key Modal
  subModalTitle: string;
  subOwnerNameLabel: string;
  subShopNameLabel: string;
  subPhoneLabel: string;
  subAddressLabel: string;
  subSelectPlanLabel: string;
  subPlanMonthly: string;
  subPlanQuarterly: string;
  subPlanYearly: string;
  subPaymentNoteLabel: string;
  subPaymentNotePlaceholder: string;
  subSubmitRequestBtn: string;
  subRequestSentSuccess: string;
  subRecentRequestsLabel: string;
  subSaveProfileBtn: string;
  subProfileSaved: string;
  subPcCountLabel: string;
  subTotalLabel: string;
  subUpiScanTitle: string;
  subUpiScanHint: string;
  subUpiVerifyHint: string;
  subUpiCopyBtn: string;
  subUpiCopiedBtn: string;
  subUtrLabel: string;
  subUtrPlaceholder: string;
  subUtrHelper: string;
  subWhatsappScreenshotBtn: string;
  subNoUpiConfigured: string;
  subAlertBoxTitle: string;
  subAlertBoxDesc: string;
  subAlertWhatsappBtn: string;
  subAlertDismissBtn: string;
  adminInvalidUpiError: string;
  // Batch ZIP Export
  batchExportBtn: string;
  batchModalTitle: string;
  batchModalSubtitle: string;
  batchSelectModesLabel: string;
  batchContentLabel: string;
  batchOptBoth: string;
  batchOptPdfOnly: string;
  batchOptImagesOnly: string;
  batchGeneratingBtn: string;
  batchDownloadBtn: string;
  batchNoActiveModes: string;
  // Admin Panel
  adminTitle: string;
  adminSubtitle: string;
  adminRefreshBtn: string;
  adminStatShops: string;
  adminStatActive: string;
  adminStatTrial: string;
  adminStatPending: string;
  adminTabRequests: string;
  adminTabShops: string;
  adminTabSettings: string;
  adminApprove30: string;
  adminApprove90: string;
  adminApprove365: string;
  adminRejectBtn: string;
  adminCopyBtn: string;
  adminCopiedBtn: string;
  adminSaveConfigBtn: string;
  adminConfigSaved: string;
  // QR Desk & Live Inbox
  deskQrBtn: string;
  deskPosterTitle: string;
  deskPosterSubtitle: string;
  deskScanStepsTitle: string;
  deskStep1: string;
  deskStep2: string;
  deskStep3: string;
  printQrPosterBtn: string;
  copyQrLinkBtn: string;
  openSendTestBtn: string;
  liveInboxTitle: string;
  liveInboxConnected: string;
  liveInboxConnecting: string;
  liveInboxEmpty: string;
  openInStudioBtn: string;
  dismissJobBtn: string;
  clearInboxBtn: string;
  // Customer Mobile Scan & Send Page
  customerSendTitle: string;
  customerSendSubtitle: string;
  customerNameLabel: string;
  customerNamePlaceholder: string;
  customerPrintTypeLabel: string;
  customerCopiesLabel: string;
  customerPickFilesBtn: string;
  customerPickFilesHint: string;
  customerSendBtn: string;
  customerSendingBtn: string;
  customerSentSuccessTitle: string;
  customerSentSuccessDesc: string;
  customerSendMoreBtn: string;
  customerPrivacyNote: string;
  customerErrorName: string;
  customerErrorFiles: string;
  // Passport & Photo Print Studio
  navPassport: string;
  tabPassport: string;
  passportTitle: string;
  passportSubtitle: string;
  uploadPassportPrompt: string;
  uploadPassportHint: string;
  countrySizeLabel: string;
  sheetSizeLabel: string;
  sheetOrientationLabel: string;
  quickQuantityLabel: string;
  fillSheetBtn: string;
  packSingleSheetLabel: string;
  customWidthMmLabel: string;
  customHeightMmLabel: string;
  gapMmLabel: string;
  marginMmLabel: string;
  gridCapacitySummary: string;
  addMorePdfsBtn: string;
  printAllActiveBtn: string;
  directPrintBtn: string;
  openAllBtn: string;
  uploadMixedBtn: string;
  pdfPasswordError: string;
  pdfLoadError: string;
  photoSizeLabel: string;
  photoSizeAutoGrid: string;
  photoSize35x5: string;
  photoSize4x6: string;
  photoSize5x7: string;
  photoSizePassport: string;
  photoSizeCustom: string;
  allottedSectionsLabel: string;
  nextSectionBtn: string;
  printedBadge: string;
  clearSectionOnlyLabel: string;
  moveToIdCardBtn: string;
  moveToPhotosBtn: string;
  mergeIdCardIntoPhotosBtn: string;
  // Shop Rates, Customer Bill & Earnings Reports
  ratesEarningsBtn: string;
  todayEarningsLabel: string;
  monthEarningsLabel: string;
  earningsReportTab: string;
  printRatesTab: string;
  ratesSetupTitle: string;
  ratesSetupSubtitle: string;
  rateIdCardColor: string;
  rateIdCardBw: string;
  rateColorPage: string;
  rateColorDoublePage: string;
  rateBwPage: string;
  rateBwDoublePage: string;
  ratePassportSheet: string;
  ratePhotoSheet: string;
  saveRatesOkBtn: string;
  ratesSavedMsg: string;
  billAmountLabel: string;
  recordEarningsToggle: string;
  saveBillOnlyBtn: string;
  billSavedToast: string;
  dailyBreakdownTitle: string;
  recentBillsTitle: string;
  addManualBillBtn: string;
  selectMonthLabel: string;
  noEarningsYet: string;
  adminTabEarnings: string;
  adminTotalTodayRevenue: string;
  adminTotalMonthRevenue: string;
  jobsCountLabel: string;
  // QR Customer Easy Pickers, WhatsApp Guide & Fallback
  customerPickPhotoBtn: string;
  customerPickDocBtn: string;
  customerTakePhotoBtn: string;
  customerWhatsappGuideTitle: string;
  customerWhatsappGuideStep1: string;
  customerWhatsappGuideStep2: string;
  customerWhatsappFallbackLabel: string;
  customerWhatsappFallbackBtn: string;
  deskWhatsappFallbackLabel: string;
  deskWhatsappFallbackHint: string;
  // Watch Downloads, Ctrl+V Paste & Workspace Drag-Drop
  watchDownloadsBtn: string;
  watchDownloadsWatching: string;
  watchDownloadsResume: string;
  watchDownloadsStop: string;
  watchIframeHint: string;
  watchUnsupportedHint: string;
  watchPickError: string;
  watchImportedLabel: string;
  pasteHintBar: string;
  pasteImportedLabel: string;
  dropOverlayTitle: string;
  dropOverlaySubtitle: string;
}

export const TRANSLATIONS: Record<Lang, Translations> = {
  ta: {
    brand: 'PrintPrep Studio',
    navIdCard: 'ஐடி கார்டு',
    navPdf: 'பிடிஎஃப்',
    navExcel: 'எக்ஸ்சேல்',
    navPhotos: 'புகைப்படம்',
    navGuide: 'வழிமுறை',
    headerDownloadPdf: 'PDF பதிவிறக்கு',
    heroTitle: 'ஜெராக்ஸ் & பிரிண்ட் கடைக்கான தானியங்கி A4 / A3 அலைன்மென்ட்',
    heroSubtitle:
      'ஆதார் Front/Back, பிடிஎஃப் பக்கங்கள், எக்ஸ்சேல் ஷீட்கள் மற்றும் புகைப்படங்களைச் சரியான A4 அல்லது A3 அளவில் கிராப் செய்து, தானியங்கி கலர் கரெக்ஷன் செய்து உடனே பிரிண்ட் எடுங்கள்.',
    step1Title: '1. கோப்பைப் பதிவேற்றவும்',
    step1Desc: 'போட்டோ, PDF அல்லது Excel கோப்பை இங்கே சேர்க்கவும்.',
    step2Title: '2. கிராப் & ஆட்டோ கரெக்ஷன்',
    step2Desc: 'தேவையற்ற ஓரங்களை கிராப் செய்து, கலர்/பிரைட்னஸை ஆட்டோ சரி செய்யவும்.',
    step3Title: '3. A4/A3 PDF அல்லது பிரிண்ட்',
    step3Desc: 'வலதுபுறப் பிரிவியூவைப் பார்த்து PDF-ஆக சேமிக்கவும் அல்லது பிரிண்ட் செய்யவும்.',
    trySample: 'மாதிரி கோப்பைச் சோதி',
    clearAll: 'அனைத்தையும் அழி',
    paperSizeLabel: 'தாள் அளவு',
    autoColorFixBtn: 'ஆட்டோ கரெக்ஷன்',
    autoColorFixAllBtn: 'அனைத்தும் ஆட்டோ கரெக்ஷன்',
    autoColorOn: 'ஆட்டோ கலர் சரி செய்யப்பட்டது',
    tabIdCard: 'ஐடி கார்டு (Front + Back)',
    tabPdf: 'பிடிஎஃப் பக்கத் தேர்வு',
    tabExcel: 'எக்ஸ்சேல் → தாள்',
    tabPhotos: 'பல புகைப்படங்கள்',
    idTitle: 'ஆதார் / ஐடி கார்டு Front & Back அலைன்மென்ட்',
    idSubtitle:
      'முன்பக்கம் மற்றும் பின்பக்கத்தைத் தனித்தனியாகப் பதிவேற்றினால், தானாகவே 85.6 × 54 mm சரியான அளவிற்கு மாறி ஒரே A4 தாளில் அடுக்கப்படும்.',
    frontSide: 'முன்பக்கம் (Front Side)',
    backSide: 'பின்பக்கம் (Back Side)',
    uploadFrontPrompt: 'முன்பக்கப் படம் அல்லது PDF பதிவேற்றவும்',
    uploadBackPrompt: 'பின்பக்கப் படம் அல்லது PDF பதிவேற்றவும்',
    uploadHintId: 'JPG, PNG அல்லது e-Aadhaar PDF',
    cropPreviewBtn: 'கிராப் பிரிவியூ',
    autoTrimBtn: 'தானியங்கி ஓரம் நீக்கு',
    rotateBtn: '90° சுழற்று',
    replaceBtn: 'மாற்று',
    removeBtn: 'நீக்கு',
    cardSizeLabel: 'கார்டு அளவு / Scale (A4-ல்)',
    sizeStandard: 'சரியான அளவு (100% · 85.6 × 54 mm)',
    sizeLarge: 'பெரிய அளவு (140% · 120 × 76 mm)',
    sizeMax: 'முழு தாள் அகலம் (190% · Fit)',
    cardScaleLabel: 'கார்டு பெரிதாக்கும் அளவு (Scale)',
    arrangementLabel: 'தாளில் அடுக்கும் முறை',
    arrangeVertical: 'மேல் - கீழ் (Vertical)',
    arrangeHorizontal: 'பக்கவாட்டு (Side-by-Side)',
    copiesLabel: 'ஒரு A4 தாளில் நகல்கள்',
    copies1Set: '1 செட் (Front + Back)',
    copies2Sets: '2 செட் (4 கார்டுகள்)',
    cutMarksLabel: 'வெட்டும் கோடுகள் (Cut Marks)',
    labelsToggle: 'Front / Back பெயர் காட்டு',
    pdfTitle: 'பிடிஎஃப் பக்கங்களைத் தேர்வு செய்து A4-ல் அடுக்குதல்',
    pdfSubtitle:
      'தேவையான பக்கங்களை மட்டும் டிக் செய்யவும் அல்லது பக்க எண்களை உள்ளிடவும். 1, 2 அல்லது 4 பக்கங்களை ஒரே A4 தாளில் அடுக்கலாம்.',
    uploadPdfPrompt: 'PDF கோப்பைத் தேர்ந்தெடுக்கவும் அல்லது இங்கே இழுத்துப் போடவும்',
    uploadPdfHint: 'அனைத்து பக்கங்களும் பிரவுசரில் பாதுகாப்பாகத் திறக்கும்',
    pageRangeLabel: 'பக்க எண்கள் (எ.கா: 1-3, 5, 8)',
    pageRangePlaceholder: '1-3, 5',
    selectAll: 'அனைத்தும்',
    selectOdd: 'ஒற்றை (Odd)',
    selectEven: 'இரட்டை (Even)',
    selectNone: 'நீக்கு',
    pagesPerA4Label: 'ஒரு தாளில் பக்கங்கள்',
    page1PerA4: '1 பக்கம் / தாள்',
    page2PerA4: '2 பக்கங்கள் / தாள்',
    page4PerA4: '4 பக்கங்கள் / தாள்',
    printToneLabel: 'பிரிண்ட் வண்ணம் / தெளிவு',
    toneOriginal: 'அசல் நிறம்',
    toneAutoColor: 'ஆட்டோ கரெக்ஷன்',
    toneBw: 'ஜெராக்ஸ் B&W',
    toneEnhanced: 'தெளிவான Scan',
    trimEdgeLabel: 'கருப்பு ஓரங்களை நீக்கு (Edge Trim)',
    borderToggle: 'பக்கங்களுக்கு மெல்லிய கோடு',
    selectedPagesCount: 'தேர்வு செய்யப்பட்ட பக்கங்கள்',
    excelTitle: 'எக்ஸ்சேல் ஷீட் தானியங்கி A4 பொருத்தம்',
    excelSubtitle:
      'அதிக நெடுவரிசைகள் (Columns) கொண்ட எக்ஸ்சேல் கோப்புகள் ஓரங்கள் வெட்டப்படாமல் தானாகவே A4 அளவுக்குச் சுருங்கிப் பொருந்தும்.',
    uploadExcelPrompt: 'Excel (.xlsx, .xls) அல்லது CSV கோப்பைப் பதிவேற்றவும்',
    uploadExcelHint: 'நெடுவரிசைகள் அனைத்தும் ஒரே A4 அகலத்தில் தானாகப் பொருந்தும்',
    chooseSheetLabel: 'ஷீட் தேர்வு (Sheet Tab)',
    orientationLabel: 'A4 தாள் திசை (Orientation)',
    orientAuto: 'தானியங்கி (Auto)',
    orientPortrait: 'நெடுவாட்டு (Portrait)',
    orientLandscape: 'பக்கவாட்டு (Landscape)',
    fitColumnsLabel: 'அனைத்து Columns ஒரே A4 அகலத்தில் பொருத்து',
    fitEntireSheetLabel: 'முழு ஷீட்டையும் ஒரே A4 பக்கத்தில் பொருத்து',
    fillFullPageLabel: 'சிறிய ஷீட்டை முழு A4 பக்கத்திற்கு பெரிதாக்கு (Auto-Fill)',
    repeatHeaderLabel: 'ஒவ்வொரு பக்கத்திலும் தலைப்பு வரி (Header) காட்டு',
    gridlinesLabel: 'அனைத்து கட்டக் கோடுகள் (கூடுதல் Gridlines)',
    fontScaleLabel: 'எழுத்து அளவு (Text Scale)',
    rowsColsSummary: 'வரிசைகள் & நெடுவரிசைகள்',
    photosTitle: 'பல புகைப்படங்களை ஒரே A4 தாளில் அடுக்குதல்',
    photosSubtitle:
      'ஆவணப் படங்கள் அல்லது பாஸ்போர்ட் அளவுப் படங்களைப் பதிவேற்றி, தேவையற்ற ஓரங்களை கிராப் செய்து ஒரே A4 தாளில் அடுக்கவும்.',
    uploadPhotosPrompt: 'புகைப்படங்களைத் தேர்ந்தெடுக்கவும் (ஒன்று அல்லது பல)',
    uploadPhotosHint: 'JPG, PNG, WEBP — பின்னணி தானாக கிராப் செய்யப்படும்',
    addMorePhotos: '+ மேலும் படம் சேர்',
    photoLayoutLabel: 'தாளில் படங்களின் அமைப்பு & அளவு',
    layout1Up: '1 படம் (முழு தாள்)',
    layout2Up: '2 படங்கள் / தாள்',
    layout4Up: '4 படங்கள் (2×2)',
    layout6Up: '6 படங்கள் (2×3)',
    layout8Up: '8 படங்கள் (2×4)',
    layoutPassport: 'பாஸ்போர்ட் அளவு (35×45 mm)',
    autoCroppedText: 'தானாக கிராப் செய்யப்பட்டது',
    fitModeLabel: 'படம் பொருந்தும் விதம்',
    fitContain: 'முழுப் படம் காட்டு (Fit)',
    fitCover: 'கட்டம் நிரப்பு (Fill)',
    copiesShort: 'நகல்',
    cropModalTitle: 'சிறிய கிராப் பிரிவியூ & ஓரம் நீக்கி',
    cropModalHint: 'மூலைப் புள்ளிகளை இழுத்து தேவையற்ற ஓரங்களை நீக்கவும்',
    crop4CornerHint: 'வளைந்த கார்டின் 4 மூலைகளிலும் புள்ளிகளை வைத்தால் தானாக நேராகும்',
    cropModeRect: 'சதுர கிராப்',
    cropMode4Corner: '4 மூலை நேராக்கல்',
    cropRatioLabel: 'கிராப் அளவு விகிதம்',
    ratioFree: 'இஷ்டம் போல்',
    ratioIdCard: 'ஐடி கார்டு',
    ratioPassport: 'பாஸ்போர்ட்',
    ratioA4: 'A4 அளவு',
    cropAutoDetect: 'தானாக ஓரங்களைக் கண்டறி',
    cropReset: 'மீட்டமை',
    cropTiltLabel: 'நேராக்கு (Tilt)',
    cropBrightnessLabel: 'வெளிச்சம்',
    cropContrastLabel: 'தெளிவு (Contrast)',
    cropApply: 'மாற்றத்தைச் சேமி',
    cropCancel: 'ரத்து செய்',
    liveCroppedResult: 'கிராப் செய்த பின் தோற்றம்',
    previewTitle: 'பிரிண்ட் தாள் பிரிவியூ',
    noPreviewTitle: 'பிரிவியூ இங்கே தோன்றும்',
    noPreviewDesc: 'இடதுபுறத்தில் கோப்பைப் பதிவேற்றவும் அல்லது "மாதிரி கோப்பைச் சோதி" பொத்தானை அழுத்தவும்.',
    buildingPreview: 'தாள் தயாராகிறது...',
    downloadA4Pdf: 'PDF பதிவிறக்கு',
    printNow: 'பிரிண்ட் & பிரிண்டர்கள்',
    pageOf: 'பக்கம்',
    zoomFit: 'முழு தாள்',
    zoomLarge: 'பெரிதாக்கு',
    pdfFastModeTitle: 'PDF பிரிண்ட் தயார் (வேக முறை)',
    pdfFastModeDesc: 'வேகமாக வேலை செய்ய PDF பிரிவியூ நீக்கப்பட்டுள்ளது. "பிரிண்ட்" அல்லது "PDF பதிவிறக்கு" அழுத்தும்போது முழுத் தெளிவுடன் தாள்கள் நேரடியாகத் தயாராகும்.',
    pdfFastModeEmptyDesc: 'இடதுபுறத்தில் PDF கோப்பைப் பதிவேற்றவும். வேகமாகச் செயல்பட PDF பிரிவியூ தவிர்க்கப்பட்டுள்ளது.',
    pdfSummaryFilesLabel: 'PDF கோப்புகள்',
    pdfSummarySelectedPagesLabel: 'தேர்ந்தெடுத்த பக்கங்கள்',
    pdfSummaryEstSheetsLabel: 'தாள்கள் (மதிப்பீடு)',
    simplePrintTitle: 'பிரிண்ட் உறுதி செய்',
    simplePrintSubtitle: 'கலர் / B&W, காப்பீஸ் & தொகையைச் சரிபார்க்கவும் — Windows விண்டோவில் Copies 1 என வைக்கவும்',
    openPrintWindowBtn: 'பிரிண்ட் (Windows)',
    printQuickPaperHint: 'தாள்',
    paymentConfirmTitle: 'பணம் வாங்கிட்டீங்களா?',
    paymentConfirmSubtitle: 'பிரிண்ட் முடிந்தது! தொகையைச் சரிபார்த்து OK அழுத்தினால் இன்றைய வருமானத்தில் சேரும்.',
    paymentReceivedCheck: 'பணம் வாங்கிட்டேன் — வருமானத்தில் சேர்',
    paymentFinalAmountLabel: 'இறுதி தொகை (₹)',
    paymentOkBtn: 'ஓகே (சேர்)',
    paymentSkipBtn: 'தவிர்',
    printCenterTitle: 'பிரிண்டர் & பிரிண்ட் செட்டிங்ஸ்',
    printCenterSubtitle: 'உங்கள் கணினி/மொபைலில் இணைக்கப்பட்ட அனைத்து பிரிண்டர்களுக்கும் அனுப்பவும்',
    selectPrinterLabel: 'பிரிண்டர் / சாதனம் தேர்வு',
    systemPrintersName: 'அனைத்து System / Wi-Fi / LAN பிரிண்டர்கள்',
    systemPrintersDesc: 'HP, Canon, Epson, Xerox, Konica, Brother — கணினியில் உள்ள எல்லா பிரிண்டர்களும்',
    scanUsbBtn: 'USB பிரிண்டர் தேடு',
    usbUnsupportedMsg: 'நேரடி USB தேடல் இந்த பிரவுசரில்/ஃப்ரேமில் அனுமதிக்கப்படவில்லை. கீழே உள்ள "பிரிண்ட்" பொத்தான் மூலம் கணினியின் எல்லா USB/Wi-Fi பிரிண்டர்களையும் தேர்வு செய்யலாம்.',
    addPrinterProfileBtn: '+ கடை பிரிண்டர் சேர்',
    printerNamePlaceholder: 'பிரிண்டர் பெயர் (எ.கா: Canon A3 Xerox)',
    savePrinterBtn: 'சேமி',
    copiesCountLabel: 'நகல்கள் (Copies)',
    colorModeLabel: 'வண்ணம் (Color Mode)',
    colorFull: 'கலர் (Full Color)',
    colorBw: 'கருப்பு வெள்ளை (B&W)',
    pageRangePrintLabel: 'பக்கங்கள் (Pages)',
    allPagesLabel: 'அனைத்தும்',
    oddPagesLabel: 'ஒற்றை பக்கங்கள்',
    evenPagesLabel: 'இரட்டை பக்கங்கள்',
    customPagesLabel: 'குறிப்பிட்ட பக்கங்கள்',
    marginModeLabel: 'பிரிண்ட் அளவு / ஓரம்',
    marginActualSize: '100% சரியான அளவு (ID கார்டு)',
    marginSafeFit: '5mm பாதுகாப்பான ஓரம் (Safe Fit)',
    openSystemPrintBtn: 'பிரிண்டர் பட்டியலைத் திறந்து பிரிண்ட் செய்',
    downloadPrintPdfBtn: 'இதே செட்டிங்ஸில் PDF பதிவிறக்கு',
    printerSystemHint: 'Chrome-ல் பிரிண்ட் விண்டோ திறந்ததும் "Destination → See more..." அழுத்தினால் (அல்லது கீழே உள்ள "Print using system dialog / Ctrl + Shift + P" அழுத்தினால்) கணினியில் இணைக்கப்பட்ட எல்லா USB, Wi-Fi மற்றும் நெட்வொர்க் பிரிண்டர்களும் தெரியும்.',
    refreshPrintersBtn: 'புதுப்பி',
    loadingPrintersLabel: 'கணினி & நெட்வொர்க் பிரிண்டர்களைத் தேடுகிறது...',
    windowsPrintersFoundLabel: 'Windows பிரிண்டர்கள் (USB + Network/Wi-Fi)',
    networkPrinterBadge: 'Network / Wi-Fi',
    localPrinterBadge: 'USB / Local',
    defaultPrinterBadge: 'Default',
    offlinePrinterBadge: 'Offline',
    directSilentPrintLabel: 'நேரடியாக பிரிண்ட் செய் (Windows பாப்-அப் இல்லாமல்)',
    v11PrinterFallbackHint: 'பழைய .exe பதிப்பில் உள்ளதால் பிரிண்ட் அழுத்தியதும் Windows விண்டோவில் தேர்ந்தெடுத்த நெட்வொர்க் பிரிண்டரைத் தேர்வு செய்யவும். புதிய .exe v1.3.0 போட்டால் நேரடியாக பிரிண்ட் ஆகும்.',
    v13UpdateHint: 'அனைத்து நெட்வொர்க் & Wi-Fi பிரிண்டர்களும் தெரிய புதிய .exe v1.3.0-க்கு அப்டேட் செய்யவும்.',
    systemPrintDialogBtn: 'Windows பிரிண்ட் விண்டோ',
    noPrintersFoundHint: 'பிரிண்டர் தெரியவில்லை என்றால் "புதுப்பி" அல்லது கீழே உள்ள "Windows பிரிண்ட் விண்டோ" அழுத்தவும்.',
    autoClearAfterPrintLabel: 'பிரிண்ட் முடிந்தவுடன் அப்லோட் செய்த கோப்புகளைத் தானாக நீக்கு (One-time use)',
    privacyOneTimeNote: 'பாதுகாப்பு: பதிவேற்றும் போட்டோக்கள் & கோப்புகள் சர்வரில் சேமிக்கப்படாது — ஒன்-டைம் பயன்பாடு மட்டுமே.',
    guideTitle: 'பயன்படுத்தும் எளிய வழிமுறைகள் (Customer & Shop Guide)',
    guideClose: 'மூடு',
    guideSection1Title: '1. ஆதார் / ஐடி கார்டு (Front & Back)',
    guideSection1Points: [
      'வாடிக்கையாளர் போனில் எடுத்த Front மற்றும் Back படங்களை தனித்தனியாகப் பதிவேற்றவும் (e-Aadhaar PDF-ம் ஏற்கப்படும்).',
      'படத்தின் பின்னணி (மேசை/தரை) இருந்தால் "தானியங்கி ஓரம் நீக்கு" அல்லது "கிராப் பிரிவியூ" அழுத்தி மூலைகளைச் சரியாக வெட்டவும்.',
      'மங்கலான படத்திற்கு "ஜெராக்ஸ் B&W" அல்லது "தெளிவான Scan" தேர்வு செய்தால் பிரிண்ட் பளிச்சென்று வரும்.',
    ],
    guideSection2Title: '2. PDF பக்கத் தேர்வு & எக்ஸ்சேல் A4',
    guideSection2Points: [
      'பெரிய PDF-ல் தேவையான பக்க எண்களை மட்டும் (உதா: 1-3, 7) உள்ளிட்டு பிரிண்ட் செய்யலாம்.',
      'Excel கோப்புகளில் பல Columns இருந்தால் "தானியங்கி" திசையைத் தேர்வு செய்யவும் — 1 பக்க அகலத்தில் தானாகப் பொருந்தும்.',
    ],
    guideSection3Title: '3. பல புகைப்படங்கள் & பாஸ்போர்ட் சைஸ்',
    guideSection3Points: [
      '2, 4, 6, 8 படங்களை ஒரே A4 தாளில் அடுக்கலாம் அல்லது 35×45 mm பாஸ்போர்ட் அளவில் Cut Marks-உடன் எடுக்கலாம்.',
    ],
    guidePrinterTipTitle: 'பிரிண்டர் செட்டிங் குறிப்பு',
    guidePrinterTipBody:
      'பிரிண்ட் கொடுக்கும்போது Printer Dialog-ல் Scale = "Actual Size (100%)" அல்லது "Fit to Printable Area" வைத்துப் பிரிண்ட் செய்தால் ஐடி கார்டு 85.6 × 54 mm துல்லியமாக வரும்.',
    authSignInTitle: 'ஜெராக்ஸ் & பிரிண்ட் கடை லாகின்',
    authSignInSubtitle: 'புதிய கடைகளுக்கு 3 நாட்கள் முழு இலவச ட்ரையல் (Free Trial). ஆதார், PDF, எக்ஸ்சேல் மற்றும் போட்டோ A4/A3 அலைன்மென்ட் உடனே பயன்படுத்தலாம்.',
    authGoogleBtn: 'Google கணக்கு மூலம் தொடங்கு',
    authTrialBadge: '3 நாள் இலவச ட்ரையல் (Free Trial)',
    authOneTimeFeature: 'ஒன்-டைம் பயன்பாடு: வாடிக்கையாளர் கோப்புகள் சர்வரில் சேமிக்கப்படாது.',
    authTrialLeft: 'ட்ரையல் மீதம்',
    authActiveUntil: 'செயலில் உள்ளது',
    authTrialExpiredTitle: 'உங்கள் 3 நாள் இலவச ட்ரையல் முடிந்துவிட்டது',
    authTrialExpiredSubtitle: 'தொடர்ந்து பயன்படுத்த கீழே உள்ள Manual Subscription கோரிக்கையை அனுப்பவும் அல்லது Admin வழங்கிய Activation Code-ஐ உள்ளிடவும்.',
    authSuspendedTitle: 'கணக்கு தற்காலிகமாக நிறுத்தப்பட்டுள்ளது',
    authSuspendedSubtitle: 'உங்கள் சந்தாவைப் புதுப்பிக்க Admin-ஐத் தொடர்பு கொள்ளவும்.',
    authUpgradeBtn: 'சந்தா / குறியீடு',
    authSignOutBtn: 'வெளியேறு',
    authAdminBtn: 'Admin Panel',
    authBackToStudioBtn: 'பிரிண்ட் ஸ்டுடியோ',
    authSessionReplacedNotice:
      'இதே மெயில் ஐடி மூலம் வேறொரு கணினி அல்லது பிரவுசரில் லாகின் செய்யப்பட்டுள்ளது. ஒரே நேரத்தில் ஒரு கணினியில் மட்டுமே பயன்படுத்த முடியும் என்பதால் இந்தச் சாதனம் லாக் அவுட் செய்யப்பட்டது.',
    onboardTitle: 'உங்கள் கடை விவரங்களை உள்ளிடவும்',
    onboardSubtitle:
      '3 நாள் இலவச ட்ரையலைத் தொடங்க உங்கள் பெயர், கடை பெயர், மொபைல் எண் மற்றும் முகவரியை ஒருமுறை சேமிக்கவும்.',
    onboardOwnerNameLabel: 'உங்கள் பெயர் (Full Name)',
    onboardOwnerNamePlaceholder: 'எ.கா: ராஜேஷ் குமார்',
    onboardShopNameLabel: 'கடை பெயர் (Shop Name)',
    onboardShopNamePlaceholder: 'எ.கா: ஸ்ரீ முருகன் ஜெராக்ஸ் & பிரிண்ட்',
    onboardPhoneLabel: 'மொபைல் / WhatsApp எண்',
    onboardPhonePlaceholder: 'எ.கா: 9876543210',
    onboardAddressLabel: 'கடை முகவரி (Shop Address)',
    onboardAddressPlaceholder: 'தெரு பெயர், ஊர், மாவட்டம் & பின்கோடு',
    onboardSaveContinueBtn: 'விவரங்களைச் சேமித்து தொடங்கு',
    onboardErrorRequired: 'பெயர், கடை பெயர், சரியான மொபைல் எண் மற்றும் முகவரி அனைத்தையும் உள்ளிடவும்.',
    subModalTitle: 'சந்தா புதுப்பிப்பு (UPI QR & WhatsApp)',
    subOwnerNameLabel: 'உரிமையாளர் பெயர்',
    subShopNameLabel: 'கடை பெயர் (Shop Name)',
    subPhoneLabel: 'WhatsApp / போன் எண்',
    subAddressLabel: 'கடை முகவரி',
    subSelectPlanLabel: 'திட்டத்தைத் தேர்வு செய்',
    subPlanMonthly: 'மாதாந்திரம் · 30 நாட்கள்',
    subPlanQuarterly: '3 மாதங்கள் · 90 நாட்கள்',
    subPlanYearly: 'வருடாந்திரம் · 365 நாட்கள்',
    subPaymentNoteLabel: 'கூடுதல் குறிப்பு (விருப்பம்)',
    subPaymentNotePlaceholder: 'எ.கா: Extra PC / மாற்றம் தேவை',
    subSubmitRequestBtn: 'சந்தா கோரிக்கையை அனுப்பு',
    subRequestSentSuccess: 'உங்கள் கோரிக்கை Admin-க்கு அனுப்பப்பட்டது. சரிபார்த்தவுடன் உங்கள் கணக்கு Active ஆகும்.',
    subRecentRequestsLabel: 'உங்கள் சமீபத்திய கோரிக்கைகள்',
    subSaveProfileBtn: 'கடை விபரம் சேமி',
    subProfileSaved: 'கடை விபரம் சேமிக்கப்பட்டது.',
    subPcCountLabel: 'எத்தனை சிஸ்டம் (PCs)?',
    subTotalLabel: 'செலுத்த வேண்டிய மொத்தத் தொகை',
    subUpiScanTitle: 'GPay / PhonePe / Paytm மூலம் ஸ்கேன் செய்து செலுத்தவும்',
    subUpiScanHint: 'சரியான தொகையுடன் QR Code உருவாகியுள்ளது — இந்த QR உங்கள் பிரவுசரிலேயே பாதுகாப்பாக உருவாக்கப்படுகிறது.',
    subUpiVerifyHint: 'UPI PIN போடும் முன் சரியான கடை/பெயர் காட்டுகிறதா என சரிபார்க்கவும். Admin உறுதி செய்த பிறகே கணக்கு Active ஆகும்.',
    subUpiCopyBtn: 'UPI Copy',
    subUpiCopiedBtn: 'Copied ✓',
    subUtrLabel: '12-இலக்க UTR / Transaction ID',
    subUtrPlaceholder: 'எ.கா: 412345678901',
    subUtrHelper: 'பணம் அனுப்பிய பிறகு GPay/PhonePe-ல் தெரியும் 12-இலக்க UTR எண்ணை உள்ளிடவும்.',
    subWhatsappScreenshotBtn: 'WhatsApp-ல் Screenshot அனுப்பு',
    subNoUpiConfigured: 'Admin இன்னும் UPI ID-ஐ அமைக்கவில்லை. கீழே உள்ள எண்ணில் தொடர்பு கொள்ளவும்.',
    subAlertBoxTitle: 'கோரிக்கை அனுப்பப்பட்டது! உடனே Approve பெற WhatsApp Alert அனுப்புங்கள்',
    subAlertBoxDesc: 'கீழே உள்ள பட்டனைத் தட்டினால் உங்கள் எல்லா விவரமும் & Admin Approve Link-உம் WhatsApp-ல் தானாகத் தயாராக இருக்கும் — Send மட்டும் தட்டுங்கள்.',
    subAlertWhatsappBtn: 'இப்போதே Admin WhatsApp-ல் Alert அனுப்பு →',
    subAlertDismissBtn: 'மூடு',
    adminInvalidUpiError: 'சரியான UPI ID-ஐ உள்ளிடவும் (எ.கா: yourshop@okaxis). இடைவெளி அல்லது சிறப்பு எழுத்துக்கள் கூடாது.',
    batchExportBtn: 'Batch ZIP',
    batchModalTitle: 'அனைத்து பிரிவு தாள்களையும் ஒரே ZIP கோப்பாகப் பதிவிறக்கு',
    batchModalSubtitle:
      'செயலில் உள்ள ID கார்டு, PDF, எக்ஸ்சேல் மற்றும் புகைப்படத் தாள்கள் அனைத்தையும் ஒரே ZIP கோப்பில் சேமிக்கவும்.',
    batchSelectModesLabel: 'சேர்க்க வேண்டிய பிரிவுகள்',
    batchContentLabel: 'ZIP கோப்பில் உள்ளடக்கம்',
    batchOptBoth: 'PDF + தனித்தனி JPG பக்கங்கள்',
    batchOptPdfOnly: 'பிரிவு வாரியான PDF கோப்புகள் மட்டும்',
    batchOptImagesOnly: 'பக்க வாரியான JPG படங்கள் மட்டும்',
    batchGeneratingBtn: 'ZIP தயாராகிறது...',
    batchDownloadBtn: 'ZIP கோப்பைப் பதிவிறக்கு',
    batchNoActiveModes: 'குறைந்தது ஒரு பிரிவில் கோப்பைப் பதிவேற்றவும்.',
    adminTitle: 'Admin Control Center',
    adminSubtitle: 'வாடிக்கையாளர் கடைகள், 3 நாள் ட்ரையல் மற்றும் UPI சந்தா கோரிக்கை மேலாண்மை',
    adminRefreshBtn: 'புதுப்பி',
    adminStatShops: 'மொத்த கடைகள்',
    adminStatActive: 'Active சந்தா',
    adminStatTrial: '3 நாள் ட்ரையல்',
    adminStatPending: 'நிலுவைக் கோரிக்கை',
    adminTabRequests: 'சந்தா கோரிக்கைகள்',
    adminTabShops: 'கடைகள் பட்டியல்',
    adminTabSettings: 'விலை & தொடர்பு',
    adminApprove30: '30 நாள் Active',
    adminApprove90: '90 நாள் Active',
    adminApprove365: '1 வருடம் Active',
    adminRejectBtn: 'நிராகரி',
    adminCopyBtn: 'நகலெடு',
    adminCopiedBtn: 'நகலானது',
    adminSaveConfigBtn: 'அமைப்புகளைச் சேமி',
    adminConfigSaved: 'சந்தா அமைப்புகள் சேமிக்கப்பட்டன.',
    deskQrBtn: 'கடை QR / Customer Inbox',
    deskPosterTitle: 'QR Scan செய்து உங்கள் ஃபைல்களை நேரடியாக பிரிண்ட் கடைக்கு அனுப்புங்கள்',
    deskPosterSubtitle: 'WhatsApp தேவையில்லை! பின் (PIN) அல்லது லாகின் தேவையில்லை!',
    deskScanStepsTitle: 'எப்படி அனுப்புவது?',
    deskStep1: '1. போனில் இந்த QR Code-ஐ Scan செய்யவும்',
    deskStep2: '2. உங்கள் பெயரை மட்டும் உள்ளிட்டு போட்டோ / PDF / Excel-ஐ தேர்வு செய்யவும்',
    deskStep3: '3. "Send to Shop" அழுத்தவும் — உடனே கடை கணினியில் வந்துவிடும்!',
    printQrPosterBtn: 'A4 Counter QR Poster பிரிண்ட் எடு',
    copyQrLinkBtn: 'QR லிங்க் நகலெடு',
    openSendTestBtn: 'Customer பக்கம் சோதி',
    liveInboxTitle: 'நேரடி வாடிக்கையாளர் Inbox (QR)',
    liveInboxConnected: 'நேரடி இணைப்பு தயார்',
    liveInboxConnecting: 'இணைக்கிறது...',
    liveInboxEmpty: 'வாடிக்கையாளர் உங்கள் கடை QR-ஐ Scan செய்து ஃபைல் அனுப்பினால் இங்கே உடனே தோன்றும்.',
    openInStudioBtn: 'திற (Open)',
    dismissJobBtn: 'நீக்கு',
    clearInboxBtn: 'அனைத்தும் நீக்கு',
    customerSendTitle: 'பிரிண்ட் செய்ய ஃபைல் அனுப்புங்கள்',
    customerSendSubtitle: 'உங்கள் பெயரை மட்டும் உள்ளிட்டு போட்டோ, ஆதார், PDF அல்லது Excel கோப்பை அனுப்புங்கள்.',
    customerNameLabel: 'உங்கள் பெயர் (Name)',
    customerNamePlaceholder: 'எ.கா: அருண் / Arun',
    customerPrintTypeLabel: 'பிரிண்ட் வகை',
    customerCopiesLabel: 'நகல்கள் (Copies)',
    customerPickFilesBtn: 'போட்டோ / ஆதார் / PDF / Excel தேர்வு செய்',
    customerPickFilesHint: 'அதிகபட்சம் 15 கோப்புகள் (பல PDF, போட்டோ, ஆதார், Excel)',
    customerSendBtn: 'கடைக்கு அனுப்பு (Send to Shop)',
    customerSendingBtn: 'அனுப்புகிறது...',
    customerSentSuccessTitle: 'கோப்புகள் கடைக்கு அனுப்பப்பட்டுவிட்டன!',
    customerSentSuccessDesc: 'உங்கள் கோப்புகள் கடை கணினியில் நேரடியாக வந்துவிட்டன. கவுண்டரில் உங்கள் பெயரைக் கூறுங்கள்.',
    customerSendMoreBtn: 'மேலும் கோப்பு அனுப்ப',
    customerPrivacyNote: 'ஒன்-டைம் டிரான்ஸ்ஃபர்: கடைக்காரர் கோப்பைத் திறந்த உடனே அல்லது 10 நிமிடத்தில் சர்வரில் இருந்து தானாக அழிக்கப்படும்.',
    customerErrorName: 'தயவுசெய்து உங்கள் பெயரை உள்ளிடவும்.',
    customerErrorFiles: 'குறைந்தது ஒரு போட்டோ அல்லது கோப்பைத் தேர்வு செய்யவும்.',
    navPassport: 'பாஸ்போர்ட் / போட்டோ பிரிண்ட்',
    tabPassport: 'போட்டோ & பாஸ்போர்ட் பிரிண்ட்',
    passportTitle: 'பாஸ்போர்ட் & போட்டோ பிரிண்ட் (இந்தியா & வெளிநாடு)',
    passportSubtitle:
      'இந்தியா மற்றும் பிற நாட்டு பாஸ்போர்ட் அளவுகளில் 4×6, 5×7, A4 தாள்களில் எத்தனை போட்டோ வேண்டுமோ தானாக அடுக்கி பிரிண்ட் எடுக்கலாம்.',
    uploadPassportPrompt: 'வாடிக்கையாளர் போட்டோவைத் தேர்ந்தெடுக்கவும்',
    uploadPassportHint: 'JPG, PNG, WEBP — கிராப் & ஆட்டோ கலர் கரெக்ஷன் செய்யலாம்',
    countrySizeLabel: 'நாடு / பாஸ்போர்ட் போட்டோ அளவு',
    sheetSizeLabel: 'ஷீட் அளவு (Photo Paper / Sheet Size)',
    sheetOrientationLabel: 'தாள் திசை',
    quickQuantityLabel: 'மொத்த போட்டோ எண்ணிக்கை (Copies)',
    fillSheetBtn: '1 ஷீட் முழுக்க',
    packSingleSheetLabel: 'எல்லா போட்டோக்களையும் ஒரே ஷீட்டில் பொருத்து (Fit 1 Sheet)',
    customWidthMmLabel: 'அகலம் (mm)',
    customHeightMmLabel: 'உயரம் (mm)',
    gapMmLabel: 'இடைவெளி (Gap)',
    marginMmLabel: 'ஓரம் (Margin)',
    gridCapacitySummary: 'ஷீட் அமைப்பு',
    addMorePdfsBtn: '+ மேலும் PDF சேர்',
    printAllActiveBtn: 'அனைத்தும் பிரிண்ட்',
    directPrintBtn: 'நேரடி பிரிண்ட்',
    openAllBtn: 'அனைத்தும் திற',
    uploadMixedBtn: '+ பல கோப்புகள் (PDF/போட்டோ)',
    pdfPasswordError: 'இந்த PDF-க்கு கடவுச்சொல் (Password) உள்ளது. Unlock செய்த பின் மீண்டும் பதிவேற்றவும்.',
    pdfLoadError: 'PDF கோப்பைப் படிக்க முடியவில்லை. கோப்பு சரியாக உள்ளதா எனச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.',
    photoSizeLabel: 'போட்டோ அளவு (Photo Size)',
    photoSizeAutoGrid: 'தானியங்கி கட்டம் (Grid)',
    photoSize35x5: '3.5 × 5" (89×127mm)',
    photoSize4x6: '4 × 6" (102×152mm)',
    photoSize5x7: '5 × 7" (127×178mm)',
    photoSizePassport: 'பாஸ்போர்ட் (35×45mm)',
    photoSizeCustom: 'விருப்ப அளவு (mm)',
    allottedSectionsLabel: 'தயார் நிலையில் உள்ள பிரிவுகள் (ஒவ்வொன்றாகப் பிரிண்ட் செய்யவும்)',
    nextSectionBtn: 'அடுத்த பிரிவு →',
    printedBadge: 'பிரிண்ட் ஆனது',
    clearSectionOnlyLabel: 'பிரிண்ட் முடிந்ததும் இந்தப் பிரிவு கோப்புகளை மட்டும் நீக்கு (மற்ற பிரிவுகள் பாதுகாப்பாக இருக்கும்)',
    moveToIdCardBtn: 'ஐடி கார்டு (Front + Back)-க்கு மாற்று',
    moveToPhotosBtn: 'மல்டி போட்டோவுக்கு மாற்று',
    mergeIdCardIntoPhotosBtn: 'ID கார்டில் உள்ளதையும் சேர்',
    ratesEarningsBtn: 'விலை & வருமானம்',
    todayEarningsLabel: 'இன்றைய வருமானம்',
    monthEarningsLabel: 'மாதாந்திர வருமானம்',
    earningsReportTab: 'டெய்லி & மந்த்லி ரிப்போர்ட்',
    printRatesTab: 'பிரிண்ட் விலை நிர்ணயம் (Rates)',
    ratesSetupTitle: 'கடை பிரிண்ட் விலை பட்டியல் (₹)',
    ratesSetupSubtitle: 'ஒருமுறை விலைகளை நிர்ணயித்து OK செய்தால், வாடிக்கையாளர் அனுப்பும் ஃபைல்களுக்கு தானாகத் தொகை கணக்கிடப்படும்.',
    rateIdCardColor: 'ID கார்டு கலர் (₹ / Set)',
    rateIdCardBw: 'ID கார்டு B&W (₹ / Set)',
    rateColorPage: 'கலர் ஃப்ரண்ட் / ஒரு பக்கம் (₹ / Page)',
    rateColorDoublePage: 'கலர் ஃப்ரண்ட் & பேக் / Double-Side (₹ / Sheet)',
    rateBwPage: 'B&W பிரிண்ட் ஒரு பக்கம் (₹ / Page)',
    rateBwDoublePage: 'B&W டபுள் சைடு / Front & Back (₹ / Sheet)',
    ratePassportSheet: 'பாஸ்போர்ட் போட்டோ ஷீட் (₹)',
    ratePhotoSheet: 'மல்டி போட்டோ ஷீட் (₹)',
    saveRatesOkBtn: 'விலைகளைச் சேமி (OK)',
    ratesSavedMsg: 'பிரிண்ட் விலைகள் சேமிக்கப்பட்டன.',
    billAmountLabel: 'வாடிக்கையாளர் பில் தொகை (₹)',
    recordEarningsToggle: 'பிரிண்ட் ஆனதும் இந்தத் தொகையைக் கடை வருமானத்தில் சேர் (OK)',
    saveBillOnlyBtn: 'பில் சேமி (OK)',
    billSavedToast: 'கடை வருமானக் கணக்கில் சேர்க்கப்பட்டது',
    dailyBreakdownTitle: 'தினசரி வருமான விபரம்',
    recentBillsTitle: 'சமீபத்திய பில்கள்',
    addManualBillBtn: '+ நேரடி பில் சேர்',
    selectMonthLabel: 'மாதம் தேர்வு',
    noEarningsYet: 'இந்த மாதத்தில் இன்னும் வருமானப் பதிவுகள் இல்லை.',
    adminTabEarnings: 'கடை வருமானம் (Reports)',
    adminTotalTodayRevenue: 'இன்றைய மொத்த வருமானம்',
    adminTotalMonthRevenue: 'இந்த மாத மொத்த வருமானம்',
    jobsCountLabel: 'பில்கள்',
    customerPickPhotoBtn: 'போட்டோ / ID கார்டு',
    customerPickDocBtn: 'PDF / Excel ஃபைல்',
    customerTakePhotoBtn: 'நேரா கேமரா எடு',
    customerWhatsappGuideTitle: 'WhatsApp ஃபைல் எங்கே இருக்கும்?',
    customerWhatsappGuideStep1: 'WhatsApp-ல் அந்த PDF / Photo-வை 1 தடவை Open (அல்லது Save) செய்யவும்.',
    customerWhatsappGuideStep2: 'பிறகு மேலே "PDF / Excel" அழுத்தி Recent / Downloads-ல் பார்த்தால் முதலில் இருக்கும்!',
    customerWhatsappFallbackLabel: 'ஃபைல் தேட முடியலையா?',
    customerWhatsappFallbackBtn: 'WhatsApp-ல் கடைக்கு அனுப்பு',
    deskWhatsappFallbackLabel: 'கஸ்டமர் Fallback WhatsApp எண் (QR-ல் தெரியும்)',
    deskWhatsappFallbackHint: 'ஃபைல் தேட முடியாத கஸ்டமர்கள் நேரடியாக இந்த WhatsApp எண்ணுக்கு அனுப்பலாம்.',
    watchDownloadsBtn: 'Watch Downloads',
    watchDownloadsWatching: 'கண்காணிப்பு',
    watchDownloadsResume: 'மீண்டும் தொடங்கு',
    watchDownloadsStop: 'நிறுத்து',
    watchIframeHint:
      'Preview iframe உள்ளே Chrome பாதுகாப்பு காரணத்தால் folder watch இயங்காது. தனி Chrome Tab-ல் (Shared URL) திறந்து Watch Downloads பயன்படுத்தவும் — Ctrl+V Paste மற்றும் Drag & Drop இங்கேயே வேலை செய்யும்!',
    watchUnsupportedHint:
      'Watch Downloads வசதி டெஸ்க்டாப் Chrome / Edge-ல் மட்டுமே இயங்கும். இங்கே Ctrl+V Paste அல்லது Drag & Drop பயன்படுத்தலாம்.',
    watchPickError: 'Downloads ஃபோல்டரைத் தேர்ந்தெடுக்க முடியவில்லை. Read permission கொடுத்து மீண்டும் முயற்சிக்கவும்.',
    watchImportedLabel: 'Downloads-லிருந்து தானாக வந்தது',
    pasteHintBar:
      'குறிப்பு: WhatsApp Web-ல் படத்தை Copy செய்து இங்கே Ctrl+V அழுத்தவும், அல்லது ஃபைலை இழுத்துப் போடவும் / Watch Downloads ஆன் செய்யவும்.',
    pasteImportedLabel: 'Ctrl+V Paste மூலம் வந்தது',
    dropOverlayTitle: 'PDF, Photo, Aadhaar அல்லது Excel ஃபைலை இங்கே போடவும்',
    dropOverlaySubtitle: 'தானாகவே ID Card, PDF, Excel அல்லது Photo பகுதிக்குப் பிரித்து வைக்கப்படும்',
  },
  en: {
    brand: 'PrintPrep Studio',
    navIdCard: 'ID Card',
    navPdf: 'PDF Pages',
    navExcel: 'Excel Fit',
    navPhotos: 'Photos',
    navGuide: 'Guide',
    headerDownloadPdf: 'Download PDF',
    heroTitle: 'Auto A4 & A3 Alignment & Crop Studio for Print Shops',
    heroSubtitle:
      'Upload Aadhaar Front/Back cards, multi-page PDFs, wide Excel sheets, or customer photos—auto-crop borders, run 1-click Auto Color/Brightness/Contrast fix, and print to A4 or A3.',
    step1Title: '1. Upload Customer Files',
    step1Desc: 'Drop photos, PDFs, or Excel spreadsheets on the left.',
    step2Title: '2. Auto-Crop & Auto Color Fix',
    step2Desc: 'Trim unwanted borders and auto-correct color, brightness & contrast.',
    step3Title: '3. Export PDF or Print to Any Device',
    step3Desc: 'Switch A4/A3, verify the live preview, and print to any printer.',
    trySample: 'Load Sample File',
    clearAll: 'Clear All',
    paperSizeLabel: 'Paper Size',
    autoColorFixBtn: 'Auto Fix',
    autoColorFixAllBtn: 'Auto Fix All',
    autoColorOn: 'Auto Color Fixed',
    tabIdCard: 'ID Card (Front + Back)',
    tabPdf: 'PDF Page Selector',
    tabExcel: 'Excel → Sheet Fit',
    tabPhotos: 'Multi-Photo Sheet',
    idTitle: 'Aadhaar / ID Card Front & Back Arranger',
    idSubtitle:
      'Upload Front and Back separately. Both automatically resize to exact ID-1 dimensions (85.6 × 54 mm) and align onto a single A4 sheet.',
    frontSide: 'Front Side',
    backSide: 'Back Side',
    uploadFrontPrompt: 'Upload Front Image or PDF',
    uploadBackPrompt: 'Upload Back Image or PDF',
    uploadHintId: 'Supports JPG, PNG, or e-Aadhaar PDF',
    cropPreviewBtn: 'Crop Preview',
    autoTrimBtn: 'Auto-Trim Edges',
    rotateBtn: 'Rotate 90°',
    replaceBtn: 'Replace',
    removeBtn: 'Remove',
    cardSizeLabel: 'Card Size / Scale on Paper',
    sizeStandard: 'Standard ID-1 (100% · 85.6 × 54 mm)',
    sizeLarge: 'Large Clear (140% · 120 × 76 mm)',
    sizeMax: 'Extra Large Fit (190%)',
    cardScaleLabel: 'Card Scale on Sheet',
    arrangementLabel: 'Sheet Placement',
    arrangeVertical: 'Vertical Stack',
    arrangeHorizontal: 'Side-by-Side',
    copiesLabel: 'Copies per A4 Sheet',
    copies1Set: '1 Set (Front + Back)',
    copies2Sets: '2 Sets (4 Cards)',
    cutMarksLabel: 'Corner Cut Marks',
    labelsToggle: 'Show Front / Back Labels',
    pdfTitle: 'PDF Page Selector & A4 Sheet Builder',
    pdfSubtitle:
      'Pick exact pages visually or type ranges like 1-3, 5. Arrange 1, 2, or 4 pages per A4 sheet with optional edge trim.',
    uploadPdfPrompt: 'Choose a PDF file or drag and drop here',
    uploadPdfHint: 'Processed locally in your browser for speed & privacy',
    pageRangeLabel: 'Page Range (e.g. 1-3, 5, 8)',
    pageRangePlaceholder: '1-3, 5',
    selectAll: 'All',
    selectOdd: 'Odd',
    selectEven: 'Even',
    selectNone: 'Clear',
    pagesPerA4Label: 'Pages per Sheet',
    page1PerA4: '1 Page / Sheet',
    page2PerA4: '2 Pages / Sheet',
    page4PerA4: '4 Pages / Sheet',
    printToneLabel: 'Print Tone & Clarity',
    toneOriginal: 'Original Color',
    toneAutoColor: 'Auto Color Fix',
    toneBw: 'Xerox B&W',
    toneEnhanced: 'Crisp Scan',
    trimEdgeLabel: 'Scanner Border Trim',
    borderToggle: 'Thin Page Border',
    selectedPagesCount: 'Selected Pages',
    excelTitle: 'Excel Sheet Auto-Fit to A4',
    excelSubtitle:
      'Wide Excel tables automatically scale to fit all columns neatly across A4 Portrait or Landscape without cutting off columns.',
    uploadExcelPrompt: 'Upload Excel (.xlsx, .xls) or CSV file',
    uploadExcelHint: 'Automatically paginates rows and fits all columns to A4 width',
    chooseSheetLabel: 'Select Sheet Tab',
    orientationLabel: 'A4 Orientation',
    orientAuto: 'Auto-Detect',
    orientPortrait: 'Portrait',
    orientLandscape: 'Landscape',
    fitColumnsLabel: 'Fit all columns onto 1 A4 page width',
    fitEntireSheetLabel: 'Fit entire sheet onto 1 single A4 page',
    fillFullPageLabel: 'Auto-expand small sheet to fill full A4 page',
    repeatHeaderLabel: 'Repeat header row on every page',
    gridlinesLabel: 'Force extra gridlines on all cells',
    fontScaleLabel: 'Text Scale',
    rowsColsSummary: 'Dimensions',
    photosTitle: 'Multi-Photo A4 Sheet Layout',
    photosSubtitle:
      'Combine one or multiple customer photos or passport photos onto A4 with automatic background cropping and cut guides.',
    uploadPhotosPrompt: 'Select one or multiple photos',
    uploadPhotosHint: 'JPG, PNG, WEBP — background margins auto-cropped',
    addMorePhotos: '+ Add Photos',
    photoLayoutLabel: 'Photos per Sheet & Size',
    layout1Up: '1 Photo (Full)',
    layout2Up: '2 Photos',
    layout4Up: '4 Photos (2×2)',
    layout6Up: '6 Photos (2×3)',
    layout8Up: '8 Photos (2×4)',
    layoutPassport: 'Passport Grid (35×45 mm)',
    autoCroppedText: 'Auto-cropped',
    fitModeLabel: 'Image Framing',
    fitContain: 'Fit Whole Photo',
    fitCover: 'Fill Frame',
    copiesShort: 'copies',
    cropModalTitle: 'Small Crop Preview & Border Trimmer',
    cropModalHint: 'Drag corner handles to remove unwanted edges or background',
    crop4CornerHint: 'Drag the 4 corner dots onto the card corners to straighten tilted photos',
    cropModeRect: 'Box Crop',
    cropMode4Corner: '4-Corner Straighten',
    cropRatioLabel: 'Aspect Ratio',
    ratioFree: 'Free',
    ratioIdCard: 'ID Card',
    ratioPassport: 'Passport',
    ratioA4: 'A4 Sheet',
    cropAutoDetect: 'Auto-Detect Edges',
    cropReset: 'Reset',
    cropTiltLabel: 'Straighten',
    cropBrightnessLabel: 'Brightness',
    cropContrastLabel: 'Contrast',
    cropApply: 'Apply Crop',
    cropCancel: 'Cancel',
    liveCroppedResult: 'Cropped Result Preview',
    previewTitle: 'Live Sheet Preview',
    noPreviewTitle: 'Sheet Preview Appears Here',
    noPreviewDesc: 'Upload a file on the left or click "Load Sample File" to test.',
    buildingPreview: 'Preparing sheets...',
    downloadA4Pdf: 'Download PDF',
    printNow: 'Print & Printers',
    pageOf: 'Page',
    zoomFit: 'Fit Sheet',
    zoomLarge: 'Zoom In',
    pdfFastModeTitle: 'PDF Print Ready (Fast Mode)',
    pdfFastModeDesc: 'Live preview is skipped in PDF mode for faster speed. Full-quality sheets are generated directly when you click Print or Download PDF.',
    pdfFastModeEmptyDesc: 'Upload a PDF on the left. Live preview is skipped in PDF mode for faster speed.',
    pdfSummaryFilesLabel: 'PDF Files',
    pdfSummarySelectedPagesLabel: 'Selected Pages',
    pdfSummaryEstSheetsLabel: 'Est. Sheets',
    simplePrintTitle: 'Confirm Print',
    simplePrintSubtitle: 'Verify Color/B&W, copies & amount — keep Copies at 1 in the Windows print window',
    openPrintWindowBtn: 'Print (Windows)',
    printQuickPaperHint: 'Sheet',
    paymentConfirmTitle: 'Payment Received?',
    paymentConfirmSubtitle: 'Print window closed! Check the final amount and press OK to save it to today’s earnings.',
    paymentReceivedCheck: 'Payment received — add to earnings',
    paymentFinalAmountLabel: 'Final Amount (₹)',
    paymentOkBtn: 'OK (Save)',
    paymentSkipBtn: 'Skip',
    printCenterTitle: 'Printer Devices & Print Settings',
    printCenterSubtitle: 'Configure print settings and send directly to any connected printer',
    selectPrinterLabel: 'Select Printer / Device',
    systemPrintersName: 'All System / Wi-Fi / LAN Printers',
    systemPrintersDesc: 'HP, Canon, Epson, Xerox, Konica, Brother — every installed OS printer',
    scanUsbBtn: 'Scan USB Printers',
    usbUnsupportedMsg: 'Direct browser USB scanning is restricted here. Click "Open Printer List & Print" below to access all installed USB, Wi-Fi, and Network printers.',
    addPrinterProfileBtn: '+ Save Shop Printer',
    printerNamePlaceholder: 'Printer name (e.g. Canon A3 Xerox)',
    savePrinterBtn: 'Save',
    copiesCountLabel: 'Copies',
    colorModeLabel: 'Color Mode',
    colorFull: 'Full Color',
    colorBw: 'Black & White',
    pageRangePrintLabel: 'Pages to Print',
    allPagesLabel: 'All Pages',
    oddPagesLabel: 'Odd Only',
    evenPagesLabel: 'Even Only',
    customPagesLabel: 'Custom Range',
    marginModeLabel: 'Print Scale & Margin',
    marginActualSize: '100% Actual Size (ID Cards)',
    marginSafeFit: '5mm Safe Printer Margin',
    openSystemPrintBtn: 'Open Printer List & Print',
    downloadPrintPdfBtn: 'Download PDF with These Settings',
    printerSystemHint: 'In Chrome, if you only see "Save as PDF", click "Destination → See more..." or press Ctrl + Shift + P (System Print Dialog) to view every connected USB, Wi-Fi, and Network printer on this PC.',
    refreshPrintersBtn: 'Refresh',
    loadingPrintersLabel: 'Scanning USB & Network/Wi-Fi printers...',
    windowsPrintersFoundLabel: 'Windows Printers (USB + Network/Wi-Fi)',
    networkPrinterBadge: 'Network / Wi-Fi',
    localPrinterBadge: 'USB / Local',
    defaultPrinterBadge: 'Default',
    offlinePrinterBadge: 'Offline',
    directSilentPrintLabel: 'Direct print to selected machine (skip popup)',
    v11PrinterFallbackHint: 'On older .exe v1.1.0, pick this printer inside the Windows print popup. Update to .exe v1.3.0 for direct 1-click printing.',
    v13UpdateHint: 'Update to .exe v1.3.0 for full network, shared & Wi-Fi printer detection.',
    systemPrintDialogBtn: 'Windows Print Dialog',
    noPrintersFoundHint: 'If your network printer is missing, click "Refresh" or open "Windows Print Dialog" below.',
    autoClearAfterPrintLabel: 'Auto-clear uploaded files immediately after printing (One-time use)',
    privacyOneTimeNote: 'One-time session only: uploaded photos & files are never saved to any server or storage.',
    guideTitle: 'Quick Customer & Print Shop Guide',
    guideClose: 'Close',
    guideSection1Title: '1. Aadhaar & ID Cards (Front + Back)',
    guideSection1Points: [
      'Upload Front and Back separately as phone photos or e-Aadhaar PDFs.',
      'Click "Auto-Trim Edges" or open "Crop Preview" to remove table/bed margins around the card.',
      'Use "Xerox B&W" or "Crisp Scan" for faint phone photos before printing.',
    ],
    guideSection2Title: '2. PDF Selection & Excel A4 Auto-Fit',
    guideSection2Points: [
      'Pick exact PDF pages visually or type ranges like 1-3, 5, and place 1, 2, or 4 per A4.',
      'Excel sheets auto-select Portrait or Landscape and fit all columns cleanly across A4 width.',
    ],
    guideSection3Title: '3. Multi-Photo & Passport Grid',
    guideSection3Points: [
      'Arrange 2, 4, 6, or 8 photos per A4, or pack 35×45 mm passport photos with cut marks.',
    ],
    guidePrinterTipTitle: 'Printer Scale Tip',
    guidePrinterTipBody:
      'When printing the downloaded A4 PDF, keep Scale at "Actual Size (100%)" in your printer dialog so ID cards measure exactly 85.6 × 54 mm.',
    authSignInTitle: 'Xerox & Print Shop Sign In',
    authSignInSubtitle: 'Start with a 3-day full-access Free Trial. Crop Aadhaar Front/Back cards, pick PDF pages, auto-fit Excel sheets, and print A4/A3 instantly.',
    authGoogleBtn: 'Continue with Google',
    authTrialBadge: '3-Day Free Trial Included',
    authOneTimeFeature: 'One-time processing: customer photos and files are never stored on servers.',
    authTrialLeft: 'Trial left',
    authActiveUntil: 'Active until',
    authTrialExpiredTitle: 'Your 3-Day Free Trial Has Ended',
    authTrialExpiredSubtitle: 'No payment gateway required. Submit a manual renewal request below or enter an Activation Code shared by Admin.',
    authSuspendedTitle: 'Account Suspended',
    authSuspendedSubtitle: 'Please contact your administrator to restore access.',
    authUpgradeBtn: 'Subscribe / Key',
    authSignOutBtn: 'Sign Out',
    authAdminBtn: 'Admin Panel',
    authBackToStudioBtn: 'Back to Print Studio',
    authSessionReplacedNotice:
      'Signed out automatically: this email account was signed in on another computer or browser. Only one active login session is allowed at a time.',
    onboardTitle: 'Complete Your Shop Profile',
    onboardSubtitle:
      'Please enter your name, shop name, mobile number, and full address to activate your 3-day free trial.',
    onboardOwnerNameLabel: 'Your Name',
    onboardOwnerNamePlaceholder: 'e.g. Rajesh Kumar',
    onboardShopNameLabel: 'Shop Name',
    onboardShopNamePlaceholder: 'e.g. Sri Murugan Xerox & Print',
    onboardPhoneLabel: 'Mobile / WhatsApp Number',
    onboardPhonePlaceholder: 'e.g. +91 9876543210',
    onboardAddressLabel: 'Shop Address',
    onboardAddressPlaceholder: 'Door No, Street, Town / City, District & Pincode',
    onboardSaveContinueBtn: 'Save Details & Continue',
    onboardErrorRequired: 'Please fill in your name, shop name, valid mobile number, and shop address.',
    subModalTitle: 'Subscription Renewal (UPI QR & WhatsApp)',
    subOwnerNameLabel: 'Owner Name',
    subShopNameLabel: 'Shop Name',
    subPhoneLabel: 'WhatsApp / Phone Number',
    subAddressLabel: 'Shop Address',
    subSelectPlanLabel: 'Choose Subscription Plan',
    subPlanMonthly: 'Monthly · 30 Days',
    subPlanQuarterly: 'Quarterly · 90 Days',
    subPlanYearly: 'Yearly · 365 Days',
    subPaymentNoteLabel: 'Extra Note (Optional)',
    subPaymentNotePlaceholder: 'e.g. Extra PC or note for Admin',
    subSubmitRequestBtn: 'Send Renewal Request',
    subRequestSentSuccess: 'Request sent to Admin. Once approved manually, your shop activates automatically.',
    subRecentRequestsLabel: 'Your Recent Requests',
    subSaveProfileBtn: 'Save Shop Info',
    subProfileSaved: 'Shop profile updated.',
    subPcCountLabel: 'How many PCs / Systems?',
    subTotalLabel: 'Exact Total Payable',
    subUpiScanTitle: 'Scan & Pay with GPay / PhonePe / Paytm',
    subUpiScanHint: 'Pre-filled with your exact plan amount — generated 100% locally in your browser.',
    subUpiVerifyHint: 'Verify the recipient name before entering your UPI PIN. Access unlocks only after Admin verifies the payment.',
    subUpiCopyBtn: 'Copy UPI',
    subUpiCopiedBtn: 'Copied ✓',
    subUtrLabel: '12-Digit UTR / Transaction ID',
    subUtrPlaceholder: 'e.g. 412345678901',
    subUtrHelper: 'Enter the 12-digit UTR number from your GPay/PhonePe receipt for quick verification.',
    subWhatsappScreenshotBtn: 'Send Screenshot on WhatsApp',
    subNoUpiConfigured: 'UPI ID is not configured yet. Please contact Admin using the phone number above.',
    subAlertBoxTitle: 'Request Saved! Send WhatsApp Alert for Instant Approval',
    subAlertBoxDesc: 'Tap below to open WhatsApp with your shop details, UTR, amount & Admin Approve link pre-filled — just hit Send.',
    subAlertWhatsappBtn: 'Send WhatsApp Alert to Admin Now →',
    subAlertDismissBtn: 'Dismiss',
    adminInvalidUpiError: 'Please enter a valid UPI ID (e.g. yourshop@okaxis) with no spaces or special symbols.',
    batchExportBtn: 'Batch ZIP',
    batchModalTitle: 'Batch Export All Active Modes (ZIP)',
    batchModalSubtitle:
      'Package all generated sheets across active tools (ID Card, PDF, Excel, Photos) into a single organized ZIP archive.',
    batchSelectModesLabel: 'Active Modes to Include',
    batchContentLabel: 'Archive Format',
    batchOptBoth: 'Mode PDFs + Individual Sheet JPGs',
    batchOptPdfOnly: 'Print-Ready PDFs Only',
    batchOptImagesOnly: 'Sheet JPG Images Only',
    batchGeneratingBtn: 'Building ZIP Archive...',
    batchDownloadBtn: 'Download Batch ZIP',
    batchNoActiveModes: 'Upload files in at least one mode before exporting a batch ZIP.',
    adminTitle: 'Admin Control Center',
    adminSubtitle: 'Manage registered shops, 3-day free trials, and UPI renewal approvals',
    adminRefreshBtn: 'Refresh',
    adminStatShops: 'Total Shops',
    adminStatActive: 'Active Paid',
    adminStatTrial: 'On Trial',
    adminStatPending: 'Pending Requests',
    adminTabRequests: 'Requests',
    adminTabShops: 'Shops',
    adminTabSettings: 'Plan & Contact',
    adminApprove30: 'Approve 30d',
    adminApprove90: 'Approve 90d',
    adminApprove365: 'Approve 1yr',
    adminRejectBtn: 'Reject',
    adminCopyBtn: 'Copy',
    adminCopiedBtn: 'Copied',
    adminSaveConfigBtn: 'Save Settings',
    adminConfigSaved: 'Subscription settings saved.',
    deskQrBtn: 'Shop QR',
    deskPosterTitle: 'Scan QR to Send Files Directly to Counter',
    deskPosterSubtitle: 'No WhatsApp saving! No PIN, no mobile number, no login needed.',
    deskScanStepsTitle: 'How to Send Files',
    deskStep1: '1. Scan this QR code with your phone camera',
    deskStep2: '2. Enter your Name and pick Photos / Aadhaar / PDF / Excel',
    deskStep3: '3. Tap "Send to Shop" — appears instantly on shop computer!',
    printQrPosterBtn: 'Print A4 Counter QR Poster',
    copyQrLinkBtn: 'Copy Upload Link',
    openSendTestBtn: 'Preview Customer Page',
    liveInboxTitle: 'Live Customer Inbox (QR)',
    liveInboxConnected: 'Live Ready',
    liveInboxConnecting: 'Connecting...',
    liveInboxEmpty: 'Waiting for customer QR uploads. Any file sent by a customer appears here live.',
    openInStudioBtn: 'Open',
    dismissJobBtn: 'Dismiss',
    clearInboxBtn: 'Clear Queue',
    customerSendTitle: 'Scan & Send Files to Print',
    customerSendSubtitle: 'Enter only your name, choose photos, Aadhaar, PDF, or Excel files, and tap Send.',
    customerNameLabel: 'Your Name',
    customerNamePlaceholder: 'e.g. Karthik / Arun',
    customerPrintTypeLabel: 'Print Type',
    customerCopiesLabel: 'Copies',
    customerPickFilesBtn: 'Choose Photos / Aadhaar / PDF / Excel',
    customerPickFilesHint: 'Up to 15 files (Multiple PDFs, Photos, ID Cards, Excel)',
    customerSendBtn: 'Send to Shop Counter',
    customerSendingBtn: 'Sending to Shop...',
    customerSentSuccessTitle: 'Sent to Shop Counter!',
    customerSentSuccessDesc: 'Your files are now on the shop computer screen. Just tell your name at the counter.',
    customerSendMoreBtn: 'Send More Files',
    customerPrivacyNote: 'One-time live transfer: files are kept only in temporary memory and wiped automatically after the shop opens them or within 10 minutes.',
    customerErrorName: 'Please enter your name.',
    customerErrorFiles: 'Please select at least one photo or document file.',
    navPassport: 'Photo Print',
    tabPassport: 'Photo & Passport Print',
    passportTitle: 'Passport & Photo Print Studio (India & International)',
    passportSubtitle:
      'Pick Indian or international passport/visa sizes, choose 4×6, 5×7, 6×8, A4, or A3 sheet size, and auto-arrange any number of copies.',
    uploadPassportPrompt: 'Select customer photo(s) for Passport / Photo Print',
    uploadPassportHint: 'JPG, PNG, WEBP — crop to exact passport ratio & auto-fix color',
    countrySizeLabel: 'Country / Passport Photo Size',
    sheetSizeLabel: 'Sheet / Paper Size',
    sheetOrientationLabel: 'Sheet Orientation',
    quickQuantityLabel: 'Number of Photos on Sheet',
    fillSheetBtn: 'Fill 1 Sheet',
    packSingleSheetLabel: 'Fit all copies onto 1 single sheet (auto-scale if needed)',
    customWidthMmLabel: 'Width (mm)',
    customHeightMmLabel: 'Height (mm)',
    gapMmLabel: 'Photo Gap',
    marginMmLabel: 'Sheet Margin',
    gridCapacitySummary: 'Sheet Grid',
    addMorePdfsBtn: '+ Add More PDFs',
    printAllActiveBtn: 'Print All',
    directPrintBtn: 'Direct Print',
    openAllBtn: 'Open All',
    uploadMixedBtn: '+ Upload Mixed Files',
    pdfPasswordError: 'This PDF is password-protected. Please unlock it first and re-upload.',
    pdfLoadError: 'Could not read this PDF file. Please check the file and try again.',
    photoSizeLabel: 'Photo Size',
    photoSizeAutoGrid: 'Auto Grid',
    photoSize35x5: '3.5 × 5" (89×127mm)',
    photoSize4x6: '4 × 6" (102×152mm)',
    photoSize5x7: '5 × 7" (127×178mm)',
    photoSizePassport: 'Passport (35×45mm)',
    photoSizeCustom: 'Custom (mm)',
    allottedSectionsLabel: 'Allotted Customer Sections (Print Section by Section)',
    nextSectionBtn: 'Next Section →',
    printedBadge: 'Printed',
    clearSectionOnlyLabel: 'Auto-clear only this printed section after printing (keeps other allotted sections)',
    moveToIdCardBtn: 'Use as ID Card (Front + Back)',
    moveToPhotosBtn: 'Move to Multi Photo',
    mergeIdCardIntoPhotosBtn: 'Add ID Card photos',
    ratesEarningsBtn: 'Rates & Earnings',
    todayEarningsLabel: "Today's Earnings",
    monthEarningsLabel: 'Monthly Earnings',
    earningsReportTab: 'Daily & Monthly Report',
    printRatesTab: 'Print Rates Setup',
    ratesSetupTitle: 'Shop Print Rate Card (₹)',
    ratesSetupSubtitle: 'Fix your shop rates once and click OK. All customer QR files and printouts calculate their ₹ bill automatically.',
    rateIdCardColor: 'ID Card Color (₹ / Set)',
    rateIdCardBw: 'ID Card B&W (₹ / Set)',
    rateColorPage: 'Color Front / One-Side (₹ / Page)',
    rateColorDoublePage: 'Color Front & Back / Double-Side (₹ / Sheet)',
    rateBwPage: 'B&W Print One-Side (₹ / Page)',
    rateBwDoublePage: 'B&W Double-Side / Front & Back (₹ / Sheet)',
    ratePassportSheet: 'Passport Sheet (₹ / Sheet)',
    ratePhotoSheet: 'Multi-Photo Sheet (₹ / Sheet)',
    saveRatesOkBtn: 'Save & OK Rates',
    ratesSavedMsg: 'Print rates saved successfully.',
    billAmountLabel: 'Auto-Calculated Bill (₹)',
    recordEarningsToggle: 'Record this ₹ bill into Daily & Monthly Earnings (OK)',
    saveBillOnlyBtn: 'OK & Save Bill',
    billSavedToast: 'Saved to Shop Earnings',
    dailyBreakdownTitle: 'Daily Earnings Breakdown',
    recentBillsTitle: 'Recent Print Bills',
    addManualBillBtn: '+ Add Walk-in Bill',
    selectMonthLabel: 'Select Month',
    noEarningsYet: 'No print earnings recorded for this month yet.',
    adminTabEarnings: 'Shop Earnings',
    adminTotalTodayRevenue: "All Shops Today's Revenue",
    adminTotalMonthRevenue: 'All Shops Monthly Revenue',
    jobsCountLabel: 'bills',
    customerPickPhotoBtn: 'Photo / ID Gallery',
    customerPickDocBtn: 'PDF / Excel Files',
    customerTakePhotoBtn: 'Take Photo',
    customerWhatsappGuideTitle: "Can't find WhatsApp PDF?",
    customerWhatsappGuideStep1: 'First tap to Open (or Save) that PDF / Photo inside WhatsApp once.',
    customerWhatsappGuideStep2: 'Then tap "PDF / Excel Files" above — it appears at the top of Recent / Downloads!',
    customerWhatsappFallbackLabel: "Still can't find the file on your phone?",
    customerWhatsappFallbackBtn: 'Send via Shop WhatsApp',
    deskWhatsappFallbackLabel: 'Fallback Shop WhatsApp Number (QR Page)',
    deskWhatsappFallbackHint: 'Customers who cannot locate a file can tap to open this shop WhatsApp directly.',
    watchDownloadsBtn: 'Watch Downloads',
    watchDownloadsWatching: 'Watching',
    watchDownloadsResume: 'Resume Watch',
    watchDownloadsStop: 'Stop Watching',
    watchIframeHint:
      'Chrome blocks folder access inside embedded preview frames. Open PrintPrep in a standalone Chrome tab to use Watch Downloads — Ctrl+V Paste and Drag & Drop work right here!',
    watchUnsupportedHint:
      'Watch Downloads requires desktop Chrome or Edge. You can still use Ctrl+V Paste and Drag & Drop here!',
    watchPickError: 'Could not open the folder watcher. Please choose your Downloads folder and allow read access.',
    watchImportedLabel: 'Auto-imported from watched folder',
    pasteHintBar:
      'Tip: Right-click Copy any photo in WhatsApp Web and press Ctrl+V here, Drag & Drop files anywhere, or turn on Watch Downloads.',
    pasteImportedLabel: 'Pasted with Ctrl+V',
    dropOverlayTitle: 'Drop PDF, Photos, Aadhaar or Excel Files Anywhere',
    dropOverlaySubtitle: 'Files are automatically routed into ID Card, PDF, Excel, or Photo tabs',
  },
};
