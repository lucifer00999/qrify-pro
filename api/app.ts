import 'dotenv/config';
import express, { type Request, type Response, type NextFunction, type Express } from 'express';
import multer from 'multer';
import { handleUpload } from '@vercel/blob/client';
import { put as putVercelBlob } from '@vercel/blob';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import {
  PLAN_DEFINITIONS,
  type ActivityLogRecord,
  type AllowedFileMime,
  type ContentVersionRecord,
  type PlanTier,
  type QrCodeRecord,
  type QrStatus,
  type ScanEventRecord,
  type UserProfile,
} from '../src/types.ts';
import {
  MAX_UPLOAD_BYTES,
  aggregateScanAnalytics,
  applyContentReplacement,
  canCreateActiveQr,
  generatePermanentPublicId,
  isLikelyBotUserAgent,
  isSafeExternalUrl,
  isValidPublicId,
  normalizeBaseUrl,
  parseClientAgent,
  validateFileMetadata,
  verifyFileMagicBytes,
} from '../src/utils/qrLogic.ts';

function resolveWritableStorageRoot(): string {
  if (process.env.VERCEL === '1' || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'qrify-pro-storage');
  }
  const localDir = path.resolve(process.cwd(), 'storage');
  try {
    fs.mkdirSync(localDir, { recursive: true });
    fs.accessSync(localDir, fs.constants.W_OK);
    return localDir;
  } catch {
    return path.join(os.tmpdir(), 'qrify-pro-storage');
  }
}

