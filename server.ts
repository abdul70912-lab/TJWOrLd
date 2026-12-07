import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { type DecodedIdToken, getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const BOOTSTRAP_ADMIN_EMAIL = 'abdul70912@gmail.com';
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const LEDGER_PATH = path.resolve(UPLOADS_DIR, '.ledger.json');
const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB per file
const ADMIN_SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 32
    ? process.env.ADMIN_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const FILE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_UID_RE = /^[a-zA-Z0-9_\-]{1,128}$/;

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

interface FirebaseAppletConfig {
  projectId: string;
}

let resolvedProjectId = process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '';
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
if (fs.existsSync(firebaseConfigPath)) {
  try {
    const firebaseConfigRaw = fs.readFileSync(firebaseConfigPath, 'utf8');
    const parsed = JSON.parse(firebaseConfigRaw) as FirebaseAppletConfig;
    if (parsed?.projectId) resolvedProjectId = parsed.projectId;
  } catch {
    // Use env fallback
  }
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp(resolvedProjectId ? { projectId: resolvedProjectId } : undefined);
const adminAuth = getAuth(adminApp);

interface FileRecord {
  fileId: string;
  ownerUid: string;
  visibility: 'public' | 'friends' | 'private';
  allowedUids: string[];
  originalName: string;
  storedName: string;
  mimeType: string;
  size: number;
  category: string;
  createdAt: string;
}

function readLedger(): Record<string, FileRecord> {
  const safeMap: Record<string, FileRecord> = Object.create(null) as Record<string, FileRecord>;
  try {
    if (!fs.existsSync(LEDGER_PATH)) return safeMap;
    const raw = fs.readFileSync(LEDGER_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, FileRecord>;
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (FILE_ID_RE.test(k) && v && typeof v === 'object') {
          safeMap[k] = v;
        }
      }
    }
    return safeMap;
  } catch {
    return safeMap;
  }
}

function getLedgerRecord(ledger: Record<string, FileRecord>, fileId: string): FileRecord | null {
  if (!FILE_ID_RE.test(fileId)) return null;
  if (!Object.prototype.hasOwnProperty.call(ledger, fileId)) return null;
  return ledger[fileId];
}

function writeLedger(ledger: Record<string, FileRecord>): void {
  const tmpPath = `${LEDGER_PATH}.tmp`;
  const plain: Record<string, FileRecord> = {};
  for (const key of Object.keys(ledger)) {
    if (FILE_ID_RE.test(key)) {
      plain[key] = ledger[key];
    }
  }
  fs.writeFileSync(tmpPath, JSON.stringify(plain, null, 2), 'utf8');
  fs.renameSync(tmpPath, LEDGER_PATH);
}

const ALLOWED_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif',
  '.mp4', '.webm', '.mov',
  '.pdf', '.txt', '.md', '.doc', '.docx', '.csv',
  '.apk',
  '.mp3', '.wav', '.ogg', '.m4a',
]);

const INLINE_SAFE_MIMES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'video/mp4', 'video/webm', 'video/quicktime',
  'audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4',
  'application/pdf', 'text/plain',
]);

function inferMimeFromExt(ext: string, fallback: string): string {
  switch (ext) {
    case '.apk': return 'application/vnd.android.package-archive';
    case '.pdf': return 'application/pdf';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.png': return 'image/png';
    case '.webp': return 'image/webp';
    case '.gif': return 'image/gif';
    case '.mp4': return 'video/mp4';
    case '.webm': return 'video/webm';
    case '.mov': return 'video/quicktime';
    case '.mp3': return 'audio/mpeg';
    case '.wav': return 'audio/wav';
    case '.ogg': return 'audio/ogg';
    case '.m4a': return 'audio/mp4';
    case '.txt':
    case '.md':
    case '.csv': return 'text/plain';
    default: return fallback || 'application/octet-stream';
  }
}

