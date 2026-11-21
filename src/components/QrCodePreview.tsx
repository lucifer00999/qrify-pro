import { useEffect, useState } from 'react';
import { QrCode as QrIcon } from 'lucide-react';
import type { QrErrorCorrection, QrFrameStyle } from '../types.ts';
import { renderQrToDataUrl } from '../utils/qrExport.ts';

interface QrCodePreviewProps {
  url: string;
  fgColor?: string;
  bgColor?: string;
  size?: number;
  ecLevel?: QrErrorCorrection;
  frameStyle?: QrFrameStyle;
  ctaText?: string;
  logoUrl?: string;
  showLogoInQr?: boolean;
  compact?: boolean;
}

export function QrCodePreview({
  url,
  fgColor = '#211B35',
  bgColor = '#FFFFFF',
  size = 240,
  ecLevel = 'M',
  frameStyle = 'minimal',
  ctaText = 'Scan to View',
  logoUrl = '',
  showLogoInQr = false,
  compact = false,
}: QrCodePreviewProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    renderQrToDataUrl(url, {
      fgColor,
      bgColor,
      size: Math.max(240, size),
      ecLevel: showLogoInQr && logoUrl ? 'H' : ecLevel,
    })
      .then((res) => {
        if (active) setDataUrl(res);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [url, fgColor, bgColor, size, ecLevel, showLogoInQr, logoUrl]);

  const frameClasses: Record<QrFrameStyle, string> = {
    none: 'bg-transparent p-0',
    minimal: 'bg-white border border-[#E7E2F0] rounded-xl p-3',
    card: 'bg-white border border-[#E7E2F0] rounded-2xl p-4 shadow-sm',
    dark: 'bg-[#211B35] text-white rounded-2xl p-4',
  };

  const imgBoxSize = compact ? 'w-28 h-28' : 'w-48 h-48';

  return (
    <div
      className={`inline-flex flex-col items-center justify-center ${
        compact ? 'bg-white border border-[#E7E2F0] rounded-lg p-2' : frameClasses[frameStyle]
      }`}
    >
      <div className={`relative ${imgBoxSize} flex items-center justify-center rounded-lg overflow-hidden`} style={{ backgroundColor: bgColor }}>
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`Permanent QR code for ${url}`}
            className="w-full h-full object-contain"
          />
        ) : (
          <QrIcon className="w-12 h-12 text-slate-300" />
        )}
        {showLogoInQr && logoUrl && !compact && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-10 h-10 rounded-lg bg-white p-1 border border-[#E7E2F0] shadow-xs flex items-center justify-center overflow-hidden">
              <img src={logoUrl} alt="Brand emblem" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
            </div>
          </div>
        )}
      </div>
      {!compact && frameStyle !== 'none' && ctaText && (
        <div
          className={`mt-3 px-3 py-1 rounded-md text-xs font-semibold tracking-tight text-center ${
            frameStyle === 'dark' ? 'bg-[#7657F6] text-white' : 'bg-[#211B35] text-white'
          }`}
        >
          {ctaText}
        </div>
      )}
    </div>
  );
}
