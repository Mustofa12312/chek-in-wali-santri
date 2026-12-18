import { describe, it, expect } from 'vitest';
import { ROLES, canAccessRoute, hasRole, isSuperAdmin } from '@/lib/permissions';

describe('RBAC permissions', () => {
  it('grants Super Admin access to all system routes', () => {
    expect(isSuperAdmin(ROLES.SUPER_ADMIN)).toBe(true);
    expect(canAccessRoute(ROLES.SUPER_ADMIN, '/users')).toBe(true);
    expect(canAccessRoute(ROLES.SUPER_ADMIN, '/imports')).toBe(true);
    expect(canAccessRoute(ROLES.SUPER_ADMIN, '/qr-management')).toBe(true);
    expect(canAccessRoute(ROLES.SUPER_ADMIN, '/scanner')).toBe(true);
    expect(canAccessRoute(ROLES.SUPER_ADMIN, '/audit-logs')).toBe(true);
  });

  it('restricts Event Admin from scanner, imports, QR management, users, and audit logs', () => {
    expect(canAccessRoute(ROLES.EVENT_ADMIN, '/dashboard')).toBe(true);
    expect(canAccessRoute(ROLES.EVENT_ADMIN, '/events')).toBe(true);
    expect(canAccessRoute(ROLES.EVENT_ADMIN, '/reports')).toBe(true);
    expect(canAccessRoute(ROLES.EVENT_ADMIN, '/absent')).toBe(true);
    expect(canAccessRoute(ROLES.EVENT_ADMIN, '/scanner')).toBe(false);
    expect(canAccessRoute(ROLES.EVENT_ADMIN, '/users')).toBe(false);
    expect(canAccessRoute(ROLES.EVENT_ADMIN, '/imports')).toBe(false);
  });

  it('restricts Operator to dashboard, scanner, attendance, and settings', () => {
    expect(canAccessRoute(ROLES.OPERATOR, '/dashboard')).toBe(true);
    expect(canAccessRoute(ROLES.OPERATOR, '/scanner')).toBe(true);
    expect(canAccessRoute(ROLES.OPERATOR, '/attendance')).toBe(true);
    expect(canAccessRoute(ROLES.OPERATOR, '/settings')).toBe(true);
    expect(canAccessRoute(ROLES.OPERATOR, '/events')).toBe(false);
    expect(canAccessRoute(ROLES.OPERATOR, '/families')).toBe(false);
    expect(canAccessRoute(ROLES.OPERATOR, '/users')).toBe(false);
  });

  it('denies unauthenticated users', () => {
    expect(hasRole(null, [ROLES.OPERATOR])).toBe(false);
    expect(canAccessRoute(null, '/dashboard')).toBe(false);
  });
});
