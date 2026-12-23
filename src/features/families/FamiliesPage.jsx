import { useEffect, useState, useCallback } from 'react';
import {
  Users,
  Plus,
  Search,
  Edit2,
  GitMerge,
  Power,
  QrCode,
  Loader2,
  UserCheck,
  GraduationCap,
  Trash2,
} from 'lucide-react';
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
  family_code: '',
  head_name: '',
  region: '',
  group_name: '',
  phone: '',
  address: '',
  notes: '',
};

export function FamiliesPage() {
  const [families, setFamilies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('active');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [detailFamily, setDetailFamily] = useState(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSource, setMergeSource] = useState('');
  const [mergeTarget, setMergeTarget] = useState('');
  const [merging, setMerging] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const debouncedSearch = useDebouncedValue(search, 250);

  const fetchFamilies = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAllPages(() =>
        supabase
          .from('families')
          .select(`
            *,
            guardians(id, full_name, relation_to_family, phone, is_active, deleted_at,
              student_guardians(students(id, nis, full_name, class_name))
            ),
            family_qr_codes(id, token, status, issued_at)
          `)
          .is('deleted_at', null)
          .order('family_code', { ascending: true })
      );
      setFamilies(data);
    } catch (err) {
      toast.error('Gagal memuat data keluarga', err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFamilies();
  }, [fetchFamilies]);

  const regions = [...new Set(families.map((f) => f.region).filter(Boolean))].sort();

  const filtered = families.filter((f) => {
    if (statusFilter === 'active' && !f.is_active) return false;
    if (statusFilter === 'inactive' && f.is_active) return false;
    if (regionFilter !== 'ALL' && f.region !== regionFilter) return false;
    if (debouncedSearch.trim()) {
      const q = debouncedSearch.toLowerCase();
      const guardianMatch = (f.guardians || []).some((g) => g.full_name?.toLowerCase().includes(q));
      const studentMatch = (f.guardians || []).some((g) =>
        (g.student_guardians || []).some(
          (sg) =>
            sg.students?.full_name?.toLowerCase().includes(q) ||
            sg.students?.nis?.toLowerCase().includes(q)
        )
      );
      return (
        f.family_code?.toLowerCase().includes(q) ||
        f.head_name?.toLowerCase().includes(q) ||
        f.region?.toLowerCase().includes(q) ||
        f.group_name?.toLowerCase().includes(q) ||
        guardianMatch ||
        studentMatch
      );
    }
    return true;
  });

  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      family_code: `KEL-${String(families.length + 1).padStart(4, '0')}`,
    });
    setModalOpen(true);
  };

  const openEdit = (fam) => {
    setEditing(fam);
    setForm({
      family_code: fam.family_code || '',
      head_name: fam.head_name || '',
      region: fam.region || '',
      group_name: fam.group_name || '',
      phone: fam.phone || '',
      address: fam.address || '',
      notes: fam.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.family_code.trim() || !form.head_name.trim()) {
      toast.warning('Validasi', 'Nomor keluarga dan nama kepala keluarga wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        family_code: form.family_code.trim().toUpperCase(),
        head_name: form.head_name.trim(),
        region: form.region.trim() || null,
        group_name: form.group_name.trim() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
      };

      if (editing) {
        const { error } = await supabase.from('families').update(payload).eq('id', editing.id);
        if (error) throw error;
        await supabase.rpc('write_audit_log', {
          p_action: 'UPDATE_FAMILY',
          p_entity_type: 'families',
          p_entity_id: editing.id,
          p_summary: `Memperbarui keluarga ${payload.head_name} (${payload.family_code})`,
          p_metadata: payload,
        });
        toast.success('Keluarga diperbarui', payload.head_name);
      } else {
        const { data: created, error } = await supabase
          .from('families')
          .insert(payload)
          .select('*')
          .single();
        if (error) throw error;

        await supabase.rpc('generate_family_qr_token', {
          p_family_id: created.id,
          p_reason: 'Otomatis saat tambah keluarga',
        }).catch(() => {});

        await supabase.rpc('write_audit_log', {
          p_action: 'CREATE_FAMILY',
          p_entity_type: 'families',
          p_entity_id: created.id,
          p_summary: `Menambahkan keluarga ${payload.head_name} (${payload.family_code})`,
          p_metadata: payload,
        });
        toast.success('Keluarga ditambahkan', payload.head_name);
      }
      setModalOpen(false);
      fetchFamilies();
    } catch (err) {
      toast.error('Gagal menyimpan keluarga', err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (fam) => {
    try {
      const nextActive = !fam.is_active;
      const { error } = await supabase
        .from('families')
        .update({ is_active: nextActive })
        .eq('id', fam.id);
      if (error) throw error;
      await supabase.rpc('write_audit_log', {
        p_action: nextActive ? 'ACTIVATE_FAMILY' : 'DEACTIVATE_FAMILY',
        p_entity_type: 'families',
        p_entity_id: fam.id,
        p_summary: `${nextActive ? 'Mengaktifkan' : 'Menonaktifkan'} keluarga ${fam.head_name}`,
        p_metadata: { is_active: nextActive },
      });
      toast.success(nextActive ? 'Keluarga diaktifkan' : 'Keluarga dinonaktifkan', fam.head_name);
      fetchFamilies();
    } catch (err) {
      toast.error('Gagal mengubah status', err.message);
    }
  };

  const confirmSoftDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.rpc('soft_delete_family', {
        p_family_id: deleteTarget.id,
        p_reason: 'Dihapus melalui halaman Data Keluarga',
      });
      if (error) throw error;
      toast.success('Keluarga dihapus', `${deleteTarget.head_name} (${deleteTarget.family_code})`);
      setDeleteTarget(null);
      fetchFamilies();
    } catch (err) {
      toast.error('Gagal menghapus keluarga', err.message);
    } finally {
      setDeleting(false);
    }
  };

  const handleMerge = async (e) => {
    e.preventDefault();
    if (!mergeSource || !mergeTarget || mergeSource === mergeTarget) {
      toast.warning('Pilihan tidak valid', 'Pilih keluarga sumber dan tujuan yang berbeda.');
      return;
    }
    setMerging(true);
    try {
      const { data, error } = await supabase.rpc('merge_duplicate_families', {
        p_source_family_id: mergeSource,
        p_target_family_id: mergeTarget,
      });
      if (error) throw error;
      toast.success(
        'Penggabungan berhasil',
        `${data?.moved_guardians ?? 0} wali dipindahkan ke keluarga tujuan.`
      );
      setMergeOpen(false);
      setMergeSource('');
      setMergeTarget('');
      fetchFamilies();
    } catch (err) {
      toast.error('Gagal menggabungkan keluarga', err.message);
    } finally {
      setMerging(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Data Keluarga Wali Santri
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Entitas utama sistem: 1 Keluarga memiliki 1 QR Code permanen dan dapat menaungi beberapa wali & santri.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setMergeOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <GitMerge className="h-4 w-4 text-amber-600" />
            Gabung Duplikat
          </button>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-900"
          >
            <Plus className="h-4 w-4" />
            Tambah Keluarga
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative sm:col-span-2">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode keluarga, nama kepala, nama wali, atau NIS santri..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs outline-none focus:border-emerald-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <select
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="ALL">Semua Wilayah</option>
          {regions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="active">Status: Aktif</option>
          <option value="inactive">Status: Nonaktif</option>
          <option value="all">Semua Status</option>
        </select>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Belum ada data keluarga"
          description="Tambahkan keluarga baru atau import massal melalui file Excel/CSV."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Nama Keluarga</th>
                  <th className="px-4 py-3">Wilayah / Kelompok</th>
                  <th className="px-4 py-3">Anggota Wali</th>
                  <th className="px-4 py-3">QR Status</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.map((fam) => {
                  const activeGuardians = (fam.guardians || []).filter((g) => !g.deleted_at);
                  const activeQr = (fam.family_qr_codes || []).find((q) => q.status === 'active');
                  return (
                    <tr key={fam.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono font-semibold text-emerald-800 dark:text-emerald-400">
                        {fam.family_code}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => setDetailFamily(fam)}
                          className="text-left font-bold text-slate-900 hover:text-emerald-700 dark:text-white dark:hover:text-emerald-400"
                        >
                          {fam.head_name}
                        </button>
                        {fam.phone && (
                          <p className="text-[11px] text-slate-500">{fam.phone}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-700 dark:text-slate-300">
                          {fam.region || '-'}
                        </p>
                        <p className="text-[11px] text-slate-500">{fam.group_name || '-'}</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {activeGuardians.length === 0 ? (
                            <span className="text-slate-400">Belum ada wali</span>
                          ) : (
                            activeGuardians.map((g) => (
                              <span
                                key={g.id}
                                className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              >
                                {g.full_name} ({formatRelation(g.relation_to_family)})
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {activeQr ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <QrCode className="h-3 w-3" />
                            Aktif
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                            Belum Ada
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            fam.is_active
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {fam.is_active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openEdit(fam)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-700 dark:hover:bg-slate-800"
                            title="Edit Keluarga"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => toggleActive(fam)}
                            className={`rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                              fam.is_active ? 'text-amber-600' : 'text-emerald-600'
                            }`}
                            title={fam.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                          >
                            <Power className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget(fam)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                            title="Hapus Keluarga (Soft Delete)"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={safePage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
        </div>
      )}

      {/* Add/Edit Family Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Data Keluarga' : 'Tambah Keluarga Baru'}
        subtitle="Nomor keluarga harus unik untuk identifikasi kartu dan QR."
      >
        <form id="family-form" onSubmit={handleSave} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Kode Keluarga *</label>
              <input
                type="text"
                value={form.family_code}
                onChange={(e) => setForm({ ...form, family_code: e.target.value })}
                placeholder="KEL-0001"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
                required
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">No. Telepon / WA</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="0812..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Nama Kepala Keluarga *</label>
            <input
              type="text"
              value={form.head_name}
              onChange={(e) => setForm({ ...form, head_name: e.target.value })}
              placeholder="Contoh: Keluarga Ahmad Fauzi"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Wilayah</label>
              <input
                type="text"
                value={form.region}
                onChange={(e) => setForm({ ...form, region: e.target.value })}
                placeholder="Jawa Timur"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Kelompok / Kafilah</label>
              <input
                type="text"
                value={form.group_name}
                onChange={(e) => setForm({ ...form, group_name: e.target.value })}
                placeholder="Kafilah Surabaya"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Alamat Lengkap</label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-emerald-800 px-4 py-2 font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Keluarga'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Family Detail Modal */}
      <Modal
        open={Boolean(detailFamily)}
        onClose={() => setDetailFamily(null)}
        title={detailFamily?.head_name || 'Detail Keluarga'}
        subtitle={`Kode: ${detailFamily?.family_code || ''} · ${detailFamily?.region || '-'}`}
        maxWidth="max-w-xl"
      >
        {detailFamily && (
          <div className="space-y-4 text-xs">
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                <UserCheck className="h-4 w-4 text-emerald-700" />
                Daftar Wali Santri ({detailFamily.guardians?.length || 0})
              </h4>
              <div className="space-y-2">
                {(detailFamily.guardians || []).map((g) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                  >
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{g.full_name}</p>
                      <p className="text-[11px] text-slate-500">
                        {formatRelation(g.relation_to_family)} · {g.phone || 'Tanpa HP'}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        g.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {g.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="mb-2 flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                <GraduationCap className="h-4 w-4 text-amber-600" />
                Santri Terhubung
              </h4>
              <div className="space-y-1.5">
                {Array.from(
                  new Map(
                    (detailFamily.guardians || [])
                      .flatMap((g) => g.student_guardians || [])
                      .map((sg) => sg.students)
                      .filter(Boolean)
                      .map((s) => [s.id, s])
                  ).values()
                ).map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60"
                  >
                    <span className="font-semibold">{s.full_name}</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      NIS {s.nis} · {s.class_name || '-'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Merge Duplicate Families Modal */}
      <Modal
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        title="Gabungkan Data Keluarga Duplikat"
        subtitle="Seluruh wali dan riwayat kehadiran dari keluarga sumber akan dipindahkan ke keluarga tujuan."
      >
        <form onSubmit={handleMerge} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Keluarga Sumber (Akan Dinonaktifkan)</label>
            <select
              value={mergeSource}
              onChange={(e) => setMergeSource(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              required
            >
              <option value="">-- Pilih keluarga sumber --</option>
              {families
                .filter((f) => f.is_active)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.family_code} — {f.head_name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Keluarga Tujuan (Dipertahankan)</label>
            <select
              value={mergeTarget}
              onChange={(e) => setMergeTarget(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              required
            >
              <option value="">-- Pilih keluarga tujuan --</option>
              {families
                .filter((f) => f.is_active && f.id !== mergeSource)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.family_code} — {f.head_name}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMergeOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={merging}
              className="rounded-xl bg-amber-600 px-4 py-2 font-bold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {merging ? 'Menggabungkan...' : 'Gabungkan Keluarga'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Soft Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Hapus Data Keluarga?"
        subtitle="Tindakan ini aman (soft delete): riwayat kehadiran terdahulu tetap terjaga."
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            Keluarga <strong>{deleteTarget?.head_name}</strong> ({deleteTarget?.family_code}) akan dinonaktifkan dari daftar aktif dan QR Code miliknya akan dicabut otomatis.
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
              {deleting ? 'Menghapus...' : 'Ya, Hapus Keluarga'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
