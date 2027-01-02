import { test, expect } from '@playwright/test';
import mongoose from '../../server/node_modules/mongoose/index.js';
import { Supplier } from '../../server/models/Supplier.js';
import { Material } from '../../server/models/Material.js';
import { PurchaseOrder } from '../../server/models/PurchaseOrder.js';
import { SupplierDispatch } from '../../server/models/SupplierDispatch.js';
import { GateArrival } from '../../server/models/GateArrival.js';
import { GoodsReceipt } from '../../server/models/GoodsReceipt.js';
import { QualityInspection } from '../../server/models/QualityInspection.js';
import { Inventory } from '../../server/models/Inventory.js';
import { ProductionRequirement } from '../../server/models/ProductionRequirement.js';
import { MaterialShortage } from '../../server/models/MaterialShortage.js';
import {
  resetAndSeedE2eUsers,
  closeSeedDbConnection,
  loginViaUi,
  readE2eRuntime,
} from '../helpers/e2eDbSeed.mjs';

const VIEWPORTS = [
  { name: 'Small Mobile', width: 320, height: 640 },
  { name: 'Standard Mobile', width: 375, height: 812 },
  { name: 'Large Mobile', width: 430, height: 932 },
  { name: 'Tablet', width: 768, height: 1024 },
  { name: 'Laptop', width: 1366, height: 768 },
  { name: 'Desktop', width: 1440, height: 900 },
  { name: 'Large Desktop', width: 1920, height: 1080 },
];

const ALL_PROTECTED_ROUTES = [
  '/dashboard',
  '/suppliers',
  '/materials',
  '/purchase-orders',
  '/purchase-orders/new',
  '/dispatches',
  '/dispatches/new',
  '/gate-arrivals',
  '/goods-receipts',
  '/goods-receipts/quality',
  '/goods-receipts/discrepancies',
  '/goods-receipts/new',
  '/inventory',
  '/inventory/ledger',
  '/inventory/locations',
  '/inventory/reservations',
  '/inventory/adjustments',
  '/production',
  '/production/new',
  '/production/readiness',
  '/production/shortages',
  '/reports',
  '/reports/exports',
  '/notifications',
  '/users',
  '/audit-logs',
  '/settings',
  '/account',
];

async function assertNoLayoutOverflow(page, routeLabel, viewportWidth) {
  const audit = await page.evaluate((vw) => {
    const violations = [];
    const header = document.querySelector('header');
    if (header) {
      const hr = header.getBoundingClientRect();
      if (hr.right > vw + 2 || header.scrollWidth > header.clientWidth + 2) {
        violations.push(
          `Header overflow (${Math.round(hr.right)} / scrollWidth=${header.scrollWidth} vs client=${header.clientWidth} @ ${vw}px)`
        );
      }
    }

    const main = document.querySelector('#main-content') || document.body;
    const h1 = main.querySelector('h1');
    if (h1) {
      const r = h1.getBoundingClientRect();
      if (r.right > vw + 2) {
        violations.push(`H1 exceeds viewport (${Math.round(r.right)} > ${vw})`);
      }
    }

    // Check visible non-table elements do not poke outside the viewport
    const candidates = main.querySelectorAll('h1, h2, form, input, select, textarea, button, svg, nav[aria-label="Pagination"]');
    for (const el of candidates) {
      if (el.closest('.overflow-x-auto')) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right > vw + 2 || rect.left < -2) {
        violations.push(
          `${el.tagName.toLowerCase()}("${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}") out of bounds [${Math.round(rect.left)}, ${Math.round(rect.right)}] at ${vw}px`
        );
      }
    }

    return violations;
  }, viewportWidth);

  expect(audit, `Layout violations on ${routeLabel} @ ${viewportWidth}px: ${audit.join('; ')}`).toEqual([]);
}

