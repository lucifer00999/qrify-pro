import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BUSINESS_CATEGORIES,
  PLAN_DEFINITIONS,
  type ActivityLogRecord,
  type AnalyticsSummary,
  type BillingConfigStatus,
  type PlanTier,
  type QrCodeRecord,
  type UserProfile,
} from '../types.ts';
import {
  fetchBillingStatus,
  fetchRuntimeConfig,
  fetchUserDashboardData,
  getActiveAuthToken,
  updateFirestoreProfile,
  updateQrDetailsOrStatus,
  uploadDocumentFile,
} from '../services/dataService.ts';
import {
  buildPermanentPublicUrl,
  canCreateActiveQr,
  formatBytes,
  normalizeBaseUrl,
  resolvePublicOrigin,
} from '../utils/qrLogic.ts';
import {
  downloadPrintablePosterPdf,
  downloadQrPdf,
  downloadQrPng,
  downloadQrSvg,
} from '../utils/qrExport.ts';
import { QrCodePreview } from './QrCodePreview.tsx';
import { CreateQrWizard } from './CreateQrWizard.tsx';
import {
  ConfirmDeleteModal,
  EditQrDetailsModal,
  ReplaceDocumentModal,
  VersionHistoryModal,
} from './QrManagementModals.tsx';
import { AnalyticsView } from './AnalyticsView.tsx';
import { AdminPanel } from './AdminPanel.tsx';

export type DashboardSection =
  | 'overview'
  | 'qrs'
  | 'create'
  | 'documents'
  | 'analytics'
  | 'profile'
  | 'settings'
  | 'billing'
  | 'help'
  | 'admin';

interface DashboardShellProps {
  profile: UserProfile;
  authToken: string;
  onProfileUpdated: (updated: UserProfile) => void;
  onLogout: () => void;
  onOpenPublic: (publicId: string) => void;
  onGoHome: () => void;
}

const EMPTY_ANALYTICS: AnalyticsSummary = {
  totalScans: 0,
  uniqueVisitors: 0,
  scansToday: 0,
  scansLast7Days: 0,
  scansLast30Days: 0,
  dailySeries: [],
  deviceBreakdown: [],
  browserBreakdown: [],
  osBreakdown: [],
  topQrCodes: [],
};

