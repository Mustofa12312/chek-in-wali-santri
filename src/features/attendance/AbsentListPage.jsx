import { useEffect, useState, useCallback } from 'react';
import * as XLSX from 'xlsx';
import { UserX, Search, Download, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pagination } from '@/components/ui/Pagination';
import { toast } from '@/stores/toastStore';
import { formatRelation, formatNumber } from '@/utils/formatters';
import { fetchAllPages } from '@/utils/supabasePagination';

const PAGE_SIZE = 50;

export function AbsentListPage() {
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [absentRows, setAbsentRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  useEffect(() => {
    supabase
      .from('events')
      .select('id, code, name, status')
      .order('start_date', { ascending: true })
      .then(({ data }) => {
        setEvents(data || []);
        const active = (data || []).find((e) => e.status === 'active') || data?.[0];
        if (active) setSelectedEventId(active.id);
      });
  }, []);

  const loadAbsent = useCallback(async () => {
    if (!selectedEventId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [eligible, present] = await Promise.all([
        fetchAllPages(() =>
          supabase
            .from('event_guardians')
            .select(`
              guardian_id,
              guardians!inner(
                id, full_name, relation_to_family, phone, is_active, deleted_at,
                families!inner(id, family_code, head_name, region, group_name)
              )
            `)
            .eq('event_id', selectedEventId)
            .eq('is_eligible', true)
        ),
        fetchAllPages(() =>
          supabase
            .from('attendance')
            .select('guardian_id')
            .eq('event_id', selectedEventId)
            .neq('status', 'cancelled')
        ),
      ]);

      const presentSet = new Set(present.map((p) => p.guardian_id));
      const list = (eligible || [])
        .filter((e) => e.guardians?.is_active && !e.guardians?.deleted_at && !presentSet.has(e.guardian_id))
        .map((e) => ({
          id: e.guardian_id,
          full_name: e.guardians.full_name,
          relation: e.guardians.relation_to_family,
          phone: e.guardians.phone,
          family_code: e.guardians.families.family_code,
          family_name: e.guardians.families.head_name,
          region: e.guardians.families.region,
          group_name: e.guardians.families.group_name,
        }));

      setAbsentRows(list);
    } catch (err) {
      toast.error('Gagal memuat daftar belum hadir', err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedEventId]);

  useEffect(() => {
    loadAbsent();
  }, [loadAbsent]);

  const regions = [...new Set(absentRows.map((r) => r.region).filter(Boolean))].sort();

  const filtered = absentRows.filter((r) => {
    if (regionFilter !== 'ALL' && r.region !== regionFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        r.full_name?.toLowerCase().includes(q) ||
        r.family_code?.toLowerCase().includes(q) ||
        r.family_name?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const exportQuickExcel = () => {
    const ws = XLSX.utils.json_to_sheet(
      filtered.map((r) => ({
        Kode_Keluarga: r.family_code,
        Nama_Keluarga: r.family_name,
        Nama_Wali: r.full_name,
        Hubungan: formatRelation(r.relation),
        Telepon: r.phone || '-',
        Wilayah: r.region || '-',
        Kelompok: r.group_name || '-',
        Status: 'Belum Hadir',
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Belum_Hadir');
    XLSX.writeFile(wb, 'Daftar_Wali_Belum_Hadir.xlsx');
    toast.success('Excel diunduh', `${filtered.length} wali belum hadir.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Daftar Wali Belum Hadir ({formatNumber(filtered.length)})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Dihitung berdasarkan individu wali yang berhak hadir namun belum tercatat check-in pada acara terpilih.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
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
          <button
            onClick={exportQuickExcel}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Unduh Excel
          </button>
        </div>
      </div>

      <div className="grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative sm:col-span-2">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama wali atau keluarga..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs outline-none focus:border-emerald-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <select
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="ALL">Semua Wilayah</option>
          {regions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={UserX}
          title="Semua wali terdaftar sudah hadir"
          description="Tidak ada wali yang berstatus belum hadir untuk filter ini."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-3">Kode Keluarga</th>
                  <th className="px-4 py-3">Nama Keluarga</th>
                  <th className="px-4 py-3">Nama Wali</th>
                  <th className="px-4 py-3">Hubungan</th>
                  <th className="px-4 py-3">Telepon</th>
                  <th className="px-4 py-3">Wilayah / Kelompok</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                      {r.family_code}
                    </td>
                    <td className="px-4 py-3 font-medium">{r.family_name}</td>
                    <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                      {r.full_name}
                    </td>
                    <td className="px-4 py-3">{formatRelation(r.relation)}</td>
                    <td className="px-4 py-3 text-slate-500">{r.phone || '-'}</td>
                    <td className="px-4 py-3 text-slate-500">
                      {r.region || '-'} · {r.group_name || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={safePage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
