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
import { PDFDocument } from 'pdf-lib';
import {
  loadPdfThumbnails,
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
  whatsappPhone?: string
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
  return url.toString();
}

export function getCustomerSendParamsFromUrl(): {
  deskCode: string;
  shopName: string;
  whatsappPhone: string;
} | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const rawCode = (params.get('send') || '').trim().toUpperCase();
  if (!/^DK-[A-F0-9]{16}$/.test(rawCode)) return null;
  const shopName = (params.get('s') || '').trim().slice(0, 60);
  const whatsappPhone = normalizeWhatsappNumber(params.get('wa') || '');
  return { deskCode: rawCode, shopName, whatsappPhone };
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

function uint8ToBase64(bytes: Uint8Array): string {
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

export function liveFileToDataUrl(file: LiveCustomerJobFile): string {
  const mime = file.mimeType && file.mimeType !== 'application/octet-stream'
    ? file.mimeType
    : inferMimeFromFileName(file.name);
  return `data:${mime};base64,${file.dataBase64}`;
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
  return f.mimeType === 'application/pdf' || /\.pdf$/i.test(f.name);
}

export function isExcelLiveFile(f: { name: string; mimeType: string }): boolean {
  return (
    f.mimeType.includes('spreadsheet') ||
    f.mimeType.includes('excel') ||
    f.mimeType.includes('csv') ||
    /\.(xlsx?|csv)$/i.test(f.name)
  );
}

export async function prepareFileForCustomerUpload(file: File): Promise<{
  name: string;
  mimeType: string;
  dataBase64: string;
  size: number;
  pageCount?: number;
}> {
  const lower = file.name.toLowerCase();
  const isImage =
    file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(lower);

  // Downscale huge multi-MB phone camera JPEGs neatly so mobile 4G upload finishes in ~1 second
  if (isImage) {
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('IMG_DECODE_FAIL'));
        el.src = url;
      });
      URL.revokeObjectURL(url);

      const maxDim = 2400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      if (scale < 1 || file.size > 2.2 * 1024 * 1024) {
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
          const base64 = dataUrl.split(',')[1] || '';
          const approxBytes = Math.floor((base64.length * 3) / 4);
          return {
            name: file.name.replace(/\.heic$/i, '.jpg'),
            mimeType: 'image/jpeg',
            dataBase64: base64,
            size: approxBytes,
          };
        }
      }
    } catch {
      // Fall through to raw bytes if canvas optimization fails
    }
  }

  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let pageCount: number | undefined;
  if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
    try {
      const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const count = pdfDoc.getPageCount();
      if (count >= 1) pageCount = count;
    } catch {
      // Encrypted or unreadable PDF page count stays undefined
    }
  }

  return {
    name: file.name,
    mimeType: file.type || inferMimeFromFileName(file.name),
    dataBase64: uint8ToBase64(bytes),
    size: bytes.byteLength,
    ...(pageCount ? { pageCount } : {}),
  };
}

