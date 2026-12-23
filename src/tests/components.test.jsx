import { describe, it, expect, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { ProtectedRoute } from '@/app/router/ProtectedRoute';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { ROLES } from '@/lib/permissions';

describe('UI Security & Offline Components', () => {
  beforeEach(() => {
    useAuthStore.setState({
      session: null,
      user: null,
      profile: null,
      roleCode: null,
      assignments: [],
      loading: false,
      isOnline: true,
    });
  });

  it('renders OfflineBanner only when offline', () => {
    const { container, rerender } = render(<OfflineBanner />);
    expect(container.firstChild).toBeNull();

    act(() => {
      useAuthStore.setState({ isOnline: false });
    });
    rerender(<OfflineBanner />);
    expect(screen.getByText(/Koneksi Internet Terputus/i)).toBeTruthy();
  });

  it('redirects unauthenticated users to /login', () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/login" element={<div>Halaman Login</div>} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <div>Dashboard Rahasia</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Halaman Login')).toBeTruthy();
  });

  it('blocks operator from accessing /users route', () => {
    useAuthStore.setState({
      session: { user: { id: 'u1' } },
      roleCode: ROLES.OPERATOR,
      loading: false,
    });

    render(
      <MemoryRouter initialEntries={['/users']}>
        <Routes>
          <Route
            path="/users"
            element={
              <ProtectedRoute>
                <div>Manajemen User</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Akses Ditolak')).toBeTruthy();
  });

  it('allows super_admin to access /users route', () => {
    useAuthStore.setState({
      session: { user: { id: 'u1' } },
      roleCode: ROLES.SUPER_ADMIN,
      loading: false,
    });

    render(
      <MemoryRouter initialEntries={['/users']}>
        <Routes>
          <Route
            path="/users"
            element={
              <ProtectedRoute>
                <div>Manajemen User</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Manajemen User')).toBeTruthy();
  });
});
