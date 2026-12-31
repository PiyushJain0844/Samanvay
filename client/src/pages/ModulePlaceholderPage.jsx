import { Link, Outlet, useLocation } from 'react-router-dom';
import { ArrowLeft, Plus } from 'lucide-react';
import { Button, Card, CardContent, EmptyState } from '../components/ui/index.js';
import { PageContainer } from '../layouts/PageContainer.jsx';

export function ModulePlaceholderPage({ item }) {
  const { pathname } = useLocation();
  const Icon = item.icon;

  const tabs = item.children
    ? item.children.map((child) => ({
        label: child.label,
        path: child.path,
        end: child.path === item.path,
      }))
    : [];

  const activeChild = item.children
    ? item.children.find((child) =>
        child.path === item.path ? pathname === item.path : pathname === child.path
      )
    : null;

  const activeTitle =
    activeChild && activeChild.path !== item.path
      ? `${item.label} – ${activeChild.label}`
      : item.label;

  const activeDescription = activeChild?.description || item.description;

  return (
    <PageContainer
      title={activeTitle}
      description={activeDescription}
      badgeStatus="SCHEDULED"
      badgeLabel={item.isAdmin ? 'Admin Route Pending' : 'Module Pending'}
      tabs={tabs}
      actions={
        <>
          <Link to="/dashboard">
            <Button variant="secondary" size="sm" leftIcon={ArrowLeft}>
              Dashboard
            </Button>
          </Link>
          {item.actionLabel && (
            <Button size="sm" leftIcon={Plus} disabled>
              {item.actionLabel}
            </Button>
          )}
        </>
      }
    >
      <Card>
        <CardContent className="py-6">
          <EmptyState
            icon={Icon}
            title={`${activeTitle} is not active yet`}
            description={`${item.plannedStage} No dummy business records or placeholder metrics are shown here.`}
            className="border-0 py-10"
          />
          <Outlet />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
