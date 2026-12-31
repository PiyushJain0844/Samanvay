import { Route } from 'react-router-dom';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { LoginPage } from '../pages/auth/LoginPage.jsx';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage.jsx';
import { PUBLIC_ROUTES } from '../utils/navigation.js';

export function renderPublicRoutes() {
  return (
    <Route element={<AuthLayout />}>
      <Route path={PUBLIC_ROUTES.LOGIN} element={<LoginPage />} />
      <Route path={PUBLIC_ROUTES.FORGOT_PASSWORD} element={<ForgotPasswordPage />} />
    </Route>
  );
}
