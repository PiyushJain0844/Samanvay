import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { LoadingState } from '../components/ui/index.js';
import { SidebarProvider } from '../context/SidebarContext.jsx';
import { Sidebar } from './Sidebar.jsx';
import { Topbar } from './Topbar.jsx';

export function MainLayout() {
  return (
    <SidebarProvider>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-control focus:bg-brand-600 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-md"
      >
        Skip to main content
      </a>
      <div className="flex min-h-screen w-full overflow-x-hidden bg-surface-canvas text-ink-primary">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main id="main-content" tabIndex={-1} className="flex-1 w-full min-w-0 px-4 py-6 sm:px-6 lg:px-8 focus:outline-none">
            <div className="mx-auto w-full max-w-7xl">
              <Suspense fallback={<LoadingState label="Loading module..." className="py-12" />}>
                <Outlet />
              </Suspense>
            </div>
          </main>
          <footer className="border-t border-surface-border bg-white px-4 py-3 text-center text-[11px] text-ink-muted sm:flex sm:items-center sm:justify-between lg:px-8">
            <span>Samanvay — Connecting Materials. Coordinating Production.</span>
            <span>Industrial Material Tracking &amp; Production Readiness Platform</span>
          </footer>
        </div>
      </div>
    </SidebarProvider>
  );
}