function validateFileMagicBytes(filePath: string, ext: string): boolean {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(4096);
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);

    if (bytesRead === 0) return false;
    const head = buf.subarray(0, bytesRead);

    switch (ext) {
      case '.jpg':
      case '.jpeg':
        return bytesRead >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      case '.png':
        return (
          bytesRead >= 8 &&
          head[0] === 0x89 &&
          head[1] === 0x50 &&
          head[2] === 0x4e &&
          head[3] === 0x47 &&
          head[4] === 0x0d &&
          head[5] === 0x0a &&
          head[6] === 0x1a &&
          head[7] === 0x0a
        );
      case '.gif': {
        const sig = head.subarray(0, 6).toString('ascii');
        return sig === 'GIF87a' || sig === 'GIF89a';
      }
      case '.webp':
        return (
          bytesRead >= 12 &&
          head.subarray(0, 4).toString('ascii') === 'RIFF' &&
          head.subarray(8, 12).toString('ascii') === 'WEBP'
        );
      case '.pdf':
        return head.subarray(0, 5).toString('ascii') === '%PDF-';
      case '.apk':
      case '.docx':
        return (
          bytesRead >= 4 &&
          head[0] === 0x50 &&
          head[1] === 0x4b &&
          (head[2] === 0x03 || head[2] === 0x05) &&
          (head[3] === 0x04 || head[3] === 0x06)
        );
      case '.doc':
        // Legacy OLE2 Compound Document or UTF-8/RTF text export
        return (
          (bytesRead >= 8 &&
            head[0] === 0xd0 &&
            head[1] === 0xcf &&
            head[2] === 0x11 &&
            head[3] === 0xe0) ||
          !head.includes(0x00)
        );
      case '.mp4':
      case '.mov':
      case '.m4a':
        return bytesRead >= 8 && head.subarray(4, 8).toString('ascii') === 'ftyp';
      case '.webm':
        return (
          bytesRead >= 4 &&
          head[0] === 0x1a &&
          head[1] === 0x45 &&
          head[2] === 0xdf &&
          head[3] === 0xa3
        );
      case '.wav':
        return (
          bytesRead >= 12 &&
          head.subarray(0, 4).toString('ascii') === 'RIFF' &&
          head.subarray(8, 12).toString('ascii') === 'WAVE'
        );
      case '.ogg':
        return bytesRead >= 4 && head.subarray(0, 4).toString('ascii') === 'OggS';
      case '.mp3':
        return (
          (bytesRead >= 3 && head.subarray(0, 3).toString('ascii') === 'ID3') ||
          (bytesRead >= 2 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0)
        );
      case '.txt':
      case '.md':
      case '.csv':
        return !head.includes(0x00);
      default:
        return false;
    }
  } catch {
    return false;
  }
}

interface AdminSessionPayload {
  uid: string;
  email: string;
  mode: 'admin';
  iat: number;
  exp: number;
  nonce: string;
}

function signAdminSessionToken(uid: string, email: string): { token: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + ADMIN_SESSION_TTL_MS;
  const payload: AdminSessionPayload = {
    uid,
    email: email.toLowerCase(),
    mode: 'admin',
    iat: now,
    exp: expiresAt,
    nonce: crypto.randomBytes(12).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return { token: `${encoded}.${sig}`, expiresAt };
}

function verifyAdminSessionToken(
  token: string | undefined,
  expectedUid: string,
  expectedEmail: string,
): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as AdminSessionPayload;
    if (
      payload.mode !== 'admin' ||
      payload.uid !== expectedUid ||
      payload.email.toLowerCase() !== expectedEmail.toLowerCase() ||
      payload.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL ||
      typeof payload.exp !== 'number' ||
      Date.now() > payload.exp
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// Simple in-memory sliding-window rate limiter
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const prev = rateBuckets.get(key) || [];
  const active = prev.filter((ts) => ts > cutoff);
  if (active.length >= maxRequests) {
    rateBuckets.set(key, active);
    return false;
  }
  active.push(now);
  rateBuckets.set(key, active);
  if (rateBuckets.size > 5000) {
    rateBuckets.clear();
  }
  return true;
}

interface AuthedRequest extends Request {
  user?: DecodedIdToken;
}

async function verifyBearer(req: Request): Promise<DecodedIdToken | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token || token.length > 8192) return null;
  try {
    return await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }
}

