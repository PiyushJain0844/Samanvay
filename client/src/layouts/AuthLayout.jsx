import { Outlet } from 'react-router-dom';
import { SamanvayLogo } from '../components/brand/SamanvayLogo.jsx';

export function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col justify-between bg-surface-canvas px-4 py-8 text-ink-primary sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-6">
        <div className="mb-6 flex justify-center">
          <SamanvayLogo showTagline />
        </div>

        <div className="rounded-panel border border-surface-border bg-white p-6 shadow-panel sm:p-8">
          <Outlet />
        </div>
      </div>

      <footer className="text-center text-[11px] text-ink-muted">
        Samanvay — Industrial Material Tracking &amp; Production Readiness Platform
      </footer>
    </div>
  );
}
