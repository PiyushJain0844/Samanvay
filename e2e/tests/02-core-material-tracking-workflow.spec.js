import { test, expect } from '@playwright/test';
import {
  resetAndSeedE2eUsers,
  closeSeedDbConnection,
  loginViaUi,
  logoutViaUi,
  selectOptionMatching,
} from '../helpers/e2eDbSeed.mjs';

test.describe('E2E 02: Complete Material Tracking Workflow & Business Safeguards', () => {
  let users;

  test.beforeEach(async () => {
    users = await resetAndSeedE2eUsers();
  });

  test.afterAll(async () => {
    await closeSeedDbConnection();
  });

  test('executes end-to-end PO -> Dispatch -> Gate -> Verification -> GRN -> Inspection -> Accepted Inventory -> Production Readiness & Shortages', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    // ------------------------------------------------------------------
    // STEP 1 & 2: Admin creates verified Supplier and Material
    // ------------------------------------------------------------------
    await loginViaUi(page, users.admin.email, users.password);

    await page.getByRole('link', { name: 'Suppliers' }).first().click();
    await page.getByRole('button', { name: /Add Supplier/i }).first().click();
    const supModal = page.getByRole('dialog');
    await supModal.getByLabel(/Supplier Code/i).fill('SUP-E2E-01');
    await supModal.getByLabel(/Company Name/i).fill('Apex Steel Supply Pvt Ltd');
    await supModal.getByLabel(/Contact Person/i).fill('Ramesh Nair');
    await supModal.getByLabel(/^Email/i).fill('dispatch@apexsteel-e2e.local');
    await supModal.getByLabel(/^Phone Number/i).fill('+91 9811223344');
    await supModal.getByLabel(/Supplier Category/i).selectOption('raw_material');
    await supModal.getByRole('button', { name: 'Create Supplier' }).click();
    await expect(page.getByText('Apex Steel Supply Pvt Ltd')).toBeVisible();

    await page.getByRole('link', { name: 'Materials' }).first().click();
    await page.getByRole('button', { name: /Add Material/i }).first().click();
    const matModal = page.getByRole('dialog');
    await matModal.getByLabel(/Material Code/i).fill('MAT-E2E-001');
    await matModal.getByLabel(/^Category/i).selectOption('raw_material');
    await matModal.getByLabel(/Unit of Measurement/i).selectOption('KG');
    await matModal.getByLabel(/Material Name/i).fill('Structural Channel 100mm');
    await matModal.getByLabel(/Minimum Stock Level/i).fill('20');
    await matModal.getByLabel(/Reorder Level/i).fill('50');
    await matModal.getByLabel(/Standard Unit Price/i).fill('250');
    await matModal.getByRole('button', { name: 'Create Material' }).click();
    await expect(page.getByText('Structural Channel 100mm')).toBeVisible();

    // Inventory starts empty before receipt posting
    await page.getByRole('link', { name: 'Inventory' }).first().click();
    await expect(page.getByText('No inventory posted yet')).toBeVisible();
    await logoutViaUi(page);

    // ------------------------------------------------------------------
    // STEP 3 & 4: Purchase Manager creates PO & Plant Manager approves it
    // ------------------------------------------------------------------
    await loginViaUi(page, users.pm.email, users.password);
    await page.goto('/purchase-orders/new');
    await page.getByLabel(/PO Number/i).fill('PO-E2E-2026-001');
    await selectOptionMatching(page.getByLabel(/Active Supplier/i), /SUP-E2E-01/);
    await selectOptionMatching(page.getByLabel(/Material #1/i), /MAT-E2E-001/);
    await page.getByLabel(/^Quantity/i).fill('100');
    await page.getByLabel(/Tax %/i).fill('18');
    await page.getByRole('button', { name: 'Submit for Approval' }).click();

    await expect(page).toHaveURL(/\/purchase-orders\/[0-9a-f]{24}$/);
    const poUrl = page.url();
    await expect(page.getByText('Pending Approval').first()).toBeVisible();
    await logoutViaUi(page);

    // Plant Manager approves PO
    await loginViaUi(page, users.plant.email, users.password);
    await page.goto(poUrl);
    await page.getByRole('button', { name: 'Approve PO' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve PO' }).click();
    await expect(page.getByText('Approved').first()).toBeVisible();

    // Approved PO must NOT create inventory
    await page.goto('/inventory');
    await expect(page.getByText('No inventory posted yet')).toBeVisible();
    await logoutViaUi(page);

    // ------------------------------------------------------------------
    // STEP 5: Purchase Manager records Dispatch & marks In Transit
    // ------------------------------------------------------------------
    await loginViaUi(page, users.pm.email, users.password);
    await page.goto('/dispatches/new');
    await page.getByLabel(/Dispatch Number/i).fill('DSP-E2E-001');
    await selectOptionMatching(page.getByLabel(/Approved Purchase Order/i), /PO-E2E-2026-001/);
    await page.getByLabel('Dispatch qty for MAT-E2E-001').fill('100');
    await page.getByLabel(/Vehicle Number/i).fill('MH12E2E01');
    await page.getByLabel(/Transporter Name/i).fill('Rapid Freight');
    await page.getByRole('button', { name: 'Record Dispatch' }).click();

    await expect(page).toHaveURL(/\/dispatches\/[0-9a-f]{24}$/);
    await page.getByRole('button', { name: /Mark In Transit/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Mark In Transit/i }).click();
    await expect(page.getByText('In Transit').first()).toBeVisible();

    // Dispatches must NOT increase inventory
    await page.goto('/inventory');
    await expect(page.getByText('No inventory posted yet')).toBeVisible();
    await logoutViaUi(page);

    // ------------------------------------------------------------------
    // STEP 6 & 7: Gate Staff logs arrival, completes verification & forwards
    // ------------------------------------------------------------------
    await loginViaUi(page, users.gate.email, users.password);
    await page.goto('/gate-arrivals');
    await page.getByRole('button', { name: /Log Gate Arrival/i }).click();
    const gaModal = page.getByRole('dialog');
    await gaModal.getByLabel(/Gate Entry Number/i).fill('GE-E2E-001');
    await selectOptionMatching(gaModal.getByLabel(/Supplier Dispatch/i), /DSP-E2E-001/);
    await gaModal.getByRole('button', { name: /Register Arrival/i }).click();

    await expect(page).toHaveURL(/\/gate-arrivals\/[0-9a-f]{24}$/);
    await page.getByLabel(/Vehicle registration number verified/i).check();
    await page.getByLabel(/Supplier identity verified/i).check();
    await page.getByLabel(/Dispatch reference matched/i).check();
    await page.getByLabel(/Purchase order reference matched/i).check();
    await page.getByLabel(/Driver details verified/i).check();
    await page.getByLabel(/Arrival date & time verified/i).check();
    await page.getByLabel(/Supplier invoice available/i).check();
    await page.getByLabel(/Delivery challan available/i).check();
    await page.getByLabel(/Physical Package Count/i).fill('10');
    await page.getByLabel(/Verification Status/i).selectOption('verified');
    await page.getByRole('button', { name: /Submit Verification/i }).click();
    await expect(page.getByText('Verified').first()).toBeVisible();

    await page.getByRole('button', { name: 'Forward to Warehouse' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Forward to Warehouse' }).click();
    await expect(page.getByText('Forwarded to Warehouse').first()).toBeVisible();
    await logoutViaUi(page);

    // ------------------------------------------------------------------
    // STEP 8, 9, 10 & 11: Warehouse GRN (95 recv = 80 acc + 10 rej + 5 dmg, 5 short), Inspection & Post
    // ------------------------------------------------------------------
    await loginViaUi(page, users.wh.email, users.password);
    await page.goto('/goods-receipts/new');
    await page.getByLabel(/GRN Number/i).fill('GRN-E2E-001');
    await selectOptionMatching(page.getByLabel(/Verified Gate Arrival/i), /GE-E2E-001/);

    // Trigger unbalanced invalid quantity validation first (80+10+0 != 95)
    await page.getByLabel('Physically received MAT-E2E-001').fill('95');
    await page.getByLabel('Accepted MAT-E2E-001').fill('80');
    await page.getByLabel('Rejected MAT-E2E-001').fill('10');
    await page.getByLabel('Damaged MAT-E2E-001').fill('0');
    await page.getByRole('button', { name: 'Save Draft GRN' }).click();
    await expect(page.getByRole('alert')).toBeVisible();

    // Fix damaged to 5 so 80 + 10 + 5 === 95 (auto computes Short: 5)
    await page.getByLabel('Damaged MAT-E2E-001').fill('5');
    await expect(page.getByText('Short: 5')).toBeVisible();
    await page.getByRole('button', { name: 'Save Draft GRN' }).click();

    await expect(page).toHaveURL(/\/goods-receipts\/[0-9a-f]{24}$/);
    const grnUrl = page.url();

    // Record Quality Inspection linked to Draft GRN
    await page.goto('/goods-receipts/quality');
    await page.getByRole('button', { name: /Record Inspection/i }).click();
    const qiModal = page.getByRole('dialog');
    await qiModal.getByLabel(/Inspection Number/i).fill('QI-E2E-001');
    await selectOptionMatching(qiModal.getByLabel(/^Goods Receipt/i), /GRN-E2E-001/);
    await selectOptionMatching(qiModal.getByLabel(/Material Item/i), /MAT-E2E-001/);
    await qiModal.getByLabel(/Inspected Qty/i).fill('95');
    await qiModal.getByLabel(/^Accepted Qty/i).fill('80');
    await qiModal.getByLabel(/^Rejected Qty/i).fill('10');
    await qiModal.getByLabel(/^Damaged Qty/i).fill('5');
    await qiModal.getByLabel(/Inspection Result/i).selectOption('partially_passed');
    await qiModal.getByLabel(/Defect Details/i).fill('10kg surface pit corrosion; 5kg bent edges');
    await qiModal.getByRole('button', { name: 'Save Inspection' }).click();
    await expect(page.getByText('QI-E2E-001')).toBeVisible();

    // Draft GRN & Quality Inspection must NOT have increased inventory yet
    await page.goto('/inventory');
    await expect(page.getByText('No inventory posted yet')).toBeVisible();

    // Post GRN through confirmation dialog
    await page.goto(grnUrl);
    await page.getByRole('button', { name: 'Post GRN' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Post GRN' }).click();
    await expect(page.getByText(/Goods receipt posted successfully/i)).toBeVisible();

    // Duplicate posting prevention: reload shows Posted & no Post GRN button
    await page.reload();
    await expect(page.getByRole('button', { name: 'Post GRN' })).toHaveCount(0);

    // Inventory MUST show ONLY 80 accepted KG (10 rejected + 5 damaged excluded!)
    await page.goto('/inventory');
    const matRow = page.getByRole('row', { name: /MAT-E2E-001/i });
    await expect(matRow).toContainText('80 KG');

    // Immutable Stock Ledger shows goods_receipt_in +80 KG
    await page.goto('/inventory/ledger');
    await expect(page.getByRole('row', { name: /MAT-E2E-001/i })).toContainText('80');
    await logoutViaUi(page);

    // ------------------------------------------------------------------
    // STEP 12, 13 & 14: Production Requirement (100 KG), Approval, Readiness (80% / 20 KG shortage)
    // ------------------------------------------------------------------
    await loginViaUi(page, users.prod.email, users.password);
    await page.goto('/production/new');
    await page.getByLabel(/Requirement Number/i).fill('PR-E2E-001');
    await page.getByLabel(/Production Order Number/i).fill('PRO-E2E-001');
    await page.getByLabel(/Product Name/i).fill('Steel Gantry Frame');
    await page.getByLabel(/Planned Quantity/i).fill('10');
    await selectOptionMatching(page.getByLabel(/Material 1/i), /MAT-E2E-001/);
    await page.getByLabel(/Required Qty 1/i).fill('100');
    await page.getByRole('button', { name: 'Save Draft Requirement' }).click();

    await expect(page).toHaveURL(/\/production\/[0-9a-f]{24}$/);
    const reqUrl = page.url();
    await page.getByRole('button', { name: 'Submit for Approval' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Submit for Approval' }).click();
    await expect(page.getByText('Submitted').first()).toBeVisible();
    await logoutViaUi(page);

    // Plant Manager approves requirement
    await loginViaUi(page, users.plant.email, users.password);
    await page.goto(reqUrl);
    await page.getByRole('button', { name: 'Approve Requirement' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve Requirement' }).click();
    await expect(page.getByText('Approved').first()).toBeVisible();
    await logoutViaUi(page);

    // Production Manager inspects Production Readiness -> 80 KG available vs 100 KG required -> Partially Ready + 20 KG shortage
    await loginViaUi(page, users.prod.email, users.password);
    await page.goto('/production/readiness');
    const readinessRow = page.getByRole('row', { name: /PR-E2E-001/i });
    await expect(readinessRow).toContainText('Partially Ready');
    await expect(readinessRow).toContainText('80%');
    await page.getByRole('button', { name: 'Recalculate PR-E2E-001' }).click();
    await expect(page.getByText(/Recalculated PR-E2E-001:/i)).toBeVisible();

    // Check Material Shortages shows synced 20 KG shortfall
    await page.goto('/production/shortages');
    await expect(page.getByRole('row', { name: /MAT-E2E-001/i })).toContainText('20');

    // Failure scenarios: missing record displays error state cleanly
    await page.goto('/purchase-orders/000000000000000000000000');
    await expect(page.getByRole('heading', { name: 'Unable to load purchase order' })).toBeVisible();

    // Network/API failure scenario displays ErrorState without app crash
    await page.route(/\/api\/.*materials/, (route) => route.abort());
    await page.goto('/materials');
    await expect(page.getByRole('heading', { name: 'Unable to load materials' })).toBeVisible();
    await page.unroute(/\/api\/.*materials/);
  });
});
