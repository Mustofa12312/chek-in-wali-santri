import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { ToastContainer } from '@/components/ui/ToastContainer';
import { AppLayout } from '@/app/layouts/AppLayout';
import { ProtectedRoute } from '@/app/router/ProtectedRoute';

import { LoginPage } from '@/features/auth/LoginPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { ScannerPage } from '@/features/scanner/ScannerPage';
import { EventsPage } from '@/features/events/EventsPage';
import { FamiliesPage } from '@/features/families/FamiliesPage';
import { GuardiansPage } from '@/features/guardians/GuardiansPage';
import { StudentsPage } from '@/features/students/StudentsPage';
import { ImportsPage } from '@/features/imports/ImportsPage';
import { QrManagementPage } from '@/features/qr-management/QrManagementPage';
import { PrintingPage } from '@/features/printing/PrintingPage';
import { AttendanceListPage } from '@/features/attendance/AttendanceListPage';
import { AbsentListPage } from '@/features/attendance/AbsentListPage';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { UsersPage } from '@/features/users/UsersPage';
import { AuditLogsPage } from '@/features/audit-logs/AuditLogsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';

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
    </BrowserRouter>
  );
}

export default App;
