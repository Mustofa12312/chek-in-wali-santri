import { useState } from 'react';
import { DatabaseBackup, Moon, Sun, ShieldCheck, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { isSuperAdmin } from '@/lib/permissions';
import { toast } from '@/stores/toastStore';
import { formatRole } from '@/utils/formatters';

export function SettingsPage() {
  const { profile, roleCode, darkMode, toggleDarkMode } = useAuthStore();
  const [backingUp, setBackingUp] = useState(false);

  const handleBackupDownload = async () => {
    setBackingUp(true);
    try {
      const [
        { data: families },
        { data: guardians },
        { data: students },
        { data: events },
        { data: attendance },
      ] = await Promise.all([
        supabase.from('families').select('*'),
        supabase.from('guardians').select('*'),
        supabase.from('students').select('*'),
        supabase.from('events').select('*'),
        supabase.from('attendance').select('*'),
      ]);

      const snapshot = {
        exported_at: new Date().toISOString(),
        system: 'Milad 2 Abad – Guardian Attendance Management System',
        counts: {
          families: families?.length || 0,
          guardians: guardians?.length || 0,
          students: students?.length || 0,
          events: events?.length || 0,
          attendance: attendance?.length || 0,
        },
        data: { families, guardians, students, events, attendance },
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
        p_summary: 'Mengunduh snapshot backup database JSON',
        p_metadata: snapshot.counts,
      });

      toast.success('Backup diunduh', 'Snapshot JSON berhasil disimpan.');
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
          Preferensi tampilan, informasi akun aktif, dan ekspor cadangan data sistem.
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

      {/* Backup Data (Super Admin) */}
      {isSuperAdmin(roleCode) && (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Cadangan Data (Backup JSON)
            </p>
            <p className="text-xs text-slate-500">
              Unduh seluruh data keluarga, wali, santri, acara, dan kehadiran sebagai file arsip JSON.
            </p>
          </div>
          <button
            onClick={handleBackupDownload}
            disabled={backingUp}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {backingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : <DatabaseBackup className="h-4 w-4 text-amber-300" />}
            Unduh Backup JSON
          </button>
        </div>
      )}
    </div>
  );
}
