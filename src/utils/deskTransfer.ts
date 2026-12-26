import {
  DEFAULT_TRANSFORM,
  type AppMode,
  type ExcelSheetParsed,
  type IdCardSide,
  type ImageTransform,
  type LiveCustomerJobFile,
  type LiveCustomerJobMeta,
  type LiveCustomerJobPayload,
  type PdfPageThumb,
  type PhotoItem,
} from '../types/print';
import {
  detectDocumentBounds,
  detectUniformMargins,
  loadImageElement,
  renderTransformedImage,
} from './imageProcessing';
import {
  loadPdfWithSignatureInfo,
  parseExcelFile,
  renderPdfPageAsImage,
} from './pdfTools';

export const MAX_UPLOAD_FILES = 15;
export const MAX_UPLOAD_TOTAL_BYTES = 24 * 1024 * 1024;

export function normalizeWhatsappNumber(rawPhone?: string): string {
  if (!rawPhone) return '';
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  if (digits.length >= 8 && digits.length <= 15) return digits;
  return '';
}

export function buildCustomerSendUrl(
  deskCode: string,
  shopName?: string,
  whatsappPhone?: string,
  perFileOptions?: boolean
): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.origin + '/');
  url.searchParams.set('send', deskCode);
  if (shopName && shopName.trim()) {
    url.searchParams.set('s', shopName.trim().slice(0, 60));
  }
  const cleanWa = normalizeWhatsappNumber(whatsappPhone);
  if (cleanWa) {
    url.searchParams.set('wa', cleanWa);
  }
  if (perFileOptions) {
    url.searchParams.set('opts', '1');
  }
  return url.toString();
}

export function getCustomerSendParamsFromUrl(): {
  deskCode: string;
  shopName: string;
  whatsappPhone: string;
  perFileOptionsHint?: boolean;
} | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const rawCode = (params.get('send') || '').trim().toUpperCase();
  if (!/^DK-[A-F0-9]{16}$/.test(rawCode)) return null;
  const shopName = (params.get('s') || '').trim().slice(0, 60);
  const whatsappPhone = normalizeWhatsappNumber(params.get('wa') || '');
  const optsParam = params.get('opts');
  return {
    deskCode: rawCode,
    shopName,
    whatsappPhone,
    ...(optsParam === '1' ? { perFileOptionsHint: true } : {}),
  };
}

export function buildWhatsappShareUrl(params: {
  phone: string;
  shopName: string;
  deskCode: string;
  customerName: string;
  printColor: 'color' | 'bw';
  copies: number;
}): string {
  const cleanPhone = normalizeWhatsappNumber(params.phone);
  if (!cleanPhone) return '';
  const namePart = params.customerName.trim() || 'Customer';
  const tonePart = params.printColor === 'bw' ? 'B&W' : 'Color';
  const copiesPart = Math.max(1, Math.min(99, Math.round(params.copies || 1)));
  const msg = `Hi ${params.shopName || 'Shop'}, Name: ${namePart} | ${tonePart} | ${copiesPart} Copies | Desk: ${params.deskCode}. Sending my print file here.`;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunk));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function getLiveFileBytes(file: LiveCustomerJobFile): Uint8Array {
  if (file.dataBytes) return file.dataBytes;
  return base64ToUint8Array(file.dataBase64);
}

export function liveFileToDataUrl(file: LiveCustomerJobFile): string {
  const mime =
    file.mimeType && file.mimeType !== 'application/octet-stream'
      ? file.mimeType
      : inferMimeFromFileName(file.name);
  if (file.dataBase64) {
    return `data:${mime};base64,${file.dataBase64}`;
  }
  const bytes = getLiveFileBytes(file);
  return `data:${mime};base64,${uint8ToBase64(bytes)}`;
}

export function inferMimeFromFileName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.csv')) return 'text/csv';
  return 'image/jpeg';
}

export function isImageLiveFile(f: { name: string; mimeType: string }): boolean {
  return (
    f.mimeType.startsWith('image/') ||
    /\.(jpe?g|png|webp)$/i.test(f.name)
  );
}

export function isPdfLiveFile(f: { name: string; mimeType: string }): boolean {
  const mime = (f.mimeType || '').toLowerCase();
  return (
    mime === 'application/pdf' ||
    mime === 'application/x-pdf' ||
    /\.pdf$/i.test(f.name.trim())
  );
}

