import { useEffect, useState } from 'react';
import {
  DatabaseBackup,
  Moon,
  Sun,
  ShieldCheck,
  Loader2,
  Image as ImageIcon,
  Save,
  Upload,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { isSuperAdmin } from '@/lib/permissions';
import { toast } from '@/stores/toastStore';
import { formatRole } from '@/utils/formatters';
import { fetchAllPages } from '@/utils/supabasePagination';

export function SettingsPage() {
  const { profile, roleCode, darkMode, toggleDarkMode } = useAuthStore();
  const superAdmin = isSuperAdmin(roleCode);

  const [backingUp, setBackingUp] = useState(false);
  const [branding, setBranding] = useState({
    pesantren_name: import.meta.env.VITE_PESANTREN_NAME || 'Pondok Pesantren Milad 2 Abad',
    pesantren_subtitle: import.meta.env.VITE_PESANTREN_SUBTITLE || 'Panitia Peringatan Milad 2 Abad',
    logo_url: '',
  });
  const [savingBrand, setSavingBrand] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  useEffect(() => {
    supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'branding')
      .maybeSingle()
      .then(({ data }) => {
        if (data?.value) {
          setBranding((prev) => ({ ...prev, ...data.value }));
        }
      });
  }, []);

  const handleSaveBranding = async (e) => {
    e.preventDefault();
    setSavingBrand(true);
    try {
      const { error } = await supabase
        .from('app_settings')
        .upsert({
          key: 'branding',
          value: branding,
          updated_by: profile?.id || null,
          updated_at: new Date().toISOString(),
        });
      if (error) throw error;

      await supabase.rpc('write_audit_log', {
        p_action: 'UPDATE_BRANDING',
        p_entity_type: 'app_settings',
        p_entity_id: 'branding',
        p_summary: `Memperbarui identitas & logo pesantren (${branding.pesantren_name})`,
        p_metadata: branding,
      });

      toast.success('Identitas disimpan', 'Logo & nama pesantren otomatis dipakai pada ID Card & Undangan.');
    } catch (err) {
      toast.error('Gagal menyimpan identitas', err.message);
    } finally {
      setSavingBrand(false);
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      toast.warning('Format tidak didukung', 'Unggah gambar PNG, JPG, atau WebP (SVG tidak diizinkan demi keamanan).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.warning('Ukuran file terlalu besar', 'Maksimal ukuran logo adalah 2 MB.');
      return;
    }
    setUploadingLogo(true);
    try {
      const ext = file.name.split('.').pop() || 'png';
      const filePath = `branding/logo-pesantren-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('assets')
        .upload(filePath, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;

      const { data: pubData } = supabase.storage.from('assets').getPublicUrl(filePath);
      const nextBranding = { ...branding, logo_url: pubData.publicUrl };
      setBranding(nextBranding);

      await supabase.from('app_settings').upsert({
        key: 'branding',
        value: nextBranding,
        updated_by: profile?.id || null,
        updated_at: new Date().toISOString(),
      });

      toast.success('Logo diunggah', 'Logo pesantren siap digunakan untuk cetak kartu & undangan.');
    } catch (err) {
      toast.error('Gagal mengunggah logo', err.message);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleBackupDownload = async () => {
    setBackingUp(true);
    try {
      const [
        families,
        guardians,
        students,
        student_guardians,
        family_qr_codes,
        events,
        event_guardians,
        attendance,
      ] = await Promise.all([
        fetchAllPages(() => supabase.from('families').select('*').order('id')),
        fetchAllPages(() => supabase.from('guardians').select('*').order('id')),
        fetchAllPages(() => supabase.from('students').select('*').order('id')),
        fetchAllPages(() => supabase.from('student_guardians').select('*').order('id')),
        fetchAllPages(() => supabase.from('family_qr_codes').select('*').order('id')),
        fetchAllPages(() => supabase.from('events').select('*').order('id')),
        fetchAllPages(() => supabase.from('event_guardians').select('*').order('id')),
        fetchAllPages(() => supabase.from('attendance').select('*').order('id')),
      ]);

      const snapshot = {
        exported_at: new Date().toISOString(),
        system: 'Milad 2 Abad – Guardian Attendance Management System',
        counts: {
          families: families.length,
          guardians: guardians.length,
          students: students.length,
          student_guardians: student_guardians.length,
          family_qr_codes: family_qr_codes.length,
          events: events.length,
          event_guardians: event_guardians.length,
          attendance: attendance.length,
        },
        data: {
          families,
          guardians,
          students,
          student_guardians,
          family_qr_codes,
          events,
          event_guardians,
          attendance,
        },
      };

      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Backup_Milad2Abad_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);

      await supabase.rpc('write_audit_log', {
        p_action: 'BACKUP_DATA',
        p_entity_type: 'system',
        p_entity_id: null,
        p_summary: `Mengunduh snapshot backup lengkap (${guardians.length} wali, ${attendance.length} kehadiran)`,
        p_metadata: snapshot.counts,
      });

      toast.success('Backup lengkap diunduh', `${guardians.length} wali & ${families.length} keluarga tersimpan.`);
    } catch (err) {
      toast.error('Backup gagal', err.message);
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
          Pengaturan Sistem & Backup Data
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Preferensi tampilan, identitas & logo pesantren untuk kartu cetak, serta cadangan data penuh.
        </p>
      </div>

      {/* Account Info */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-800 text-amber-300">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">{profile?.full_name}</p>
            <p className="text-xs text-slate-500">
              {profile?.email} · Role: <strong>{formatRole(roleCode)}</strong>
            </p>
          </div>
        </div>
      </div>

      {/* Theme Toggle */}
      <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div>
          <p className="text-sm font-bold text-slate-900 dark:text-white">Mode Tampilan</p>
          <p className="text-xs text-slate-500">
            Beralih antara mode terang (putih/hijau tua) dan mode gelap.
          </p>
        </div>
        <button
          onClick={toggleDarkMode}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
        >
          {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          {darkMode ? 'Mode Terang' : 'Mode Gelap'}
        </button>
      </div>

      {/* Branding & Logo Upload (Super Admin) */}
      {superAdmin && (
        <form
          onSubmit={handleSaveBranding}
          className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2">
            <ImageIcon className="h-5 w-5 text-emerald-700" />
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Identitas & Logo Pesantren (ID Card & Undangan)
              </p>
              <p className="text-xs text-slate-500">
                Logo yang diunggah tersimpan di Supabase Storage dan langsung tampil pada kartu & undangan.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700">
              {branding.logo_url ? (
                <img src={branding.logo_url} alt="Logo Pesantren" className="h-full w-full object-contain" />
              ) : (
                <ImageIcon className="h-6 w-6 text-slate-300" />
              )}
            </div>
            <div className="space-y-1.5">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2 font-bold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300">
                {uploadingLogo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                {uploadingLogo ? 'Mengunggah...' : 'Unggah Logo Pesantren'}
                <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
              </label>
              {branding.logo_url && (
                <button
                  type="button"
                  onClick={() => setBranding((b) => ({ ...b, logo_url: '' }))}
                  className="ml-2 text-[11px] font-semibold text-rose-600 hover:underline"
                >
                  Hapus Logo
                </button>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold">Nama Pesantren / Lembaga</label>
              <input
                type="text"
                value={branding.pesantren_name}
                onChange={(e) => setBranding((b) => ({ ...b, pesantren_name: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Subjudul / Kop Panitia</label>
              <input
                type="text"
                value={branding.pesantren_subtitle}
                onChange={(e) => setBranding((b) => ({ ...b, pesantren_subtitle: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingBrand}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {savingBrand ? 'Menyimpan...' : 'Simpan Identitas'}
            </button>
          </div>
        </form>
      )}

      {/* Backup Data (Super Admin) */}
      {superAdmin && (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Cadangan Data Lengkap (Backup JSON Tanpa Batas 1.000 Baris)
            </p>
            <p className="text-xs text-slate-500">
              Mengunduh seluruh keluarga, wali, santri, relasi, QR, acara, peserta, dan kehadiran dalam satu file JSON.
            </p>
          </div>
          <button
            onClick={handleBackupDownload}
            disabled={backingUp}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {backingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : <DatabaseBackup className="h-4 w-4 text-amber-300" />}
            Unduh Backup Lengkap
          </button>
        </div>
      )}
    </div>
  );
}
