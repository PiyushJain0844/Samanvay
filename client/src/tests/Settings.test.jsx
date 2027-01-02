import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SettingsPage } from '../pages/settings/SettingsPage.jsx';
import { settingService } from '../services/settingService.js';
import { useAuth } from '../hooks/useAuth.js';

vi.mock('../services/settingService.js', () => ({
  settingService: {
    get: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: vi.fn(),
}));

const SAMPLE_SETTINGS = {
  key: 'global',
  organisation: {
    organisationName: 'Samanvay Manufacturing Industries',
    plantName: 'Main Manufacturing Plant',
    address: 'Industrial Estate, Phase II',
    contactEmail: 'operations@samanvay.local',
    contactPhone: '+91 20 0000 0000',
  },
  operational: {
    defaultWarehouse: 'MAIN',
    supportedMaterialUnits: ['PCS', 'KG'],
    purchaseOrderNumbering: {
      prefix: 'PO',
      separator: '-',
      includeYear: true,
      sequenceDigits: 4,
    },
    goodsReceiptNumbering: {
      prefix: 'GRN',
      separator: '-',
      includeYear: true,
      sequenceDigits: 4,
    },
    requireDualControlForPoApproval: true,
    autoRecalculateReadinessOnStockChange: true,
  },
  notifications: {
    inAppEnabled: true,
    enabledCategories: ['purchase_order_created', 'material_shortage'],
    pollingIntervalSeconds: 30,
    lowStockAlertThresholdPercent: 100,
  },
  application: {
    dateFormat: 'DD/MM/YYYY',
    timeZone: 'Asia/Kolkata',
    defaultPaginationSize: 20,
  },
};

describe('Application Settings & Configuration UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders all 5 configuration sections for Admin and saves confirmed changes', async () => {
    useAuth.mockReturnValue({
      hasRole: (role) => role === 'admin',
    });
    settingService.get.mockResolvedValueOnce(SAMPLE_SETTINGS);
    settingService.update.mockResolvedValueOnce({
      ...SAMPLE_SETTINGS,
      organisation: { ...SAMPLE_SETTINGS.organisation, plantName: 'Chakan Plant' },
    });

    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Organisation Settings')).toBeInTheDocument();
    expect(screen.getByText('Plant & Warehouse Settings')).toBeInTheDocument();
    expect(screen.getByText('Operational Preferences')).toBeInTheDocument();
    expect(screen.getByText('Notification Preferences')).toBeInTheDocument();
    expect(screen.getByText('Application Preferences')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Plant Name/i), { target: { value: 'Chakan Plant' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Settings/i }));

    expect(await screen.findByText('Save Application Configuration?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Save/i }));

    await waitFor(() => {
      expect(settingService.update).toHaveBeenCalledWith(
        expect.objectContaining({
          organisation: expect.objectContaining({ plantName: 'Chakan Plant' }),
        })
      );
    });
    expect(
      await screen.findByText(
        'Global application configuration updated and recorded in audit logs.'
      )
    ).toBeInTheDocument();
  });

  it('renders read-only view without Save/Cancel controls for non-admin Plant Managers', async () => {
    useAuth.mockReturnValue({
      hasRole: () => false,
    });
    settingService.get.mockResolvedValueOnce(SAMPLE_SETTINGS);

    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/Read-Only View: Only Admin users can edit global application configuration/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Settings/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Plant Name/i)).toBeDisabled();
  });
});
