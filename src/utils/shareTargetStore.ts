export interface SavedDeskContext {
  deskCode: string;
  shopName: string;
  whatsappPhone: string;
  updatedAtMs: number;
}

const DB_NAME = 'printprep-share-db';
const DB_VERSION = 1;
const STORE_DESK = 'desk-context';
const STORE_FILES = 'shared-files';
const LS_DESK_KEY = 'pps_last_desk_context';
const LS_CUSTOMER_MODE_KEY = 'pps_pwa_customer_mode';

function openShareDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IDB_UNAVAILABLE'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DESK)) {
        db.createObjectStore(STORE_DESK);
      }
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES, { autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IDB_OPEN_FAILED'));
  });
}

export function isCustomerPwaMode(): boolean {
  try {
    return localStorage.getItem(LS_CUSTOMER_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearCustomerPwaMode(): void {
  try {
    localStorage.removeItem(LS_CUSTOMER_MODE_KEY);
  } catch {
    // Ignore localStorage block
  }
}

export function loadLastDeskContextSync(): SavedDeskContext | null {
  try {
    const raw = localStorage.getItem(LS_DESK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedDeskContext;
    return parsed?.deskCode ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveLastDeskContext(ctx: Omit<SavedDeskContext, 'updatedAtMs'>): Promise<void> {
  const payload: SavedDeskContext = {
    deskCode: ctx.deskCode,
    shopName: ctx.shopName,
    whatsappPhone: ctx.whatsappPhone,
    updatedAtMs: Date.now(),
  };
  try {
    localStorage.setItem(LS_DESK_KEY, JSON.stringify(payload));
    localStorage.setItem(LS_CUSTOMER_MODE_KEY, '1');
  } catch {
    // Ignore localStorage block
  }
  try {
    const db = await openShareDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DESK, 'readwrite');
      tx.objectStore(STORE_DESK).put(payload, 'active');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB unavailable in restricted contexts
  }
}

export async function loadLastDeskContext(): Promise<SavedDeskContext | null> {
  try {
    const db = await openShareDb();
    const record = await new Promise<SavedDeskContext | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_DESK, 'readonly');
      const req = tx.objectStore(STORE_DESK).get('active');
      req.onsuccess = () => resolve(req.result as SavedDeskContext | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (record?.deskCode) return record;
  } catch {
    // Fall back to localStorage
  }

  return loadLastDeskContextSync();
}

interface StoredSharedFile {
  name: string;
  type: string;
  lastModified: number;
  buffer: ArrayBuffer;
}

export async function consumePendingSharedFiles(): Promise<File[]> {
  try {
    const db = await openShareDb();
    const records = await new Promise<StoredSharedFile[]>((resolve, reject) => {
      const tx = db.transaction(STORE_FILES, 'readwrite');
      const store = tx.objectStore(STORE_FILES);
      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const items = (getAllReq.result || []) as StoredSharedFile[];
        store.clear();
        resolve(items);
      };
      getAllReq.onerror = () => reject(getAllReq.error);
    });
    db.close();

    return records.map(
      (rec) =>
        new File([rec.buffer], rec.name || 'shared_file', {
          type: rec.type || 'application/octet-stream',
          lastModified: rec.lastModified || Date.now(),
        })
    );
  } catch {
    return [];
  }
}
