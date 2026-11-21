export type PlanTier = 'free' | 'pro' | 'business';
export type UserRole = 'user' | 'admin';
export type AccountStatus = 'active' | 'suspended';
export type QrStatus = 'active' | 'inactive' | 'deleted';
export type AllowedFileMime = 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
export type QrErrorCorrection = 'L' | 'M' | 'Q' | 'H';
export type QrFrameStyle = 'none' | 'minimal' | 'card' | 'dark';

export const BUSINESS_CATEGORIES = [
  'Restaurant & Cafe',
  'Gym & Fitness',
  'Hotel & Resort',
  'Retail Store',
  'Electronics',
  'Travel Agency',
  'Salon & Spa',
  'Education',
  'Real Estate',
  'Corporate Business',
  'Other',
] as const;

export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number];

export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  businessName: string;
  phone: string;
  category: string;
  logoUrl: string;
  address: string;
  website: string;
  publicBaseUrl?: string;
  instagram: string;
  facebook: string;
  linkedin: string;
  plan: PlanTier;
  role: UserRole;
  status: AccountStatus;
  emailVerified: boolean;
  authProvider: 'firebase' | 'password';
  createdAt: string;
  updatedAt: string;
}

export interface QrCodeRecord {
  publicId: string;
  userId: string;
  title: string;
  businessName: string;
  description: string;
  category: string;
  businessLogoUrl: string;
  coverImageUrl: string;
  currentFileUrl: string;
  currentFileName: string;
  currentFileType: AllowedFileMime;
  currentFileSize: number;
  currentVersion: number;
  allowDownload: boolean;
  contactEmail: string;
  contactPhone: string;
  website: string;
  instagram: string;
  fgColor: string;
  bgColor: string;
  qrSize: number;
  ecLevel: QrErrorCorrection;
  frameStyle: QrFrameStyle;
  ctaText: string;
  showLogoInQr: boolean;
  status: QrStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ContentVersionRecord {
  versionId: string;
  qrId: string;
  userId: string;
  versionNumber: number;
  fileUrl: string;
  fileName: string;
  fileType: AllowedFileMime;
  fileSize: number;
  changeNotes: string;
  createdAt: string;
}

export interface ScanEventRecord {
  eventId: string;
  qrId: string;
  ownerId: string;
  visitorHash: string;
  deviceType: 'Mobile' | 'Tablet' | 'Desktop';
  browser: string;
  os: string;
  region: string;
  dateKey: string;
  scannedAt: string;
}

export interface ActivityLogRecord {
  logId: string;
  userId: string;
  action: string;
  targetType: 'qr_code' | 'document' | 'profile' | 'subscription' | 'admin';
  targetId: string;
  targetTitle: string;
  details: string;
  createdAt: string;
}

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  audience: string;
  monthlyPriceInr: number;
  monthlyPriceUsd: number;
  activeQrLimit: number;
  maxFileSizeMb: number;
  versionHistory: boolean;
  printablePoster: boolean;
  customBranding: boolean;
  prioritySupport: boolean;
  features: string[];
}

export const PLAN_DEFINITIONS: Record<PlanTier, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Free',
    audience: 'For single-location starters',
    monthlyPriceInr: 0,
    monthlyPriceUsd: 0,
    activeQrLimit: 2,
    maxFileSizeMb: 51,
    versionHistory: false,
    printablePoster: false,
    customBranding: false,
    prioritySupport: false,
    features: [
      'Up to 2 active permanent QR codes',
      'Unlimited content replacements',
      'Standard scan count analytics',
      'PDF, JPG, PNG, and WEBP uploads (51 MB)',
      'PNG & SVG QR code downloads',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    audience: 'For growing restaurants, gyms & clinics',
    monthlyPriceInr: 1499,
    monthlyPriceUsd: 19,
    activeQrLimit: 25,
    maxFileSizeMb: 51,
    versionHistory: true,
    printablePoster: true,
    customBranding: true,
    prioritySupport: false,
    features: [
      'Up to 25 active permanent QR codes',
      'Full document version history & rollback',
      'Device, browser, OS & date-range analytics',
      'Printable branded QR table posters (PDF)',
      'Custom QR colors, frames & center logos',
    ],
  },
  business: {
    id: 'business',
    name: 'Business',
    audience: 'For multi-branch chains & enterprises',
    monthlyPriceInr: 4999,
    monthlyPriceUsd: 59,
    activeQrLimit: 100,
    maxFileSizeMb: 51,
    versionHistory: true,
    printablePoster: true,
    customBranding: true,
    prioritySupport: true,
    features: [
      'Up to 100 active permanent QR codes',
      'Multi-location catalogue governance',
      'Priority onboarding & dedicated support',
      'Advanced branding & custom CTA frames',
      'Complete audit logs & version comparison',
    ],
  },
};

export interface AnalyticsSummary {
  totalScans: number;
  uniqueVisitors: number;
  scansToday: number;
  scansLast7Days: number;
  scansLast30Days: number;
  dailySeries: { date: string; scans: number; unique: number }[];
  deviceBreakdown: { name: string; value: number }[];
  browserBreakdown: { name: string; value: number }[];
  osBreakdown: { name: string; value: number }[];
  topQrCodes: { publicId: string; title: string; category: string; scans: number; unique: number }[];
}

export interface BillingConfigStatus {
  provider: 'razorpay';
  configured: boolean;
  keyId: string | null;
  message: string;
}
