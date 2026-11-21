import { useEffect, useState } from 'react';
import { Shield, RefreshCw, AlertCircle } from 'lucide-react';
import type { ActivityLogRecord, PlanTier, QrCodeRecord, QrStatus, UserProfile } from '../types.ts';
import { getActiveAuthToken } from '../services/dataService.ts';
import { formatBytes } from '../utils/qrLogic.ts';

interface AdminOverviewData {
  stats: {
    totalUsers: number;
    activeUsers: number;
    totalQrCodes: number;
    activeQrCodes: number;
    totalScans: number;
    totalStorageBytes: number;
    planBreakdown: { free: number; pro: number; business: number };
  };
  users: UserProfile[];
  qrCodes: QrCodeRecord[];
  recentLogs: ActivityLogRecord[];
}

interface AdminPanelProps {
  profile: UserProfile;
  authToken: string;
}

export function AdminPanel({ profile, authToken }: AdminPanelProps) {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'users' | 'qrs' | 'logs'>('users');

  const loadAdmin = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getActiveAuthToken(profile, authToken);
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Administrator access denied.');
        return;
      }
      setData(json);
    } catch {
      setError('Unable to reach admin API.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAdmin();
  }, []);

  const updateUser = async (uid: string, patch: { status?: 'active' | 'suspended'; plan?: PlanTier }) => {
    const token = await getActiveAuthToken(profile, authToken);
    const res = await fetch(`/api/admin/users/${encodeURIComponent(uid)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      await loadAdmin();
    }
  };

  const moderateQr = async (publicId: string, status: QrStatus) => {
    const token = await getActiveAuthToken(profile, authToken);
    const res = await fetch(`/api/admin/qrs/${encodeURIComponent(publicId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      await loadAdmin();
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-red-200 rounded-2xl p-8 text-center max-w-lg mx-auto">
        <AlertCircle className="w-8 h-8 text-red-600 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-[#211B35]">Administrator Authorization Required</h2>
        <p className="text-sm text-slate-600 mt-2">{error || 'Access denied.'}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-[#7657F6]" />
          <div>
            <h2 className="font-display text-lg font-bold text-[#211B35]">Platform Administration Console</h2>
            <p className="text-xs text-slate-500">Server-verified RBAC · Live tenant governance &amp; content moderation</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadAdmin()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#211B35] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {/* Platform KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        {[
          { label: 'Total Users', value: data.stats.totalUsers },
          { label: 'Active Accounts', value: data.stats.activeUsers },
          { label: 'Total QR Codes', value: data.stats.totalQrCodes },
          { label: 'Active QRs', value: data.stats.activeQrCodes },
          { label: 'Total Scans', value: data.stats.totalScans },
          { label: 'Storage Used', value: formatBytes(data.stats.totalStorageBytes) },
        ].map((item) => (
          <div key={item.label} className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">{item.label}</p>
            <p className="font-mono text-xl font-bold text-[#211B35] tabular-nums mt-1.5">{item.value}</p>
          </div>
        ))}
      </div>

      {/* Subscription Tier Overview */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-sm">
        <span className="font-semibold text-[#211B35]">Subscription Distribution</span>
        <div className="flex items-center gap-6 font-mono text-xs tabular-nums text-slate-600">
          <span>Free: <strong className="text-[#211B35]">{data.stats.planBreakdown.free}</strong></span>
          <span>Pro: <strong className="text-[#7657F6]">{data.stats.planBreakdown.pro}</strong></span>
          <span>Business: <strong className="text-[#211B35]">{data.stats.planBreakdown.business}</strong></span>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {(
          [
            { id: 'users', label: `Users (${data.users.length})` },
            { id: 'qrs', label: `QR Codes (${data.qrCodes.length})` },
            { id: 'logs', label: `Activity Logs (${data.recentLogs.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              tab === t.id ? 'bg-white text-[#211B35] shadow-xs' : 'text-slate-600 hover:text-[#211B35]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F7F5FB] border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Business / User</th>
                <th className="px-5 py-3 font-semibold">Email</th>
                <th className="px-5 py-3 font-semibold">Plan</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.users.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-50">
                  <td className="px-5 py-3">
                    <p className="font-semibold text-[#211B35]">{u.businessName || u.fullName}</p>
                    <p className="text-xs text-slate-500">{u.fullName} · {u.role}</p>
                  </td>
                  <td className="px-5 py-3 text-xs font-mono text-slate-600">{u.email}</td>
                  <td className="px-5 py-3">
                    <select
                      aria-label={`Change plan for ${u.email}`}
                      value={u.plan}
                      onChange={(e) => void updateUser(u.uid, { plan: e.target.value as PlanTier })}
                      className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                    >
                      <option value="free">Free</option>
                      <option value="pro">Pro</option>
                      <option value="business">Business</option>
                    </select>
                  </td>
                  <td className="px-5 py-3 text-xs font-semibold">
                    <span className={u.status === 'active' ? 'text-[#16A34A]' : 'text-[#DC2626]'}>
                      {u.status === 'active' ? 'Active' : 'Suspended'}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        void updateUser(u.uid, { status: u.status === 'active' ? 'suspended' : 'active' })
                      }
                      className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-100"
                    >
                      {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'qrs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F7F5FB] border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Title</th>
                <th className="px-5 py-3 font-semibold">Public ID</th>
                <th className="px-5 py-3 font-semibold">Version</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold text-right">Moderation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.qrCodes.map((q) => (
                <tr key={q.publicId} className="hover:bg-slate-50">
                  <td className="px-5 py-3">
                    <p className="font-semibold text-[#211B35]">{q.title}</p>
                    <p className="text-xs text-slate-500">{q.businessName} · {q.category}</p>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-slate-600">/p/{q.publicId}</td>
                  <td className="px-5 py-3 font-mono text-xs">v{q.currentVersion}</td>
                  <td className="px-5 py-3 text-xs font-semibold capitalize">{q.status}</td>
                  <td className="px-5 py-3 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => void moderateQr(q.publicId, q.status === 'active' ? 'inactive' : 'active')}
                      className="px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded hover:bg-slate-100"
                    >
                      {q.status === 'active' ? 'Pause' : 'Activate'}
                    </button>
                    {q.status !== 'deleted' && (
                      <button
                        type="button"
                        onClick={() => void moderateQr(q.publicId, 'deleted')}
                        className="px-2.5 py-1 text-xs font-semibold text-red-700 border border-red-200 rounded hover:bg-red-50"
                      >
                        Disable
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {data.recentLogs.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No platform activity logs recorded yet.</p>
          ) : (
            data.recentLogs.map((l) => (
              <div key={l.logId} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-[#211B35]">{l.action}</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="text-slate-700">{l.targetTitle}</span>
                  {l.details && <p className="text-slate-500 mt-0.5">{l.details}</p>}
                </div>
                <span className="font-mono text-slate-400">{new Date(l.createdAt).toLocaleString()}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