export function isExcelLiveFile(f: { name: string; mimeType: string }): boolean {
  return (
    f.mimeType.includes('spreadsheet') ||
    f.mimeType.includes('excel') ||
    f.mimeType.includes('csv') ||
    /\.(xlsx?|csv)$/i.test(f.name)
  );
}

export function isWordLiveFile(f: { name: string; mimeType: string }): boolean {
  return (
    f.mimeType ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    f.mimeType === 'application/msword' ||
    /\.docx?$/i.test(f.name)
  );
}

function estimatePdfPageCountFast(bytes: Uint8Array): number | undefined {
  // Scan only up to first 512 KB for /Type /Page tokens (takes ~1ms vs full PDF parse)
  const sampleLen = Math.min(bytes.byteLength, 512 * 1024);
  if (bytes.byteLength >= 512 * 1024) return undefined;
  let text = '';
  const chunk = 0x8000;
  for (let i = 0; i < sampleLen; i += chunk) {
    text += String.fromCharCode(...bytes.subarray(i, Math.min(sampleLen, i + chunk)));
  }
  const matches = text.match(/\/Type\s*\/Page(?![sA-Za-z])/g);
  if (matches && matches.length >= 1 && matches.length <= 500) {
    return matches.length;
  }
  return undefined;
}

async function compressImageToJpegBytes(
  file: File,
  maxDim = 1800,
  quality = 0.82
): Promise<Uint8Array | null> {
  try {
    let source: ImageBitmap | HTMLImageElement;
    let width = 0;
    let height = 0;
    let revokeUrl: string | null = null;
    let bitmap: ImageBitmap | null = null;

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await Promise.race([
          createImageBitmap(file),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 8_000)),
        ]);
        if (bitmap) {
          source = bitmap;
          width = bitmap.width;
          height = bitmap.height;
        }
      } catch {
        bitmap = null;
      }
    }

    if (!bitmap) {
      const url = URL.createObjectURL(file);
      revokeUrl = url;
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        const t = setTimeout(() => reject(new Error('IMG_DECODE_TIMEOUT')), 8_000);
        el.onload = () => {
          clearTimeout(t);
          resolve(el);
        };
        el.onerror = () => {
          clearTimeout(t);
          reject(new Error('IMG_DECODE_FAIL'));
        };
        el.src = url;
      });
      source = img;
      width = img.width;
      height = img.height;
    }

    const scale = Math.min(1, maxDim / Math.max(width, height));
    const shouldCompress = scale < 1 || file.size > 350 * 1024;
    if (!shouldCompress) {
      bitmap?.close();
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
      return null;
    }

    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap?.close();
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
      return null;
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source!, 0, 0, w, h);
    bitmap?.close();
    if (revokeUrl) URL.revokeObjectURL(revokeUrl);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality)
    );
    if (!blob) return null;
    // Keep original if somehow already smaller than re-encoded JPEG
    if (blob.size >= file.size && !/\.heic$/i.test(file.name)) return null;
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    return null;
  }
}

export interface PreparedBinaryUploadFile {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
  size: number;
  pageCount?: number;
}

export async function prepareFileForCustomerUpload(
  file: File
): Promise<PreparedBinaryUploadFile> {
  const lower = file.name.toLowerCase();
  const isImage =
    file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(lower);

  if (isImage) {
    const compressed = await compressImageToJpegBytes(file, 1800, 0.82);
    if (compressed) {
      return {
        name: file.name.replace(/\.(heic|png|webp)$/i, '.jpg'),
        mimeType: 'image/jpeg',
        bytes: compressed,
        size: compressed.byteLength,
      };
    }
  }

  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const pageCount =
    file.type === 'application/pdf' || lower.endsWith('.pdf')
      ? estimatePdfPageCountFast(bytes)
      : undefined;

  return {
    name: file.name,
    mimeType: file.type || inferMimeFromFileName(file.name),
    bytes,
    size: bytes.byteLength,
    ...(pageCount ? { pageCount } : {}),
  };
}

