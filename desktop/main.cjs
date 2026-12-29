const { execFile, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  BaseWindow,
  Menu,
  WebContentsView,
  app,
  dialog,
  ipcMain,
  session,
  shell,
} = require('electron');

const FALLBACK_DEFAULT_URL =
  process.env.PRINTPREP_URL ||
  'https://ais-pre-toxieqibd5q2dwigxe4xpv-999335282388.asia-northeast1.run.app/?studio=1';

const WHATSAPP_URL = 'https://web.whatsapp.com/';
const CHROME_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';

const SUPPORTED_EXT_RE = /\.(jpe?g|png|webp|pdf|xlsx?|csv|docx?)$/i;
const MAX_BRIDGE_BYTES = 25 * 1024 * 1024;
const AUTH_POPUP_HOST_RE =
  /(^|\.)(accounts\.google\.com|firebaseapp\.com|googleusercontent\.com|gstatic\.com|apis\.google\.com)$/i;

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.csv': 'text/csv',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
};

let mainWindow = null;
let whatsappView = null;
let printprepView = null;
let dividerView = null;
let isDraggingDivider = false;
let dividerLayoutTimer = null;
let whatsappVisible = true;
const DIVIDER_WIDTH = 8;
const MIN_WA_WIDTH = 260;
const MIN_STUDIO_WIDTH = 420;
const DEFAULT_SPLIT_RATIO = 0.3;
let splitRatio = DEFAULT_SPLIT_RATIO;
let waAutoFit = true;
let waManualZoom = 0.52;
let lastAppliedWaWidth = 0;
let lastAppliedWaZoom = 0;
const WA_TARGET_VIRTUAL_WIDTH = 880;
let currentAppUrl = FALLBACK_DEFAULT_URL;
let isShowingConnectPage = false;
let lastWaChatName = 'WhatsApp Chat';
let waAutoGrabEnabled = false;
let waAutoGrabTimer = null;
let waAutoGrabLastChatKey = '';
let waAutoGrabLastChatName = '';
let waAutoGrabAttempts = 0;
let waGrabInProgress = false;
const waGrabbedMsgIds = new Set();
const waRecentUnreadByChat = new Map();

function emitWaAutoStatus(payload) {
  if (!printprepView || printprepView.webContents.isDestroyed()) return;
  try {
    printprepView.webContents.send('printprep:wa-auto-status', payload);
  } catch {
    // Ignore transient IPC send errors
  }
}