export function DashboardShell({
  profile,
  authToken,
  onProfileUpdated,
  onLogout,
  onOpenPublic,
  onGoHome,
}: DashboardShellProps) {
  const [section, setSection] = useState<DashboardSection>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [qrCodes, setQrCodes] = useState<QrCodeRecord[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary>(EMPTY_ANALYTICS);
  const [countsByQr, setCountsByQr] = useState<Record<string, number>>({});
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);
  const [rangeDays, setRangeDays] = useState(30);
  const [analyticsQrFilter, setAnalyticsQrFilter] = useState('all');

  // My QR Codes filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'created' | 'scans' | 'title'>('updated');

  // Active modals & menus
  const [replaceTarget, setReplaceTarget] = useState<QrCodeRecord | null>(null);
  const [historyTarget, setHistoryTarget] = useState<QrCodeRecord | null>(null);
  const [editTarget, setEditTarget] = useState<QrCodeRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<QrCodeRecord | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [openDownloadMenuId, setOpenDownloadMenuId] = useState<string | null>(null);

  // Profile editor state
  const [profileForm, setProfileForm] = useState<UserProfile>(profile);
  const [savingProfile, setSavingProfile] = useState(false);

  // Billing & runtime public domain state
  const [billingStatus, setBillingStatus] = useState<BillingConfigStatus | null>(null);
  const [billingMsg, setBillingMsg] = useState<string | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);
  const [serverPublicUrl, setServerPublicUrl] = useState<string>('');
  const [customDomainInput, setCustomDomainInput] = useState<string>(profile.publicBaseUrl || '');
  const [savingDomain, setSavingDomain] = useState(false);

  const browserOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const originDiag = useMemo(
    () =>
      resolvePublicOrigin({
        customDomain: profile.publicBaseUrl,
        envPublicUrl: import.meta.env.VITE_PUBLIC_APP_URL as string | undefined,
        serverPublicUrl,
        browserOrigin,
        preferSharedOverDev: true,
      }),
    [profile.publicBaseUrl, serverPublicUrl, browserOrigin]
  );
  const origin = originDiag.origin;

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3500);
  };

  useEffect(() => {
    setProfileForm(profile);
    setCustomDomainInput(profile.publicBaseUrl || '');
  }, [profile]);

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

  const refreshData = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const data = await fetchUserDashboardData(profile, token, rangeDays, analyticsQrFilter);
      setQrCodes(data.qrCodes);
      setAnalytics(data.analytics);
      setCountsByQr(data.countsByQr);
      setActivityLogs(data.activityLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshData();
  }, [profile.uid, rangeDays, analyticsQrFilter]);

  useEffect(() => {
    if (section === 'billing') {
      getActiveAuthToken(profile, authToken)
        .then((token) => fetchBillingStatus(token))
        .then((res) => setBillingStatus(res))
        .catch(() => {});
    }
  }, [section, profile, authToken]);

  const visibleQrs = useMemo(() => qrCodes.filter((q) => q.status !== 'deleted'), [qrCodes]);
  const activeQrs = useMemo(() => visibleQrs.filter((q) => q.status === 'active'), [visibleQrs]);
  const quota = canCreateActiveQr(profile.plan, activeQrs.length);

  const filteredQrs = useMemo(() => {
    return visibleQrs
      .filter((q) => {
        if (statusFilter !== 'all' && q.status !== statusFilter) return false;
        if (categoryFilter !== 'all' && q.category !== categoryFilter) return false;
        if (searchQuery.trim()) {
          const s = searchQuery.toLowerCase();
          return (
            q.title.toLowerCase().includes(s) ||
            q.businessName.toLowerCase().includes(s) ||
            q.publicId.toLowerCase().includes(s) ||
            q.currentFileName.toLowerCase().includes(s)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'scans') return (countsByQr[b.publicId] || 0) - (countsByQr[a.publicId] || 0);
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'created') return b.createdAt.localeCompare(a.createdAt);
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [visibleQrs, statusFilter, categoryFilter, searchQuery, sortBy, countsByQr]);

  const recentlyUpdatedCount = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return visibleQrs.filter((q) => Date.parse(q.updatedAt) >= sevenDaysAgo).length;
  }, [visibleQrs]);

  const handleToggleStatus = async (qr: QrCodeRecord) => {
    const nextStatus = qr.status === 'active' ? 'inactive' : 'active';
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const updated = await updateQrDetailsOrStatus(profile, token, qr, { status: nextStatus });
      setQrCodes((prev) => prev.map((item) => (item.publicId === qr.publicId ? updated : item)));
      showToast(
        nextStatus === 'active'
          ? `"${qr.title}" is now active at /p/${qr.publicId}.`
          : `"${qr.title}" paused — public link disabled.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const updated = await updateQrDetailsOrStatus(profile, token, deleteTarget, { status: 'deleted' });
      setQrCodes((prev) => prev.map((item) => (item.publicId === deleteTarget.publicId ? updated : item)));
      showToast(`"${deleteTarget.title}" deleted and its public URL deactivated.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setError(null);
    try {
      const token = await getActiveAuthToken(profile, authToken);
      if (profile.authProvider === 'password') {
        const res = await fetch('/api/me', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(profileForm),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not update profile.');
        onProfileUpdated(data.profile);
      } else {
        await updateFirestoreProfile(profile.uid, profileForm);
        onProfileUpdated({ ...profileForm, updatedAt: new Date().toISOString() });
      }
      showToast('Business profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePublicDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDomain(true);
    setError(null);
    const trimmed = customDomainInput.trim();
    const normalized = trimmed ? normalizeBaseUrl(trimmed) : '';
    if (trimmed && !normalized) {
      setError('Enter a valid https:// domain such as https://your-app.vercel.app.');
      setSavingDomain(false);
      return;
    }
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const nextPayload = { ...profile, publicBaseUrl: normalized };
      if (profile.authProvider === 'password') {
        const res = await fetch('/api/me', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ publicBaseUrl: normalized }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not update public QR domain.');
        onProfileUpdated(data.profile);
      } else {
        await updateFirestoreProfile(profile.uid, { publicBaseUrl: normalized });
        onProfileUpdated({ ...nextPayload, updatedAt: new Date().toISOString() });
      }
      showToast(
        normalized
          ? `Public QR domain set to ${normalized}. All QR codes now encode this URL.`
          : 'Public QR domain reset to automatic environment detection.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save public QR domain.');
    } finally {
      setSavingDomain(false);
    }
  };

  const handleProfileLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const uploaded = await uploadDocumentFile(file, token);
      setProfileForm((prev) => ({ ...prev, logoUrl: uploaded.fileUrl }));
      showToast('Logo uploaded. Click Save Profile to apply.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    }
  };

  const handleVerifyEmail = async () => {
    try {
      const token = await getActiveAuthToken(profile, authToken);
      if (profile.authProvider === 'password') {
        const res = await fetch('/api/auth/verify-email', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && data.profile) {
          onProfileUpdated(data.profile);
          showToast('Email address verified.');
        }
      }
    } catch {
      setError('Could not verify email right now.');
    }
  };

  const handleRequestUpgrade = async (plan: PlanTier) => {
    if (plan === 'free') return;
    setBillingBusy(true);
    setBillingMsg(null);
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const res = await fetch('/api/billing/create-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ plan }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBillingMsg(data.error || 'Payment gateway configuration required before activating paid plans.');
        return;
      }
      setBillingMsg(`Razorpay order ${data.orderId} initialized for ${PLAN_DEFINITIONS[plan].name} plan.`);
    } catch {
      setBillingMsg('Unable to initialize billing order.');
    } finally {
      setBillingBusy(false);
    }
  };

  const navItems: { id: DashboardSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'qrs', label: 'My QR Codes', icon: QrCode },
    { id: 'create', label: 'Create New', icon: Plus },
    { id: 'documents', label: 'My Documents', icon: FolderOpen },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'billing', label: 'Subscription & Billing', icon: CreditCard },
    { id: 'help', label: 'Help & Support', icon: HelpCircle },
    ...(profile.role === 'admin' ? [{ id: 'admin' as DashboardSection, label: 'Admin Panel', icon: Shield }] : []),
  ];

  const sectionTitleMap: Record<DashboardSection, string> = {
    overview: 'Overview',
    qrs: 'My QR Codes',
    create: 'Create Permanent QR Code',
    documents: 'My Documents',
    analytics: 'Scan Analytics',
    profile: 'Business Profile',
    settings: 'Account Settings',
    billing: 'Subscription & Billing',
    help: 'Help & Support',
    admin: 'Admin Panel',
  };

  return (
    <div className="dashboard-shell min-h-screen flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#211B35]/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Deep Navy SaaS Sidebar */}
      <aside
        className={`dashboard-sidebar fixed lg:sticky top-0 left-0 z-50 h-screen w-[276px] bg-[#211B35] text-white flex flex-col transition-transform duration-200 shrink-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
          <button
            type="button"
            onClick={onGoHome}
            className="font-display text-base font-extrabold tracking-tight flex items-center gap-2 text-white whitespace-nowrap"
          >
            <QrCode className="w-5 h-5 text-[#C8BAFF]" />
            <span>QRIFY PRO</span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1" aria-label="Dashboard navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#7657F6] text-white shadow-[0_10px_24px_-14px_rgba(118,87,246,0.9)]'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="text-xs">
            <div className="flex items-center justify-between text-slate-300 mb-1.5">
              <span>{PLAN_DEFINITIONS[profile.plan].name} Plan</span>
              <span className="font-mono tabular-nums">
                {activeQrs.length}/{quota.limit} QRs
              </span>
            </div>
            <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#C8BAFF]"
                style={{ width: `${Math.min(100, (activeQrs.length / quota.limit) * 100)}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Context Header */}
        <header className="dashboard-main-header sticky top-0 z-30 h-[76px] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold text-[#211B35] truncate">
                {sectionTitleMap[section]}
              </h1>
              <p className="text-xs text-slate-500 truncate hidden sm:block">
                {profile.businessName || profile.fullName} · {profile.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {section !== 'create' && (
              <button
                type="button"
                onClick={() => setSection('create')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Quick Create QR
              </button>
            )}
          </div>
        </header>

        <main className="dashboard-main flex-1 w-full mx-auto space-y-6">
          {toast && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{toast}</span>
              </div>
              <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center justify-between gap-3" role="alert">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
              <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* OVERVIEW SECTION */}
          {section === 'overview' && (
            <div className="space-y-6">
              {/* 6 Real Overview KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
                {[
                  { label: 'Total QR Codes', value: visibleQrs.length },
                  { label: 'Active QR Codes', value: activeQrs.length },
                  { label: 'Total Scans', value: analytics.totalScans },
                  { label: 'Unique Visitors', value: analytics.uniqueVisitors },
                  { label: 'Uploaded Docs', value: visibleQrs.reduce((sum, q) => sum + q.currentVersion, 0) },
                  { label: 'Updated (7d)', value: recentlyUpdatedCount },
                ].map((card) => (
                  <div key={card.label} className="bg-white border border-slate-200 rounded-xl p-5">
                    <p className="text-xs font-medium text-slate-500">{card.label}</p>
                    <p className="font-mono text-2xl font-bold text-[#211B35] tabular-nums mt-2">
                      {loading ? '—' : card.value.toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Scan Analytics Mini Chart */}
                <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-base font-bold text-[#211B35]">Scan Analytics (Last 30 Days)</h2>
                      <p className="text-xs text-slate-500">Live scan counts recorded across your permanent QR links</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection('analytics')}
                      className="text-xs font-semibold text-[#7657F6] hover:text-[#6045D4]"
                    >
                      Full Analytics →
                    </button>
                  </div>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={analytics.dailySeries} margin={{ top: 6, right: 12, left: -18, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E6E1ED" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#7D768D' }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#7D768D' }} />
                        <Tooltip />
                        <Area
                          type="monotone"
                          dataKey="scans"
                          name="Scans"
                          stroke="#7657F6"
                          fill="#7657F6"
                          fillOpacity={0.12}
                          strokeWidth={2}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Most Scanned Content */}
                <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
                  <h2 className="text-base font-bold text-[#211B35] mb-4">Most Scanned Content</h2>
                  {analytics.topQrCodes.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-center text-xs text-slate-500 py-8">
                      <BarChart3 className="w-7 h-7 text-slate-300 mb-2" />
                      <p>No scan events yet. Open any published QR destination to see real-time telemetry.</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {analytics.topQrCodes.slice(0, 5).map((item) => (
                        <div key={item.publicId} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#211B35] truncate">{item.title}</p>
                            <p className="text-xs text-slate-500 truncate">{item.category}</p>
                          </div>
                          <span className="font-mono text-sm font-bold tabular-nums text-[#7657F6] shrink-0">
                            {item.scans}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Recent QR Codes & Recent Activity */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-base font-bold text-[#211B35]">Recent QR Codes</h2>
                    <button
                      type="button"
                      onClick={() => setSection('qrs')}
                      className="text-xs font-semibold text-[#7657F6] hover:text-[#6045D4]"
                    >
                      Manage All →
                    </button>
                  </div>

                  {visibleQrs.length === 0 ? (
                    <div className="py-10 text-center space-y-3">
                      <QrCode className="w-10 h-10 text-slate-300 mx-auto" />
                      <p className="text-sm font-semibold text-[#211B35]">Publish your first permanent QR code</p>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto">
                        Upload a restaurant menu, brochure, or catalogue PDF to generate a permanent QR link you can update anytime.
                      </p>
                      <button
                        type="button"
                        onClick={() => setSection('create')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg"
                      >
                        <Plus className="w-4 h-4" />
                        Create First QR Code
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {visibleQrs.slice(0, 4).map((qr) => (
                        <div key={qr.publicId} className="py-3.5 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#211B35] truncate">{qr.title}</p>
                            <p className="text-xs text-slate-500 mt-0.5 truncate">
                              {qr.category} · v{qr.currentVersion} · {countsByQr[qr.publicId] || 0} scans ·{' '}
                              <span className={qr.status === 'active' ? 'text-[#16A34A] font-medium' : 'text-amber-600 font-medium'}>
                                {qr.status === 'active' ? 'Active' : 'Paused'}
                              </span>
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setReplaceTarget(qr)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-[#211B35] border border-slate-300 hover:bg-slate-50 rounded-lg"
                            >
                              Replace File
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenPublic(qr.publicId)}
                              aria-label={`Open public page for ${qr.title}`}
                              className="p-1.5 text-slate-500 hover:text-[#7657F6] rounded-lg"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
                  <div className="flex items-center gap-2 mb-4">
                    <Activity className="w-4 h-4 text-[#7657F6]" />
                    <h2 className="text-base font-bold text-[#211B35]">Recent Activity</h2>
                  </div>
                  {activityLogs.length === 0 ? (
                    <p className="text-xs text-slate-500 py-8 text-center">
                      Account events—uploads, replacements, and version restores—appear here automatically.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {activityLogs.slice(0, 6).map((log) => (
                        <div key={log.logId} className="py-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#211B35]">{log.action}</span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {new Date(log.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-slate-600 mt-0.5 truncate">{log.targetTitle}</p>
                          {log.details && <p className="text-slate-400 mt-0.5 truncate">{log.details}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* MY QR CODES SECTION */}
          {section === 'qrs' && (
            <div className="space-y-5">
              {/* Public Phone-Scan Domain Status Strip */}
              <div className="bg-white border border-[#E7E2F0] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Globe className="w-4 h-4 text-[#7657F6] shrink-0" />
                  <div className="min-w-0">
                    <span className="font-semibold text-[#211B35]">Active QR Scan Domain: </span>
                    <span className="font-mono text-[#7657F6]">{origin}</span>
                    {originDiag.warning && (
                      <p className="text-amber-700 mt-0.5">{originDiag.warning}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSection('settings')}
                  className="px-3 py-1.5 text-xs font-semibold text-[#211B35] border border-[#D8D2E5] hover:bg-[#F7F5FB] rounded-lg whitespace-nowrap shrink-0"
                >
                  Configure Vercel / Custom Domain
                </button>
              </div>

              {/* Search, Filter & Sort Toolbar */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    aria-label="Search QR codes"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by title, public ID, or filename..."
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7657F6]/25 focus:border-[#7657F6]"
                  />
                </div>

                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all">All Categories</option>
                  {BUSINESS_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active Only</option>
                  <option value="inactive">Paused Only</option>
                </select>

                <select
                  aria-label="Sort QR codes"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'updated' | 'created' | 'scans' | 'title')}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="updated">Recently Updated</option>
                  <option value="created">Newest Created</option>
                  <option value="scans">Most Scanned</option>
                  <option value="title">Title A–Z</option>
                </select>
              </div>

              {filteredQrs.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
                  <QrCode className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <h2 className="text-base font-bold text-[#211B35]">
                    {visibleQrs.length === 0 ? 'No QR codes published yet' : 'No matching QR codes found'}
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    {visibleQrs.length === 0
                      ? 'Create your first permanent QR code in under a minute.'
                      : 'Try clearing your search or status filters.'}
                  </p>
                  {visibleQrs.length === 0 && (
                    <button
                      type="button"
                      onClick={() => setSection('create')}
                      className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg"
                    >
                      <Plus className="w-4 h-4" />
                      Create Permanent QR Code
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                  {filteredQrs.map((qr) => {
                    const publicUrl = buildPermanentPublicUrl(origin, qr.publicId);
                    const scanCount = countsByQr[qr.publicId] || 0;
                    return (
                      <article
                        key={qr.publicId}
                        className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-5"
                        data-testid={`qr-card-${qr.publicId}`}
                      >
                        <div className="flex flex-col sm:flex-row gap-5 items-start">
                          <div className="shrink-0">
                            <QrCodePreview
                              url={publicUrl}
                              fgColor={qr.fgColor}
                              bgColor={qr.bgColor}
                              ecLevel={qr.ecLevel}
                              compact
                            />
                          </div>

                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="font-display text-base font-bold text-[#211B35] truncate">
                                {qr.title}
                              </h3>
                              <span
                                className={`text-xs font-semibold shrink-0 ${
                                  qr.status === 'active' ? 'text-[#16A34A]' : 'text-amber-600'
                                }`}
                              >
                                {qr.status === 'active' ? 'Active' : 'Paused'}
                              </span>
                            </div>

                            <p className="text-xs text-slate-500">
                              {qr.category} · v{qr.currentVersion} ·{' '}
                              <span className="font-mono tabular-nums text-[#211B35] font-semibold">
                                {scanCount} scans
                              </span>
                            </p>

                            <p className="text-xs text-slate-600 truncate">
                              File: <span className="font-medium text-[#211B35]">{qr.currentFileName}</span> (
                              {formatBytes(qr.currentFileSize)})
                            </p>

                            <div className="flex items-center gap-2 pt-1">
                              <span className="font-mono text-[11px] text-slate-500 truncate">/p/{qr.publicId}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(publicUrl);
                                  showToast('Permanent URL copied to clipboard.');
                                }}
                                aria-label={`Copy permanent link for ${qr.title}`}
                                className="text-slate-400 hover:text-[#7657F6]"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <p className="text-[11px] text-slate-400">
                              Created {new Date(qr.createdAt).toLocaleDateString()} · Updated{' '}
                              {new Date(qr.updatedAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>

                        {/* Complete Action Row */}
                        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setReplaceTarget(qr)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Replace Document
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPublic(qr.publicId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#211B35] border border-slate-300 hover:bg-slate-50 rounded-lg"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            View Public
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditTarget(qr)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setHistoryTarget(qr)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                          >
                            <History className="w-3.5 h-3.5" />
                            Versions
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAnalyticsQrFilter(qr.publicId);
                              setSection('analytics');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                            Analytics
                          </button>
                          <div className="relative">
                            <button
                              type="button"
                              aria-expanded={openDownloadMenuId === qr.publicId}
                              onClick={() =>
                                setOpenDownloadMenuId((cur) => (cur === qr.publicId ? null : qr.publicId))
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Export
                            </button>
                            {openDownloadMenuId === qr.publicId && (
                              <div className="absolute left-0 bottom-full mb-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-20">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenDownloadMenuId(null);
                                    void downloadQrPng(qr, origin);
                                  }}
                                  className="w-full text-left px-3.5 py-2 text-xs font-medium text-[#211B35] hover:bg-slate-50 flex items-center gap-2"
                                >
                                  <Download className="w-3.5 h-3.5 text-slate-400" />
                                  Download PNG
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenDownloadMenuId(null);
                                    void downloadQrSvg(qr, origin);
                                  }}
                                  className="w-full text-left px-3.5 py-2 text-xs font-medium text-[#211B35] hover:bg-slate-50 flex items-center gap-2"
                                >
                                  <Download className="w-3.5 h-3.5 text-slate-400" />
                                  Download Vector SVG
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenDownloadMenuId(null);
                                    void downloadQrPdf(qr, origin);
                                  }}
                                  className="w-full text-left px-3.5 py-2 text-xs font-medium text-[#211B35] hover:bg-slate-50 flex items-center gap-2"
                                >
                                  <FileText className="w-3.5 h-3.5 text-slate-400" />
                                  Download QR PDF
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenDownloadMenuId(null);
                                    void downloadPrintablePosterPdf(qr, origin);
                                  }}
                                  className="w-full text-left px-3.5 py-2 text-xs font-semibold text-[#7657F6] hover:bg-[#F5F1FF] flex items-center gap-2 border-t border-slate-100 mt-1 pt-2"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  Printable Poster (A4)
                                </button>
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleToggleStatus(qr)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                          >
                            {qr.status === 'active' ? (
                              <>
                                <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                                Pause
                              </>
                            ) : (
                              <>
                                <PlayCircle className="w-3.5 h-3.5 text-[#16A34A]" />
                                Activate
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(qr)}
                            aria-label={`Delete ${qr.title}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 border border-red-200 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* CREATE NEW QR WIZARD */}
          {section === 'create' && (
            <CreateQrWizard
              profile={profile}
              authToken={authToken}
              activeQrCount={activeQrs.length}
              qrOrigin={origin}
              originWarning={originDiag.warning}
              onPublished={(created) => {
                setQrCodes((prev) => [created, ...prev]);
                showToast(`Permanent QR published at /p/${created.publicId}`);
              }}
              onOpenPublic={onOpenPublic}
              onGoToBilling={() => setSection('billing')}
              onGoToSettings={() => setSection('settings')}
            />
          )}

          {/* MY DOCUMENTS LIBRARY */}
          {section === 'documents' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-[#211B35]">Published Documents Library</h2>
                  <p className="text-xs text-slate-500">All currently live PDFs and visual catalogues linked to your permanent QR codes</p>
                </div>
              </div>
              {visibleQrs.length === 0 ? (
                <p className="p-8 text-sm text-slate-500 text-center">No uploaded documents yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#F7F5FB] border-b border-slate-200 text-xs text-slate-500">
                      <tr>
                        <th className="px-6 py-3 font-semibold">Document</th>
                        <th className="px-6 py-3 font-semibold">Linked QR</th>
                        <th className="px-6 py-3 font-semibold">Format &amp; Size</th>
                        <th className="px-6 py-3 font-semibold">Version</th>
                        <th className="px-6 py-3 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleQrs.map((qr) => (
                        <tr key={qr.publicId} className="hover:bg-slate-50">
                          <td className="px-6 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <FileText className="w-4 h-4 text-[#7657F6] shrink-0" />
                              <span className="font-semibold text-[#211B35]">{qr.currentFileName}</span>
                            </div>
                          </td>
                          <td className="px-6 py-3.5 text-xs">
                            <p className="font-medium text-[#211B35]">{qr.title}</p>
                            <p className="font-mono text-slate-500">/p/{qr.publicId}</p>
                          </td>
                          <td className="px-6 py-3.5 font-mono text-xs text-slate-600">
                            {qr.currentFileType} · {formatBytes(qr.currentFileSize)}
                          </td>
                          <td className="px-6 py-3.5 font-mono text-xs font-bold text-[#211B35]">
                            v{qr.currentVersion}
                          </td>
                          <td className="px-6 py-3.5 text-right space-x-2">
                            <a
                              href={qr.currentFileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-100"
                            >
                              Preview
                            </a>
                            <button
                              type="button"
                              onClick={() => setReplaceTarget(qr)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg"
                            >
                              Replace
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistoryTarget(qr)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-100"
                            >
                              History
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ANALYTICS SECTION */}
          {section === 'analytics' && (
            <AnalyticsView
              analytics={analytics}
              qrCodes={qrCodes}
              rangeDays={rangeDays}
              selectedQrId={analyticsQrFilter}
              onChangeRangeDays={setRangeDays}
              onChangeSelectedQrId={setAnalyticsQrFilter}
            />
          )}

          {/* PROFILE SECTION */}
          {section === 'profile' && (
            <form onSubmit={handleSaveProfile} className="max-w-3xl bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-[#211B35]">Business Profile</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Account created {new Date(profile.createdAt).toLocaleDateString()} · Pre-populates new QR codes automatically.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prof-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    value={profileForm.fullName}
                    onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="prof-biz" className="block text-xs font-semibold text-slate-700 mb-1">
                    Business Name
                  </label>
                  <input
                    id="prof-biz"
                    type="text"
                    value={profileForm.businessName}
                    onChange={(e) => setProfileForm({ ...profileForm, businessName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="prof-email" className="block text-xs font-semibold text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    id="prof-email"
                    type="email"
                    disabled
                    value={profileForm.email}
                    className="w-full px-3 py-2 text-sm border border-slate-200 bg-slate-50 text-slate-500 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="prof-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    id="prof-phone"
                    type="text"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="prof-cat" className="block text-xs font-semibold text-slate-700 mb-1">
                    Business Category
                  </label>
                  <select
                    id="prof-cat"
                    value={profileForm.category}
                    onChange={(e) => setProfileForm({ ...profileForm, category: e.target.value })}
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
                  <label htmlFor="prof-web" className="block text-xs font-semibold text-slate-700 mb-1">
                    Website
                  </label>
                  <input
                    id="prof-web"
                    type="url"
                    value={profileForm.website}
                    onChange={(e) => setProfileForm({ ...profileForm, website: e.target.value })}
                    placeholder="https://yourbusiness.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prof-addr" className="block text-xs font-semibold text-slate-700 mb-1">
                  Business Address
                </label>
                <input
                  id="prof-addr"
                  type="text"
                  value={profileForm.address}
                  onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                  placeholder="Street, City, Postal Code"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="prof-ig" className="block text-xs font-semibold text-slate-700 mb-1">
                    Instagram
                  </label>
                  <input
                    id="prof-ig"
                    type="text"
                    value={profileForm.instagram}
                    onChange={(e) => setProfileForm({ ...profileForm, instagram: e.target.value })}
                    placeholder="@brand"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="prof-fb" className="block text-xs font-semibold text-slate-700 mb-1">
                    Facebook
                  </label>
                  <input
                    id="prof-fb"
                    type="text"
                    value={profileForm.facebook}
                    onChange={(e) => setProfileForm({ ...profileForm, facebook: e.target.value })}
                    placeholder="facebook.com/brand"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="prof-li" className="block text-xs font-semibold text-slate-700 mb-1">
                    LinkedIn
                  </label>
                  <input
                    id="prof-li"
                    type="text"
                    value={profileForm.linkedin}
                    onChange={(e) => setProfileForm({ ...profileForm, linkedin: e.target.value })}
                    placeholder="linkedin.com/company/brand"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <label htmlFor="prof-logo" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Business Logo
                </label>
                <div className="flex items-center gap-4">
                  {profileForm.logoUrl && (
                    <img
                      src={profileForm.logoUrl}
                      alt="Business logo preview"
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-lg object-cover border border-slate-200"
                    />
                  )}
                  <input
                    id="prof-logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleProfileLogoUpload(e.target.files?.[0])}
                    className="text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-[#211B35]"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg disabled:opacity-50"
                >
                  {savingProfile ? 'Saving...' : 'Save Business Profile'}
                </button>
              </div>
            </form>
          )}

          {/* SETTINGS SECTION */}
          {section === 'settings' && (
            <div className="max-w-3xl space-y-5">
              {/* Public QR Domain Configuration (Resolves Phone Scan "Action Required") */}
              <form
                onSubmit={handleSavePublicDomain}
                className="bg-white border border-[#E7E2F0] rounded-2xl p-6 space-y-4"
              >
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#F5F1FF] text-[#7657F6] flex items-center justify-center shrink-0 mt-0.5">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-base font-bold text-[#211B35]">
                      Public QR Scan Domain (Vercel / Custom Domain)
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Every QR code encodes <code className="font-mono">{'{domain}'}/p/{'{publicId}'}</code>. Using your deployed Vercel URL (or public shared URL) ensures smartphone cameras open your document directly with zero &ldquo;Action Required&rdquo; sign-in prompts.
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#F7F5FB] border border-[#E7E2F0] text-xs space-y-1">
                  <p className="text-slate-500">Currently Encoded QR Origin</p>
                  <p className="font-mono font-semibold text-[#7657F6] break-all">{origin}/p/your-qr-id</p>
                  {originDiag.warning && (
                    <p className="text-amber-700 pt-1">{originDiag.warning}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="settings-public-domain" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Custom Production Domain (optional — overrides auto-detection)
                  </label>
                  <input
                    id="settings-public-domain"
                    type="url"
                    value={customDomainInput}
                    onChange={(e) => setCustomDomainInput(e.target.value)}
                    placeholder="https://your-qrify-app.vercel.app"
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7657F6]/25 focus:border-[#7657F6]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Leave blank to automatically use <code className="font-mono">VITE_PUBLIC_APP_URL</code>, your Vercel production domain, or the public shared URL.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5">
                  {profile.publicBaseUrl && (
                    <button
                      type="button"
                      onClick={() => setCustomDomainInput('')}
                      className="px-3.5 py-2 text-xs font-semibold text-slate-600 border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      Reset to Auto
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingDomain}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg disabled:opacity-50"
                  >
                    {savingDomain ? 'Saving Domain...' : 'Save QR Domain'}
                  </button>
                </div>
              </form>

              <div className="bg-white border border-[#E7E2F0] rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-base font-bold text-[#211B35]">Account Security &amp; Verification</h2>
                <div className="flex flex-wrap items-center justify-between gap-4 py-3 border-b border-slate-100">
                  <div>
                    <p className="text-sm font-semibold text-[#211B35]">Email Verification Status</p>
                    <p className="text-xs text-slate-500 mt-0.5">{profile.email}</p>
                  </div>
                  {profile.emailVerified ? (
                    <span className="text-xs font-semibold text-[#16A34A]">Verified</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleVerifyEmail()}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#7657F6] hover:bg-[#6045D4] rounded-lg"
                    >
                      Verify Email Now
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 py-3 border-b border-slate-100">
                  <div>
                    <p className="text-sm font-semibold text-[#211B35]">Authentication Provider</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {profile.authProvider === 'firebase'
                        ? 'Google Sign-In via Firebase Auth (Cloud Firestore synced)'
                        : 'Email & Password with scrypt hashing & server-verified Bearer sessions'}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-slate-500 uppercase">{profile.authProvider}</span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <div>
                    <p className="text-sm font-semibold text-[#211B35]">Sign Out Everywhere</p>
                    <p className="text-xs text-slate-500 mt-0.5">Clears your active session token from memory.</p>
                  </div>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="px-3.5 py-2 text-xs font-semibold text-red-700 border border-red-200 hover:bg-red-50 rounded-lg"
                  >
                    Logout Now
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SUBSCRIPTION & BILLING SECTION */}
          {section === 'billing' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-slate-500">Current Subscription Tier</p>
                  <h2 className="font-display text-2xl font-bold text-[#211B35] mt-0.5">
                    {PLAN_DEFINITIONS[profile.plan].name} Plan
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Active QR usage: <span className="font-mono font-semibold tabular-nums">{activeQrs.length} / {quota.limit}</span> active codes
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Payment Gateway</p>
                  <p className="text-sm font-semibold text-[#211B35]">
                    Razorpay — {billingStatus?.configured ? 'Live Checkout Ready' : 'Configuration Required'}
                  </p>
                </div>
              </div>

              {billingStatus && !billingStatus.configured && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                  <strong>Razorpay Configuration State:</strong> {billingStatus.message}
                </div>
              )}

              {billingMsg && (
                <div className="p-4 rounded-xl bg-slate-100 border border-slate-300 text-[#211B35] text-xs">
                  {billingMsg}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {(['free', 'pro', 'business'] as PlanTier[]).map((tier) => {
                  const p = PLAN_DEFINITIONS[tier];
                  const isCurrent = profile.plan === tier;
                  return (
                    <div
                      key={tier}
                      className={`rounded-2xl p-6 border flex flex-col justify-between ${
                        isCurrent ? 'bg-white border-[#7657F6]' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div>
                        <p className="text-xs text-slate-500">{p.audience}</p>
                        <h3 className="text-xl font-bold text-[#211B35] mt-1">{p.name}</h3>
                        <p className="font-mono text-2xl font-bold text-[#211B35] tabular-nums mt-3">
                          {p.monthlyPriceInr === 0 ? '₹0' : `₹${p.monthlyPriceInr.toLocaleString('en-IN')}`}
                          <span className="text-xs font-sans font-normal text-slate-500"> / mo</span>
                        </p>
                        <ul className="mt-5 space-y-2.5 text-xs text-slate-700">
                          {p.features.map((f) => (
                            <li key={f} className="flex items-start gap-2">
                              <Check className="w-4 h-4 text-[#7657F6] shrink-0" />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        disabled={isCurrent || billingBusy || tier === 'free'}
                        onClick={() => void handleRequestUpgrade(tier)}
                        className={`mt-6 w-full py-2.5 px-4 text-xs font-semibold rounded-lg transition-colors ${
                          isCurrent
                            ? 'bg-slate-100 text-slate-500 cursor-default'
                            : 'bg-[#7657F6] hover:bg-[#6045D4] text-white disabled:opacity-50'
                        }`}
                      >
                        {isCurrent ? 'Current Plan' : tier === 'free' ? 'Included Base Tier' : `Upgrade to ${p.name} via Razorpay`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* HELP & SUPPORT SECTION */}
          {section === 'help' && (
            <div className="max-w-3xl space-y-5">
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-[#211B35]">Permanent QR Best Practices</h2>
                <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
                  <p>
                    <strong className="text-[#211B35]">1. Never create a new QR code just to update prices:</strong>{' '}
                    Open <em>My QR Codes</em>, click <strong>Replace Document</strong> on your existing QR card, and upload your new PDF or image. The printed QR code and permanent <code className="font-mono text-xs">/p/id</code> URL stay identical.
                  </p>
                  <p>
                    <strong className="text-[#211B35]">2. Print with SVG or A4 Branded Poster:</strong>{' '}
                    For acrylic stands, menus, or wall posters, download the vector SVG or Printable A4 PDF Poster so edges stay razor-sharp at any print scale.
                  </p>
                  <p>
                    <strong className="text-[#211B35]">3. Use Level H error correction when adding a logo:</strong>{' '}
                    Error Correction Level H preserves up to 30% data redundancy so smartphone cameras scan quickly even in dim restaurant lighting.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ADMIN PANEL SECTION */}
          {section === 'admin' && profile.role === 'admin' && (
            <AdminPanel profile={profile} authToken={authToken} />
          )}
        </main>
      </div>

      {/* LIFECYCLE MODALS */}
      {replaceTarget && (
        <ReplaceDocumentModal
          qr={replaceTarget}
          profile={profile}
          authToken={authToken}
          qrOrigin={origin}
          onClose={() => setReplaceTarget(null)}
          onUpdated={(updated) => {
            setQrCodes((prev) => prev.map((q) => (q.publicId === updated.publicId ? updated : q)));
            showToast(
              `Updated "${updated.title}" to v${updated.currentVersion} — QR code & /p/${updated.publicId} unchanged.`
            );
            void refreshData();
          }}
        />
      )}

      {historyTarget && (
        <VersionHistoryModal
          qr={historyTarget}
          profile={profile}
          authToken={authToken}
          onClose={() => setHistoryTarget(null)}
          onRestored={(updated) => {
            setQrCodes((prev) => prev.map((q) => (q.publicId === updated.publicId ? updated : q)));
            showToast(`Restored version now live as v${updated.currentVersion} at /p/${updated.publicId}.`);
            void refreshData();
          }}
        />
      )}

      {editTarget && (
        <EditQrDetailsModal
          qr={editTarget}
          profile={profile}
          authToken={authToken}
          onClose={() => setEditTarget(null)}
          onUpdated={(updated) => {
            setQrCodes((prev) => prev.map((q) => (q.publicId === updated.publicId ? updated : q)));
            showToast(`Saved changes to "${updated.title}".`);
          }}
        />
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          qr={deleteTarget}
          busy={deleteBusy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleConfirmDelete()}
        />
      )}
    </div>
  );
}
