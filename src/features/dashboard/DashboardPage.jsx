import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  LabelList,
} from 'recharts';
import { ScanLine, Loader2, ArrowUpRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { ROLES } from '@/lib/permissions';
import { formatNumber, formatTimeWIB, formatRelation, getEventStatusMeta } from '@/utils/formatters';
import { toast } from '@/stores/toastStore';

function getInitials(name) {
  const parts = String(name || 'W').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function ChartTooltip({ active, payload, label, unit = 'wali' }) {
  if (!active || !payload || payload.length === 0) return null;
  const val = payload[0]?.value ?? 0;
  return (
    <div className="rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <p className="font-semibold text-slate-700 dark:text-slate-200">{label}</p>
      <p className="mt-0.5 font-mono font-bold text-[#0B4D36] tabular-nums dark:text-[#F5B700]">
        {formatNumber(val)} {unit}
      </p>
    </div>
  );
}

export function DashboardPage() {
  const { roleCode, profile, assignments, isOnline } = useAuthStore();
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('ALL');
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  const loadEvents = useCallback(async () => {
    const { data } = await supabase.from('events').select('*').order('start_date', { ascending: true });
    setEvents(data || []);
    if (data?.length > 0 && roleCode !== ROLES.SUPER_ADMIN) {
      const active = data.find((e) => e.status === 'active') || data[0];
      setSelectedEventId(active.id);
    }
  }, [roleCode]);

  const loadStats = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('get_event_dashboard_stats', {
        p_event_id: selectedEventId === 'ALL' ? null : selectedEventId,
      });
      if (error) throw error;
      setStats(data);
      setLastUpdated(new Date().toISOString());
    } catch (err) {
      toast.error('Gagal memuat statistik', err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedEventId]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  // Supabase Realtime subscription for instant dashboard updates
  useEffect(() => {
    const channel = supabase
      .channel('dashboard-attendance-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'attendance' },
        () => {
          loadStats();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'events' },
        () => {
          loadEvents();
          loadStats();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadStats, loadEvents]);

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-7 w-7 animate-spin text-[#0B4D36] dark:text-[#F5B700]" />
      </div>
    );
  }

  const pct = Number(stats?.percentage ?? 0);
  const clampedPct = Math.max(0, Math.min(100, pct));
  const ringRadius = 32;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (clampedPct / 100) * ringCirc;

  const locationData = stats?.by_location || [];
  const locationChartHeight = Math.max(180, locationData.length * 44 + 24);

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {/* 1. Compact Operational Top Bar (Warm greeting left + single-line cohesive action bar right) */}
      <div className="flex flex-col gap-3 border-b border-[#E5E9E7] pb-5 xl:flex-row xl:items-center xl:justify-between dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="font-serif text-2xl leading-snug font-bold tracking-tight text-slate-900 sm:text-[26px] dark:text-white">
            Assalamu’alaikum, {profile?.full_name || 'Petugas'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Kehadiran dihitung per individu wali santri
            {lastUpdated ? (
              <span className="font-mono tabular-nums">
                {' '}· Pembaruan terakhir {formatTimeWIB(lastUpdated)}
              </span>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap shrink-0">
          <select
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            aria-label="Filter acara"
            className="h-9 max-w-[220px] truncate rounded-lg border border-[#E5E9E7] bg-white px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-[#0B4D36] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {roleCode === ROLES.SUPER_ADMIN && <option value="ALL">Semua Acara</option>}
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.code} — {ev.name}
              </option>
            ))}
          </select>

          <span
            className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border px-3 text-xs font-semibold ${
              isOnline
                ? 'border-[#E5E9E7] bg-white text-[#0B4D36] dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300'
                : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isOnline ? 'animate-pulse bg-emerald-500' : 'bg-rose-500'
              }`}
            />
            {isOnline ? 'Realtime' : 'Offline'}
          </span>

          {[ROLES.SUPER_ADMIN, ROLES.OPERATOR].includes(roleCode) && (
            <Link
              to="/scanner"
              className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-[#D99B00] px-4 text-xs font-bold whitespace-nowrap text-[#083A28] transition hover:bg-[#F5B700]"
            >
              <ScanLine className="h-4 w-4" />
              Buka Scanner
            </Link>
          )}
        </div>
      </div>

      {/* Operator Pos Assignment Strip (PRD 4.8) */}
      {roleCode === ROLES.OPERATOR && (
        <section className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] font-bold tracking-wider text-emerald-800 uppercase dark:text-emerald-300">
                Penugasan Pos Operator
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {assignments.length === 0 ? (
                  <span className="text-xs text-slate-500">Belum ada pos registrasi yang ditugaskan.</span>
                ) : (
                  assignments.map((a) => (
                    <span
                      key={a.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <span className="font-mono text-[11px] font-bold text-[#0B4D36] dark:text-[#F5B700]">
                        {a.events?.code || 'ACARA'}
                      </span>
                      <span>·</span>
                      <span>{a.checkin_locations?.name || 'Semua Pos'}</span>
                    </span>
                  ))
                )}
              </div>
            </div>
            <Link
              to="/scanner"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0B4D36] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#083A28]"
            >
              <ScanLine className="h-4 w-4 text-[#F5B700]" />
              Mulai Scan QR Keluarga
            </Link>
          </div>
        </section>
      )}

      {/* 2. Unified Hero Metric Strip (Replaces 5 repetitive KPI cards) */}
      <section className="islamic-pattern overflow-hidden rounded-2xl border border-[#083A28] text-white">
        <div className="grid items-center lg:grid-cols-12">
          {/* Left: Primary Attendance Progress Ring + Ratio */}
          <div className="flex items-center gap-5 p-6 lg:col-span-5 lg:border-r lg:border-white/15">
            <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
              <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80">
                <circle
                  cx="40"
                  cy="40"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="6"
                />
                <circle
                  cx="40"
                  cy="40"
                  r={ringRadius}
                  fill="none"
                  stroke="#F5B700"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-500"
                />
              </svg>
              <span className="absolute font-mono text-base font-extrabold text-[#F5B700] tabular-nums">
                {pct}%
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold tracking-[0.14em] text-emerald-200/75 uppercase">
                Progres Kehadiran Wali
              </p>
              <p className="mt-1 text-xl font-bold tracking-tight text-white tabular-nums sm:text-2xl">
                {formatNumber(stats?.total_present)}{' '}
                <span className="text-sm font-medium text-emerald-100/75">
                  dari {formatNumber(stats?.total_registered)} Wali Hadir
                </span>
              </p>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-[#F5B700] transition-all duration-500"
                  style={{ width: `${clampedPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Right: 3 Clean Divider-Separated Metrics (Zero repetitive icon boxes) */}
          <div className="grid grid-cols-3 divide-x divide-white/15 border-t border-white/15 lg:col-span-7 lg:border-t-0">
            <div className="px-5 py-5 sm:px-7">
              <p className="text-[10px] font-bold tracking-[0.14em] text-emerald-200/70 uppercase">
                Total Keluarga
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums sm:text-3xl">
                {formatNumber(stats?.total_families)}
              </p>
              <p className="mt-1 text-[11px] text-emerald-100/70">Pemegang QR keluarga</p>
            </div>

            <div className="px-5 py-5 sm:px-7">
              <p className="text-[10px] font-bold tracking-[0.14em] text-emerald-200/70 uppercase">
                Wali Terdaftar
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums sm:text-3xl">
                {formatNumber(stats?.total_registered)}
              </p>
              <p className="mt-1 text-[11px] text-emerald-100/70">Individu berhak hadir</p>
            </div>

            <div className="px-5 py-5 sm:px-7">
              <p className="text-[10px] font-bold tracking-[0.14em] text-emerald-200/70 uppercase">
                Belum Hadir
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-[#F5B700] tabular-nums sm:text-3xl">
                {formatNumber(stats?.total_absent)}
              </p>
              <p className="mt-1 text-[11px] text-emerald-100/70">Terdaftar − Hadir</p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Asymmetric 8 : 4 Main Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 8 Columns: Analytics Focus */}
        <div className="space-y-6 lg:col-span-8">
          {/* Row 1: Wide Airy Hourly Trend Chart */}
          <div className="rounded-2xl border border-[#E5E9E7] bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-5 flex items-baseline justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Tren Check-in Per Jam (WIB)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Distribusi kedatangan individu wali santri sepanjang hari
                </p>
              </div>
              <span className="font-mono text-[11px] font-semibold text-[#0B4D36] tabular-nums dark:text-[#F5B700]">
                {formatNumber(stats?.total_present)} hadir
              </span>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={stats?.hourly_trend || []}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="emeraldEditorialGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0B4D36" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#0B4D36" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E9E7" />
                  <XAxis
                    dataKey="hour_slot"
                    axisLine={false}
                    tickLine={false}
                    padding={{ left: 10, right: 16 }}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                  />
                  <Tooltip content={<ChartTooltip unit="wali hadir" />} />
                  <Area
                    type="monotone"
                    dataKey="total"
                    stroke="#0B4D36"
                    strokeWidth={2.5}
                    fill="url(#emeraldEditorialGrad)"
                    isAnimationActive={false}
                    dot={{ r: 3.5, fill: '#0B4D36', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                    activeDot={{ r: 5, fill: '#D99B00', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Row 2: Event Stats (7 cols) + Horizontal Pos Chart (5 cols) */}
          <div className="grid gap-6 xl:grid-cols-12">
            {/* Statistik Per Acara with mini progress bars */}
            <div className="overflow-hidden rounded-2xl border border-[#E5E9E7] bg-white xl:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-[#E5E9E7] px-5 py-4 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Statistik Per Acara
                </h3>
                <Link
                  to="/events"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B4D36] hover:underline dark:text-[#F5B700]"
                >
                  Kelola
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E5E9E7] bg-[#F7F8F6] text-[10px] font-bold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60">
                    <tr>
                      <th className="px-4 py-2.5">Acara</th>
                      <th className="px-3 py-2.5">Hadir / Belum</th>
                      <th className="px-4 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E9E7] dark:divide-slate-800">
                    {(stats?.event_breakdown || []).map((ev) => {
                      const meta = getEventStatusMeta(ev.status);
                      const shortStatus = ev.status === 'active' ? 'Aktif' : meta.label;
                      const reg = Number(ev.total_registered || 0);
                      const pres = Number(ev.total_present || 0);
                      const absent = Math.max(reg - pres, 0);
                      const evPct = reg > 0 ? Math.round((pres / reg) * 100) : 0;

                      return (
                        <tr key={ev.id} className="hover:bg-[#F7F8F6]/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900 dark:text-white">{ev.name}</p>
                            <p className="font-mono text-[10px] text-slate-400">{ev.code}</p>
                          </td>
                          <td className="px-3 py-3">
                            <div className="min-w-[118px]">
                              <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] tabular-nums">
                                <span>
                                  <strong className="text-[#0B4D36] dark:text-emerald-400">
                                    {formatNumber(pres)}
                                  </strong>
                                  <span className="text-slate-400">/{formatNumber(reg)}</span>
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  -{formatNumber(absent)} ({evPct}%)
                                </span>
                              </div>
                              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-[#0B4D36] dark:bg-[#F5B700]"
                                  style={{ width: `${evPct}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <span
                              className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${meta.className}`}
                            >
                              {shortStatus}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Statistik Per Pos Registrasi (Sleek Horizontal Bar Chart with direct end labels) */}
            <div className="flex flex-col rounded-2xl border border-[#E5E9E7] bg-white p-5 xl:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-baseline justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Statistik Per Pos Registrasi
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Termasuk pos aktif dengan 0 check-in
                  </p>
                </div>
              </div>

              {locationData.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-400">Belum ada pos registrasi.</p>
              ) : (
                <div className="w-full" style={{ height: locationChartHeight }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={locationData}
                      layout="vertical"
                      margin={{ top: 4, right: 36, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E5E9E7" />
                      <XAxis type="number" hide allowDecimals={false} />
                      <YAxis
                        type="category"
                        dataKey="location_name"
                        width={132}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }}
                      />
                      <Tooltip content={<ChartTooltip unit="check-in" />} />
                      <Bar
                        dataKey="total_checkins"
                        fill="#D99B00"
                        barSize={14}
                        radius={[0, 6, 6, 0]}
                        minPointSize={2}
                        isAnimationActive={false}
                      >
                        <LabelList
                          dataKey="total_checkins"
                          position="right"
                          formatter={(v) => formatNumber(v)}
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            fill: '#0B4D36',
                            fontFamily: 'JetBrains Mono, monospace',
                          }}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Compact Operator Activity Strip */}
          <div className="rounded-2xl border border-[#E5E9E7] bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Aktivitas Petugas
              </p>
              {(stats?.by_operator || []).length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada aktivitas petugas.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  {stats.by_operator.map((op) => (
                    <div key={op.operator_name} className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {op.operator_name}
                      </span>
                      <span className="rounded-md bg-[#F7F8F6] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0B4D36] tabular-nums dark:bg-slate-800 dark:text-[#F5B700]">
                        {formatNumber(op.total_checkins)} wali
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right 4 Columns: Live Operational Scan Feed (No nested cards, hairline list) */}
        <aside className="lg:col-span-4">
          <div className="flex h-full flex-col rounded-2xl border border-[#E5E9E7] bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-[#E5E9E7] px-5 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Aktivitas Scan Terbaru
                </h3>
              </div>
              <Link
                to="/attendance"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B4D36] hover:underline dark:text-[#F5B700]"
              >
                Lihat Semua
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="flex-1 divide-y divide-[#E5E9E7] px-5 dark:divide-slate-800">
              {(stats?.recent_scans || []).length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-400">
                  Belum ada check-in masuk.
                </p>
              ) : (
                stats.recent_scans.map((scan) => (
                  <div
                    key={scan.id}
                    className="flex items-start justify-between gap-3 py-3.5"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0B4D36]/10 text-[11px] font-bold text-[#0B4D36] dark:bg-emerald-950 dark:text-[#F5B700]">
                        {getInitials(scan.guardian_name)}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {scan.guardian_name}{' '}
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            · {formatRelation(scan.relation_to_family)}
                          </span>
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-medium text-slate-600 dark:text-slate-300">
                            {scan.family_code}
                          </span>{' '}
                          · {scan.location_name || 'Pos'} · {scan.operator_name}
                        </p>
                      </div>
                    </div>

                    <span className="shrink-0 pt-0.5 font-mono text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                      {formatTimeWIB(scan.checked_in_at)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