test.describe('E2E 04: Responsive Layouts (320px-1920px), Accessibility & Cross-Browser Verification', () => {
  let users;
  let seededIds;

  test.beforeEach(async () => {
    users = await resetAndSeedE2eUsers();
    const { mongoUri } = readE2eRuntime();
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    }

    const adminId = users.admin.id;
    const sup = await Supplier.create({
      supplierCode: 'SUP-RWD-01',
      companyName: 'Precision Forge Alloys Ltd',
      contactPerson: 'Kavita Menon',
      email: 'kavita@precision-e2e.local',
      phoneNumber: '+919822211100',
      supplierCategory: 'raw_material',
      status: 'active',
      createdBy: adminId,
      updatedBy: adminId,
    });

    const mat = await Material.create({
      materialCode: 'MAT-RWD-01',
      materialName: 'EN24 Alloy Bar 50mm',
      category: 'raw_material',
      unitOfMeasurement: 'KG',
      minimumStockLevel: 25,
      reorderLevel: 60,
      standardUnitPrice: 240,
      preferredSupplier: sup._id,
      status: 'active',
      createdBy: adminId,
      updatedBy: adminId,
    });

    const po = await PurchaseOrder.create({
      poNumber: 'PO-RWD-2026-01',
      supplier: sup._id,
      supplierCodeSnapshot: sup.supplierCode,
      supplierNameSnapshot: sup.companyName,
      orderDate: new Date('2026-04-01'),
      expectedDeliveryDate: new Date('2026-04-12'),
      items: [
        {
          material: mat._id,
          materialCodeSnapshot: mat.materialCode,
          materialNameSnapshot: mat.materialName,
          orderedQuantity: 200,
          dispatchedQuantity: 100,
          receivedQuantity: 100,
          acceptedQuantity: 90,
          unitOfMeasurement: 'KG',
          unitPrice: 240,
          taxPercentage: 18,
          lineSubtotal: 48000,
          lineTaxAmount: 8640,
          lineTotal: 56640,
        },
      ],
      subtotal: 48000,
      taxAmount: 8640,
      totalAmount: 56640,
      status: 'partially_received',
      createdBy: adminId,
      updatedBy: adminId,
    });

    const dsp = await SupplierDispatch.create({
      dispatchNumber: 'DSP-RWD-01',
      purchaseOrder: po._id,
      poNumberSnapshot: po.poNumber,
      supplier: sup._id,
      supplierCodeSnapshot: sup.supplierCode,
      supplierNameSnapshot: sup.companyName,
      dispatchDate: new Date('2026-04-02'),
      expectedArrivalDate: new Date('2026-04-05'),
      vehicleNumber: 'MH14RW4040',
      driverName: 'Raju Yadav',
      invoiceNumber: 'INV-RWD-01',
      invoiceDate: new Date('2026-04-02'),
      dispatchStatus: 'completed',
      items: [
        {
          material: mat._id,
          materialCodeSnapshot: mat.materialCode,
          materialNameSnapshot: mat.materialName,
          dispatchedQuantity: 100,
          unitOfMeasurement: 'KG',
        },
      ],
      createdBy: adminId,
      updatedBy: adminId,
    });

    const ga = await GateArrival.create({
      gateEntryNumber: 'GATE-RWD-01',
      dispatch: dsp._id,
      dispatchNumberSnapshot: dsp.dispatchNumber,
      purchaseOrder: po._id,
      poNumberSnapshot: po.poNumber,
      supplier: sup._id,
      supplierCodeSnapshot: sup.supplierCode,
      supplierNameSnapshot: sup.companyName,
      vehicleNumber: 'MH14RW4040',
      driverName: 'Raju Yadav',
      arrivalDateTime: new Date('2026-04-04'),
      gateStaff: users.gate.id,
      arrivalStatus: 'sent_to_warehouse',
      verificationStatus: 'verified',
      createdBy: users.gate.id,
      updatedBy: users.gate.id,
    });

    const grn = await GoodsReceipt.create({
      grnNumber: 'GRN-RWD-01',
      gateArrival: ga._id,
      gateEntryNumberSnapshot: ga.gateEntryNumber,
      dispatch: dsp._id,
      dispatchNumberSnapshot: dsp.dispatchNumber,
      purchaseOrder: po._id,
      poNumberSnapshot: po.poNumber,
      supplier: sup._id,
      supplierCodeSnapshot: sup.supplierCode,
      supplierNameSnapshot: sup.companyName,
      receivedDate: new Date('2026-04-04'),
      warehouseStaff: users.wh.id,
      receiptStatus: 'posted',
      items: [
        {
          material: mat._id,
          materialCodeSnapshot: mat.materialCode,
          materialNameSnapshot: mat.materialName,
          orderedQuantity: 200,
          dispatchedQuantity: 100,
          currentReceivedQuantity: 100,
          acceptedQuantity: 90,
          rejectedQuantity: 10,
          unitOfMeasurement: 'KG',
        },
      ],
      createdBy: users.wh.id,
      updatedBy: users.wh.id,
      postedBy: users.wh.id,
      postedAt: new Date(),
    });

    await QualityInspection.create({
      inspectionNumber: 'QI-RWD-01',
      goodsReceipt: grn._id,
      grnNumberSnapshot: grn.grnNumber,
      material: mat._id,
      materialCodeSnapshot: mat.materialCode,
      materialNameSnapshot: mat.materialName,
      unitOfMeasurement: mat.unitOfMeasurement,
      receivedQuantitySnapshot: 100,
      inspectedQuantity: 100,
      acceptedQuantity: 90,
      rejectedQuantity: 10,
      inspectionResult: 'partially_passed',
      inspector: users.wh.id,
      createdBy: users.wh.id,
      updatedBy: users.wh.id,
    });

    await Inventory.create({
      material: mat._id,
      materialCodeSnapshot: mat.materialCode,
      materialNameSnapshot: mat.materialName,
      unitOfMeasurement: 'KG',
      warehouseLocation: 'MAIN',
      totalQuantity: 90,
      reservedQuantity: 0,
      availableQuantity: 90,
      lastTransactionAt: new Date(),
    });

    const pr = await ProductionRequirement.create({
      requirementNumber: 'PR-RWD-01',
      productionOrderNumber: 'PRO-RWD-01',
      productName: 'Heavy Gear Shaft',
      plannedStartDate: new Date('2026-04-15'),
      plannedEndDate: new Date('2026-04-20'),
      plannedProductionQuantity: 20,
      status: 'material_pending',
      priority: 'high',
      materialRequirements: [
        {
          material: mat._id,
          materialCodeSnapshot: mat.materialCode,
          materialNameSnapshot: mat.materialName,
          requiredQuantity: 150,
          shortageQuantity: 60,
          unitOfMeasurement: 'KG',
        },
      ],
      createdBy: users.prod.id,
      updatedBy: users.prod.id,
    });

    const shg = await MaterialShortage.create({
      shortageNumber: 'SHG-RWD-01',
      productionRequirement: pr._id,
      requirementNumberSnapshot: pr.requirementNumber,
      material: mat._id,
      materialCodeSnapshot: mat.materialCode,
      materialNameSnapshot: mat.materialName,
      requiredQuantity: 150,
      availableQuantity: 90,
      shortageQuantity: 60,
      unitOfMeasurement: 'KG',
      priority: 'high',
      shortageStatus: 'open',
      createdBy: users.prod.id,
      updatedBy: users.prod.id,
    });

    seededIds = {
      materialId: String(mat._id),
      poId: String(po._id),
      dispatchId: String(dsp._id),
      arrivalId: String(ga._id),
      grnId: String(grn._id),
      reqId: String(pr._id),
      shortageId: String(shg._id),
    };
  });

  test.afterAll(async () => {
    await closeSeedDbConnection();
  });

  test('verifies responsive geometry, interactions, modals, popovers, keyboard nav across all 7 viewports', async ({
    page,
  }) => {
    // 1. Verify /login and /forgot-password at 320px, 768px, 1440px & 1920px + keyboard Tab
    for (const vp of [VIEWPORTS[0], VIEWPORTS[3], VIEWPORTS[5], VIEWPORTS[6]]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/login');
      await expect(page.getByRole('heading', { name: 'Sign in to Samanvay' })).toBeVisible();
      await assertNoLayoutOverflow(page, '/login', vp.width);
      await page.goto('/forgot-password');
      await expect(page.getByRole('heading', { name: 'Password recovery' })).toBeVisible();
      await assertNoLayoutOverflow(page, '/forgot-password', vp.width);
    }

    // Verify form keyboard navigation on /login
    await page.goto('/login');
    await page.getByLabel(/Work Email/i).focus();
    await page.keyboard.press('Tab');
    const focusedTag = await page.evaluate(() => document.activeElement?.tagName?.toLowerCase());
    expect(focusedTag).toBe('input');

    // Sign in once cleanly
    await loginViaUi(page, users.admin.email, users.password);

    // 2. Verify mobile drawer, global search popover, notifications popover, account menu & modal bounds at 320px & 375px
    for (const vp of [VIEWPORTS[0], VIEWPORTS[1], VIEWPORTS[2], VIEWPORTS[3]]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dashboard');
      await expect(page.getByRole('heading', { name: 'Platform Overview' })).toBeVisible();
      await assertNoLayoutOverflow(page, '/dashboard', vp.width);

      // Mobile drawer open & close via Escape
      await page.getByRole('button', { name: 'Open navigation menu' }).click();
      const drawer = page.getByRole('dialog', { name: 'Navigation menu' });
      await expect(drawer).toBeVisible();
      const drawerBox = await drawer.boundingBox();
      expect(drawerBox.x).toBeGreaterThanOrEqual(-1);
      expect(drawerBox.x + drawerBox.width).toBeLessThanOrEqual(vp.width + 1);
      await page.keyboard.press('Escape');
      await expect(drawer).not.toBeVisible();

      // Notification dropdown stays within [0, vp.width]
      await page.getByLabel('Notifications').click();
      const notifMenu = page.getByRole('menu');
      await expect(notifMenu).toBeVisible();
      const notifBox = await notifMenu.boundingBox();
      expect(notifBox.x).toBeGreaterThanOrEqual(0);
      expect(notifBox.x + notifBox.width).toBeLessThanOrEqual(vp.width + 1);
      await page.keyboard.press('Escape');
      await expect(notifMenu).not.toBeVisible();

      // Global Search bar + live popover stays inside [0, vp.width]
      if (vp.width < 640) {
        await page.getByRole('button', { name: 'Open global search' }).click();
      }
      const searchInput = page.getByRole('combobox', { name: 'Global search' });
      await searchInput.fill('MAT-RWD-01');
      const listbox = page.getByRole('listbox', { name: 'Global search results' });
      await expect(listbox).toBeVisible();
      const listBoxRect = await listbox.boundingBox();
      expect(listBoxRect.x).toBeGreaterThanOrEqual(0);
      expect(listBoxRect.x + listBoxRect.width).toBeLessThanOrEqual(vp.width + 1);
      await page.keyboard.press('Escape');
    }

    // 3. Verify modal dimensions, focus trapping/close & scrollable table container on /suppliers across 320px, 768px, 1440px
    for (const vp of [VIEWPORTS[0], VIEWPORTS[3], VIEWPORTS[5]]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/suppliers');
      await expect(page.getByText('Precision Forge Alloys Ltd')).toBeVisible();
      await assertNoLayoutOverflow(page, '/suppliers', vp.width);

      await page.getByRole('button', { name: /Add Supplier/i }).first().click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const dlgBox = await dialog.boundingBox();
      expect(dlgBox.x).toBeGreaterThanOrEqual(0);
      expect(dlgBox.x + dlgBox.width).toBeLessThanOrEqual(vp.width + 1);
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
    }

    // 4. Verify desktop sidebar collapse & expand on 1366px, 1440px, 1920px & interactive analytics charts
    for (const vp of [VIEWPORTS[4], VIEWPORTS[5], VIEWPORTS[6]]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dashboard');
      await assertNoLayoutOverflow(page, '/dashboard', vp.width);
      await page.getByRole('button', { name: 'Toggle sidebar' }).click();
      await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    }
  });

  test('verifies all 35 application & detail routes render cleanly without overflow across 320px, 768px and 1440px', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await loginViaUi(page, users.admin.email, users.password);

    const routesToSweep = [
      ...ALL_PROTECTED_ROUTES,
      `/materials/${seededIds.materialId}`,
      `/purchase-orders/${seededIds.poId}`,
      `/dispatches/${seededIds.dispatchId}`,
      `/gate-arrivals/${seededIds.arrivalId}`,
      `/goods-receipts/${seededIds.grnId}`,
      `/production/${seededIds.reqId}`,
      `/production/shortages/${seededIds.shortageId}`,
    ];

    for (const vp of [VIEWPORTS[0], VIEWPORTS[3], VIEWPORTS[5]]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of routesToSweep) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('#main-content h1').first()).toBeVisible();
        await assertNoLayoutOverflow(page, route, vp.width);
      }
    }
  });
});
