import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Gauge,
  Layers,
  ShieldCheck,
  Truck,
  Boxes,
  Info,
} from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  Pagination,
  PasswordInput,
  SearchFilterBar,
  Select,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
  Tooltip,
} from '../components/ui/index.js';
import { ALL_NAV_ITEMS } from '../utils/navigation.js';

const WORKFLOW_STAGES = [
  { step: '01', title: 'Purchase Order', note: 'Commitment only', icon: FileText, path: '/purchase-orders' },
  { step: '02', title: 'Supplier Dispatch', note: 'In-transit log', icon: Truck, path: '/dispatches' },
  { step: '03', title: 'Gate Arrival', note: 'Security entry', icon: ShieldCheck, path: '/gate-arrivals' },
  { step: '04', title: 'Warehouse Check', note: 'Count & quality', icon: ClipboardCheck, path: '/goods-receipts' },
  { step: '05', title: 'Goods Receipt', note: 'Post once', icon: CheckCircle2, path: '/goods-receipts' },
  { step: '06', title: 'Accepted Stock', note: 'Available ledger', icon: Boxes, path: '/inventory' },
  { step: '07', title: 'Prod. Readiness', note: 'Reserve & build', icon: Gauge, path: '/production/readiness' },
];

const BADGE_SAMPLES = [
  'DRAFT',
  'ISSUED',
  'IN_TRANSIT',
  'UNDER_INSPECTION',
  'VERIFIED',
  'POSTED',
  'READY',
  'PARTIALLY_READY',
  'NOT_READY',
  'SHORT',
  'DAMAGED',
  'REJECTED',
];

