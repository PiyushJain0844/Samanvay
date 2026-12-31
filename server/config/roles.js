/**
 * Controlled role definitions for Samanvay internal accounts.
 * Values align with docs/DATABASE_DESIGN.md and docs/USER_ROLES_AND_PERMISSIONS.md.
 */
export const USER_ROLES = Object.freeze({
  ADMIN: 'admin',
  PURCHASE_MANAGER: 'purchase_manager',
  GATE_STAFF: 'gate_staff',
  WAREHOUSE_STAFF: 'warehouse_staff',
  PRODUCTION_MANAGER: 'production_manager',
  PLANT_MANAGER: 'plant_manager',
});

export const USER_ROLE_VALUES = Object.freeze(Object.values(USER_ROLES));

/**
 * Controlled department values used for validating internal user accounts.
 */
export const DEPARTMENTS = Object.freeze({
  ADMINISTRATION: 'administration',
  PROCUREMENT: 'procurement',
  SECURITY: 'security',
  WAREHOUSE: 'warehouse',
  PRODUCTION: 'production',
  QUALITY: 'quality',
  MANAGEMENT: 'management',
  OPERATIONS: 'operations',
});

export const DEPARTMENT_VALUES = Object.freeze(Object.values(DEPARTMENTS));
