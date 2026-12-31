import { Outlet } from 'react-router-dom';

/**
 * Auth/RBAC route guard boundary.
 * Passes through until the Authentication module connects real session state.
 * Never injects a fake user or bypasses future backend authorization.
 */
export function ProtectedRouteGuard({ allowedRoles: _allowedRoles }) {
  return <Outlet />;
}
