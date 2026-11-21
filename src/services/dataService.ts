import { upload as uploadToVercelBlob } from '@vercel/blob/client';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  ActivityLogRecord,
  AllowedFileMime,
  AnalyticsSummary,
  BillingConfigStatus,
  ContentVersionRecord,
  PlanTier,
  QrCodeRecord,
  QrStatus,
  ScanEventRecord,
  UserProfile,
} from '../types.ts';
import {
  MAX_UPLOAD_BYTES,
  aggregateScanAnalytics,
  canCreateActiveQr,
  generatePermanentPublicId,
  isLikelyBotUserAgent,
  parseClientAgent,
} from '../utils/qrLogic.ts';

const BOOTSTRAP_ADMIN_EMAIL = (import.meta.env.VITE_ADMIN_EMAIL || '').trim().toLowerCase();


function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function uploadDocumentFile(
  file: File,
  bearerToken: string,
  onProgress?: (pct: number) => void
): Promise<{
  fileId: string;
  fileUrl: string;
  fileName: string;
  fileType: AllowedFileMime;
  fileSize: number;
}> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the maximum upload size of 51 MB.');
  }
  const runtime = await fetchRuntimeConfig();
  if (runtime.isVercel) {
    if (!runtime.blobConfigured) {
      throw new Error('Cloud file storage is not configured. Create a Vercel Blob store and add BLOB_READ_WRITE_TOKEN in Vercel Project Settings.');
    }
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-150) || 'document';
      const uploadResult = await uploadToVercelBlob(
        `qrify/${Date.now()}-${safeName}`,
        file,
        {
          access: 'public',
          contentType: file.type,
          handleUploadUrl: '/api/files/upload-token',
          headers: { Authorization: `Bearer ${bearerToken}` },
          multipart: file.size > 5 * 1024 * 1024,
          onUploadProgress: ({ percentage }) => onProgress?.(Math.min(100, Math.round(percentage))),
        }
      );
      onProgress?.(100);
      return {
        fileId: `blob_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`,
        fileUrl: uploadResult.url,
        fileName: file.name.slice(0, 200),
        fileType: file.type as AllowedFileMime,
        fileSize: file.size,
      };
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Cloud upload failed. Please try again.');
    }
  }

  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/files/upload');
    xhr.setRequestHeader('Authorization', `Bearer ${bearerToken}`);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.min(95, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress?.(100);
          resolve(json);
        } else {
          reject(new Error(json.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error('Unexpected server response during upload.'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading file. Please retry.'));
    xhr.send(formData);
  });
}

// -----------------------------------------------------------------------------
// FIRESTORE ADAPTER (for Firebase / Google Authenticated Users)
// -----------------------------------------------------------------------------
export async function ensureFirestoreUserProfile(
  uid: string,
  email: string,
  displayName: string,
  emailVerified: boolean
): Promise<UserProfile> {
  if (!uid || !email.trim()) {
    throw new Error('Google sign-in did not provide a valid user ID and email address.');
  }
  if (!emailVerified) {
    throw new Error('Please use a Google account with a verified email address.');
  }

  const normalizedEmail = email.trim();
  const isBootstrapAdmin = normalizedEmail.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
  const ref = doc(db, 'users', uid);

  try {
    return await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(ref);

      if (snap.exists()) {
        const d = snap.data();
        if (isBootstrapAdmin && d.role !== 'admin') {
          transaction.update(ref, { role: 'admin', updatedAt: serverTimestamp() });
        }
        const storedPlan: PlanTier = d.plan === 'pro' || d.plan === 'business' ? d.plan : 'free';
        const storedStatus = d.status === 'suspended' ? 'suspended' : 'active';
        return {
          uid,
          email: normalizedEmail,
          fullName: typeof d.fullName === 'string' && d.fullName ? d.fullName : displayName || normalizedEmail.split('@')[0],
          businessName: typeof d.businessName === 'string' ? d.businessName : '',
          phone: typeof d.phone === 'string' ? d.phone : '',
          category: typeof d.category === 'string' ? d.category : 'Restaurant & Cafe',
          logoUrl: typeof d.logoUrl === 'string' ? d.logoUrl : '',
          address: typeof d.address === 'string' ? d.address : '',
          website: typeof d.website === 'string' ? d.website : '',
          publicBaseUrl: typeof d.publicBaseUrl === 'string' ? d.publicBaseUrl : '',
          instagram: typeof d.instagram === 'string' ? d.instagram : '',
          facebook: typeof d.facebook === 'string' ? d.facebook : '',
          linkedin: typeof d.linkedin === 'string' ? d.linkedin : '',
          plan: storedPlan,
          // Never trust a profile's stored role; derive admin access from verified identity.
          role: isBootstrapAdmin ? 'admin' : 'user',
          status: storedStatus,
          emailVerified: true,
          authProvider: 'firebase',
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
        };
      }

      const fullName = (displayName || normalizedEmail.split('@')[0] || 'Business Owner').slice(0, 120);
      const businessName = `${fullName}'s Business`;
      const now = new Date().toISOString();
      transaction.set(ref, {
        uid,
        email: normalizedEmail,
        fullName,
        businessName,
        phone: '',
        category: 'Restaurant & Cafe',
        logoUrl: '',
        address: '',
        website: '',
        publicBaseUrl: '',
        instagram: '',
        facebook: '',
        linkedin: '',
        plan: 'free',
        role: isBootstrapAdmin ? 'admin' : 'user',
        status: 'active',
        emailVerified: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return {
        uid,
        email: normalizedEmail,
        fullName,
        businessName,
        phone: '',
        category: 'Restaurant & Cafe',
        logoUrl: '',
        address: '',
        website: '',
        publicBaseUrl: '',
        instagram: '',
        facebook: '',
        linkedin: '',
        plan: 'free',
        role: isBootstrapAdmin ? 'admin' : 'user',
        status: 'active',
        emailVerified: true,
        authProvider: 'firebase',
        createdAt: now,
        updatedAt: now,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updateFirestoreProfile(uid: string, patch: Partial<UserProfile>): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, {
      fullName: (patch.fullName || 'Business Owner').slice(0, 120),
      businessName: (patch.businessName || '').slice(0, 160),
      phone: (patch.phone || '').slice(0, 40),
      category: (patch.category || 'Other').slice(0, 80),
      logoUrl: (patch.logoUrl || '').slice(0, 500),
      address: (patch.address || '').slice(0, 300),
      website: (patch.website || '').slice(0, 300),
      publicBaseUrl: (patch.publicBaseUrl || '').slice(0, 300),
      instagram: (patch.instagram || '').slice(0, 200),
      facebook: (patch.facebook || '').slice(0, 200),
      linkedin: (patch.linkedin || '').slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export interface RuntimePublicConfig {
  publicAppUrl: string | null;
  isVercel: boolean;
  blobConfigured: boolean;
  razorpayConfigured: boolean;
}

export async function fetchRuntimeConfig(): Promise<RuntimePublicConfig> {
  try {
    const res = await fetch('/api/config');
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // Graceful fallback if offline
  }
  return {
    publicAppUrl: null,
    isVercel: false,
    blobConfigured: false,
    razorpayConfigured: false,
  };
}

export async function fetchUserDashboardData(
  profile: UserProfile,
  bearerToken: string,
  rangeDays: number = 30,
  filterQrId: string = 'all'
): Promise<{
  qrCodes: QrCodeRecord[];
  analytics: AnalyticsSummary;
  countsByQr: Record<string, number>;
  activityLogs: ActivityLogRecord[];
}> {
  if (profile.authProvider === 'password') {
    const [qrRes, anRes] = await Promise.all([
      fetch('/api/qrs', { headers: { Authorization: `Bearer ${bearerToken}` } }),
      fetch(`/api/analytics?days=${rangeDays}&qrId=${encodeURIComponent(filterQrId)}`, {
        headers: { Authorization: `Bearer ${bearerToken}` },
      }),
    ]);
    const qrData = await qrRes.json();
    const anData = await anRes.json();
    if (!qrRes.ok) throw new Error(qrData.error || 'Failed to load QR codes.');
    if (!anRes.ok) throw new Error(anData.error || 'Failed to load analytics.');
    return {
      qrCodes: qrData.qrCodes || [],
      analytics: anData.summary,
      countsByQr: anData.countsByQr || {},
      activityLogs: anData.activityLogs || [],
    };
  }

  // Firebase Firestore path
  try {
    const qrQuery = query(collection(db, 'qr_codes'), where('userId', '==', profile.uid));
    const scanQuery = query(collection(db, 'scan_events'), where('ownerId', '==', profile.uid));
    const logQuery = query(collection(db, 'activity_logs'), where('userId', '==', profile.uid));

    const [qrSnap, scanSnap, logSnap] = await Promise.all([
      getDocs(qrQuery),
      getDocs(scanQuery),
      getDocs(logQuery),
    ]);

    const qrCodes: QrCodeRecord[] = qrSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          ...(x as QrCodeRecord),
          publicId: d.id,
          createdAt: toIso(x.createdAt),
          updatedAt: toIso(x.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const events: ScanEventRecord[] = scanSnap.docs.map((d) => {
      const x = d.data();
      return { ...(x as ScanEventRecord), eventId: d.id, scannedAt: toIso(x.scannedAt) };
    });

    const activityLogs: ActivityLogRecord[] = logSnap.docs
      .map((d) => {
        const x = d.data();
        return { ...(x as ActivityLogRecord), logId: d.id, createdAt: toIso(x.createdAt) };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 30);

    const countsByQr: Record<string, number> = {};
    for (const ev of events) {
      countsByQr[ev.qrId] = (countsByQr[ev.qrId] || 0) + 1;
    }

    return {
      qrCodes,
      analytics: aggregateScanAnalytics(events, qrCodes, rangeDays, filterQrId),
      countsByQr,
      activityLogs,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'qr_codes');
  }
}

export async function createQrCodeItem(
  profile: UserProfile,
  bearerToken: string,
  payload: Omit<QrCodeRecord, 'publicId' | 'userId' | 'currentVersion' | 'status' | 'createdAt' | 'updatedAt'>,
  activeCount: number
): Promise<QrCodeRecord> {
  const quota = canCreateActiveQr(profile.plan, activeCount);
  if (!quota.allowed) {
    throw new Error(quota.message || 'Plan limit reached.');
  }

  if (profile.authProvider === 'password') {
    const res = await fetch('/api/qrs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to publish QR code.');
    return data.qrCode;
  }

  const publicId = generatePermanentPublicId(payload.category);
  const versionId = `v1-${Date.now().toString(36)}`;
  const logId = `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  try {
    const batch = writeBatch(db);
    const qrRef = doc(db, 'qr_codes', publicId);
    const verRef = doc(db, 'qr_codes', publicId, 'versions', versionId);
    const logRef = doc(db, 'activity_logs', logId);

    batch.set(qrRef, {
      ...payload,
      publicId,
      userId: profile.uid,
      currentVersion: 1,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(verRef, {
      versionId,
      qrId: publicId,
      userId: profile.uid,
      versionNumber: 1,
      fileUrl: payload.currentFileUrl,
      fileName: payload.currentFileName,
      fileType: payload.currentFileType,
      fileSize: Math.round(payload.currentFileSize),
      changeNotes: 'Initial publication',
      createdAt: serverTimestamp(),
    });

    batch.set(logRef, {
      logId,
      userId: profile.uid,
      action: 'Published QR Code',
      targetType: 'qr_code',
      targetId: publicId,
      targetTitle: payload.title.slice(0, 160),
      details: `Created permanent URL /p/${publicId} (v1)`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    const now = new Date().toISOString();
    return {
      ...payload,
      publicId,
      userId: profile.uid,
      currentVersion: 1,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `qr_codes/${publicId}`);
  }
}

export async function replaceQrDocumentItem(
  profile: UserProfile,
  bearerToken: string,
  qr: QrCodeRecord,
  newFile: {
    fileUrl: string;
    fileName: string;
    fileType: AllowedFileMime;
    fileSize: number;
    changeNotes?: string;
  }
): Promise<QrCodeRecord> {
  if (profile.authProvider === 'password') {
    const res = await fetch(`/api/qrs/${encodeURIComponent(qr.publicId)}/replace`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify(newFile),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to replace document.');
    return data.qrCode;
  }

  const nextVersion = qr.currentVersion + 1;
  const versionId = `v${nextVersion}-${Date.now().toString(36)}`;
  const logId = `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  try {
    const batch = writeBatch(db);
    const qrRef = doc(db, 'qr_codes', qr.publicId);
    const verRef = doc(db, 'qr_codes', qr.publicId, 'versions', versionId);
    const logRef = doc(db, 'activity_logs', logId);

    batch.update(qrRef, {
      currentFileUrl: newFile.fileUrl,
      currentFileName: newFile.fileName,
      currentFileType: newFile.fileType,
      currentFileSize: Math.round(newFile.fileSize),
      currentVersion: nextVersion,
      updatedAt: serverTimestamp(),
    });

    batch.set(verRef, {
      versionId,
      qrId: qr.publicId,
      userId: profile.uid,
      versionNumber: nextVersion,
      fileUrl: newFile.fileUrl,
      fileName: newFile.fileName,
      fileType: newFile.fileType,
      fileSize: Math.round(newFile.fileSize),
      changeNotes: (newFile.changeNotes || `Updated to version ${nextVersion}`).slice(0, 300),
      createdAt: serverTimestamp(),
    });

    batch.set(logRef, {
      logId,
      userId: profile.uid,
      action: 'Replaced Document',
      targetType: 'document',
      targetId: qr.publicId,
      targetTitle: qr.title.slice(0, 160),
      details: `Updated to v${nextVersion} (${newFile.fileName}) — QR code unchanged`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return {
      ...qr,
      currentFileUrl: newFile.fileUrl,
      currentFileName: newFile.fileName,
      currentFileType: newFile.fileType,
      currentFileSize: Math.round(newFile.fileSize),
      currentVersion: nextVersion,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `qr_codes/${qr.publicId}`);
  }
}

export async function updateQrDetailsOrStatus(
  profile: UserProfile,
  bearerToken: string,
  qr: QrCodeRecord,
  patch: Partial<QrCodeRecord>
): Promise<QrCodeRecord> {
  if (profile.authProvider === 'password') {
    const res = await fetch(`/api/qrs/${encodeURIComponent(qr.publicId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update QR code.');
    return data.qrCode;
  }

  try {
    const qrRef = doc(db, 'qr_codes', qr.publicId);
    if (patch.status && Object.keys(patch).length === 1) {
      await updateDoc(qrRef, {
        status: patch.status as QrStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      const { status: _s, publicId: _p, userId: _u, createdAt: _c, currentVersion: _v, ...metaPatch } = patch;
      await updateDoc(qrRef, {
        ...metaPatch,
        updatedAt: serverTimestamp(),
      });
    }
    return { ...qr, ...patch, updatedAt: new Date().toISOString() };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `qr_codes/${qr.publicId}`);
  }
}

export async function fetchQrVersions(
  profile: UserProfile,
  bearerToken: string,
  publicId: string
): Promise<ContentVersionRecord[]> {
  if (profile.authProvider === 'password') {
    const res = await fetch(`/api/qrs/${encodeURIComponent(publicId)}/versions`, {
      headers: { Authorization: `Bearer ${bearerToken}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load versions.');
    return data.versions || [];
  }

  try {
    const q = query(
      collection(db, 'qr_codes', publicId, 'versions'),
      where('userId', '==', profile.uid),
      orderBy('versionNumber', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const x = d.data();
      return { ...(x as ContentVersionRecord), versionId: d.id, createdAt: toIso(x.createdAt) };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `qr_codes/${publicId}/versions`);
  }
}

export async function restoreQrVersionItem(
  profile: UserProfile,
  bearerToken: string,
  qr: QrCodeRecord,
  version: ContentVersionRecord
): Promise<QrCodeRecord> {
  if (profile.authProvider === 'password') {
    const res = await fetch(`/api/qrs/${encodeURIComponent(qr.publicId)}/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({ versionId: version.versionId }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to restore version.');
    return data.qrCode;
  }

  return replaceQrDocumentItem(profile, bearerToken, qr, {
    fileUrl: version.fileUrl,
    fileName: version.fileName,
    fileType: version.fileType,
    fileSize: version.fileSize,
    changeNotes: `Restored from v${version.versionNumber} (${version.fileName})`,
  });
}

// -----------------------------------------------------------------------------
// PUBLIC QR RESOLVER (Checks Express API first, then Firestore — zero auth required)
// -----------------------------------------------------------------------------
function getSessionVisitorHash(): string {
  try {
    const key = 'qrify_anon_visitor_v1';
    const existing = sessionStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    const fresh = `vis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(key, fresh);
    return fresh;
  } catch {
    return `vis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export async function resolvePublicQr(publicId: string): Promise<{
  status: 'active' | 'inactive' | 'deleted' | 'not_found';
  qrCode?: QrCodeRecord;
  source?: 'server' | 'firestore';
  message?: string;
}> {
  // 1. Check Express server datastore
  try {
    const res = await fetch(`/api/public/qr/${encodeURIComponent(publicId)}`);
    if (res.ok) {
      const data = await res.json();
      return { status: 'active', qrCode: data.qrCode, source: 'server' };
    }
    if (res.status === 410) {
      const data = await res.json();
      return {
        status: data.state === 'inactive' ? 'inactive' : 'deleted',
        message: data.error,
      };
    }
  } catch {
    // Continue to Firestore lookup
  }

  // 2. Check Cloud Firestore (for Google Sign-In published QR codes)
  try {
    const snap = await getDoc(doc(db, 'qr_codes', publicId));
    if (snap.exists()) {
      const d = snap.data();
      if (d.status === 'active') {
        return {
          status: 'active',
          source: 'firestore',
          qrCode: {
            ...(d as QrCodeRecord),
            publicId: snap.id,
            createdAt: toIso(d.createdAt),
            updatedAt: toIso(d.updatedAt),
          },
        };
      }
      return {
        status: d.status === 'inactive' ? 'inactive' : 'deleted',
        message: 'This QR code is currently unavailable.',
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
      return {
        status: 'inactive',
        message: 'This QR code has been deactivated or removed by its publisher.',
      };
    }
  }

  return {
    status: 'not_found',
    message: 'We could not find a published catalogue at this permanent QR link.',
  };
}

export async function recordPublicScan(qr: QrCodeRecord, source: 'server' | 'firestore'): Promise<void> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (isLikelyBotUserAgent(ua)) return;

  const visitorHash = getSessionVisitorHash();
  const dedupKey = `qrify_scanned_${qr.publicId}`;
  try {
    const last = Number(sessionStorage.getItem(dedupKey) || 0);
    if (Date.now() - last < 5 * 60 * 1000) return;
    sessionStorage.setItem(dedupKey, String(Date.now()));
  } catch {
    // ignore storage limits
  }

  const region =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone.split('/')[0] || 'Global'
      : 'Global';

  if (source === 'server') {
    await fetch(`/api/public/qr/${encodeURIComponent(qr.publicId)}/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorHash, region }),
    }).catch(() => {});
    return;
  }

  // Record directly to Firestore scan_events
  const eventId = `scn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const agent = parseClientAgent(ua);
  const dateKey = new Date().toISOString().slice(0, 10);
  try {
    await setDoc(doc(db, 'scan_events', eventId), {
      eventId,
      qrId: qr.publicId,
      ownerId: qr.userId,
      visitorHash,
      deviceType: agent.deviceType,
      browser: agent.browser,
      os: agent.os,
      region: region.slice(0, 64),
      dateKey,
      scannedAt: serverTimestamp(),
    });
  } catch (err) {
    // Do not break public viewing experience if scan recording fails
    console.warn('Scan telemetry skipped:', err instanceof Error ? err.message : err);
  }
}

export async function fetchBillingStatus(bearerToken: string): Promise<BillingConfigStatus> {
  const res = await fetch('/api/billing/status', {
    headers: { Authorization: `Bearer ${bearerToken}` },
  });
  if (!res.ok) {
    return {
      provider: 'razorpay',
      configured: false,
      keyId: null,
      message: 'Unable to check billing provider configuration.',
    };
  }
  return res.json();
}

export async function getActiveAuthToken(profile: UserProfile, memoryToken: string): Promise<string> {
  if (profile.authProvider === 'firebase' && auth.currentUser) {
    return auth.currentUser.getIdToken();
  }
  return memoryToken;
}
