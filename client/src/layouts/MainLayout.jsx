import { Outlet } from 'react-router-dom';
import { SidebarProvider } from '../context/SidebarContext.jsx';
import { Sidebar } from './Sidebar.jsx';
import { Topbar } from './Topbar.jsx';

export function MainLayout() {
  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full overflow-x-hidden bg-surface-canvas text-ink-primary">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main className="flex-1 w-full min-w-0 px-4 py-6 sm:px-6 lg:px-8">
            <div className="mx-auto w-full max-w-7xl">
              <Outlet />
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
