import { Suspense } from 'react';
import { BrowserRouter, Routes } from 'react-router-dom';
import { LoadingState } from '../components/ui/index.js';
import { renderPublicRoutes } from './PublicRoutes.jsx';
import { renderProtectedRoutes } from './ProtectedRoutes.jsx';

export function AppRouteTree() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-surface-canvas p-6">
          <LoadingState label="Loading Samanvay..." className="w-full max-w-sm" />
        </div>
      }
    >
      <Routes>
        {renderPublicRoutes()}
        {renderProtectedRoutes()}
      </Routes>
    </Suspense>
  );
}

export function AppRoutes() {
  return (
    <BrowserRouter>
      <AppRouteTree />
    </BrowserRouter>
  );
}
