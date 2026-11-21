import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Mail,
  Maximize2,
  Minimize2,
  Phone,
  QrCode,
  ShieldAlert,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { QrCodeRecord } from '../types.ts';
import { recordPublicScan, resolvePublicQr } from '../services/dataService.ts';
import { formatBytes, isSafeExternalUrl } from '../utils/qrLogic.ts';
import { PdfCanvasViewer } from './PdfCanvasViewer.tsx';

interface PublicQrViewProps {
  publicId: string;
  onNavigateHome: () => void;
}

export function PublicQrView({ publicId, onNavigateHome }: PublicQrViewProps) {
  const [state, setState] = useState<'loading' | 'active' | 'inactive' | 'deleted' | 'not_found'>('loading');
  const [qr, setQr] = useState<QrCodeRecord | null>(null);
  const [message, setMessage] = useState<string>('');
  const [zoom, setZoom] = useState<number>(100);
  const [fullscreen, setFullscreen] = useState<boolean>(false);
  const [pageCount, setPageCount] = useState<number>(0);

  useEffect(() => {
    let active = true;
    setState('loading');
    resolvePublicQr(publicId).then((res) => {
      if (!active) return;
      if (res.status === 'active' && res.qrCode) {
        setQr(res.qrCode);
        setState('active');
        void recordPublicScan(res.qrCode, res.source || 'server');
      } else {
        setState(res.status);
        setMessage(res.message || 'This QR code is unavailable.');
      }
    });
    return () => {
      active = false;
    };
  }, [publicId]);

  if (state === 'loading') {
    return (
      <div className="min-h-screen bg-[#F7F5FB] flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-[#E7E2F0] rounded-2xl p-8 space-y-4">
          <div className="h-5 w-32 bg-slate-200 rounded animate-pulse" />
          <div className="h-8 w-64 bg-slate-200 rounded animate-pulse" />
          <div className="h-72 w-full bg-slate-100 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (state !== 'active' || !qr) {
    return (
      <div className="min-h-screen bg-[#F7F5FB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E7E2F0] rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-[#211B35] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#211B35]">
            {state === 'inactive' && 'Catalogue Currently Paused'}
            {state === 'deleted' && 'QR Code No Longer Active'}
            {state === 'not_found' && 'QR Destination Not Found'}
          </h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">{message}</p>
          <p className="mt-4 font-mono text-xs text-slate-400">/p/{publicId}</p>
          <button
            type="button"
            onClick={onNavigateHome}
            className="mt-6 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#211B35] hover:bg-slate-800 rounded-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Visit QRIFY PRO
          </button>
        </div>
      </div>
    );
  }

  const isPdf = qr.currentFileType === 'application/pdf';
  const safeWebsite = qr.website && isSafeExternalUrl(qr.website) ? qr.website : '';
  const updatedLabel = new Date(qr.updatedAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="public-qr-shell min-h-screen bg-[#F7F5FB] text-[#211B35] flex flex-col">
      {/* QRIFY PRO brand header: the scan page stays read-only for customers. */}
      <header className="public-brand-header bg-white border-b border-[#E7E2F0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onNavigateHome}
            className="flex items-center gap-2.5 min-w-0 text-left group"
            aria-label="About QRIFY PRO"
          >
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#7657F6] to-[#9D83FF] text-white flex items-center justify-center shadow-[0_8px_20px_rgba(118,87,246,0.28)] shrink-0">
              <QrCode className="w-5 h-5" />
            </span>
            <span className="min-w-0">
              <span className="block font-display text-base font-extrabold tracking-tight text-[#211B35]">QRIFY PRO</span>
              <span className="block text-[10px] tracking-[0.16em] uppercase text-slate-500">One QR. Always up to date.</span>
            </span>
          </button>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-100 px-3 py-1.5 text-[10px] font-bold tracking-[0.12em] uppercase text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Live document
            </span>
            {qr.allowDownload && (
              <a
                href={`${qr.currentFileUrl}?download=1`}
                download={qr.currentFileName}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-xl shadow-[0_8px_18px_rgba(118,87,246,0.2)] transition-all hover:-translate-y-0.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Cover & Title Card */}
        <section className="bg-white border border-[#E7E2F0] rounded-2xl overflow-hidden">
          {qr.coverImageUrl && (
            <div className="h-36 sm:h-48 w-full bg-slate-100 overflow-hidden">
              <img
                src={qr.coverImageUrl}
                alt={`${qr.title} cover`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          )}
          <div className="p-5 sm:p-7">
            <div className="flex items-center gap-3 mb-3">
              {qr.businessLogoUrl ? (
                <img
                  src={qr.businessLogoUrl}
                  alt={`${qr.businessName} logo`}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover border border-[#E7E2F0] bg-white shadow-sm"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-[#F0ECFA] border border-[#E7E2F0] text-[#7657F6] flex items-center justify-center font-display font-extrabold text-sm">
                  {qr.businessName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold tracking-[0.16em] uppercase text-[#7657F6]">{qr.category}</p>
                <p className="text-sm font-bold text-[#625C72] truncate">{qr.businessName}</p>
              </div>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#211B35]">
              {qr.title}
            </h1>
            {qr.description && (
              <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-3xl">{qr.description}</p>
            )}
            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
              <span className="font-mono text-slate-500">
                File: {qr.currentFileName} ({formatBytes(qr.currentFileSize)})
              </span>
              {qr.contactPhone && (
                <a href={`tel:${qr.contactPhone}`} className="inline-flex items-center gap-1.5 hover:text-[#7657F6]">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  {qr.contactPhone}
                </a>
              )}
              {qr.contactEmail && (
                <a href={`mailto:${qr.contactEmail}`} className="inline-flex items-center gap-1.5 hover:text-[#7657F6]">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  {qr.contactEmail}
                </a>
              )}
              {safeWebsite && (
                <a
                  href={safeWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[#7657F6] hover:underline"
                >
                  <Globe className="w-3.5 h-3.5" />
                  Website
                </a>
              )}
              {qr.instagram && <span className="text-slate-500">Instagram: {qr.instagram}</span>}
            </div>
          </div>
        </section>

        {/* Interactive Document Viewer */}
        <section
          className={
            fullscreen
              ? 'fixed inset-0 z-50 bg-[#211B35] flex flex-col p-4'
              : 'bg-white border border-[#E7E2F0] rounded-2xl overflow-hidden'
          }
        >
          <div
            className={`px-4 py-3 border-b flex items-center justify-between gap-3 ${
              fullscreen ? 'border-white/10 text-white' : 'border-[#E7E2F0] bg-slate-50 text-[#211B35]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0 text-xs font-semibold">
              <FileText className="w-4 h-4 text-[#7657F6] shrink-0" />
              <span className="truncate">{qr.currentFileName}</span>
              {isPdf && pageCount > 0 && (
                <span className={fullscreen ? 'text-slate-300 font-normal shrink-0' : 'text-slate-500 font-normal shrink-0'}>
                  · {pageCount} {pageCount === 1 ? 'page' : 'pages'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(75, z - 25))}
                aria-label="Zoom out"
                className={`p-1.5 rounded-md transition-colors ${
                  fullscreen ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-200 text-slate-700'
                }`}
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="font-mono text-xs tabular-nums w-11 text-center">{zoom}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(200, z + 25))}
                aria-label="Zoom in"
                className={`p-1.5 rounded-md transition-colors ${
                  fullscreen ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-200 text-slate-700'
                }`}
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <a
                href={qr.currentFileUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open document in new tab"
                className={`p-1.5 rounded-md transition-colors ${
                  fullscreen ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-200 text-slate-700'
                }`}
              >
                <ExternalLink className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={() => setFullscreen((f) => !f)}
                aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className={`p-1.5 rounded-md transition-colors ${
                  fullscreen ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-200 text-slate-700'
                }`}
              >
                {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div
            className={`overflow-auto ${
              fullscreen ? 'flex-1 bg-slate-900/60 p-4' : 'bg-slate-100/70 min-h-[480px] max-h-[75vh] p-3 sm:p-5'
            }`}
          >
            {isPdf ? (
              <PdfCanvasViewer
                fileUrl={qr.currentFileUrl}
                zoom={zoom}
                onPageCount={setPageCount}
              />
            ) : (
              <div className="flex items-center justify-center min-h-[420px]">
                <img
                  src={qr.currentFileUrl}
                  alt={qr.title}
                  style={{ width: `${zoom}%`, maxWidth: zoom > 100 ? 'none' : '100%' }}
                  className="rounded-lg border border-[#E7E2F0] bg-white object-contain shadow-xs"
                />
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="public-brand-footer mt-auto border-t border-[#E7E2F0] bg-white px-4 py-5 sm:py-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-[#F0ECFA] text-[#7657F6] flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </span>
            <div>
              <p className="text-xs font-extrabold tracking-wide text-[#211B35]">Published with QRIFY PRO</p>
              <p className="text-[11px] text-slate-500">One QR. Always up to date.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-[10px] text-slate-400">/p/{qr.publicId}</span>
            <button
              type="button"
              onClick={onNavigateHome}
              className="inline-flex items-center gap-2 rounded-xl bg-[#211B35] hover:bg-[#7657F6] px-4 py-2.5 text-xs font-bold text-white transition-colors"
            >
              Create your QR page <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
