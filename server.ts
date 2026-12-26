import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

interface RelayFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  pageCount?: number;
  printColor?: 'color' | 'bw';
  copies?: number;
  printSides?: 'single' | 'double';
  dataBuffer: Buffer;
}

interface RelayJob {
  jobId: string;
  customerName: string;
  printColor: 'color' | 'bw';
  copies: number;
  createdAtMs: number;
  expiresAtMs: number;
  files: RelayFile[];
}

interface DeskQueue {
  jobs: RelayJob[];
  clients: Set<WebSocket>;
  perFileOptions?: boolean;
}

const PORT = Number(process.env.PORT) || 3000;
const JOB_TTL_MS = 10 * 60 * 1000;
const MAX_JOBS_PER_DESK = 20;
const MAX_ACTIVE_DESKS = 500;
const MAX_TOTAL_QUEUE_BYTES = 300 * 1024 * 1024;
const MAX_RATE_MAP_ENTRIES = 5000;
const MAX_UPLOADS_PER_MIN_PER_IP = 30;
const MAX_WS_CLIENTS_PER_DESK = 10;
const MAX_TOTAL_WS_CLIENTS = 2000;
const MAX_FILES_PER_JOB = 15;
const MAX_JOB_RAW_BYTES = 26 * 1024 * 1024;
const DESK_CODE_REGEX = /^DK-[A-F0-9]{16}$/;
const JOB_ID_REGEX = /^JOB-[A-Z0-9\-_]{4,48}$/;

const ALLOWED_EXT_REGEX = /\.(jpe?g|png|webp|pdf|xlsx?|csv|docx?)$/i;
const ALLOWED_MIME_PREFIXES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/csv',
  'application/csv',
  'application/octet-stream',
];

const deskQueues = new Map<string, DeskQueue>();
const uploadRateByIp = new Map<string, { count: number; resetAtMs: number }>();

function checkUploadRateLimit(ipKey: string): boolean {
  const now = Date.now();
  const bucket = uploadRateByIp.get(ipKey);
  if (!bucket || now >= bucket.resetAtMs) {
    if (uploadRateByIp.size >= MAX_RATE_MAP_ENTRIES) {
      const oldestKey = uploadRateByIp.keys().next().value;
      if (oldestKey !== undefined) uploadRateByIp.delete(oldestKey);
    }
    uploadRateByIp.set(ipKey, { count: 1, resetAtMs: now + 60_000 });
    return true;
  }
  if (bucket.count >= MAX_UPLOADS_PER_MIN_PER_IP) return false;
  bucket.count += 1;
  return true;
}

function getOrCreateDesk(deskCode: string): DeskQueue {
  let entry = deskQueues.get(deskCode);
  if (!entry) {
    entry = { jobs: [], clients: new Set<WebSocket>() };
    deskQueues.set(deskCode, entry);
  }
  return entry;
}

function deriveExpectedDeskCode(secret: string): string {
  const hashHex = crypto.createHash('sha256').update(secret).digest('hex').toUpperCase();
  return `DK-${hashHex.slice(0, 16)}`;
}

function verifyDeskAuth(deskCode: string, deskSecret: string): boolean {
  if (!DESK_CODE_REGEX.test(deskCode)) return false;
  if (typeof deskSecret !== 'string' || deskSecret.length < 16 || deskSecret.length > 64) {
    return false;
  }
  const expected = deriveExpectedDeskCode(deskSecret);
  const a = Buffer.from(deskCode, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractBearerSecret(authHeader: string | undefined): string {
  if (!authHeader) return '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : '';
}

function toJobMeta(job: RelayJob) {
  return {
    jobId: job.jobId,
    customerName: job.customerName,
    printColor: job.printColor,
    copies: job.copies,
    createdAtMs: job.createdAtMs,
    files: job.files.map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      size: f.size,
      ...(typeof f.pageCount === 'number' ? { pageCount: f.pageCount } : {}),
      ...(f.printColor ? { printColor: f.printColor } : {}),
      ...(typeof f.copies === 'number' ? { copies: f.copies } : {}),
      ...(f.printSides ? { printSides: f.printSides } : {}),
    })),
  };
}

