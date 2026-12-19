import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

interface RelayFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  pageCount?: number;
  dataBase64: string;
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
}

const PORT = 3000;
const JOB_TTL_MS = 15 * 60 * 1000;
const MAX_JOBS_PER_DESK = 20;
const MAX_FILES_PER_JOB = 15;
const MAX_JOB_RAW_BYTES = 26 * 1024 * 1024;
const DESK_CODE_REGEX = /^DK-[A-F0-9]{16}$/;
const JOB_ID_REGEX = /^JOB-[A-Z0-9\-_]{4,48}$/;

const ALLOWED_EXT_REGEX = /\.(jpe?g|png|webp|pdf|xlsx?|csv)$/i;
const ALLOWED_MIME_PREFIXES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/csv',
  'application/octet-stream',
];

const deskQueues = new Map<string, DeskQueue>();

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

function pruneExpiredJobs(): void {
  const now = Date.now();
  for (const [deskCode, desk] of deskQueues.entries()) {
    const before = desk.jobs.length;
    const removedIds: string[] = [];
    desk.jobs = desk.jobs.filter((job) => {
      const keep = job.expiresAtMs > now;
      if (!keep) removedIds.push(job.jobId);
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
}

const pruneTimer = setInterval(pruneExpiredJobs, 60_000);
pruneTimer.unref();

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '40mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/share-target', (_req, res) => {
    res.redirect(303, '/?shared=1');
  });

  // Public Customer Upload Endpoint (No PIN, No Login — Name + Files only, strictly in RAM)
  app.post('/api/transfer/:deskCode', (req, res) => {
    const deskCode = String(req.params.deskCode || '').trim().toUpperCase();
    if (!DESK_CODE_REGEX.test(deskCode)) {
      res.status(400).json({ error: 'INVALID_DESK_CODE' });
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

    const customerName = String(body.customerName ?? '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 60);

    if (customerName.length < 1) {
      res.status(400).json({ error: 'CUSTOMER_NAME_REQUIRED' });
      return;
    }

    const printColor: 'color' | 'bw' = body.printColor === 'bw' ? 'bw' : 'color';
    const rawCopies = Number(body.copies);
    const copies = Number.isFinite(rawCopies)
      ? Math.max(1, Math.min(99, Math.round(rawCopies)))
      : 1;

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

      if (!/^[A-Za-z0-9+/=]+$/.test(dataBase64)) {
        res.status(400).json({ error: 'INVALID_BASE64' });
        return;
      }

      const approxBytes = Math.floor((dataBase64.length * 3) / 4);
      if (approxBytes <= 0 || approxBytes > MAX_JOB_RAW_BYTES) {
        res.status(413).json({ error: 'FILE_TOO_LARGE' });
        return;
      }

      totalRawBytes += approxBytes;
      if (totalRawBytes > MAX_JOB_RAW_BYTES) {
        res.status(413).json({ error: 'TOTAL_PAYLOAD_TOO_LARGE' });
        return;
      }

      const rawPageCount = Number(f.pageCount);
      const pageCount =
        Number.isFinite(rawPageCount) && rawPageCount >= 1
          ? Math.min(500, Math.round(rawPageCount))
          : undefined;

      sanitizedFiles.push({
        id: `F-${i + 1}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        name,
        mimeType,
        size: approxBytes,
        ...(pageCount ? { pageCount } : {}),
        dataBase64,
      });
    }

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

    res.status(201).json({
      ok: true,
      jobId: job.jobId,
      deskOnline: desk.clients.size > 0,
      expiresAtMs: job.expiresAtMs,
    });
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

  // Shop PC: atomically consume job & immediately wipe files from server RAM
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
        files: job.files,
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
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    try {
      const parsed = new URL(request.url || '/', 'http://localhost');
      if (parsed.pathname === '/ws/desk') {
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
          const code = String(msg.deskCode ?? '').trim().toUpperCase();
          const secret = String(msg.deskSecret ?? '').trim();
          if (!verifyDeskAuth(code, secret)) {
            ws.send(JSON.stringify({ type: 'auth_error', error: 'UNAUTHORIZED' }));
            ws.close(4003, 'UNAUTHORIZED');
            return;
          }

          clearTimeout(authTimeout);
          if (authedDeskCode && authedDeskCode !== code) {
            deskQueues.get(authedDeskCode)?.clients.delete(ws);
          }
          authedDeskCode = code;
          const desk = getOrCreateDesk(code);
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
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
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
