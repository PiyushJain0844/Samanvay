import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { Button, Card, CardContent } from '../components/ui/index.js';

export function AccessDeniedPage() {
  return (
    <Card className="mx-auto my-8 max-w-lg">
      <CardContent className="flex flex-col items-center py-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-5 font-mono text-xs font-semibold uppercase tracking-wider text-rose-600">
          Error 403
        </p>
        <h1 className="mt-1.5 text-xl font-semibold text-ink-primary">Access denied</h1>
        <p className="mt-2 max-w-sm text-sm text-ink-muted">
          Your account role does not have permission to open this page. Contact your plant administrator if you require access.
        </p>
        <Link to="/dashboard" className="mt-6">
          <Button leftIcon={ArrowLeft}>Return to Dashboard</Button>
        </Link>
      </CardContent>
    </Card>
  );
}
