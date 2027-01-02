import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Warehouse,
  Sliders,
  Bell,
  MonitorCog,
  Save,
  RotateCcw,
  Lock,
  CheckCircle2,
} from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  ErrorState,
  FormLabel,
  Input,
  LoadingState,
  Select,
  StatusBadge,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { settingService } from '../../services/settingService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';

const UNIT_OPTIONS = [
  { code: 'PCS', label: 'Pieces' },
  { code: 'KG', label: 'Kilograms' },
  { code: 'G', label: 'Grams' },
  { code: 'LTR', label: 'Litres' },
  { code: 'ML', label: 'Millilitres' },
  { code: 'MTR', label: 'Metres' },
  { code: 'SQM', label: 'Square metres' },
  { code: 'CUM', label: 'Cubic metres' },
  { code: 'BOX', label: 'Boxes' },
  { code: 'SET', label: 'Sets' },
  { code: 'ROLL', label: 'Rolls' },
  { code: 'PACK', label: 'Packs' },
];

const NOTIFICATION_CATEGORY_OPTIONS = [
  { value: 'purchase_order_created', label: 'PO Created' },
  { value: 'purchase_order_approval_required', label: 'PO Approval Required' },
  { value: 'purchase_order_approved', label: 'PO Approved' },
  { value: 'purchase_order_rejected', label: 'PO Rejected' },
  { value: 'dispatch_created', label: 'Dispatch Recorded' },
  { value: 'dispatch_delayed', label: 'Dispatch Delayed' },
  { value: 'vehicle_arrived', label: 'Vehicle Arrived' },
  { value: 'gate_verification_required', label: 'Gate Verification Required' },
  { value: 'goods_receipt_pending', label: 'Goods Receipt Pending' },
  { value: 'quality_discrepancy', label: 'Quality Discrepancy' },
  { value: 'inventory_low_stock', label: 'Low Stock Alert' },
  { value: 'material_shortage', label: 'Material Shortage' },
  { value: 'production_ready', label: 'Production Ready' },
  { value: 'production_not_ready', label: 'Production Not Ready' },
  { value: 'system_alert', label: 'System Alerts' },
];

const SEPARATOR_OPTIONS = [
  { value: '-', label: 'Hyphen (-)' },
  { value: '/', label: 'Slash (/)' },
  { value: '', label: 'None' },
];

const DATE_FORMAT_OPTIONS = [
  { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY (e.g. 08/03/2026)' },
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD (e.g. 2026-03-08)' },
  { value: 'MM/DD/YYYY', label: 'MM/DD/YYYY (e.g. 03/08/2026)' },
  { value: 'DD-MMM-YYYY', label: 'DD-MMM-YYYY (e.g. 08-Mar-2026)' },
];

const TIME_ZONE_OPTIONS = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST UTC+05:30)' },
  { value: 'UTC', label: 'UTC' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT UTC+08:00)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin (CET/CEST)' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST/PDT)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (JST UTC+09:00)' },
];

const PAGINATION_OPTIONS = [
  { value: '10', label: '10 rows per page' },
  { value: '15', label: '15 rows per page' },
  { value: '20', label: '20 rows per page' },
  { value: '25', label: '25 rows per page' },
  { value: '50', label: '50 rows per page' },
];

function cloneSettings(data) {
  return JSON.parse(JSON.stringify(data));
}

function formatNumberPreview(rule) {
  if (!rule?.prefix) return '—';
  const sep = rule.separator ?? '-';
  const digits = Math.max(3, Math.min(8, Number(rule.sequenceDigits || 4)));
  const seq = '1'.padStart(digits, '0');
  return rule.includeYear ? `${rule.prefix}${sep}2027${sep}${seq}` : `${rule.prefix}${sep}${seq}`;
}

