import { lazy } from 'react';
import { Route } from 'react-router-dom';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { PublicRouteGuard } from './PublicRouteGuard.jsx';
import { PUBLIC_ROUTES } from '../utils/navigation.js';

const LoginPage = lazy(() =>
  import('../pages/auth/LoginPage.jsx').then((m) => ({ default: m.LoginPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('../pages/auth/ForgotPasswordPage.jsx').then((m) => ({
    default: m.ForgotPasswordPage,
  }))
);

export function renderPublicRoutes() {
  return (
    <Route element={<PublicRouteGuard />}>
      <Route element={<AuthLayout />}>
        <Route path={PUBLIC_ROUTES.LOGIN} element={<LoginPage />} />
        <Route path={PUBLIC_ROUTES.FORGOT_PASSWORD} element={<ForgotPasswordPage />} />
      </Route>
    </Route>
  );
}
