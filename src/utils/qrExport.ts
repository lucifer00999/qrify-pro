import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import type { QrCodeRecord } from '../types.ts';
import { buildPermanentPublicUrl } from './qrLogic.ts';

export async function renderQrToDataUrl(
  publicUrl: string,
  options: {
    fgColor: string;
    bgColor: string;
    size: number;
    ecLevel: 'L' | 'M' | 'Q' | 'H';
  }
): Promise<string> {
  return QRCode.toDataURL(publicUrl, {
    width: options.size,
    margin: 2,
    errorCorrectionLevel: options.ecLevel,
    color: {
      dark: options.fgColor || '#17152C',
      light: options.bgColor || '#FFFFFF',
    },
  });
}

export async function renderQrToSvgString(
  publicUrl: string,
  options: {
    fgColor: string;
    bgColor: string;
    size: number;
    ecLevel: 'L' | 'M' | 'Q' | 'H';
  }
): Promise<string> {
  return QRCode.toString(publicUrl, {
    type: 'svg',
    width: options.size,
    margin: 2,
    errorCorrectionLevel: options.ecLevel,
    color: {
      dark: options.fgColor || '#17152C',
      light: options.bgColor || '#FFFFFF',
    },
  });
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadQrPng(qr: QrCodeRecord, origin: string) {
  const publicUrl = buildPermanentPublicUrl(origin, qr.publicId);
  const dataUrl = await renderQrToDataUrl(publicUrl, {
    fgColor: qr.fgColor,
    bgColor: qr.bgColor,
    size: Math.max(512, qr.qrSize),
    ecLevel: qr.ecLevel,
  });
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  triggerBlobDownload(blob, `${qr.publicId}-qr.png`);
}

export async function downloadQrSvg(qr: QrCodeRecord, origin: string) {
  const publicUrl = buildPermanentPublicUrl(origin, qr.publicId);
  const svg = await renderQrToSvgString(publicUrl, {
    fgColor: qr.fgColor,
    bgColor: qr.bgColor,
    size: Math.max(512, qr.qrSize),
    ecLevel: qr.ecLevel,
  });
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  triggerBlobDownload(blob, `${qr.publicId}-qr.svg`);
}

export async function downloadQrPdf(qr: QrCodeRecord, origin: string) {
  const publicUrl = buildPermanentPublicUrl(origin, qr.publicId);
  const dataUrl = await renderQrToDataUrl(publicUrl, {
    fgColor: qr.fgColor,
    bgColor: qr.bgColor,
    size: 640,
    ecLevel: qr.ecLevel,
  });
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  pdf.setFillColor(255, 255, 255);
  pdf.rect(0, 0, 148, 210, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(11, 19, 43);
  pdf.setFontSize(16);
  pdf.text(qr.title, 74, 28, { align: 'center', maxWidth: 120 });
  pdf.addImage(dataUrl, 'PNG', 34, 42, 80, 80);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(71, 85, 105);
  pdf.text(qr.ctaText || 'Scan with your smartphone camera', 74, 136, { align: 'center' });
  pdf.setFontSize(8);
  pdf.text(publicUrl, 74, 146, { align: 'center', maxWidth: 128 });
  pdf.save(`${qr.publicId}-qr.pdf`);
}

export async function downloadPrintablePosterPdf(qr: QrCodeRecord, origin: string) {
  const publicUrl = buildPermanentPublicUrl(origin, qr.publicId);
  const dataUrl = await renderQrToDataUrl(publicUrl, {
    fgColor: qr.fgColor,
    bgColor: qr.bgColor,
    size: 720,
    ecLevel: 'H',
  });

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Deep Obsidian Pine Top Header Band
  pdf.setFillColor(11, 22, 26);
  pdf.rect(0, 0, 210, 62, 'F');

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(26);
  pdf.text(qr.businessName, 105, 30, { align: 'center', maxWidth: 170 });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(12);
  pdf.setTextColor(45, 212, 191);
  pdf.text(qr.category, 105, 44, { align: 'center' });

  // Title & Instruction
  pdf.setTextColor(11, 22, 26);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(20);
  pdf.text(qr.title, 105, 84, { align: 'center', maxWidth: 170 });

  // Framed QR Box
  pdf.setDrawColor(229, 229, 223);
  pdf.setLineWidth(0.8);
  pdf.roundedRect(45, 96, 120, 134, 6, 6, 'S');
  pdf.addImage(dataUrl, 'PNG', 55, 104, 100, 100);

  // CTA Band inside Frame in Architectural Emerald Teal
  pdf.setFillColor(15, 118, 110);
  pdf.roundedRect(60, 210, 90, 13, 3, 3, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text(qr.ctaText || 'SCAN TO VIEW', 105, 218.5, { align: 'center' });

  // Footer details
  pdf.setTextColor(75, 85, 99);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text('Point your smartphone camera at the code above — no app required.', 105, 250, { align: 'center' });
  pdf.setFontSize(9);
  pdf.setTextColor(100, 116, 139);
  pdf.text(publicUrl, 105, 260, { align: 'center', maxWidth: 180 });
  if (qr.website || qr.contactPhone) {
    pdf.text([qr.contactPhone, qr.website].filter(Boolean).join('  |  '), 105, 272, { align: 'center' });
  }
  pdf.setFontSize(8);
  pdf.setTextColor(148, 163, 184);
  pdf.text('Permanent Dynamic QR powered by QRIFY PRO', 105, 286, { align: 'center' });

  pdf.save(`${qr.publicId}-printable-poster.pdf`);
}
