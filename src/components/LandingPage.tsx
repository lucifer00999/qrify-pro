import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  ChevronDown,
  ExternalLink,
  FileText,
  History,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  BarChart3,
  Check,
  Menu,
  X,
  Globe,
} from 'lucide-react';
import { PLAN_DEFINITIONS, type PlanTier, type UserProfile } from '../types.ts';
import { Hero3DStandee } from './Hero3DStandee.tsx';
import { Tilt3DCard } from './Tilt3DCard.tsx';
import { buildPermanentPublicUrl, resolvePublicOrigin } from '../utils/qrLogic.ts';
import { fetchRuntimeConfig } from '../services/dataService.ts';

interface LandingPageProps {
  currentUser: UserProfile | null;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onGoToDashboard: () => void;
  onOpenPublicSample: (publicId: string) => void;
}

const FAQ_ITEMS = [
  {
    q: 'Does my printed QR code really stay identical when I upload a new PDF?',
    a: 'Yes. Every QR code encodes only your permanent QRIFY PRO destination link (/p/your-unique-id), never a direct file storage link. When you replace a PDF or catalogue image, the database updates which document version that link serves—so printed menus, standees, and packaging work forever.',
  },
  {
    q: 'Why does phone scanning work directly without sign-in prompts?',
    a: 'QRIFY PRO automatically resolves your public production domain (such as your Vercel domain or custom brand domain) when encoding QR codes, avoiding private preview or localhost links. Customers scan with any iOS or Android camera and read immediately with zero login or app install.',
  },
  {
    q: 'Can I restore an older menu or price list if I publish a change by mistake?',
    a: 'Yes. Every document replacement is stored in your QR code’s immutable version history with timestamps and change notes. You can preview prior versions and restore any previous edition in one click.',
  },
  {
    q: 'What happens if I pause or delete a QR code?',
    a: 'Deactivating or deleting a QR code immediately disables its public destination and displays a clean unavailable screen so outdated pricing or discontinued documents are never left exposed.',
  },
  {
    q: 'How is scan analytics privacy handled?',
    a: 'QRIFY PRO tracks total scans, estimated unique visitors, device categories, browsers, and operating systems using anonymized daily session hashes and bot filtering—without storing raw personal IP addresses.',
  },
];

