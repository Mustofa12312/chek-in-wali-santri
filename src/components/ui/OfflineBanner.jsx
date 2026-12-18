import { WifiOff } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';

export function OfflineBanner() {
  const isOnline = useAuthStore((s) => s.isOnline);
  if (isOnline) return null;

  return (
    <div className="no-print flex items-center justify-center gap-2 bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm">
      <WifiOff className="h-4 w-4 shrink-0 animate-pulse" />
      <span>
        Koneksi Internet Terputus (Offline) – Transaksi check-in dan pembaruan data dihentikan sementara hingga koneksi pulih.
      </span>
    </div>
  );
}
