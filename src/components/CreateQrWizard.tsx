import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  Printer,
  UploadCloud,
  AlertCircle,
} from 'lucide-react';
import {
  BUSINESS_CATEGORIES,
  PLAN_DEFINITIONS,
  type AllowedFileMime,
  type QrCodeRecord,
  type QrErrorCorrection,
  type QrFrameStyle,
  type UserProfile,
} from '../types.ts';
import { createQrCodeItem, getActiveAuthToken, uploadDocumentFile } from '../services/dataService.ts';
import { buildPermanentPublicUrl, canCreateActiveQr, formatBytes, validateFileMetadata } from '../utils/qrLogic.ts';
import { downloadPrintablePosterPdf, downloadQrPdf, downloadQrPng, downloadQrSvg } from '../utils/qrExport.ts';
import { QrCodePreview } from './QrCodePreview.tsx';
import { PdfCanvasViewer } from './PdfCanvasViewer.tsx';

interface CreateQrWizardProps {
  profile: UserProfile;
  authToken: string;
  activeQrCount: number;
  qrOrigin: string;
  originWarning?: string | null;
  onPublished: (qr: QrCodeRecord) => void;
  onOpenPublic: (publicId: string) => void;
  onGoToBilling: () => void;
  onGoToSettings?: () => void;
}

const STEPS = [
  { id: 1, label: 'Category' },
  { id: 2, label: 'Details' },
  { id: 3, label: 'Upload File' },
  { id: 4, label: 'Customize QR' },
  { id: 5, label: 'Publish' },
];

