export interface DesktopIncomingFile {
  name: string;
  mimeType: string;
  bytes?: Uint8Array | ArrayBuffer;
  bytesBase64?: string;
  lastModified?: number;
  source?: string;
  customerName?: string;
}

export interface DesktopDownloadStartEvent {
  name: string;
  totalBytes?: number;
  source?: string;
  customerName?: string;
}

export interface DesktopGrabChatResult {
  ok: boolean;
  chatName?: string;
  docsTriggered?: number;
  imagesGrabbed?: number;
  reason?: string;
  rowsCount?: number;
  inlineDocCandidates?: number;
  contextDocCandidates?: number;
  imgCandidates?: number;
}

export interface DesktopWaAutoStatusEvent {
  status: 'grabbed' | 'empty';
  chatName?: string;
  count?: number;
  docsTriggered?: number;
  imagesGrabbed?: number;
  rowsCount?: number;
  docCandidates?: number;
}

export interface DesktopPrinterInfo {
  name: string;
  displayName?: string;
  description?: string;
  portName?: string;
  driverName?: string;
  serverName?: string;
  shareName?: string;
  isDefault?: boolean;
  isNetwork?: boolean;
  workOffline?: boolean;
  status?: string;
}

export interface DesktopPrintOptions {
  deviceName?: string;
  silent?: boolean;
  color?: boolean;
  copies?: number;
  pageSize?: string;
  landscape?: boolean;
  duplexMode?: 'simplex' | 'shortEdge' | 'longEdge';
}

export interface DesktopWordFilePayload {
  fileName: string;
  bytesBase64: string;
}

export interface DesktopWordConvertResult {
  ok: boolean;
  fileName?: string;
  pdfBase64?: string;
  engine?: 'word' | 'libreoffice';
  error?: string;
  message?: string;
}

export interface DesktopWordOpenResult {
  ok: boolean;
  savedPath?: string;
  error?: string;
  message?: string;
}

export interface DesktopPdfOpenResult {
  ok: boolean;
  viewer?: 'adobe' | 'default';
  savedPath?: string;
  error?: string;
  message?: string;
}

export interface PrintPrepDesktopBridge {
  isDesktop: boolean;
  appVersion?: string;
  onIncomingDownloadStart?: (
    callback: (info: DesktopDownloadStartEvent) => void
  ) => () => void;
  onIncomingFile: (callback: (file: DesktopIncomingFile) => void) => () => void;
  toggleWhatsApp: (show?: boolean) => Promise<boolean>;
  getWhatsAppVisible: () => Promise<boolean>;
  setSplitRatio: (ratio: number) => Promise<number>;
  onWhatsAppVisibilityChange: (callback: (visible: boolean) => void) => () => void;
  listPrinters: () => Promise<DesktopPrinterInfo[]>;
  printToDevice?: (
    options: DesktopPrintOptions
  ) => Promise<{ ok: boolean; error?: string }>;
  convertWordToPdf?: (
    payload: DesktopWordFilePayload
  ) => Promise<DesktopWordConvertResult>;
  openWordFile?: (
    payload: DesktopWordFilePayload
  ) => Promise<DesktopWordOpenResult>;
  openPdfExternal?: (
    payload: DesktopWordFilePayload
  ) => Promise<DesktopPdfOpenResult>;
  getDownloadsPath: () => Promise<string>;
  grabWhatsAppChatFiles?: () => Promise<DesktopGrabChatResult>;
  setWhatsAppAutoGrab?: (enabled: boolean) => Promise<boolean>;
  onWhatsAppAutoStatus?: (
    callback: (event: DesktopWaAutoStatusEvent) => void
  ) => () => void;
  getAppUrl?: () => Promise<string>;
  saveAndLoadAppUrl?: (url: string) => Promise<string | null>;
  retryAppUrl?: () => Promise<string>;
}

declare global {
  interface Window {
    printprepDesktop?: PrintPrepDesktopBridge;
  }
}
