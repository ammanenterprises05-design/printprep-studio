const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {
  BaseWindow,
  Menu,
  WebContentsView,
  app,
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

const SUPPORTED_EXT_RE = /\.(jpe?g|png|webp|pdf|xlsx?|csv)$/i;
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
};

let mainWindow = null;
let whatsappView = null;
let printprepView = null;
let whatsappVisible = true;
let splitRatio = 0.38;
let currentAppUrl = FALLBACK_DEFAULT_URL;
let isShowingConnectPage = false;

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function loadSavedAppUrl() {
  if (process.env.PRINTPREP_URL) return process.env.PRINTPREP_URL;
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.appUrl === 'string' && /^https?:\/\//i.test(parsed.appUrl)) {
      return parsed.appUrl;
    }
  } catch {
    // No saved config yet
  }
  return FALLBACK_DEFAULT_URL;
}

function saveAppUrl(url) {
  const cleaned = normalizeAppUrl(url);
  if (!cleaned) return null;
  currentAppUrl = cleaned;
  try {
    fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
    fs.writeFileSync(getConfigPath(), JSON.stringify({ appUrl: cleaned }, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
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

function getDownloadsDir() {
  const dir = path.join(app.getPath('downloads'), 'PrintPrep-WhatsApp');
  fs.mkdirSync(dir, { recursive: true });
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

function inferMimeType(filePath, itemMime) {
  if (itemMime && itemMime !== 'application/octet-stream') return itemMime;
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

function layoutViews() {
  if (!mainWindow || !whatsappView || !printprepView) return;
  const { width, height } = mainWindow.getContentBounds();
  if (whatsappVisible) {
    const waWidth = Math.max(320, Math.min(width - 420, Math.round(width * splitRatio)));
    whatsappView.setVisible(true);
    whatsappView.setBounds({ x: 0, y: 0, width: waWidth, height });
    printprepView.setBounds({ x: waWidth, y: 0, width: width - waWidth, height });
  } else {
    whatsappView.setVisible(false);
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
                setWhatsAppVisible(true);
              },
            },
            {
              label: 'Balanced (38%)',
              click: () => {
                splitRatio = 0.38;
                setWhatsAppVisible(true);
              },
            },
            {
              label: 'Equal (50%)',
              click: () => {
                splitRatio = 0.5;
                setWhatsAppVisible(true);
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
          click: () => loadPrintPrepUrl(currentAppUrl),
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
    },
  });

  whatsappView.setBackgroundColor('#ffffff');
  printprepView.setBackgroundColor('#f1f5f9');

  mainWindow.contentView.addChildView(whatsappView);
  mainWindow.contentView.addChildView(printprepView);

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

  // Intercept WhatsApp Web downloads and push supported files straight into PrintPrep Studio
  waSession.on('will-download', (_event, item) => {
    const downloadsDir = getDownloadsDir();
    const origName = item.getFilename();
    const savePath = getUniqueFilePath(downloadsDir, origName);
    item.setSavePath(savePath);

    item.once('done', async (_doneEvent, state) => {
      if (state !== 'completed') return;
      const baseName = path.basename(savePath);
      if (!SUPPORTED_EXT_RE.test(baseName)) return;

      try {
        const stat = await fs.promises.stat(savePath);
        if (stat.size <= 0 || stat.size > MAX_BRIDGE_BYTES) return;
        const buffer = await fs.promises.readFile(savePath);
        if (printprepView && !printprepView.webContents.isDestroyed()) {
          printprepView.webContents.send('printprep:incoming-file', {
            name: baseName,
            mimeType: inferMimeType(savePath, item.getMimeType()),
            bytesBase64: buffer.toString('base64'),
            lastModified: Date.now(),
            source: 'WhatsApp Desktop',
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
  mainWindow.on('closed', () => {
    mainWindow = null;
    whatsappView = null;
    printprepView = null;
  });

  buildAppMenu();
  layoutViews();

  void whatsappView.webContents.loadURL(WHATSAPP_URL);
  loadPrintPrepUrl(currentAppUrl);
}

ipcMain.handle('printprep:toggle-whatsapp', (_event, show) => {
  const next = typeof show === 'boolean' ? show : !whatsappVisible;
  return setWhatsAppVisible(next);
});

ipcMain.handle('printprep:get-whatsapp-visible', () => whatsappVisible);

ipcMain.handle('printprep:set-split-ratio', (_event, ratio) => {
  const parsed = Number(ratio);
  if (Number.isFinite(parsed)) {
    splitRatio = Math.max(0.25, Math.min(0.6, parsed));
    layoutViews();
  }
  return splitRatio;
});

const NETWORK_PORT_RE = /^(IP_|WSD|\\\\|http|tcp|socket|lpr)|\b\d{1,3}(?:\.\d{1,3}){3}\b/i;
const VIRTUAL_PRINTER_RE = /(microsoft print to pdf|microsoft xps|onenote|fax|send to onenote|pdf24|foxit pdf|adobe pdf|cutepdf)/i;

function isNetworkPrinterMeta({ name, portName, description, shared, type }) {
  const hay = `${name || ''} ${portName || ''} ${description || ''}`;
  if (shared === true) return true;
  if (typeof type === 'string' && /connection/i.test(type)) return true;
  if (typeof name === 'string' && name.startsWith('\\\\')) return true;
  return NETWORK_PORT_RE.test(hay);
}

function queryWindowsSpoolerPrinters() {
  if (process.platform !== 'win32') return Promise.resolve([]);
  const psScript = [
    '$ErrorActionPreference = "SilentlyContinue"',
    '$def = (Get-CimInstance Win32_Printer | Where-Object { $_.Default } | Select-Object -First 1 -ExpandProperty Name)',
    '$list = @(Get-Printer | ForEach-Object {',
    '  [PSCustomObject]@{',
    '    name = [string]$_.Name',
    '    driverName = [string]$_.DriverName',
    '    portName = [string]$_.PortName',
    '    shared = [bool]$_.Shared',
    '    type = [string]$_.Type',
    '    status = [string]$_.PrinterStatus',
    '    isDefault = ($_.Name -eq $def)',
    '  }',
    '})',
    '$list | ConvertTo-Json -Compress -Depth 3',
  ].join('; ');

  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { timeout: 6000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve([]);
          return;
        }
        try {
          const parsed = JSON.parse(String(stdout).trim());
          resolve(Array.isArray(parsed) ? parsed : parsed ? [parsed] : []);
        } catch {
          resolve([]);
        }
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

async function listAllWindowsPrinters() {
  const electronPromise =
    printprepView && !printprepView.webContents.isDestroyed()
      ? printprepView.webContents.getPrintersAsync().catch(() => [])
      : Promise.resolve([]);
  const [electronList, spoolerList] = await Promise.all([
    electronPromise,
    queryWindowsSpoolerPrinters(),
  ]);

  const byKey = new Map();

  for (const ep of electronList) {
    if (!ep || !ep.name) continue;
    const key = String(ep.name).trim().toLowerCase();
    const portHint =
      (ep.options && (ep.options['device-uri'] || ep.options['printer-uri-supported'])) || '';
    byKey.set(key, {
      name: String(ep.name),
      displayName: String(ep.displayName || ep.name),
      description: String(ep.description || ''),
      portName: String(portHint),
      driverName: '',
      isDefault: Boolean(ep.isDefault),
      isNetwork: isNetworkPrinterMeta({
        name: ep.name,
        portName: portHint,
        description: ep.description,
      }),
      status: String(ep.status ?? ''),
    });
  }

  for (const sp of spoolerList) {
    if (!sp || !sp.name) continue;
    const key = String(sp.name).trim().toLowerCase();
    const existing = byKey.get(key);
    const networkFlag = isNetworkPrinterMeta({
      name: sp.name,
      portName: sp.portName,
      description: existing?.description || sp.driverName,
      shared: sp.shared,
      type: sp.type,
    });
    byKey.set(key, {
      name: existing?.name || String(sp.name),
      displayName: existing?.displayName || String(sp.name),
      description: existing?.description || String(sp.driverName || ''),
      portName: String(sp.portName || existing?.portName || ''),
      driverName: String(sp.driverName || existing?.driverName || ''),
      isDefault: Boolean(existing?.isDefault || sp.isDefault),
      isNetwork: Boolean(existing?.isNetwork || networkFlag),
      status: String(sp.status || existing?.status || ''),
    });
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

ipcMain.handle('printprep:print-to-device', (_event, opts = {}) => {
  if (!printprepView || printprepView.webContents.isDestroyed()) {
    return Promise.resolve({ ok: false, error: 'WINDOW_NOT_READY' });
  }
  const deviceName = typeof opts.deviceName === 'string' ? opts.deviceName.trim() : '';
  const silent = Boolean(opts.silent && deviceName);
  const color = typeof opts.color === 'boolean' ? opts.color : true;

  const printOptions = {
    silent,
    printBackground: true,
    color,
    margins: { marginType: 'none' },
  };
  if (deviceName) {
    printOptions.deviceName = deviceName;
  }

  return new Promise((resolve) => {
    try {
      printprepView.webContents.print(printOptions, (success, failureReason) => {
        if (success) {
          resolve({ ok: true });
        } else {
          resolve({ ok: false, error: failureReason || 'PRINT_CANCELLED' });
        }
      });
    } catch (err) {
      resolve({ ok: false, error: err && err.message ? err.message : 'PRINT_FAILED' });
    }
  });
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

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BaseWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
