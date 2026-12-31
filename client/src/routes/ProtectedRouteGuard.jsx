import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { LoadingState } from '../components/ui/index.js';
import { AccessDeniedPage } from '../pages/AccessDeniedPage.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { PUBLIC_ROUTES } from '../utils/navigation.js';

export function ProtectedRouteGuard({ allowedRoles }) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-canvas p-6">
        <LoadingState label="Verifying your session..." className="w-full max-w-sm" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to={PUBLIC_ROUTES.LOGIN} state={{ from: location }} replace />;
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(user?.role)) {
    return <AccessDeniedPage />;
  }

  return <Outlet />;
}