const STORAGE_ROOT = resolveWritableStorageRoot();
const UPLOADS_DIR = path.resolve(STORAGE_ROOT, 'uploads');
const STORE_FILE = path.resolve(STORAGE_ROOT, 'store.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Session signing key (never hardcoded; cryptographically strong fallback in memory)
const SESSION_SECRET = process.env.SESSION_SECRET || (process.env.VERCEL === '1' ? '' : crypto.randomBytes(32).toString('hex'));
const BOOTSTRAP_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

interface StoredPasswordUser {
  profile: UserProfile;
  passwordSalt: string;
  passwordHash: string;
}

interface PasswordResetToken {
  token: string;
  uid: string;
  email: string;
  expiresAt: number;
}

interface StoredFileMeta {
  fileId: string;
  storedFileName: string;
  originalName: string;
  mimeType: AllowedFileMime;
  size: number;
  ownerId: string;
  createdAt: string;
}

interface ServerStore {
  users: Record<string, StoredPasswordUser>;
  qrCodes: Record<string, QrCodeRecord>;
  versions: Record<string, ContentVersionRecord[]>;
  scanEvents: ScanEventRecord[];
  activityLogs: ActivityLogRecord[];
  files: Record<string, StoredFileMeta>;
  resetTokens: Record<string, PasswordResetToken>;
}

function createSamplePdfBuffer(title: string, subtitle: string, lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const textOps: string[] = [
    'BT',
    '/F1 22 Tf',
    '54 740 Td',
    `(${esc(title)}) Tj`,
    '/F1 12 Tf',
    '0 -26 Td',
    `(${esc(subtitle)}) Tj`,
    '0 -24 Td',
    '/F1 11 Tf',
  ];
  for (const line of lines) {
    textOps.push(`(${esc(line)}) Tj`);
    textOps.push('0 -20 Td');
  }
  textOps.push('ET');
  const stream = textOps.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

const SAMPLE_FILE_ID = 'sample-arboretum-menu-v1';

function buildSamplePdf(): Buffer {
  return createSamplePdfBuffer(
    'THE ARBORETUM CAFE - SEASONAL MENU',
    'Published via QRIFY PRO Permanent QR Code (Version 1)',
    [
      'COFFEE & ESPRESSO',
      'Oat Milk Flat White .................................... $4.80',
      'Single-Origin Pour Over ................................ $5.40',
      'Cold Brew Tonic with Citrus ............................ $5.20',
      '',
      'ALL-DAY KITCHEN',
      'Avocado Sourdough with Poached Egg ..................... $14.50',
      'Roasted Mushroom Tartine & Thyme ....................... $13.80',
      'Almond Butter Croissant (Baked Fresh Daily) ............ $5.20',
      '',
      'Note: Owners update this menu PDF anytime - the printed table QR never changes.',
    ]
  );
}

let adminFirestore: Firestore | null = null;
let firestorePersistenceReady = false;
let firestoreWriteQueue: Promise<void> = Promise.resolve();
let firestorePersistenceError: string | null = null;

// Custom email/password accounts use the server store. On Vercel, mirror that
// store to Firestore (default database) because function filesystems are ephemeral.
try {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (serviceAccountJson) {
    const serviceAccount = JSON.parse(serviceAccountJson) as Record<string, unknown>;
    const appName = 'qrify-pro-server';
    const adminApp = getApps().find((entry) => entry.name === appName) || initializeApp({
      credential: cert(serviceAccount as never),
      projectId: String(serviceAccount.project_id || process.env.FIREBASE_PROJECT_ID || firebaseConfig.projectId),
    }, appName);
    adminFirestore = getFirestore(adminApp);
  }
} catch (err) {
  console.error('Firebase Admin persistence could not be initialized:', err instanceof Error ? err.message : err);
}

function cloneServerStore(value: ServerStore): ServerStore {
  return JSON.parse(JSON.stringify(value)) as ServerStore;
}

function serverStoreMaps(value: ServerStore): Record<string, Record<string, unknown>> {
  return {
    users: value.users as unknown as Record<string, unknown>,
    qrCodes: value.qrCodes as unknown as Record<string, unknown>,
    versions: value.versions as unknown as Record<string, unknown>,
    files: value.files as unknown as Record<string, unknown>,
    resetTokens: value.resetTokens as unknown as Record<string, unknown>,
    scanEvents: Object.fromEntries(value.scanEvents.map((item) => [item.eventId, item])),
    activityLogs: Object.fromEntries(value.activityLogs.map((item) => [item.logId, item])),
  };
}

const SERVER_STORE_COLLECTIONS: Record<string, string> = {
  users: 'qrify_server_users',
  qrCodes: 'qrify_server_qr_codes',
  versions: 'qrify_server_versions',
  files: 'qrify_server_files',
  resetTokens: 'qrify_server_reset_tokens',
  scanEvents: 'qrify_server_scan_events',
  activityLogs: 'qrify_server_activity_logs',
};

async function persistServerStoreSnapshot(snapshot: ServerStore) {
  if (!adminFirestore) return;
  const previous = lastFirestoreSnapshot ? serverStoreMaps(lastFirestoreSnapshot) : {};
  const current = serverStoreMaps(snapshot);

  for (const [storeKey, collectionName] of Object.entries(SERVER_STORE_COLLECTIONS)) {
    const collectionRef = adminFirestore.collection(collectionName);
    const before = previous[storeKey] || {};
    const after = current[storeKey] || {};
    const existingDocs = await collectionRef.get();
    const existingIds = new Set(existingDocs.docs.map((doc) => doc.id));
    let batch = adminFirestore.batch();
    let operations = 0;
    const commitIfNeeded = async () => {
      if (operations > 0) {
        await batch.commit();
        batch = adminFirestore!.batch();
        operations = 0;
      }
    };

    for (const doc of existingDocs.docs) {
      if (!(doc.id in after)) {
        batch.delete(doc.ref);
        operations += 1;
        if (operations >= 450) await commitIfNeeded();
      }
    }

    for (const [id, value] of Object.entries(after)) {
      const isNew = !existingIds.has(id);
      const hasChanged = JSON.stringify(before[id]) !== JSON.stringify(value);
      if (isNew || hasChanged) {
        batch.set(collectionRef.doc(id), value as Record<string, unknown>);
        operations += 1;
        if (operations >= 450) await commitIfNeeded();
      }
    }
    await commitIfNeeded();
  }
  lastFirestoreSnapshot = cloneServerStore(snapshot);
  firestorePersistenceError = null;
}

let lastFirestoreSnapshot: ServerStore | null = null;

function saveStore(storeData: ServerStore) {
  try {
    const tmpPath = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(storeData, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_FILE);
  } catch (err) {
    console.warn('Unable to flush store.json to disk:', err instanceof Error ? err.message : err);
  }

  if (adminFirestore && firestorePersistenceReady) {
    const snapshot = cloneServerStore(storeData);
    firestoreWriteQueue = firestoreWriteQueue
      .then(() => persistServerStoreSnapshot(snapshot))
      .catch((err) => {
        firestorePersistenceError = err instanceof Error ? err.message : String(err);
        console.error('Firestore server-store persistence failed:', firestorePersistenceError);
      });
  }
}

function loadStore(): ServerStore {
  if (fs.existsSync(STORE_FILE)) {
    try {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as ServerStore;
      if (parsed && parsed.users && parsed.qrCodes) {
        return parsed;
      }
    } catch (err) {
      console.error('Failed to parse store.json, initializing fresh store:', err);
    }
  }

  const now = new Date().toISOString();
  const sampleStoredName = `${SAMPLE_FILE_ID}.pdf`;
  const samplePath = path.resolve(UPLOADS_DIR, sampleStoredName);
  const samplePdf = buildSamplePdf();
  try {
    fs.writeFileSync(samplePath, samplePdf);
  } catch {
    // Will be served dynamically from buildSamplePdf() if disk write unavailable
  }

  const initial: ServerStore = {
    users: {},
    qrCodes: {
      'arboretum-menu-live': {
        publicId: 'arboretum-menu-live',
        userId: 'system-showcase',
        title: 'Seasonal Cafe & Brunch Menu',
        businessName: 'The Arboretum Cafe',
        description:
          'Freshly roasted single-origin coffee, artisanal pastries, and seasonal brunch plates. Updated directly by our kitchen without reprinting table QR cards.',
        category: 'Restaurant & Cafe',
        businessLogoUrl: '',
        coverImageUrl: '/src/assets/images/demo_menu_cover_1795243520254.jpg',
        currentFileUrl: `/api/files/${SAMPLE_FILE_ID}`,
        currentFileName: 'arboretum-seasonal-menu-v1.pdf',
        currentFileType: 'application/pdf',
        currentFileSize: samplePdf.length,
        currentVersion: 1,
        allowDownload: true,
        contactEmail: 'hello@arboretumcafe.example',
        contactPhone: '+1 (415) 555-0148',
        website: 'https://arboretumcafe.example',
        instagram: '@arboretumcafe',
        fgColor: '#211B35',
        bgColor: '#FFFFFF',
        qrSize: 320,
        ecLevel: 'M',
        frameStyle: 'minimal',
        ctaText: 'Scan for Menu',
        showLogoInQr: false,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
    },
    versions: {
      'arboretum-menu-live': [
        {
          versionId: 'v1-initial',
          qrId: 'arboretum-menu-live',
          userId: 'system-showcase',
          versionNumber: 1,
          fileUrl: `/api/files/${SAMPLE_FILE_ID}`,
          fileName: 'arboretum-seasonal-menu-v1.pdf',
          fileType: 'application/pdf',
          fileSize: samplePdf.length,
          changeNotes: 'Initial seasonal brunch menu publication',
          createdAt: now,
        },
      ],
    },
    scanEvents: [],
    activityLogs: [],
    files: {
      [SAMPLE_FILE_ID]: {
        fileId: SAMPLE_FILE_ID,
        storedFileName: sampleStoredName,
        originalName: 'arboretum-seasonal-menu-v1.pdf',
        mimeType: 'application/pdf',
        size: samplePdf.length,
        ownerId: 'system-showcase',
        createdAt: now,
      },
    },
    resetTokens: {},
  };

  saveStore(initial);
  return initial;
}

const store: ServerStore = loadStore();
const sampleQrSeed = store.qrCodes[SAMPLE_FILE_ID.replace('-v1', '-live')] || store.qrCodes['arboretum-menu-live'];
const sampleVersionSeed = store.versions['arboretum-menu-live'];
const sampleFileSeed = store.files[SAMPLE_FILE_ID];

function objectFromDocs<T>(docs: Array<{ id: string; data(): Record<string, unknown> }>): Record<string, T> {
  return Object.fromEntries(docs.map((item) => [item.id, item.data() as T]));
}

async function hydrateServerStoreFromFirestore() {
  if (!adminFirestore) return;
  await firestoreWriteQueue;
  const entries = await Promise.all(Object.entries(SERVER_STORE_COLLECTIONS).map(async ([key, name]) => {
    const snap = await adminFirestore!.collection(name).get();
    return [key, snap.docs] as const;
  }));
  const docsByKey = Object.fromEntries(entries) as Record<string, Array<{ id: string; data(): Record<string, unknown> }>>;

  store.users = objectFromDocs<StoredPasswordUser>(docsByKey.users || []);
  store.qrCodes = {
    ...(sampleQrSeed ? { [sampleQrSeed.publicId]: sampleQrSeed } : {}),
    ...objectFromDocs<QrCodeRecord>(docsByKey.qrCodes || []),
  };
  store.versions = {
    ...(sampleVersionSeed ? { 'arboretum-menu-live': sampleVersionSeed } : {}),
    ...objectFromDocs<ContentVersionRecord[]>(docsByKey.versions || []),
  };
  store.files = {
    ...(sampleFileSeed ? { [sampleFileSeed.fileId]: sampleFileSeed } : {}),
    ...objectFromDocs<StoredFileMeta>(docsByKey.files || []),
  };
  store.resetTokens = objectFromDocs<PasswordResetToken>(docsByKey.resetTokens || []);
  store.scanEvents = (docsByKey.scanEvents || []).map((item) => item.data() as unknown as ScanEventRecord)
    .sort((a, b) => a.scannedAt.localeCompare(b.scannedAt));
  store.activityLogs = (docsByKey.activityLogs || []).map((item) => item.data() as unknown as ActivityLogRecord)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const databaseSnapshot: ServerStore = {
    users: objectFromDocs<StoredPasswordUser>(docsByKey.users || []),
    qrCodes: objectFromDocs<QrCodeRecord>(docsByKey.qrCodes || []),
    versions: objectFromDocs<ContentVersionRecord[]>(docsByKey.versions || []),
    files: objectFromDocs<StoredFileMeta>(docsByKey.files || []),
    resetTokens: objectFromDocs<PasswordResetToken>(docsByKey.resetTokens || []),
    scanEvents: (docsByKey.scanEvents || []).map((item) => item.data() as unknown as ScanEventRecord),
    activityLogs: (docsByKey.activityLogs || []).map((item) => item.data() as unknown as ActivityLogRecord),
  };
  lastFirestoreSnapshot = databaseSnapshot;
  firestorePersistenceReady = true;
}

function passwordAuthAvailable(): boolean {
  return process.env.VERCEL !== '1' || Boolean(adminFirestore && SESSION_SECRET.length >= 32);
}

function requirePasswordAuthPersistence(_req: Request, res: Response, next: NextFunction) {
  if (!passwordAuthAvailable()) {
    return res.status(503).json({
      error: 'Email/password accounts require FIREBASE_SERVICE_ACCOUNT_JSON and a stable SESSION_SECRET on Vercel. Configure both in Project Settings → Environment Variables, then redeploy.',
    });
  }
  next();
}

// Password hashing via Node scrypt
function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return { salt: usedSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function signSessionToken(payload: { uid: string; email: string; role: string }): string {
  if (!SESSION_SECRET) throw new Error('SESSION_SECRET is not configured.');
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7; // 7 days
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifySessionToken(token: string): { uid: string; email: string; role: string } | null {
  if (!SESSION_SECRET) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    if (!decoded.uid || !decoded.email) return null;
    return { uid: String(decoded.uid), email: String(decoded.email), role: String(decoded.role || 'user') };
  } catch {
    return null;
  }
}

interface AuthUserContext {
  uid: string;
  email: string;
  role: 'user' | 'admin';
  provider: 'firebase' | 'password';
  emailVerified: boolean;
}

interface AuthRequest extends Request {
  authUser?: AuthUserContext;
}

async function resolveBearerUser(authHeader?: string): Promise<AuthUserContext | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  // 1. Check server-issued password session token
  const localPayload = verifySessionToken(token);
  if (localPayload) {
    const stored = store.users[localPayload.uid];
    if (!stored || stored.profile.status === 'suspended') return null;
    return {
      uid: stored.profile.uid,
      email: stored.profile.email,
      role: stored.profile.role,
      provider: 'password',
      emailVerified: stored.profile.emailVerified,
    };
  }

  // 2. Check Firebase Auth ID Token via Google's official public JWKS
  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${firebaseConfig.projectId}`,
      audience: firebaseConfig.projectId,
    });
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    const email = typeof payload.email === 'string' ? payload.email : '';
    const emailVerified = Boolean(payload.email_verified);
    if (!uid) return null;
    const isAdminEmail = emailVerified && email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
    return {
      uid,
      email,
      role: isAdminEmail ? 'admin' : 'user',
      provider: 'firebase',
      emailVerified,
    };
  } catch {
    return null;
  }
}

async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const user = await resolveBearerUser(req.headers.authorization);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  req.authUser = user;
  next();
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges are required for this action.' });
  }
  next();
}

// Lightweight sliding-window rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket?.remoteAddress ||
      'local';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
    }
    bucket.count += 1;
    return next();
  };
}

function recordActivity(
  userId: string,
  action: string,
  targetType: ActivityLogRecord['targetType'],
  targetId: string,
  targetTitle: string,
  details: string
) {
  store.activityLogs.unshift({
    logId: `log_${crypto.randomBytes(8).toString('hex')}`,
    userId,
    action,
    targetType,
    targetId,
    targetTitle,
    details: details.slice(0, 300),
    createdAt: new Date().toISOString(),
  });
  if (store.activityLogs.length > 2000) {
    store.activityLogs.length = 2000;
  }
}

async function uploadToVercelBlobIfConfigured(
  storedFileName: string,
  buffer: Buffer,
  mimeType: AllowedFileMime
): Promise<string | null> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) return null;
  try {
    const blob = await putVercelBlob(`qrify/${storedFileName}`, Buffer.from(buffer), {
      access: 'public',
      addRandomSuffix: true,
      contentType: mimeType,
      token,
    });
    return /^https:\/\//i.test(blob.url) ? blob.url : null;
  } catch (err) {
    console.error('Vercel Blob upload failed:', err instanceof Error ? err.message : err);
    return null;
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);

  // Capture raw body for Razorpay webhook signature verification
  app.use(
    express.json({
      limit: '2mb',
      verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  // Hydrate the server-side account store on every Vercel invocation. The
  // response waits for queued Firestore writes so successful mutations are durable.
  app.use(async (_req, res, next) => {
    if (adminFirestore) {
      try {
        await hydrateServerStoreFromFirestore();
      } catch (err) {
        console.error('Could not hydrate QRIFY PRO server data:', err instanceof Error ? err.message : err);
        return res.status(503).json({ error: 'The database is temporarily unavailable. Please retry shortly.' });
      }
    }

    const errorBeforeRequest = firestorePersistenceError;
    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      const send = () => {
        if (firestorePersistenceError && firestorePersistenceError !== errorBeforeRequest && res.statusCode < 400) {
          return originalJson({ error: 'The change could not be saved to persistent storage. Please retry.' });
        }
        return originalJson(body);
      };
      if (!adminFirestore) return send();
      void firestoreWriteQueue.then(send);
      return res;
    }) as Response['json'];
    next();
  });

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // ---------------------------------------------------------------------------
  // HEALTH & NON-SECRET RUNTIME CONFIG (Supports Vercel & Public QR Origin)
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req: Request, res: Response) => {
    return res.json({ status: 'ok', service: 'qrify-pro', timestamp: new Date().toISOString() });
  });

  app.get('/api/config', (_req: Request, res: Response) => {
    const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : '';
    const candidate =
      process.env.PUBLIC_APP_URL ||
      process.env.VITE_PUBLIC_APP_URL ||
      vercelProd ||
      process.env.SHARED_APP_URL ||
      '';
    const normalized = normalizeBaseUrl(candidate);
    return res.json({
      publicAppUrl: normalized || null,
      isVercel: process.env.VERCEL === '1',
      blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      passwordAuthConfigured: passwordAuthAvailable(),
      serverStorePersistent: Boolean(adminFirestore),
      razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    });
  });

  // ---------------------------------------------------------------------------
  // AUTH ROUTES (Email & Password + Verification + Password Reset)
  // ---------------------------------------------------------------------------
  app.post('/api/auth/register', rateLimit(20, 60_000), requirePasswordAuthPersistence, (req: Request, res: Response) => {
    const { email, password, fullName, businessName, category } = req.body || {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanName = typeof fullName === 'string' ? fullName.trim() : '';
    const cleanBusiness = typeof businessName === 'string' ? businessName.trim() : '';
    const cleanCategory = typeof category === 'string' && category.trim() ? category.trim() : 'Restaurant & Cafe';

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }
    if (!cleanName || cleanName.length < 2 || cleanName.length > 120) {
      return res.status(400).json({ error: 'Full name must be between 2 and 120 characters.' });
    }

    const exists = Object.values(store.users).some((u) => u.profile.email === cleanEmail);
    if (exists) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const uid = `usr_${crypto.randomBytes(10).toString('hex')}`;
    const now = new Date().toISOString();
    const { salt, hash } = hashPassword(password);
    // Password-created accounts cannot claim administrator privileges by choosing
    // the bootstrap email; admin access is reserved for verified Firebase Auth users.
    const isAdmin = false;

    const profile: UserProfile = {
      uid,
      email: cleanEmail,
      fullName: cleanName,
      businessName: cleanBusiness || `${cleanName}'s Business`,
      phone: '',
      category: cleanCategory,
      logoUrl: '',
      address: '',
      website: '',
      publicBaseUrl: '',
      instagram: '',
      facebook: '',
      linkedin: '',
      plan: 'free',
      role: isAdmin ? 'admin' : 'user',
      status: 'active',
      emailVerified: false,
      authProvider: 'password',
      createdAt: now,
      updatedAt: now,
    };

    store.users[uid] = { profile, passwordSalt: salt, passwordHash: hash };
    recordActivity(uid, 'Account Created', 'profile', uid, profile.businessName, 'Registered business account');
    saveStore(store);

    const token = signSessionToken({ uid, email: cleanEmail, role: profile.role });
    return res.status(201).json({ token, profile });
  });

  app.post('/api/auth/login', rateLimit(30, 60_000), requirePasswordAuthPersistence, (req: Request, res: Response) => {
    const { email, password } = req.body || {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const found = Object.values(store.users).find((u) => u.profile.email === cleanEmail);
    if (!found || !verifyPassword(password, found.passwordSalt, found.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (found.profile.status === 'suspended') {
      return res.status(403).json({ error: 'This account has been suspended by an administrator.' });
    }

    const token = signSessionToken({
      uid: found.profile.uid,
      email: found.profile.email,
      role: found.profile.role,
    });
    return res.json({ token, profile: found.profile });
  });

  app.post('/api/auth/forgot-password', rateLimit(15, 60_000), requirePasswordAuthPersistence, (req: Request, res: Response) => {
    const cleanEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    const found = Object.values(store.users).find((u) => u.profile.email === cleanEmail);
    if (!found) {
      return res.json({
        sent: true,
        message: 'If an account matches that email, a password reset code has been generated.',
      });
    }
    const resetCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    store.resetTokens[resetCode] = {
      token: resetCode,
      uid: found.profile.uid,
      email: cleanEmail,
      expiresAt: Date.now() + 30 * 60 * 1000,
    };
    saveStore(store);
    return res.json({
      sent: true,
      message: 'Reset code generated. Enter the code below along with your new password.',
      previewResetCode: resetCode,
    });
  });

  app.post('/api/auth/reset-password', rateLimit(15, 60_000), requirePasswordAuthPersistence, (req: Request, res: Response) => {
    const { code, newPassword } = req.body || {};
    const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (!cleanCode || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ error: 'Valid reset code and password (8+ characters) are required.' });
    }
    const entry = store.resetTokens[cleanCode];
    if (!entry || entry.expiresAt < Date.now()) {
      return res.status(400).json({ error: 'Reset code is invalid or has expired.' });
    }
    const user = store.users[entry.uid];
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }
    const { salt, hash } = hashPassword(newPassword);
    user.passwordSalt = salt;
    user.passwordHash = hash;
    user.profile.updatedAt = new Date().toISOString();
    delete store.resetTokens[cleanCode];
    saveStore(store);
    return res.json({ success: true, message: 'Password updated successfully. You can now sign in.' });
  });

  app.post('/api/auth/verify-email', requireAuth, (req: AuthRequest, res: Response) => {
    const stored = store.users[req.authUser!.uid];
    if (!stored) return res.status(404).json({ error: 'Account not found.' });
    stored.profile.emailVerified = true;
    stored.profile.updatedAt = new Date().toISOString();
    saveStore(store);
    return res.json({ profile: stored.profile });
  });

  // ---------------------------------------------------------------------------
  // USER PROFILE ROUTES
  // ---------------------------------------------------------------------------
  app.get('/api/me', requireAuth, (req: AuthRequest, res: Response) => {
    const stored = store.users[req.authUser!.uid];
    if (!stored) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    return res.json({ profile: stored.profile });
  });

  app.patch('/api/me', requireAuth, (req: AuthRequest, res: Response) => {
    const stored = store.users[req.authUser!.uid];
    if (!stored) return res.status(404).json({ error: 'Profile not found.' });

    const {
      fullName,
      businessName,
      phone,
      category,
      logoUrl,
      address,
      website,
      publicBaseUrl,
      instagram,
      facebook,
      linkedin,
    } = req.body || {};

    if (website && !isSafeExternalUrl(String(website))) {
      return res.status(400).json({ error: 'Website must start with http:// or https://.' });
    }
    if (publicBaseUrl && !normalizeBaseUrl(String(publicBaseUrl))) {
      return res.status(400).json({ error: 'Public QR domain must be a valid https:// or http:// URL.' });
    }

    const p = stored.profile;
    if (typeof fullName === 'string' && fullName.trim().length >= 2) p.fullName = fullName.trim().slice(0, 120);
    if (typeof businessName === 'string') p.businessName = businessName.trim().slice(0, 160);
    if (typeof phone === 'string') p.phone = phone.trim().slice(0, 40);
    if (typeof category === 'string') p.category = category.trim().slice(0, 80);
    if (typeof logoUrl === 'string') p.logoUrl = logoUrl.trim().slice(0, 500);
    if (typeof address === 'string') p.address = address.trim().slice(0, 300);
    if (typeof website === 'string') p.website = website.trim().slice(0, 300);
    if (typeof publicBaseUrl === 'string') {
      p.publicBaseUrl = publicBaseUrl.trim() ? normalizeBaseUrl(publicBaseUrl).slice(0, 300) : '';
    }
    if (typeof instagram === 'string') p.instagram = instagram.trim().slice(0, 200);
    if (typeof facebook === 'string') p.facebook = facebook.trim().slice(0, 200);
    if (typeof linkedin === 'string') p.linkedin = linkedin.trim().slice(0, 200);
    p.updatedAt = new Date().toISOString();

    recordActivity(p.uid, 'Profile Updated', 'profile', p.uid, p.businessName || p.fullName, 'Updated business profile details');
    saveStore(store);
    return res.json({ profile: p });
  });

  // Secure direct-to-Blob upload token exchange. The PDF/image bytes never
  // traverse a Vercel Function, so uploads above the function request limit work.
  app.post('/api/files/upload-token', rateLimit(30, 60_000), async (req: AuthRequest, res: Response) => {
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return res.status(503).json({ error: 'Connect a Vercel Blob store and add BLOB_READ_WRITE_TOKEN to enable cloud uploads.' });
    }
    try {
      const user = await resolveBearerUser(req.headers.authorization);
      if (!user) return res.status(401).json({ error: 'Authentication required. Please sign in again.' });
      // Enforce the account plan for server-managed users and an absolute cap
      // for Firebase users (their plan profile lives in the app's named database).
      const accountPlan = store.users[user.uid]?.profile.plan;
      const maximumSizeInBytes = Math.min((PLAN_DEFINITIONS[accountPlan || 'business']?.maxFileSizeMb || 51) * 1024 * 1024, MAX_UPLOAD_BYTES);
      const uploadResponse = await handleUpload({
        body: req.body,
        request: req,
        onBeforeGenerateToken: async (pathname) => {
          if (!pathname.startsWith('qrify/')) throw new Error('Invalid upload destination.');
          return {
            allowedContentTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
            maximumSizeInBytes,
            addRandomSuffix: true,
          };
        },
      });
      return res.status(200).json(uploadResponse);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not authorize the file upload.';
      return res.status(400).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // SECURE FILE UPLOAD & STREAMING ROUTES (Supports Vercel Blob + Local Storage)
  // ---------------------------------------------------------------------------
  app.post(
    '/api/files/upload',
    rateLimit(30, 60_000),
    requireAuth,
    (req: AuthRequest, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err: unknown) => {
        if (err) {
          const msg = err instanceof Error ? err.message : 'File upload failed.';
          return res.status(400).json({ error: msg });
        }
        next();
      });
    },
    async (req: AuthRequest, res: Response) => {
      const file = req.file;
      if (process.env.VERCEL === '1' && !process.env.BLOB_READ_WRITE_TOKEN) {
        return res.status(503).json({ error: 'Configure a Vercel Blob store before uploading files in production.' });
      }
      if (!file) {
        return res.status(400).json({ error: 'No file attached. Please upload a PDF, JPG, PNG, or WEBP file.' });
      }

      const plan: PlanTier = store.users[req.authUser!.uid]?.profile.plan || 'free';
      const maxBytes = Math.min((PLAN_DEFINITIONS[plan]?.maxFileSizeMb || 51) * 1024 * 1024, MAX_UPLOAD_BYTES);

      const metaCheck = validateFileMetadata(file.originalname, file.mimetype, file.size, maxBytes);
      if (!metaCheck.valid) {
        return res.status(400).json({ error: metaCheck.error });
      }

      if (!verifyFileMagicBytes(new Uint8Array(file.buffer), file.mimetype)) {
        return res.status(400).json({
          error: 'File content does not match its declared format. Upload a genuine PDF, JPG, PNG, or WEBP file.',
        });
      }

      const extMap: Record<AllowedFileMime, string> = {
        'application/pdf': '.pdf',
        'image/jpeg': '.jpg',
        'image/png': '.png',
        'image/webp': '.webp',
      };
      const ext = extMap[file.mimetype as AllowedFileMime];
      const fileId = `doc_${crypto.randomBytes(12).toString('hex')}`;
      const storedFileName = `${fileId}${ext}`;
      const safeOriginalName = file.originalname.replace(/[^\w.\-\s()]/g, '_').slice(0, 200);

      // Prefer permanent cloud Vercel Blob when BLOB_READ_WRITE_TOKEN is configured
      const blobUrl = await uploadToVercelBlobIfConfigured(
        storedFileName,
        file.buffer,
        file.mimetype as AllowedFileMime
      );

      let fileUrl = blobUrl || `/api/files/${fileId}`;

      if (!blobUrl) {
        const resolvedPath = path.resolve(UPLOADS_DIR, storedFileName);
        if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
          return res.status(400).json({ error: 'Invalid upload path.' });
        }
        fs.writeFileSync(resolvedPath, file.buffer);
        fileUrl = `/api/files/${fileId}`;
      }

      const meta: StoredFileMeta = {
        fileId,
        storedFileName,
        originalName: safeOriginalName,
        mimeType: file.mimetype as AllowedFileMime,
        size: file.size,
        ownerId: req.authUser!.uid,
        createdAt: new Date().toISOString(),
      };
      store.files[fileId] = meta;
      saveStore(store);

      return res.status(201).json({
        fileId,
        fileUrl,
        fileName: meta.originalName,
        fileType: meta.mimeType,
        fileSize: meta.size,
      });
    }
  );

  app.get('/api/files/:fileId', (req: Request, res: Response) => {
    const fileId = String(req.params.fileId || '');
    if (!/^[a-zA-Z0-9_-]{4,80}$/.test(fileId)) {
      return res.status(400).json({ error: 'Invalid file identifier.' });
    }

    // Always serve the live sample menu PDF cleanly even on cold serverless instances
    if (fileId === SAMPLE_FILE_ID) {
      const pdfBuf = buildSamplePdf();
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Cache-Control', 'public, max-age=300');
      const disposition = req.query.download === '1' ? 'attachment' : 'inline';
      res.setHeader('Content-Disposition', `${disposition}; filename="arboretum-seasonal-menu-v1.pdf"`);
      return res.send(pdfBuf);
    }

    const meta = store.files[fileId];
    if (!meta) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    const resolvedPath = path.resolve(UPLOADS_DIR, meta.storedFileName);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'Document asset is unavailable.' });
    }

    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=300');
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Disposition', `${disposition}; filename="${meta.originalName.replace(/"/g, '')}"`);
    return res.sendFile(resolvedPath);
  });

  // ---------------------------------------------------------------------------
  // PERMANENT QR CODE MANAGEMENT ROUTES (For Password-Auth Users)
  // ---------------------------------------------------------------------------
  app.get('/api/qrs', requireAuth, (req: AuthRequest, res: Response) => {
    const uid = req.authUser!.uid;
    const list = Object.values(store.qrCodes)
      .filter((q) => q.userId === uid)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return res.json({ qrCodes: list });
  });

  app.post('/api/qrs', requireAuth, (req: AuthRequest, res: Response) => {
    const uid = req.authUser!.uid;
    const userEntry = store.users[uid];
    if (!userEntry) return res.status(404).json({ error: 'Account not found.' });

    const activeCount = Object.values(store.qrCodes).filter(
      (q) => q.userId === uid && q.status === 'active'
    ).length;
    const quota = canCreateActiveQr(userEntry.profile.plan, activeCount);
    if (!quota.allowed) {
      return res.status(403).json({ error: quota.message, code: 'PLAN_LIMIT_REACHED' });
    }

    const body = req.body || {};
    const title = String(body.title || '').trim();
    const businessName = String(body.businessName || userEntry.profile.businessName || '').trim();
    const category = String(body.category || 'Other').trim();
    const currentFileUrl = String(body.currentFileUrl || '').trim();
    const currentFileName = String(body.currentFileName || '').trim();
    const currentFileType = String(body.currentFileType || '') as AllowedFileMime;
    const currentFileSize = Number(body.currentFileSize || 0);

    if (title.length < 2 || title.length > 140) {
      return res.status(400).json({ error: 'QR Code title must be between 2 and 140 characters.' });
    }
    if (!businessName) {
      return res.status(400).json({ error: 'Business name is required.' });
    }
    if (!currentFileUrl || !currentFileName) {
      return res.status(400).json({ error: 'Please upload a PDF or image before publishing.' });
    }

    let publicId = generatePermanentPublicId(category);
    while (store.qrCodes[publicId]) {
      publicId = generatePermanentPublicId(category);
    }

    const now = new Date().toISOString();
    const record: QrCodeRecord = {
      publicId,
      userId: uid,
      title: title.slice(0, 140),
      businessName: businessName.slice(0, 140),
      description: String(body.description || '').trim().slice(0, 1000),
      category: category.slice(0, 80),
      businessLogoUrl: String(body.businessLogoUrl || '').trim().slice(0, 500),
      coverImageUrl: String(body.coverImageUrl || '').trim().slice(0, 500),
      currentFileUrl,
      currentFileName,
      currentFileType,
      currentFileSize,
      currentVersion: 1,
      allowDownload: body.allowDownload !== false,
      contactEmail: String(body.contactEmail || userEntry.profile.email || '').trim().slice(0, 254),
      contactPhone: String(body.contactPhone || userEntry.profile.phone || '').trim().slice(0, 40),
      website: String(body.website || userEntry.profile.website || '').trim().slice(0, 300),
      instagram: String(body.instagram || userEntry.profile.instagram || '').trim().slice(0, 200),
      fgColor: /^#[0-9a-fA-F]{6}$/.test(String(body.fgColor || '')) ? String(body.fgColor) : '#211B35',
      bgColor: /^#[0-9a-fA-F]{6}$/.test(String(body.bgColor || '')) ? String(body.bgColor) : '#FFFFFF',
      qrSize: Math.min(1024, Math.max(128, Number(body.qrSize) || 320)),
      ecLevel: ['L', 'M', 'Q', 'H'].includes(body.ecLevel) ? body.ecLevel : 'M',
      frameStyle: ['none', 'minimal', 'card', 'dark'].includes(body.frameStyle) ? body.frameStyle : 'minimal',
      ctaText: String(body.ctaText || 'Scan to View').trim().slice(0, 60),
      showLogoInQr: Boolean(body.showLogoInQr),
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };

    const initialVersion: ContentVersionRecord = {
      versionId: `v1-${crypto.randomBytes(4).toString('hex')}`,
      qrId: publicId,
      userId: uid,
      versionNumber: 1,
      fileUrl: currentFileUrl,
      fileName: currentFileName,
      fileType: currentFileType,
      fileSize: currentFileSize,
      changeNotes: 'Initial publication',
      createdAt: now,
    };

    store.qrCodes[publicId] = record;
    store.versions[publicId] = [initialVersion];
    recordActivity(uid, 'Published QR Code', 'qr_code', publicId, record.title, `Created permanent URL /p/${publicId} (v1)`);
    saveStore(store);

    return res.status(201).json({ qrCode: record, version: initialVersion });
  });

  app.patch('/api/qrs/:publicId', requireAuth, (req: AuthRequest, res: Response) => {
    const publicId = String(req.params.publicId || '');
    const existing = store.qrCodes[publicId];
    if (!existing) return res.status(404).json({ error: 'QR code not found.' });
    if (existing.userId !== req.authUser!.uid && req.authUser!.role !== 'admin') {
      return res.status(403).json({ error: 'You do not have permission to modify this QR code.' });
    }
    if (existing.status === 'deleted' && req.authUser!.role !== 'admin') {
      return res.status(409).json({ error: 'Deleted QR codes cannot be modified.' });
    }

    const body = req.body || {};
    const now = new Date().toISOString();

    if (body.status === 'active' && existing.status !== 'active' && req.authUser!.role !== 'admin') {
      const userEntry = store.users[existing.userId];
      if (userEntry) {
        const activeCount = Object.values(store.qrCodes).filter(
          (q) => q.userId === existing.userId && q.status === 'active'
        ).length;
        const quota = canCreateActiveQr(userEntry.profile.plan, activeCount);
        if (!quota.allowed) {
          return res.status(403).json({ error: quota.message, code: 'PLAN_LIMIT_REACHED' });
        }
      }
    }

    const updated: QrCodeRecord = {
      ...existing,
      title: typeof body.title === 'string' && body.title.trim().length >= 2 ? body.title.trim().slice(0, 140) : existing.title,
      businessName: typeof body.businessName === 'string' && body.businessName.trim() ? body.businessName.trim().slice(0, 140) : existing.businessName,
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : existing.description,
      category: typeof body.category === 'string' && body.category.trim() ? body.category.trim().slice(0, 80) : existing.category,
      businessLogoUrl: typeof body.businessLogoUrl === 'string' ? body.businessLogoUrl.trim().slice(0, 500) : existing.businessLogoUrl,
      coverImageUrl: typeof body.coverImageUrl === 'string' ? body.coverImageUrl.trim().slice(0, 500) : existing.coverImageUrl,
      allowDownload: typeof body.allowDownload === 'boolean' ? body.allowDownload : existing.allowDownload,
      contactEmail: typeof body.contactEmail === 'string' ? body.contactEmail.trim().slice(0, 254) : existing.contactEmail,
      contactPhone: typeof body.contactPhone === 'string' ? body.contactPhone.trim().slice(0, 40) : existing.contactPhone,
      website: typeof body.website === 'string' ? body.website.trim().slice(0, 300) : existing.website,
      instagram: typeof body.instagram === 'string' ? body.instagram.trim().slice(0, 200) : existing.instagram,
      fgColor: /^#[0-9a-fA-F]{6}$/.test(String(body.fgColor || '')) ? String(body.fgColor) : existing.fgColor,
      bgColor: /^#[0-9a-fA-F]{6}$/.test(String(body.bgColor || '')) ? String(body.bgColor) : existing.bgColor,
      qrSize: typeof body.qrSize === 'number' ? Math.min(1024, Math.max(128, body.qrSize)) : existing.qrSize,
      ecLevel: ['L', 'M', 'Q', 'H'].includes(body.ecLevel) ? body.ecLevel : existing.ecLevel,
      frameStyle: ['none', 'minimal', 'card', 'dark'].includes(body.frameStyle) ? body.frameStyle : existing.frameStyle,
      ctaText: typeof body.ctaText === 'string' ? body.ctaText.trim().slice(0, 60) : existing.ctaText,
      showLogoInQr: typeof body.showLogoInQr === 'boolean' ? body.showLogoInQr : existing.showLogoInQr,
      status: ['active', 'inactive', 'deleted'].includes(body.status) ? (body.status as QrStatus) : existing.status,
      updatedAt: now,
    };

    store.qrCodes[publicId] = updated;
    const actionLabel =
      body.status && body.status !== existing.status
        ? body.status === 'deleted'
          ? 'Deleted QR Code'
          : body.status === 'inactive'
            ? 'Deactivated QR Code'
            : 'Activated QR Code'
        : 'Updated QR Details';
    recordActivity(existing.userId, actionLabel, 'qr_code', publicId, updated.title, `Permanent URL /p/${publicId} status: ${updated.status}`);
    saveStore(store);

    return res.json({ qrCode: updated });
  });

  app.post('/api/qrs/:publicId/replace', requireAuth, (req: AuthRequest, res: Response) => {
    const publicId = String(req.params.publicId || '');
    const existing = store.qrCodes[publicId];
    if (!existing) return res.status(404).json({ error: 'QR code not found.' });
    if (existing.userId !== req.authUser!.uid && req.authUser!.role !== 'admin') {
      return res.status(403).json({ error: 'You do not have permission to replace content on this QR code.' });
    }

    const { fileUrl, fileName, fileType, fileSize, changeNotes } = req.body || {};
    if (!fileUrl || !fileName || !fileType) {
      return res.status(400).json({ error: 'Replacement file metadata is required.' });
    }

    try {
      const { updatedQr, newVersion } = applyContentReplacement(
        existing,
        {
          fileUrl: String(fileUrl),
          fileName: String(fileName),
          fileType: fileType as AllowedFileMime,
          fileSize: Number(fileSize || 0),
          changeNotes: typeof changeNotes === 'string' ? changeNotes : undefined,
        },
        new Date().toISOString()
      );

      store.qrCodes[publicId] = updatedQr;
      store.versions[publicId] = [newVersion, ...(store.versions[publicId] || [])];
      recordActivity(
        existing.userId,
        'Replaced Document',
        'document',
        publicId,
        updatedQr.title,
        `Updated to v${updatedQr.currentVersion} (${newVersion.fileName}) — QR code & URL unchanged`
      );
      saveStore(store);
      return res.json({ qrCode: updatedQr, version: newVersion });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Replacement failed.' });
    }
  });

  app.get('/api/qrs/:publicId/versions', requireAuth, (req: AuthRequest, res: Response) => {
    const publicId = String(req.params.publicId || '');
    const existing = store.qrCodes[publicId];
    if (!existing) return res.status(404).json({ error: 'QR code not found.' });
    if (existing.userId !== req.authUser!.uid && req.authUser!.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied.' });
    }
    return res.json({ versions: store.versions[publicId] || [] });
  });

  app.post('/api/qrs/:publicId/restore', requireAuth, (req: AuthRequest, res: Response) => {
    const publicId = String(req.params.publicId || '');
    const existing = store.qrCodes[publicId];
    if (!existing) return res.status(404).json({ error: 'QR code not found.' });
    if (existing.userId !== req.authUser!.uid && req.authUser!.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const versionId = String(req.body?.versionId || '');
    const versions = store.versions[publicId] || [];
    const target = versions.find((v) => v.versionId === versionId);
    if (!target) return res.status(404).json({ error: 'Requested version was not found.' });

    const { updatedQr, newVersion } = applyContentReplacement(
      existing,
      {
        fileUrl: target.fileUrl,
        fileName: target.fileName,
        fileType: target.fileType,
        fileSize: target.fileSize,
        changeNotes: `Restored from v${target.versionNumber} (${target.fileName})`,
      },
      new Date().toISOString()
    );

    store.qrCodes[publicId] = updatedQr;
    store.versions[publicId] = [newVersion, ...versions];
    recordActivity(
      existing.userId,
      'Restored Version',
      'document',
      publicId,
      updatedQr.title,
      `Restored v${target.versionNumber} as live v${updatedQr.currentVersion}`
    );
    saveStore(store);
    return res.json({ qrCode: updatedQr, version: newVersion });
  });

  // ---------------------------------------------------------------------------
  // PUBLIC QR DESTINATION & PRIVACY-CONSCIOUS SCAN RECORDING (NO LOGIN REQUIRED)
  // ---------------------------------------------------------------------------
  app.get('/api/public/qr/:publicId', (req: Request, res: Response) => {
    const publicId = String(req.params.publicId || '');
    if (!isValidPublicId(publicId)) {
      return res.status(404).json({ error: 'QR code not found.', state: 'not_found' });
    }
    const qr = store.qrCodes[publicId];
    if (!qr) {
      return res.status(404).json({ error: 'QR code not found.', state: 'not_found' });
    }
    if (qr.status === 'inactive') {
      return res.status(410).json({ error: 'This digital catalogue is currently paused by its owner.', state: 'inactive' });
    }
    if (qr.status === 'deleted') {
      return res.status(410).json({ error: 'This QR code is no longer available.', state: 'deleted' });
    }

    return res.json({ qrCode: qr });
  });

  app.post('/api/public/qr/:publicId/scan', rateLimit(120, 60_000), (req: Request, res: Response) => {
    const publicId = String(req.params.publicId || '');
    if (!isValidPublicId(publicId)) return res.status(400).json({ recorded: false });

    const qr = store.qrCodes[publicId];
    if (!qr || qr.status !== 'active') {
      return res.status(404).json({ recorded: false });
    }

    const ua = String(req.headers['user-agent'] || '');
    if (isLikelyBotUserAgent(ua)) {
      return res.json({ recorded: false, reason: 'bot_filtered' });
    }

    const { visitorHash, region } = req.body || {};
    const cleanHash =
      typeof visitorHash === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(visitorHash)
        ? visitorHash
        : `vis_${crypto.randomBytes(6).toString('hex')}`;

    const agent = parseClientAgent(ua);
    const now = new Date();
    const dateKey = now.toISOString().slice(0, 10);

    const tenMinAgo = now.getTime() - 10 * 60 * 1000;
    const recentDup = store.scanEvents.some(
      (e) => e.qrId === publicId && e.visitorHash === cleanHash && Date.parse(e.scannedAt) >= tenMinAgo
    );
    if (recentDup) {
      return res.json({ recorded: false, reason: 'deduplicated_session' });
    }

    const event: ScanEventRecord = {
      eventId: `scn_${crypto.randomBytes(8).toString('hex')}`,
      qrId: publicId,
      ownerId: qr.userId,
      visitorHash: cleanHash,
      deviceType: agent.deviceType,
      browser: agent.browser,
      os: agent.os,
      region: typeof region === 'string' && region.trim() ? region.trim().slice(0, 64) : 'Unknown',
      dateKey,
      scannedAt: now.toISOString(),
    };

    store.scanEvents.push(event);
    saveStore(store);
    return res.status(201).json({ recorded: true, eventId: event.eventId });
  });

  // ---------------------------------------------------------------------------
  // ANALYTICS & ACTIVITY LOGS ROUTES
  // ---------------------------------------------------------------------------
  app.get('/api/analytics', requireAuth, (req: AuthRequest, res: Response) => {
    const uid = req.authUser!.uid;
    const rangeDays = Math.min(90, Math.max(7, Number(req.query.days) || 30));
    const filterQrId = typeof req.query.qrId === 'string' ? req.query.qrId : 'all';

    const userQrs = Object.values(store.qrCodes).filter((q) => q.userId === uid);
    const userEvents = store.scanEvents.filter((e) => e.ownerId === uid);
    const summary = aggregateScanAnalytics(userEvents, userQrs, rangeDays, filterQrId);
    const logs = store.activityLogs.filter((l) => l.userId === uid).slice(0, 30);

    const countsByQr: Record<string, number> = {};
    for (const ev of userEvents) {
      countsByQr[ev.qrId] = (countsByQr[ev.qrId] || 0) + 1;
    }

    return res.json({ summary, countsByQr, activityLogs: logs });
  });

  // ---------------------------------------------------------------------------
  // RAZORPAY SUBSCRIPTION & BILLING ROUTES
  // ---------------------------------------------------------------------------
  app.get('/api/billing/status', requireAuth, (_req: AuthRequest, res: Response) => {
    const configured = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
    return res.json({
      provider: 'razorpay',
      configured,
      keyId: configured ? process.env.RAZORPAY_KEY_ID : null,
      message: configured
        ? 'Razorpay live checkout is configured and ready.'
        : 'Razorpay credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET) are not configured in server environment variables. Paid upgrades require verified Razorpay checkout.',
    });
  });

  app.post('/api/billing/create-order', requireAuth, async (req: AuthRequest, res: Response) => {
    const plan = String(req.body?.plan || '') as PlanTier;
    if (plan !== 'pro' && plan !== 'business') {
      return res.status(400).json({ error: 'Select a valid paid plan (Pro or Business).' });
    }
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      return res.status(503).json({
        configured: false,
        error:
          'Razorpay payment gateway is not configured yet. Add RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET in your server environment to enable live subscription checkout.',
      });
    }

    const amountPaise = PLAN_DEFINITIONS[plan].monthlyPriceInr * 100;
    const authToken = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    try {
      const rpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: `qrify_${req.authUser!.uid.slice(0, 12)}_${Date.now()}`,
          notes: { uid: req.authUser!.uid, plan },
        }),
      });
      const data = await rpRes.json();
      if (!rpRes.ok) {
        return res.status(502).json({ error: data?.error?.description || 'Failed to create Razorpay order.' });
      }
      return res.json({ orderId: data.id, amount: data.amount, currency: data.currency, keyId });
    } catch {
      return res.status(502).json({ error: 'Unable to reach Razorpay API.' });
    }
  });

  app.post('/api/billing/verify-payment', requireAuth, (req: AuthRequest, res: Response) => {
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      return res.status(503).json({ error: 'Razorpay verification secret is not configured.' });
    }
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, plan } = req.body || {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !['pro', 'business'].includes(plan)) {
      return res.status(400).json({ error: 'Missing payment verification parameters.' });
    }

    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    const a = Buffer.from(String(razorpay_signature));
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(400).json({ error: 'Payment signature verification failed.' });
    }

    const userEntry = store.users[req.authUser!.uid];
    if (userEntry) {
      userEntry.profile.plan = plan as PlanTier;
      userEntry.profile.updatedAt = new Date().toISOString();
      recordActivity(
        req.authUser!.uid,
        'Subscription Activated',
        'subscription',
        String(razorpay_payment_id),
        `${PLAN_DEFINITIONS[plan as PlanTier].name} Plan`,
        'Verified via Razorpay server signature'
      );
      saveStore(store);
    }
    return res.json({ verified: true, plan });
  });

  app.post('/api/billing/webhook', (req: Request & { rawBody?: Buffer }, res: Response) => {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return res.status(503).json({ error: 'Razorpay webhook secret not configured.' });
    }
    const sig = String(req.headers['x-razorpay-signature'] || '');
    const raw = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body || {});
    const expected = crypto.createHmac('sha256', webhookSecret).update(raw).digest('hex');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(400).json({ error: 'Invalid webhook signature.' });
    }

    const event = req.body?.event;
    if (event === 'payment.captured' || event === 'subscription.activated') {
      const notes = req.body?.payload?.payment?.entity?.notes || req.body?.payload?.subscription?.entity?.notes;
      if (notes?.uid && ['pro', 'business'].includes(notes?.plan) && store.users[notes.uid]) {
        store.users[notes.uid].profile.plan = notes.plan;
        store.users[notes.uid].profile.updatedAt = new Date().toISOString();
        saveStore(store);
      }
    }
    return res.json({ received: true });
  });

  // ---------------------------------------------------------------------------
  // ROLE-BASED ADMIN PANEL ROUTES (Server-Side Protected)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req: AuthRequest, res: Response) => {
    const allUsers = Object.values(store.users).map((u) => u.profile);
    const allQrs = Object.values(store.qrCodes);
    const totalStorageBytes = Object.values(store.files).reduce((acc, f) => acc + f.size, 0);
    const planBreakdown = {
      free: allUsers.filter((u) => u.plan === 'free').length,
      pro: allUsers.filter((u) => u.plan === 'pro').length,
      business: allUsers.filter((u) => u.plan === 'business').length,
    };

    return res.json({
      stats: {
        totalUsers: allUsers.length,
        activeUsers: allUsers.filter((u) => u.status === 'active').length,
        totalQrCodes: allQrs.length,
        activeQrCodes: allQrs.filter((q) => q.status === 'active').length,
        totalScans: store.scanEvents.length,
        totalStorageBytes,
        planBreakdown,
      },
      users: allUsers,
      qrCodes: allQrs,
      recentLogs: store.activityLogs.slice(0, 50),
    });
  });

  app.patch('/api/admin/users/:uid', requireAuth, requireAdmin, (req: AuthRequest, res: Response) => {
    const uid = String(req.params.uid || '');
    const target = store.users[uid];
    if (!target) return res.status(404).json({ error: 'User not found.' });
    const { status, plan } = req.body || {};
    if (status === 'active' || status === 'suspended') {
      target.profile.status = status;
    }
    if (plan === 'free' || plan === 'pro' || plan === 'business') {
      target.profile.plan = plan;
    }
    target.profile.updatedAt = new Date().toISOString();
    recordActivity(
      req.authUser!.uid,
      'Admin User Update',
      'admin',
      uid,
      target.profile.email,
      `Status: ${target.profile.status}, Plan: ${target.profile.plan}`
    );
    saveStore(store);
    return res.json({ profile: target.profile });
  });

  app.patch('/api/admin/qrs/:publicId', requireAuth, requireAdmin, (req: AuthRequest, res: Response) => {
    const publicId = String(req.params.publicId || '');
    const target = store.qrCodes[publicId];
    if (!target) return res.status(404).json({ error: 'QR code not found.' });
    const { status } = req.body || {};
    if (status === 'active' || status === 'inactive' || status === 'deleted') {
      target.status = status;
      target.updatedAt = new Date().toISOString();
      recordActivity(req.authUser!.uid, 'Admin QR Moderation', 'admin', publicId, target.title, `Set status to ${status}`);
      saveStore(store);
    }
    return res.json({ qrCode: target });
  });

  return app;
}
