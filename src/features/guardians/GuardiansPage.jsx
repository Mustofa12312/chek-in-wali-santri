import { useEffect, useState, useCallback } from 'react';
import { UserCheck, Plus, Search, Edit2, Power, Trash2, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pagination } from '@/components/ui/Pagination';
import { toast } from '@/stores/toastStore';
import { formatRelation } from '@/utils/formatters';
import { fetchAllPages } from '@/utils/supabasePagination';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';

const PAGE_SIZE = 50;

const EMPTY_FORM = {
  family_id: '',
  full_name: '',
  relation_to_family: 'ayah',
  gender: 'L',
  identity_number: '',
  phone: '',
  email: '',
};

export function GuardiansPage() {
  const [guardians, setGuardians] = useState([]);
  const [families, setFamilies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [relationFilter, setRelationFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const debouncedSearch = useDebouncedValue(search, 250);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [gData, fData] = await Promise.all([
        fetchAllPages(() =>
          supabase
            .from('guardians')
            .select(`
              *,
              families(id, family_code, head_name, region),
              student_guardians(students(id, nis, full_name, class_name))
            `)
            .is('deleted_at', null)
            .order('full_name', { ascending: true })
        ),
        fetchAllPages(() =>
          supabase
            .from('families')
            .select('id, family_code, head_name')
            .is('deleted_at', null)
            .eq('is_active', true)
            .order('family_code', { ascending: true })
        ),
      ]);
      setGuardians(gData);
      setFamilies(fData);
    } catch (err) {
      toast.error('Gagal memuat data wali', err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = guardians.filter((g) => {
    if (relationFilter !== 'ALL' && g.relation_to_family !== relationFilter) return false;
    if (debouncedSearch.trim()) {
      const q = debouncedSearch.toLowerCase();
      const studentHit = (g.student_guardians || []).some(
        (sg) =>
          sg.students?.full_name?.toLowerCase().includes(q) ||
          sg.students?.nis?.toLowerCase().includes(q)
      );
      return (
        g.full_name?.toLowerCase().includes(q) ||
        g.phone?.toLowerCase().includes(q) ||
        g.identity_number?.toLowerCase().includes(q) ||
        g.families?.family_code?.toLowerCase().includes(q) ||
        g.families?.head_name?.toLowerCase().includes(q) ||
        studentHit
      );
    }
    return true;
  });

  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, family_id: families[0]?.id || '' });
    setModalOpen(true);
  };

  const openEdit = (g) => {
    setEditing(g);
    setForm({
      family_id: g.family_id || '',
      full_name: g.full_name || '',
      relation_to_family: g.relation_to_family || 'wali',
      gender: g.gender || 'L',
      identity_number: g.identity_number || '',
      phone: g.phone || '',
      email: g.email || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.family_id || !form.full_name.trim()) {
      toast.warning('Validasi', 'Keluarga dan nama wali wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        family_id: form.family_id,
        full_name: form.full_name.trim(),
        relation_to_family: form.relation_to_family,
        gender: form.gender || null,
        identity_number: form.identity_number.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from('guardians').update(payload).eq('id', editing.id);
        if (error) throw error;
        await supabase.rpc('write_audit_log', {
          p_action: 'UPDATE_GUARDIAN',
          p_entity_type: 'guardians',
          p_entity_id: editing.id,
          p_summary: `Memperbarui wali ${payload.full_name} (${payload.relation_to_family})`,
          p_metadata: payload,
        });
        toast.success('Data wali diperbarui', payload.full_name);
      } else {
        const { data: created, error } = await supabase
          .from('guardians')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        await supabase.rpc('write_audit_log', {
          p_action: 'CREATE_GUARDIAN',
          p_entity_type: 'guardians',
          p_entity_id: created?.id || null,
          p_summary: `Menambahkan wali ${payload.full_name} (${payload.relation_to_family})`,
          p_metadata: payload,
        });
        toast.success('Wali ditambahkan', payload.full_name);
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error('Gagal menyimpan wali', err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (g) => {
    try {
      const next = !g.is_active;
      const { error } = await supabase.from('guardians').update({ is_active: next }).eq('id', g.id);
      if (error) throw error;
      await supabase.rpc('write_audit_log', {
        p_action: next ? 'ACTIVATE_GUARDIAN' : 'DEACTIVATE_GUARDIAN',
        p_entity_type: 'guardians',
        p_entity_id: g.id,
        p_summary: `${next ? 'Mengaktifkan' : 'Menonaktifkan'} wali ${g.full_name} (riwayat kehadiran tetap terjaga)`,
        p_metadata: { is_active: next },
      });
      toast.success(next ? 'Wali diaktifkan' : 'Wali dinonaktifkan', g.full_name);
      loadData();
    } catch (err) {
      toast.error('Gagal mengubah status', err.message);
    }
  };

  const confirmSoftDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.rpc('soft_delete_guardian', {
        p_guardian_id: deleteTarget.id,
        p_reason: 'Dihapus melalui halaman Data Wali',
      });
      if (error) throw error;
      toast.success('Wali dihapus', deleteTarget.full_name);
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error('Gagal menghapus wali', err.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Data Individu Wali Santri
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kehadiran dicatat per individu wali. Menonaktifkan wali tidak menghapus riwayat kehadiran terdahulu.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-900"
        >
          <Plus className="h-4 w-4" />
          Tambah Wali
        </button>
      </div>

      <div className="grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative sm:col-span-2">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama wali, NIK, nomor HP, kode keluarga, atau NIS santri..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs outline-none focus:border-emerald-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <select
          value={relationFilter}
          onChange={(e) => setRelationFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="ALL">Semua Hubungan</option>
          <option value="ayah">Ayah</option>
          <option value="ibu">Ibu</option>
          <option value="wali">Wali</option>
          <option value="saudara">Saudara</option>
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={UserCheck} title="Data wali tidak ditemukan" />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Nama Wali</th>
                  <th className="px-4 py-3">Hubungan</th>
                  <th className="px-4 py-3">Keluarga</th>
                  <th className="px-4 py-3">Santri Terkait</th>
                  <th className="px-4 py-3">Telepon</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900 dark:text-white">{g.full_name}</p>
                      {g.identity_number && (
                        <p className="font-mono text-[10px] text-slate-400">ID: {g.identity_number}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        {formatRelation(g.relation_to_family)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        {g.families?.family_code}
                      </p>
                      <p className="text-[11px] text-slate-500">{g.families?.head_name}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {(g.student_guardians || []).map((sg) => (
                          <span
                            key={sg.students?.id}
                            className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] dark:bg-slate-800"
                          >
                            {sg.students?.full_name} ({sg.students?.nis})
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {g.phone || '-'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          g.is_active
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {g.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => openEdit(g)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-700 dark:hover:bg-slate-800"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => toggleActive(g)}
                          className={`rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                            g.is_active ? 'text-amber-600' : 'text-emerald-600'
                          }`}
                          title={g.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(g)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          title="Hapus Wali (Soft Delete)"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={safePage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Data Wali' : 'Tambah Wali Santri'}
      >
        <form onSubmit={handleSave} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Keluarga *</label>
            <select
              value={form.family_id}
              onChange={(e) => setForm({ ...form, family_id: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              required
            >
              <option value="">-- Pilih Keluarga --</option>
              {families.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.family_code} — {f.head_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Nama Lengkap Wali *</label>
            <input
              type="text"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Hubungan *</label>
              <select
                value={form.relation_to_family}
                onChange={(e) => setForm({ ...form, relation_to_family: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="ayah">Ayah</option>
                <option value="ibu">Ibu</option>
                <option value="wali">Wali</option>
                <option value="saudara">Saudara</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Jenis Kelamin</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">NIK / Identitas Unik</label>
              <input
                type="text"
                value={form.identity_number}
                onChange={(e) => setForm({ ...form, identity_number: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Nomor Telepon</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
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
              {saving ? 'Menyimpan...' : 'Simpan Wali'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Soft Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Hapus Data Wali?"
        subtitle="Tindakan ini aman (soft delete): riwayat kehadiran terdahulu tetap terjaga."
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            Wali <strong>{deleteTarget?.full_name}</strong> akan disembunyikan dari daftar aktif tanpa menghapus catatan kehadirannya.
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={confirmSoftDelete}
              className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {deleting ? 'Menghapus...' : 'Ya, Hapus Wali'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
