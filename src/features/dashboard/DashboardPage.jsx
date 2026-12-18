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
} from 'recharts';
import {
  Users,
  UserCheck,
  UserX,
  Home,
  Percent,
  Activity,
  ScanLine,
  Radio,
  Loader2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { ROLES } from '@/lib/permissions';
import { StatCard } from '@/components/ui/StatCard';
import { formatNumber, formatTimeWIB, formatRelation, getEventStatusMeta } from '@/utils/formatters';
import { toast } from '@/stores/toastStore';

export function DashboardPage() {
  const { roleCode, profile, isOnline } = useAuthStore();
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
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-700" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="islamic-pattern flex flex-col justify-between gap-4 rounded-2xl p-6 text-white shadow-md sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-950/50 px-3 py-0.5 text-[11px] font-semibold text-emerald-200">
              <Radio className="h-3 w-3 animate-pulse text-amber-300" />
              Monitoring Realtime
            </span>
            {lastUpdated && (
              <span className="text-[11px] text-emerald-200/80">
                Pembaruan terakhir: {formatTimeWIB(lastUpdated)}
              </span>
            )}
          </div>
          <h2 className="mt-2 font-serif text-2xl font-bold text-white">
            Assalamu’alaikum, {profile?.full_name}
          </h2>
          <p className="mt-0.5 text-xs text-emerald-100/90">
            Seluruh metrik kehadiran dihitung per individu wali santri sesuai ketentuan Milad 2 Abad.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            className="rounded-xl border border-amber-400/40 bg-emerald-950/70 px-3.5 py-2 text-xs font-semibold text-white outline-none"
          >
            {roleCode === ROLES.SUPER_ADMIN && <option value="ALL">Semua Acara</option>}
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.code} — {ev.name}
              </option>
            ))}
          </select>

          {[ROLES.SUPER_ADMIN, ROLES.OPERATOR].includes(roleCode) && (
            <Link
              to="/scanner"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-emerald-950 shadow-sm transition hover:bg-amber-300"
            >
              <ScanLine className="h-4 w-4" />
              Buka Scanner
            </Link>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          title="Total Keluarga"
          value={formatNumber(stats?.total_families)}
          subtitle="Pemegang QR Keluarga"
          icon={Home}
          accent="slate"
        />
        <StatCard
          title="Total Wali Terdaftar"
          value={formatNumber(stats?.total_registered)}
          subtitle="Peserta berhak hadir"
          icon={Users}
          accent="sky"
        />
        <StatCard
          title="Total Wali Hadir"
          value={formatNumber(stats?.total_present)}
          subtitle="Tercatat check-in individu"
          icon={UserCheck}
          accent="emerald"
        />
        <StatCard
          title="Total Belum Hadir"
          value={formatNumber(stats?.total_absent)}
          subtitle="Terdaftar - Hadir"
          icon={UserX}
          accent="rose"
        />
        <StatCard
          title="Persentase Kehadiran"
          value={`${stats?.percentage ?? 0}%`}
          subtitle={isOnline ? 'Sinkronisasi realtime aktif' : 'Status Offline'}
          icon={Percent}
          accent="gold"
        />
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-4 text-sm font-bold text-slate-900 dark:text-white">
            Tren Check-in Per Jam (WIB)
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats?.hourly_trend || []}>
                <defs>
                  <linearGradient id="emeraldGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#047857" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#047857" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="hour_slot" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="total"
                  name="Wali Hadir"
                  stroke="#047857"
                  strokeWidth={2.5}
                  fill="url(#emeraldGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-4 text-sm font-bold text-slate-900 dark:text-white">
            Statistik Per Pos Registrasi
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats?.by_location || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="location_name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="total_checkins" name="Total Check-in" fill="#ca8a04" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Grid: Event Breakdown + Recent Scans & Operator Stats */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Per-event summary */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Statistik Per Acara
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 text-[11px] font-bold text-slate-500 uppercase dark:bg-slate-950/60">
                  <tr>
                    <th className="px-4 py-2.5">Acara</th>
                    <th className="px-4 py-2.5">Terdaftar</th>
                    <th className="px-4 py-2.5">Hadir</th>
                    <th className="px-4 py-2.5">Belum</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(stats?.event_breakdown || []).map((ev) => {
                    const meta = getEventStatusMeta(ev.status);
                    const absent = Math.max((ev.total_registered || 0) - (ev.total_present || 0), 0);
                    return (
                      <tr key={ev.id}>
                        <td className="px-4 py-2.5">
                          <p className="font-bold">{ev.name}</p>
                          <p className="font-mono text-[10px] text-slate-400">{ev.code}</p>
                        </td>
                        <td className="px-4 py-2.5 font-semibold">{formatNumber(ev.total_registered)}</td>
                        <td className="px-4 py-2.5 font-bold text-emerald-700 dark:text-emerald-400">
                          {formatNumber(ev.total_present)}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-rose-600">{formatNumber(absent)}</td>
                        <td className="px-4 py-2.5">
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.className}`}>
                            {meta.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Per-operator stats */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Aktivitas Petugas / Operator
              </h3>
            </div>
            <div className="divide-y divide-slate-100 px-5 dark:divide-slate-800">
              {(stats?.by_operator || []).length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">Belum ada aktivitas petugas.</p>
              ) : (
                stats.by_operator.map((op) => (
                  <div key={op.operator_name} className="flex items-center justify-between py-3 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {op.operator_name}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {formatNumber(op.total_checkins)} wali
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Recent Scans Feed */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Activity className="h-4 w-4 text-emerald-700" />
              Aktivitas Scan Terbaru
            </h3>
            <Link to="/attendance" className="text-xs font-semibold text-emerald-700 hover:underline">
              Lihat Semua
            </Link>
          </div>
          <div className="space-y-2.5">
            {(stats?.recent_scans || []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">Belum ada check-in masuk.</p>
            ) : (
              stats.recent_scans.map((scan) => (
                <div
                  key={scan.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-900 dark:text-white">
                      {scan.guardian_name}{' '}
                      <span className="font-normal text-slate-500">
                        ({formatRelation(scan.relation_to_family)})
                      </span>
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {scan.family_code} · {scan.location_name || 'Pos'} · oleh {scan.operator_name}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {formatTimeWIB(scan.checked_in_at)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