function packBinaryTransferFrame(
  headerObj: Record<string, unknown>,
  files: Uint8Array[]
): Blob {
  const encoder = new TextEncoder();
  const headerBytes = encoder.encode(JSON.stringify(headerObj));
  const lenBytes = new Uint8Array(4);
  new DataView(lenBytes.buffer).setUint32(0, headerBytes.byteLength, false);
  const parts: BlobPart[] = [lenBytes, headerBytes];
  for (const f of files) {
    parts.push(f as BlobPart);
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

export interface CustomerFilePrintOptions {
  printColor: 'color' | 'bw';
  copies: number;
  printSides?: 'single' | 'double';
}

export async function fetchCustomerQrSettings(
  deskCode: string
): Promise<{ perFileOptions: boolean } | null> {
  try {
    const res = await fetchWithTimeout(
      `/api/transfer/${encodeURIComponent(deskCode.toUpperCase())}/settings`,
      { cache: 'no-store' },
      5_000
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { perFileOptions?: unknown };
    return { perFileOptions: Boolean(data.perFileOptions) };
  } catch {
    return null;
  }
}

export async function pushDeskQrSettings(
  deskCode: string,
  deskSecret: string,
  perFileOptions: boolean
): Promise<void> {
  try {
    await fetchWithTimeout(
      `/api/desk/${encodeURIComponent(deskCode.toUpperCase())}/qr-settings`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskSecret}`,
        },
        body: JSON.stringify({ perFileOptions: Boolean(perFileOptions) }),
      },
      6_000
    );
  } catch {
    // Non-fatal; will retry on next reconnect or save
  }
}

export async function sendFilesToShopDesk(params: {
  deskCode: string;
  customerName: string;
  printColor: 'color' | 'bw';
  copies: number;
  files: File[];
  fileOptions?: CustomerFilePrintOptions[];
  onStageChange?: (stage: 'preparing' | 'uploading') => void;
  onProgress?: (percent: number) => void;
}): Promise<{ jobId: string; deskOnline: boolean }> {
  params.onStageChange?.('preparing');
  params.onProgress?.(4);

  // Prepare in pairs to speed up multi-file uploads while staying gentle on mobile RAM
  const selected = params.files.slice(0, MAX_UPLOAD_FILES);
  const prepared: PreparedBinaryUploadFile[] = new Array(selected.length);
  let completedCount = 0;
  const PREP_CONCURRENCY = 2;
  for (let i = 0; i < selected.length; i += PREP_CONCURRENCY) {
    const end = Math.min(selected.length, i + PREP_CONCURRENCY);
    const batch: Promise<void>[] = [];
    for (let j = i; j < end; j += 1) {
      batch.push(
        prepareFileForCustomerUpload(selected[j]).then((res) => {
          prepared[j] = res;
          completedCount += 1;
          params.onProgress?.(
            Math.min(12, Math.round(4 + (completedCount / Math.max(1, selected.length)) * 8))
          );
        })
      );
    }
    await Promise.all(batch);
  }

  const totalBytes = prepared.reduce((sum, f) => sum + f.size, 0);
  if (totalBytes > MAX_UPLOAD_TOTAL_BYTES) {
    throw new Error('FILES_TOO_LARGE');
  }

  params.onStageChange?.('uploading');
  params.onProgress?.(12);

  const bodyBlob = packBinaryTransferFrame(
    {
      customerName: params.customerName.trim().slice(0, 60),
      printColor: params.printColor,
      copies: Math.max(1, Math.min(99, Math.round(params.copies || 1))),
      files: prepared.map((f, idx) => {
        const opt = params.fileOptions?.[idx];
        return {
          name: f.name,
          mimeType: f.mimeType,
          size: f.size,
          ...(f.pageCount ? { pageCount: f.pageCount } : {}),
          ...(opt
            ? {
                printColor: opt.printColor,
                copies: Math.max(1, Math.min(99, Math.round(opt.copies || 1))),
                ...(opt.printSides ? { printSides: opt.printSides } : {}),
              }
            : {}),
        };
      }),
    },
    prepared.map((f) => f.bytes)
  );

  const url = `/api/transfer/${encodeURIComponent(params.deskCode.toUpperCase())}/bin`;

  return await new Promise<{ jobId: string; deskOnline: boolean }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.timeout = 90_000;

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(98, Math.max(12, Math.round(12 + (evt.loaded / evt.total) * 86)));
        params.onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      let data: { ok?: boolean; jobId?: string; deskOnline?: boolean; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300 && data.jobId) {
        params.onProgress?.(100);
        resolve({ jobId: data.jobId, deskOnline: Boolean(data.deskOnline) });
      } else {
        reject(new Error(data.error || `HTTP_${xhr.status}`));
      }
    };

    xhr.onerror = () => reject(new Error('NETWORK_ERROR'));
    xhr.ontimeout = () => reject(new Error('TIMEOUT'));
    xhr.send(bodyBlob);
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchDeskJobs(
  deskCode: string,
  deskSecret: string
): Promise<LiveCustomerJobMeta[]> {
  const res = await fetchWithTimeout(
    `/api/desk/${encodeURIComponent(deskCode)}/jobs`,
    {
      headers: { Authorization: `Bearer ${deskSecret}` },
      cache: 'no-store',
    },
    10_000
  );
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  const data = (await res.json()) as { jobs: LiveCustomerJobMeta[] };
  return data.jobs || [];
}

export async function consumeDeskJob(
  deskCode: string,
  deskSecret: string,
  jobId: string
): Promise<LiveCustomerJobPayload> {
  const res = await fetchWithTimeout(
    `/api/desk/${encodeURIComponent(deskCode)}/jobs/${encodeURIComponent(jobId)}/consume-bin`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${deskSecret}` },
    },
    30_000
  );
  if (!res.ok) throw new Error(`HTTP_${res.status}`);

  const buffer = await res.arrayBuffer();
  const view = new DataView(buffer);
  const headerLen = view.getUint32(0, false);
  const headerJson = new TextDecoder().decode(new Uint8Array(buffer, 4, headerLen));
  const meta = JSON.parse(headerJson) as LiveCustomerJobMeta;

  let offset = 4 + headerLen;
  const files: LiveCustomerJobFile[] = meta.files.map((f) => {
    const copy = new Uint8Array(f.size);
    copy.set(new Uint8Array(buffer, offset, f.size));
    offset += f.size;
    return {
      ...f,
      dataBase64: '',
      dataBytes: copy,
    };
  });

  return {
    ...meta,
    files,
  };
}

export async function deleteDeskJob(
  deskCode: string,
  deskSecret: string,
  jobId: string
): Promise<void> {
  await fetch(
    `/api/desk/${encodeURIComponent(deskCode)}/jobs/${encodeURIComponent(jobId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${deskSecret}` },
    }
  );
}

