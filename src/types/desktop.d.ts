export interface DesktopIncomingFile {
  name: string;
  mimeType: string;
  bytes: Uint8Array | ArrayBuffer;
  lastModified?: number;
  source?: string;
}

export interface DesktopPrinterInfo {
  name: string;
  displayName?: string;
  description?: string;
  isDefault?: boolean;
}

export interface PrintPrepDesktopBridge {
  isDesktop: boolean;
  appVersion?: string;
  onIncomingFile: (callback: (file: DesktopIncomingFile) => void) => () => void;
  toggleWhatsApp: (show?: boolean) => Promise<boolean>;
  getWhatsAppVisible: () => Promise<boolean>;
  setSplitRatio: (ratio: number) => Promise<number>;
  onWhatsAppVisibilityChange: (callback: (visible: boolean) => void) => () => void;
  listPrinters: () => Promise<DesktopPrinterInfo[]>;
  getDownloadsPath: () => Promise<string>;
  getAppUrl?: () => Promise<string>;
  saveAndLoadAppUrl?: (url: string) => Promise<string | null>;
  retryAppUrl?: () => Promise<string>;
}

declare global {
  interface Window {
    printprepDesktop?: PrintPrepDesktopBridge;
  }
}
