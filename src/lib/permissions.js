/**
 * Role-based Access Control (RBAC) helpers matching PRD Section 4.1 & C.
 * Roles:
 * - super_admin: Full system control
 * - event_admin: Monitoring, participant data, and reports for assigned events
 * - operator: QR scanning and check-in on assigned posts
 */

export const ROLES = {
  SUPER_ADMIN: 'super_admin',
  EVENT_ADMIN: 'event_admin',
  OPERATOR: 'operator',
};

export const ROUTE_PERMISSIONS = {
  '/dashboard': [ROLES.SUPER_ADMIN, ROLES.EVENT_ADMIN, ROLES.OPERATOR],
  '/scanner': [ROLES.SUPER_ADMIN, ROLES.OPERATOR],
  '/events': [ROLES.SUPER_ADMIN, ROLES.EVENT_ADMIN],
  '/families': [ROLES.SUPER_ADMIN, ROLES.EVENT_ADMIN],
  '/guardians': [ROLES.SUPER_ADMIN, ROLES.EVENT_ADMIN],
  '/students': [ROLES.SUPER_ADMIN, ROLES.EVENT_ADMIN],
  '/imports': [ROLES.SUPER_ADMIN],
  '/qr-management': [ROLES.SUPER_ADMIN],
  '/printing': [ROLES.SUPER_ADMIN, ROLES.EVENT_ADMIN],
  '/attendance': [ROLES.SUPER_ADMIN, ROLES.EVENT_ADMIN, ROLES.OPERATOR],
  '/absent': [ROLES.SUPER_ADMIN, ROLES.EVENT_ADMIN],
  '/reports': [ROLES.SUPER_ADMIN, ROLES.EVENT_ADMIN],
  '/users': [ROLES.SUPER_ADMIN],
  '/audit-logs': [ROLES.SUPER_ADMIN],
  '/settings': [ROLES.SUPER_ADMIN, ROLES.EVENT_ADMIN, ROLES.OPERATOR],
};

export function hasRole(userRole, allowedRoles = []) {
  if (!userRole) return false;
  if (!allowedRoles || allowedRoles.length === 0) return true;
  return allowedRoles.includes(userRole);
}

export function canAccessRoute(userRole, path) {
  const allowed = ROUTE_PERMISSIONS[path];
  if (!allowed) return Boolean(userRole);
  return hasRole(userRole, allowed);
}

export function isSuperAdmin(userRole) {
  return userRole === ROLES.SUPER_ADMIN;
}

export function isEventAdmin(userRole) {
  return userRole === ROLES.EVENT_ADMIN;
}

export function isOperator(userRole) {
  return userRole === ROLES.OPERATOR;
}
