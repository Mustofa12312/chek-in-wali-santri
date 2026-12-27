import { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, Plus, Edit2, MapPin, Trash2, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { functionsApi } from '@/lib/axios';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/stores/toastStore';
import { formatRole } from '@/utils/formatters';

export function UsersPage() {
  const [users, setUsers] = useState([]);
  const [events, setEvents] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    role_code: 'operator',
    password: '',
    is_active: true,
  });
  const [saving, setSaving] = useState(false);

  const [assignUser, setAssignUser] = useState(null);
  const [assignEventId, setAssignEventId] = useState('');
  const [assignLocationId, setAssignLocationId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: uData, error: uErr }, { data: eData }, { data: lData }] = await Promise.all([
        supabase
          .from('profiles')
          .select(`
            *,
            roles(code, name),
            user_event_assignments!user_event_assignments_user_id_fkey(id, event_id, location_id, is_active, events(code, name), checkin_locations(name))
          `)
          .order('created_at', { ascending: true }),
        supabase.from('events').select('id, code, name').order('start_date'),
        supabase.from('checkin_locations').select('id, code, name, event_id').eq('is_active', true),
      ]);
      if (uErr) throw uErr;
      setUsers(uData || []);
      setEvents(eData || []);
      setLocations(lData || []);
      if (eData?.[0]) setAssignEventId(eData[0].id);
    } catch (err) {
      toast.error('Gagal memuat pengguna', err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      full_name: '',
      email: '',
      phone: '',
      role_code: 'operator',
      password: '',
      is_active: true,
    });
    setCreateOpen(true);
  };

  const openEdit = (u) => {
    setEditing(u);
    setForm({
      full_name: u.full_name || '',
      email: u.email || '',
      phone: u.phone || '',
      role_code: u.roles?.code || 'operator',
      password: '',
      is_active: u.is_active,
    });
    setCreateOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await functionsApi.post('/manage-users', {
          action: 'update',
          user_id: editing.id,
          full_name: form.full_name,
          phone: form.phone,
          role_code: form.role_code,
          is_active: form.is_active,
          ...(form.password ? { new_password: form.password } : {}),
        });
        toast.success('Akun diperbarui', form.full_name);
      } else {
        await functionsApi.post('/manage-users', {
          action: 'create',
          full_name: form.full_name,
          email: form.email,
          phone: form.phone,
          role_code: form.role_code,
          password: form.password,
        });
        toast.success('Akun petugas dibuat', form.email);
      }
      setCreateOpen(false);
      loadData();
    } catch (err) {
      toast.error('Gagal menyimpan akun', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddAssignment = async (e) => {
    e.preventDefault();
    if (!assignUser || !assignEventId) return;
    try {
      const { error } = await supabase.from('user_event_assignments').insert({
        user_id: assignUser.id,
        event_id: assignEventId,
        location_id: assignLocationId || null,
        is_active: true,
      });
      if (error) throw error;
      await supabase.rpc('write_audit_log', {
        p_action: 'ASSIGN_USER_EVENT',
        p_entity_type: 'user_event_assignments',
        p_entity_id: assignUser.id,
        p_summary: `Menugaskan ${assignUser.full_name} ke acara (${assignLocationId ? 'pos tertentu' : 'semua pos'})`,
        p_metadata: { user_id: assignUser.id, event_id: assignEventId, location_id: assignLocationId || null },
      });
      toast.success('Penugasan ditambahkan', assignUser.full_name);
      await loadData();
      setAssignUser(null);
    } catch (err) {
      toast.error('Gagal menugaskan', err.message);
    }
  };

  const removeAssignment = async (id) => {
    try {
      const { error } = await supabase.from('user_event_assignments').delete().eq('id', id);
      if (error) throw error;
      await supabase.rpc('write_audit_log', {
        p_action: 'REMOVE_USER_ASSIGNMENT',
        p_entity_type: 'user_event_assignments',
        p_entity_id: id,
        p_summary: `Menghapus penugasan petugas ${assignUser?.full_name || ''}`,
        p_metadata: { assignment_id: id, user_id: assignUser?.id },
      });
      toast.success('Penugasan dihapus');
      await loadData();
      setAssignUser(null);
    } catch (err) {
      toast.error('Gagal menghapus penugasan', err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Manajemen Pengguna & Penugasan Pos
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Akun panitia dibuat khusus oleh Super Admin. Atur hak akses role serta penugasan acara dan pos registrasi.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900"
        >
          <Plus className="h-4 w-4" />
          Buat Akun Petugas
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-3">Petugas</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Penugasan Acara & Pos</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900 dark:text-white">{u.full_name}</p>
                      <p className="text-[11px] text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <ShieldCheck className="h-3 w-3" />
                        {formatRole(u.roles?.code)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {u.roles?.code === 'super_admin' ? (
                        <span className="text-slate-400">Seluruh Acara & Pos</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {(u.user_event_assignments || []).map((a) => (
                            <span
                              key={a.id}
                              className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] dark:bg-slate-800"
                            >
                              {a.events?.code}
                              {a.checkin_locations ? ` (${a.checkin_locations.name})` : ' (Semua Pos)'}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          u.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {u.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        {u.roles?.code !== 'super_admin' && (
                          <button
                            onClick={() => setAssignUser(u)}
                            className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50"
                            title="Atur Penugasan"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => openEdit(u)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-700"
                          title="Edit Akun"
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
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={editing ? 'Edit Akun Petugas' : 'Buat Akun Petugas Baru'}
      >
        <form onSubmit={handleSave} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Nama Lengkap *</label>
            <input
              type="text"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none dark:border-slate-700 dark:bg-slate-800"
              required
            />
          </div>
          {!editing && (
            <div>
              <label className="mb-1 block font-semibold">Email *</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none dark:border-slate-700 dark:bg-slate-800"
                required
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Role *</label>
              <select
                value={form.role_code}
                onChange={(e) => setForm({ ...form, role_code: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="super_admin">Super Admin</option>
                <option value="event_admin">Admin Acara</option>
                <option value="operator">Operator Registrasi</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Telepon</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">
              {editing ? 'Kata Sandi Baru (Kosongkan jika tidak diubah)' : 'Kata Sandi *'}
            </label>
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              minLength={editing ? 0 : 6}
              required={!editing}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          {editing && (
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="h-4 w-4 accent-emerald-700"
              />
              Akun Aktif
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-emerald-800 px-4 py-2 font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Akun'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(assignUser)}
        onClose={() => setAssignUser(null)}
        title={`Penugasan: ${assignUser?.full_name || ''}`}
      >
        {assignUser && (
          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              <p className="font-bold">Penugasan Saat Ini</p>
              {(assignUser.user_event_assignments || []).map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-800"
                >
                  <span>
                    {a.events?.name} — {a.checkin_locations?.name || 'Semua Pos'}
                  </span>
                  <button onClick={() => removeAssignment(a.id)} className="text-rose-500">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddAssignment} className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="font-bold">Tambah Penugasan</p>
              <select
                value={assignEventId}
                onChange={(e) => setAssignEventId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.code} — {ev.name}
                  </option>
                ))}
              </select>
              <select
                value={assignLocationId}
                onChange={(e) => setAssignLocationId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Semua Pos Registrasi</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-800 py-2 font-bold text-white hover:bg-emerald-900"
              >
                Simpan Penugasan
              </button>
            </form>
          </div>
        )}
      </Modal>
    </div>
  );
}
