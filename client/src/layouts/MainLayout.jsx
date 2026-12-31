import { Outlet } from 'react-router-dom';
import { Factory } from 'lucide-react';

export function MainLayout() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-6 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white">
            <Factory className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-slate-900">Samanvay</h1>
            <p className="text-xs text-slate-500">
              Industrial Material Tracking &amp; Production Readiness Platform
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        Samanvay MERN Monorepo Foundation
      </footer>
    </div>
  );
}
