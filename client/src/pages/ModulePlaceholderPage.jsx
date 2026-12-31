import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button, Card, CardContent, EmptyState, StatusBadge } from '../components/ui/index.js';

export function ModulePlaceholderPage({ item }) {
  const Icon = item.icon;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-ink-primary sm:text-2xl">
              {item.label}
            </h1>
            <StatusBadge status="SCHEDULED" label="Module Pending" />
          </div>
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">{item.description}</p>
        </div>
        <Link to="/">
          <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
            Back to Overview
          </Button>
        </Link>
      </div>

      <Card>
        <CardContent className="py-6">
          <EmptyState
            icon={Icon}
            title={`${item.label} is not active yet`}
            description={`${item.plannedStage} No placeholder business metrics are shown here to avoid misrepresenting operational data.`}
            className="border-0 py-10"
          />
        </CardContent>
      </Card>
    </div>
  );
}