export function SettingsPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');

  const [savedSettings, setSavedSettings] = useState(null);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [validationError, setValidationError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await settingService.get();
      setSavedSettings(cloneSettings(data));
      setForm(cloneSettings(data));
    } catch (err) {
      setLoadError(extractApiError(err).message || 'Failed to load application settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const isDirty = Boolean(
    form && savedSettings && JSON.stringify(form) !== JSON.stringify(savedSettings)
  );

  const updateSection = (section, field, value) => {
    setSaveSuccess('');
    setValidationError('');
    setForm((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [field]: value,
      },
    }));
  };

  const updateNumbering = (fieldKey, subField, value) => {
    setSaveSuccess('');
    setValidationError('');
    setForm((prev) => ({
      ...prev,
      operational: {
        ...prev.operational,
        [fieldKey]: {
          ...prev.operational[fieldKey],
          [subField]: value,
        },
      },
    }));
  };

  const toggleUnit = (code) => {
    if (!isAdmin) return;
    setSaveSuccess('');
    setValidationError('');
    setForm((prev) => {
      const current = prev.operational.supportedMaterialUnits || [];
      const exists = current.includes(code);
      const next = exists ? current.filter((c) => c !== code) : [...current, code];
      return {
        ...prev,
        operational: {
          ...prev.operational,
          supportedMaterialUnits: next,
        },
      };
    });
  };

  const toggleCategory = (cat) => {
    if (!isAdmin) return;
    setSaveSuccess('');
    setForm((prev) => {
      const current = prev.notifications.enabledCategories || [];
      const exists = current.includes(cat);
      const next = exists ? current.filter((c) => c !== cat) : [...current, cat];
      return {
        ...prev,
        notifications: {
          ...prev.notifications,
          enabledCategories: next,
        },
      };
    });
  };

  const handleCancel = () => {
    if (!savedSettings) return;
    setForm(cloneSettings(savedSettings));
    setValidationError('');
    setSaveError('');
    setSaveSuccess('');
  };

  const handleRequestSave = (e) => {
    e.preventDefault();
    if (!isAdmin || !form) return;
    setValidationError('');
    setSaveError('');
    setSaveSuccess('');

    if (!form.organisation.organisationName?.trim()) {
      setValidationError('Organisation name is required.');
      return;
    }
    if (!form.organisation.plantName?.trim()) {
      setValidationError('Plant name is required.');
      return;
    }
    if (!form.operational.defaultWarehouse?.trim()) {
      setValidationError('Default warehouse code is required.');
      return;
    }
    if ((form.operational.supportedMaterialUnits || []).length === 0) {
      setValidationError('At least one supported material unit must remain enabled.');
      return;
    }
    setShowConfirm(true);
  };

  const handleConfirmSave = async () => {
    if (!isAdmin || !form) return;
    setSaving(true);
    setSaveError('');
    try {
      const payload = {
        organisation: form.organisation,
        operational: {
          ...form.operational,
          purchaseOrderNumbering: {
            ...form.operational.purchaseOrderNumbering,
            sequenceDigits: Number(form.operational.purchaseOrderNumbering.sequenceDigits),
          },
          goodsReceiptNumbering: {
            ...form.operational.goodsReceiptNumbering,
            sequenceDigits: Number(form.operational.goodsReceiptNumbering.sequenceDigits),
          },
        },
        notifications: {
          ...form.notifications,
          pollingIntervalSeconds: Number(form.notifications.pollingIntervalSeconds),
          lowStockAlertThresholdPercent: Number(form.notifications.lowStockAlertThresholdPercent),
        },
        application: {
          ...form.application,
          defaultPaginationSize: Number(form.application.defaultPaginationSize),
        },
      };
      const updated = await settingService.update(payload);
      setSavedSettings(cloneSettings(updated));
      setForm(cloneSettings(updated));
      setShowConfirm(false);
      setSaveSuccess('Global application configuration updated and recorded in audit logs.');
    } catch (err) {
      setShowConfirm(false);
      setSaveError(extractApiError(err).message || 'Failed to save configuration changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageContainer
      title="Settings"
      description="Centralized platform configuration for organisation identity, plant warehouse defaults, document numbering, notifications, and display preferences."
      actions={
        isAdmin && form ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={!isDirty || saving}
              onClick={handleCancel}
            >
              <RotateCcw className="h-4 w-4" />
              Cancel Changes
            </Button>
            <Button
              type="submit"
              form="settings-form"
              variant="primary"
              disabled={!isDirty || saving}
              loading={saving}
            >
              <Save className="h-4 w-4" />
              Save Settings
            </Button>
          </div>
        ) : null
      }
    >
      {loading ? (
        <Card>
          <LoadingState label="Loading application configuration..." />
        </Card>
      ) : loadError ? (
        <Card>
          <ErrorState message={loadError} onRetry={loadSettings} />
        </Card>
      ) : form ? (
        <form id="settings-form" onSubmit={handleRequestSave} className="space-y-5">
          {!isAdmin ? (
            <Card className="border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <div className="flex items-center gap-2 font-medium">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  Read-Only View: Only Admin users can edit global application configuration.
                </span>
              </div>
            </Card>
          ) : null}

          {validationError ? (
            <Card className="border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
              {validationError}
            </Card>
          ) : null}

          {saveError ? (
            <Card className="border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
              {saveError}
            </Card>
          ) : null}

          {saveSuccess ? (
            <Card className="border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{saveSuccess}</span>
              </div>
            </Card>
          ) : null}

          {/* 1. Organisation Settings */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-brand-600" />
                <CardTitle>Organisation Settings</CardTitle>
              </div>
              <CardDescription>
                Legal company identity, primary plant designation, and official contact details.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <FormLabel htmlFor="org-name" required>
                  Organisation Name
                </FormLabel>
                <Input
                  id="org-name"
                  disabled={!isAdmin}
                  value={form.organisation.organisationName}
                  onChange={(e) => updateSection('organisation', 'organisationName', e.target.value)}
                />
              </div>
              <div>
                <FormLabel htmlFor="plant-name" required>
                  Plant Name
                </FormLabel>
                <Input
                  id="plant-name"
                  disabled={!isAdmin}
                  value={form.organisation.plantName}
                  onChange={(e) => updateSection('organisation', 'plantName', e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <FormLabel htmlFor="org-address">Plant Address</FormLabel>
                <Input
                  id="org-address"
                  disabled={!isAdmin}
                  value={form.organisation.address}
                  onChange={(e) => updateSection('organisation', 'address', e.target.value)}
                />
              </div>
              <div>
                <FormLabel htmlFor="org-email" required>
                  Contact Email
                </FormLabel>
                <Input
                  id="org-email"
                  type="email"
                  disabled={!isAdmin}
                  value={form.organisation.contactEmail}
                  onChange={(e) => updateSection('organisation', 'contactEmail', e.target.value)}
                />
              </div>
              <div>
                <FormLabel htmlFor="org-phone">Contact Phone</FormLabel>
                <Input
                  id="org-phone"
                  disabled={!isAdmin}
                  value={form.organisation.contactPhone}
                  onChange={(e) => updateSection('organisation', 'contactPhone', e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          {/* 2. Plant & Warehouse Settings */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Warehouse className="h-4 w-4 text-brand-600" />
                <CardTitle>Plant &amp; Warehouse Settings</CardTitle>
              </div>
              <CardDescription>
                Default receiving warehouse location and supported Material Master measurement units.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="max-w-sm">
                <FormLabel htmlFor="default-warehouse" required>
                  Default Warehouse Code
                </FormLabel>
                <Input
                  id="default-warehouse"
                  disabled={!isAdmin}
                  value={form.operational.defaultWarehouse}
                  onChange={(e) =>
                    updateSection('operational', 'defaultWarehouse', e.target.value.toUpperCase())
                  }
                />
              </div>

              <div>
                <FormLabel required>Supported Material Units</FormLabel>
                <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3 lg:grid-cols-4">
                  {UNIT_OPTIONS.map((unit) => {
                    const checked = (form.operational.supportedMaterialUnits || []).includes(
                      unit.code
                    );
                    return (
                      <label
                        key={unit.code}
                        className={`flex cursor-pointer items-center gap-2 rounded-control border px-3 py-2 text-xs transition-colors ${
                          checked
                            ? 'border-brand-300 bg-brand-50/40 text-ink-primary'
                            : 'border-surface-border bg-white text-ink-secondary'
                        } ${!isAdmin ? 'cursor-not-allowed opacity-70' : ''}`}
                      >
                        <input
                          type="checkbox"
                          disabled={!isAdmin}
                          checked={checked}
                          onChange={() => toggleUnit(unit.code)}
                          className="h-3.5 w-3.5 rounded border-surface-borderStrong text-brand-600"
                        />
                        <span className="font-mono font-semibold">{unit.code}</span>
                        <span className="text-ink-muted">{unit.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 3. Operational Preferences */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-brand-600" />
                <CardTitle>Operational Preferences</CardTitle>
              </div>
              <CardDescription>
                Document numbering rules for Purchase Orders and Goods Receipts, plus workflow policies.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* PO Numbering */}
                <div className="space-y-3 rounded-control border border-surface-border bg-surface-subtle p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink-primary">
                      Purchase Order Numbering
                    </span>
                    <StatusBadge
                      status="INFO"
                      variant="info"
                      dot={false}
                      label={`Preview: ${formatNumberPreview(form.operational.purchaseOrderNumbering)}`}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <FormLabel htmlFor="po-prefix">Prefix</FormLabel>
                      <Input
                        id="po-prefix"
                        disabled={!isAdmin}
                        value={form.operational.purchaseOrderNumbering.prefix}
                        onChange={(e) =>
                          updateNumbering(
                            'purchaseOrderNumbering',
                            'prefix',
                            e.target.value.toUpperCase()
                          )
                        }
                      />
                    </div>
                    <div>
                      <FormLabel htmlFor="po-sep">Separator</FormLabel>
                      <Select
                        id="po-sep"
                        disabled={!isAdmin}
                        options={SEPARATOR_OPTIONS}
                        value={form.operational.purchaseOrderNumbering.separator}
                        onChange={(e) =>
                          updateNumbering('purchaseOrderNumbering', 'separator', e.target.value)
                        }
                      />
                    </div>
                    <div>
                      <FormLabel htmlFor="po-digits">Sequence Digits</FormLabel>
                      <Input
                        id="po-digits"
                        type="number"
                        min={3}
                        max={8}
                        disabled={!isAdmin}
                        value={form.operational.purchaseOrderNumbering.sequenceDigits}
                        onChange={(e) =>
                          updateNumbering(
                            'purchaseOrderNumbering',
                            'sequenceDigits',
                            e.target.value
                          )
                        }
                      />
                    </div>
                    <label className="flex items-center gap-2 pt-5 text-xs text-ink-secondary">
                      <input
                        type="checkbox"
                        disabled={!isAdmin}
                        checked={Boolean(form.operational.purchaseOrderNumbering.includeYear)}
                        onChange={(e) =>
                          updateNumbering(
                            'purchaseOrderNumbering',
                            'includeYear',
                            e.target.checked
                          )
                        }
                      />
                      Include Year
                    </label>
                  </div>
                </div>

                {/* GRN Numbering */}
                <div className="space-y-3 rounded-control border border-surface-border bg-surface-subtle p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink-primary">
                      Goods Receipt Numbering
                    </span>
                    <StatusBadge
                      status="INFO"
                      variant="info"
                      dot={false}
                      label={`Preview: ${formatNumberPreview(form.operational.goodsReceiptNumbering)}`}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <FormLabel htmlFor="grn-prefix">Prefix</FormLabel>
                      <Input
                        id="grn-prefix"
                        disabled={!isAdmin}
                        value={form.operational.goodsReceiptNumbering.prefix}
                        onChange={(e) =>
                          updateNumbering(
                            'goodsReceiptNumbering',
                            'prefix',
                            e.target.value.toUpperCase()
                          )
                        }
                      />
                    </div>
                    <div>
                      <FormLabel htmlFor="grn-sep">Separator</FormLabel>
                      <Select
                        id="grn-sep"
                        disabled={!isAdmin}
                        options={SEPARATOR_OPTIONS}
                        value={form.operational.goodsReceiptNumbering.separator}
                        onChange={(e) =>
                          updateNumbering('goodsReceiptNumbering', 'separator', e.target.value)
                        }
                      />
                    </div>
                    <div>
                      <FormLabel htmlFor="grn-digits">Sequence Digits</FormLabel>
                      <Input
                        id="grn-digits"
                        type="number"
                        min={3}
                        max={8}
                        disabled={!isAdmin}
                        value={form.operational.goodsReceiptNumbering.sequenceDigits}
                        onChange={(e) =>
                          updateNumbering(
                            'goodsReceiptNumbering',
                            'sequenceDigits',
                            e.target.value
                          )
                        }
                      />
                    </div>
                    <label className="flex items-center gap-2 pt-5 text-xs text-ink-secondary">
                      <input
                        type="checkbox"
                        disabled={!isAdmin}
                        checked={Boolean(form.operational.goodsReceiptNumbering.includeYear)}
                        onChange={(e) =>
                          updateNumbering('goodsReceiptNumbering', 'includeYear', e.target.checked)
                        }
                      />
                      Include Year
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:gap-6">
                <label className="flex items-center gap-2 text-xs text-ink-primary">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={Boolean(form.operational.requireDualControlForPoApproval)}
                    onChange={(e) =>
                      updateSection(
                        'operational',
                        'requireDualControlForPoApproval',
                        e.target.checked
                      )
                    }
                  />
                  Enforce separation of duties on PO approval (prevent self-approval)
                </label>
                <label className="flex items-center gap-2 text-xs text-ink-primary">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={Boolean(form.operational.autoRecalculateReadinessOnStockChange)}
                    onChange={(e) =>
                      updateSection(
                        'operational',
                        'autoRecalculateReadinessOnStockChange',
                        e.target.checked
                      )
                    }
                  />
                  Automatically flag readiness recalculation after inventory movements
                </label>
              </div>
            </CardContent>
          </Card>

          {/* 4. Notification Preferences */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-brand-600" />
                <CardTitle>Notification Preferences</CardTitle>
              </div>
              <CardDescription>
                Control global in-app alert delivery, polling cadence, and active notification
                categories.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="flex items-center gap-2 pt-2 text-xs font-medium text-ink-primary">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={Boolean(form.notifications.inAppEnabled)}
                    onChange={(e) =>
                      updateSection('notifications', 'inAppEnabled', e.target.checked)
                    }
                  />
                  Enable In-App Notifications
                </label>
                <div>
                  <FormLabel htmlFor="notif-polling">Polling Interval (seconds)</FormLabel>
                  <Input
                    id="notif-polling"
                    type="number"
                    min={10}
                    max={300}
                    disabled={!isAdmin}
                    value={form.notifications.pollingIntervalSeconds}
                    onChange={(e) =>
                      updateSection('notifications', 'pollingIntervalSeconds', e.target.value)
                    }
                  />
                </div>
                <div>
                  <FormLabel htmlFor="low-stock-pct">Low Stock Threshold (%)</FormLabel>
                  <Input
                    id="low-stock-pct"
                    type="number"
                    min={1}
                    max={100}
                    disabled={!isAdmin}
                    value={form.notifications.lowStockAlertThresholdPercent}
                    onChange={(e) =>
                      updateSection(
                        'notifications',
                        'lowStockAlertThresholdPercent',
                        e.target.value
                      )
                    }
                  />
                </div>
              </div>

              <div>
                <FormLabel>Enabled In-App Notification Categories</FormLabel>
                <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2 lg:grid-cols-3">
                  {NOTIFICATION_CATEGORY_OPTIONS.map((cat) => {
                    const checked = (form.notifications.enabledCategories || []).includes(
                      cat.value
                    );
                    return (
                      <label
                        key={cat.value}
                        className={`flex cursor-pointer items-center gap-2 rounded-control border px-3 py-1.5 text-xs ${
                          checked
                            ? 'border-brand-300 bg-brand-50/40 text-ink-primary'
                            : 'border-surface-border bg-white text-ink-muted'
                        } ${!isAdmin ? 'cursor-not-allowed opacity-70' : ''}`}
                      >
                        <input
                          type="checkbox"
                          disabled={!isAdmin}
                          checked={checked}
                          onChange={() => toggleCategory(cat.value)}
                        />
                        <span>{cat.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 5. Application Preferences */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <MonitorCog className="h-4 w-4 text-brand-600" />
                <CardTitle>Application Preferences</CardTitle>
              </div>
              <CardDescription>
                Display formatting standards and table pagination defaults across Samanvay modules.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <FormLabel htmlFor="app-date-format">Date Format</FormLabel>
                <Select
                  id="app-date-format"
                  disabled={!isAdmin}
                  options={DATE_FORMAT_OPTIONS}
                  value={form.application.dateFormat}
                  onChange={(e) => updateSection('application', 'dateFormat', e.target.value)}
                />
              </div>
              <div>
                <FormLabel htmlFor="app-tz">Time Zone</FormLabel>
                <Select
                  id="app-tz"
                  disabled={!isAdmin}
                  options={TIME_ZONE_OPTIONS}
                  value={form.application.timeZone}
                  onChange={(e) => updateSection('application', 'timeZone', e.target.value)}
                />
              </div>
              <div>
                <FormLabel htmlFor="app-page-size">Default Pagination Size</FormLabel>
                <Select
                  id="app-page-size"
                  disabled={!isAdmin}
                  options={PAGINATION_OPTIONS}
                  value={String(form.application.defaultPaginationSize)}
                  onChange={(e) =>
                    updateSection(
                      'application',
                      'defaultPaginationSize',
                      Number(e.target.value)
                    )
                  }
                />
              </div>
            </CardContent>
          </Card>
        </form>
      ) : null}

      <ConfirmDialog
        open={showConfirm}
        onClose={() => setShowConfirm(false)}
        onConfirm={handleConfirmSave}
        loading={saving}
        tone="primary"
        title="Save Application Configuration?"
        message="Updating global Samanvay settings will apply immediately across operational workflows and generate an immutable audit log entry."
        confirmLabel="Confirm & Save"
      />
    </PageContainer>
  );
}