export function OverviewPage() {
  const [searchValue, setSearchValue] = useState('');
  const [stateTab, setStateTab] = useState('empty');
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [demoPage, setDemoPage] = useState(1);

  const plannedModules = ALL_NAV_ITEMS.filter((item) => item.path !== '/dashboard');

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-ink-primary sm:text-2xl">
              Platform Overview
            </h1>
            <StatusBadge status="ACTIVE" label="Design System Ready" />
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            Connecting Materials. Coordinating Production. — Frontend foundation ready for module integration.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Tooltip content="Preview reusable dialog component">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(true)}>
              Preview Modal
            </Button>
          </Tooltip>
          <Button size="sm" onClick={() => setConfirmOpen(true)}>
            Preview Confirm
          </Button>
        </div>
      </div>

      {/* Honest operational notice */}
      <div className="flex items-start gap-3 rounded-panel border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs leading-5 text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p>
          <span className="font-semibold">Foundation stage:</span> No live plant records or fake operational
          metrics are displayed. Authentication, master data, inbound tracking, inventory, and production
          readiness modules will connect to the API starting in subsequent prompts.
        </p>
      </div>

      {/* Core 7-stage material flow */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Core Material Tracking Workflow</CardTitle>
            <CardDescription>
              Inventory increases only after warehouse verification and idempotent Goods Receipt posting.
            </CardDescription>
          </div>
          <span className="text-[11px] font-medium text-ink-muted">7 Coordinated Stages</span>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-7">
            {WORKFLOW_STAGES.map((stage, index) => {
              const Icon = stage.icon;
              return (
                <Link
                  key={stage.step}
                  to={stage.path}
                  className="group relative flex flex-col rounded-control border border-surface-border bg-slate-50/70 p-3 transition-colors hover:border-brand-200 hover:bg-brand-50/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-ink-subtle tabular-nums">
                      {stage.step}
                    </span>
                    <Icon className="h-4 w-4 text-ink-muted group-hover:text-brand-600" aria-hidden="true" />
                  </div>
                  <p className="mt-2.5 text-xs font-semibold text-ink-primary">{stage.title}</p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">{stage.note}</p>
                  {index < WORKFLOW_STAGES.length - 1 && (
                    <ArrowRight
                      className="hidden xl:block absolute -right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full bg-white text-ink-subtle ring-1 ring-surface-border"
                      aria-hidden="true"
                    />
                  )}
                </Link>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Module Directory Table (real structural metadata, zero fake metrics) */}
      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>Application Module Readiness</CardTitle>
            <CardDescription>
              Navigation routes configured in the Samanvay workspace shell.
            </CardDescription>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            {plannedModules.length} Modules
          </span>
        </CardHeader>

        <div className="border-b border-surface-border px-5 py-3 bg-slate-50/40">
          <SearchFilterBar
            searchValue={searchValue}
            onSearchChange={setSearchValue}
            searchPlaceholder="Filter modules..."
            onReset={() => setSearchValue('')}
          />
        </div>

        <TableContainer className="border-0 rounded-none shadow-none">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Module</TableHeaderCell>
                <TableHeaderCell>Group</TableHeaderCell>
                <TableHeaderCell>Route</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell align="right">Action</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {plannedModules
                .filter((mod) => {
                  const q = searchValue.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    mod.label.toLowerCase().includes(q) ||
                    mod.groupLabel.toLowerCase().includes(q) ||
                    mod.path.toLowerCase().includes(q)
                  );
                })
                .map((mod) => (
                  <TableRow key={mod.key} interactive>
                    <TableCell className="font-medium text-ink-primary whitespace-nowrap">
                      {mod.label}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{mod.groupLabel}</TableCell>
                    <TableCell className="font-mono text-xs text-ink-muted whitespace-nowrap">
                      {mod.path}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status="SCHEDULED" label="Shell Ready" />
                    </TableCell>
                    <TableCell align="right">
                      <Link
                        to={mod.path}
                        className="text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline whitespace-nowrap"
                      >
                        Open
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </TableContainer>

        <Pagination
          page={demoPage}
          totalPages={1}
          totalItems={plannedModules.length}
          pageSize={plannedModules.length}
          onPageChange={setDemoPage}
        />
      </Card>

      {/* Design System Reference Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Status Badges &amp; Actions</CardTitle>
              <CardDescription>
                Restrained semantic indicators aligned with Samanvay workflows.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap gap-2">
              {BADGE_SAMPLES.map((status) => (
                <StatusBadge key={status} status={status} />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-surface-border pt-4">
              <Button variant="primary" size="sm">Primary</Button>
              <Button variant="secondary" size="sm">Secondary</Button>
              <Button variant="ghost" size="sm">Ghost</Button>
              <Button variant="danger" size="sm">Danger</Button>
              <Button variant="primary" size="sm" disabled>Disabled</Button>
              <Button variant="primary" size="sm" loading>Saving</Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Form Controls Preview</CardTitle>
              <CardDescription>
                Accessible labels, focus rings, hints, and password visibility toggles.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Material Code"
                placeholder="e.g. RM-STEEL-12"
                hint="Reference format only"
              />
              <Select
                label="Unit of Measure"
                placeholder="Select unit"
                options={[
                  { value: 'KG', label: 'Kilograms (KG)' },
                  { value: 'PCS', label: 'Pieces (PCS)' },
                  { value: 'LTR', label: 'Litres (LTR)' },
                ]}
              />
            </div>
            <PasswordInput label="Password Field" placeholder="Enter password" />
            <Textarea label="Inspection Notes" rows={2} placeholder="Optional remarks..." />
          </CardContent>
        </Card>
      </div>

      {/* Reusable Feedback States Preview */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Reusable Feedback States</CardTitle>
            <CardDescription>
              Switch states to inspect empty, loading, and recoverable error components.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'empty', label: 'Empty' },
              { id: 'loading', label: 'Loading' },
              { id: 'error', label: 'Error' },
            ].map((tab) => (
              <Button
                key={tab.id}
                size="sm"
                variant={stateTab === tab.id ? 'primary' : 'secondary'}
                onClick={() => setStateTab(tab.id)}
              >
                {tab.label}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {stateTab === 'empty' && (
            <EmptyState
              title="No operational records yet"
              description="This state displays cleanly when a table or queue has no matching records from the backend API."
            />
          )}
          {stateTab === 'loading' && (
            <LoadingState label="Fetching records from server..." />
          )}
          {stateTab === 'error' && (
            <ErrorState
              title="Sample recoverable error"
              message="Network or server errors surface cleanly with a retry trigger instead of blank screens."
              onRetry={() => setStateTab('empty')}
            />
          )}
        </CardContent>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Reusable Modal Dialog"
        description="Keyboard Escape, backdrop click, and responsive scrolling are built in."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              Close
            </Button>
            <Button size="sm" onClick={() => setModalOpen(false)}>
              Acknowledge
            </Button>
          </>
        }
      >
        <p className="leading-6">
          This modal component will back workflows such as creating suppliers, recording gate entries,
          inspecting discrepancy details, and viewing audit diffs.
        </p>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => setConfirmOpen(false)}
        tone="warning"
        title="Confirmation Dialog Preview"
        message="Irreversible actions—such as posting a verified Goods Receipt or approving a manual stock adjustment—will require explicit confirmation."
        confirmLabel="Understood"
      />
    </div>
  );
}