function broadcastToDesk(deskCode: string, payload: unknown): void {
  const desk = deskQueues.get(deskCode);
  if (!desk || desk.clients.size === 0) return;
  const serialized = JSON.stringify(payload);
  for (const client of desk.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
  }
}

function pruneExpiredJobs(): number {
  const now = Date.now();
  for (const [ip, bucket] of uploadRateByIp.entries()) {
    if (now >= bucket.resetAtMs) {
      uploadRateByIp.delete(ip);
    }
  }
  let totalBytes = 0;
  for (const [deskCode, desk] of deskQueues.entries()) {
    const before = desk.jobs.length;
    const removedIds: string[] = [];
    desk.jobs = desk.jobs.filter((job) => {
      const keep = job.expiresAtMs > now;
      if (keep) {
        for (const f of job.files) {
          totalBytes += f.dataBuffer.byteLength;
        }
      } else {
        removedIds.push(job.jobId);
      }
      return keep;
    });
    if (removedIds.length > 0 && before !== desk.jobs.length) {
      for (const jobId of removedIds) {
        broadcastToDesk(deskCode, { type: 'job_removed', jobId });
      }
    }
    if (desk.jobs.length === 0 && desk.clients.size === 0) {
      deskQueues.delete(deskCode);
    }
  }
  return totalBytes;
}

