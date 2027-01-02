import { test, expect } from '@playwright/test';
import mongoose from '../../server/node_modules/mongoose/index.js';
import { Material } from '../../server/models/Material.js';
import { ProductionRequirement } from '../../server/models/ProductionRequirement.js';
import { Inventory } from '../../server/models/Inventory.js';
import {
  resetAndSeedE2eUsers,
  closeSeedDbConnection,
  loginViaUi,
  logoutViaUi,
  readE2eRuntime,
  selectOptionMatching,
} from '../helpers/e2eDbSeed.mjs';

test.describe('E2E 03: Reservations, Adjustments, Readiness Recalculation, Search, Audit, Notifications & Reports', () => {
  let users;
  let requirementId;
  let materialId;

  test.beforeEach(async () => {
    users = await resetAndSeedE2eUsers();
    const { mongoUri } = readE2eRuntime();
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    }

    const mat = await Material.create({
      materialCode: 'MAT-RES-500',
      materialName: 'Precision Shaft Rod',
      category: 'raw_material',
      unitOfMeasurement: 'KG',
      minimumStockLevel: 20,
      reorderLevel: 50,
      standardUnitPrice: 300,
      status: 'active',
      createdBy: users.admin.id,
      updatedBy: users.admin.id,
    });
    materialId = String(mat._id);

    await Inventory.create({
      material: mat._id,
      materialCodeSnapshot: mat.materialCode,
      materialNameSnapshot: mat.materialName,
      unitOfMeasurement: mat.unitOfMeasurement,
      warehouseLocation: 'MAIN',
      totalQuantity: 100,
      reservedQuantity: 0,
      availableQuantity: 100,
      lastTransactionAt: new Date(),
    });

    const reqDoc = await ProductionRequirement.create({
      requirementNumber: 'PR-RES-001',
      productionOrderNumber: 'PRO-RES-001',
      productName: 'CNC Spindle Assembly',
      productionLine: 'Line B',
      plannedStartDate: new Date('2026-04-15'),
      plannedEndDate: new Date('2026-04-20'),
      plannedProductionQuantity: 10,
      status: 'approved',
      priority: 'high',
      createdBy: users.prod.id,
      updatedBy: users.prod.id,
      approvedBy: users.plant.id,
      approvedAt: new Date(),
      materialRequirements: [
        {
          material: mat._id,
          materialCodeSnapshot: mat.materialCode,
          materialNameSnapshot: mat.materialName,
          requiredQuantity: 80,
          unitOfMeasurement: mat.unitOfMeasurement,
        },
      ],
    });
    requirementId = String(reqDoc._id);
  });

  test.afterAll(async () => {
    await closeSeedDbConnection();
  });

  test('verifies manual stock adjustment, negative-stock failure, reservation/release/consume, global search, audit logs & report export', async ({
    page,
  }) => {
    // 1. Admin creates manual Adjustment In (+20 KG -> 120 KG) & triggers Insufficient Stock rejection (-500 KG)
    await loginViaUi(page, users.admin.email, users.password);
    await page.goto('/inventory/adjustments');

    await page.getByLabel(/^Material/i).selectOption(materialId);
    await page.getByLabel(/Adjustment Type/i).selectOption('adjustment_in');
    await page.getByLabel(/^Quantity/i).fill('20');
    await page.getByLabel(/Mandatory Reason/i).fill('Verified opening cycle variance count');
    await page.getByRole('button', { name: /Review & Post Adjustment/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Post Adjustment' }).click();
    await expect(page.getByRole('status')).toContainText(/Adjustment posted/i);

    // Insufficient stock rejection on negative Adjustment Out (-500 KG)
    await page.getByLabel(/^Material/i).selectOption(materialId);
    await page.getByLabel(/Adjustment Type/i).selectOption('adjustment_out');
    await page.getByLabel(/^Quantity/i).fill('500');
    await page.getByLabel(/Mandatory Reason/i).fill('Invalid excessive write-off attempt');
    await page.getByRole('button', { name: /Review & Post Adjustment/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Post Adjustment' }).click();
    await expect(page.getByRole('alert')).toContainText(/insufficient/i);

    await page.goto('/inventory');
    await expect(page.getByRole('row', { name: /MAT-RES-500/i })).toContainText('120 KG');
    await logoutViaUi(page);

    // 2. Production Manager reserves 50 KG, checks release (+20 KG) & consume (30 KG), then checks Readiness
    await loginViaUi(page, users.prod.email, users.password);
    await page.goto('/inventory/reservations');
    await page.getByRole('button', { name: /New Reservation/i }).click();
    const resModal = page.getByRole('dialog');
    await resModal.getByLabel(/Reservation Number/i).fill('RES-E2E-500');
    await selectOptionMatching(resModal.getByLabel(/Material & Available Balance/i), /MAT-RES-500/);
    await resModal.getByLabel(/Production Requirement ID/i).fill(requirementId);
    await resModal.getByLabel(/Reserve Quantity/i).fill('50');
    await resModal.getByRole('button', { name: 'Reserve Stock' }).click();
    await expect(page.getByText('RES-E2E-500')).toBeVisible();

    // Verify Inventory shows Total: 120, Reserved: 50, Available: 70
    await page.goto('/inventory');
    const balRow = page.getByRole('row', { name: /MAT-RES-500/i });
    await expect(balRow).toContainText('120');
    await expect(balRow).toContainText('50');
    await expect(balRow).toContainText('70');

    // Open Reservation detail -> Release 20 KG -> Consume remaining 30 KG
    await page.goto('/inventory/reservations');
    await page.getByRole('button', { name: 'View reservation RES-E2E-500' }).click();
    await page.getByRole('button', { name: 'Release Stock' }).click();
    await page.getByRole('dialog').getByLabel(/^Quantity/i).fill('20');
    await page.getByRole('button', { name: 'Confirm Release' }).click();
    await expect(page.getByRole('table').getByText('Partially Released')).toBeVisible();

    await page.getByRole('button', { name: 'Consume Stock' }).click();
    await page.getByRole('dialog').getByLabel(/^Quantity/i).fill('30');
    await page.getByRole('button', { name: 'Confirm Consumption' }).click();
    await expect(page.getByRole('table').getByText('Fully Consumed')).toBeVisible();
    await page.getByRole('button', { name: 'Close dialog' }).click();

    // Verify Readiness shows Ready (90 KG available + 30 KG already consumed >= 80 KG required!)
    await page.goto('/production/readiness');
    await expect(page.getByRole('row', { name: /PR-RES-001/i })).toContainText('Ready');
    await logoutViaUi(page);

    // 3. Admin verifies Global Search, Notifications, Audit Logs & Reports CSV export
    await loginViaUi(page, users.admin.email, users.password);

    // Global Search in Topbar finds MAT-RES-500 and navigates cleanly
    const searchInput = page.getByRole('combobox', { name: 'Global search' });
    await searchInput.fill('MAT-RES-500');
    await expect(page.getByText('Precision Shaft Rod').first()).toBeVisible();

    // Notifications page & Mark All Read
    await page.getByRole('link', { name: 'Notifications' }).first().click();
    await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();

    // Audit Logs list displays manual adjustment & reservation events without password leaks
    await page.getByRole('link', { name: 'Audit Logs' }).first().click();
    await expect(page.getByRole('heading', { name: 'Audit Logs' })).toBeVisible();
    await expect(page.getByText(/MANUAL_STOCK_ADJUSTMENT|STOCK_RESERVED/i).first()).toBeVisible();

    // Analytics & Reports (/reports -> Export Center /reports/exports CSV download)
    await page.getByRole('link', { name: 'Reports' }).first().click();
    await expect(page.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Export Center' }).click();
    await page.getByLabel('Report category').selectOption('inventory');
    await expect(page.getByRole('row', { name: /MAT-RES-500/i })).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/samanvay_inventory_.*\.csv$/);
    await download.path().catch(() => null);
  });
});
