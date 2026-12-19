import { useEffect, useState, useCallback } from 'react';
import { ClipboardCheck, Search, Edit3, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { ROLES } from '@/lib/permissions';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pagination } from '@/components/ui/Pagination';
import { toast } from '@/stores/toastStore';
import { formatDateTimeWIB, formatRelation } from '@/utils/formatters';
import { fetchAllPages } from '@/utils/supabasePagination';

const PAGE_SIZE = 50;

export function AttendanceListPage() {
  const roleCode = useAuthStore((s) => s.roleCode);
  const canCorrect = [ROLES.SUPER_ADMIN, ROLES.EVENT_ADMIN].includes(roleCode);

  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const [correctModal, setCorrectModal] = useState(null);
  const [newStatus, setNewStatus] = useState('corrected');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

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

  const loadAttendance = useCallback(async () => {
    if (!selectedEventId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchAllPages(() =>
        supabase
          .from('attendance')
          .select(`
            id, checked_in_at, method, status, override_reason,
            guardians!inner(id, full_name, relation_to_family, phone),
            families!inner(id, family_code, head_name, region),
            checkin_locations(name),
            profiles:checked_in_by(full_name)
          `)
          .eq('event_id', selectedEventId)
          .order('checked_in_at', { ascending: false })
      );
      setRows(data);
    } catch (err) {
      toast.error('Gagal memuat daftar kehadiran', err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedEventId]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  const handleCorrection = async (e) => {
    e.preventDefault();
    if (!correctModal || !reason.trim()) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc('correct_attendance_record', {
        p_attendance_id: correctModal.id,
        p_new_status: newStatus,
        p_reason: reason.trim(),
      });
      if (error) throw error;
      toast.success('Kehadiran dikoreksi', 'Perubahan tercatat di audit log.');
      setCorrectModal(null);
      setReason('');
      loadAttendance();
    } catch (err) {
      toast.error('Gagal koreksi kehadiran', err.message);
    } finally {
      setSaving(false);
    }
  };

  const filtered = rows.filter((r) => {
    if (methodFilter !== 'ALL' && r.method !== methodFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        r.guardians?.full_name?.toLowerCase().includes(q) ||
        r.families?.family_code?.toLowerCase().includes(q) ||
        r.families?.head_name?.toLowerCase().includes(q) ||
        r.checkin_locations?.name?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Daftar Kehadiran Wali Santri
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Catatan kehadiran per individu wali pada masing-masing acara.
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

      <div className="grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative sm:col-span-2">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama wali, kode keluarga, atau pos registrasi..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs outline-none focus:border-emerald-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="ALL">Semua Metode Scan</option>
          <option value="camera">Kamera HP</option>
          <option value="usb_scanner">Scanner USB/Bluetooth</option>
          <option value="manual_override">Manual Override</option>
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="Belum ada catatan kehadiran" />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-3">Waktu Check-in</th>
                  <th className="px-4 py-3">Nama Wali</th>
                  <th className="px-4 py-3">Keluarga</th>
                  <th className="px-4 py-3">Pos & Petugas</th>
                  <th className="px-4 py-3">Metode</th>
                  <th className="px-4 py-3">Status</th>
                  {canCorrect && <th className="px-4 py-3 text-right">Koreksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {formatDateTimeWIB(r.checked_in_at)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {r.guardians?.full_name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatRelation(r.guardians?.relation_to_family)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        {r.families?.family_code}
                      </p>
                      <p className="text-[11px] text-slate-500">{r.families?.head_name}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{r.checkin_locations?.name || '-'}</p>
                      <p className="text-[11px] text-slate-500">{r.profiles?.full_name || '-'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] dark:bg-slate-800">
                        {r.method}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          r.status === 'present'
                            ? 'bg-emerald-50 text-emerald-700'
                            : r.status === 'corrected'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {r.status === 'present'
                          ? 'Hadir'
                          : r.status === 'corrected'
                          ? 'Dikoreksi'
                          : 'Dibatalkan'}
                      </span>
                    </td>
                    {canCorrect && (
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => {
                            setCorrectModal(r);
                            setNewStatus(r.status === 'cancelled' ? 'present' : 'cancelled');
                            setReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700"
                        >
                          <Edit3 className="h-3 w-3" />
                          Koreksi
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={safePage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
        </div>
      )}

      <Modal
        open={Boolean(correctModal)}
        onClose={() => setCorrectModal(null)}
        title={`Koreksi Kehadiran: ${correctModal?.guardians?.full_name || ''}`}
        subtitle="Semua koreksi memerlukan alasan dan otomatis dicatat ke Audit Log."
      >
        <form onSubmit={handleCorrection} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Status Baru</label>
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="present">Hadir (Present)</option>
              <option value="corrected">Dikoreksi (Corrected)</option>
              <option value="cancelled">Dibatalkan (Cancelled)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Alasan Koreksi *</label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Salah pilih individu wali saat scan keluarga"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none dark:border-slate-700 dark:bg-slate-800"
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCorrectModal(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-amber-600 px-4 py-2 font-bold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Koreksi'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