const pruneTimer = setInterval(pruneExpiredJobs, 30_000);
pruneTimer.unref();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    next();
  });
  app.use(
    '/api/transfer/:deskCode/bin',
    express.raw({ type: 'application/octet-stream', limit: '30mb' })
  );
  app.use(
    '/api/transfer/:deskCode',
    express.json({ limit: '38mb' })
  );
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/share-target', (_req, res) => {
    res.redirect(303, '/?shared=1');
  });

  function sanitizeRelayMeta(
    rawCustomerName: unknown,
    rawPrintColor: unknown,
    rawCopies: unknown
  ): { customerName: string; printColor: 'color' | 'bw'; copies: number } | null {
    const customerName = String(rawCustomerName ?? '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 60);
    if (customerName.length < 1) return null;
    const printColor: 'color' | 'bw' = rawPrintColor === 'bw' ? 'bw' : 'color';
    const rawNum = Number(rawCopies);
    const copies = Number.isFinite(rawNum)
      ? Math.max(1, Math.min(99, Math.round(rawNum)))
      : 1;
    return { customerName, printColor, copies };
  }

  function sanitizeFilePrintOptions(f: Record<string, unknown>): {
    printColor?: 'color' | 'bw';
    copies?: number;
    printSides?: 'single' | 'double';
  } {
    const out: {
      printColor?: 'color' | 'bw';
      copies?: number;
      printSides?: 'single' | 'double';
    } = {};
    if (f.printColor === 'bw' || f.printColor === 'color') {
      out.printColor = f.printColor;
    }
    if (f.copies !== undefined && f.copies !== null) {
      const n = Number(f.copies);
      if (Number.isFinite(n)) {
        out.copies = Math.max(1, Math.min(99, Math.round(n)));
      }
    }
    if (f.printSides === 'single' || f.printSides === 'double') {
      out.printSides = f.printSides;
    }
    return out;
  }

  function enqueueAndBroadcastJob(
    deskCode: string,
    customerName: string,
    printColor: 'color' | 'bw',
    copies: number,
    sanitizedFiles: RelayFile[]
  ) {
    const now = Date.now();
    const job: RelayJob = {
      jobId: `JOB-${now.toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      customerName,
      printColor,
      copies,
      createdAtMs: now,
      expiresAtMs: now + JOB_TTL_MS,
      files: sanitizedFiles,
    };

    const desk = getOrCreateDesk(deskCode);
    desk.jobs.unshift(job);
    if (desk.jobs.length > MAX_JOBS_PER_DESK) {
      const dropped = desk.jobs.splice(MAX_JOBS_PER_DESK);
      for (const oldJob of dropped) {
        broadcastToDesk(deskCode, { type: 'job_removed', jobId: oldJob.jobId });
      }
    }

    const meta = toJobMeta(job);
    broadcastToDesk(deskCode, { type: 'job_added', job: meta });
    return {
      ok: true,
      jobId: job.jobId,
      deskOnline: desk.clients.size > 0,
      expiresAtMs: job.expiresAtMs,
    };
  }

  // Public read of shop's QR display preference (non-PII boolean only)
  app.get('/api/transfer/:deskCode/settings', (req, res) => {
    const deskCode = String(req.params.deskCode || '').trim().toUpperCase();
    if (!DESK_CODE_REGEX.test(deskCode)) {
      res.status(400).json({ error: 'INVALID_DESK_CODE' });
      return;
    }
    const desk = deskQueues.get(deskCode);
    res.json({ ok: true, perFileOptions: Boolean(desk?.perFileOptions) });
  });

  // Shop PC: update live QR per-file options flag (authenticated by deskSecret)
  app.post('/api/desk/:deskCode/qr-settings', (req, res) => {
    const deskCode = String(req.params.deskCode || '').trim().toUpperCase();
    const secret = extractBearerSecret(req.header('authorization'));
    if (!verifyDeskAuth(deskCode, secret)) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    if (!deskQueues.has(deskCode) && deskQueues.size >= MAX_ACTIVE_DESKS) {
      res.status(503).json({ error: 'SERVER_BUSY' });
      return;
    }
    const body = req.body as { perFileOptions?: unknown } | null;
    const perFileOptions = Boolean(body?.perFileOptions);
    const desk = getOrCreateDesk(deskCode);
    desk.perFileOptions = perFileOptions;
    res.json({ ok: true, perFileOptions });
  });

  // Fast Binary Customer Upload Endpoint (0% Base64 bloat, zero regex CPU stall)
  app.post('/api/transfer/:deskCode/bin', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkUploadRateLimit(clientIp)) {
      res.status(429).json({ error: 'RATE_LIMIT_EXCEEDED' });
      return;
    }
    const deskCode = String(req.params.deskCode || '').trim().toUpperCase();
    if (!DESK_CODE_REGEX.test(deskCode)) {
      res.status(400).json({ error: 'INVALID_DESK_CODE' });
      return;
    }
    if (!deskQueues.has(deskCode) && deskQueues.size >= MAX_ACTIVE_DESKS) {
      res.status(503).json({ error: 'SERVER_BUSY' });
      return;
    }
    if (pruneExpiredJobs() >= MAX_TOTAL_QUEUE_BYTES) {
      res.status(503).json({ error: 'QUEUE_FULL' });
      return;
    }

    const payload = req.body;
    if (!Buffer.isBuffer(payload) || payload.byteLength < 6) {
      res.status(400).json({ error: 'INVALID_PAYLOAD' });
      return;
    }

    const headerLen = payload.readUInt32BE(0);
    if (headerLen <= 0 || headerLen > 65536 || 4 + headerLen > payload.byteLength) {
      res.status(400).json({ error: 'INVALID_HEADER' });
      return;
    }

    let header: {
      customerName?: unknown;
      printColor?: unknown;
      copies?: unknown;
      files?: unknown;
    };
    try {
      header = JSON.parse(payload.subarray(4, 4 + headerLen).toString('utf8'));
    } catch {
      res.status(400).json({ error: 'INVALID_HEADER_JSON' });
      return;
    }

    const meta = sanitizeRelayMeta(header.customerName, header.printColor, header.copies);
    if (!meta) {
      res.status(400).json({ error: 'CUSTOMER_NAME_REQUIRED' });
      return;
    }

    if (
      !Array.isArray(header.files) ||
      header.files.length === 0 ||
      header.files.length > MAX_FILES_PER_JOB
    ) {
      res.status(400).json({ error: 'INVALID_FILES_COUNT' });
      return;
    }

    let offset = 4 + headerLen;
    let totalRawBytes = 0;
    const sanitizedFiles: RelayFile[] = [];

    for (let i = 0; i < header.files.length; i++) {
      const f = header.files[i] as Record<string, unknown> | null;
      if (!f || typeof f !== 'object') {
        res.status(400).json({ error: 'INVALID_FILE_ITEM' });
        return;
      }
      const name = String(f.name ?? `file_${i + 1}`)
        .replace(/[^a-zA-Z0-9._\-\s()]/g, '_')
        .trim()
        .slice(0, 120);
      const mimeType = String(f.mimeType ?? 'application/octet-stream')
        .toLowerCase()
        .split(';')[0]
        .trim()
        .slice(0, 100);
      const size = Number(f.size);

      if (!name || !Number.isInteger(size) || size <= 0 || size > MAX_JOB_RAW_BYTES) {
        res.status(400).json({ error: 'INVALID_FILE_SIZE' });
        return;
      }

      const mimeAllowed = ALLOWED_MIME_PREFIXES.includes(mimeType);
      const extAllowed = ALLOWED_EXT_REGEX.test(name);
      if (!mimeAllowed && !extAllowed) {
        res.status(400).json({ error: 'UNSUPPORTED_FILE_TYPE' });
        return;
      }

      totalRawBytes += size;
      if (totalRawBytes > MAX_JOB_RAW_BYTES) {
        res.status(413).json({ error: 'TOTAL_PAYLOAD_TOO_LARGE' });
        return;
      }

      if (offset + size > payload.byteLength) {
        res.status(400).json({ error: 'TRUNCATED_BINARY_PAYLOAD' });
        return;
      }

      const dataBuffer = payload.subarray(offset, offset + size);
      offset += size;

      const rawPageCount = Number(f.pageCount);
      const pageCount =
        Number.isFinite(rawPageCount) && rawPageCount >= 1
          ? Math.min(500, Math.round(rawPageCount))
          : undefined;

      const fileOpts = sanitizeFilePrintOptions(f);
      sanitizedFiles.push({
        id: `F-${i + 1}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        name,
        mimeType,
        size,
        ...(pageCount ? { pageCount } : {}),
        ...fileOpts,
        dataBuffer,
      });
    }

    if (offset !== payload.byteLength) {
      res.status(400).json({ error: 'TRAILING_BINARY_BYTES' });
      return;
    }

    res.status(201).json(
      enqueueAndBroadcastJob(
        deskCode,
        meta.customerName,
        meta.printColor,
        meta.copies,
        sanitizedFiles
      )
    );
  });

  // Public Customer Upload Endpoint (JSON Base64 fallback for legacy clients, stored as Buffer)
  app.post('/api/transfer/:deskCode', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkUploadRateLimit(clientIp)) {
      res.status(429).json({ error: 'RATE_LIMIT_EXCEEDED' });
      return;
    }
    const deskCode = String(req.params.deskCode || '').trim().toUpperCase();
    if (!DESK_CODE_REGEX.test(deskCode)) {
      res.status(400).json({ error: 'INVALID_DESK_CODE' });
      return;
    }
    if (!deskQueues.has(deskCode) && deskQueues.size >= MAX_ACTIVE_DESKS) {
      res.status(503).json({ error: 'SERVER_BUSY' });
      return;
    }
    if (pruneExpiredJobs() >= MAX_TOTAL_QUEUE_BYTES) {
      res.status(503).json({ error: 'QUEUE_FULL' });
      return;
    }

    const body = req.body as {
      customerName?: unknown;
      printColor?: unknown;
      copies?: unknown;
      files?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'INVALID_PAYLOAD' });
      return;
    }

    const meta = sanitizeRelayMeta(body.customerName, body.printColor, body.copies);
    if (!meta) {
      res.status(400).json({ error: 'CUSTOMER_NAME_REQUIRED' });
      return;
    }

    if (!Array.isArray(body.files) || body.files.length === 0 || body.files.length > MAX_FILES_PER_JOB) {
      res.status(400).json({ error: 'INVALID_FILES_COUNT' });
      return;
    }

    let totalRawBytes = 0;
    const sanitizedFiles: RelayFile[] = [];

    for (let i = 0; i < body.files.length; i++) {
      const f = body.files[i] as Record<string, unknown> | null;
      if (!f || typeof f !== 'object') {
        res.status(400).json({ error: 'INVALID_FILE_ITEM' });
        return;
      }
      const name = String(f.name ?? `file_${i + 1}`)
        .replace(/[^a-zA-Z0-9._\-\s()]/g, '_')
        .trim()
        .slice(0, 120);
      const mimeType = String(f.mimeType ?? 'application/octet-stream')
        .toLowerCase()
        .split(';')[0]
        .trim()
        .slice(0, 100);
      const dataBase64 = String(f.dataBase64 ?? '').trim();

      if (!name || !dataBase64) {
        res.status(400).json({ error: 'EMPTY_FILE_DATA' });
        return;
      }

      const mimeAllowed = ALLOWED_MIME_PREFIXES.includes(mimeType);
      const extAllowed = ALLOWED_EXT_REGEX.test(name);
      if (!mimeAllowed && !extAllowed) {
        res.status(400).json({ error: 'UNSUPPORTED_FILE_TYPE' });
        return;
      }

      const approxBytes = Math.floor((dataBase64.length * 3) / 4);
      if (approxBytes <= 0 || approxBytes > MAX_JOB_RAW_BYTES) {
        res.status(413).json({ error: 'FILE_TOO_LARGE' });
        return;
      }

      const dataBuffer = Buffer.from(dataBase64, 'base64');
      if (dataBuffer.byteLength === 0 || dataBuffer.byteLength > MAX_JOB_RAW_BYTES) {
        res.status(400).json({ error: 'INVALID_BASE64' });
        return;
      }

      totalRawBytes += dataBuffer.byteLength;
      if (totalRawBytes > MAX_JOB_RAW_BYTES) {
        res.status(413).json({ error: 'TOTAL_PAYLOAD_TOO_LARGE' });
        return;
      }

      const rawPageCount = Number(f.pageCount);
      const pageCount =
        Number.isFinite(rawPageCount) && rawPageCount >= 1
          ? Math.min(500, Math.round(rawPageCount))
          : undefined;

      const fileOpts = sanitizeFilePrintOptions(f);
      sanitizedFiles.push({
        id: `F-${i + 1}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        name,
        mimeType,
        size: dataBuffer.byteLength,
        ...(pageCount ? { pageCount } : {}),
        ...fileOpts,
        dataBuffer,
      });
    }

    res.status(201).json(
      enqueueAndBroadcastJob(
        deskCode,
        meta.customerName,
        meta.printColor,
        meta.copies,
        sanitizedFiles
      )
    );
  });

  // Shop PC: list pending job metadata (verified by deskSecret via SHA-256 + timingSafeEqual)
  app.get('/api/desk/:deskCode/jobs', (req, res) => {
    const deskCode = String(req.params.deskCode || '').trim().toUpperCase();
    const secret = extractBearerSecret(req.header('authorization'));
    if (!verifyDeskAuth(deskCode, secret)) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }

    pruneExpiredJobs();
    const desk = deskQueues.get(deskCode);
    const jobs = desk ? desk.jobs.map(toJobMeta) : [];
    res.json({ jobs });
  });

  // Shop PC: atomically consume job & stream raw binary bytes (no Base64 overhead)
  app.post('/api/desk/:deskCode/jobs/:jobId/consume-bin', (req, res) => {
    const deskCode = String(req.params.deskCode || '').trim().toUpperCase();
    const jobId = String(req.params.jobId || '').trim().toUpperCase();
    const secret = extractBearerSecret(req.header('authorization'));

    if (!verifyDeskAuth(deskCode, secret)) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    if (!JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'INVALID_JOB_ID' });
      return;
    }

    const desk = deskQueues.get(deskCode);
    if (!desk) {
      res.status(404).json({ error: 'JOB_NOT_FOUND' });
      return;
    }

    const idx = desk.jobs.findIndex((j) => j.jobId === jobId);
    if (idx === -1) {
      res.status(404).json({ error: 'JOB_NOT_FOUND' });
      return;
    }

    const [job] = desk.jobs.splice(idx, 1);
    broadcastToDesk(deskCode, { type: 'job_removed', jobId: job.jobId });

    const headerBuf = Buffer.from(JSON.stringify(toJobMeta(job)), 'utf8');
    const lenBuf = Buffer.allocUnsafe(4);
    lenBuf.writeUInt32BE(headerBuf.byteLength, 0);
    const totalLen =
      4 + headerBuf.byteLength + job.files.reduce((sum, f) => sum + f.dataBuffer.byteLength, 0);

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(totalLen));
    res.write(lenBuf);
    res.write(headerBuf);
    for (const f of job.files) {
      res.write(f.dataBuffer);
    }
    res.end();
  });

  // Shop PC: atomically consume job & immediately wipe files from server RAM (JSON compat)
  app.post('/api/desk/:deskCode/jobs/:jobId/consume', (req, res) => {
    const deskCode = String(req.params.deskCode || '').trim().toUpperCase();
    const jobId = String(req.params.jobId || '').trim().toUpperCase();
    const secret = extractBearerSecret(req.header('authorization'));

    if (!verifyDeskAuth(deskCode, secret)) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    if (!JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'INVALID_JOB_ID' });
      return;
    }

    const desk = deskQueues.get(deskCode);
    if (!desk) {
      res.status(404).json({ error: 'JOB_NOT_FOUND' });
      return;
    }

    const idx = desk.jobs.findIndex((j) => j.jobId === jobId);
    if (idx === -1) {
      res.status(404).json({ error: 'JOB_NOT_FOUND' });
      return;
    }

    const [job] = desk.jobs.splice(idx, 1);
    broadcastToDesk(deskCode, { type: 'job_removed', jobId: job.jobId });

    res.json({
      job: {
        jobId: job.jobId,
        customerName: job.customerName,
        printColor: job.printColor,
        copies: job.copies,
        createdAtMs: job.createdAtMs,
        files: job.files.map((f) => ({
          id: f.id,
          name: f.name,
          mimeType: f.mimeType,
          size: f.size,
          ...(typeof f.pageCount === 'number' ? { pageCount: f.pageCount } : {}),
          ...(f.printColor ? { printColor: f.printColor } : {}),
          ...(typeof f.copies === 'number' ? { copies: f.copies } : {}),
          ...(f.printSides ? { printSides: f.printSides } : {}),
          dataBase64: f.dataBuffer.toString('base64'),
        })),
      },
    });
  });

  // Shop PC: dismiss a single queued job without downloading files
  app.delete('/api/desk/:deskCode/jobs/:jobId', (req, res) => {
    const deskCode = String(req.params.deskCode || '').trim().toUpperCase();
    const jobId = String(req.params.jobId || '').trim().toUpperCase();
    const secret = extractBearerSecret(req.header('authorization'));

    if (!verifyDeskAuth(deskCode, secret)) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    if (!JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'INVALID_JOB_ID' });
      return;
    }

    const desk = deskQueues.get(deskCode);
    if (desk) {
      const before = desk.jobs.length;
      desk.jobs = desk.jobs.filter((j) => j.jobId !== jobId);
      if (desk.jobs.length !== before) {
        broadcastToDesk(deskCode, { type: 'job_removed', jobId });
      }
    }
    res.json({ ok: true });
  });

  // Shop PC: clear all queued jobs from RAM immediately
  app.delete('/api/desk/:deskCode/jobs', (req, res) => {
    const deskCode = String(req.params.deskCode || '').trim().toUpperCase();
    const secret = extractBearerSecret(req.header('authorization'));

    if (!verifyDeskAuth(deskCode, secret)) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }

    const desk = deskQueues.get(deskCode);
    if (desk) {
      const removedIds = desk.jobs.map((j) => j.jobId);
      desk.jobs = [];
      for (const jobId of removedIds) {
        broadcastToDesk(deskCode, { type: 'job_removed', jobId });
      }
    }
    res.json({ ok: true });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    try {
      const parsed = new URL(request.url || '/', 'http://localhost');
      if (parsed.pathname === '/ws/desk') {
        if (wss.clients.size >= MAX_TOTAL_WS_CLIENTS) {
          socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
          socket.destroy();
          return;
        }
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    let authedDeskCode: string | null = null;
    let authAttempts = 0;
    const authTimeout = setTimeout(() => {
      if (!authedDeskCode) {
        ws.close(4001, 'AUTH_TIMEOUT');
      }
    }, 8000);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as {
          type?: string;
          deskCode?: unknown;
          deskSecret?: unknown;
        };

        if (msg.type === 'auth') {
          authAttempts += 1;
          if (authAttempts > 3) {
            ws.close(4003, 'TOO_MANY_ATTEMPTS');
            return;
          }
          const code = String(msg.deskCode ?? '').trim().toUpperCase();
          const secret = String(msg.deskSecret ?? '').trim();
          if (!verifyDeskAuth(code, secret)) {
            ws.send(JSON.stringify({ type: 'auth_error', error: 'UNAUTHORIZED' }));
            ws.close(4003, 'UNAUTHORIZED');
            return;
          }

          const desk = getOrCreateDesk(code);
          if (!desk.clients.has(ws) && desk.clients.size >= MAX_WS_CLIENTS_PER_DESK) {
            ws.send(JSON.stringify({ type: 'auth_error', error: 'TOO_MANY_CONNECTIONS' }));
            ws.close(4008, 'TOO_MANY_CONNECTIONS');
            return;
          }

          clearTimeout(authTimeout);
          if (authedDeskCode && authedDeskCode !== code) {
            deskQueues.get(authedDeskCode)?.clients.delete(ws);
          }
          authedDeskCode = code;
          desk.clients.add(ws);
          pruneExpiredJobs();
          ws.send(
            JSON.stringify({
              type: 'init_jobs',
              jobs: desk.jobs.map(toJobMeta),
            })
          );
        } else if (msg.type === 'ping' && authedDeskCode) {
          ws.send(JSON.stringify({ type: 'pong' }));
        }
      } catch {
        // Ignore malformed frame
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (authedDeskCode) {
        const desk = deskQueues.get(authedDeskCode);
        if (desk) {
          desk.clients.delete(ws);
          if (desk.jobs.length === 0 && desk.clients.size === 0) {
            deskQueues.delete(authedDeskCode);
          }
        }
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const compressibleMime = /\.(js|mjs|css|html|json|svg|txt|xml)$/i;
    const gzipCache = new Map<string, { mtimeMs: number; gz: Buffer }>();
    const mimeMap: Record<string, string> = {
      '.js': 'application/javascript; charset=utf-8',
      '.mjs': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.html': 'text/html; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.txt': 'text/plain; charset=utf-8',
      '.xml': 'application/xml; charset=utf-8',
    };

    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) return next();
      const accept = String(req.headers['accept-encoding'] || '');
      if (!accept.includes('gzip')) return next();
      const rel = req.path === '/' ? 'index.html' : req.path.replace(/^\/+/, '');
      if (!compressibleMime.test(rel)) return next();
      const fullPath = path.resolve(distDir, rel);
      if (!fullPath.startsWith(distDir + path.sep)) return next();
      fs.stat(fullPath, (statErr, stat) => {
        if (statErr || !stat.isFile() || stat.size < 1024) return next();
        const cached = gzipCache.get(fullPath);
        const sendGz = (gz: Buffer) => {
          const ext = path.extname(fullPath).toLowerCase();
          res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          if (req.path.startsWith('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'no-cache');
          }
          res.end(req.method === 'HEAD' ? undefined : gz);
        };
        if (cached && cached.mtimeMs === stat.mtimeMs) {
          sendGz(cached.gz);
          return;
        }
        fs.readFile(fullPath, (readErr, buf) => {
          if (readErr) return next();
          zlib.gzip(buf, { level: 6 }, (gzErr, gzBuf) => {
            if (gzErr) return next();
            if (gzipCache.size < 80) {
              gzipCache.set(fullPath, { mtimeMs: stat.mtimeMs, gz: gzBuf });
            }
            sendGz(gzBuf);
          });
        });
      });
    });

    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distDir, {
        maxAge: 0,
      })
    );
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`PrintPrep Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
