import { useEffect, useState, useCallback } from 'react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BarChart3, FileSpreadsheet, FileText, Loader2, CalendarDays } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { functionsApi } from '@/lib/axios';
import { StatCard } from '@/components/ui/StatCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { toast } from '@/stores/toastStore';
import { formatDateTimeWIB, formatNumber, formatRelation } from '@/utils/formatters';
import { fetchAllPages } from '@/utils/supabasePagination';

export function ReportsPage() {
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    supabase
      .from('events')
      .select('id, code, name, status')
      .order('start_date', { ascending: true })
      .then(({ data, error }) => {
        if (error) toast.error('Gagal memuat daftar acara', error.message);
        const list = data || [];
        setEvents(list);
        if (list[0]) {
          setSelectedEventId(list[0].id);
        } else {
          setLoading(false);
        }
      });
  }, []);

  const loadReportStats = useCallback(async () => {
    if (!selectedEventId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_event_dashboard_stats', {
        p_event_id: selectedEventId,
      });
      if (error) throw error;
      setStats(data);
    } catch (err) {
      toast.error('Gagal memuat statistik laporan', err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedEventId]);

  useEffect(() => {
    loadReportStats();
  }, [loadReportStats]);

  const fetchExportFallback = async (eventId, reportType) => {
    const { data: event, error: evErr } = await supabase
      .from('events')
      .select('*')
      .eq('id', eventId)
      .single();
    if (evErr || !event) throw new Error('Acara tidak ditemukan atau akses ditolak');

    if (reportType === 'absent') {
      const [eligible, presentRows] = await Promise.all([
        fetchAllPages(() =>
          supabase
            .from('event_guardians')
            .select(`
              guardian_id,
              is_eligible,
              guardians!inner(
                id, full_name, relation_to_family, phone, is_active, deleted_at,
                families!inner(id, family_code, head_name, region, group_name)
              )
            `)
            .eq('event_id', eventId)
            .eq('is_eligible', true)
            .order('guardian_id', { ascending: true })
        ),
        fetchAllPages(() =>
          supabase
            .from('attendance')
            .select('guardian_id')
            .eq('event_id', eventId)
            .neq('status', 'cancelled')
            .order('guardian_id', { ascending: true })
        ),
      ]);

      const presentSet = new Set(presentRows.map((r) => r.guardian_id));
      const rows = eligible
        .filter((r) => r.guardians?.is_active && !r.guardians?.deleted_at && !presentSet.has(r.guardian_id))
        .map((r) => ({
          kode_keluarga: r.guardians.families.family_code,
          nama_keluarga: r.guardians.families.head_name,
          wilayah: r.guardians.families.region || '-',
          kelompok: r.guardians.families.group_name || '-',
          nama_wali: r.guardians.full_name,
          hubungan: r.guardians.relation_to_family,
          telepon: r.guardians.phone || '-',
          status: 'Belum Hadir',
        }));

      await supabase.rpc('write_audit_log', {
        p_action: 'EXPORT_ABSENT_REPORT',
        p_entity_type: 'events',
        p_entity_id: eventId,
        p_summary: `Export daftar belum hadir acara ${event.code} (${rows.length} wali)`,
        p_metadata: { count: rows.length },
      });

      return { ok: true, event, report_type: reportType, rows };
    }

    const attendanceRows = await fetchAllPages(() =>
      supabase
        .from('attendance')
        .select(`
          id, checked_in_at, method, status, override_reason,
          guardians!inner(id, full_name, relation_to_family, phone),
          families!inner(id, family_code, head_name, region, group_name),
          checkin_locations(name, code),
          profiles:checked_in_by(full_name)
        `)
        .eq('event_id', eventId)
        .order('checked_in_at', { ascending: false })
    );

    const rows = attendanceRows.map((r) => ({
      waktu_checkin: r.checked_in_at,
      kode_keluarga: r.families.family_code,
      nama_keluarga: r.families.head_name,
      wilayah: r.families.region || '-',
      kelompok: r.families.group_name || '-',
      nama_wali: r.guardians.full_name,
      hubungan: r.guardians.relation_to_family,
      telepon: r.guardians.phone || '-',
      pos_registrasi: r.checkin_locations?.name || '-',
      petugas: r.profiles?.full_name || '-',
      metode: r.method,
      status: r.status,
    }));

    await supabase.rpc('write_audit_log', {
      p_action: 'EXPORT_ATTENDANCE_REPORT',
      p_entity_type: 'events',
      p_entity_id: eventId,
      p_summary: `Export laporan kehadiran acara ${event.code} (${rows.length} baris)`,
      p_metadata: { count: rows.length },
    });

    return { ok: true, event, report_type: reportType, rows };
  };

  const handleExport = async (format, reportType) => {
    if (!selectedEventId) return;
    setExporting(true);
    try {
      let data;
      try {
        const res = await functionsApi.post('/export-attendance', {
          event_id: selectedEventId,
          report_type: reportType,
        });
        data = res.data;
      } catch (edgeErr) {
        if (edgeErr?.status === 404 || edgeErr?.isNetworkError) {
          data = await fetchExportFallback(selectedEventId, reportType);
        } else {
          throw edgeErr;
        }
      }

      const eventName = data.event?.name || 'Acara';
      const eventCode = data.event?.code || 'EVENT';
      const rows = data.rows || [];

      if (format === 'excel') {
        const mapped =
          reportType === 'absent'
            ? rows.map((r) => ({
                Kode_Keluarga: r.kode_keluarga,
                Nama_Keluarga: r.nama_keluarga,
                Wilayah: r.wilayah,
                Kelompok: r.kelompok,
                Nama_Wali: r.nama_wali,
                Hubungan: formatRelation(r.hubungan),
                Telepon: r.telepon,
                Status: r.status,
              }))
            : rows.map((r) => ({
                Waktu_Checkin_WIB: formatDateTimeWIB(r.waktu_checkin, true),
                Kode_Keluarga: r.kode_keluarga,
                Nama_Keluarga: r.nama_keluarga,
                Wilayah: r.wilayah,
                Nama_Wali: r.nama_wali,
                Hubungan: formatRelation(r.hubungan),
                Pos_Registrasi: r.pos_registrasi,
                Petugas: r.petugas,
                Metode: r.metode,
                Status: r.status,
              }));

        const ws = XLSX.utils.json_to_sheet(mapped);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, reportType === 'absent' ? 'Belum_Hadir' : 'Kehadiran');
        XLSX.writeFile(wb, `Laporan_${reportType}_${eventCode}.xlsx`);
        toast.success('Excel berhasil diekspor', `${rows.length} baris.`);
      } else {
        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        doc.setFillColor(6, 78, 59);
        doc.rect(0, 0, 297, 22, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(13);
        doc.text(
          `LAPORAN ${reportType === 'absent' ? 'WALI BELUM HADIR' : 'KEHADIRAN WALI SANTRI'} — ${eventName}`,
          14,
          14
        );

        const head =
          reportType === 'absent'
            ? [['Kode Keluarga', 'Nama Keluarga', 'Nama Wali', 'Hubungan', 'Wilayah', 'Telepon', 'Status']]
            : [['Waktu Check-in', 'Kode Keluarga', 'Nama Wali', 'Hubungan', 'Pos', 'Petugas', 'Status']];

        const body =
          reportType === 'absent'
            ? rows.map((r) => [
                r.kode_keluarga,
                r.nama_keluarga,
                r.nama_wali,
                formatRelation(r.hubungan),
                r.wilayah,
                r.telepon,
                r.status,
              ])
            : rows.map((r) => [
                formatDateTimeWIB(r.waktu_checkin),
                r.kode_keluarga,
                r.nama_wali,
                formatRelation(r.hubungan),
                r.pos_registrasi,
                r.petugas,
                r.status,
              ]);

        autoTable(doc, {
          head,
          body,
          startY: 28,
          styles: { fontSize: 8 },
          headStyles: { fillColor: [6, 78, 59] },
        });
        doc.save(`Laporan_${reportType}_${eventCode}.pdf`);
        toast.success('PDF berhasil diekspor', `${rows.length} baris.`);
      }
    } catch (err) {
      toast.error('Gagal mengekspor laporan', err.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Laporan & Ekspor Excel / PDF
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Rekapitulasi kehadiran per individu wali, per pos registrasi, dan ekspor laporan resmi.
          </p>
        </div>

        <select
          value={selectedEventId}
          onChange={(e) => setSelectedEventId(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold outline-none dark:border-slate-700 dark:bg-slate-900"
        >
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.code} — {ev.name}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
        </div>
      ) : events.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Belum ada acara terdaftar"
          description="Buat acara terlebih dahulu di menu Manajemen Acara untuk melihat statistik dan mengekspor laporan."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard title="Wali Terdaftar" value={formatNumber(stats?.total_registered)} accent="sky" />
            <StatCard title="Wali Hadir" value={formatNumber(stats?.total_present)} accent="emerald" />
            <StatCard title="Belum Hadir" value={formatNumber(stats?.total_absent)} accent="rose" />
            <StatCard title="Persentase" value={`${stats?.percentage ?? 0}%`} accent="gold" />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-emerald-700" />
                <h3 className="text-sm font-bold">Ekspor Laporan Kehadiran (Sudah Hadir)</h3>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Berisi seluruh wali yang telah melakukan check-in lengkap dengan waktu WIB, pos, dan petugas.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => handleExport('excel', 'attendance')}
                  disabled={exporting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Export Excel (.xlsx)
                </button>
                <button
                  onClick={() => handleExport('pdf', 'attendance')}
                  disabled={exporting}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FileText className="h-4 w-4 text-rose-600" />
                  Export PDF
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-amber-600" />
                <h3 className="text-sm font-bold">Ekspor Daftar Belum Hadir</h3>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Berisi daftar wali terdaftar yang belum tercatat hadir untuk tindak lanjut panitia.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => handleExport('excel', 'absent')}
                  disabled={exporting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Export Excel (.xlsx)
                </button>
                <button
                  onClick={() => handleExport('pdf', 'absent')}
                  disabled={exporting}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FileText className="h-4 w-4 text-rose-600" />
                  Export PDF
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