function rememberWaMsgId(id) {
  if (!id) return;
  waGrabbedMsgIds.add(id);
  if (waGrabbedMsgIds.size > 600) {
    const first = waGrabbedMsgIds.values().next().value;
    if (first) waGrabbedMsgIds.delete(first);
  }
}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function readConfigObject() {
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveConfigPatch(patch) {
  try {
    const next = { ...readConfigObject(), ...patch };
    fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
    fs.writeFileSync(getConfigPath(), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}

function loadSavedAppUrl() {
  if (process.env.PRINTPREP_URL) return process.env.PRINTPREP_URL;
  const parsed = readConfigObject();
  if (typeof parsed.appUrl === 'string' && /^https?:\/\//i.test(parsed.appUrl)) {
    return parsed.appUrl;
  }
  return FALLBACK_DEFAULT_URL;
}

function loadSavedSplitRatio() {
  const parsed = readConfigObject();
  const num = Number(parsed.splitRatio);
  if (Number.isFinite(num) && num >= 0.2 && num <= 0.65) {
    return num;
  }
  return DEFAULT_SPLIT_RATIO;
}

function saveSplitRatio(ratio) {
  const clamped = Math.max(0.2, Math.min(0.65, Number(ratio) || DEFAULT_SPLIT_RATIO));
  saveConfigPatch({ splitRatio: Math.round(clamped * 1000) / 1000 });
}

function saveAppUrl(url) {
  const cleaned = normalizeAppUrl(url);
  if (!cleaned) return null;
  currentAppUrl = cleaned;
  saveConfigPatch({ appUrl: cleaned });
  return cleaned;
}

function normalizeAppUrl(raw) {
  try {
    const parsed = new URL(String(raw || '').trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.searchParams.has('send') && !parsed.searchParams.has('studio')) {
      parsed.searchParams.set('studio', '1');
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

let cachedDownloadsDir = null;

function getDownloadsDir() {
  if (cachedDownloadsDir) return cachedDownloadsDir;
  const dir = path.join(app.getPath('downloads'), 'PrintPrep-WhatsApp');
  fs.mkdirSync(dir, { recursive: true });
  cachedDownloadsDir = dir;
  return dir;
}

function getUniqueFilePath(dir, rawName) {
  const safeBase = path.basename(rawName || `whatsapp_file_${Date.now()}`);
  const ext = path.extname(safeBase);
  const stem = path.basename(safeBase, ext) || 'file';
  let candidate = path.join(dir, safeBase);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${stem}_${counter}${ext}`);
    counter += 1;
  }
  return candidate;
}

const SUPPORTED_MIME_EXT_MAP = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-excel': '.xls',
  'text/csv': '.csv',
};

function inferMimeType(filePath, itemMime) {
  if (itemMime && itemMime !== 'application/octet-stream') return itemMime;
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

function isSupportedDownload(fileName, itemMime) {
  if (SUPPORTED_EXT_RE.test(fileName)) return true;
  const cleanMime = String(itemMime || '').split(';')[0].trim().toLowerCase();
  return Boolean(SUPPORTED_MIME_EXT_MAP[cleanMime]);
}

function ensureDownloadExtension(rawName, itemMime) {
  const safeBase = path.basename(rawName || `whatsapp_file_${Date.now()}`);
  if (SUPPORTED_EXT_RE.test(safeBase)) return safeBase;
  const cleanMime = String(itemMime || '').split(';')[0].trim().toLowerCase();
  const inferredExt = SUPPORTED_MIME_EXT_MAP[cleanMime];
  if (inferredExt) return `${safeBase}${inferredExt}`;
  return safeBase;
}

function computeWhatsAppZoom(waWidth) {
  if (!waAutoFit) {
    return Math.max(0.36, Math.min(1.0, waManualZoom));
  }
  const safeWidth = Math.max(300, waWidth);
  const raw = safeWidth / WA_TARGET_VIRTUAL_WIDTH;
  return Math.round(Math.max(0.36, Math.min(1.0, raw)) * 100) / 100;
}

function applyWhatsAppZoom(waWidth, force = false) {
  if (!whatsappView || whatsappView.webContents.isDestroyed()) return;
  const targetWidth = waWidth || lastAppliedWaWidth || 420;
  lastAppliedWaWidth = targetWidth;
  const nextZoom = computeWhatsAppZoom(targetWidth);
  if (!force && Math.abs(nextZoom - lastAppliedWaZoom) < 0.01) return;
  lastAppliedWaZoom = nextZoom;
  try {
    whatsappView.webContents.setZoomFactor(nextZoom);
  } catch {
    // Ignore zoom errors before page initialization
  }
}

function injectWhatsAppCompactCss() {
  if (!whatsappView || whatsappView.webContents.isDestroyed()) return;
  void whatsappView.webContents
    .insertCSS(
      `
      html, body, #app, #app > div {
        min-width: 0 !important;
        max-width: 100vw !important;
        overflow-x: hidden !important;
      }
    `
    )
    .catch(() => {});
}

function computeWaWidth(totalWidth, ratio) {
  const maxWa = Math.max(MIN_WA_WIDTH, totalWidth - MIN_STUDIO_WIDTH - DIVIDER_WIDTH);
  return Math.max(MIN_WA_WIDTH, Math.min(maxWa, Math.round(totalWidth * ratio)));
}

function layoutViews() {
  if (!mainWindow || !whatsappView || !printprepView) return;
  const { width, height } = mainWindow.getContentBounds();
  if (whatsappVisible) {
    const waWidth = computeWaWidth(width, splitRatio);
    const rightX = waWidth + DIVIDER_WIDTH;
    const rightWidth = Math.max(0, width - rightX);
    whatsappView.setVisible(true);
    whatsappView.setBounds({ x: 0, y: 0, width: waWidth, height });
    printprepView.setBounds({ x: rightX, y: 0, width: rightWidth, height });
    if (dividerView && !dividerView.webContents.isDestroyed()) {
      dividerView.setVisible(true);
      if (isDraggingDivider) {
        dividerView.setBounds({ x: 0, y: 0, width, height });
        dividerView.webContents.send('divider:state', { dragging: true, lineX: waWidth });
      } else {
        dividerView.setBounds({ x: waWidth, y: 0, width: DIVIDER_WIDTH, height });
      }
    }
    applyWhatsAppZoom(waWidth);
  } else {
    whatsappView.setVisible(false);
    if (dividerView && !dividerView.webContents.isDestroyed()) {
      dividerView.setVisible(false);
    }
    printprepView.setBounds({ x: 0, y: 0, width, height });
  }
}

function setWhatsAppVisible(nextVisible) {
  whatsappVisible = Boolean(nextVisible);
  layoutViews();
  if (printprepView && !printprepView.webContents.isDestroyed()) {
    printprepView.webContents.send('printprep:whatsapp-visibility', whatsappVisible);
  }
  return whatsappVisible;
}

function isAllowedAuthPopup(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    return parsed.protocol === 'https:' && AUTH_POPUP_HOST_RE.test(parsed.hostname);
  } catch {
    return false;
  }
}

function showConnectPage({ status, error } = {}) {
  if (!printprepView || printprepView.webContents.isDestroyed()) return;
  isShowingConnectPage = true;
  const query = { url: currentAppUrl };
  if (status) query.status = String(status);
  if (error) query.error = String(error);
  void printprepView.webContents.loadFile(path.join(__dirname, 'connect.html'), { query });
}

function loadPrintPrepUrl(url) {
  if (!printprepView || printprepView.webContents.isDestroyed()) return;
  isShowingConnectPage = false;
  void printprepView.webContents.loadURL(url);
}

function buildAppMenu() {
  const template = [
    {
      label: 'View',
      submenu: [
        {
          label: 'Show / Hide WhatsApp Web',
          accelerator: 'CmdOrCtrl+Shift+W',
          click: () => setWhatsAppVisible(!whatsappVisible),
        },
        {
          label: 'WhatsApp Split Width',
          submenu: [
            {
              label: 'Compact (30%)',
              click: () => {
                splitRatio = 0.3;
                saveSplitRatio(splitRatio);
                setWhatsAppVisible(true);
              },
            },
            {
              label: 'Balanced (38%)',
              click: () => {
                splitRatio = 0.38;
                saveSplitRatio(splitRatio);
                setWhatsAppVisible(true);
              },
            },
            {
              label: 'Equal (50%)',
              click: () => {
                splitRatio = 0.5;
                saveSplitRatio(splitRatio);
                setWhatsAppVisible(true);
              },
            },
          ],
        },
        {
          label: 'WhatsApp Zoom (Fit View)',
          submenu: [
            {
              label: 'Auto-Fit Both Sides (Recommended)',
              type: 'radio',
              checked: waAutoFit,
              click: () => {
                waAutoFit = true;
                applyWhatsAppZoom(lastAppliedWaWidth, true);
                buildAppMenu();
              },
            },
            {
              label: 'Compact Fit (45%)',
              type: 'radio',
              checked: !waAutoFit && Math.abs(waManualZoom - 0.45) < 0.01,
              click: () => {
                waAutoFit = false;
                waManualZoom = 0.45;
                applyWhatsAppZoom(lastAppliedWaWidth, true);
                buildAppMenu();
              },
            },
            {
              label: 'Small Fit (55%)',
              type: 'radio',
              checked: !waAutoFit && Math.abs(waManualZoom - 0.55) < 0.01,
              click: () => {
                waAutoFit = false;
                waManualZoom = 0.55;
                applyWhatsAppZoom(lastAppliedWaWidth, true);
                buildAppMenu();
              },
            },
            {
              label: 'Medium Fit (70%)',
              type: 'radio',
              checked: !waAutoFit && Math.abs(waManualZoom - 0.7) < 0.01,
              click: () => {
                waAutoFit = false;
                waManualZoom = 0.7;
                applyWhatsAppZoom(lastAppliedWaWidth, true);
                buildAppMenu();
              },
            },
            {
              label: 'Full Size (100% Single Pane)',
              type: 'radio',
              checked: !waAutoFit && Math.abs(waManualZoom - 1.0) < 0.01,
              click: () => {
                waAutoFit = false;
                waManualZoom = 1.0;
                applyWhatsAppZoom(lastAppliedWaWidth, true);
                buildAppMenu();
              },
            },
          ],
        },
        { type: 'separator' },
        {
          label: 'Change PrintPrep Website URL...',
          click: () => showConnectPage(),
        },
        {
          label: 'Reload PrintPrep Studio',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (isShowingConnectPage) {
              loadPrintPrepUrl(currentAppUrl);
            } else {
              printprepView?.webContents.reload();
            }
          },
        },
        {
          label: 'Reload WhatsApp Web',
          click: () => whatsappView?.webContents.reload(),
        },
        { type: 'separator' },
        {
          label: 'Open Downloads Folder',
          click: () => shell.openPath(getDownloadsDir()),
        },
        {
          label: 'PrintPrep DevTools',
          accelerator: 'F12',
          click: () => printprepView?.webContents.openDevTools({ mode: 'detach' }),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow() {
  currentAppUrl = loadSavedAppUrl();
  splitRatio = loadSavedSplitRatio();

  const waSession = session.fromPartition('persist:whatsapp');
  const appSession = session.fromPartition('persist:printprep');

  waSession.setUserAgent(CHROME_USER_AGENT);
  appSession.setUserAgent(CHROME_USER_AGENT);

  mainWindow = new BaseWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'PrintPrep Studio — WhatsApp Desktop Split',
    backgroundColor: '#f1f5f9',
  });

  // Left Pane: Official WhatsApp Web (strictly isolated, NO Node/preload bridge)
  whatsappView = new WebContentsView({
    webPreferences: {
      session: waSession,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  // Right Pane: PrintPrep Studio with secure IPC preload bridge
  printprepView = new WebContentsView({
    webPreferences: {
      session: appSession,
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  // Center draggable vertical splitter bar (renders transparent full-window overlay only during drag)
  dividerView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'divider-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  whatsappView.setBackgroundColor('#ffffff');
  printprepView.setBackgroundColor('#f1f5f9');
  dividerView.setBackgroundColor('#00000000');

  mainWindow.contentView.addChildView(whatsappView);
  mainWindow.contentView.addChildView(printprepView);
  mainWindow.contentView.addChildView(dividerView);
  void dividerView.webContents.loadFile(path.join(__dirname, 'divider.html'));

  // Keep WhatsApp Web zoomed to fit both contact list & chat/files pane inside the narrow split pane
  whatsappView.webContents.on('dom-ready', () => {
    applyWhatsAppZoom(lastAppliedWaWidth, true);
    injectWhatsAppCompactCss();
  });
  whatsappView.webContents.on('did-finish-load', () => {
    applyWhatsAppZoom(lastAppliedWaWidth, true);
    injectWhatsAppCompactCss();
    waAutoGrabLastChatKey = '';
    waAutoGrabAttempts = 0;
  });
  whatsappView.webContents.on('did-navigate-in-page', () => {
    applyWhatsAppZoom(lastAppliedWaWidth, true);
  });

  // Detect HTTP 404/500 or network failure on PrintPrep pane and show setup page instead of blank screen
  printprepView.webContents.on('did-navigate', (_event, url, httpResponseCode) => {
    if (isShowingConnectPage || url.startsWith('file:')) return;
    if (httpResponseCode && httpResponseCode >= 400) {
      showConnectPage({ status: httpResponseCode });
    }
  });

  printprepView.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3 || isShowingConnectPage) return;
      if (validatedURL && validatedURL.startsWith('file:')) return;
      showConnectPage({ error: `${errorDescription} (${errorCode})` });
    }
  );

  printprepView.webContents.on('render-process-gone', (_event, details) => {
    showConnectPage({ error: `Renderer stopped: ${details.reason}` });
  });

  // Honor beforeunload so accidental Ctrl+R / refresh cannot wipe open customer print files
  printprepView.webContents.on('will-prevent-unload', (event) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      buttons: ['Keep Files (Cancel)', 'Reload & Clear'],
      defaultId: 0,
      cancelId: 0,
      title: 'Open customer files',
      message: 'Customer print files are still open in PrintPrep Studio.',
      detail: 'Print or press Clear All first, otherwise reloading will clear them.',
    });
    if (choice === 1) {
      event.preventDefault();
    }
  });

  // Ignore stray mouse side back/forward buttons on the main window
  mainWindow.on('app-command', (event, cmd) => {
    if (cmd === 'browser-backward' || cmd === 'browser-forward') {
      event.preventDefault();
    }
  });

  // Intercept WhatsApp Web downloads and push supported files straight into PrintPrep Studio
  waSession.on('will-download', (_event, item) => {
    const downloadsDir = getDownloadsDir();
    const itemMime = item.getMimeType();
    const origName = ensureDownloadExtension(item.getFilename(), itemMime);
    const savePath = getUniqueFilePath(downloadsDir, origName);
    item.setSavePath(savePath);

    const baseName = path.basename(savePath);
    const isSupported = isSupportedDownload(baseName, itemMime);
    const capturedChatName = lastWaChatName || 'WhatsApp Chat';

    // Refresh active chat name in the background for subsequent downloads
    void readActiveWhatsAppChatName().then((name) => {
      if (name) lastWaChatName = name;
    });

    if (isSupported && printprepView && !printprepView.webContents.isDestroyed()) {
      printprepView.webContents.send('printprep:incoming-download-start', {
        name: baseName,
        totalBytes: item.getTotalBytes() || 0,
        source: `WhatsApp: ${capturedChatName}`,
        customerName: capturedChatName,
      });
    }

    item.once('done', async (_doneEvent, state) => {
      if (state !== 'completed' || !isSupported) return;

      try {
        const buffer = await fs.promises.readFile(savePath);
        if (buffer.byteLength <= 0 || buffer.byteLength > MAX_BRIDGE_BYTES) return;
        if (printprepView && !printprepView.webContents.isDestroyed()) {
          const rawBytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
          const resolvedChat = lastWaChatName || capturedChatName;
          printprepView.webContents.send('printprep:incoming-file', {
            name: baseName,
            mimeType: inferMimeType(savePath, item.getMimeType()),
            bytes: rawBytes,
            lastModified: Date.now(),
            source: `WhatsApp: ${resolvedChat}`,
            customerName: resolvedChat,
          });
        }
      } catch {
        // Ignore read error if file moved/removed externally
      }
    });
  });

  // Open external links from WhatsApp in the OS browser
  whatsappView.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Allow Google / Firebase Auth popups cleanly inside the PrintPrep session
  printprepView.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedAuthPopup(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          webPreferences: {
            session: appSession,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const bindToggleShortcut = (contents) => {
    contents.on('before-input-event', (event, input) => {
      if (
        input.type === 'keyDown' &&
        (input.control || input.meta) &&
        input.shift &&
        input.key.toLowerCase() === 'w'
      ) {
        event.preventDefault();
        setWhatsAppVisible(!whatsappVisible);
      }
    });
  };

  bindToggleShortcut(whatsappView.webContents);
  bindToggleShortcut(printprepView.webContents);

  mainWindow.on('resize', layoutViews);
  mainWindow.on('blur', () => {
    if (isDraggingDivider) {
      isDraggingDivider = false;
      if (dividerLayoutTimer) {
        clearTimeout(dividerLayoutTimer);
        dividerLayoutTimer = null;
      }
      if (dividerView && !dividerView.webContents.isDestroyed()) {
        dividerView.webContents.send('divider:state', { dragging: false });
      }
      layoutViews();
      saveSplitRatio(splitRatio);
    }
  });
  mainWindow.on('closed', () => {
    if (dividerLayoutTimer) {
      clearTimeout(dividerLayoutTimer);
      dividerLayoutTimer = null;
    }
    mainWindow = null;
    whatsappView = null;
    printprepView = null;
    dividerView = null;
  });

  buildAppMenu();
  layoutViews();

  void whatsappView.webContents.loadURL(WHATSAPP_URL);
  loadPrintPrepUrl(currentAppUrl);
}

ipcMain.on('divider:drag-start', () => {
  if (!mainWindow || !whatsappVisible || !dividerView || dividerView.webContents.isDestroyed()) {
    return;
  }
  isDraggingDivider = true;
  const { width, height } = mainWindow.getContentBounds();
  const waWidth = computeWaWidth(width, splitRatio);
  dividerView.setBounds({ x: 0, y: 0, width, height });
  dividerView.webContents.send('divider:state', { dragging: true, lineX: waWidth });
});

ipcMain.on('divider:drag-move', (_event, rawClientX) => {
  if (!isDraggingDivider || !mainWindow || !whatsappVisible) return;
  const clientX = Number(rawClientX);
  if (!Number.isFinite(clientX)) return;
  const { width } = mainWindow.getContentBounds();
  if (width <= 0) return;
  const nextWaWidth = Math.max(
    MIN_WA_WIDTH,
    Math.min(width - MIN_STUDIO_WIDTH - DIVIDER_WIDTH, Math.round(clientX))
  );
  splitRatio = Math.max(0.2, Math.min(0.65, nextWaWidth / width));
  if (dividerView && !dividerView.webContents.isDestroyed()) {
    dividerView.webContents.send('divider:state', { dragging: true, lineX: nextWaWidth });
  }
  if (!dividerLayoutTimer) {
    dividerLayoutTimer = setTimeout(() => {
      dividerLayoutTimer = null;
      layoutViews();
    }, 32);
  }
});

ipcMain.on('divider:drag-end', () => {
  if (dividerLayoutTimer) {
    clearTimeout(dividerLayoutTimer);
    dividerLayoutTimer = null;
  }
  if (!isDraggingDivider) return;
  isDraggingDivider = false;
  if (dividerView && !dividerView.webContents.isDestroyed()) {
    dividerView.webContents.send('divider:state', { dragging: false });
  }
  layoutViews();
  saveSplitRatio(splitRatio);
});

ipcMain.on('divider:reset', () => {
  if (dividerLayoutTimer) {
    clearTimeout(dividerLayoutTimer);
    dividerLayoutTimer = null;
  }
  isDraggingDivider = false;
  splitRatio = DEFAULT_SPLIT_RATIO;
  saveSplitRatio(splitRatio);
  layoutViews();
});

ipcMain.handle('printprep:toggle-whatsapp', (_event, show) => {
  const next = typeof show === 'boolean' ? show : !whatsappVisible;
  return setWhatsAppVisible(next);
});

ipcMain.handle('printprep:get-whatsapp-visible', () => whatsappVisible);

ipcMain.handle('printprep:set-split-ratio', (_event, ratio) => {
  const parsed = Number(ratio);
  if (Number.isFinite(parsed)) {
    splitRatio = Math.max(0.2, Math.min(0.65, parsed));
    saveSplitRatio(splitRatio);
    layoutViews();
  }
  return splitRatio;
});

const NETWORK_PORT_RE = /^(IP_|IPP|WSD|\\\\|https?:|tcp|socket|lpr|smb|bjnp|cnbjnp|brn|brw|ep[a-f0-9]|npi|net)/i;
const NETWORK_TEXT_RE = /\b\d{1,3}(?:\.\d{1,3}){3}\b|\b(wi-?fi|wireless|network|lan|ethernet|shared|airprint|eprint|ipp|wsd|epsonnet|bjnp|cnbjnp)\b|\\\\[^\\]+\\[^\\]+/i;
const VIRTUAL_PRINTER_RE = /(microsoft print to pdf|microsoft xps|onenote|fax|send to onenote|pdf24|foxit pdf|adobe pdf|cutepdf)/i;

function getPowerShellPath() {
  const sysRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  const fullPath = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  try {
    if (fs.existsSync(fullPath)) return fullPath;
  } catch {
    // Fall back to PATH lookup
  }
  return 'powershell.exe';
}

function getRegExePath() {
  const sysRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  const fullPath = path.join(sysRoot, 'System32', 'reg.exe');
  try {
    if (fs.existsSync(fullPath)) return fullPath;
  } catch {
    // Fall back to PATH lookup
  }
  return 'reg.exe';
}

function decodeConnectionKeyName(rawKey) {
  const str = String(rawKey || '').trim();
  if (!str) return '';
  // Windows stores HKCU\Printers\Connections subkeys as ",,ServerName,ShareName"
  if (str.startsWith(',,')) {
    const sep = str.indexOf(',', 2);
    if (sep > 2 && sep < str.length - 1) {
      const server = str.slice(2, sep).trim();
      const share = str.slice(sep + 1).trim();
      if (server && share) {
        return `\\\\${server}\\${share}`;
      }
    }
  }
  return str;
}

function isNetworkPrinterMeta({
  name,
  portName,
  description,
  shared,
  network,
  local,
  type,
  serverName,
  source,
}) {
  if (network === true) return true;
  if (local === false) return true;
  if (shared === true) return true;
  if (serverName && String(serverName).trim()) return true;
  if (typeof type === 'string' && /connection|network/i.test(type)) return true;
  if (typeof source === 'string' && source === 'reg-connections') return true;
  if (typeof name === 'string' && name.trim().startsWith('\\\\')) return true;

  const port = String(portName || '').trim();
  if (port && (NETWORK_PORT_RE.test(port) || NETWORK_TEXT_RE.test(port))) {
    return true;
  }

  const hay = `${name || ''} ${description || ''}`;
  return NETWORK_TEXT_RE.test(hay);
}

function parseJsonArraySafely(rawStdout) {
  const cleaned = String(rawStdout || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) return [];
  const tryParse = (text) => {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  };
  try {
    return tryParse(cleaned);
  } catch {
    // Extract JSON array/object if PowerShell emitted warnings or banners
    const firstBracket = cleaned.indexOf('[');
    const lastBracket = cleaned.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try {
        return tryParse(cleaned.slice(firstBracket, lastBracket + 1));
      } catch {
        // Try object slice below
      }
    }
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return tryParse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        return [];
      }
    }
    return [];
  }
}

function runRegQuery(args) {
  if (process.platform !== 'win32') return Promise.resolve('');
  return new Promise((resolve) => {
    execFile(
      getRegExePath(),
      ['query', ...args],
      { timeout: 4000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
      (_err, stdout) => {
        resolve(stdout ? String(stdout) : '');
      }
    );
  });
}

async function queryWindowsRegistryPrinters() {
  if (process.platform !== 'win32') return [];
  const [defaultOut, devicesOut, connectionsOut, hklmOut] = await Promise.all([
    runRegQuery(['HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Windows', '/v', 'Device']),
    runRegQuery(['HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Devices']),
    runRegQuery(['HKCU\\Printers\\Connections']),
    runRegQuery(['HKLM\\SYSTEM\\CurrentControlSet\\Control\\Print\\Printers']),
  ]);

  let defaultName = '';
  const defMatch = defaultOut.match(/^\s*Device\s+REG_SZ\s+(.+)$/im);
  if (defMatch && defMatch[1]) {
    defaultName = defMatch[1].split(',')[0].trim().toLowerCase();
  }

  const results = [];

  // HKCU\...\Devices: "Printer Name    REG_SZ    winspool,Ne01:" or port/URI
  for (const line of devicesOut.split(/\r?\n/)) {
    const m = line.match(/^\s*(.+?)\s+REG_SZ\s+(.+)$/i);
    if (!m) continue;
    const name = m[1].trim();
    if (!name || /^HKEY_/i.test(name)) continue;
    const valParts = m[2].split(',').map((s) => s.trim());
    const portHint = valParts[1] || '';
    results.push({
      name,
      portName: /^Ne\d+:$/i.test(portHint) ? '' : portHint,
      driverName: '',
      isDefault: Boolean(defaultName && name.toLowerCase() === defaultName),
      source: 'reg-devices',
    });
  }

  // HKCU\Printers\Connections: subkeys like ",,SERVER,ShareName" (per-user shared network printers)
  for (const line of connectionsOut.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!/^HKEY_.*\\Printers\\Connections\\/i.test(trimmed)) continue;
    const idx = trimmed.lastIndexOf('\\');
    if (idx === -1) continue;
    const subKey = trimmed.slice(idx + 1);
    const decoded = decodeConnectionKeyName(subKey);
    if (!decoded) continue;
    results.push({
      name: decoded,
      portName: decoded.startsWith('\\\\') ? decoded : '',
      driverName: '',
      network: true,
      local: false,
      shared: true,
      isDefault: Boolean(defaultName && decoded.toLowerCase() === defaultName),
      source: 'reg-connections',
    });
  }

  // HKLM\...\Print\Printers: every local/TCP-IP/WSD/wireless printer queue registered on machine
  for (const line of hklmOut.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!/^HKEY_.*\\Control\\Print\\Printers\\/i.test(trimmed)) continue;
    const rest = trimmed.replace(/^HKEY_.*\\Control\\Print\\Printers\\/i, '');
    if (!rest || rest.includes('\\')) continue;
    results.push({
      name: rest,
      portName: '',
      driverName: '',
      isDefault: Boolean(defaultName && rest.toLowerCase() === defaultName),
      source: 'reg-hklm',
    });
  }

  return results;
}

function queryWindowsSpoolerPrinters() {
  if (process.platform !== 'win32') return Promise.resolve([]);
  const psScript = [
    '$ErrorActionPreference = "SilentlyContinue"',
    '$ProgressPreference = "SilentlyContinue"',
    '$WarningPreference = "SilentlyContinue"',
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    '$items = New-Object System.Collections.Generic.List[object]',
    '$def = ""',
    'try { $def = [string]((Get-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Windows" -Name Device -ErrorAction SilentlyContinue).Device -split ",")[0] } catch {}',
    // 1. Get-Printer (PrintManagement module: local, TCP/IP, WSD, IPP, shared)
    'try {',
    '  Get-Printer -ErrorAction SilentlyContinue | ForEach-Object {',
    '    $items.Add([PSCustomObject]@{',
    '      name = [string]$_.Name',
    '      driverName = [string]$_.DriverName',
    '      portName = [string]$_.PortName',
    '      shared = [bool]$_.Shared',
    '      type = [string]$_.Type',
    '      status = [string]$_.PrinterStatus',
    '      isDefault = ($def -and $_.Name -eq $def)',
    '      serverName = [string]$_.ComputerName',
    '      shareName = [string]$_.ShareName',
    '      source = "get-printer"',
    '    })',
    '  }',
    '} catch {}',
    // 2. Win32_Printer via CIM (fallback to legacy WMI for older Windows 7/8/10)
    '$wmi = @()',
    'try { $wmi = @(Get-CimInstance -ClassName Win32_Printer -ErrorAction SilentlyContinue) } catch {}',
    'if ($wmi.Count -eq 0) { try { $wmi = @(Get-WmiObject -Class Win32_Printer -ErrorAction SilentlyContinue) } catch {} }',
    'foreach ($p in $wmi) {',
    '  if (-not $p.Name) { continue }',
    '  if ($p.Default -and -not $def) { $def = [string]$p.Name }',
    '  $items.Add([PSCustomObject]@{',
    '    name = [string]$p.Name',
    '    driverName = [string]$p.DriverName',
    '    portName = [string]$p.PortName',
    '    shared = [bool]$p.Shared',
    '    network = [bool]$p.Network',
    '    local = [bool]$p.Local',
    '    workOffline = [bool]$p.WorkOffline',
    '    status = $(if ($p.WorkOffline) { "Offline" } else { [string]$p.PrinterStatus })',
    '    isDefault = [bool]($p.Default -or ($def -and $p.Name -eq $def))',
    '    serverName = [string]$p.ServerName',
    '    shareName = [string]$p.ShareName',
    '    source = "win32-printer"',
    '  })',
    '}',
    // 3. Per-user shared network printer connections in Registry
    'try {',
    '  Get-ChildItem -Path "HKCU:\\Printers\\Connections" -ErrorAction SilentlyContinue | ForEach-Object {',
    '    $k = [string]$_.PSChildName',
    '    if ($k.StartsWith(",,")) {',
    '      $sep = $k.IndexOf(",", 2)',
    '      if ($sep -gt 2 -and $sep -lt ($k.Length - 1)) {',
    '        $srv = $k.Substring(2, $sep - 2).Trim()',
    '        $shr = $k.Substring($sep + 1).Trim()',
    '        if ($srv -and $shr) {',
    '          $unc = "\\\\" + $srv + "\\" + $shr',
    '          $items.Add([PSCustomObject]@{',
    '            name = $unc',
    '            portName = $unc',
    '            shared = $true',
    '            network = $true',
    '            local = $false',
    '            serverName = $srv',
    '            shareName = $shr',
    '            isDefault = ($def -and $unc -eq $def)',
    '            source = "reg-connections"',
    '          })',
    '        }',
    '      }',
    '    }',
    '  }',
    '} catch {}',
    'ConvertTo-Json -InputObject @($items) -Compress -Depth 3',
  ].join('\n');

  return new Promise((resolve) => {
    execFile(
      getPowerShellPath(),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      { timeout: 15000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (!stdout && err) {
          resolve([]);
          return;
        }
        resolve(parseJsonArraySafely(stdout));
      }
    );
  });
}

function sortPrinterEntries(list) {
  return list.sort((a, b) => {
    if (Boolean(a.isDefault) !== Boolean(b.isDefault)) return a.isDefault ? -1 : 1;
    const aVirt = VIRTUAL_PRINTER_RE.test(a.name || '');
    const bVirt = VIRTUAL_PRINTER_RE.test(b.name || '');
    if (aVirt !== bVirt) return aVirt ? 1 : -1;
    if (Boolean(a.isNetwork) !== Boolean(b.isNetwork)) return a.isNetwork ? -1 : 1;
    return String(a.displayName || a.name).localeCompare(String(b.displayName || b.name));
  });
}

function mergePrinterRecord(byKey, raw, preferName = false) {
  if (!raw || !raw.name) return;
  const trimmedName = String(raw.name).trim();
  if (!trimmedName) return;
  const key = trimmedName.toLowerCase();
  const existing = byKey.get(key);
  const netFlag = isNetworkPrinterMeta({
    name: trimmedName,
    portName: raw.portName || existing?.portName,
    description: raw.description || existing?.description || raw.driverName,
    shared: raw.shared,
    network: raw.network,
    local: raw.local,
    type: raw.type,
    serverName: raw.serverName || existing?.serverName,
    source: raw.source,
  });

  const nextName = preferName ? trimmedName : existing?.name || trimmedName;
  const nextDisplayName = preferName
    ? String(raw.displayName || trimmedName)
    : existing?.displayName || String(raw.displayName || trimmedName);

  const workOffline =
    typeof raw.workOffline === 'boolean'
      ? raw.workOffline
      : existing?.workOffline;

  const WIN32_STATUS_MAP = {
    '1': 'Other',
    '2': 'Unknown',
    '3': 'Ready',
    '4': 'Printing',
    '5': 'Warmup',
    '6': 'Stopped',
    '7': 'Offline',
  };
  const rawStatusRaw = String(raw.status ?? '').trim();
  const mappedStatus = WIN32_STATUS_MAP[rawStatusRaw] || rawStatusRaw;
  const existingStatus = String(existing?.status ?? '').trim();
  const mergedStatus =
    workOffline === true
      ? 'Offline'
      : existingStatus && existingStatus !== '0' && existingStatus !== 'Unknown' && /^[0-9]+$/.test(rawStatusRaw)
      ? existingStatus
      : mappedStatus && mappedStatus !== '0' && mappedStatus !== 'Unknown'
      ? mappedStatus
      : existingStatus || mappedStatus;

  byKey.set(key, {
    name: nextName,
    displayName: nextDisplayName,
    description: String(existing?.description || raw.description || raw.driverName || ''),
    portName: String(raw.portName || existing?.portName || ''),
    driverName: String(raw.driverName || existing?.driverName || ''),
    serverName: String(raw.serverName || existing?.serverName || ''),
    shareName: String(raw.shareName || existing?.shareName || ''),
    isDefault: Boolean(existing?.isDefault || raw.isDefault),
    isNetwork: Boolean(existing?.isNetwork || netFlag),
    workOffline: Boolean(workOffline),
    status: mergedStatus,
  });
}

async function listAllWindowsPrinters() {
  const electronPromise =
    printprepView && !printprepView.webContents.isDestroyed()
      ? printprepView.webContents.getPrintersAsync().catch(() => [])
      : Promise.resolve([]);
  const [electronList, registryList, spoolerList] = await Promise.all([
    electronPromise,
    queryWindowsRegistryPrinters().catch(() => []),
    queryWindowsSpoolerPrinters().catch(() => []),
  ]);

  const byKey = new Map();

  // 1. Electron list (baseline)
  for (const ep of electronList) {
    if (!ep || !ep.name) continue;
    const portHint =
      (ep.options && (ep.options['device-uri'] || ep.options['printer-uri-supported'])) || '';
    mergePrinterRecord(
      byKey,
      {
        name: String(ep.name),
        displayName: String(ep.displayName || ep.name),
        description: String(ep.description || ''),
        portName: String(portHint),
        isDefault: Boolean(ep.isDefault),
        status: String(ep.status ?? ''),
        source: 'electron',
      },
      false
    );
  }

  // 2. Fast Windows Registry list (guarantees per-user shared & installed queues even if PS fails)
  for (const rp of registryList) {
    mergePrinterRecord(byKey, rp, false);
  }

  // 3. Authoritative Windows Spooler list (Get-Printer + Win32_Printer CIM/WMI + Connections)
  //    Prefer spooler's exact Name casing so Electron webContents.print({ deviceName }) matches Windows exactly.
  for (const sp of spoolerList) {
    mergePrinterRecord(byKey, sp, sp.source === 'get-printer' || sp.source === 'win32-printer');
  }

  return sortPrinterEntries(Array.from(byKey.values()));
}

ipcMain.handle('printprep:list-printers', async () => {
  try {
    return await listAllWindowsPrinters();
  } catch {
    return [];
  }
});

let printCallInProgress = false;

function runElectronPrintAttempt(printOptions) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    try {
      printprepView.webContents.print(printOptions, (success, failureReason) => {
        const elapsedMs = Date.now() - startedAt;
        if (success) {
          resolve({ ok: true, elapsedMs });
          return;
        }
        const rawReason = String(failureReason || '').trim();
        const lower = rawReason.toLowerCase();
        // Only treat an explicit "cancel" string as user cancellation; empty string on fast failure means Win32 dialog did not open
        if (lower.includes('cancel') && elapsedMs >= 300) {
          resolve({ ok: false, error: 'CANCELLED', elapsedMs });
          return;
        }
        resolve({ ok: false, error: rawReason || 'PRINT_DIALOG_FAILED', elapsedMs });
      });
    } catch (err) {
      resolve({
        ok: false,
        error: err && err.message ? err.message : 'PRINT_FAILED',
        elapsedMs: Date.now() - startedAt,
      });
    }
  });
}

function normalizeElectronPageSize(raw) {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'A3') return 'A3';
  if (upper === 'A4') return 'A4';
  if (upper === 'A5') return 'A5';
  if (upper === 'LEGAL') return 'Legal';
  if (upper === 'LETTER') return 'Letter';
  if (upper === 'TABLOID') return 'Tabloid';
  return '';
}

function mapWinDuplexMode(duplexMode) {
  if (duplexMode === 'longEdge') return 'TwoSidedLongEdge';
  if (duplexMode === 'shortEdge') return 'TwoSidedShortEdge';
  if (duplexMode === 'simplex') return 'OneSided';
  return '';
}

function readWindowsDuplexMode(printerName) {
  if (process.platform !== 'win32' || !printerName) return Promise.resolve('');
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '(Get-PrintConfiguration -PrinterName $env:PPS_PRINTER -ErrorAction Stop).DuplexingMode',
      ],
      {
        env: { ...process.env, PPS_PRINTER: printerName },
        timeout: 5000,
        windowsHide: true,
      },
      (err, stdout) => {
        if (err) {
          resolve('');
          return;
        }
        const val = String(stdout || '').trim();
        if (val === 'OneSided' || val === 'TwoSidedLongEdge' || val === 'TwoSidedShortEdge') {
          resolve(val);
        } else {
          resolve('');
        }
      }
    );
  });
}

function setWindowsDuplexMode(printerName, winMode) {
  if (process.platform !== 'win32' || !printerName || !winMode) return Promise.resolve(false);
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Set-PrintConfiguration -PrinterName $env:PPS_PRINTER -DuplexingMode $env:PPS_DUPLEX -ErrorAction Stop',
      ],
      {
        env: { ...process.env, PPS_PRINTER: printerName, PPS_DUPLEX: winMode },
        timeout: 6000,
        windowsHide: true,
      },
      (err) => {
        resolve(!err);
      }
    );
  });
}

ipcMain.handle('printprep:print-to-device', async (_event, opts = {}) => {
  if (!printprepView || printprepView.webContents.isDestroyed()) {
    return { ok: false, error: 'WINDOW_NOT_READY' };
  }
  if (printCallInProgress) {
    return { ok: false, error: 'PRINT_BUSY' };
  }
  printCallInProgress = true;
  let deviceName = '';
  let previousWinDuplex = '';
  let needsDuplexRestore = false;
  try {
    deviceName = typeof opts.deviceName === 'string' ? opts.deviceName.trim() : '';
    const silent = Boolean(opts.silent && deviceName);
    const color = typeof opts.color === 'boolean' ? opts.color : true;
    const pageSize = normalizeElectronPageSize(opts.pageSize);

    // Ensure the main window & printprep WebContentsView own focus so the Windows print dialog opens in front on the first click
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    if (!printprepView.webContents.isDestroyed()) {
      printprepView.webContents.focus();
    }

    // Brief settle lets React finish closing PrintModal & painting sheets before Win32 opens the print dialog
    await new Promise((r) => setTimeout(r, 40));
    if (!printprepView || printprepView.webContents.isDestroyed()) {
      return { ok: false, error: 'WINDOW_NOT_READY' };
    }

    const rawDuplex = typeof opts.duplexMode === 'string' ? opts.duplexMode.trim() : '';
    const duplexMode =
      rawDuplex === 'simplex' || rawDuplex === 'shortEdge' || rawDuplex === 'longEdge'
        ? rawDuplex
        : '';
    const rawCopies = Number(opts.copies);
    const copies = Number.isFinite(rawCopies)
      ? Math.max(1, Math.min(50, Math.round(rawCopies)))
      : 1;
    const hasLandscape = typeof opts.landscape === 'boolean';
    const landscape = hasLandscape ? opts.landscape : undefined;

    // Many Windows auto-duplex drivers (Pantum, HP, Canon, Epson) ignore Chromium's silent duplexMode
    // unless the Windows PrintConfiguration matches. Switch it temporarily for this job and restore after spooling.
    if (silent && deviceName && duplexMode && process.platform === 'win32') {
      const targetWinDuplex = mapWinDuplexMode(duplexMode);
      if (targetWinDuplex) {
        previousWinDuplex = await readWindowsDuplexMode(deviceName);
        if (previousWinDuplex && previousWinDuplex !== targetWinDuplex) {
          const switched = await setWindowsDuplexMode(deviceName, targetWinDuplex);
          if (switched) {
            needsDuplexRestore = true;
          }
        }
      }
    }

    const printOptions = {
      silent,
      printBackground: true,
      color,
      copies,
      margins: { marginType: 'none' },
    };
    if (!duplexMode) {
      printOptions.dpi = { horizontal: 300, vertical: 300 };
    }
    if (deviceName) {
      printOptions.deviceName = deviceName;
    }
    if (pageSize) {
      printOptions.pageSize = pageSize;
    }
    if (hasLandscape) {
      printOptions.landscape = landscape;
    }
    if (duplexMode) {
      printOptions.duplexMode = duplexMode;
    }

    let result = await runElectronPrintAttempt(printOptions);

    // Retry once with minimal options if driver rejected an optional parameter on first call
    if (!result.ok && result.error !== 'CANCELLED') {
      await new Promise((r) => setTimeout(r, 80));
      if (!printprepView || printprepView.webContents.isDestroyed()) {
        return { ok: false, error: 'WINDOW_NOT_READY' };
      }
      printprepView.webContents.focus();
      const fallbackOpts = {
        silent: silent && Boolean(deviceName),
        printBackground: true,
        color,
        copies,
        margins: { marginType: 'none' },
      };
      if (silent && deviceName) {
        fallbackOpts.deviceName = deviceName;
      }
      if (pageSize) {
        fallbackOpts.pageSize = pageSize;
      }
      if (hasLandscape) {
        fallbackOpts.landscape = landscape;
      }
      if (duplexMode) {
        fallbackOpts.duplexMode = duplexMode;
      }
      result = await runElectronPrintAttempt(fallbackOpts);

      // Final retry without duplexMode only for simplex (never silently print double-sided jobs as simplex)
      if (!result.ok && result.error !== 'CANCELLED' && duplexMode === 'simplex') {
        delete fallbackOpts.duplexMode;
        result = await runElectronPrintAttempt(fallbackOpts);
      }
    }

    return { ok: result.ok, ...(result.error ? { error: result.error } : {}) };
  } finally {
    if (needsDuplexRestore && deviceName && previousWinDuplex) {
      // Allow Windows spooler to latch this job's DEVMODE before restoring the printer's previous duplex setting
      await new Promise((r) => setTimeout(r, 800));
      await setWindowsDuplexMode(deviceName, previousWinDuplex);
    }
    printCallInProgress = false;
  }
});

function sanitizeWordExt(fileName) {
  const lower = String(fileName || '').toLowerCase();
  if (lower.endsWith('.doc') && !lower.endsWith('.docx')) return '.doc';
  return '.docx';
}

function decodePayloadBuffer(payload) {
  if (!payload || typeof payload !== 'object') return null;
  if (typeof payload.bytesBase64 === 'string' && payload.bytesBase64.length > 0) {
    return Buffer.from(payload.bytesBase64, 'base64');
  }
  if (Buffer.isBuffer(payload.bytes)) return payload.bytes;
  if (payload.bytes instanceof Uint8Array) {
    return Buffer.from(payload.bytes.buffer, payload.bytes.byteOffset, payload.bytes.byteLength);
  }
  return null;
}

function isPasswordProtectedDocxBuffer(buf, ext) {
  if (ext !== '.docx' || !buf || buf.byteLength < 8) return false;
  // Encrypted .docx uses OLE2 Compound File header (D0 CF 11 E0 A1 B1 1A E1) instead of ZIP (50 4B 03 04)
  return (
    buf[0] === 0xd0 &&
    buf[1] === 0xcf &&
    buf[2] === 0x11 &&
    buf[3] === 0xe0 &&
    buf[4] === 0xa1 &&
    buf[5] === 0xb1 &&
    buf[6] === 0x1a &&
    buf[7] === 0xe1
  );
}

function resolvePowerShellBinary() {
  if (process.platform === 'win32') {
    const sysRoot = process.env.SystemRoot || 'C:\\Windows';
    const full = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    if (fs.existsSync(full)) return full;
  }
  return 'powershell.exe';
}

function convertWithMsWord(inPath, outPath, scriptPath) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve({ ok: false, error: 'WORD_NOT_FOUND', message: 'Not Windows' });
      return;
    }

    const psLines = [
      "$ErrorActionPreference = 'Stop'",
      '$word = $null',
      '$doc = $null',
      'try {',
      '  $inFile = $env:PP_IN_FILE',
      '  $outFile = $env:PP_OUT_PDF',
      '  try { Unblock-File -LiteralPath $inFile -ErrorAction SilentlyContinue } catch {}',
      '  $word = New-Object -ComObject Word.Application',
      '  $word.Visible = $false',
      '  $word.DisplayAlerts = 0',
      '  try { $word.AutomationSecurity = 3 } catch {}',
      '  $doc = $word.Documents.Open($inFile, $false, $true, $false)',
      '  $saved = $false',
      '  try {',
      '    $doc.ExportAsFixedFormat($outFile, 17)',
      '    $saved = Test-Path -LiteralPath $outFile',
      '  } catch {',
      '    $saved = $false',
      '  }',
      '  if (-not $saved) {',
      '    $outObj = [string]$outFile',
      '    $fmtPdf = 17',
      '    try {',
      '      $doc.SaveAs2([ref]$outObj, [ref]$fmtPdf)',
      '      $saved = Test-Path -LiteralPath $outFile',
      '    } catch {',
      '      $doc.SaveAs([ref]$outObj, [ref]$fmtPdf)',
      '      $saved = Test-Path -LiteralPath $outFile',
      '    }',
      '  }',
      '  if (-not $saved) {',
      "    throw 'PDF output file was not created by MS Word'",
      '  }',
      '} finally {',
      '  if ($null -ne $doc) {',
      '    try { $doc.Close(0) | Out-Null } catch { try { $doc.Close([ref]0) | Out-Null } catch {} }',
      '    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc) } catch {}',
      '  }',
      '  if ($null -ne $word) {',
      '    try { $word.Quit(0) | Out-Null } catch { try { $word.Quit([ref]0) | Out-Null } catch {} }',
      '    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) } catch {}',
      '  }',
      '  [GC]::Collect()',
      '  [GC]::WaitForPendingFinalizers()',
      '}',
    ].join('\r\n');

    try {
      fs.writeFileSync(scriptPath, psLines, 'utf8');
    } catch (writeErr) {
      resolve({
        ok: false,
        error: 'WORD_CONVERT_FAILED',
        message: writeErr instanceof Error ? writeErr.message.slice(0, 200) : 'Script write error',
      });
      return;
    }

    const psBin = resolvePowerShellBinary();
    execFile(
      psBin,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      {
        env: { ...process.env, PP_IN_FILE: inPath, PP_OUT_PDF: outPath },
        timeout: 60_000,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
      },
      (err, _stdout, stderr) => {
        if (err) {
          const msg = `${stderr || ''} ${err.message || ''}`.trim();
          if (/password|encrypted/i.test(msg)) {
            resolve({ ok: false, error: 'WORD_PASSWORD_PROTECTED', message: msg.slice(0, 220) });
            return;
          }
          if (/Retrieving the COM class factory|80040154|Cannot create ActiveX|Invalid class string/i.test(msg)) {
            resolve({ ok: false, error: 'WORD_NOT_FOUND', message: msg.slice(0, 220) });
            return;
          }
          resolve({ ok: false, error: 'WORD_CONVERT_FAILED', message: msg.slice(0, 220) });
          return;
        }
        if (!fs.existsSync(outPath)) {
          resolve({ ok: false, error: 'WORD_CONVERT_FAILED', message: 'PDF output missing' });
          return;
        }
        resolve({ ok: true, engine: 'word' });
      }
    );
  });
}

function findLibreOfficeBinary() {
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
          'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
          'soffice.exe',
        ]
      : ['soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice'];
  for (const bin of candidates) {
    if (bin.includes(path.sep) || bin.includes('/')) {
      if (fs.existsSync(bin)) return bin;
    } else {
      return bin;
    }
  }
  return null;
}

function convertWithLibreOffice(inPath, outDir, expectedOutPath) {
  return new Promise((resolve) => {
    const bin = findLibreOfficeBinary();
    if (!bin) {
      resolve({ ok: false, error: 'WORD_NOT_FOUND', message: 'LibreOffice not found' });
      return;
    }
    execFile(
      bin,
      ['--headless', '--convert-to', 'pdf', '--outdir', outDir, inPath],
      { timeout: 60_000, maxBuffer: 2 * 1024 * 1024, windowsHide: true },
      (err, _stdout, stderr) => {
        if (err || !fs.existsSync(expectedOutPath)) {
          resolve({
            ok: false,
            error: 'WORD_CONVERT_FAILED',
            message: String(stderr || (err && err.message) || 'LibreOffice failed').slice(0, 200),
          });
          return;
        }
        resolve({ ok: true, engine: 'libreoffice' });
      }
    );
  });
}

ipcMain.handle('printprep:convert-word-to-pdf', async (_event, payload) => {
  const rawBuffer = decodePayloadBuffer(payload);
  if (!rawBuffer || rawBuffer.byteLength === 0 || rawBuffer.byteLength > MAX_BRIDGE_BYTES) {
    return { ok: false, error: 'INVALID_WORD_FILE' };
  }

  const origName = String((payload && payload.fileName) || 'document.docx');
  const ext = sanitizeWordExt(origName);
  if (isPasswordProtectedDocxBuffer(rawBuffer, ext)) {
    return { ok: false, error: 'WORD_PASSWORD_PROTECTED', message: 'Encrypted Word document' };
  }

  const baseTitle = path.basename(origName, path.extname(origName)).trim() || 'document';
  const tempDir = path.join(os.tmpdir(), 'printprep-word');
  const token = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const inPath = path.join(tempDir, `job-${token}${ext}`);
  const outPath = path.join(tempDir, `job-${token}.pdf`);
  const scriptPath = path.join(tempDir, `job-${token}.ps1`);

  try {
    await fs.promises.mkdir(tempDir, { recursive: true });
    await fs.promises.writeFile(inPath, rawBuffer);

    let conv = await convertWithMsWord(inPath, outPath, scriptPath);
    if (!conv.ok && conv.error !== 'WORD_PASSWORD_PROTECTED') {
      const fallback = await convertWithLibreOffice(inPath, tempDir, outPath);
      if (fallback.ok) {
        conv = fallback;
      }
    }

    if (!conv.ok) {
      return {
        ok: false,
        error: conv.error || 'WORD_CONVERT_FAILED',
        ...(conv.message ? { message: conv.message } : {}),
      };
    }

    const pdfBuffer = await fs.promises.readFile(outPath);
    if (pdfBuffer.byteLength === 0) {
      return { ok: false, error: 'WORD_CONVERT_FAILED', message: 'Empty PDF output' };
    }

    return {
      ok: true,
      fileName: `${baseTitle}.pdf`,
      pdfBase64: pdfBuffer.toString('base64'),
      engine: conv.engine,
    };
  } catch (err) {
    return {
      ok: false,
      error: 'WORD_CONVERT_FAILED',
      message: err instanceof Error ? err.message.slice(0, 200) : 'Conversion error',
    };
  } finally {
    await Promise.allSettled([
      fs.promises.unlink(inPath),
      fs.promises.unlink(outPath),
      fs.promises.unlink(scriptPath),
    ]);
  }
});

ipcMain.handle('printprep:open-word-file', async (_event, payload) => {
  const rawBuffer = decodePayloadBuffer(payload);
  if (!rawBuffer || rawBuffer.byteLength === 0 || rawBuffer.byteLength > MAX_BRIDGE_BYTES) {
    return { ok: false, error: 'INVALID_WORD_FILE' };
  }
  const origName = String((payload && payload.fileName) || 'document.docx');
  const ext = sanitizeWordExt(origName);
  const safeStem =
    path
      .basename(origName, path.extname(origName))
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .trim()
      .slice(0, 100) || 'document';
  const downloadsDir = getDownloadsDir();
  const savePath = getUniqueFilePath(downloadsDir, `${safeStem}${ext}`);
  try {
    await fs.promises.mkdir(downloadsDir, { recursive: true });
    await fs.promises.writeFile(savePath, rawBuffer);
    const openErr = await shell.openPath(savePath);
    if (openErr) {
      return { ok: false, error: 'OPEN_FAILED', message: openErr, savedPath: savePath };
    }
    return { ok: true, savedPath: savePath };
  } catch (err) {
    return {
      ok: false,
      error: 'OPEN_FAILED',
      message: err instanceof Error ? err.message : 'Save failed',
    };
  }
});

function findAdobeReaderBinary() {
  if (process.platform !== 'win32') return null;
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const candidates = [
    path.join(programFiles, 'Adobe', 'Acrobat DC', 'Acrobat', 'Acrobat.exe'),
    path.join(programFilesX86, 'Adobe', 'Acrobat Reader DC', 'Reader', 'AcroRd32.exe'),
    path.join(programFiles, 'Adobe', 'Acrobat Reader DC', 'Reader', 'AcroRd32.exe'),
    path.join(programFilesX86, 'Adobe', 'Acrobat', 'Acrobat', 'Acrobat.exe'),
    path.join(programFiles, 'Adobe', 'Acrobat', 'Acrobat', 'Acrobat.exe'),
    path.join(programFilesX86, 'Adobe', 'Reader 11.0', 'Reader', 'AcroRd32.exe'),
  ];
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }
  return null;
}

ipcMain.handle('printprep:open-pdf-external', async (_event, payload) => {
  const rawBuffer = decodePayloadBuffer(payload);
  if (!rawBuffer || rawBuffer.byteLength === 0 || rawBuffer.byteLength > MAX_BRIDGE_BYTES) {
    return { ok: false, error: 'INVALID_PDF_FILE' };
  }
  const origName = String((payload && payload.fileName) || 'certificate.pdf');
  const safeStem =
    path
      .basename(origName, path.extname(origName))
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .trim()
      .slice(0, 100) || 'certificate';
  const downloadsDir = getDownloadsDir();
  const savePath = getUniqueFilePath(downloadsDir, `${safeStem}.pdf`);
  try {
    await fs.promises.mkdir(downloadsDir, { recursive: true });
    await fs.promises.writeFile(savePath, rawBuffer);

    const adobeBin = findAdobeReaderBinary();
    if (adobeBin) {
      try {
        const child = spawn(adobeBin, [savePath], {
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
        });
        child.unref();
        return { ok: true, viewer: 'adobe', savedPath: savePath };
      } catch {
        // Fall through to OS default PDF viewer
      }
    }

    const openErr = await shell.openPath(savePath);
    if (openErr) {
      return { ok: false, error: 'OPEN_FAILED', message: openErr, savedPath: savePath };
    }
    return { ok: true, viewer: 'default', savedPath: savePath };
  } catch (err) {
    return {
      ok: false,
      error: 'OPEN_FAILED',
      message: err instanceof Error ? err.message : 'Save failed',
    };
  }
});

async function readActiveWhatsAppChatName() {
  if (!whatsappView || whatsappView.webContents.isDestroyed()) return '';
  try {
    const name = await whatsappView.webContents.executeJavaScript(`
      (() => {
        const main = document.querySelector('#main');
        if (!main) return '';
        const header = main.querySelector('header');
        if (!header) return '';
        const bad = /^(online|typing\\.{0,3}|recording audio\\.{0,3}|click here for contact info|last seen.*|select messages)$/i;
        const candidates = [
          header.querySelector('[data-testid="conversation-info-header-chat-title"]'),
          header.querySelector('span[dir="auto"][title]'),
          header.querySelector('h2'),
          header.querySelector('div[role="button"] span[dir="auto"]'),
          header.querySelector('span[title]'),
          header.querySelector('span[dir="auto"]'),
        ];
        for (const el of candidates) {
          const raw = (el?.getAttribute?.('title') || el?.textContent || '').trim();
          if (raw && !bad.test(raw)) return raw.slice(0, 60);
        }
        return '';
      })()
    `);
    return typeof name === 'string' ? name.trim() : '';
  } catch {
    return '';
  }
}

async function grabWhatsAppChatFiles({ autoMode = false, expectedUnreadCount = 0 } = {}) {
  if (waGrabInProgress) return { ok: false, reason: 'BUSY' };
  if (!whatsappView || whatsappView.webContents.isDestroyed()) {
    return { ok: false, reason: 'WA_NOT_READY' };
  }
  waGrabInProgress = true;
  try {
    const isAutoMode = Boolean(autoMode);
    const unreadHint = isAutoMode ? Math.max(0, Math.min(20, Number(expectedUnreadCount) || 0)) : 0;
    const skipIds = isAutoMode ? Array.from(waGrabbedMsgIds) : [];
    const result = await whatsappView.webContents.executeJavaScript(
      `
      (async () => {
        const isAutoMode = ${isAutoMode ? 'true' : 'false'};
        const unreadHint = ${unreadHint};
        const skipSet = new Set(${JSON.stringify(skipIds)});
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const main = document.querySelector('#main');
        if (!main) return { ok: false, reason: 'NO_CHAT_OPEN' };

        const header = main.querySelector('header');
        const badTitleRe = /^(online|typing\\.{0,3}|recording audio\\.{0,3}|click here for contact info|last seen.*|select messages)$/i;
        let chatName = 'WhatsApp Chat';
        if (header) {
          const titleCandidates = [
            header.querySelector('[data-testid="conversation-info-header-chat-title"]'),
            header.querySelector('span[dir="auto"][title]'),
            header.querySelector('h2'),
            header.querySelector('div[role="button"] span[dir="auto"]'),
            header.querySelector('span[title]'),
            header.querySelector('span[dir="auto"]'),
          ];
          for (const tc of titleCandidates) {
            const raw = (tc?.getAttribute?.('title') || tc?.textContent || '').trim();
            if (raw && !badTitleRe.test(raw)) {
              chatName = raw.slice(0, 60);
              break;
            }
          }
        }

        // Collect real message rows (preferring innermost unique message containers)
        let rows = Array.from(main.querySelectorAll('div[role="row"]'));
        if (rows.length === 0) {
          rows = Array.from(main.querySelectorAll('div.message-in, div.message-out'));
        }
        if (rows.length === 0) {
          rows = Array.from(main.querySelectorAll('[data-id]')).filter(
            (el) => !el.parentElement?.closest('[data-id]')
          );
        }
        const recentRows = rows.slice(-24);

        const DOC_EXT_RE = /\\.(pdf|docx?|xlsx?|csv|pptx?|rtf|odt|ods)\\b/i;
        const DOC_HINT_RE = /\\b(pdf|docx?|xlsx?|pptx?|csv)\\b[\\s\\S]{0,40}\\b(pages?|kb|mb|bytes)\\b|\\b(pages?|kb|mb)\\b[\\s\\S]{0,40}\\b(pdf|docx?|xlsx?|pptx?|csv)\\b/i;
        const MENU_DL_RE = /^(download|save as|save|பதிவிறக்கு|பதிவிறக்கம்)$/i;

        const fireClick = (el) => {
          if (!el) return false;
          try {
            const rect = el.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
            el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
            el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
            el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
            el.click();
            return true;
          } catch {
            try {
              el.click();
              return true;
            } catch {
              return false;
            }
          }
        };

        const fireHover = (el) => {
          if (!el) return;
          try {
            const rect = el.getBoundingClientRect();
            const cx = rect.left + Math.max(4, rect.width - 24);
            const cy = rect.top + Math.min(20, rect.height / 2);
            const opts = { bubbles: true, cancelable: true, clientX: cx, clientY: cy, view: window };
            el.dispatchEvent(new PointerEvent('pointerover', opts));
            el.dispatchEvent(new MouseEvent('mouseover', opts));
            el.dispatchEvent(new PointerEvent('pointerenter', { ...opts, bubbles: false }));
            el.dispatchEvent(new MouseEvent('mouseenter', { ...opts, bubbles: false }));
            el.dispatchEvent(new MouseEvent('mousemove', opts));
          } catch {}
        };

        const closeOpenMenu = () => {
          try {
            const target = document.activeElement || document.body;
            target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }));
            document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }));
          } catch {}
        };

        const hasDownloadSignal = (el) => {
          if (!el) return false;
          const icon = (el.getAttribute('data-icon') || '').toLowerCase();
          if (icon.includes('download')) return true;
          const aria = (el.getAttribute('aria-label') || '').toLowerCase();
          const title = (el.getAttribute('title') || '').toLowerCase();
          const testId = (el.getAttribute('data-testid') || '').toLowerCase();
          if (
            aria.includes('download') ||
            aria.includes('பதிவிற') ||
            title.includes('download') ||
            testId.includes('download')
          ) {
            return true;
          }
          const svgTitle = (el.querySelector('title')?.textContent || '').toLowerCase();
          if (svgTitle.includes('download')) return true;
          return false;
        };

        const isVoiceOrAudioRow = (row) => {
          return Boolean(
            row.querySelector('[data-icon*="ptt"], [data-icon*="audio-play"], [data-testid*="audio-play"], audio')
          );
        };

        // Method 1: Small explicit inline Download icon button ONLY (never whole bubble/card)
        const findInlineDownloadButton = (row) => {
          if (isVoiceOrAudioRow(row)) return null;
          const selectors = [
            '[data-icon*="download"]',
            'button[aria-label*="download" i]',
            '[role="button"][aria-label*="download" i]',
            'button[title*="download" i]',
            '[role="button"][title*="download" i]',
            '[data-testid*="download"]',
            'button[aria-label*="பதிவிற"]',
            '[role="button"][aria-label*="பதிவிற"]',
          ].join(',');
          const candidates = Array.from(row.querySelectorAll(selectors));
          for (const svgTitle of Array.from(row.querySelectorAll('svg title'))) {
            if ((svgTitle.textContent || '').toLowerCase().includes('download')) {
              const wrap = svgTitle.closest('button, [role="button"], span[data-icon]') || svgTitle.parentElement;
              if (wrap) candidates.push(wrap);
            }
          }
          for (const node of candidates) {
            if (!hasDownloadSignal(node)) continue;
            if (node.closest('header, footer')) continue;
            const target = node.closest('button, [role="button"]') || node;
            const rect = target.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) continue;
            if (rect.width > 120 || rect.height > 120) continue;
            return target;
          }
          return null;
        };

        const isLikelyDocumentRow = (row) => {
          if (isVoiceOrAudioRow(row)) return false;
          if (
            row.querySelector(
              '[data-testid*="document"], [data-icon*="document"], [data-icon*="doc-"], [data-icon*="pdf"], [data-icon*="xls"], [aria-label*="document" i]'
            )
          ) {
            return true;
          }
          const titledEls = Array.from(row.querySelectorAll('[title]'));
          for (const el of titledEls) {
            const t = el.getAttribute('title') || '';
            if (DOC_EXT_RE.test(t)) return true;
          }
          const txt = (row.innerText || row.textContent || '').slice(0, 400);
          return DOC_EXT_RE.test(txt) || DOC_HINT_RE.test(txt);
        };

        const findChevronMenuButton = (row) => {
          const selectors = [
            '[data-icon*="down-context"]',
            '[data-icon*="chevron-down"]',
            '[data-icon*="angle-down"]',
            '[data-testid*="down-context"]',
            '[data-testid*="msg-menu"]',
            '[aria-label*="context menu" i]',
            '[aria-label*="open menu" i]',
            'button[aria-label="Menu" i]',
            '[role="button"][aria-label="Menu" i]',
            'button[aria-label="Options" i]',
            '[role="button"][aria-label="Options" i]',
          ].join(',');
          const nodes = Array.from(row.querySelectorAll(selectors));
          for (const node of nodes) {
            if (node.closest('header, footer')) continue;
            const target = node.closest('button, [role="button"]') || node;
            const rect = target.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) continue;
            if (rect.width > 56 || rect.height > 56) continue;
            return target;
          }
          return null;
        };

        const findMenuDownloadItem = () => {
          const sidePane = document.querySelector('#pane-side');
          const menuContainers = Array.from(
            document.querySelectorAll('[role="menu"], [role="application"], [data-testid*="dropdown"], [data-testid*="menu"], [data-animate-dropdown-item], ul')
          );
          const candidatePool = [];
          for (const box of menuContainers) {
            if (sidePane && sidePane.contains(box)) continue;
            const items = box.querySelectorAll('[role="menuitem"], [role="button"], button, li, div[aria-label]');
            for (const it of items) candidatePool.push(it);
            if (box.getAttribute('data-animate-dropdown-item') !== null) {
              candidatePool.push(box);
            }
          }
          // Fallback: check body-level floating buttons outside #pane-side and #main header/footer
          for (const it of candidatePool) {
            const rect = it.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0 || rect.height > 72 || rect.width > 320) continue;
            const label = (it.getAttribute('aria-label') || '').trim();
            const text = (it.innerText || it.textContent || '').replace(/\\s+/g, ' ').trim();
            if (MENU_DL_RE.test(label) || MENU_DL_RE.test(text)) {
              return it.closest('[role="menuitem"], [role="button"], button, li') || it;
            }
          }
          return null;
        };

        // Method 2: Hover doc message -> open tiny chevron context menu -> click "Download"
        // (Downloads cached/already-downloaded PDFs cleanly via will-download, NEVER opening WA preview!)
        const triggerDocContextMenuDownload = async (row) => {
          const hoverTarget = row.querySelector('div.message-in, div.message-out, [data-testid="msg-container"]') || row;
          let chevron = findChevronMenuButton(row);
          if (!chevron) {
            try {
              row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            } catch {}
            fireHover(row);
            fireHover(hoverTarget);
            for (let step = 0; step < 9; step++) {
              await sleep(25);
              chevron = findChevronMenuButton(row);
              if (chevron) break;
              if (step === 3) {
                fireHover(hoverTarget);
              }
            }
          }
          if (!chevron) return false;
          fireClick(chevron);

          let dlItem = null;
          for (let step = 0; step < 16; step++) {
            await sleep(25);
            dlItem = findMenuDownloadItem();
            if (dlItem) break;
          }
          if (dlItem) {
            fireClick(dlItem);
            await sleep(45);
            return true;
          }
          closeOpenMenu();
          await sleep(20);
          return false;
        };

        const inlineDocTargets = [];
        const contextDocTargets = [];
        const imgEntries = [];
        const succeededMeta = [];
        const seenBlobSrcs = new Set();

        const getRowMsgId = (row, idx) => {
          const idHolder = row.hasAttribute('data-id') ? row : row.querySelector('[data-id]');
          const rawId = idHolder && idHolder.getAttribute('data-id');
          if (rawId) return rawId;
          const txt = (row.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 32);
          return 'row_' + idx + '_' + txt;
        };

        // --- STRICT "NEW CUSTOMER FILES ONLY" CHECK FOR AUTO-GRAB ---
        const isSelfChat = /\\(you\\)$/i.test(chatName) || /^you$/i.test(chatName) || /\\(நீங்கள்\\)/i.test(chatName);
        const now = new Date();
        const nowYear = now.getFullYear();
        const nowMonth = now.getMonth() + 1;
        const nowDay = now.getDate();
        const nowMin = now.getHours() * 60 + now.getMinutes();

        const TODAY_CHIP_RE = /^(today|இன்று)$/i;
        const OLDER_WORD_RE = /^(yesterday|நேற்று|monday|tuesday|wednesday|thursday|friday|saturday|sunday|திங்கள்|செவ்வாய்|புதன்|வியாழன்|வெள்ளி|சனி|ஞாயிறு)$/i;
        const NUMERIC_DATE_RE = /^(\\d{1,2})[\\/\\-.](\\d{1,2})[\\/\\-.](\\d{2,4})$/;
        const MONTH_DATE_RE = /^(\\d{1,2})\\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)/i;
        const UNREAD_BANNER_RE = /^(\\d+\\s+)?unread\\s+messages?$|^படிக்காத\\s+செய்தி/i;
        const PRE_PLAIN_RE = /^\\[(\\d{1,2}):(\\d{2})(?:\\s*([ap]\\.?m\\.?))?,\\s*(\\d{1,2})[\\/\\-.](\\d{1,2})[\\/\\-.](\\d{2,4})\\]/i;
        const TIME_ONLY_RE = /^(\\d{1,2}):(\\d{2})(?:\\s*([ap]\\.?m\\.?))?$/i;

        const isTodayNumericDate = (a, b, yrRaw) => {
          const yr = yrRaw < 100 ? 2000 + yrRaw : yrRaw;
          if (yr !== nowYear) return false;
          return (a === nowDay && b === nowMonth) || (a === nowMonth && b === nowDay);
        };

        const parseClockMin = (hhRaw, mmRaw, ampmRaw) => {
          let hh = parseInt(hhRaw, 10);
          const mm = parseInt(mmRaw, 10);
          if (Number.isNaN(hh) || Number.isNaN(mm) || mm < 0 || mm > 59) return null;
          if (ampmRaw) {
            const ap = ampmRaw.replace(/\\./g, '').toLowerCase();
            if (ap === 'pm' && hh < 12) hh += 12;
            if (ap === 'am' && hh === 12) hh = 0;
          }
          if (hh < 0 || hh > 23) return null;
          return hh * 60 + mm;
        };

        const classifyDateChip = (txt) => {
          if (!txt || txt.length > 36) return '';
          if (TODAY_CHIP_RE.test(txt)) return 'today';
          if (OLDER_WORD_RE.test(txt)) return 'older';
          const numM = txt.match(NUMERIC_DATE_RE);
          if (numM) {
            return isTodayNumericDate(parseInt(numM[1], 10), parseInt(numM[2], 10), parseInt(numM[3], 10))
              ? 'today'
              : 'older';
          }
          const monM = txt.match(MONTH_DATE_RE);
          if (monM) {
            const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
            const mIdx = months.indexOf(monM[2].slice(0, 3).toLowerCase()) + 1;
            const dNum = parseInt(monM[1], 10);
            return dNum === nowDay && mIdx === nowMonth ? 'today' : 'older';
          }
          return '';
        };

        // Find WhatsApp's "X UNREAD MESSAGES" divider if currently rendered inside #main
        let unreadBannerEl = null;
        if (isAutoMode) {
          const allBannerCands = Array.from(main.querySelectorAll('div, span'));
          for (let b = allBannerCands.length - 1; b >= 0; b--) {
            const el = allBannerCands[b];
            if (el.children.length > 1) continue;
            const t = (el.textContent || '').replace(/\\s+/g, ' ').trim();
            if (t && t.length <= 40 && UNREAD_BANNER_RE.test(t)) {
              unreadBannerEl = el;
              break;
            }
          }
        }

        // Build per-row date state by scanning date divider chips inside #main
        const dateChips = [];
        if (isAutoMode) {
          const chipCands = Array.from(main.querySelectorAll('div[role="row"], span, div'));
          for (const el of chipCands) {
            if (el.children.length > 2) continue;
            if (el.closest('header, footer, [data-testid="msg-meta"]')) continue;
            if (el.getAttribute('data-id')) continue;
            if (el.closest('[data-id]')) continue;
            const t = (el.textContent || '').replace(/\\s+/g, ' ').trim();
            const cls = classifyDateChip(t);
            if (cls) dateChips.push({ el, cls });
          }
        }

        const getRowDateState = (row) => {
          let state = 'unknown';
          for (const chip of dateChips) {
            const pos = chip.el.compareDocumentPosition(row);
            if (pos & Node.DOCUMENT_POSITION_FOLLOWING) {
              state = chip.cls;
            }
          }
          return state;
        };

        const isRowBelowUnread = (row) => {
          if (!unreadBannerEl) return false;
          const pos = unreadBannerEl.compareDocumentPosition(row);
          return Boolean(pos & Node.DOCUMENT_POSITION_FOLLOWING);
        };

        const getRowAgeMinutes = (row, dateState) => {
          const preEl = row.hasAttribute('data-pre-plain-text')
            ? row
            : row.querySelector('[data-pre-plain-text]');
          if (preEl) {
            const pre = (preEl.getAttribute('data-pre-plain-text') || '').trim();
            const pm = pre.match(PRE_PLAIN_RE);
            if (pm) {
              const p1 = parseInt(pm[4], 10);
              const p2 = parseInt(pm[5], 10);
              const yr = parseInt(pm[6], 10);
              if (!isTodayNumericDate(p1, p2, yr)) return 99999;
              const msgMin = parseClockMin(pm[1], pm[2], pm[3]);
              if (msgMin !== null) return nowMin - msgMin;
            }
          }

          if (dateState === 'older') return 99999;
          if (dateState !== 'today') return null;

          const metaSpans = Array.from(row.querySelectorAll('[data-testid="msg-meta"] span, span'));
          for (let s = metaSpans.length - 1; s >= 0; s--) {
            const t = (metaSpans[s].textContent || '').replace(/\\s+/g, ' ').trim();
            const tm = t.match(TIME_ONLY_RE);
            if (tm) {
              const msgMin = parseClockMin(tm[1], tm[2], tm[3]);
              if (msgMin !== null) return nowMin - msgMin;
            }
          }
          return null;
        };

        const isOutgoingRow = (row, msgId) => {
          if (msgId && msgId.startsWith('true_')) return true;
          const hasOut = row.classList.contains('message-out') || Boolean(row.querySelector('.message-out'));
          const hasIn = row.classList.contains('message-in') || Boolean(row.querySelector('.message-in'));
          return hasOut && !hasIn;
        };

        // Pre-mark the last N incoming rows covered by a fresh #pane-side unread badge count
        const unreadHintRowIdxSet = new Set();
        if (isAutoMode && !unreadBannerEl && unreadHint > 0) {
          const cap = Math.min(unreadHint + 2, 16);
          let counted = 0;
          for (let j = recentRows.length - 1; j >= 0 && counted < cap; j--) {
            const r = recentRows[j];
            const id = getRowMsgId(r, j);
            if (!isSelfChat && isOutgoingRow(r, id)) continue;
            if (getRowDateState(r) === 'older') continue;
            unreadHintRowIdxSet.add(j);
            counted += 1;
          }
        }

        for (let i = recentRows.length - 1; i >= 0; i--) {
          if (inlineDocTargets.length + contextDocTargets.length >= 16 && imgEntries.length >= 16) break;
          const row = recentRows[i];
          const msgId = getRowMsgId(row, i);
          if (skipSet.has(msgId)) continue;

          if (isAutoMode) {
            if (!isSelfChat && isOutgoingRow(row, msgId)) continue;
            const belowUnread = isRowBelowUnread(row);
            const inUnreadHint = unreadHintRowIdxSet.has(i);
            const dateState = getRowDateState(row);
            if (!belowUnread && !inUnreadHint) {
              const ageMin = getRowAgeMinutes(row, dateState);
              // Only auto-grab files sent TODAY within the last 20 minutes (5-min clock skew margin)
              if (ageMin === null || ageMin < -5 || ageMin > 20) continue;
            }
          }

          let hasDoc = false;
          let hasImg = false;
          const isDocRow = isLikelyDocumentRow(row);

          // 1. Check inline download button first (works for both new un-downloaded PDFs and HD un-downloaded photos)
          if (inlineDocTargets.length + contextDocTargets.length < 16) {
            const inlineBtn = findInlineDownloadButton(row);
            if (inlineBtn) {
              inlineDocTargets.push({ el: inlineBtn, msgId });
              hasDoc = true;
            } else if (isDocRow) {
              contextDocTargets.push({ row, msgId });
              hasDoc = true;
            }
          }

          // 2. Skip image scraping if this row is a document or already triggered an inline download
          //    (prevents PDF cover thumbnails / blurred previews from duplicating into Studio)
          if (!hasDoc && !isDocRow && imgEntries.length < 16) {
            const isStickerRow = Boolean(row.querySelector('[data-testid*="sticker"], [class*="sticker"]'));
            if (!isStickerRow) {
              const imgs = Array.from(row.querySelectorAll('img'));
              for (const img of imgs) {
                if (imgEntries.length >= 16) break;
                if (img.closest('header, footer, [data-testid="msg-meta"], [data-icon], .sticker, [data-testid*="sticker"]')) continue;
                const src = img.currentSrc || img.src || '';
                if (!src) continue;
                if (src.includes('static.whatsapp.net') || src.includes('/emoji/') || src.includes('pps.whatsapp.net')) continue;
                if (!src.startsWith('blob:') && !src.startsWith('data:image/') && !src.startsWith('https://')) continue;
                if (seenBlobSrcs.has(src)) continue;
                const nw = img.naturalWidth || 0;
                const nh = img.naturalHeight || 0;
                if (nw < 100 || nh < 100) continue;
                seenBlobSrcs.add(src);
                imgEntries.push({ img, src, msgId });
                hasImg = true;
              }
            }
          }

          if (hasDoc || hasImg) {
            succeededMeta.push({ msgId, hasDoc, hasImg });
          }
        }

        const confirmedDocIds = new Set();
        let docsTriggered = 0;

        // Fire inline download buttons oldest-to-newest quickly
        for (const item of inlineDocTargets.reverse()) {
          if (fireClick(item.el)) {
            docsTriggered += 1;
            confirmedDocIds.add(item.msgId);
            await sleep(55);
          }
        }

        // Fire context-menu downloads sequentially (safe, never opens PDF preview!)
        const orderedContextDocs = contextDocTargets.reverse();
        if (orderedContextDocs.length > 0) {
          try {
            for (const item of orderedContextDocs) {
              const ok = await triggerDocContextMenuDownload(item.row);
              if (ok) {
                docsTriggered += 1;
                confirmedDocIds.add(item.msgId);
                await sleep(50);
              }
            }
          } finally {
            closeOpenMenu();
          }
        }

        // Capture all visible images IN PARALLEL
        const orderedImgs = imgEntries.reverse();
        const confirmedImgIds = new Set();
        const imgResults = await Promise.all(
          orderedImgs.map(async (entry, idx) => {
            let base64 = '';
            let mimeType = 'image/jpeg';

            if (entry.src.startsWith('data:image/')) {
              const match = entry.src.match(/^data:(image\\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
              if (match) {
                mimeType = match[1];
                base64 = match[2];
              }
            }

            if (!base64 && (entry.src.startsWith('blob:') || entry.src.startsWith('https://'))) {
              try {
                const resp = await fetch(entry.src);
                const blob = await resp.blob();
                if (blob && blob.size > 0 && blob.size <= 15 * 1024 * 1024) {
                  const bt = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
                  if (/^image\\/(jpeg|jpg|png|webp)$/i.test(bt)) {
                    mimeType = bt;
                    const dataUrl = await new Promise((resolve, reject) => {
                      const reader = new FileReader();
                      reader.onload = () => resolve(reader.result);
                      reader.onerror = reject;
                      reader.readAsDataURL(blob);
                    });
                    const commaIdx = typeof dataUrl === 'string' ? dataUrl.indexOf(',') : -1;
                    if (commaIdx > -1) base64 = dataUrl.slice(commaIdx + 1);
                  }
                }
              } catch {}
            }

            if (!base64 && entry.img && entry.img.complete && entry.img.naturalWidth >= 100) {
              try {
                const c = document.createElement('canvas');
                c.width = entry.img.naturalWidth;
                c.height = entry.img.naturalHeight;
                const ctx = c.getContext('2d', { alpha: false });
                if (ctx) {
                  ctx.fillStyle = '#ffffff';
                  ctx.fillRect(0, 0, c.width, c.height);
                  ctx.drawImage(entry.img, 0, 0);
                  const dataUrl = c.toDataURL('image/jpeg', 0.92);
                  const commaIdx = dataUrl.indexOf(',');
                  if (commaIdx > -1) {
                    mimeType = 'image/jpeg';
                    base64 = dataUrl.slice(commaIdx + 1);
                  }
                }
              } catch {}
            }

            if (!base64) return null;
            confirmedImgIds.add(entry.msgId);
            const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
            return {
              name: 'WA_' + (idx + 1) + '_' + Date.now() + '.' + ext,
              mimeType,
              base64,
            };
          })
        );
        const images = imgResults.filter(Boolean);

        const touchedIds = succeededMeta
          .filter((x) => (x.hasDoc && confirmedDocIds.has(x.msgId)) || (x.hasImg && confirmedImgIds.has(x.msgId)))
          .map((x) => x.msgId);

        return {
          ok: true,
          chatName,
          docsTriggered,
          images,
          touchedIds,
          rowsCount: recentRows.length,
          inlineDocCandidates: inlineDocTargets.length,
          contextDocCandidates: contextDocTargets.length,
          imgCandidates: imgEntries.length,
        };
      })()
      `,
      true
    );

    if (!result || !result.ok) {
      return result || { ok: false, reason: 'NO_CHAT_OPEN' };
    }

    const chatName = String(result.chatName || 'WhatsApp Chat').trim() || 'WhatsApp Chat';
    lastWaChatName = chatName;
    if (Array.isArray(result.touchedIds)) {
      for (const id of result.touchedIds) rememberWaMsgId(id);
    }

    let imagesGrabbed = 0;
    if (Array.isArray(result.images) && printprepView && !printprepView.webContents.isDestroyed()) {
      for (const img of result.images) {
        try {
          const buf = Buffer.from(img.base64, 'base64');
          if (buf.byteLength <= 0 || buf.byteLength > MAX_BRIDGE_BYTES) continue;
          const rawBytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
          printprepView.webContents.send('printprep:incoming-file', {
            name: String(img.name || `WA_${Date.now()}.jpg`),
            mimeType: String(img.mimeType || 'image/jpeg'),
            bytes: rawBytes,
            lastModified: Date.now(),
            source: `WhatsApp: ${chatName}`,
            customerName: chatName,
          });
          imagesGrabbed += 1;
        } catch {
          // Skip invalid image
        }
      }
    }

    return {
      ok: true,
      chatName,
      docsTriggered: Number(result.docsTriggered || 0),
      imagesGrabbed,
      rowsCount: Number(result.rowsCount || 0),
      inlineDocCandidates: Number(result.inlineDocCandidates || 0),
      contextDocCandidates: Number(result.contextDocCandidates || 0),
      imgCandidates: Number(result.imgCandidates || 0),
    };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : 'EXEC_FAILED' };
  } finally {
    waGrabInProgress = false;
  }
}

function stopWaAutoGrabWatcher() {
  if (waAutoGrabTimer) {
    clearInterval(waAutoGrabTimer);
    waAutoGrabTimer = null;
  }
}

function startWaAutoGrabWatcher() {
  stopWaAutoGrabWatcher();
  waAutoGrabTimer = setInterval(async () => {
    if (!waAutoGrabEnabled || waGrabInProgress) return;
    if (!whatsappView || whatsappView.webContents.isDestroyed()) return;
    try {
      const snap = await whatsappView.webContents.executeJavaScript(`
        (() => {
          const main = document.querySelector('#main');
          if (!main) return { hasMain: false };
          const header = main.querySelector('header');
          const bad = /^(online|typing\\.{0,3}|recording audio\\.{0,3}|click here for contact info|last seen.*|select messages)$/i;
          let name = '';
          if (header) {
            const cands = [
              header.querySelector('[data-testid="conversation-info-header-chat-title"]'),
              header.querySelector('span[dir="auto"][title]'),
              header.querySelector('h2'),
              header.querySelector('div[role="button"] span[dir="auto"]'),
              header.querySelector('span[title]'),
              header.querySelector('span[dir="auto"]'),
            ];
            for (const el of cands) {
              const raw = (el?.getAttribute?.('title') || el?.textContent || '').trim();
              if (raw && !bad.test(raw)) {
                name = raw.slice(0, 60);
                break;
              }
            }
          }
          const idNodes = main.querySelectorAll('[data-id]');
          const rows = main.querySelectorAll('div[role="row"], div.message-in, div.message-out');
          const lastIdNode = idNodes.length > 0 ? idNodes[idNodes.length - 1] : null;
          const lastRow = rows.length > 0 ? rows[rows.length - 1] : null;
          const lastId = lastIdNode
            ? lastIdNode.getAttribute('data-id') || ''
            : lastRow
            ? (lastRow.textContent || '').slice(0, 32)
            : '';

          // Track unread counts from the left chat list so opening an unread chat grabs ONLY that new batch
          const unreadMap = {};
          const sidePane = document.querySelector('#pane-side');
          if (sidePane) {
            const chatItems = sidePane.querySelectorAll('div[role="listitem"], div[role="row"], [data-testid="cell-frame-container"]');
            for (const item of chatItems) {
              const badge = item.querySelector('span[aria-label*="unread" i], [aria-label*="படிக்காத"], [data-testid="icon-unread-count"]');
              if (!badge) continue;
              const titleEl = item.querySelector('span[dir="auto"][title], span[title]');
              const cName = (titleEl?.getAttribute('title') || '').trim();
              if (!cName) continue;
              const aria = badge.getAttribute('aria-label') || '';
              const m = aria.match(/(\\d+)/) || (badge.textContent || '').match(/(\\d+)/);
              const cnt = m ? parseInt(m[1], 10) : 1;
              if (cnt > 0) unreadMap[cName] = Math.min(cnt, 20);
            }
          }

          return { hasMain: true, name, lastId, rowCount: Math.max(rows.length, idNodes.length), unreadMap };
        })()
      `);

      // Refresh short-lived unread badge cache (expires after 90s)
      const nowMs = Date.now();
      if (snap && snap.unreadMap && typeof snap.unreadMap === 'object') {
        for (const [cName, cnt] of Object.entries(snap.unreadMap)) {
          waRecentUnreadByChat.set(String(cName).toLowerCase(), {
            count: Number(cnt) || 1,
            seenAtMs: nowMs,
          });
        }
      }
      for (const [k, v] of waRecentUnreadByChat.entries()) {
        if (nowMs - v.seenAtMs > 90_000) waRecentUnreadByChat.delete(k);
      }

      if (!snap || !snap.hasMain) {
        waAutoGrabLastChatKey = '';
        waAutoGrabLastChatName = '';
        waAutoGrabAttempts = 0;
        return;
      }
      if (!snap.name) return;
      lastWaChatName = snap.name;
      if (!snap.rowCount || snap.rowCount === 0) return;

      const key = `${snap.name}::${snap.lastId}`;
      const chatChanged = snap.name !== waAutoGrabLastChatName;
      if (key !== waAutoGrabLastChatKey) {
        waAutoGrabLastChatKey = key;
        waAutoGrabLastChatName = snap.name;
        waAutoGrabAttempts = 0;
        // Brief settle lets WhatsApp Web mount document cards & blob images
        await new Promise((r) => setTimeout(r, chatChanged ? 220 : 120));
      } else if (waAutoGrabAttempts >= 5) {
        return;
      }

      if (!waAutoGrabEnabled) return;
      waAutoGrabAttempts += 1;

      const chatKeyLower = snap.name.toLowerCase();
      const unreadEntry = waRecentUnreadByChat.get(chatKeyLower);
      const expectedUnreadCount =
        unreadEntry && Date.now() - unreadEntry.seenAtMs < 90_000 ? unreadEntry.count : 0;

      const res = await grabWhatsAppChatFiles({ autoMode: true, expectedUnreadCount });
      if (!res || !res.ok) return;

      const grabbedTotal = (res.docsTriggered || 0) + (res.imagesGrabbed || 0);
      if (grabbedTotal > 0) {
        waAutoGrabAttempts = 5;
        waRecentUnreadByChat.delete(chatKeyLower);
        emitWaAutoStatus({
          status: 'grabbed',
          chatName: res.chatName || snap.name,
          count: grabbedTotal,
          docsTriggered: res.docsTriggered || 0,
          imagesGrabbed: res.imagesGrabbed || 0,
        });
      } else if (waAutoGrabAttempts >= 5) {
        waRecentUnreadByChat.delete(chatKeyLower);
      }
    } catch {
      // Ignore transient DOM state during navigation
    }
  }, 400);
}

ipcMain.handle('printprep:grab-whatsapp-chat-files', async () => {
  return grabWhatsAppChatFiles({ autoMode: false });
});

ipcMain.handle('printprep:set-whatsapp-auto-grab', (_event, enabled) => {
  waAutoGrabEnabled = Boolean(enabled);
  if (waAutoGrabEnabled) {
    waAutoGrabLastChatKey = '';
    waAutoGrabLastChatName = '';
    waAutoGrabAttempts = 0;
    startWaAutoGrabWatcher();
  } else {
    stopWaAutoGrabWatcher();
    waRecentUnreadByChat.clear();
  }
  return waAutoGrabEnabled;
});

ipcMain.handle('printprep:get-downloads-path', () => getDownloadsDir());
ipcMain.handle('printprep:get-app-url', () => currentAppUrl);
ipcMain.handle('printprep:save-app-url', (_event, url) => {
  const saved = saveAppUrl(url);
  if (saved) {
    loadPrintPrepUrl(saved);
  }
  return saved;
});
ipcMain.handle('printprep:retry-app-url', () => {
  loadPrintPrepUrl(currentAppUrl);
  return currentAppUrl;
});

app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BaseWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  stopWaAutoGrabWatcher();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
