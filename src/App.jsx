import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { ToastContainer } from '@/components/ui/ToastContainer';
import { AppLayout } from '@/app/layouts/AppLayout';
import { ProtectedRoute } from '@/app/router/ProtectedRoute';

import { LoginPage } from '@/features/auth/LoginPage';

const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ScannerPage = lazy(() => import('@/features/scanner/ScannerPage').then((m) => ({ default: m.ScannerPage })));
const EventsPage = lazy(() => import('@/features/events/EventsPage').then((m) => ({ default: m.EventsPage })));
const FamiliesPage = lazy(() => import('@/features/families/FamiliesPage').then((m) => ({ default: m.FamiliesPage })));
const GuardiansPage = lazy(() => import('@/features/guardians/GuardiansPage').then((m) => ({ default: m.GuardiansPage })));
const StudentsPage = lazy(() => import('@/features/students/StudentsPage').then((m) => ({ default: m.StudentsPage })));
const ImportsPage = lazy(() => import('@/features/imports/ImportsPage').then((m) => ({ default: m.ImportsPage })));
const QrManagementPage = lazy(() => import('@/features/qr-management/QrManagementPage').then((m) => ({ default: m.QrManagementPage })));
const PrintingPage = lazy(() => import('@/features/printing/PrintingPage').then((m) => ({ default: m.PrintingPage })));
const AttendanceListPage = lazy(() => import('@/features/attendance/AttendanceListPage').then((m) => ({ default: m.AttendanceListPage })));
const AbsentListPage = lazy(() => import('@/features/attendance/AbsentListPage').then((m) => ({ default: m.AbsentListPage })));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const UsersPage = lazy(() => import('@/features/users/UsersPage').then((m) => ({ default: m.UsersPage })));
const AuditLogsPage = lazy(() => import('@/features/audit-logs/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));

function PageLoader() {
  return (
    <div className="flex min-h-[45vh] items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
    </div>
  );
}

export function App() {
  const initialize = useAuthStore((s) => s.initialize);
  const setOnline = useAuthStore((s) => s.setOnline);

  useEffect(() => {
    initialize();
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [initialize, setOnline]);

  return (
    <BrowserRouter>
      <ToastContainer />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="scanner" element={<ScannerPage />} />
            <Route path="events" element={<EventsPage />} />
            <Route path="families" element={<FamiliesPage />} />
            <Route path="guardians" element={<GuardiansPage />} />
            <Route path="students" element={<StudentsPage />} />
            <Route path="imports" element={<ImportsPage />} />
            <Route path="qr-management" element={<QrManagementPage />} />
            <Route path="printing" element={<PrintingPage />} />
            <Route path="attendance" element={<AttendanceListPage />} />
            <Route path="absent" element={<AbsentListPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="audit-logs" element={<AuditLogsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