export function LandingPage({
  currentUser,
  onOpenAuth,
  onGoToDashboard,
  onOpenPublicSample,
}: LandingPageProps) {
  const [previewVersion, setPreviewVersion] = useState<'v1' | 'v2'>('v1');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [serverPublicUrl, setServerPublicUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    fetchRuntimeConfig()
      .then((cfg) => {
        if (active && cfg.publicAppUrl) setServerPublicUrl(cfg.publicAppUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const browserOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const originDiag = resolvePublicOrigin({
    customDomain: currentUser?.publicBaseUrl,
    envPublicUrl: import.meta.env.VITE_PUBLIC_APP_URL as string | undefined,
    serverPublicUrl,
    browserOrigin,
    preferSharedOverDev: true,
  });
  const samplePublicUrl = buildPermanentPublicUrl(originDiag.origin, 'arboretum-menu-live');

  return (
    <div className="min-h-screen bg-[#F7F5FB] text-[#211B35]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="landing-nav-header sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="/"
            className="font-display text-lg font-extrabold tracking-tight text-[#211B35] whitespace-nowrap shrink-0 flex items-center gap-2.5"
          >
            <span className="w-7 h-7 rounded-lg bg-[#211B35] text-[#C8BAFF] flex items-center justify-center shrink-0">
              <QrCode className="w-4 h-4" />
            </span>
            <span>QRIFY PRO</span>
          </a>

          {/* Zone 2: Concise single-line nav links */}
          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#625C72]"
            aria-label="Main navigation"
          >
            <a href="#how-it-works" className="hover:text-[#211B35] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#features" className="hover:text-[#211B35] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#industries" className="hover:text-[#211B35] transition-colors whitespace-nowrap shrink-0">
              Industries
            </a>
            <a href="#pricing" className="hover:text-[#211B35] transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            {!currentUser && (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="hover:text-[#211B35] transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </nav>

          {/* Zone 3: Single High-Intent Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={currentUser ? onGoToDashboard : () => onOpenAuth('register')}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {currentUser ? 'Open Dashboard' : 'Create Free QR'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden p-2 text-[#211B35] hover:bg-[#F0EDF7] rounded-lg"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#E7E2F0] bg-white px-6 py-4 space-y-3">
            <a
              href="#how-it-works"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-sm font-medium text-[#211B35] py-1"
            >
              How It Works
            </a>
            <a
              href="#features"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-sm font-medium text-[#211B35] py-1"
            >
              Features
            </a>
            <a
              href="#industries"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-sm font-medium text-[#211B35] py-1"
            >
              Industries
            </a>
            <a
              href="#pricing"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-sm font-medium text-[#211B35] py-1"
            >
              Pricing
            </a>
            <div className="pt-2 border-t border-[#E7E2F0] flex items-center gap-3">
              {!currentUser && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth('login');
                  }}
                  className="flex-1 py-2.5 text-sm font-semibold text-[#211B35] border border-[#D8D2E5] rounded-lg"
                >
                  Sign In
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (currentUser) onGoToDashboard();
                  else onOpenAuth('register');
                }}
                className="flex-1 py-2.5 text-sm font-semibold text-white bg-[#7657F6] rounded-lg"
              >
                {currentUser ? 'Dashboard' : 'Create Free QR'}
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Architectural Hero Section with Live Three.js 3D Permanent QR Standee */}
      <section className="landing-hero-section max-w-[1440px] mx-auto px-6 pt-14 pb-20 lg:pt-20 lg:pb-28">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6 flex flex-col justify-center"
          >
            <p className="text-xs font-mono uppercase tracking-[0.12em] text-[#7657F6] font-semibold mb-4">
              Permanent Digital Publishing · Zero Reprinting · Direct Phone Scan
            </p>
            <h1 className="font-display text-[clamp(2.65rem,4.7vw,4rem)] font-extrabold tracking-tight text-[#211B35] leading-[1.04] [text-wrap:balance]">
              One QR Code. Unlimited Updates.
            </h1>
            <p className="mt-6 text-base sm:text-lg text-[#625C72] leading-relaxed max-w-xl">
              Publish your restaurant menu, product catalogue, hotel directory, or price list behind a
              permanent QR code. Whenever prices or seasonal editions change, upload the new file and
              every printed code updates live in seconds.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={currentUser ? onGoToDashboard : () => onOpenAuth('register')}
                className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-2xl transition-colors whitespace-nowrap shadow-[0_12px_28px_-14px_rgba(118,87,246,0.75)]"
              >
                {currentUser ? 'Go to Dashboard' : 'Create Your Free QR Code'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenPublicSample('arboretum-menu-live')}
                className="inline-flex items-center gap-2 px-5 py-3.5 text-sm font-semibold text-[#211B35] bg-white border border-[#D8D2E5] hover:border-[#211B35]/40 hover:bg-[#FEFCFF] rounded-xl transition-colors whitespace-nowrap"
              >
                Open Live Sample Menu
                <ExternalLink className="w-4 h-4 text-[#7657F6]" />
              </button>
            </div>

            <div className="mt-10 pt-8 border-t border-[#E7E2F0] grid grid-cols-3 gap-6 max-w-lg">
              <div>
                <p className="font-mono text-2xl font-bold text-[#211B35] tabular-nums">100%</p>
                <p className="text-xs text-[#625C72] mt-1">Static QR matrix across file updates</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-bold text-[#7657F6] tabular-nums">0</p>
                <p className="text-xs text-[#625C72] mt-1">Apps or logins needed for scanners</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-bold text-[#D97706] tabular-nums">&lt;2s</p>
                <p className="text-xs text-[#625C72] mt-1">Live version swap across all tables</p>
              </div>
            </div>
          </motion.div>

          {/* Right Column: Interactive Three.js PBR 3D Permanent QR Standee + Live Flip Deck */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6 flex flex-col bg-white border border-[#E7E2F0] rounded-[28px] overflow-hidden shadow-[0_26px_70px_-28px_rgba(33,27,53,0.24)]"
          >
            {/* Interactive 3D WebGL Stage (Clean Obsidian Pine Studio, zero backdrop-filter over canvas) */}
            <div className="relative h-[340px] sm:h-[380px] bg-gradient-to-b from-[#211B35] via-[#2E264D] to-[#211B35]">
              <Hero3DStandee qrUrl={samplePublicUrl} version={previewVersion} />
              <div className="pointer-events-none absolute top-4 left-5 right-5 flex items-center justify-between text-[11px] font-mono text-slate-300">
                <span>INTERACTIVE 3D STANDEE · MOVE CURSOR TO TILT</span>
                <span className="text-[#C8BAFF]">
                  {previewVersion === 'v1' ? 'LIVE: V1 SPRING' : 'LIVE: V2 AUTUMN'}
                </span>
              </div>
            </div>

            {/* Interactive Live Version Swap Control Deck */}
            <div className="p-5 sm:p-6 bg-white border-t border-[#E7E2F0] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#211B35]">
                    Live Permanent QR Proof
                  </h2>
                  <p className="text-xs text-[#625C72]">
                    Toggle menu editions — watch the floating 3D document swap while the QR standee stays locked.
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#F3F0F8] border border-[#E7E2F0] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPreviewVersion('v1')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      previewVersion === 'v1'
                        ? 'bg-[#211B35] text-white'
                        : 'text-[#625C72] hover:text-[#211B35]'
                    }`}
                  >
                    Menu v1 (Spring)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewVersion('v2')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      previewVersion === 'v2'
                        ? 'bg-[#7657F6] text-white'
                        : 'text-[#625C72] hover:text-[#211B35]'
                    }`}
                  >
                    Menu v2 (Autumn)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#F0EDF7] text-xs">
                <div className="flex items-center justify-between sm:block">
                  <span className="text-[#7D768D]">Oat Milk Flat White</span>
                  <p className="font-mono font-bold tabular-nums text-[#211B35] sm:mt-0.5">
                    {previewVersion === 'v1' ? '$4.80' : '$5.10'}
                  </p>
                </div>
                <div className="flex items-center justify-between sm:block">
                  <span className="text-[#7D768D] truncate block">
                    {previewVersion === 'v1' ? 'Avocado Sourdough' : 'Truffle Tartine'}
                  </span>
                  <p className="font-mono font-bold tabular-nums text-[#211B35] sm:mt-0.5">
                    {previewVersion === 'v1' ? '$14.50' : '$16.20'}
                  </p>
                </div>
                <div className="flex items-center justify-between sm:block">
                  <span className="text-[#7D768D]">Permanent Link</span>
                  <p className="font-mono font-semibold text-[#7657F6] truncate sm:mt-0.5">
                    /p/arboretum-menu-live
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-[#F0EDF7] flex items-center justify-between gap-2 text-[11px] text-[#7D768D]">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Globe className="w-3.5 h-3.5 text-[#7657F6] shrink-0" />
                  <span className="truncate font-mono">{originDiag.origin}/p/arboretum-menu-live</span>
                </span>
                <span className="font-mono text-[#211B35] font-semibold shrink-0">QR checksum: identical</span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="bg-white border-y border-[#E7E2F0] py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-14">
            <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#7657F6] font-semibold mb-2">
              Architecture
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#211B35] [text-wrap:balance]">
              How Permanent QR Publishing Works
            </h2>
            <p className="mt-3 text-base text-[#625C72]">
              Decouple your printed materials from individual file URLs so your team updates menus, catalogues, and brochures in seconds.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                step: '01',
                tag: 'Upload & Publish',
                title: 'Generate a permanent link',
                body: 'Upload a PDF, JPG, PNG, or WEBP catalogue. QRIFY PRO assigns a permanent public link like /p/menu-k7x9m2 and encodes only that link inside your QR code.',
              },
              {
                step: '02',
                tag: 'Print & Distribute',
                title: 'Export print-ready assets',
                body: 'Customize brand colors, error correction, CTA frames, and center logos. Download high-resolution PNG, crisp vector SVG, PDF, or a branded A4 printable poster.',
              },
              {
                step: '03',
                tag: 'Replace Anytime',
                title: 'Update content without reprinting',
                body: 'Upload a revised PDF next week or next year. The database increments your document version atomically while every printed QR code displays the new document instantaneously.',
              },
            ].map((item, idx) => (
              <motion.div
                key={item.step}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.4, delay: idx * 0.08 }}
                className="group"
              >
                <Tilt3DCard
                  maxTilt={5}
                  className="bg-[#F7F5FB] border border-[#E7E2F0] rounded-2xl p-7 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-[#7657F6] uppercase tracking-wider">
                        {item.tag}
                      </span>
                      <span className="font-mono text-2xl font-bold text-[#D97706]/80 tabular-nums">
                        {item.step}
                      </span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-[#211B35]">{item.title}</h3>
                    <p className="text-sm text-[#625C72] leading-relaxed">{item.body}</p>
                  </div>
                </Tilt3DCard>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Asymmetric Bento Features with 3D Tilt */}
      <section id="features" className="max-w-7xl mx-auto px-6 py-20">
        <div className="max-w-2xl mb-12">
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#7657F6] font-semibold mb-2">
            Engineered Reliability
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#211B35] [text-wrap:balance]">
            Built for Operations That Update Frequently
          </h2>
          <p className="mt-3 text-base text-[#625C72]">
            Every workflow—from magic-byte file verification to instant version rollback—is engineered for production reliability.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          <div className="md:col-span-7 group">
            <Tilt3DCard className="bg-white border border-[#E7E2F0] rounded-2xl p-8 flex flex-col justify-between">
              <div>
                <RefreshCw className="w-6 h-6 text-[#7657F6] mb-4" />
                <h3 className="font-display text-xl font-bold text-[#211B35]">
                  Zero-Downtime Document Replacement
                </h3>
                <p className="mt-2 text-sm text-[#625C72] leading-relaxed max-w-xl">
                  Replace a PDF or image in two clicks. If an upload fails validation, your live public document remains untouched—customers never see a broken link or half-uploaded catalogue.
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-[#F0EDF7] flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#7D768D]">
                <span>PDF, JPG, PNG, WEBP</span>
                <span aria-hidden="true">·</span>
                <span>Atomic Version Increment</span>
                <span aria-hidden="true">·</span>
                <span>Instant Cache Refresh</span>
              </div>
            </Tilt3DCard>
          </div>

          <div className="md:col-span-5 group">
            <Tilt3DCard className="bg-[#211B35] text-white border border-[#423764] rounded-2xl p-8 flex flex-col justify-between">
              <div>
                <History className="w-6 h-6 text-[#C8BAFF] mb-4" />
                <h3 className="font-display text-xl font-bold">Immutable Version History</h3>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                  Keep a complete timeline of every menu, brochure, and rate card you have published. Compare sizes and dates or restore any earlier release in one click.
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-white/10 font-mono text-xs text-[#F59E0B]">
                v3 (Live) ← v2 ← v1 · One-click restore
              </div>
            </Tilt3DCard>
          </div>

          <div className="md:col-span-5 group">
            <Tilt3DCard className="bg-white border border-[#E7E2F0] rounded-2xl p-8">
              <Smartphone className="w-6 h-6 text-[#7657F6] mb-4" />
              <h3 className="font-display text-xl font-bold text-[#211B35]">
                Mobile-First Viewer Experience
              </h3>
              <p className="mt-2 text-sm text-[#625C72] leading-relaxed">
                Customers scan and read immediately with pinch/button zoom, fullscreen mode, business contact links, and owner-controlled PDF download permissions.
              </p>
            </Tilt3DCard>
          </div>

          <div className="md:col-span-7 group">
            <Tilt3DCard className="bg-white border border-[#E7E2F0] rounded-2xl p-8">
              <BarChart3 className="w-6 h-6 text-[#7657F6] mb-4" />
              <h3 className="font-display text-xl font-bold text-[#211B35]">
                Privacy-Conscious Scan Analytics
              </h3>
              <p className="mt-2 text-sm text-[#625C72] leading-relaxed">
                Track daily, weekly, and monthly scans, estimated unique visitors, device types, operating systems, browsers, and top-performing QR codes—with bot filtering and zero raw IP collection.
              </p>
            </Tilt3DCard>
          </div>
        </div>
      </section>

      {/* Industry Use Cases */}
      <section id="industries" className="bg-white border-y border-[#E7E2F0] py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-12">
            <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#7657F6] font-semibold mb-2">
              Commercial Deployments
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#211B35] [text-wrap:balance]">
              Designed Across Commercial Industries
            </h2>
            <p className="mt-3 text-base text-[#625C72]">
              One platform powering dining tables, hotel reception desks, retail showrooms, fitness centers, and enterprise product documentation.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                img: '/src/assets/images/demo_menu_cover_1795243520254.jpg',
                alt: 'Artisanal coffee and pastry table setting for restaurant digital menus',
                category: 'Restaurant & Cafe',
                title: 'Seasonal & Daily Menus',
                desc: 'Swap breakfast, lunch, happy-hour, and seasonal tasting menus without replacing acrylic table stands.',
              },
              {
                img: '/src/assets/images/industry_hospitality_1795243521609.jpg',
                alt: 'Boutique hotel lobby desk with sleek QR guest directory plaque',
                category: 'Hotel & Resort · Salon & Spa',
                title: 'In-Room Directories & Service Guides',
                desc: 'Keep room service hours, spa treatment rate cards, and local concierge maps current across every suite.',
              },
              {
                img: '/src/assets/images/industry_retail_showroom_1795243521036.jpg',
                alt: 'Minimalist electronics showroom display pedestal with product specification standee',
                category: 'Retail · Electronics · Manufacturing',
                title: 'Product Catalogues & Spec Sheets',
                desc: 'Attach permanent QR codes to showroom displays and packaging for always-current manuals, warranties, and price sheets.',
              },
            ].map((item) => (
              <div key={item.title} className="group">
                <Tilt3DCard
                  maxTilt={5}
                  className="border border-[#E7E2F0] rounded-2xl overflow-hidden bg-[#F7F5FB] flex flex-col"
                >
                  <div className="aspect-[4/3] bg-[#F0EDF7] overflow-hidden">
                    <img
                      src={item.img}
                      alt={item.alt}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    />
                  </div>
                  <div className="p-6 flex-1">
                    <p className="text-xs font-medium text-[#7657F6]">{item.category}</p>
                    <h3 className="font-display text-lg font-bold text-[#211B35] mt-1">{item.title}</h3>
                    <p className="text-sm text-[#625C72] mt-2 leading-relaxed">{item.desc}</p>
                  </div>
                </Tilt3DCard>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security & Reliability */}
      <section className="max-w-7xl mx-auto px-6 py-20">
        <div className="bg-[#211B35] text-white rounded-2xl p-8 sm:p-12 border border-[#3A3158] grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#C8BAFF] mb-3">
              Security &amp; Vercel Cloud Architecture
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight [text-wrap:balance]">
              Enterprise-Grade Isolation From Upload to Public Scan
            </h2>
            <p className="mt-4 text-sm text-slate-300 leading-relaxed">
              Every organization operates inside strict account isolation with verified file signatures, non-sequential public identifiers, and edge-ready Vercel serverless delivery.
            </p>
          </div>
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="border border-white/10 rounded-xl p-5 bg-[#2E264D]">
              <ShieldCheck className="w-5 h-5 text-[#C8BAFF] mb-2.5" />
              <h3 className="text-sm font-bold">Magic-Byte File Validation</h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Uploads are inspected by MIME type, extension, binary header signature, and size bounds before storage.
              </p>
            </div>
            <div className="border border-white/10 rounded-xl p-5 bg-[#2E264D]">
              <Lock className="w-5 h-5 text-[#C8BAFF] mb-2.5" />
              <h3 className="text-sm font-bold">Strict Tenant Isolation</h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Database security rules and server checks guarantee businesses can only read and modify their own QR assets.
              </p>
            </div>
            <div className="border border-white/10 rounded-xl p-5 bg-[#2E264D]">
              <FileText className="w-5 h-5 text-[#F59E0B] mb-2.5" />
              <h3 className="text-sm font-bold">Instant Deactivation</h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Pausing or deleting a QR code shuts off its public destination immediately so stale offers never leak.
              </p>
            </div>
            <div className="border border-white/10 rounded-xl p-5 bg-[#2E264D]">
              <QrCode className="w-5 h-5 text-[#F59E0B] mb-2.5" />
              <h3 className="text-sm font-bold">Custom Public QR Domain</h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Encode your deployed Vercel or custom brand domain directly inside every QR code for frictionless phone scanning.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Plans */}
      <section id="pricing" className="bg-white border-y border-[#E7E2F0] py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-12">
            <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#7657F6] font-semibold mb-2">
              Pricing
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#211B35] [text-wrap:balance]">
              Transparent Plans Built to Scale With Your Locations
            </h2>
            <p className="mt-3 text-base text-[#625C72]">
              Start free with 2 permanent QR codes. Upgrade anytime via verified Razorpay billing as your business grows.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {(['free', 'pro', 'business'] as PlanTier[]).map((tier) => {
              const plan = PLAN_DEFINITIONS[tier];
              const featured = tier === 'pro';
              return (
                <div key={tier} className="group">
                  <Tilt3DCard
                    maxTilt={4}
                    className={`rounded-2xl p-7 flex flex-col justify-between border ${
                      featured
                        ? 'bg-[#211B35] text-white border-[#211B35]'
                        : 'bg-[#F7F5FB] text-[#211B35] border-[#E7E2F0]'
                    }`}
                  >
                    <div>
                      <p className={`text-xs font-medium ${featured ? 'text-[#C8BAFF]' : 'text-[#7D768D]'}`}>
                        {plan.audience}
                      </p>
                      <h3 className="font-display text-2xl font-bold mt-1">{plan.name}</h3>
                      <div className="mt-5 flex items-baseline gap-1.5">
                        <span className="font-mono text-3xl font-bold tabular-nums">
                          {plan.monthlyPriceInr === 0 ? '₹0' : `₹${plan.monthlyPriceInr.toLocaleString('en-IN')}`}
                        </span>
                        <span className={`text-xs ${featured ? 'text-slate-300' : 'text-[#7D768D]'}`}>
                          / month {plan.monthlyPriceUsd > 0 ? `(≈ $${plan.monthlyPriceUsd})` : 'forever'}
                        </span>
                      </div>

                      <div className={`mt-5 pt-5 border-t ${featured ? 'border-white/10' : 'border-[#E7E2F0]'} space-y-3`}>
                        {plan.features.map((feat) => (
                          <div key={feat} className="flex items-start gap-2.5 text-sm">
                            <Check className={`w-4 h-4 shrink-0 mt-0.5 ${featured ? 'text-[#C8BAFF]' : 'text-[#7657F6]'}`} />
                            <span className={featured ? 'text-slate-200' : 'text-[#4A435B]'}>{feat}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={currentUser ? onGoToDashboard : () => onOpenAuth('register')}
                      className={`mt-8 w-full py-2.5 px-4 text-sm font-semibold rounded-lg transition-colors ${
                        featured
                          ? 'bg-[#7657F6] hover:bg-[#6045D4] text-white'
                          : 'bg-white border border-[#D8D2E5] hover:bg-[#F0EDF7] text-[#211B35]'
                      }`}
                    >
                      {tier === 'free' ? 'Start Free' : `Choose ${plan.name}`}
                    </button>
                  </Tilt3DCard>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="max-w-4xl mx-auto px-6 py-20">
        <h2 className="font-display text-3xl font-bold tracking-tight text-[#211B35] mb-8">
          Frequently Asked Questions
        </h2>
        <div className="divide-y divide-[#E7E2F0] border border-[#E7E2F0] bg-white rounded-2xl px-6">
          {FAQ_ITEMS.map((item, idx) => {
            const expanded = openFaq === idx;
            return (
              <div key={item.q} className="py-5">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenFaq(expanded ? null : idx)}
                  className="w-full flex items-center justify-between gap-4 text-left"
                >
                  <span className="text-base font-semibold text-[#211B35]">{item.q}</span>
                  <ChevronDown
                    className={`w-5 h-5 text-[#7D768D] shrink-0 transition-transform ${
                      expanded ? 'rotate-180 text-[#7657F6]' : ''
                    }`}
                  />
                </button>
                {expanded && (
                  <p className="mt-3 text-sm text-[#625C72] leading-relaxed pr-8">{item.a}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-[#E7E2F0] py-12">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <div className="font-display text-base font-extrabold text-[#211B35] flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#7657F6]" />
              <span>QRIFY PRO</span>
            </div>
            <p className="text-xs text-[#7D768D] mt-1.5">
              Smart Digital Catalogue &amp; Permanent QR Code SaaS Platform.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#625C72]">
            <a href="#how-it-works" className="hover:text-[#211B35]">How It Works</a>
            <a href="#features" className="hover:text-[#211B35]">Features</a>
            <a href="#pricing" className="hover:text-[#211B35]">Pricing</a>
            <button
              type="button"
              onClick={() => onOpenPublicSample('arboretum-menu-live')}
              className="hover:text-[#211B35]"
            >
              Live Sample QR
            </button>
            <button
              type="button"
              onClick={currentUser ? onGoToDashboard : () => onOpenAuth('login')}
              className="hover:text-[#211B35]"
            >
              {currentUser ? 'Dashboard' : 'Sign In'}
            </button>
          </div>
          <p className="text-xs text-[#A29BB3]">© {new Date().getFullYear()} QRIFY PRO</p>
        </div>
      </footer>
    </div>
  );
}
