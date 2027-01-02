import crypto from 'node:crypto';
import fs from 'node:fs';
import mongoose from '../../server/node_modules/mongoose/index.js';
import { User } from '../../server/models/User.js';
import { hashPassword } from '../../server/utils/password.js';
import { USER_ROLES } from '../../server/config/roles.js';
import { RUNTIME_STATE_FILE } from './e2eRuntime.mjs';

export function readE2eRuntime() {
  if (!fs.existsSync(RUNTIME_STATE_FILE)) {
    throw new Error('E2E runtime state file missing. Ensure globalSetup started properly.');
  }
  return JSON.parse(fs.readFileSync(RUNTIME_STATE_FILE, 'utf8'));
}

/**
 * Resets all collections inside the isolated E2E test database and provisions
 * non-production role accounts with ephemeral runtime passwords.
 */
export async function resetAndSeedE2eUsers() {
  const { mongoUri, dbName } = readE2eRuntime();
  if (!/(test|e2e)/i.test(dbName || '')) {
    throw new Error(`Unsafe database target "${dbName}" for E2E reset.`);
  }

  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
  }

  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((col) => col.deleteMany({})));

  const e2ePassword = `SamE2e@${crypto.randomBytes(4).toString('hex')}9!`;
  const passwordHash = await hashPassword(e2ePassword);
  const tag = crypto.randomBytes(2).toString('hex').toLowerCase();

  const specs = [
    { key: 'admin', role: USER_ROLES.ADMIN, department: 'administration', fullName: 'Aditi Rao (Admin)' },
    { key: 'pm', role: USER_ROLES.PURCHASE_MANAGER, department: 'procurement', fullName: 'Meera Joshi (PM)' },
    { key: 'gate', role: USER_ROLES.GATE_STAFF, department: 'security', fullName: 'Karan Patel (Gate)' },
    { key: 'wh', role: USER_ROLES.WAREHOUSE_STAFF, department: 'warehouse', fullName: 'Arjun Nair (Warehouse)' },
    { key: 'prod', role: USER_ROLES.PRODUCTION_MANAGER, department: 'production', fullName: 'Rohan Kulkarni (Prod)' },
    { key: 'plant', role: USER_ROLES.PLANT_MANAGER, department: 'management', fullName: 'Suresh Iyer (Plant)' },
  ];

  const users = { password: e2ePassword };
  for (let i = 0; i < specs.length; i += 1) {
    const s = specs[i];
    const doc = await User.create({
      fullName: s.fullName,
      email: `${s.key}.${tag}@samanvay-e2e.local`,
      passwordHash,
      employeeId: `E2E-${s.key.toUpperCase()}-${tag.toUpperCase()}`,
      phoneNumber: `+91987776665${i}`,
      role: s.role,
      department: s.department,
      isActive: true,
    });
    users[s.key] = {
      id: String(doc._id),
      email: doc.email,
      fullName: doc.fullName,
      role: s.role,
    };
  }

  return users;
}

export async function closeSeedDbConnection() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export async function loginViaUi(page, email, password) {
  const currentPath = (() => {
    try {
      return new URL(page.url()).pathname;
    } catch {
      return '';
    }
  })();
  if (!currentPath.startsWith('/login')) {
    await page.goto('/login');
  }
  await page.getByLabel(/Work Email/i).fill(email);
  await page.getByRole('textbox', { name: /Password/i }).fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

export async function logoutViaUi(page) {
  await page.getByLabel('Account menu').click();
  await page.getByRole('menuitem', { name: /Sign Out/i }).click();
  await page.waitForURL('**/login');
}

export async function selectOptionMatching(selectLocator, pattern) {
  const rxPattern = pattern instanceof RegExp ? pattern.source : String(pattern);
  const deadline = Date.now() + 10000;
  let matchedValue = '';
  while (Date.now() < deadline) {
    matchedValue = await selectLocator.locator('option').evaluateAll((opts, pat) => {
      const rx = new RegExp(pat, 'i');
      const found = opts.find((o) => o.value && rx.test(o.textContent || ''));
      return found ? found.value : '';
    }, rxPattern);
    if (matchedValue) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!matchedValue) {
    throw new Error(`No <option> matched pattern: ${String(pattern)}`);
  }
  await selectLocator.selectOption(matchedValue);
}
