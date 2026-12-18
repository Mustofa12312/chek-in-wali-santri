import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  QrCode,
  ScanLine,
  CalendarDays,
  Users,
  UserCheck,
  GraduationCap,
  FileSpreadsheet,
  Printer,
  ClipboardCheck,
  UserX,
  BarChart3,
  ShieldCheck,
  History,
  Settings,
  LogOut,
  Menu,
  X,
  Moon,
  Sun,
  Wifi,
  WifiOff,
  ChevronRight,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { canAccessRoute } from '@/lib/permissions';
import { formatRole } from '@/utils/formatters';
import { OfflineBanner } from '@/components/ui/OfflineBanner';

const NAV_GROUPS = [
  {
    label: 'Utama & Operasional',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/scanner', label: 'Scanner Check-in', icon: ScanLine },
      { to: '/attendance', label: 'Daftar Kehadiran', icon: ClipboardCheck },
      { to: '/absent', label: 'Daftar Belum Hadir', icon: UserX },
    ],
  },
  {
    label: 'Acara & Kartu QR',
    items: [
      { to: '/events', label: 'Manajemen Acara', icon: CalendarDays },
      { to: '/qr-management', label: 'Generate & QR Keluarga', icon: QrCode },
      { to: '/printing', label: 'Cetak ID Card & Undangan', icon: Printer },
    ],
  },
  {
    label: 'Master Data',
    items: [
      { to: '/families', label: 'Data Keluarga', icon: Users },
      { to: '/guardians', label: 'Data Wali Santri', icon: UserCheck },
      { to: '/students', label: 'Data Santri', icon: GraduationCap },
      { to: '/imports', label: 'Import Excel / CSV', icon: FileSpreadsheet },
    ],
  },
  {
    label: 'Laporan & Sistem',
    items: [
      { to: '/reports', label: 'Laporan & Ekspor', icon: BarChart3 },
      { to: '/users', label: 'Manajemen Pengguna', icon: ShieldCheck },
      { to: '/audit-logs', label: 'Audit Log', icon: History },
      { to: '/settings', label: 'Pengaturan', icon: Settings },
    ],
  },
];

export function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { profile, roleCode, darkMode, toggleDarkMode, isOnline, signOut } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();

  const pesantrenName = import.meta.env.VITE_PESANTREN_NAME || 'Pondok Pesantren Milad 2 Abad';

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const currentNavItem = NAV_GROUPS.flatMap((g) => g.items).find((i) => i.to === location.pathname);

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-[#064e3b] text-emerald-50 dark:bg-slate-950 dark:border-r dark:border-slate-800">
      {/* Brand Header */}
      <div className="islamic-pattern border-b border-emerald-800/70 px-5 py-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/40 bg-emerald-950/60 text-amber-300 shadow-inner">
              <QrCode className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-serif text-base font-bold tracking-wide text-amber-300">
                Milad 2 Abad
              </p>
              <p className="truncate text-[11px] font-medium text-emerald-200/90">
                Sistem Kehadiran Wali
              </p>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-emerald-200 hover:bg-emerald-800/60 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => canAccessRoute(roleCode, item.to));
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.label}>
              <p className="mb-1.5 px-3 text-[10px] font-bold tracking-wider text-emerald-300/70 uppercase">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        `group flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition-all ${
                          isActive
                            ? 'bg-gradient-to-r from-amber-500/20 to-emerald-800/80 text-amber-300 ring-1 ring-amber-400/30 shadow-xs'
                            : 'text-emerald-100/85 hover:bg-emerald-800/50 hover:text-white'
                        }`
                      }
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 opacity-0 transition group-hover:opacity-60" />
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Footer User Box */}
      <div className="border-t border-emerald-800/70 p-3.5 dark:border-slate-800">
        <div className="rounded-xl bg-emerald-950/50 p-3 ring-1 ring-emerald-700/40 dark:bg-slate-900">
          <p className="truncate text-xs font-bold text-white">{profile?.full_name || 'Pengguna'}</p>
          <p className="truncate text-[11px] text-amber-300/90">{formatRole(roleCode)}</p>
          <button
            onClick={handleLogout}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-800/70 px-3 py-1.5 text-xs font-semibold text-emerald-100 transition hover:bg-rose-600 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-stone-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw]">
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineBanner />

        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                {currentNavItem?.label || 'Milad 2 Abad'}
              </h1>
              <p className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
                {pesantrenName} · Waktu Indonesia Barat (WIB)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                isOnline
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isOnline ? 'Online' : 'Offline'}</span>
            </span>

            <button
              onClick={toggleDarkMode}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
              aria-label="Ubah tema"
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="hidden items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 sm:flex dark:border-slate-800 dark:bg-slate-800/60">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-700 text-xs font-bold text-amber-300">
                {(profile?.full_name || 'U').charAt(0).toUpperCase()}
              </div>
              <div className="text-left leading-tight">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {profile?.full_name || 'Pengguna'}
                </p>
                <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                  {formatRole(roleCode)}
                </p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
