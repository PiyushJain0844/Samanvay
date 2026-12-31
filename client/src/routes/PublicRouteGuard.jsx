import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { LoadingState } from '../components/ui/index.js';
import { useAuth } from '../hooks/useAuth.js';
import { getDefaultRouteForRole } from '../utils/roles.js';

export function PublicRouteGuard() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-canvas p-6">
        <LoadingState label="Checking session..." className="w-full max-w-sm" />
      </div>
    );
  }

  if (isAuthenticated) {
    const target = location.state?.from?.pathname || getDefaultRouteForRole(user?.role);
    return <Navigate to={target} replace />;
  }

  return <Outlet />;
}
