import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { Button, Card, CardContent } from '../components/ui/index.js';

export function NotFoundPage() {
  return (
    <Card className="mx-auto max-w-lg my-8">
      <CardContent className="flex flex-col items-center py-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-surface-border bg-slate-50 text-ink-muted">
          <Compass className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-5 font-mono text-xs font-semibold uppercase tracking-wider text-brand-600">
          Error 404
        </p>
        <h1 className="mt-1.5 text-xl font-semibold text-ink-primary">Page not found</h1>
        <p className="mt-2 max-w-sm text-sm text-ink-muted">
          The route you requested does not exist inside the Samanvay workspace. Return to Overview to continue navigating.
        </p>
        <Link to="/dashboard" className="mt-6">
          <Button leftIcon={ArrowLeft}>Return to Dashboard</Button>
        </Link>
      </CardContent>
    </Card>
  );
}
