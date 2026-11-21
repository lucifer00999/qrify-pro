import type {
  AllowedFileMime,
  AnalyticsSummary,
  ContentVersionRecord,
  PlanTier,
  QrCodeRecord,
  ScanEventRecord,
} from '../types.ts';
import { PLAN_DEFINITIONS } from '../types.ts';

export const ALLOWED_MIME_TYPES: readonly AllowedFileMime[] = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_EXTENSIONS: readonly string[] = [
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
] as const;

export const MAX_UPLOAD_BYTES = 51 * 1024 * 1024; // 51 MiB maximum upload size

export function isValidPublicId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(id);
}

export function sanitizeSlugPrefix(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18);
  return cleaned || 'qr';
}

export function generatePermanentPublicId(categoryOrTitle: string, randomHex?: string): string {
  const prefix = sanitizeSlugPrefix(categoryOrTitle);
  const entropy =
    randomHex && /^[a-zA-Z0-9]{6,24}$/.test(randomHex)
      ? randomHex.toLowerCase()
      : Array.from({ length: 10 }, () => {
          const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
          return chars[Math.floor(Math.random() * chars.length)];
        }).join('');
  return `${prefix}-${entropy}`;
}

export function buildPermanentPublicUrl(origin: string, publicId: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/p/${encodeURIComponent(publicId)}`;
}

export function normalizeBaseUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return `${parsed.protocol}//${parsed.host}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export interface QrOriginDiagnostics {
  origin: string;
  isPrivateDevPreview: boolean;
  isLocalhost: boolean;
  suggestedSharedOrigin: string | null;
  warning: string | null;
}

export function analyzeQrOrigin(rawOrigin: string): QrOriginDiagnostics {
  const origin = normalizeBaseUrl(rawOrigin) || 'https://qrifypro.vercel.app';
  let hostname = '';
  try {
    hostname = new URL(origin).hostname.toLowerCase();
  } catch {
    hostname = '';
  }

  const isLocalhost =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname.endsWith('.local');

  const isPrivateDevPreview = /^ais-dev-[a-z0-9.-]+\.run\.app$/i.test(hostname);
  const suggestedSharedOrigin = isPrivateDevPreview
    ? origin.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-')
    : null;

  let warning: string | null = null;
  if (isPrivateDevPreview) {
    warning =
      'Private dev preview links require AI Studio sign-in ("Action Required") on phones. Switch to your Shared URL or deployed Vercel domain for direct phone scanning.';
  } else if (isLocalhost) {
    warning =
      'Localhost links cannot be opened by smartphones on another network. Set your deployed Vercel domain in Settings for live phone scanning.';
  }

  return {
    origin,
    isPrivateDevPreview,
    isLocalhost,
    suggestedSharedOrigin,
    warning,
  };
}

export function resolvePublicOrigin(options: {
  customDomain?: string | null;
  envPublicUrl?: string | null;
  serverPublicUrl?: string | null;
  browserOrigin?: string | null;
  preferSharedOverDev?: boolean;
}): QrOriginDiagnostics {
  const custom = normalizeBaseUrl(options.customDomain);
  if (custom) return analyzeQrOrigin(custom);

  const envUrl = normalizeBaseUrl(options.envPublicUrl);
  if (envUrl) return analyzeQrOrigin(envUrl);

  const serverUrl = normalizeBaseUrl(options.serverPublicUrl);
  if (serverUrl && !analyzeQrOrigin(serverUrl).isPrivateDevPreview) {
    return analyzeQrOrigin(serverUrl);
  }

  const browser = normalizeBaseUrl(options.browserOrigin);
  if (browser) {
    const diag = analyzeQrOrigin(browser);
    if (options.preferSharedOverDev && diag.isPrivateDevPreview && diag.suggestedSharedOrigin) {
      return {
        ...analyzeQrOrigin(diag.suggestedSharedOrigin),
        suggestedSharedOrigin: diag.suggestedSharedOrigin,
      };
    }
    return diag;
  }

  return analyzeQrOrigin('https://qrifypro.vercel.app');
}