function isAdminToken(decoded: DecodedIdToken | null | undefined): boolean {
  return Boolean(
    decoded?.email_verified && decoded?.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL,
  );
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const decoded = await verifyBearer(req);
  if (!decoded || !decoded.email_verified) {
    res.status(401).json({ error: 'Verified sign-in is required.' });
    return;
  }
  req.user = decoded;
  next();
}

function requireAdminSession(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || !isAdminToken(req.user)) {
    res.status(403).json({ error: 'Administrator account privileges required.' });
    return;
  }
  const sessionToken = req.header('x-admin-session');
  if (!verifyAdminSessionToken(sessionToken, req.user.uid, req.user.email || '')) {
    res.status(403).json({
      error: 'Active Admin Login session is required. Re-authenticate and choose Admin Login.',
    });
    return;
  }
  next();
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeId = crypto.randomUUID();
    cb(null, `${safeId}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error(`Unsupported file extension: ${ext || 'unknown'}`));
      return;
    }
    cb(null, true);
  },
});

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  // Baseline security headers (without blocking preview iframe embedding)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'memory-museum' });
  });

  // Explicit dual-mode role verification endpoint for abdul70912@gmail.com
  app.post('/api/auth/session-mode', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    if (!checkRateLimit(`session:${uid}`, 25, 5 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many role verification attempts. Try again shortly.' });
      return;
    }

    const mode = (req.body as { mode?: unknown })?.mode;
    if (mode !== 'user' && mode !== 'admin') {
      res.status(400).json({ error: 'Mode must be "user" or "admin".' });
      return;
    }

    if (mode === 'admin') {
      if (!isAdminToken(req.user)) {
        res.status(403).json({
          error: 'Only the verified platform administrator email may start an Admin session.',
        });
        return;
      }
      const { token, expiresAt } = signAdminSessionToken(uid, req.user!.email || '');
      res.json({ mode: 'admin', adminSessionToken: token, expiresAt });
      return;
    }

    res.json({ mode: 'user', adminSessionToken: null });
  });

  // Upload a real file (photo, video, PDF, doc, APK, audio)
  app.post('/api/files/upload', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    if (!checkRateLimit(`upload:${uid}`, 25, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Upload rate limit reached. Please wait a few minutes.' });
      return;
    }

    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'Upload failed.';
        res.status(400).json({ error: message });
        return;
      }
      if (!req.file || !req.user) {
        res.status(400).json({ error: 'No file uploaded.' });
        return;
      }

      const ext = path.extname(req.file.originalname).toLowerCase();
      const uploadedPath = path.resolve(UPLOADS_DIR, req.file.filename);
      if (
        !uploadedPath.startsWith(UPLOADS_DIR + path.sep) ||
        !validateFileMagicBytes(uploadedPath, ext)
      ) {
        if (fs.existsSync(uploadedPath)) {
          fs.unlinkSync(uploadedPath);
        }
        res.status(400).json({
          error: 'Uploaded file contents do not match the declared file type.',
        });
        return;
      }

      const rawVis = typeof req.body.visibility === 'string' ? req.body.visibility : 'private';
      const visibility: 'public' | 'friends' | 'private' =
        rawVis === 'public' || rawVis === 'friends' ? rawVis : 'private';
      const category = typeof req.body.category === 'string' ? req.body.category.slice(0, 40) : 'memory';

      let allowedUids: string[] = [];
      if (typeof req.body.allowedUids === 'string' && req.body.allowedUids.trim()) {
        try {
          const parsed = JSON.parse(req.body.allowedUids);
          if (Array.isArray(parsed)) {
            allowedUids = parsed
              .filter((u): u is string => typeof u === 'string' && VALID_UID_RE.test(u))
              .slice(0, 50);
          }
        } catch {
          allowedUids = [];
        }
      }

      const fileId = path.basename(req.file.filename, ext);
      const mimeType = inferMimeFromExt(ext, req.file.mimetype);
      const sanitizedOriginal = path
        .basename(req.file.originalname)
        .replace(/[^a-zA-Z0-9._\- ]/g, '_')
        .slice(0, 180);

      const record: FileRecord = {
        fileId,
        ownerUid: req.user.uid,
        visibility,
        allowedUids,
        originalName: sanitizedOriginal || `artifact${ext}`,
        storedName: req.file.filename,
        mimeType,
        size: req.file.size,
        category,
        createdAt: new Date().toISOString(),
      };

      const ledger = readLedger();
      ledger[fileId] = record;
      writeLedger(ledger);

      res.status(201).json({
        fileId: record.fileId,
        fileUrl: `/api/files/${record.fileId}`,
        fileName: record.originalName,
        mimeType: record.mimeType,
        fileSize: record.size,
        visibility: record.visibility,
      });
    });
  });

  // Protected file retrieval & download (Header Bearer Auth only, never query tokens)
  app.get('/api/files/:fileId', async (req: Request, res: Response) => {
    const fileId = String(req.params.fileId || '');
    if (!FILE_ID_RE.test(fileId)) {
      res.status(400).json({ error: 'Invalid file identifier.' });
      return;
    }

    const ledger = readLedger();
    const record = getLedgerRecord(ledger, fileId);
    if (!record) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    if (record.visibility !== 'public') {
      const decoded = await verifyBearer(req);
      if (!decoded || !decoded.email_verified) {
        res.status(401).json({ error: 'Sign in required to view protected artifact.' });
        return;
      }
      const isAllowedFriend =
        record.visibility === 'friends' && record.allowedUids.includes(decoded.uid);
      const hasAdminOverride =
        isAdminToken(decoded) &&
        verifyAdminSessionToken(req.header('x-admin-session'), decoded.uid, decoded.email || '');
      if (decoded.uid !== record.ownerUid && !isAllowedFriend && !hasAdminOverride) {
        res.status(403).json({ error: 'Access denied to private artifact.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store');
    }

    const resolvedPath = path.resolve(UPLOADS_DIR, record.storedName);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'Artifact file missing on disk.' });
      return;
    }

    const forceDownload = req.query.download === '1' || !INLINE_SAFE_MIMES.has(record.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Content-Type', record.mimeType);
    res.setHeader(
      'Content-Disposition',
      `${forceDownload ? 'attachment' : 'inline'}; filename="${record.originalName}"`,
    );
    res.sendFile(resolvedPath);
  });

  // Update file visibility / allowed friends
  app.patch('/api/files/:fileId/access', requireAuth, (req: AuthedRequest, res: Response) => {
    const fileId = String(req.params.fileId || '');
    if (!FILE_ID_RE.test(fileId)) {
      res.status(400).json({ error: 'Invalid file identifier.' });
      return;
    }

    const ledger = readLedger();
    const record = getLedgerRecord(ledger, fileId);
    if (!record) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const hasAdminOverride =
      Boolean(req.user) &&
      isAdminToken(req.user) &&
      verifyAdminSessionToken(req.header('x-admin-session'), req.user!.uid, req.user!.email || '');

    if (!req.user || (record.ownerUid !== req.user.uid && !hasAdminOverride)) {
      res.status(403).json({ error: 'Only the artifact owner may change access permissions.' });
      return;
    }

    const { visibility, allowedUids } = req.body as { visibility?: unknown; allowedUids?: unknown };
    if (visibility === 'public' || visibility === 'friends' || visibility === 'private') {
      record.visibility = visibility;
    }
    if (Array.isArray(allowedUids)) {
      record.allowedUids = allowedUids
        .filter((u): u is string => typeof u === 'string' && VALID_UID_RE.test(u))
        .slice(0, 100);
    }
    ledger[fileId] = record;
    writeLedger(ledger);
    res.json({ fileId: record.fileId, visibility: record.visibility, allowedUids: record.allowedUids });
  });

  // Delete uploaded file
  app.delete('/api/files/:fileId', requireAuth, (req: AuthedRequest, res: Response) => {
    const fileId = String(req.params.fileId || '');
    if (!FILE_ID_RE.test(fileId)) {
      res.status(400).json({ error: 'Invalid file identifier.' });
      return;
    }

    const ledger = readLedger();
    const record = getLedgerRecord(ledger, fileId);
    if (!record) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const hasAdminOverride =
      Boolean(req.user) &&
      isAdminToken(req.user) &&
      verifyAdminSessionToken(req.header('x-admin-session'), req.user!.uid, req.user!.email || '');

    if (!req.user || (record.ownerUid !== req.user.uid && !hasAdminOverride)) {
      res.status(403).json({ error: 'Only the owner or active admin can delete this file.' });
      return;
    }

    const resolvedPath = path.resolve(UPLOADS_DIR, record.storedName);
    if (resolvedPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolvedPath)) {
      fs.unlinkSync(resolvedPath);
    }
    delete ledger[fileId];
    writeLedger(ledger);
    res.json({ deleted: fileId });
  });

  // User data export (files owned by user)
  app.get('/api/export/files', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const ledger = readLedger();
    const owned = Object.values(ledger)
      .filter((r) => r.ownerUid === uid)
      .map(({ storedName: _s, ...safe }) => safe);
    res.json({ exportedAt: new Date().toISOString(), uid, files: owned });
  });

  // Admin storage monitoring (requires BOTH verified abdul70912@gmail.com AND active Admin Login session)
  app.get(
    '/api/admin/storage',
    requireAuth,
    requireAdminSession,
    (_req: AuthedRequest, res: Response) => {
      const ledger = readLedger();
      const records = Object.values(ledger);
      let totalBytes = 0;
      const byType: Record<string, { count: number; bytes: number }> = {};

      for (const r of records) {
        totalBytes += r.size;
        const key = r.mimeType.split('/')[0] || 'other';
        if (!byType[key]) byType[key] = { count: 0, bytes: 0 };
        byType[key].count += 1;
        byType[key].bytes += r.size;
      }

      res.json({
        totalFiles: records.length,
        totalBytes,
        byType,
        recentFiles: records.slice(-12).reverse().map(({ storedName: _s, ...safe }) => safe),
      });
    },
  );

  // Clean JSON parse error handler (no stack traces leaked)
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    next(err);
  });

  const server = http.createServer(app);

  // Real-time WebSocket server for presence, typing, instant chat & live notifications
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  const onlineSockets = new Map<string, Set<WebSocket>>();
  const VALID_NOTIFY_TYPES = new Set([
    'friend_request',
    'friend_accept',
    'message',
    'comment',
    'reaction',
    'upload',
  ]);

  function canonicalPairId(a: string, b: string): string {
    return a < b ? `${a}_${b}` : `${b}_${a}`;
  }

  function sendToUid(targetUid: string, payloadObj: Record<string, unknown>): void {
    const targets = onlineSockets.get(targetUid);
    if (!targets) return;
    const out = JSON.stringify(payloadObj);
    for (const targetWs of targets) {
      if (targetWs.readyState === WebSocket.OPEN) {
        targetWs.send(out);
      }
    }
  }

  function broadcastPresence(): void {
    const onlineUids = Array.from(onlineSockets.keys());
    const payload = JSON.stringify({ type: 'presence:list', onlineUids });
    for (const clients of onlineSockets.values()) {
      for (const client of clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(payload);
        }
      }
    }
  }

  wss.on('connection', (ws) => {
    let authedUid: string | null = null;
    const authTimeout = setTimeout(() => {
      if (!authedUid) {
        ws.close(1008, 'Authentication timeout');
      }
    }, 10000);

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          token?: string;
          recipientId?: string;
          isTyping?: boolean;
          chatId?: string;
          messageId?: string;
          text?: string;
          attachmentName?: string;
          actorName?: string;
          eventType?: string;
          title?: string;
          body?: string;
          targetSection?: string;
        };

        if (msg.type === 'auth' && typeof msg.token === 'string' && msg.token.length <= 8192) {
          const decoded = await adminAuth.verifyIdToken(msg.token);
          if (!decoded.email_verified) {
            ws.close(1008, 'Verified email required');
            return;
          }
          authedUid = decoded.uid;
          clearTimeout(authTimeout);
          if (!onlineSockets.has(authedUid)) {
            onlineSockets.set(authedUid, new Set());
          }
          const userSet = onlineSockets.get(authedUid)!;
          if (userSet.size >= 5) {
            const oldest = userSet.values().next().value;
            if (oldest) {
              userSet.delete(oldest);
              oldest.close(1008, 'Session limit exceeded');
            }
          }
          userSet.add(ws);
          broadcastPresence();
          return;
        }

        if (!authedUid) return;

        if (
          msg.type === 'chat:typing' &&
          typeof msg.recipientId === 'string' &&
          VALID_UID_RE.test(msg.recipientId) &&
          msg.recipientId !== authedUid
        ) {
          sendToUid(msg.recipientId, {
            type: 'chat:typing',
            senderId: authedUid,
            isTyping: Boolean(msg.isTyping),
          });
          return;
        }

        if (
          msg.type === 'chat:message' &&
          typeof msg.recipientId === 'string' &&
          VALID_UID_RE.test(msg.recipientId) &&
          msg.recipientId !== authedUid &&
          typeof msg.chatId === 'string' &&
          msg.chatId === canonicalPairId(authedUid, msg.recipientId)
        ) {
          sendToUid(msg.recipientId, {
            type: 'chat:message',
            chatId: msg.chatId,
            messageId: typeof msg.messageId === 'string' ? msg.messageId.slice(0, 128) : undefined,
            senderId: authedUid,
            recipientId: msg.recipientId,
            text: typeof msg.text === 'string' ? msg.text.slice(0, 500) : '',
            attachmentName:
              typeof msg.attachmentName === 'string' ? msg.attachmentName.slice(0, 120) : '',
            createdAt: Date.now(),
          });
          return;
        }

        if (
          msg.type === 'notify:event' &&
          typeof msg.recipientId === 'string' &&
          VALID_UID_RE.test(msg.recipientId) &&
          msg.recipientId !== authedUid &&
          typeof msg.eventType === 'string' &&
          VALID_NOTIFY_TYPES.has(msg.eventType) &&
          typeof msg.title === 'string' &&
          msg.title.trim().length > 0
        ) {
          sendToUid(msg.recipientId, {
            type: 'notify:event',
            actorId: authedUid,
            actorName: typeof msg.actorName === 'string' ? msg.actorName.slice(0, 80) : 'Member',
            recipientId: msg.recipientId,
            eventType: msg.eventType,
            title: msg.title.slice(0, 120),
            body: typeof msg.body === 'string' ? msg.body.slice(0, 240) : '',
            targetSection:
              typeof msg.targetSection === 'string' ? msg.targetSection.slice(0, 40) : 'home',
            createdAt: Date.now(),
          });
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (authedUid && onlineSockets.has(authedUid)) {
        const set = onlineSockets.get(authedUid)!;
        set.delete(ws);
        if (set.size === 0) {
          onlineSockets.delete(authedUid);
        }
        broadcastPresence();
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distIndex = path.resolve(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (!fs.existsSync(distIndex)) {
        res.status(503).send('Production bundle not built yet. Run "npm run build" first.');
        return;
      }
      res.sendFile(distIndex);
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`The Memory Museum server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
