import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_UPLOAD_BYTES,
  aggregateScanAnalytics,
  analyzeQrOrigin,
  applyContentReplacement,
  buildPermanentPublicUrl,
  canCreateActiveQr,
  generatePermanentPublicId,
  isLikelyBotUserAgent,
  isSafeExternalUrl,
  isValidPublicId,
  normalizeBaseUrl,
  parseClientAgent,
  resolvePublicOrigin,
  validateFileMetadata,
  verifyFileMagicBytes,
} from './qrLogic';
import type { QrCodeRecord, ScanEventRecord } from '../types';

const sampleQr: QrCodeRecord = {
  publicId: 'restaurant-9k4m2x7p1q',
  userId: 'user_abc123',
  title: 'Dinner Menu 2026',
  businessName: 'Arboretum Kitchen',
  description: 'Seasonal dishes and wine list',
  category: 'Restaurant & Cafe',
  businessLogoUrl: '',
  coverImageUrl: '',
  currentFileUrl: '/api/files/menu-v1.pdf',
  currentFileName: 'menu-v1.pdf',
  currentFileType: 'application/pdf',
  currentFileSize: 245000,
  currentVersion: 1,
  allowDownload: true,
  contactEmail: 'hello@arboretum.example',
  contactPhone: '+1 555-0192',
  website: 'https://arboretum.example',
  instagram: '@arboretumkitchen',
  fgColor: '#17152C',
  bgColor: '#FFFFFF',
  qrSize: 320,
  ecLevel: 'M',
  frameStyle: 'minimal',
  ctaText: 'Scan for Menu',
  showLogoInQr: false,
  status: 'active',
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
};

test('Permanent public ID generation produces valid, non-sequential IDs and stable URLs', () => {
  const id1 = generatePermanentPublicId('Restaurant & Cafe');
  const id2 = generatePermanentPublicId('Restaurant & Cafe');
  assert.equal(isValidPublicId(id1), true);
  assert.equal(isValidPublicId(id2), true);
  assert.notEqual(id1, id2);
  assert.equal(
    buildPermanentPublicUrl('https://qrify.example/', id1),
    `https://qrify.example/p/${id1}`
  );
  assert.equal(isValidPublicId('../etc/passwd'), false);
});

test('Content replacement preserves permanent publicId and public URL while incrementing version', () => {
  const originalUrl = buildPermanentPublicUrl('https://qrify.example', sampleQr.publicId);
  const { updatedQr, newVersion } = applyContentReplacement(
    sampleQr,
    {
      fileUrl: '/api/files/menu-v2.pdf',
      fileName: 'menu-v2.pdf',
      fileType: 'application/pdf',
      fileSize: 310000,
      changeNotes: 'Updated autumn pricing',
    },
    '2026-11-20T12:00:00.000Z'
  );

  assert.equal(updatedQr.publicId, sampleQr.publicId);
  assert.equal(buildPermanentPublicUrl('https://qrify.example', updatedQr.publicId), originalUrl);
  assert.equal(updatedQr.userId, sampleQr.userId);
  assert.equal(updatedQr.createdAt, sampleQr.createdAt);
  assert.equal(updatedQr.currentVersion, 2);
  assert.equal(updatedQr.currentFileUrl, '/api/files/menu-v2.pdf');
  assert.equal(newVersion.versionNumber, 2);
  assert.equal(newVersion.qrId, sampleQr.publicId);
});

test('Deleted QR code blocks further content replacement', () => {
  assert.throws(() => {
    applyContentReplacement(
      { ...sampleQr, status: 'deleted' },
      {
        fileUrl: '/api/files/menu-v3.pdf',
        fileName: 'menu-v3.pdf',
        fileType: 'application/pdf',
        fileSize: 1000,
      },
      '2026-11-20T12:00:00.000Z'
    );
  }, /deleted QR code/);
});

test('File metadata and magic-byte validation rejects unsafe uploads', () => {
  assert.equal(validateFileMetadata('menu.pdf', 'application/pdf', 1024).valid, true);
  assert.equal(validateFileMetadata('script.exe', 'application/octet-stream', 1024).valid, false);
  assert.equal(validateFileMetadata('../secret.pdf', 'application/pdf', 1024).valid, false);
  assert.equal(validateFileMetadata('51mb.pdf', 'application/pdf', MAX_UPLOAD_BYTES).valid, true);
  assert.equal(validateFileMetadata('oversized.pdf', 'application/pdf', MAX_UPLOAD_BYTES + 1).valid, false);

  const pdfHeader = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const fakePdf = new Uint8Array([0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74, 0x3e]);

  assert.equal(verifyFileMagicBytes(pdfHeader, 'application/pdf'), true);
  assert.equal(verifyFileMagicBytes(pngHeader, 'image/png'), true);
  assert.equal(verifyFileMagicBytes(fakePdf, 'application/pdf'), false);
});