export function validateFileMetadata(
  fileName: string,
  mimeType: string,
  sizeBytes: number,
  maxBytes: number = MAX_UPLOAD_BYTES
): { valid: boolean; error?: string } {
  if (!fileName || fileName.length > 200) {
    return { valid: false, error: 'File name must be between 1 and 200 characters.' };
  }
  if (fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) {
    return { valid: false, error: 'File name contains disallowed path characters.' };
  }
  const lower = fileName.toLowerCase();
  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasAllowedExt) {
    return { valid: false, error: 'Unsupported file extension. Allowed: PDF, JPG, JPEG, PNG, WEBP.' };
  }
  if (!ALLOWED_MIME_TYPES.includes(mimeType as AllowedFileMime)) {
    return { valid: false, error: 'Unsupported file format. Allowed: PDF, JPG, JPEG, PNG, WEBP.' };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { valid: false, error: 'Uploaded file appears to be empty.' };
  }
  if (sizeBytes > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return { valid: false, error: `File exceeds the maximum upload size of ${maxMb} MB.` };
  }
  return { valid: true };
}

export function verifyFileMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (!bytes || bytes.length < 4) return false;
  switch (mimeType) {
    case 'application/pdf':
      // %PDF
      return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
    case 'image/png':
      // 89 50 4E 47
      return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    case 'image/jpeg':
      // FF D8 FF
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/webp':
      // RIFF....WEBP
      return (
        bytes.length >= 12 &&
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    default:
      return false;
  }
}

export function canCreateActiveQr(plan: PlanTier, currentActiveCount: number): {
  allowed: boolean;
  limit: number;
  remaining: number;
  message?: string;
} {
  const def = PLAN_DEFINITIONS[plan] || PLAN_DEFINITIONS.free;
  const limit = def.activeQrLimit;
  const remaining = Math.max(0, limit - currentActiveCount);
  if (currentActiveCount >= limit) {
    return {
      allowed: false,
      limit,
      remaining: 0,
      message: `Your ${def.name} plan allows up to ${limit} active QR codes. Deactivate an existing QR code or upgrade your plan to publish more.`,
    };
  }
  return { allowed: true, limit, remaining };
}

/**
 * Pure domain transformation proving permanent QR architecture:
 * Replacing or restoring content increments currentVersion and updates currentFile*
 * while strictly keeping publicId, userId, and createdAt immutable.
 */
export function applyContentReplacement(
  existingQr: QrCodeRecord,
  newFile: {
    fileUrl: string;
    fileName: string;
    fileType: AllowedFileMime;
    fileSize: number;
    changeNotes?: string;
  },
  nowIso: string
): { updatedQr: QrCodeRecord; newVersion: ContentVersionRecord } {
  if (existingQr.status === 'deleted') {
    throw new Error('Cannot replace content on a deleted QR code.');
  }
  const nextVersionNumber = existingQr.currentVersion + 1;
  const updatedQr: QrCodeRecord = {
    ...existingQr,
    publicId: existingQr.publicId,
    userId: existingQr.userId,
    createdAt: existingQr.createdAt,
    currentFileUrl: newFile.fileUrl,
    currentFileName: newFile.fileName,
    currentFileType: newFile.fileType,
    currentFileSize: newFile.fileSize,
    currentVersion: nextVersionNumber,
    updatedAt: nowIso,
  };
  const newVersion: ContentVersionRecord = {
    versionId: `v${nextVersionNumber}-${Date.now().toString(36)}`,
    qrId: existingQr.publicId,
    userId: existingQr.userId,
    versionNumber: nextVersionNumber,
    fileUrl: newFile.fileUrl,
    fileName: newFile.fileName,
    fileType: newFile.fileType,
    fileSize: newFile.fileSize,
    changeNotes: (newFile.changeNotes || `Updated to version ${nextVersionNumber}`).slice(0, 300),
    createdAt: nowIso,
  };
  return { updatedQr, newVersion };
}

export function isLikelyBotUserAgent(userAgent: string): boolean {
  if (!userAgent) return false;
  return /(googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot|facebookexternalhit|twitterbot|rogerbot|linkedinbot|embedly|quora link preview|showyoubot|outbrain|pinterest|slackbot|vkShare|W3C_Validator|curl|wget|python-requests|axios|scrapy)/i.test(
    userAgent
  );
}

