import { test, expect } from '@playwright/test';
import {
  resetAndSeedE2eUsers,
  closeSeedDbConnection,
  loginViaUi,
  logoutViaUi,
} from '../helpers/e2eDbSeed.mjs';

test.describe('E2E 01: Authentication, Session Expiry, RBAC, Admin Users, Settings & Responsive UI', () => {
  let users;

  test.beforeEach(async () => {
    users = await resetAndSeedE2eUsers();
  });

  test.afterAll(async () => {
    await closeSeedDbConnection();
  });

  test('authenticates valid user, rejects invalid credentials, protects routes, handles session expiry and logout', async ({
    page,
  }) => {
    // Unauthenticated protected route access redirects to /login
    await page.goto('/purchase-orders');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('heading', { name: 'Sign in to Samanvay' })).toBeVisible();

    // Validation feedback on empty form submission
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Work email is required.')).toBeVisible();

    // Invalid credentials show clean API error
    await page.getByLabel(/Work Email/i).fill(users.admin.email);
    await page.getByRole('textbox', { name: /Password/i }).fill('WrongPassword#999');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('alert')).toContainText(/invalid email or password/i);

    // Valid login succeeds and reaches originally requested protected page (/purchase-orders)
    await page.getByRole('textbox', { name: /Password/i }).fill(users.password);
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('heading', { name: 'Purchase Orders', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Dashboard' }).first().click();
    await expect(page.getByRole('heading', { name: 'Platform Overview' })).toBeVisible();
    await expect(page.getByText(users.admin.fullName)).toBeVisible();

    // Simulate expired/revoked session by clearing browser cookies mid-session and triggering API call
    await page.context().clearCookies();
    await page.getByRole('link', { name: 'Suppliers' }).first().click();
    await expect(page).toHaveURL(/\/login/);

    // Re-login then Logout cleanly clears session
    await loginViaUi(page, users.admin.email, users.password);
    await expect(page.getByRole('heading', { name: 'Suppliers', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Dashboard' }).first().click();
    await expect(page.getByRole('heading', { name: 'Platform Overview' })).toBeVisible();
    await logoutViaUi(page);
    await expect(page.getByRole('heading', { name: 'Sign in to Samanvay' })).toBeVisible();

    // Accessing protected route after logout redirects to /login
    await page.goto('/users');
    await expect(page).toHaveURL(/\/login/);
  });

  test('enforces Admin User Management, persistent Settings configuration, RBAC denials, and mobile responsive navigation', async ({
    page,
  }) => {
    await loginViaUi(page, users.admin.email, users.password);

    // Admin creates a new Warehouse user via /users
    await page.getByRole('link', { name: 'User Management' }).first().click();
    await expect(page.getByRole('heading', { name: 'User Management' })).toBeVisible();

    await page.getByRole('button', { name: /Add User/i }).click();
    const userDialog = page.getByRole('dialog');
    await userDialog.getByLabel(/Full Name/i).fill('Vikram E2E Operator');
    await userDialog.getByLabel(/Work Email/i).fill('vikram.e2e@samanvay-e2e.local');
    await userDialog.getByLabel(/Assigned Role/i).selectOption('warehouse_staff');
    await userDialog.getByLabel(/Department/i).selectOption('warehouse');
    await userDialog.getByLabel(/Initial Password/i).fill('StrongOp#2026!');
    await userDialog.getByRole('button', { name: 'Create User' }).click();

    await expect(page.getByText('Vikram E2E Operator')).toBeVisible();

    // Search & filter in Users table
    await page.getByPlaceholder(/Search by full name/i).fill('Vikram E2E');
    await page.getByRole('button', { name: 'Apply Search' }).click();
    await expect(page.getByText('vikram.e2e@samanvay-e2e.local')).toBeVisible();

    // Deactivate newly created user through confirmation dialog
    await page.getByRole('button', { name: /Deactivate/i }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /Confirm|Deactivate/i }).last().click();
    await expect(page.getByRole('table').getByText('Inactive')).toBeVisible();

    // Admin updates Settings & confirms persistence across reload
    await page.getByRole('link', { name: 'Settings' }).first().click();
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    await page.getByLabel(/Plant Name/i).fill('Chakan E2E Manufacturing Facility');
    await page.getByRole('button', { name: /Save Settings/i }).click();
    await expect(page.getByText('Save Application Configuration?')).toBeVisible();
    await page.getByRole('button', { name: /Confirm & Save/i }).click();
    await expect(page.getByText(/configuration updated/i)).toBeVisible();

    await page.reload();
    await expect(page.getByLabel(/Plant Name/i)).toHaveValue('Chakan E2E Manufacturing Facility');

    // Mobile responsive layout & drawer keyboard close
    await page.setViewportSize({ width: 375, height: 812 });
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow).toBe(false);

    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.getByRole('dialog', { name: 'Navigation menu' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Navigation menu' })).not.toBeVisible();

    await page.setViewportSize({ width: 1280, height: 800 });
    await logoutViaUi(page);

    // Role-based UI & route denial: Gate Staff blocked from /users and /settings mutations
    await loginViaUi(page, users.gate.email, users.password);
    await expect(page.getByRole('link', { name: 'User Management' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Settings' })).toHaveCount(0);

    await page.goto('/users');
    await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
  });
});
