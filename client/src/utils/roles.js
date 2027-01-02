export const ROLE_LABELS = Object.freeze({
  admin: 'Admin',
  purchase_manager: 'Purchase Manager',
  gate_staff: 'Gate Staff',
  warehouse_staff: 'Warehouse Staff',
  production_manager: 'Production Manager',
  plant_manager: 'Plant Manager',
});

export const USER_ROLE_OPTIONS = Object.entries(ROLE_LABELS).map(([value, label]) => ({
  value,
  label,
}));

export const DEPARTMENT_LABELS = Object.freeze({
  administration: 'Administration',
  procurement: 'Procurement',
  security: 'Security Gate',
  warehouse: 'Warehouse',
  production: 'Production',
  quality: 'Quality',
  management: 'Plant Management',
  operations: 'Operations',
});

export const DEPARTMENT_OPTIONS = Object.entries(DEPARTMENT_LABELS).map(([value, label]) => ({
  value,
  label,
}));

export function formatRoleLabel(role) {
  if (!role) return 'User';
  return ROLE_LABELS[role] || role.replace(/_/g, ' ');
}

export function formatDepartmentLabel(department) {
  if (!department) return '—';
  return DEPARTMENT_LABELS[department] || department.replace(/_/g, ' ');
}

export function getDefaultRouteForRole(_role) {
  return '/dashboard';
}

export function canAccessItem({ userRole, permissions = [], allowedRoles, requiredPermissions }) {
  if (!userRole) return false;
  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(userRole)) {
    return false;
  }
  if (Array.isArray(requiredPermissions) && requiredPermissions.length > 0) {
    return requiredPermissions.every((perm) => permissions.includes(perm));
  }
  return true;
}
