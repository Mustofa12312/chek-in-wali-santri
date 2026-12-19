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
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { canAccessRoute } from '@/lib/permissions';
import { formatRole } from '@/utils/formatters';
import { OfflineBanner } from '@/components/ui/OfflineBanner';

const NAV_GROUPS = [
  {
    label: 'Operasional',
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
  const isDashboard = location.pathname === '/dashboard';

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-[#083A28] text-emerald-50 dark:border-r dark:border-slate-800 dark:bg-slate-950">
      {/* Brand Header */}
      <div className="islamic-pattern border-b border-white/10 px-5 py-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#F5B700]/35 bg-[#083A28]/80 text-[#F5B700]">
              <QrCode className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="font-serif text-[17px] leading-tight font-bold tracking-wide text-[#F5B700]">
                Milad 2 Abad
              </p>
              <p className="truncate text-[11px] font-medium text-emerald-100/75">
                Sistem Kehadiran Wali
              </p>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-emerald-200 hover:bg-white/10 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Navigation — airy group spacing, thin vertical gold active bar */}
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => canAccessRoute(roleCode, item.to));
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.label}>
              <p className="mb-1.5 px-3 text-[10px] font-bold tracking-[0.14em] text-emerald-200/50 uppercase">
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
                        `relative flex items-center gap-3 rounded-lg px-3 py-1.5 text-[12.5px] transition-colors ${
                          isActive
                            ? 'bg-white/[0.08] font-semibold text-[#F5B700]'
                            : 'font-medium text-emerald-100/75 hover:bg-white/[0.05] hover:text-white'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <span
                              aria-hidden="true"
                              className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r-full bg-[#F5B700]"
                            />
                          )}
                          <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#F5B700]' : 'opacity-80'}`} />
                          <span className="truncate">{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Single User Identity & Logout (No duplicate profile in top header) */}
      <div className="border-t border-white/10 p-4 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#F5B700]/40 bg-[#0B4D36] text-xs font-bold text-[#F5B700]">
            {(profile?.full_name || 'U').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">
              {profile?.full_name || 'Pengguna'}
            </p>
            <p className="truncate text-[11px] font-medium text-[#F5B700]/90">
              {formatRole(roleCode)}
            </p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-emerald-100/90 transition hover:border-rose-400/40 hover:bg-rose-600/90 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Keluar
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F7F8F6] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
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

        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-[#E5E9E7] bg-white/95 px-4 py-3 backdrop-blur-md sm:px-8 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-[#E5E9E7] p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-slate-900 sm:text-base dark:text-white">
                {isDashboard ? 'Ringkasan Operasional' : currentNavItem?.label || 'Milad 2 Abad'}
              </h1>
              <p className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
                {pesantrenName} · Waktu Indonesia Barat (WIB)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                isOnline
                  ? 'border-[#E5E9E7] bg-[#F7F8F6] text-[#0B4D36] dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isOnline ? 'Online' : 'Offline'}</span>
            </span>

            <button
              onClick={toggleDarkMode}
              className="rounded-lg border border-[#E5E9E7] bg-white p-2 text-slate-600 transition hover:bg-[#F7F8F6] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
              aria-label="Ubah tema"
            >
              {darkMode ? <Sun className="h-4 w-4 text-[#F5B700]" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
