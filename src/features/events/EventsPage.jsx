import { useEffect, useState, useCallback } from 'react';
import {
  CalendarDays,
  Plus,
  Edit2,
  MapPin,
  Users,
  CheckCircle2,
  XCircle,
  Loader2,
  Search,
  Power,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { isSuperAdmin } from '@/lib/permissions';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pagination } from '@/components/ui/Pagination';
import { toast } from '@/stores/toastStore';
import { formatDateTimeWIB, getEventStatusMeta, formatRelation } from '@/utils/formatters';
import { fetchAllPages } from '@/utils/supabasePagination';

const ELIG_PAGE_SIZE = 50;

function toLocalInputValue(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const EMPTY_EVENT = {
  code: '',
  name: '',
  description: '',
  start_date: '',
  end_date: '',
  checkin_open_at: '',
  checkin_close_at: '',
  location: '',
  status: 'draft',
};

export function EventsPage() {
  const roleCode = useAuthStore((s) => s.roleCode);
  const canEdit = isSuperAdmin(roleCode);

  const [events, setEvents] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_EVENT);
  const [saving, setSaving] = useState(false);

  // Pos Registrasi modal
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState(null);
  const [locForm, setLocForm] = useState({ code: '', name: '', event_id: '', description: '' });

  // Event Guardians Eligibility modal
  const [eligEvent, setEligEvent] = useState(null);
  const [eligList, setEligList] = useState([]);
  const [eligSearch, setEligSearch] = useState('');
  const [eligPage, setEligPage] = useState(1);
  const [eligLoading, setEligLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: evData, error: evErr }, { data: locData, error: locErr }] = await Promise.all([
        supabase.from('events').select('*').order('start_date', { ascending: true }),
        supabase
          .from('checkin_locations')
          .select('*, events(name, code)')
          .order('code', { ascending: true }),
      ]);
      if (evErr) throw evErr;
      if (locErr) throw locErr;
      setEvents(evData || []);
      setLocations(locData || []);
    } catch (err) {
      toast.error('Gagal memuat data acara', err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    const today = new Date().toISOString().slice(0, 10);
    setEditing(null);
    setForm({
      ...EMPTY_EVENT,
      code: `M2A-${String(events.length + 1).padStart(2, '0')}`,
      start_date: today,
      end_date: today,
      checkin_open_at: `${today}T07:00`,
      checkin_close_at: `${today}T17:00`,
    });
    setModalOpen(true);
  };

  const openEdit = (ev) => {
    setEditing(ev);
    setForm({
      code: ev.code || '',
      name: ev.name || '',
      description: ev.description || '',
      start_date: ev.start_date || '',
      end_date: ev.end_date || '',
      checkin_open_at: toLocalInputValue(ev.checkin_open_at),
      checkin_close_at: toLocalInputValue(ev.checkin_close_at),
      location: ev.location || '',
      status: ev.status || 'draft',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        description: form.description.trim() || null,
        start_date: form.start_date,
        end_date: form.end_date,
        checkin_open_at: new Date(form.checkin_open_at).toISOString(),
        checkin_close_at: new Date(form.checkin_close_at).toISOString(),
        location: form.location.trim(),
        status: form.status,
      };
      if (editing) {
        const { error } = await supabase.from('events').update(payload).eq('id', editing.id);
        if (error) throw error;
        await supabase.rpc('write_audit_log', {
          p_action: 'UPDATE_EVENT',
          p_entity_type: 'events',
          p_entity_id: editing.id,
          p_summary: `Memperbarui acara ${payload.name} (${payload.status})`,
          p_metadata: payload,
        });
        toast.success('Acara diperbarui', payload.name);
      } else {
        const { data: created, error } = await supabase.from('events').insert(payload).select('*').single();
        if (error) throw error;
        await supabase.rpc('write_audit_log', {
          p_action: 'CREATE_EVENT',
          p_entity_type: 'events',
          p_entity_id: created.id,
          p_summary: `Membuat acara ${payload.name} (${payload.code})`,
          p_metadata: payload,
        });
        toast.success('Acara dibuat', 'Semua wali aktif otomatis terdaftar sebagai peserta.');
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error('Gagal menyimpan acara', err.message);
    } finally {
      setSaving(false);
    }
  };

  const openCreateLocation = () => {
    setEditingLoc(null);
    setLocForm({ code: '', name: '', event_id: '', description: '' });
    setLocModalOpen(true);
  };

  const openEditLocation = (loc) => {
    setEditingLoc(loc);
    setLocForm({
      code: loc.code || '',
      name: loc.name || '',
      event_id: loc.event_id || '',
      description: loc.description || '',
    });
    setLocModalOpen(true);
  };

  const handleSaveLocation = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        code: locForm.code.trim().toUpperCase(),
        name: locForm.name.trim(),
        event_id: locForm.event_id || null,
        description: locForm.description.trim() || null,
      };
      if (editingLoc) {
        const { error } = await supabase.from('checkin_locations').update(payload).eq('id', editingLoc.id);
        if (error) throw error;
        await supabase.rpc('write_audit_log', {
          p_action: 'UPDATE_LOCATION',
          p_entity_type: 'checkin_locations',
          p_entity_id: editingLoc.id,
          p_summary: `Memperbarui pos registrasi ${payload.name} (${payload.code})`,
          p_metadata: payload,
        });
        toast.success('Pos registrasi diperbarui', payload.name);
      } else {
        const { data: created, error } = await supabase
          .from('checkin_locations')
          .insert({ ...payload, is_active: true })
          .select('*')
          .single();
        if (error) throw error;
        await supabase.rpc('write_audit_log', {
          p_action: 'CREATE_LOCATION',
          p_entity_type: 'checkin_locations',
          p_entity_id: created.id,
          p_summary: `Menambah pos registrasi ${payload.name} (${payload.code})`,
          p_metadata: payload,
        });
        toast.success('Pos registrasi ditambahkan', payload.name);
      }
      setLocForm({ code: '', name: '', event_id: '', description: '' });
      setEditingLoc(null);
      setLocModalOpen(false);
      loadData();
    } catch (err) {
      toast.error('Gagal menyimpan pos', err.message);
    }
  };

  const toggleLocationActive = async (loc) => {
    const next = !loc.is_active;
    try {
      const { error } = await supabase
        .from('checkin_locations')
        .update({ is_active: next })
        .eq('id', loc.id);
      if (error) throw error;
      await supabase.rpc('write_audit_log', {
        p_action: next ? 'ACTIVATE_LOCATION' : 'DEACTIVATE_LOCATION',
        p_entity_type: 'checkin_locations',
        p_entity_id: loc.id,
        p_summary: `${next ? 'Mengaktifkan' : 'Menonaktifkan'} pos ${loc.name} (${loc.code})`,
        p_metadata: { is_active: next },
      });
      toast.success(next ? 'Pos diaktifkan' : 'Pos dinonaktifkan', loc.name);
      loadData();
    } catch (err) {
      toast.error('Gagal mengubah status pos', err.message);
    }
  };

  const openEligibility = async (ev) => {
    setEligEvent(ev);
    setEligSearch('');
    setEligPage(1);
    setEligLoading(true);
    try {
      const data = await fetchAllPages(() =>
        supabase
          .from('event_guardians')
          .select(`
            id, is_eligible, exclusion_reason,
            guardians!inner(id, full_name, relation_to_family, is_active, families(family_code, head_name))
          `)
          .eq('event_id', ev.id)
          .order('created_at', { ascending: true })
      );
      setEligList(data);
    } catch (err) {
      toast.error('Gagal memuat peserta acara', err.message);
    } finally {
      setEligLoading(false);
    }
  };

  const toggleEligibility = async (row) => {
    const next = !row.is_eligible;
    try {
      const { error } = await supabase
        .from('event_guardians')
        .update({
          is_eligible: next,
          exclusion_reason: next ? null : 'Dikecualikan oleh Admin',
        })
        .eq('id', row.id);
      if (error) throw error;
      await supabase.rpc('write_audit_log', {
        p_action: next ? 'ENABLE_EVENT_GUARDIAN' : 'EXCLUDE_EVENT_GUARDIAN',
        p_entity_type: 'event_guardians',
        p_entity_id: row.id,
        p_summary: `${next ? 'Mengikutsertakan' : 'Mengecualikan'} wali ${row.guardians?.full_name || ''} pada acara ${eligEvent?.code || ''}`,
        p_metadata: { event_id: eligEvent?.id, guardian_id: row.guardians?.id, is_eligible: next },
      });
      setEligList((prev) =>
        prev.map((item) => (item.id === row.id ? { ...item, is_eligible: next } : item))
      );
      toast.success(next ? 'Peserta diaktifkan' : 'Peserta dikecualikan', row.guardians?.full_name);
    } catch (err) {
      toast.error('Gagal memperbarui kelayakan', err.message);
    }
  };

  const filteredElig = eligList.filter((item) => {
    if (!eligSearch.trim()) return true;
    const q = eligSearch.toLowerCase();
    return (
      item.guardians?.full_name?.toLowerCase().includes(q) ||
      item.guardians?.families?.family_code?.toLowerCase().includes(q) ||
      item.guardians?.families?.head_name?.toLowerCase().includes(q)
    );
  });

  const safeEligPage = Math.min(eligPage, Math.max(1, Math.ceil(filteredElig.length / ELIG_PAGE_SIZE)));
  const pagedElig = filteredElig.slice((safeEligPage - 1) * ELIG_PAGE_SIZE, safeEligPage * ELIG_PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Manajemen Acara & Pos Registrasi
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Atur rangkaian acara Milad 2 Abad, jam buka check-in, kelayakan peserta, dan pos registrasi.
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={openCreateLocation}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <MapPin className="h-4 w-4 text-amber-600" />
              Tambah Pos
            </button>
            <button
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-900"
            >
              <Plus className="h-4 w-4" />
              Buat Acara Baru
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
        </div>
      ) : events.length === 0 ? (
        <EmptyState icon={CalendarDays} title="Belum ada acara terdaftar" />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {events.map((ev) => {
            const meta = getEventStatusMeta(ev.status);
            return (
              <div
                key={ev.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                        {ev.code}
                      </span>
                      <h3 className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-white">
                        {ev.name}
                      </h3>
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.className}`}>
                      {meta.label}
                    </span>
                  </div>

                  {ev.description && (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{ev.description}</p>
                  )}

                  <div className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-950/60">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Lokasi:</span>
                      <span className="font-semibold">{ev.location}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Check-in Buka:</span>
                      <span className="font-mono text-[11px] font-medium">
                        {formatDateTimeWIB(ev.checkin_open_at)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Check-in Tutup:</span>
                      <span className="font-mono text-[11px] font-medium">
                        {formatDateTimeWIB(ev.checkin_close_at)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <button
                    onClick={() => openEligibility(ev)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Users className="h-3.5 w-3.5 text-emerald-700" />
                    Peserta Acara
                  </button>
                  {canEdit && (
                    <button
                      onClick={() => openEdit(ev)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      Edit & Status
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Check-in Locations Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Daftar Pos Registrasi ({locations.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-bold text-slate-500 uppercase dark:bg-slate-950/60">
              <tr>
                <th className="px-4 py-2.5">Kode Pos</th>
                <th className="px-4 py-2.5">Nama Pos</th>
                <th className="px-4 py-2.5">Acara Terkait</th>
                <th className="px-4 py-2.5">Keterangan</th>
                <th className="px-4 py-2.5">Status</th>
                {canEdit && <th className="px-4 py-2.5 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {locations.map((loc) => (
                <tr key={loc.id}>
                  <td className="px-4 py-2.5 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {loc.code}
                  </td>
                  <td className="px-4 py-2.5 font-bold">{loc.name}</td>
                  <td className="px-4 py-2.5 text-slate-500">
                    {loc.events ? `${loc.events.code} — ${loc.events.name}` : 'Semua Acara (Global)'}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">{loc.description || '-'}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        loc.is_active
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {loc.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  {canEdit && (
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => openEditLocation(loc)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-700 dark:hover:bg-slate-800"
                          title="Edit Pos"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => toggleLocationActive(loc)}
                          className={`rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                            loc.is_active ? 'text-amber-600' : 'text-emerald-600'
                          }`}
                          title={loc.is_active ? 'Nonaktifkan Pos' : 'Aktifkan Pos'}
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create/Edit Event Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Acara' : 'Buat Acara Baru'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Kode Acara *</label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
                required
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Status Acara *</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="draft">Draft</option>
                <option value="scheduled">Terjadwal (Scheduled)</option>
                <option value="active">Aktif / Dibuka</option>
                <option value="completed">Selesai</option>
                <option value="cancelled">Dibatalkan</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Nama Acara *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Lokasi Kegiatan *</label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Tanggal Mulai *</label>
              <input
                type="date"
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
                required
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Tanggal Selesai *</label>
              <input
                type="date"
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Jam Buka Check-in *</label>
              <input
                type="datetime-local"
                value={form.checkin_open_at}
                onChange={(e) => setForm({ ...form, checkin_open_at: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
                required
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Jam Tutup Check-in *</label>
              <input
                type="datetime-local"
                value={form.checkin_close_at}
                onChange={(e) => setForm({ ...form, checkin_close_at: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
                required
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Deskripsi</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-emerald-800 px-4 py-2 font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Acara'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add/Edit Location Modal */}
      <Modal
        open={locModalOpen}
        onClose={() => {
          setLocModalOpen(false);
          setEditingLoc(null);
        }}
        title={editingLoc ? 'Edit Pos Registrasi' : 'Tambah Pos Registrasi'}
      >
        <form onSubmit={handleSaveLocation} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Kode Pos *</label>
            <input
              type="text"
              value={locForm.code}
              onChange={(e) => setLocForm({ ...locForm, code: e.target.value })}
              placeholder="POS-BARAT"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Nama Pos *</label>
            <input
              type="text"
              value={locForm.name}
              onChange={(e) => setLocForm({ ...locForm, name: e.target.value })}
              placeholder="Pos Gerbang Barat"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Acara Terkait (Opsional)</label>
            <select
              value={locForm.event_id}
              onChange={(e) => setLocForm({ ...locForm, event_id: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">Berlaku untuk Semua Acara</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.code} — {ev.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLocModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-800 px-4 py-2 font-bold text-white hover:bg-emerald-900"
            >
              Simpan Pos
            </button>
          </div>
        </form>
      </Modal>

      {/* Event Guardian Eligibility Modal */}
      <Modal
        open={Boolean(eligEvent)}
        onClose={() => setEligEvent(null)}
        title={`Kelayakan Peserta: ${eligEvent?.name || ''}`}
        subtitle="Semua wali aktif otomatis menjadi peserta acara. Anda dapat mengecualikan wali tertentu jika diperlukan."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-3 text-xs">
          <div className="relative">
            <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={eligSearch}
              onChange={(e) => setEligSearch(e.target.value)}
              placeholder="Cari nama wali atau keluarga..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          {eligLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                {pagedElig.map((item) => (
                <div key={item.id} className="flex items-center justify-between px-3.5 py-2.5">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {item.guardians?.full_name} ({formatRelation(item.guardians?.relation_to_family)})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {item.guardians?.families?.family_code} — {item.guardians?.families?.head_name}
                    </p>
                  </div>
                  <button
                    onClick={() => toggleEligibility(item)}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                      item.is_eligible
                        ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                    }`}
                  >
                    {item.is_eligible ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Berhak Hadir
                      </>
                    ) : (
                      <>
                        <XCircle className="h-3.5 w-3.5" />
                        Dikecualikan
                      </>
                    )}
                  </button>
                </div>
              ))}
              </div>
              <Pagination
                page={safeEligPage}
                pageSize={ELIG_PAGE_SIZE}
                total={filteredElig.length}
                onPageChange={setEligPage}
              />
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