export async function clearDeskJobs(
  deskCode: string,
  deskSecret: string
): Promise<void> {
  await fetch(`/api/desk/${encodeURIComponent(deskCode)}/jobs`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${deskSecret}` },
  });
}

export function connectDeskInboxSocket(params: {
  deskCode: string;
  deskSecret: string;
  onStatusChange: (connected: boolean) => void;
  onJobsSnapshot: (jobs: LiveCustomerJobMeta[]) => void;
  onJobAdded: (job: LiveCustomerJobMeta) => void;
  onJobRemoved: (jobId: string) => void;
}): () => void {
  let closed = false;
  let ws: WebSocket | null = null;
  let wsAuthed = false;
  let lastServerActivityAt = Date.now();
  let initialized = false;
  let reconnectDelay = 800;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let pollingInFlight = false;
  const knownIds = new Set<string>();

  const applySnapshot = (jobs: LiveCustomerJobMeta[]) => {
    if (!initialized) {
      initialized = true;
      knownIds.clear();
      for (const j of jobs) knownIds.add(j.jobId);
      params.onJobsSnapshot(jobs);
      return;
    }
    const nextIds = new Set(jobs.map((j) => j.jobId));
    for (const j of jobs) {
      if (!knownIds.has(j.jobId)) {
        knownIds.add(j.jobId);
        params.onJobAdded(j);
      }
    }
    for (const id of Array.from(knownIds)) {
      if (!nextIds.has(id)) {
        knownIds.delete(id);
        params.onJobRemoved(id);
      }
    }
    params.onJobsSnapshot(jobs);
  };

  const syncViaHttp = async () => {
    if (closed || pollingInFlight) return;
    pollingInFlight = true;
    try {
      const jobs = await fetchDeskJobs(params.deskCode, params.deskSecret);
      if (!closed) {
        applySnapshot(jobs);
        if (!wsAuthed) params.onStatusChange(true);
      }
    } catch {
      if (!closed && !wsAuthed) params.onStatusChange(false);
    } finally {
      pollingInFlight = false;
    }
  };

  const connect = () => {
    if (closed || typeof window === 'undefined') return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/desk`;

    try {
      ws = new WebSocket(wsUrl);
    } catch {
      wsAuthed = false;
      reconnectTimer = setTimeout(connect, reconnectDelay);
      reconnectDelay = Math.min(3000, reconnectDelay + 600);
      return;
    }

    ws.onopen = () => {
      if (closed || !ws) return;
      lastServerActivityAt = Date.now();
      ws.send(
        JSON.stringify({
          type: 'auth',
          deskCode: params.deskCode,
          deskSecret: params.deskSecret,
        })
      );
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        // Detect silently stalled/half-dead proxy sockets and force clean reconnect
        if (wsAuthed && Date.now() - lastServerActivityAt > 35_000) {
          wsAuthed = false;
          ws.close();
          void syncViaHttp();
          return;
        }
        ws.send(JSON.stringify({ type: 'ping' }));
      }, 15_000);
    };

    ws.onmessage = (event) => {
      lastServerActivityAt = Date.now();
      try {
        const msg = JSON.parse(String(event.data)) as {
          type?: string;
          jobs?: LiveCustomerJobMeta[];
          job?: LiveCustomerJobMeta;
          jobId?: string;
        };
        if (msg.type === 'pong') {
          return;
        }
        if (msg.type === 'init_jobs' && Array.isArray(msg.jobs)) {
          wsAuthed = true;
          reconnectDelay = 800;
          params.onStatusChange(true);
          applySnapshot(msg.jobs);
        } else if (msg.type === 'job_added' && msg.job) {
          if (!knownIds.has(msg.job.jobId)) {
            knownIds.add(msg.job.jobId);
            params.onJobAdded(msg.job);
          }
        } else if (msg.type === 'job_removed' && msg.jobId) {
          knownIds.delete(msg.jobId);
          params.onJobRemoved(msg.jobId);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      wsAuthed = false;
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (!closed) {
        reconnectTimer = setTimeout(connect, reconnectDelay);
        reconnectDelay = Math.min(3000, reconnectDelay + 600);
      }
    };

    ws.onerror = () => {
      ws?.close();
    };
  };

  // Start WS + immediate HTTP fetch so first load is instant
  void syncViaHttp();
  connect();

  // Safety net: if WebSocket is dropped/buffered by a proxy, poll every 2.5s
  pollTimer = setInterval(() => {
    if (!wsAuthed) {
      void syncViaHttp();
    }
  }, 2500);

  const handleWake = () => {
    if (!closed && document.visibilityState === 'visible') {
      void syncViaHttp();
    }
  };
  window.addEventListener('focus', handleWake);
  document.addEventListener('visibilitychange', handleWake);

  return () => {
    closed = true;
    window.removeEventListener('focus', handleWake);
    document.removeEventListener('visibilitychange', handleWake);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (pingTimer) clearInterval(pingTimer);
    if (pollTimer) clearInterval(pollTimer);
    ws?.close();
  };
}