export function CreateQrWizard({
  profile,
  authToken,
  activeQrCount,
  qrOrigin,
  originWarning,
  onPublished,
  onOpenPublic,
  onGoToBilling,
  onGoToSettings,
}: CreateQrWizardProps) {
  const [step, setStep] = useState(1);
  const [category, setCategory] = useState<string>(profile.category || BUSINESS_CATEGORIES[0]);
  const [title, setTitle] = useState('');
  const [businessName, setBusinessName] = useState(profile.businessName || profile.fullName || '');
  const [description, setDescription] = useState('');
  const [businessLogoUrl, setBusinessLogoUrl] = useState(profile.logoUrl || '');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [contactEmail, setContactEmail] = useState(profile.email || '');
  const [contactPhone, setContactPhone] = useState(profile.phone || '');
  const [website, setWebsite] = useState(profile.website || '');
  const [instagram, setInstagram] = useState(profile.instagram || '');
  const [allowDownload, setAllowDownload] = useState(true);

  const [uploadedFile, setUploadedFile] = useState<{
    fileUrl: string;
    fileName: string;
    fileType: AllowedFileMime;
    fileSize: number;
  } | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [fgColor, setFgColor] = useState('#211B35');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [qrSize, setQrSize] = useState(320);
  const [ecLevel, setEcLevel] = useState<QrErrorCorrection>('M');
  const [frameStyle, setFrameStyle] = useState<QrFrameStyle>('minimal');
  const [ctaText, setCtaText] = useState('Scan to View');
  const [showLogoInQr, setShowLogoInQr] = useState(false);

  const [publishing, setPublishing] = useState(false);
  const [publishedQr, setPublishedQr] = useState<QrCodeRecord | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const quota = canCreateActiveQr(profile.plan, activeQrCount);
  const maxBytes = (PLAN_DEFINITIONS[profile.plan]?.maxFileSizeMb || 51) * 1024 * 1024;
  const origin = qrOrigin || (typeof window !== 'undefined' ? window.location.origin : 'https://qrifypro.vercel.app');

  const handleFileSelect = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const check = validateFileMetadata(file.name, file.type, file.size, maxBytes);
    if (!check.valid) {
      setError(check.error || 'Unsupported file.');
      return;
    }

    setUploading(true);
    setUploadProgress(10);
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const uploaded = await uploadDocumentFile(file, token, (pct) => setUploadProgress(pct));
      setUploadedFile({
        fileUrl: uploaded.fileUrl,
        fileName: uploaded.fileName,
        fileType: uploaded.fileType,
        fileSize: uploaded.fileSize,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
      setUploadProgress(0);
    } finally {
      setUploading(false);
    }
  };

  const handleOptionalImageUpload = async (
    file: File | undefined,
    setter: (url: string) => void
  ) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Logo and cover images must be JPG, PNG, or WEBP.');
      return;
    }
    setError(null);
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const uploaded = await uploadDocumentFile(file, token);
      setter(uploaded.fileUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    }
  };

  const handlePublish = async () => {
    if (!uploadedFile) {
      setError('Upload a PDF or image before publishing.');
      return;
    }
    setError(null);
    setPublishing(true);
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const created = await createQrCodeItem(
        profile,
        token,
        {
          title: title.trim(),
          businessName: businessName.trim(),
          description: description.trim(),
          category,
          businessLogoUrl: businessLogoUrl.trim(),
          coverImageUrl: coverImageUrl.trim(),
          currentFileUrl: uploadedFile.fileUrl,
          currentFileName: uploadedFile.fileName,
          currentFileType: uploadedFile.fileType,
          currentFileSize: uploadedFile.fileSize,
          allowDownload,
          contactEmail: contactEmail.trim(),
          contactPhone: contactPhone.trim(),
          website: website.trim(),
          instagram: instagram.trim(),
          fgColor,
          bgColor,
          qrSize,
          ecLevel,
          frameStyle,
          ctaText: ctaText.trim() || 'Scan to View',
          showLogoInQr,
        },
        activeQrCount
      );
      setPublishedQr(created);
      setStep(5);
      onPublished(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish QR code.');
    } finally {
      setPublishing(false);
    }
  };

  const goNext = () => {
    setError(null);
    if (step === 2) {
      if (title.trim().length < 2) {
        setError('Please enter a QR Code title (at least 2 characters).');
        return;
      }
      if (!businessName.trim()) {
        setError('Please enter your business name.');
        return;
      }
    }
    if (step === 3 && !uploadedFile) {
      setError('Please upload a PDF, JPG, PNG, or WEBP file before continuing.');
      return;
    }
    setStep((s) => Math.min(5, s + 1));
  };

  if (!quota.allowed && !publishedQr) {
    return (
      <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h2 className="font-display text-xl font-bold text-[#211B35]">Active QR Code Limit Reached</h2>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">{quota.message}</p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onGoToBilling}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg transition-colors"
          >
            View Upgrade Plans
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Stepper Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 overflow-x-auto">
          {STEPS.map((s, idx) => {
            const done = step > s.id || (step === 5 && s.id === 5);
            const current = step === s.id;
            return (
              <div key={s.id} className="flex items-center gap-2 shrink-0">
                <div
                  className={`w-7 h-7 rounded-full text-xs font-mono font-bold flex items-center justify-center ${
                    done
                      ? 'bg-[#16A34A] text-white'
                      : current
                        ? 'bg-[#7657F6] text-white'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {done ? <Check className="w-3.5 h-3.5" /> : s.id}
                </div>
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    current ? 'text-[#211B35]' : 'text-slate-500'
                  }`}
                >
                  {s.label}
                </span>
                {idx < STEPS.length - 1 && <div className="w-6 sm:w-12 h-px bg-slate-200 mx-1" />}
              </div>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5" role="alert">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* STEP 1: Select Business Category */}
      {step === 1 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <h2 className="font-display text-xl font-bold text-[#211B35]">Step 1: Select Business Category</h2>
          <p className="text-sm text-slate-500 mt-1">
            Your category helps structure your permanent link prefix and customer presentation header.
          </p>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {BUSINESS_CATEGORIES.map((cat) => {
              const selected = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`text-left px-4 py-3.5 rounded-xl border text-sm font-semibold transition-colors flex items-center justify-between ${
                    selected
                      ? 'border-[#7657F6] bg-[#F5F1FF]/60 text-[#6045D4]'
                      : 'border-slate-200 bg-white text-[#211B35] hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <span>{cat}</span>
                  {selected && <Check className="w-4 h-4 text-[#7657F6]" />}
                </button>
              );
            })}
          </div>

          <div className="mt-8 flex justify-end">
            <button
              type="button"
              onClick={goNext}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg transition-colors"
            >
              Continue to Details
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Content Information */}
      {step === 2 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="font-display text-xl font-bold text-[#211B35]">Step 2: Content Information</h2>
            <p className="text-sm text-slate-500 mt-1">
              Details shown on the mobile-first public page whenever a customer scans your permanent QR code.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="wiz-title" className="block text-xs font-semibold text-slate-700 mb-1.5">
                QR Code Title *
              </label>
              <input
                id="wiz-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Dinner Menu 2026 or Summer Product Catalogue"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7657F6]/25 focus:border-[#7657F6]"
              />
            </div>

            <div>
              <label htmlFor="wiz-business" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Business Name *
              </label>
              <input
                id="wiz-business"
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g., Bistro Verve"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7657F6]/25 focus:border-[#7657F6]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="wiz-desc" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Description
            </label>
            <textarea
              id="wiz-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Briefly describe what customers will view when scanning this code."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7657F6]/25 focus:border-[#7657F6]"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="wiz-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Public Contact Phone (optional)
              </label>
              <input
                id="wiz-phone"
                type="text"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7657F6]/25 focus:border-[#7657F6]"
              />
            </div>
            <div>
              <label htmlFor="wiz-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Public Contact Email (optional)
              </label>
              <input
                id="wiz-email"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="reservations@business.com"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7657F6]/25 focus:border-[#7657F6]"
              />
            </div>
            <div>
              <label htmlFor="wiz-website" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Website URL (optional)
              </label>
              <input
                id="wiz-website"
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://yourbusiness.com"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7657F6]/25 focus:border-[#7657F6]"
              />
            </div>
            <div>
              <label htmlFor="wiz-insta" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Instagram Handle (optional)
              </label>
              <input
                id="wiz-insta"
                type="text"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="@yourbusiness"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7657F6]/25 focus:border-[#7657F6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label htmlFor="wiz-logo-upload" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Optional Business Logo (PNG/JPG/WEBP)
              </label>
              <input
                id="wiz-logo-upload"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleOptionalImageUpload(e.target.files?.[0], setBusinessLogoUrl)}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-[#211B35] hover:file:bg-slate-200"
              />
              {businessLogoUrl && (
                <p className="text-xs text-emerald-700 mt-1">Logo attached and ready for header &amp; QR center.</p>
              )}
            </div>
            <div>
              <label htmlFor="wiz-cover-upload" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Optional Cover Banner (PNG/JPG/WEBP)
              </label>
              <input
                id="wiz-cover-upload"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleOptionalImageUpload(e.target.files?.[0], setCoverImageUrl)}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-[#211B35] hover:file:bg-slate-200"
              />
              {coverImageUrl && <p className="text-xs text-emerald-700 mt-1">Cover banner uploaded.</p>}
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={allowDownload}
              onChange={(e) => setAllowDownload(e.target.checked)}
              className="rounded border-slate-300 text-[#7657F6] focus:ring-[#7657F6]"
            />
            Allow customers to download the PDF or image from the public scan page
          </label>

          <div className="pt-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="button"
              onClick={goNext}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg transition-colors"
            >
              Continue to Upload
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Upload Content */}
      {step === 3 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div>
            <h2 className="font-display text-xl font-bold text-[#211B35]">Step 3: Upload Digital Content</h2>
            <p className="text-sm text-slate-500 mt-1">
              Upload your menu, catalogue, price list, or brochure. Supported formats: PDF, JPG, JPEG, PNG, WEBP (up to{' '}
              {PLAN_DEFINITIONS[profile.plan]?.maxFileSizeMb || 51} MB).
            </p>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              void handleFileSelect(e.dataTransfer.files?.[0]);
            }}
            className={`border-2 border-dashed rounded-2xl p-8 text-center transition-colors ${
              dragActive
                ? 'border-[#7657F6] bg-[#F5F1FF]/60'
                : 'border-slate-300 bg-[#F7F5FB] hover:border-slate-400'
            }`}
          >
            <UploadCloud className="w-10 h-10 text-[#7657F6] mx-auto mb-3" />
            <p className="text-sm font-semibold text-[#211B35]">
              Drag and drop your PDF or image here
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Magic-byte verified · Replaceable anytime later without changing your QR code
            </p>
            <input
              ref={fileInputRef}
              id="wiz-file-input"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              onChange={(e) => void handleFileSelect(e.target.files?.[0])}
              className="sr-only"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#211B35] hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {uploading ? `Uploading (${uploadProgress}%)...` : 'Select Document File'}
            </button>

            {uploading && (
              <div className="mt-4 max-w-xs mx-auto bg-slate-200 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-[#7657F6] h-full transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}
          </div>

          {uploadedFile && (
            <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-[#F5F1FF] text-[#7657F6] flex items-center justify-center shrink-0">
                    {uploadedFile.fileType === 'application/pdf' ? (
                      <FileText className="w-5 h-5" />
                    ) : (
                      <ImageIcon className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#211B35] truncate">{uploadedFile.fileName}</p>
                    <p className="text-xs text-slate-500 font-mono">
                      {uploadedFile.fileType} · {formatBytes(uploadedFile.fileSize)} · Verified
                    </p>
                  </div>
                </div>
                <span className="text-xs font-semibold text-[#16A34A] shrink-0">Ready to publish</span>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-auto max-h-72 bg-slate-50 p-2">
                {uploadedFile.fileType === 'application/pdf' ? (
                  <PdfCanvasViewer fileUrl={uploadedFile.fileUrl} zoom={100} />
                ) : (
                  <img
                    src={uploadedFile.fileUrl}
                    alt="Uploaded catalogue preview"
                    className="max-h-64 mx-auto object-contain p-2"
                  />
                )}
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="button"
              onClick={goNext}
              disabled={!uploadedFile || uploading}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg transition-colors disabled:opacity-50"
            >
              Customize QR Code
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Customize QR Code */}
      {step === 4 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-5">
              <div>
                <h2 className="font-display text-xl font-bold text-[#211B35]">Step 4: Customize Your Permanent QR</h2>
                <p className="text-sm text-slate-500 mt-1">
                  Style your QR code for table tents, menus, brochures, or storefront posters.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="wiz-fg" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Foreground Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="wiz-fg"
                      type="color"
                      value={fgColor}
                      onChange={(e) => setFgColor(e.target.value)}
                      className="w-10 h-10 rounded border border-slate-300 cursor-pointer"
                    />
                    <span className="font-mono text-xs text-slate-600">{fgColor}</span>
                  </div>
                </div>
                <div>
                  <label htmlFor="wiz-bg" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Background Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="wiz-bg"
                      type="color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="w-10 h-10 rounded border border-slate-300 cursor-pointer"
                    />
                    <span className="font-mono text-xs text-slate-600">{bgColor}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="wiz-size" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Export Resolution (px)
                  </label>
                  <select
                    id="wiz-size"
                    value={qrSize}
                    onChange={(e) => setQrSize(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={256}>256 × 256 px (Web)</option>
                    <option value={320}>320 × 320 px (Standard)</option>
                    <option value={512}>512 × 512 px (Print)</option>
                    <option value={1024}>1024 × 1024 px (Poster)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="wiz-ec" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Error Correction Level
                  </label>
                  <select
                    id="wiz-ec"
                    value={ecLevel}
                    onChange={(e) => setEcLevel(e.target.value as QrErrorCorrection)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="L">L — 7% recovery</option>
                    <option value="M">M — 15% recovery (Recommended)</option>
                    <option value="Q">Q — 25% recovery</option>
                    <option value="H">H — 30% recovery (Best with logo)</option>
                  </select>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">Frame Style</span>
                <div className="grid grid-cols-4 gap-2">
                  {(['none', 'minimal', 'card', 'dark'] as QrFrameStyle[]).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => setFrameStyle(style)}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold capitalize transition-colors ${
                        frameStyle === style
                          ? 'border-[#7657F6] bg-[#F5F1FF] text-[#6045D4]'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="wiz-cta" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Call-to-Action Label
                </label>
                <input
                  id="wiz-cta"
                  type="text"
                  maxLength={60}
                  value={ctaText}
                  onChange={(e) => setCtaText(e.target.value)}
                  placeholder="Scan for Menu"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {businessLogoUrl && (
                <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showLogoInQr}
                    onChange={(e) => setShowLogoInQr(e.target.checked)}
                    className="rounded border-slate-300 text-[#7657F6]"
                  />
                  Embed business logo in QR center (uses Level H error correction)
                </label>
              )}
            </div>

            <div className="lg:col-span-5 flex flex-col items-center justify-center bg-[#F7F5FB] border border-[#E7E2F0] rounded-2xl p-6 text-center">
              <p className="text-xs font-semibold text-slate-500 mb-4">Live QR Preview</p>
              <QrCodePreview
                url={`${origin}/p/preview-permanent-id`}
                fgColor={fgColor}
                bgColor={bgColor}
                size={qrSize}
                ecLevel={ecLevel}
                frameStyle={frameStyle}
                ctaText={ctaText}
                logoUrl={businessLogoUrl}
                showLogoInQr={showLogoInQr}
              />
              <div className="mt-4 w-full text-left p-3 rounded-xl bg-white border border-[#E7E2F0] space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#211B35]">
                    <Globe className="w-3.5 h-3.5 text-[#7657F6]" />
                    Phone Scan Domain
                  </span>
                  {onGoToSettings && (
                    <button
                      type="button"
                      onClick={onGoToSettings}
                      className="font-semibold text-[#7657F6] hover:underline"
                    >
                      Configure
                    </button>
                  )}
                </div>
                <p className="font-mono text-[11px] text-slate-600 truncate">{origin}/p/...</p>
                {originWarning && (
                  <p className="text-[11px] text-amber-700 leading-snug">{originWarning}</p>
                )}
              </div>
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="button"
              onClick={handlePublish}
              disabled={publishing}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg transition-colors disabled:opacity-60"
            >
              {publishing ? 'Publishing Permanent QR...' : 'Publish Permanent QR Code'}
              <CheckCircle2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: Published Success Screen */}
      {step === 5 && publishedQr && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 flex flex-col items-center bg-[#F7F5FB] border border-slate-200 rounded-2xl p-6">
              <QrCodePreview
                url={buildPermanentPublicUrl(origin, publishedQr.publicId)}
                fgColor={publishedQr.fgColor}
                bgColor={publishedQr.bgColor}
                size={publishedQr.qrSize}
                ecLevel={publishedQr.ecLevel}
                frameStyle={publishedQr.frameStyle}
                ctaText={publishedQr.ctaText}
                logoUrl={publishedQr.businessLogoUrl}
                showLogoInQr={publishedQr.showLogoInQr}
              />
            </div>

            <div className="lg:col-span-7 space-y-5">
              <div className="flex items-center gap-2.5 text-[#16A34A]">
                <CheckCircle2 className="w-6 h-6" />
                <span className="text-sm font-bold">Permanent QR Code Published (v1)</span>
              </div>

              <div>
                <h2 className="font-display text-2xl font-bold text-[#211B35]">{publishedQr.title}</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Print and distribute this QR code anywhere. Whenever you upload a revised document later, this exact QR code and link will immediately serve the latest version.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F7F5FB] border border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500">Permanent Public URL</p>
                  <p className="font-mono text-xs text-[#211B35] truncate mt-0.5" data-testid="published-permanent-url">
                    {buildPermanentPublicUrl(origin, publishedQr.publicId)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(buildPermanentPublicUrl(origin, publishedQr.publicId));
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#211B35] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPublic(publishedQr.publicId)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg"
                  >
                    Open Public Page
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2.5">Download Print-Ready Assets</p>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => void downloadQrPng(publishedQr, origin)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#211B35] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadQrSvg(publishedQr, origin)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#211B35] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    SVG
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadQrPdf(publishedQr, origin)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#211B35] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadPrintablePosterPdf(publishedQr, origin)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#211B35] hover:bg-slate-800 rounded-lg"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Download Branded Poster (A4 PDF)
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