export function parseClientAgent(userAgent: string): {
  deviceType: 'Mobile' | 'Tablet' | 'Desktop';
  browser: string;
  os: string;
} {
  const ua = userAgent || '';
  const isTablet = /iPad|Tablet|PlayBook|Silk|(android(?!.*mobile))/i.test(ua);
  const isMobile = !isTablet && /Mobile|iPhone|iPod|Android|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const deviceType: 'Mobile' | 'Tablet' | 'Desktop' = isTablet ? 'Tablet' : isMobile ? 'Mobile' : 'Desktop';

  let browser = 'Other';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Other';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return { deviceType, browser, os };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function isSafeExternalUrl(url: string): boolean {
  if (!url || !url.trim()) return true;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function aggregateScanAnalytics(
  events: ScanEventRecord[],
  qrCodes: QrCodeRecord[],
  rangeDays: number = 30,
  filterQrId: string = 'all',
  referenceDate: Date = new Date()
): AnalyticsSummary {
  const filtered = filterQrId === 'all' ? events : events.filter((e) => e.qrId === filterQrId);

  const todayKey = referenceDate.toISOString().slice(0, 10);
  const cutoffMs = referenceDate.getTime() - rangeDays * 24 * 60 * 60 * 1000;
  const sevenDayMs = referenceDate.getTime() - 7 * 24 * 60 * 60 * 1000;
  const thirtyDayMs = referenceDate.getTime() - 30 * 24 * 60 * 60 * 1000;

  const inRange = filtered.filter((e) => {
    const t = Date.parse(e.scannedAt);
    return Number.isNaN(t) ? true : t >= cutoffMs;
  });

  const uniqueAll = new Set(inRange.map((e) => e.visitorHash));
  let scansToday = 0;
  let scansLast7Days = 0;
  let scansLast30Days = 0;

  const dateBuckets = new Map<string, { scans: number; visitors: Set<string> }>();
  const deviceMap = new Map<string, number>();
  const browserMap = new Map<string, number>();
  const osMap = new Map<string, number>();
  const qrMap = new Map<string, { scans: number; visitors: Set<string> }>();

  // Pre-seed date axis for clean continuous chart rendering
  const axisDays = Math.min(Math.max(rangeDays, 7), 30);
  for (let i = axisDays - 1; i >= 0; i--) {
    const d = new Date(referenceDate.getTime() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    dateBuckets.set(key, { scans: 0, visitors: new Set() });
  }

  for (const ev of filtered) {
    const ts = Date.parse(ev.scannedAt);
    if (ev.dateKey === todayKey) scansToday += 1;
    if (!Number.isNaN(ts) && ts >= sevenDayMs) scansLast7Days += 1;
    if (!Number.isNaN(ts) && ts >= thirtyDayMs) scansLast30Days += 1;
  }

  for (const ev of inRange) {
    const bucket = dateBuckets.get(ev.dateKey) || { scans: 0, visitors: new Set<string>() };
    bucket.scans += 1;
    bucket.visitors.add(ev.visitorHash);
    dateBuckets.set(ev.dateKey, bucket);

    deviceMap.set(ev.deviceType, (deviceMap.get(ev.deviceType) || 0) + 1);
    browserMap.set(ev.browser, (browserMap.get(ev.browser) || 0) + 1);
    osMap.set(ev.os, (osMap.get(ev.os) || 0) + 1);

    const qrStat = qrMap.get(ev.qrId) || { scans: 0, visitors: new Set<string>() };
    qrStat.scans += 1;
    qrStat.visitors.add(ev.visitorHash);
    qrMap.set(ev.qrId, qrStat);
  }

  const qrLookup = new Map(qrCodes.map((q) => [q.publicId, q]));

  const dailySeries = Array.from(dateBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, stats]) => ({
      date: date.slice(5), // MM-DD
      scans: stats.scans,
      unique: stats.visitors.size,
    }));

  const toSortedList = (m: Map<string, number>) =>
    Array.from(m.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

  const topQrCodes = Array.from(qrMap.entries())
    .map(([publicId, stats]) => {
      const qr = qrLookup.get(publicId);
      return {
        publicId,
        title: qr?.title || publicId,
        category: qr?.category || 'Uncategorized',
        scans: stats.scans,
        unique: stats.visitors.size,
      };
    })
    .sort((a, b) => b.scans - a.scans)
    .slice(0, 8);

  return {
    totalScans: inRange.length,
    uniqueVisitors: uniqueAll.size,
    scansToday,
    scansLast7Days,
    scansLast30Days,
    dailySeries,
    deviceBreakdown: toSortedList(deviceMap),
    browserBreakdown: toSortedList(browserMap),
    osBreakdown: toSortedList(osMap),
    topQrCodes,
  };
}