export interface ClassifiedLiveFiles<T extends { name: string; mimeType: string }> {
  pdfFiles: T[];
  wordFiles: T[];
  excelFiles: T[];
  idCardFiles: T[];
  photoFiles: T[];
}

const ID_FILENAME_REGEX = /aadhaar|aadhar|pan\b|voter|license|licence|epic|passport.?id|ration|smart.?card|\bid\b|front|back/i;

export function classifyLiveFiles<T extends { name: string; mimeType: string }>(
  files: T[]
): ClassifiedLiveFiles<T> {
  const pdfFiles: T[] = [];
  const wordFiles: T[] = [];
  const excelFiles: T[] = [];
  const idCardFiles: T[] = [];
  const photoFiles: T[] = [];

  for (const f of files) {
    if (isExcelLiveFile(f)) {
      excelFiles.push(f);
    } else if (isWordLiveFile(f)) {
      wordFiles.push(f);
    } else if (isPdfLiveFile(f)) {
      pdfFiles.push(f);
    } else if (isImageLiveFile(f)) {
      if (ID_FILENAME_REGEX.test(f.name)) {
        idCardFiles.push(f);
      } else {
        photoFiles.push(f);
      }
    }
  }

  return { pdfFiles, wordFiles, excelFiles, idCardFiles, photoFiles };
}

