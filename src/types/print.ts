export type AppMode = 'idcard' | 'passport' | 'pdf' | 'excel' | 'photos';
export type Lang = 'ta' | 'en';

export interface CropRect {
  /** Normalized 0..1 from left */
  x: number;
  /** Normalized 0..1 from top */
  y: number;
  /** Normalized 0..1 width */
  width: number;
  /** Normalized 0..1 height */
  height: number;
}

export interface Point2D {
  x: number;
  y: number;
}

/** 4 normalized corners in order: Top-Left, Top-Right, Bottom-Right, Bottom-Left */
export type QuadCorners = [Point2D, Point2D, Point2D, Point2D];

export type PaperSize = 'A4' | 'A3' | '4x6' | '5x7' | '6x8';

export type FilterPreset = 'original' | 'auto-color' | 'xerox-bw' | 'enhanced';

export interface ImageTransform {
  crop: CropRect;
  /** Optional 4-corner perspective quad; when set, overrides rectangular crop */
  corners?: QuadCorners;
  /** Orthogonal rotation in degrees: 0, 90, 180, 270 */
  rotation: 0 | 90 | 180 | 270;
  /** Fine straightening tilt in degrees: -10..10 */
  tilt: number;
  filter: FilterPreset;
  /** Automatic color, white-balance, brightness, and contrast stretch */
  autoColor?: boolean;
  /** Brightness adjustment -40..40 */
  brightness: number;
  /** Contrast adjustment -40..40 */
  contrast: number;
  /** Color saturation adjustment -50..50 */
  saturation?: number;
  /** Cyan <-> Red balance -40..40 */
  redBalance?: number;
  /** Magenta <-> Green balance -40..40 */
  greenBalance?: number;
  /** Yellow <-> Blue balance -40..40 */
  blueBalance?: number;
}

export interface IdCardSide {
  id: 'front' | 'back';
  fileName: string;
  sourceDataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  transform: ImageTransform;
  croppedPreviewUrl: string;
}

export type IdCardSizePreset = 'standard' | 'large' | 'max' | 'custom';
export type IdCardLayoutPreset = 'vertical' | 'horizontal';

export interface IdCardSettings {
  sizePreset: IdCardSizePreset;
  scalePct: number; // 80..220 relative to standard 85.6 x 54 mm
  layoutPreset: IdCardLayoutPreset;
  copies: 1 | 2;
  showCutMarks: boolean;
  showLabels: boolean;
  gapMm: number;
}

export interface PdfPageCleanOptions {
  /** 0..100: removes grey/yellow shadows & turns paper crisp white while keeping colored stamps */
  whitenBg: number;
  /** 0..100: darkens faded printed text & lines without darkening white paper */
  darkness: number;
  /** -40..80: overall contrast adjustment */
  contrast: number;
  /** -40..50: overall brightness adjustment */
  brightness: number;
}

export interface PdfPageThumb {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  thumbnailUrl: string;
  selected: boolean;
  rotation: 0 | 90 | 180 | 270;
  /** Optional per-page scan cleanup override (wins over settings.scanClean) */
  clean?: PdfPageCleanOptions;
}

export interface PdfDocumentItem {
  id: string;
  fileName: string;
  bytes: Uint8Array;
  pages: PdfPageThumb[];
  password?: string; // In-memory only for unlocked PDFs (never persisted)
  hasDigitalSignature?: boolean;
  /** Per-file print side preference for billing (defaults to 'single') */
  printSides?: 'single' | 'double';
  /** Optional per-file color tone from customer QR upload */
  printColor?: 'color' | 'bw';
  /** Optional per-file copies count from customer QR upload */
  copies?: number;
}

export type PdfPagesPerSheet = 1 | 2 | 4;

export interface PdfSettings {
  pagesPerSheet: PdfPagesPerSheet;
  filter: FilterPreset;
  trimMarginPct: number;
  showBorders: boolean;
  /** Optional all-pages scan cleanup preset */
  scanClean?: PdfPageCleanOptions;
}

export type ExcelBorderStyle =
  | 'none'
  | 'thin'
  | 'medium'
  | 'thick'
  | 'double'
  | 'dashed'
  | 'dotted';

export interface ExcelCellBorders {
  top?: ExcelBorderStyle;
  right?: ExcelBorderStyle;
  bottom?: ExcelBorderStyle;
  left?: ExcelBorderStyle;
  color?: string;
  topColor?: string;
  rightColor?: string;
  bottomColor?: string;
  leftColor?: string;
}

export interface ExcelCellStyle {
  borders?: ExcelCellBorders;
  fillHex?: string;
  textHex?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontSizePt?: number;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'center' | 'bottom';
  wrapText?: boolean;
}

