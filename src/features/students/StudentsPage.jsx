import { useEffect, useState, useCallback } from 'react';
import { GraduationCap, Plus, Search, Edit2, Link2, Trash2, Loader2 } from 'lucide-react';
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
  nis: '',
  full_name: '',
  class_name: '',
  dormitory: '',
  region: '',
  group_name: '',
  gender: 'L',
};

export function StudentsPage() {
  const [students, setStudents] = useState([]);
  const [guardians, setGuardians] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search, 250);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [linkModalStudent, setLinkModalStudent] = useState(null);
  const [selectedGuardianId, setSelectedGuardianId] = useState('');
  const [relLabel, setRelLabel] = useState('Ayah');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sData, gData] = await Promise.all([
        fetchAllPages(() =>
          supabase
            .from('students')
            .select(`
              *,
              student_guardians(id, relationship_label, is_primary,
                guardians(id, full_name, relation_to_family, families(family_code, head_name))
              )
            `)
            .is('deleted_at', null)
            .order('nis', { ascending: true })
        ),
        fetchAllPages(() =>
          supabase
            .from('guardians')
            .select('id, full_name, relation_to_family, families(family_code, head_name)')
            .is('deleted_at', null)
            .eq('is_active', true)
            .order('full_name', { ascending: true })
        ),
      ]);
      setStudents(sData);
      setGuardians(gData);
    } catch (err) {
      toast.error('Gagal memuat data santri', err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = students.filter((s) => {
    if (!debouncedSearch.trim()) return true;
    const q = debouncedSearch.toLowerCase();
    return (
      s.nis?.toLowerCase().includes(q) ||
      s.full_name?.toLowerCase().includes(q) ||
      s.class_name?.toLowerCase().includes(q) ||
      s.dormitory?.toLowerCase().includes(q) ||
      (s.student_guardians || []).some((sg) =>
        sg.guardians?.full_name?.toLowerCase().includes(q)
      )
    );
  });

  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (s) => {
    setEditing(s);
    setForm({
      nis: s.nis || '',
      full_name: s.full_name || '',
      class_name: s.class_name || '',
      dormitory: s.dormitory || '',
      region: s.region || '',
      group_name: s.group_name || '',
      gender: s.gender || 'L',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.nis.trim() || !form.full_name.trim()) {
      toast.warning('Validasi', 'NIS dan nama santri wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        nis: form.nis.trim(),
        full_name: form.full_name.trim(),
        class_name: form.class_name.trim() || null,
        dormitory: form.dormitory.trim() || null,
        region: form.region.trim() || null,
        group_name: form.group_name.trim() || null,
        gender: form.gender || null,
      };
      if (editing) {
        const { error } = await supabase.from('students').update(payload).eq('id', editing.id);
        if (error) throw error;
        await supabase.rpc('write_audit_log', {
          p_action: 'UPDATE_STUDENT',
          p_entity_type: 'students',
          p_entity_id: editing.id,
          p_summary: `Memperbarui santri ${payload.full_name} (NIS ${payload.nis})`,
          p_metadata: payload,
        });
        toast.success('Santri diperbarui', payload.full_name);
      } else {
        const { data: created, error } = await supabase
          .from('students')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        await supabase.rpc('write_audit_log', {
          p_action: 'CREATE_STUDENT',
          p_entity_type: 'students',
          p_entity_id: created?.id || null,
          p_summary: `Menambahkan santri ${payload.full_name} (NIS ${payload.nis})`,
          p_metadata: payload,
        });
        toast.success('Santri ditambahkan', payload.full_name);
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error('Gagal menyimpan santri', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddLink = async (e) => {
    e.preventDefault();
    if (!linkModalStudent || !selectedGuardianId) return;
    try {
      const { error } = await supabase.from('student_guardians').insert({
        student_id: linkModalStudent.id,
        guardian_id: selectedGuardianId,
        relationship_label: relLabel,
      });
      if (error) throw error;
      await supabase.rpc('write_audit_log', {
        p_action: 'LINK_STUDENT_GUARDIAN',
        p_entity_type: 'student_guardians',
        p_entity_id: linkModalStudent.id,
        p_summary: `Menghubungkan santri ${linkModalStudent.full_name} dengan wali (${relLabel})`,
        p_metadata: { student_id: linkModalStudent.id, guardian_id: selectedGuardianId, relLabel },
      });
      toast.success('Relasi wali ditambahkan', linkModalStudent.full_name);
      setSelectedGuardianId('');
      await loadData();
      setLinkModalStudent(null);
    } catch (err) {
      toast.error('Gagal menghubungkan wali', err.message);
    }
  };

  const handleRemoveLink = async (sgId) => {
    try {
      const { error } = await supabase.from('student_guardians').delete().eq('id', sgId);
      if (error) throw error;
      await supabase.rpc('write_audit_log', {
        p_action: 'UNLINK_STUDENT_GUARDIAN',
        p_entity_type: 'student_guardians',
        p_entity_id: sgId,
        p_summary: `Melepas relasi wali dari santri ${linkModalStudent?.full_name || ''}`,
        p_metadata: { student_id: linkModalStudent?.id, link_id: sgId },
      });
      toast.success('Relasi dilepas');
      await loadData();
      setLinkModalStudent(null);
    } catch (err) {
      toast.error('Gagal melepas relasi', err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Data Santri & Relasi Wali
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Satu santri dapat terhubung dengan beberapa wali (ayah, ibu, atau wali lainnya).
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-900"
        >
          <Plus className="h-4 w-4" />
          Tambah Santri
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative max-w-md">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NIS, nama santri, kelas, asrama, atau wali..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs outline-none focus:border-emerald-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={GraduationCap} title="Data santri tidak ditemukan" />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">NIS</th>
                  <th className="px-4 py-3">Nama Santri</th>
                  <th className="px-4 py-3">Kelas & Asrama</th>
                  <th className="px-4 py-3">Wali Terhubung</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono font-semibold text-emerald-800 dark:text-emerald-400">
                      {s.nis}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900 dark:text-white">{s.full_name}</p>
                      <p className="text-[11px] text-slate-500">
                        {s.gender === 'P' ? 'Putri' : 'Putra'} · {s.region || '-'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-700 dark:text-slate-300">
                        {s.class_name || '-'}
                      </p>
                      <p className="text-[11px] text-slate-500">{s.dormitory || '-'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {(s.student_guardians || []).map((sg) => (
                          <span
                            key={sg.id}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          >
                            {sg.guardians?.full_name} (
                            {formatRelation(sg.guardians?.relation_to_family)})
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setLinkModalStudent(s)}
                          className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50 dark:hover:bg-slate-800"
                          title="Kelola Relasi Wali"
                        >
                          <Link2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => openEdit(s)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-700 dark:hover:bg-slate-800"
                          title="Edit Santri"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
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
        title={editing ? 'Edit Data Santri' : 'Tambah Santri Baru'}
      >
        <form onSubmit={handleSave} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">NIS *</label>
              <input
                type="text"
                value={form.nis}
                onChange={(e) => setForm({ ...form, nis: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
                required
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Jenis Kelamin</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="L">Laki-laki (Putra)</option>
                <option value="P">Perempuan (Putri)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Nama Lengkap Santri *</label>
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
              <label className="mb-1 block font-semibold">Kelas</label>
              <input
                type="text"
                value={form.class_name}
                onChange={(e) => setForm({ ...form, class_name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Asrama</label>
              <input
                type="text"
                value={form.dormitory}
                onChange={(e) => setForm({ ...form, dormitory: e.target.value })}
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
              {saving ? 'Menyimpan...' : 'Simpan Santri'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(linkModalStudent)}
        onClose={() => setLinkModalStudent(null)}
        title={`Relasi Wali: ${linkModalStudent?.full_name || ''}`}
        subtitle={`NIS: ${linkModalStudent?.nis || ''}`}
      >
        {linkModalStudent && (
          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              <p className="font-bold text-slate-700 dark:text-slate-200">Wali Terhubung Saat Ini</p>
              {(linkModalStudent.student_guardians || []).length === 0 ? (
                <p className="text-slate-400">Belum ada wali terhubung.</p>
              ) : (
                linkModalStudent.student_guardians.map((sg) => (
                  <div
                    key={sg.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-800"
                  >
                    <div>
                      <p className="font-semibold">{sg.guardians?.full_name}</p>
                      <p className="text-[11px] text-slate-500">
                        {sg.guardians?.families?.family_code} · {sg.relationship_label}
                      </p>
                    </div>
                    <button
                      onClick={() => handleRemoveLink(sg.id)}
                      className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                      title="Lepas relasi"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleAddLink} className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="font-bold text-slate-700 dark:text-slate-200">Tambah Relasi Wali</p>
              <select
                value={selectedGuardianId}
                onChange={(e) => setSelectedGuardianId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
                required
              >
                <option value="">-- Pilih Wali --</option>
                {guardians.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.full_name} ({formatRelation(g.relation_to_family)}) — {g.families?.family_code}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={relLabel}
                onChange={(e) => setRelLabel(e.target.value)}
                placeholder="Label hubungan (mis. Ayah, Ibu, Paman)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-800 px-4 py-2 font-bold text-white hover:bg-emerald-900"
              >
                Hubungkan Wali ke Santri
              </button>
            </form>
          </div>
        )}
      </Modal>
    </div>
  );
}