test('Subscription plan limits enforce free, pro, and business quotas', () => {
  assert.equal(canCreateActiveQr('free', 0).allowed, true);
  assert.equal(canCreateActiveQr('free', 1).allowed, true);
  assert.equal(canCreateActiveQr('free', 2).allowed, false);
  assert.equal(canCreateActiveQr('pro', 24).allowed, true);
  assert.equal(canCreateActiveQr('pro', 25).allowed, false);
  assert.equal(canCreateActiveQr('business', 99).allowed, true);
  assert.equal(canCreateActiveQr('business', 100).allowed, false);
});

test('Analytics aggregation deduplicates visitors, parses agents, and filters bots', () => {
  assert.equal(isLikelyBotUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1)'), true);
  assert.equal(isLikelyBotUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1'), false);

  const parsed = parseClientAgent(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'
  );
  assert.equal(parsed.deviceType, 'Mobile');
  assert.equal(parsed.os, 'iOS');
  assert.equal(parsed.browser, 'Safari');

  const events: ScanEventRecord[] = [
    {
      eventId: 'e1',
      qrId: sampleQr.publicId,
      ownerId: sampleQr.userId,
      visitorHash: 'vis_aaaa1111',
      deviceType: 'Mobile',
      browser: 'Safari',
      os: 'iOS',
      region: 'IN-MH',
      dateKey: '2026-11-20',
      scannedAt: '2026-11-20T09:00:00.000Z',
    },
    {
      eventId: 'e2',
      qrId: sampleQr.publicId,
      ownerId: sampleQr.userId,
      visitorHash: 'vis_aaaa1111',
      deviceType: 'Mobile',
      browser: 'Safari',
      os: 'iOS',
      region: 'IN-MH',
      dateKey: '2026-11-20',
      scannedAt: '2026-11-20T10:00:00.000Z',
    },
    {
      eventId: 'e3',
      qrId: sampleQr.publicId,
      ownerId: sampleQr.userId,
      visitorHash: 'vis_bbbb2222',
      deviceType: 'Desktop',
      browser: 'Chrome',
      os: 'macOS',
      region: 'US-CA',
      dateKey: '2026-11-19',
      scannedAt: '2026-11-19T14:00:00.000Z',
    },
  ];

  const summary = aggregateScanAnalytics(
    events,
    [sampleQr],
    7,
    'all',
    new Date('2026-11-20T18:00:00.000Z')
  );
  assert.equal(summary.totalScans, 3);
  assert.equal(summary.uniqueVisitors, 2);
  assert.equal(summary.scansToday, 2);
  assert.equal(summary.topQrCodes[0]?.publicId, sampleQr.publicId);
  assert.equal(isSafeExternalUrl('https://example.com'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
});

test('Public QR origin resolution prevents Action Required dev preview links and honors Vercel domains', () => {
  assert.equal(normalizeBaseUrl('qrify-pro.vercel.app/'), 'https://qrify-pro.vercel.app');
  assert.equal(normalizeBaseUrl('javascript:alert(1)'), '');

  const devDiag = analyzeQrOrigin('https://ais-dev-abc123.asia-east1.run.app');
  assert.equal(devDiag.isPrivateDevPreview, true);
  assert.equal(devDiag.suggestedSharedOrigin, 'https://ais-pre-abc123.asia-east1.run.app');
  assert.ok(devDiag.warning && devDiag.warning.includes('Action Required'));

  const autoShared = resolvePublicOrigin({
    browserOrigin: 'https://ais-dev-abc123.asia-east1.run.app',
    preferSharedOverDev: true,
  });
  assert.equal(autoShared.origin, 'https://ais-pre-abc123.asia-east1.run.app');
  assert.equal(autoShared.isPrivateDevPreview, false);

  const customVercel = resolvePublicOrigin({
    customDomain: 'https://menus.mybrand.com/',
    browserOrigin: 'https://ais-dev-abc123.asia-east1.run.app',
    preferSharedOverDev: true,
  });
  assert.equal(customVercel.origin, 'https://menus.mybrand.com');
  assert.equal(customVercel.warning, null);

  const localDiag = analyzeQrOrigin('http://localhost:3000');
  assert.equal(localDiag.isLocalhost, true);
  assert.ok(localDiag.warning);
});
