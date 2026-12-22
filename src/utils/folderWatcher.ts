export interface WatchDirectoryHandle {
  name: string;
  kind: 'directory';
  entries(): AsyncIterable<[string, WatchEntryHandle]>;
  queryPermission(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
}

interface WatchEntryHandle {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
}

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
  }) => Promise<WatchDirectoryHandle>;
}

const DB_NAME = 'printprep-watch-db';
const DB_VERSION = 1;
const STORE_NAME = 'handles';
const DOWNLOADS_KEY = 'downloads';

const SUPPORTED_EXT_RE = /\.(jpe?g|png|webp|pdf|xlsx?|csv|docx?)$/i;
const TEMP_DOWNLOAD_RE = /\.(crdownload|part|tmp|opdownload|download)$/i;

export function isFolderWatchSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function';
}

export function isInsideIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function openWatchDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function saveWatchHandle(handle: WatchDirectoryHandle): Promise<void> {
  try {
    const db = await openWatchDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(handle, DOWNLOADS_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Non-fatal if IndexedDB storage fails
  }
}

export async function loadSavedWatchHandle(): Promise<WatchDirectoryHandle | null> {
  try {
    const db = await openWatchDb();
    return await new Promise<WatchDirectoryHandle | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(DOWNLOADS_KEY);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as WatchDirectoryHandle | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function clearSavedWatchHandle(): Promise<void> {
  try {
    const db = await openWatchDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(DOWNLOADS_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore cleanup errors
  }
}

export async function queryWatchPermission(
  handle: WatchDirectoryHandle
): Promise<PermissionState> {
  try {
    if (typeof handle.queryPermission !== 'function') return 'prompt';
    return await handle.queryPermission({ mode: 'read' });
  } catch {
    return 'denied';
  }
}

export async function requestWatchPermission(
  handle: WatchDirectoryHandle
): Promise<boolean> {
  try {
    if (typeof handle.requestPermission !== 'function') return false;
    const status = await handle.requestPermission({ mode: 'read' });
    return status === 'granted';
  } catch {
    return false;
  }
}

export type PickWatchDirectoryResult =
  | { status: 'picked'; handle: WatchDirectoryHandle }
  | { status: 'cancelled' }
  | { status: 'unsupported' }
  | { status: 'iframe-blocked' }
  | { status: 'error'; message: string };

export async function pickWatchDirectory(): Promise<PickWatchDirectoryResult> {
  if (!isFolderWatchSupported()) {
    return { status: 'unsupported' };
  }
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker!;
  try {
    const handle = await picker({
      id: 'printprep-downloads',
      mode: 'read',
      startIn: 'downloads',
    });
    return { status: 'picked', handle };
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'AbortError') {
      return { status: 'cancelled' };
    }
    if (name === 'SecurityError' || isInsideIframe()) {
      return { status: 'iframe-blocked' };
    }
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Unable to watch folder',
    };
  }
}

export async function seedInitialWatchFiles(
  handle: WatchDirectoryHandle,
  seenKeys: Set<string>
): Promise<boolean> {
  try {
    for await (const [name, entry] of handle.entries()) {
      if (entry.kind !== 'file' || !entry.getFile) continue;
      if (name.startsWith('.') || TEMP_DOWNLOAD_RE.test(name)) continue;
      try {
        const file = await entry.getFile();
        seenKeys.add(`${name}:${file.lastModified}:${file.size}`);
      } catch {
        // Skip locked files
      }
    }
    return true;
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return false;
    }
    return true;
  }
}

export async function scanNewWatchFiles(
  handle: WatchDirectoryHandle,
  sinceMs: number,
  seenKeys: Set<string>
): Promise<{ files: File[]; permissionLost: boolean }> {
  const freshFiles: File[] = [];
  const now = Date.now();

  try {
    for await (const [name, entry] of handle.entries()) {
      if (entry.kind !== 'file' || !entry.getFile) continue;
      if (name.startsWith('.') || TEMP_DOWNLOAD_RE.test(name)) continue;
      if (!SUPPORTED_EXT_RE.test(name)) continue;

      let file: File;
      try {
        file = await entry.getFile();
      } catch {
        continue;
      }

      if (file.size <= 0) continue;
      const key = `${name}:${file.lastModified}:${file.size}`;
      if (seenKeys.has(key)) continue;

      if (file.lastModified < sinceMs) {
        seenKeys.add(key);
        continue;
      }

      // Skip files modified within the last 350ms so downloads finish flushing before read
      if (now - file.lastModified < 350) {
        continue;
      }

      seenKeys.add(key);
      freshFiles.push(file);
    }

    freshFiles.sort((a, b) => a.lastModified - b.lastModified);
    return { files: freshFiles, permissionLost: false };
  } catch (err) {
    const domName = err instanceof DOMException ? err.name : '';
    if (domName === 'NotAllowedError' || domName === 'SecurityError') {
      return { files: [], permissionLost: true };
    }
    return { files: [], permissionLost: false };
  }
}