export interface ExcelMergeRange {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface ExcelSheetParsed {
  name: string;
  rows: string[][];
  colWidthsPx: number[];
  rowHeightsPt?: number[];
  defaultRowHeightPt?: number;
  styles?: (ExcelCellStyle | null)[][];
  merges?: ExcelMergeRange[];
  hasNativeBorders?: boolean;
}

export type ExcelOrientation = 'auto' | 'portrait' | 'landscape';

export interface ExcelSettings {
  orientation: ExcelOrientation;
  fitAllColumns: boolean;
  fitEntireSheet: boolean;
  fillFullPage?: boolean;
  repeatHeader: boolean;
  showGridlines: boolean;
  fontScale: number; // 0.75..2.0
  marginMm: number;
}

export type PassportSuitId =
  | 'none'
  | 'suit-black-tie'
  | 'suit-navy-tie'
  | 'shirt-white'
  | 'blazer-women-black';

export interface PassportEnhanceOptions {
  /** 'original' keeps photo background untouched; otherwise hex color like '#FFFFFF' or '#D6ECFA' */
  bgColor: string;
  /** Color distance tolerance (10..90) for edge flood-fill background removal */
  bgTolerance: number;
  /** Edge feather smoothness (0..4) around hair and shoulders */
  bgFeather: number;
  /** Optional free photorealistic coat/suit/shirt template */
  suitId: PassportSuitId;
  /** Suit scale relative to photo width (0.55..1.75) */
  suitScale: number;
  /** Horizontal offset normalized relative to photo width (-0.35..0.35) */
  suitOffsetX: number;
  /** Vertical offset normalized relative to photo height (0.15..0.90) — top edge of collar */
  suitOffsetY: number;
  /** Brightness multiplier to match lighting (0.70..1.30) */
  suitBrightness: number;
}

export interface PhotoItem {
  id: string;
  fileName: string;
  sourceDataUrl: string;
  /** Untouched original upload kept for non-destructive passport BG / Coat & Tie re-editing */
  originalSourceDataUrl?: string;
  /** Active free passport BG / Coat & Tie enhancement settings */
  passportEnhance?: PassportEnhanceOptions;
  naturalWidth: number;
  naturalHeight: number;
  transform: ImageTransform;
  croppedPreviewUrl: string;
  copies: number;
}

export type PhotoLayoutPreset = '1-up' | '2-up' | '4-up' | '6-up' | '8-up' | 'passport';

export type PhotoPrintSizePreset =
  | 'auto-grid'
  | '3.5x5'
  | '4x6'
  | '5x7'
  | 'passport-35x45'
  | 'custom';

export interface PhotoSettings {
  sheetSize: PaperSize;
  preset: PhotoLayoutPreset;
  photoSizePreset: PhotoPrintSizePreset;
  customWidthMm: number;
  customHeightMm: number;
  fitMode: 'contain' | 'cover';
  showCutMarks: boolean;
  marginMm: number;
  gapMm: number;
}

export type PassportPresetId =
  | 'in-passport'
  | 'in-stamp'
  | 'in-pan'
  | 'us-passport'
  | 'uk-eu-passport'
  | 'ca-passport'
  | 'my-passport'
  | 'cn-passport'
  | 'jp-passport'
  | 'custom';

export interface PassportPhotoSettings {
  presetId: PassportPresetId;
  customWidthMm: number;
  customHeightMm: number;
  sheetSize: PaperSize;
  orientation: 'auto' | 'portrait' | 'landscape';
  gapMm: number;
  marginMm: number;
  showCutMarks: boolean;
  showBorder: boolean;
  packOnSingleSheet: boolean;
}

export interface PreparedA4Sheet {
  id: string;
  label: string;
  /** High-resolution JPEG/PNG data URL representing the exact paper page */
  dataUrl: string;
  orientation: 'portrait' | 'landscape';
  paperSize: PaperSize;
  /** Source document id so double-sided printing always starts each PDF on a fresh front sheet */
  groupId?: string;
}

export interface PrinterDevice {
  id: string;
  name: string;
  kind: 'system' | 'usb' | 'saved';
  subtitle: string;
  defaultPaper: PaperSize;
  defaultColor: 'color' | 'bw';
  defaultMarginMm: number;
}

export type ShopStatus = 'trial' | 'active' | 'expired' | 'suspended';
export type PlanName = 'trial-3d' | 'monthly' | 'quarterly' | 'yearly' | 'custom';
export type PaidPlanOption = 'monthly' | 'quarterly' | 'yearly';

export interface ShopAccount {
  uid: string;
  email: string;
  displayName: string;
  ownerName: string;
  shopName: string;
  phone: string;
  address: string;
  profileCompleted: boolean;
  activeSessionId: string;
  deskCode: string;
  deskSecret: string;
  status: ShopStatus;
  planName: PlanName;
  subscriptionExpiresAtMs: number;
  lastKeyUsed: string;
  maxDevices: number;
  distributorCode?: string;
  distributorUid?: string;
  qrPerFileOptions?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DeviceSession {
  deviceId: string;
  shopUid: string;
  label: string;
  createdAtMs: number;
  lastSeenAtMs: number;
}

export interface SubscriptionRequest {
  requestId: string;
  shopUid: string;
  shopEmail: string;
  ownerName: string;
  shopName: string;
  phone: string;
  address: string;
  planRequested: PaidPlanOption;
  paymentMethodNote: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  distributorCode?: string;
  distributorUid?: string;
  submittedByRole?: 'shop' | 'distributor';
  createdAtMs: number;
  updatedAtMs: number;
}

export type DistributorStatus = 'active' | 'suspended';

export interface DistributorInvite {
  inviteId: string;
  email: string;
  name: string;
  phone: string;
  code: string;
  commissionPct: number;
  wholesaleMonthlyInr: number;
  wholesaleQuarterlyInr: number;
  wholesaleYearlyInr: number;
  status: DistributorStatus;
  claimedUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DistributorCodeRecord {
  code: string;
  distributorUid: string;
  distributorName: string;
  status: DistributorStatus;
  updatedAtMs: number;
}

export interface DistributorAccount {
  uid: string;
  inviteId: string;
  email: string;
  name: string;
  phone: string;
  code: string;
  commissionPct: number;
  wholesaleMonthlyInr: number;
  wholesaleQuarterlyInr: number;
  wholesaleYearlyInr: number;
  status: DistributorStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AppConfig {
  adminContactPhone: string;
  upiId: string;
  monthlyPriceInr: number;
  quarterlyPriceInr: number;
  yearlyPriceInr: number;
  addonMonthlyPriceInr: number;
  addonYearlyPriceInr: number;
  trialDays: number;
  supportNote: string;
}

export interface ShopPrintRates {
  shopUid: string;
  idCardColorRateInr: number;
  idCardBwRateInr: number;
  bwPageRateInr: number;
  bwDoublePageRateInr: number;
  colorPageRateInr: number;
  colorDoublePageRateInr: number;
  passportSheetRateInr: number;
  photoSheetRateInr: number;
  ratesConfigured: boolean;
  updatedAtMs: number;
}

export type PrintEarningSource = 'qr' | 'studio' | 'manual';
export type PrintEarningCategory =
  | 'idcard'
  | 'passport'
  | 'pdf'
  | 'excel'
  | 'photos'
  | 'mixed';

export interface PrintEarningEntry {
  entryId: string;
  shopUid: string;
  shopName: string;
  shopEmail: string;
  customerName: string;
  source: PrintEarningSource;
  category: PrintEarningCategory;
  colorMode: 'color' | 'bw';
  sheetCount: number;
  itemSummary: string;
  amountInr: number;
  dayKey: string;
  monthKey: string;
  createdAtMs: number;
}

export interface EffectiveAccessState {
  allowed: boolean;
  state: 'admin' | 'trial' | 'active' | 'expired' | 'suspended';
  remainingMs: number;
  trialEndsAtMs: number;
  activeEndsAtMs: number;
}

export const DEFAULT_CROP: CropRect = { x: 0, y: 0, width: 1, height: 1 };

export const DEFAULT_TRANSFORM: ImageTransform = {
  crop: { ...DEFAULT_CROP },
  rotation: 0,
  tilt: 0,
  filter: 'original',
  autoColor: false,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  redBalance: 0,
  greenBalance: 0,
  blueBalance: 0,
};

export interface LiveCustomerJobFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  pageCount?: number;
  printColor?: 'color' | 'bw';
  copies?: number;
  printSides?: 'single' | 'double';
}

export interface LiveCustomerJobFile extends LiveCustomerJobFileMeta {
  dataBase64: string;
  dataBytes?: Uint8Array;
}

export interface LiveCustomerJobMeta {
  jobId: string;
  customerName: string;
  printColor: 'color' | 'bw';
  copies: number;
  createdAtMs: number;
  files: LiveCustomerJobFileMeta[];
}

export interface LiveCustomerJobPayload extends LiveCustomerJobMeta {
  files: LiveCustomerJobFile[];
}