export function inferSuggestedMode(job: LiveCustomerJobMeta): AppMode {
  const files = job.files;
  if (
    files.some(isExcelLiveFile) &&
    !files.some(isPdfLiveFile) &&
    !files.some(isWordLiveFile) &&
    !files.some(isImageLiveFile)
  ) {
    return 'excel';
  }
  const classified = classifyLiveFiles(files);
  if (
    classified.idCardFiles.length > 0 &&
    classified.pdfFiles.length === 0 &&
    classified.wordFiles.length === 0 &&
    classified.photoFiles.length === 0
  ) {
    return 'idcard';
  }
  if (classified.pdfFiles.length > 0 || classified.wordFiles.length > 0) return 'pdf';
  if (classified.excelFiles.length > 0) return 'excel';
  const imageFiles = files.filter(isImageLiveFile);
  if (imageFiles.length === 2 && classified.pdfFiles.length === 0 && classified.wordFiles.length === 0) {
    return 'idcard';
  }
  return 'photos';
}

export async function liveFileToIdCardSide(
  file: LiveCustomerJobFile,
  side: 'front' | 'back',
  bwTone: boolean,
  password?: string
): Promise<IdCardSide> {
  let sourceDataUrl: string;
  let width = 0;
  let height = 0;

  if (isPdfLiveFile(file)) {
    const bytes = getLiveFileBytes(file);
    const rendered = await renderPdfPageAsImage(bytes, 1, 1500, password);
    sourceDataUrl = rendered.dataUrl;
    width = rendered.width;
    height = rendered.height;
  } else {
    sourceDataUrl = liveFileToDataUrl(file);
    const img = await loadImageElement(sourceDataUrl);
    width = img.width;
    height = img.height;
  }

  const autoCrop = await detectDocumentBounds(sourceDataUrl);
  const transform: ImageTransform = {
    ...DEFAULT_TRANSFORM,
    crop: autoCrop,
    filter: 'original',
  };
  const croppedPreviewUrl = await renderTransformedImage(sourceDataUrl, transform, 1600);

  return {
    id: side,
    fileName: file.name,
    sourceDataUrl,
    naturalWidth: width,
    naturalHeight: height,
    transform,
    croppedPreviewUrl,
  };
}

export async function liveFileToPdfData(
  file: LiveCustomerJobFile,
  password?: string
): Promise<{
  fileName: string;
  bytes: Uint8Array;
  thumbs: PdfPageThumb[];
  hasDigitalSignature: boolean;
}> {
  const bytes = getLiveFileBytes(file);
  const { thumbs, hasDigitalSignature } = await loadPdfWithSignatureInfo(
    bytes,
    password
  );
  return { fileName: file.name, bytes, thumbs, hasDigitalSignature };
}

export async function liveFileToExcelSheets(file: LiveCustomerJobFile): Promise<{
  fileName: string;
  sheets: ExcelSheetParsed[];
}> {
  const bytes = getLiveFileBytes(file);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const sheets = await parseExcelFile(copy.buffer);
  return { fileName: file.name, sheets };
}

export async function liveFilesToPhotoItems(
  files: LiveCustomerJobFile[],
  bwTone: boolean,
  copies = 1
): Promise<PhotoItem[]> {
  const out: PhotoItem[] = [];
  for (const file of files) {
    if (isPdfLiveFile(file)) {
      const bytes = getLiveFileBytes(file);
      const rendered = await renderPdfPageAsImage(bytes, 1, 1400);
      const transform: ImageTransform = {
        ...DEFAULT_TRANSFORM,
        filter: 'original',
      };
      const preview = await renderTransformedImage(rendered.dataUrl, transform, 1400);
      out.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        fileName: file.name,
        sourceDataUrl: rendered.dataUrl,
        naturalWidth: rendered.width,
        naturalHeight: rendered.height,
        transform,
        croppedPreviewUrl: preview,
        copies: Math.max(1, copies),
      });
    } else if (isImageLiveFile(file)) {
      const dataUrl = liveFileToDataUrl(file);
      const img = await loadImageElement(dataUrl);
      const autoCrop = await detectUniformMargins(dataUrl);
      const transform: ImageTransform = {
        ...DEFAULT_TRANSFORM,
        crop: autoCrop,
        filter: 'original',
      };
      const preview = await renderTransformedImage(dataUrl, transform, 1400);
      out.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        fileName: file.name,
        sourceDataUrl: dataUrl,
        naturalWidth: img.width,
        naturalHeight: img.height,
        transform,
        croppedPreviewUrl: preview,
        copies: Math.max(1, copies),
      });
    }
  }
  return out;
}

export function playNewJobChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.11);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore autoplay restriction
  }
}
