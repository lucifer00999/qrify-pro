import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, ShieldCheck } from 'lucide-react';
import type { AnalyticsSummary, QrCodeRecord } from '../types.ts';

interface AnalyticsViewProps {
  analytics: AnalyticsSummary;
  qrCodes: QrCodeRecord[];
  rangeDays: number;
  selectedQrId: string;
  onChangeRangeDays: (days: number) => void;
  onChangeSelectedQrId: (qrId: string) => void;
}

export function AnalyticsView({
  analytics,
  qrCodes,
  rangeDays,
  selectedQrId,
  onChangeRangeDays,
  onChangeSelectedQrId,
}: AnalyticsViewProps) {
  const nonDeleted = qrCodes.filter((q) => q.status !== 'deleted');

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="bg-white border border-[#E7E2F0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="analytics-qr-filter" className="text-xs font-semibold text-slate-600">
            QR Code:
          </label>
          <select
            id="analytics-qr-filter"
            value={selectedQrId}
            onChange={(e) => onChangeSelectedQrId(e.target.value)}
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-[#211B35]"
          >
            <option value="all">All Account QR Codes</option>
            {nonDeleted.map((q) => (
              <option key={q.publicId} value={q.publicId}>
                {q.title} (/p/{q.publicId})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onChangeRangeDays(d)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                rangeDays === d ? 'bg-white text-[#211B35] shadow-xs' : 'text-slate-600 hover:text-[#211B35]'
              }`}
            >
              Last {d} Days
            </button>
          ))}
        </div>
      </div>

      {/* Real Scan KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: `Scans (${rangeDays}d)`, value: analytics.totalScans },
          { label: 'Unique Visitors', value: analytics.uniqueVisitors },
          { label: 'Today', value: analytics.scansToday },
          { label: 'Last 7 Days', value: analytics.scansLast7Days },
          { label: 'Last 30 Days', value: analytics.scansLast30Days },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E7E2F0] rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
            <p className="font-mono text-2xl font-bold text-[#211B35] tabular-nums mt-2">
              {kpi.value.toLocaleString()}
            </p>
          </div>
        ))}
      </div>

      {/* Main Scan Trend Chart */}
      <div className="bg-white border border-[#E7E2F0] rounded-xl p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="text-base font-bold text-[#211B35]">Scan Activity Over Time</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Total scans vs. estimated unique visitors per day
            </p>
          </div>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={analytics.dailySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E6E1ED" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#7D768D' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#7D768D' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E6E1ED',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="scans"
                name="Total Scans"
                stroke="#7657F6"
                fill="#7657F6"
                fillOpacity={0.14}
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="unique"
                name="Unique Visitors"
                stroke="#211B35"
                fill="#211B35"
                fillOpacity={0.07}
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Breakdowns: Device, Browser, OS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {[
          { title: 'Device Type', data: analytics.deviceBreakdown },
          { title: 'Operating System', data: analytics.osBreakdown },
          { title: 'Browser', data: analytics.browserBreakdown },
        ].map((panel) => (
          <div key={panel.title} className="bg-white border border-[#E7E2F0] rounded-xl p-5">
            <h3 className="text-sm font-bold text-[#211B35] mb-4">{panel.title}</h3>
            {panel.data.length === 0 ? (
              <div className="h-44 flex flex-col items-center justify-center text-center text-xs text-slate-400">
                <BarChart3 className="w-6 h-6 mb-2 text-slate-300" />
                No scan telemetry recorded in this window yet.
              </div>
            ) : (
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={panel.data} layout="vertical" margin={{ top: 0, right: 16, left: 10, bottom: 0 }}>
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#7D768D' }} />
                    <YAxis type="category" dataKey="name" width={72} tick={{ fontSize: 11, fill: '#40394F' }} />
                    <Tooltip />
                    <Bar dataKey="value" name="Scans" fill="#7657F6" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Top Performing QR Codes */}
      <div className="bg-white border border-[#E7E2F0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E7E2F0]">
          <h3 className="text-sm font-bold text-[#211B35]">Top-Performing QR Codes</h3>
        </div>
        {analytics.topQrCodes.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">
            Scan activity will appear here as customers open your permanent QR links.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F7F5FB] border-b border-[#E7E2F0] text-xs text-slate-500">
                <tr>
                  <th className="px-6 py-3 font-semibold">Content Title</th>
                  <th className="px-6 py-3 font-semibold">Category</th>
                  <th className="px-6 py-3 font-semibold">Public Link</th>
                  <th className="px-6 py-3 font-semibold text-right">Scans</th>
                  <th className="px-6 py-3 font-semibold text-right">Unique</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.topQrCodes.map((row) => (
                  <tr key={row.publicId} className="hover:bg-slate-50">
                    <td className="px-6 py-3 font-semibold text-[#211B35]">{row.title}</td>
                    <td className="px-6 py-3 text-slate-600">{row.category}</td>
                    <td className="px-6 py-3 font-mono text-xs text-slate-500">/p/{row.publicId}</td>
                    <td className="px-6 py-3 font-mono font-semibold text-right tabular-nums text-[#211B35]">
                      {row.scans}
                    </td>
                    <td className="px-6 py-3 font-mono text-right tabular-nums text-slate-600">{row.unique}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Privacy Transparency Notice */}
      <div className="p-4 rounded-xl bg-white border border-[#E7E2F0] text-xs text-slate-600 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-[#7657F6] shrink-0 mt-0.5" />
        <p>
          <strong>Privacy-Conscious Estimation:</strong> QRIFY PRO does not store raw visitor IP addresses. Automated crawlers are filtered, rapid page refreshes within a session are deduplicated, and counts reflect privacy-safe visitor estimates rather than invasive individual tracking.
        </p>
      </div>
    </div>
  );
}
