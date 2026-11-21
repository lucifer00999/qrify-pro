import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  History,
  RefreshCw,
  RotateCcw,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  BUSINESS_CATEGORIES,
  PLAN_DEFINITIONS,
  type AllowedFileMime,
  type ContentVersionRecord,
  type QrCodeRecord,
  type QrErrorCorrection,
  type QrFrameStyle,
  type UserProfile,
} from '../types.ts';
import {
  fetchQrVersions,
  getActiveAuthToken,
  replaceQrDocumentItem,
  restoreQrVersionItem,
  updateQrDetailsOrStatus,
  uploadDocumentFile,
} from '../services/dataService.ts';
import { buildPermanentPublicUrl, formatBytes, validateFileMetadata } from '../utils/qrLogic.ts';

interface ReplaceModalProps {
  qr: QrCodeRecord;
  profile: UserProfile;
  authToken: string;
  qrOrigin?: string;
  onClose: () => void;
  onUpdated: (updated: QrCodeRecord) => void;
}

export function ReplaceDocumentModal({ qr, profile, authToken, qrOrigin, onClose, onUpdated }: ReplaceModalProps) {
  const [changeNotes, setChangeNotes] = useState('');
  const [uploaded, setUploaded] = useState<{
    fileUrl: string;
    fileName: string;
    fileType: AllowedFileMime;
    fileSize: number;
  } | null>(null);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const origin = qrOrigin || (typeof window !== 'undefined' ? window.location.origin : 'https://qrifypro.vercel.app');
  const maxBytes = (PLAN_DEFINITIONS[profile.plan]?.maxFileSizeMb || 51) * 1024 * 1024;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const check = validateFileMetadata(file.name, file.type, file.size, maxBytes);
    if (!check.valid) {
      setError(check.error || 'Invalid file.');
      return;
    }
    setBusy(true);
    setProgress(15);
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const res = await uploadDocumentFile(file, token, (p) => setProgress(p));
      setUploaded({
        fileUrl: res.fileUrl,
        fileName: res.fileName,
        fileType: res.fileType,
        fileSize: res.fileSize,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
      setProgress(0);
    } finally {
      setBusy(false);
    }
  };

  const handleCommitReplacement = async () => {
    if (!uploaded) return;
    setError(null);
    setBusy(true);
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const updated = await replaceQrDocumentItem(profile, token, qr, {
        ...uploaded,
        changeNotes: changeNotes.trim() || `Updated to v${qr.currentVersion + 1}`,
      });
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update document.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#211B35]/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="replace-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="replace-modal-title" className="text-base font-bold text-[#211B35]">
              Replace Published Document
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Permanent QR stays 100% unchanged · Version updates v{qr.currentVersion} → v{qr.currentVersion + 1}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close replace document modal"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="p-3.5 rounded-xl bg-[#F5F1FF]/70 border border-[#DDD3FF] text-xs text-[#211B35]">
            <p className="font-semibold">Permanent Destination Unchanged</p>
            <p className="font-mono text-[11px] text-slate-600 mt-0.5 break-all">
              {buildPermanentPublicUrl(origin, qr.publicId)}
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center bg-[#F7F5FB]">
            <UploadCloud className="w-8 h-8 text-[#7657F6] mx-auto mb-2" />
            <p className="text-xs font-semibold text-[#211B35]">
              Select new PDF, JPG, PNG, or WEBP file
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Current live file: {qr.currentFileName} ({formatBytes(qr.currentFileSize)})
            </p>
            <input
              ref={fileRef}
              id="replace-doc-file"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              onChange={(e) => void handleFile(e.target.files?.[0])}
              className="sr-only"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-[#211B35] hover:bg-slate-800 rounded-lg"
            >
              {busy && !uploaded ? `Uploading (${progress}%)...` : 'Choose Replacement File'}
            </button>
          </div>

          {uploaded && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="truncate">
                Verified: <strong>{uploaded.fileName}</strong> ({formatBytes(uploaded.fileSize)})
              </span>
            </div>
          )}

          <div>
            <label htmlFor="replace-notes" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Version Change Notes (optional)
            </label>
            <input
              id="replace-notes"
              type="text"
              maxLength={300}
              value={changeNotes}
              onChange={(e) => setChangeNotes(e.target.value)}
              placeholder="e.g., Updated festive dinner prices & added desserts"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCommitReplacement}
              disabled={!uploaded || busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {busy ? 'Publishing...' : `Publish Version ${qr.currentVersion + 1}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface VersionModalProps {
  qr: QrCodeRecord;
  profile: UserProfile;
  authToken: string;
  onClose: () => void;
  onRestored: (updated: QrCodeRecord) => void;
}

export function VersionHistoryModal({ qr, profile, authToken, onClose, onRestored }: VersionModalProps) {
  const [versions, setVersions] = useState<ContentVersionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getActiveAuthToken(profile, authToken);
        const list = await fetchQrVersions(profile, token, qr.publicId);
        if (active) setVersions(list);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load version history.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [qr.publicId, profile, authToken]);

  const handleRestore = async (ver: ContentVersionRecord) => {
    setError(null);
    setRestoringId(ver.versionId);
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const updated = await restoreQrVersionItem(profile, token, qr, ver);
      onRestored(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setRestoringId(null);
    }
  };

  const toggleCompare = (versionId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(versionId)) return prev.filter((id) => id !== versionId);
      if (prev.length >= 2) return [prev[1], versionId];
      return [...prev, versionId];
    });
  };

  const compared = versions.filter((v) => compareIds.includes(v.versionId));

  return (
    <div
      className="fixed inset-0 z-50 bg-[#211B35]/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="versions-modal-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[88vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-[#7657F6]" />
            <div>
              <h2 id="versions-modal-title" className="text-base font-bold text-[#211B35]">
                Version History — {qr.title}
              </h2>
              <p className="text-xs text-slate-500 font-mono">
                /p/{qr.publicId} · Live: v{qr.currentVersion}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close version history modal"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>
          )}

          {compared.length === 2 && (
            <div className="p-4 rounded-xl bg-[#F7F5FB] border border-slate-200">
              <p className="text-xs font-bold text-[#211B35] mb-2">Version Comparison</p>
              <div className="grid grid-cols-2 gap-4 text-xs">
                {compared.map((v) => (
                  <div key={v.versionId} className="space-y-1">
                    <p className="font-mono font-bold text-[#7657F6]">v{v.versionNumber}</p>
                    <p className="font-semibold text-[#211B35] truncate">{v.fileName}</p>
                    <p className="text-slate-500 font-mono">
                      {formatBytes(v.fileSize)} · {v.fileType}
                    </p>
                    <p className="text-slate-600">{v.changeNotes || '—'}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div key={i} className="h-16 bg-slate-100 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : versions.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">No historical versions recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {versions.map((ver) => {
                const isLive = ver.versionNumber === qr.currentVersion;
                const isCompared = compareIds.includes(ver.versionId);
                return (
                  <div key={ver.versionId} className="p-4 bg-white flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#211B35]">v{ver.versionNumber}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-semibold text-[#211B35] truncate">{ver.fileName}</span>
                        {isLive && <span className="font-semibold text-[#16A34A]">(Live)</span>}
                      </div>
                      <p className="text-xs text-slate-500">
                        {new Date(ver.createdAt).toLocaleString()} · {formatBytes(ver.fileSize)}
                        {ver.changeNotes ? ` · ${ver.changeNotes}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleCompare(ver.versionId)}
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                          isCompared
                            ? 'border-[#7657F6] bg-[#F5F1FF] text-[#6045D4]'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {isCompared ? 'Comparing' : 'Compare'}
                      </button>
                      <a
                        href={ver.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                      >
                        Preview
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      {!isLive && qr.status !== 'deleted' && (
                        <button
                          type="button"
                          onClick={() => void handleRestore(ver)}
                          disabled={restoringId === ver.versionId}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg disabled:opacity-50"
                        >
                          <RotateCcw className="w-3 h-3" />
                          {restoringId === ver.versionId ? 'Restoring...' : 'Restore'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface EditModalProps {
  qr: QrCodeRecord;
  profile: UserProfile;
  authToken: string;
  onClose: () => void;
  onUpdated: (updated: QrCodeRecord) => void;
}

export function EditQrDetailsModal({ qr, profile, authToken, onClose, onUpdated }: EditModalProps) {
  const [title, setTitle] = useState(qr.title);
  const [businessName, setBusinessName] = useState(qr.businessName);
  const [category, setCategory] = useState(qr.category);
  const [description, setDescription] = useState(qr.description);
  const [contactPhone, setContactPhone] = useState(qr.contactPhone);
  const [contactEmail, setContactEmail] = useState(qr.contactEmail);
  const [website, setWebsite] = useState(qr.website);
  const [allowDownload, setAllowDownload] = useState(qr.allowDownload);
  const [fgColor, setFgColor] = useState(qr.fgColor);
  const [bgColor, setBgColor] = useState(qr.bgColor);
  const [ecLevel, setEcLevel] = useState<QrErrorCorrection>(qr.ecLevel);
  const [frameStyle, setFrameStyle] = useState<QrFrameStyle>(qr.frameStyle);
  const [ctaText, setCtaText] = useState(qr.ctaText);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) {
      setError('Title must be at least 2 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const updated = await updateQrDetailsOrStatus(profile, token, qr, {
        title: title.trim(),
        businessName: businessName.trim(),
        category,
        description: description.trim(),
        contactPhone: contactPhone.trim(),
        contactEmail: contactEmail.trim(),
        website: website.trim(),
        allowDownload,
        fgColor,
        bgColor,
        ecLevel,
        frameStyle,
        ctaText: ctaText.trim(),
      });
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#211B35]/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-qr-title"
    >
      <form
        onSubmit={handleSave}
        className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h2 id="edit-qr-title" className="text-base font-bold text-[#211B35]">
              Edit QR Details &amp; Appearance
            </h2>
            <p className="text-xs text-slate-500 font-mono">/p/{qr.publicId} remains permanent</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit QR modal"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="edit-title" className="block text-xs font-semibold text-slate-700 mb-1">
                Title
              </label>
              <input
                id="edit-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="edit-biz" className="block text-xs font-semibold text-slate-700 mb-1">
                Business Name
              </label>
              <input
                id="edit-biz"
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="edit-cat" className="block text-xs font-semibold text-slate-700 mb-1">
                Category
              </label>
              <select
                id="edit-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {BUSINESS_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="edit-cta" className="block text-xs font-semibold text-slate-700 mb-1">
                CTA Text
              </label>
              <input
                id="edit-cta"
                type="text"
                maxLength={60}
                value={ctaText}
                onChange={(e) => setCtaText(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-desc" className="block text-xs font-semibold text-slate-700 mb-1">
              Description
            </label>
            <textarea
              id="edit-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="edit-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                Phone
              </label>
              <input
                id="edit-phone"
                type="text"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="edit-email" className="block text-xs font-semibold text-slate-700 mb-1">
                Contact Email
              </label>
              <input
                id="edit-email"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="edit-web" className="block text-xs font-semibold text-slate-700 mb-1">
                Website
              </label>
              <input
                id="edit-web"
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label htmlFor="edit-fg" className="block text-xs font-semibold text-slate-700 mb-1">
                QR Color
              </label>
              <input
                id="edit-fg"
                type="color"
                value={fgColor}
                onChange={(e) => setFgColor(e.target.value)}
                className="w-full h-9 rounded border border-slate-300"
              />
            </div>
            <div>
              <label htmlFor="edit-bg" className="block text-xs font-semibold text-slate-700 mb-1">
                Background
              </label>
              <input
                id="edit-bg"
                type="color"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                className="w-full h-9 rounded border border-slate-300"
              />
            </div>
            <div>
              <label htmlFor="edit-ec" className="block text-xs font-semibold text-slate-700 mb-1">
                Error Level
              </label>
              <select
                id="edit-ec"
                value={ecLevel}
                onChange={(e) => setEcLevel(e.target.value as QrErrorCorrection)}
                className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="L">L</option>
                <option value="M">M</option>
                <option value="Q">Q</option>
                <option value="H">H</option>
              </select>
            </div>
            <div>
              <label htmlFor="edit-frame" className="block text-xs font-semibold text-slate-700 mb-1">
                Frame
              </label>
              <select
                id="edit-frame"
                value={frameStyle}
                onChange={(e) => setFrameStyle(e.target.value as QrFrameStyle)}
                className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="none">None</option>
                <option value="minimal">Minimal</option>
                <option value="card">Card</option>
                <option value="dark">Dark</option>
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={allowDownload}
              onChange={(e) => setAllowDownload(e.target.checked)}
              className="rounded border-slate-300 text-[#7657F6]"
            />
            Permit public PDF/image download
          </label>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg disabled:opacity-50"
          >
            {busy ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface DeleteModalProps {
  qr: QrCodeRecord;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteModal({ qr, busy, onCancel, onConfirm }: DeleteModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-[#211B35]/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-xl">
        <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mb-4">
          <Trash2 className="w-5 h-5" />
        </div>
        <h2 id="delete-modal-title" className="text-lg font-bold text-[#211B35]">
          Delete &ldquo;{qr.title}&rdquo;?
        </h2>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Deleting this QR code permanently deactivates its public destination (
          <span className="font-mono text-xs">/p/{qr.publicId}</span>) so customers scanning old prints see a clean unavailable notice instead of exposed files.
        </p>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#DC2626] hover:bg-red-700 rounded-lg disabled:opacity-50"
          >
            {busy ? 'Deactivating...' : 'Confirm Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}
