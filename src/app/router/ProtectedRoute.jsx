import { Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert, Loader2 } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { canAccessRoute } from '@/lib/permissions';

export function ProtectedRoute({ children }) {
  const { session, roleCode, loading } = useAuthStore();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-stone-50 dark:bg-slate-950">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-700 dark:text-emerald-400" />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Memuat sesi & hak akses...
        </p>
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!canAccessRoute(roleCode, location.pathname)) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Akses Ditolak</h2>
        <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
          Peran akun Anda tidak memiliki kewenangan untuk mengakses halaman ini. Hubungi Super Admin jika diperlukan.
        </p>
      </div>
    );
  }

  return children;
}