export async function sendFilesToShopDesk(params: {
  deskCode: string;
  customerName: string;
  printColor: 'color' | 'bw';
  copies: number;
  files: File[];
}): Promise<{ jobId: string; deskOnline: boolean }> {
  const prepared = await Promise.all(
    params.files.slice(0, MAX_UPLOAD_FILES).map((f) => prepareFileForCustomerUpload(f))
  );

  const totalBytes = prepared.reduce((sum, f) => sum + f.size, 0);
  if (totalBytes > MAX_UPLOAD_TOTAL_BYTES) {
    throw new Error('FILES_TOO_LARGE');
  }

  const res = await fetch(
    `/api/transfer/${encodeURIComponent(params.deskCode.toUpperCase())}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: params.customerName.trim().slice(0, 60),
        printColor: params.printColor,
        copies: Math.max(1, Math.min(99, Math.round(params.copies || 1))),
        files: prepared.map((f) => ({
          name: f.name,
          mimeType: f.mimeType,
          dataBase64: f.dataBase64,
          ...(f.pageCount ? { pageCount: f.pageCount } : {}),
        })),
      }),
    }
  );

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `HTTP_${res.status}`);
  }

  return (await res.json()) as { jobId: string; deskOnline: boolean };
}

export async function fetchDeskJobs(
  deskCode: string,
  deskSecret: string
): Promise<LiveCustomerJobMeta[]> {
  const res = await fetch(`/api/desk/${encodeURIComponent(deskCode)}/jobs`, {
    headers: { Authorization: `Bearer ${deskSecret}` },
  });
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  const data = (await res.json()) as { jobs: LiveCustomerJobMeta[] };
  return data.jobs || [];
}

export async function consumeDeskJob(
  deskCode: string,
  deskSecret: string,
  jobId: string
): Promise<LiveCustomerJobPayload> {
  const res = await fetch(
    `/api/desk/${encodeURIComponent(deskCode)}/jobs/${encodeURIComponent(jobId)}/consume`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${deskSecret}` },
    }
  );
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  const data = (await res.json()) as { job: LiveCustomerJobPayload };
  return data.job;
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
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;

  const connect = () => {
    if (closed || typeof window === 'undefined') return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/desk`;

    try {
      ws = new WebSocket(wsUrl);
    } catch {
      params.onStatusChange(false);
      reconnectTimer = setTimeout(connect, 3500);
      return;
    }

    ws.onopen = () => {
      if (closed || !ws) return;
      ws.send(
        JSON.stringify({
          type: 'auth',
          deskCode: params.deskCode,
          deskSecret: params.deskSecret,
        })
      );
      params.onStatusChange(true);
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25_000);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as {
          type?: string;
          jobs?: LiveCustomerJobMeta[];
          job?: LiveCustomerJobMeta;
          jobId?: string;
        };
        if (msg.type === 'init_jobs' && Array.isArray(msg.jobs)) {
          params.onJobsSnapshot(msg.jobs);
        } else if (msg.type === 'job_added' && msg.job) {
          params.onJobAdded(msg.job);
        } else if (msg.type === 'job_removed' && msg.jobId) {
          params.onJobRemoved(msg.jobId);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      params.onStatusChange(false);
      if (!closed) {
        reconnectTimer = setTimeout(connect, 3000);
      }
    };

    ws.onerror = () => {
      ws?.close();
    };
  };

  connect();

  return () => {
    closed = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (pingTimer) clearInterval(pingTimer);
    ws?.close();
  };
}

export interface ClassifiedLiveFiles<T extends { name: string; mimeType: string }> {
  pdfFiles: T[];
  excelFiles: T[];
  idCardFiles: T[];
  photoFiles: T[];
}

const ID_FILENAME_REGEX = /aadhaar|aadhar|pan\b|voter|license|licence|epic|passport.?id|ration|smart.?card|\bid\b|front|back/i;

export function classifyLiveFiles<T extends { name: string; mimeType: string }>(
  files: T[]
): ClassifiedLiveFiles<T> {
  const pdfFiles: T[] = [];
  const excelFiles: T[] = [];
  const idCardFiles: T[] = [];
  const photoFiles: T[] = [];

  for (const f of files) {
    if (isExcelLiveFile(f)) {
      excelFiles.push(f);
    } else if (isPdfLiveFile(f)) {
      if (ID_FILENAME_REGEX.test(f.name) && idCardFiles.length < 2) {
        idCardFiles.push(f);
      } else {
        pdfFiles.push(f);
      }
    } else if (isImageLiveFile(f)) {
      if (ID_FILENAME_REGEX.test(f.name)) {
        idCardFiles.push(f);
      } else {
        photoFiles.push(f);
      }
    }
  }

  return { pdfFiles, excelFiles, idCardFiles, photoFiles };
}

export function inferSuggestedMode(job: LiveCustomerJobMeta): AppMode {
  const files = job.files;
  if (files.some(isExcelLiveFile) && !files.some(isPdfLiveFile) && !files.some(isImageLiveFile)) {
    return 'excel';
  }
  const classified = classifyLiveFiles(files);
  if (classified.idCardFiles.length > 0 && classified.pdfFiles.length === 0 && classified.photoFiles.length === 0) {
    return 'idcard';
  }
  if (classified.pdfFiles.length > 0) return 'pdf';
  if (classified.excelFiles.length > 0) return 'excel';
  const imageFiles = files.filter(isImageLiveFile);
  if (imageFiles.length === 2 && classified.pdfFiles.length === 0) {
    return 'idcard';
  }
  return 'photos';
}

export async function liveFileToIdCardSide(
  file: LiveCustomerJobFile,
  side: 'front' | 'back',
  bwTone: boolean
): Promise<IdCardSide> {
  let sourceDataUrl: string;
  let width = 0;
  let height = 0;

  if (isPdfLiveFile(file)) {
    const bytes = base64ToUint8Array(file.dataBase64);
    const rendered = await renderPdfPageAsImage(bytes, 1, 1500);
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
    filter: bwTone ? 'xerox-bw' : 'original',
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

export async function liveFileToPdfData(file: LiveCustomerJobFile): Promise<{
  fileName: string;
  bytes: Uint8Array;
  thumbs: PdfPageThumb[];
}> {
  const bytes = base64ToUint8Array(file.dataBase64);
  const thumbs = await loadPdfThumbnails(bytes);
  return { fileName: file.name, bytes, thumbs };
}

export async function liveFileToExcelSheets(file: LiveCustomerJobFile): Promise<{
  fileName: string;
  sheets: ExcelSheetParsed[];
}> {
  const bytes = base64ToUint8Array(file.dataBase64);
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
      const bytes = base64ToUint8Array(file.dataBase64);
      const rendered = await renderPdfPageAsImage(bytes, 1, 1400);
      const transform: ImageTransform = {
        ...DEFAULT_TRANSFORM,
        filter: bwTone ? 'xerox-bw' : 'original',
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
        filter: bwTone ? 'xerox-bw' : 'original',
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
