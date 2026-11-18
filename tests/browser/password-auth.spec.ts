import { expect, test, type Page } from '@playwright/test';
import { samplePassword, samplePasswordEmail } from '../fixtures/password-browser';

async function signIn(page: Page, email = samplePasswordEmail, password = samplePassword) {
  await page.getByLabel('Company email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
}

if (process.env.DIZZLE_E2E_PASSWORD === 'true') {
  test('administrator can reconcile synthetic revenue using the shared date controls', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/sales');
    await signIn(page);
    await page.getByRole('link', { name: 'Revenue reconciliation' }).click();
    await expect(page.getByRole('heading', { name: 'Revenue reconciliation' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Management method' })).toBeVisible();
    await expect(page.getByLabel('Reporting date range')).toHaveValue('mtd');
    await page.getByLabel('Reporting date range').selectOption('last-month');
    await expect(page.getByRole('region', { name: 'Revenue reconciliation' })).toContainText('Original amount');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Sales Dashboard' })).toBeVisible();
  });
  test('opens all invoice tabs and shows a private synthetic PDF on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/sales');
    await signIn(page);
    await page.getByRole('link', { name: 'View recognized invoices' }).click();
    await page.getByRole('button', { name: 'DEMO-1001', exact: true }).click();
    const detail = page.getByRole('region', { name: 'Invoice details' });
    await expect(detail.getByRole('heading', { name: 'Invoice DEMO-1001' })).toBeVisible();
    await expect(detail.getByRole('region', { name: 'Invoice line items' })).toContainText('SAMPLE-JUNIPER');
    const lines = detail.getByRole('tab', { name: 'Line Items' });
    await lines.focus();
    const pdfResponse = page.waitForResponse(response => response.url().includes('/invoices/1001/pdf?'));
    await lines.press('ArrowRight');
    const pdf = await pdfResponse;
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['cache-control']).toBe('private, no-store');
    await expect(detail.getByTitle('Synthetic invoice PDF')).toBeVisible();
    await detail.getByRole('tab', { name: 'Activity' }).click();
    await expect(detail.getByRole('tabpanel')).toContainText('First successful email verified');
    await detail.getByRole('tab', { name: 'Payments' }).click();
    await expect(detail.getByRole('tabpanel')).toContainText('Individual payment transactions are unavailable');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await detail.getByRole('button', { name: 'Close invoice detail' }).click();
    await page.getByRole('button', { name: 'DEMO-1009', exact: true }).click();
    await detail.getByRole('tab', { name: 'Invoice PDF' }).click();
    await expect(detail.getByRole('alert')).toContainText('This sample invoice has no PDF');
  });

  test('labels pre-October coverage and resets to Month to Date', async ({ page }) => {
    await page.goto('/sales');
    await signIn(page);
    await expect(page.getByLabel('Reporting date range')).toHaveValue('mtd');
    await page.getByLabel('Reporting date range').selectOption('custom');
    await page.getByLabel('Start date').fill('2026-09-10');
    await page.getByLabel('End date').fill('2026-09-30');
    await page.getByRole('button', { name: 'Apply dates' }).click();
    await expect(page.getByText('Incomplete reporting coverage.', { exact: false })).toContainText('2026-10-01');
    await expect(page.getByText('Outside initial coverage', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Reset dates' }).click();
    await expect(page.getByLabel('Reporting date range')).toHaveValue('mtd');
  });
  test('company sign-in is mobile-friendly and keeps forgot-password responses generic', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await page.goto('/sales');
    await signIn(page, 'unknown@example.test');
    await expect(page.getByRole('alert')).toContainText('Email or password is incorrect.');
    await expect(page.getByRole('heading', { name: 'Sales Dashboard' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /google/i })).toHaveCount(0);
    await page.getByRole('button', { name: 'Forgot Password', exact: true }).click();
    await page.getByRole('button', { name: 'Request Password Reset' }).click();
    await expect(page.getByText('If your account is eligible', { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('administrator issues an employee setup code and the employee sets, uses, and changes their password', async ({ page, browser, baseURL }) => {
    await page.goto('/sales');
    await signIn(page);
    await expect(page.getByRole('heading', { name: 'Sales Dashboard' })).toBeVisible();
    await expect(page.getByText('Sample Password Admin', { exact: false })).toBeVisible();
    await page.getByRole('link', { name: 'User management' }).click();
    await expect(page.getByRole('heading', { name: 'Create Employee Account' })).toBeVisible();
    const email = 'password-rep@example.test';
    await page.getByLabel('Name', { exact: true }).fill('Browser Test Representative');
    await page.getByLabel('Company email').fill(email);
    await page.getByRole('button', { name: 'Create Account and Setup Code' }).click();
    const codePanel = page.getByRole('region', { name: 'Private one-time password code' });
    await expect(codePanel).toBeVisible();
    const code = await codePanel.locator('code').innerText();
    await page.getByRole('button', { name: 'Hide Code' }).click();

    const context = await browser.newContext({ baseURL });
    try {
      const employee = await context.newPage();
      const password = 'Fixture only! Willow Meadow 45';
      const replacement = 'Fixture only! Orchard River 65';
      await employee.goto('/sales');
      await employee.getByRole('button', { name: 'Use Setup or Reset Code' }).click();
      await employee.getByLabel('Company email').fill(email);
      await employee.getByLabel('Setup or reset code').fill(code);
      await employee.getByLabel('New password', { exact: true }).fill(password);
      await employee.getByLabel('Confirm new password').fill(password);
      await employee.getByRole('button', { name: 'Save Password' }).click();
      await expect(employee.getByText('Password saved.', { exact: false })).toBeVisible();
      await signIn(employee, email, password);
      await expect(employee.getByText('Sales representative', { exact: true })).toBeVisible();
      await expect(employee.getByRole('link', { name: 'User management' })).toHaveCount(0);
      await employee.getByRole('link', { name: 'Account settings' }).click();
      await employee.getByLabel('Current password').fill(password);
      await employee.getByLabel('New password', { exact: true }).fill(replacement);
      await employee.getByLabel('Confirm new password').fill(replacement);
      await employee.getByRole('button', { name: 'Save New Password' }).click();
      await expect(employee.getByRole('heading', { name: 'Company sign-in' })).toBeVisible();
      await signIn(employee, email, replacement);
      await expect(employee.getByRole('heading', { name: 'Account settings' })).toBeVisible();
      await employee.getByRole('button', { name: 'Sign out' }).click();
      await expect(employee.getByRole('heading', { name: 'Company sign-in' })).toBeVisible();
    } finally { await context.close(); }
  });
}

if (process.env.DIZZLE_E2E_PASSWORD === 'true' && process.env.SALES_HISTORICAL_EVIDENCE_ENABLED === 'true') {
  test('administrator switches distinct reporting bases while retaining date filters and original reports', async ({page}) => {
    await page.setViewportSize({width:390,height:844});await page.goto('/sales');await signIn(page);
    await expect(page.getByRole('combobox',{name:'Reporting method',exact:true})).toHaveValue('verified');
    await page.getByLabel('Reporting date range').selectOption('last-month');
    await page.getByRole('combobox',{name:'Reporting method',exact:true}).selectOption('operational');
    await expect(page.getByRole('heading',{name:'Operational Sales: Dizzle Management Method'})).toBeVisible();
    await expect(page.getByLabel('Reporting date range')).toHaveValue('last-month');
    await expect(page.getByRole('region',{name:'Reporting methods'})).toContainText('Current final invoice total');
    await page.getByLabel('Reporting date range').selectOption('custom');
    await page.getByLabel('Start date').fill('2026-09-01');await page.getByLabel('End date').fill('2026-09-30');
    await page.getByRole('button',{name:'Apply dates'}).click();
    await expect(page.getByText('Totals unavailable — incomplete evidence or coverage')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.getByRole('combobox',{name:'Reporting method',exact:true}).selectOption('verified');
    await expect(page.getByRole('heading',{name:'Verified Sales',exact:true})).toBeVisible();
  });

  test('administrator registers a protected original PDF without verifying a sale', async ({page}) => {
    await page.setViewportSize({width:390,height:844});await page.goto('/sales');await signIn(page);
    await page.getByRole('link',{name:'Historical evidence',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Historical evidence',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Register evidence',exact:true}).click();
    await expect(page.getByRole('status')).toContainText('Evidence registered as pending');
    await expect(page.getByRole('heading',{name:'Registered evidence'})).toBeVisible();
    const pdfResponse=await page.request.get(await page.getByRole('link',{name:'Open protected evidence PDF'}).getAttribute('href')??'');
    expect(pdfResponse.status()).toBe(200);expect(pdfResponse.headers()['cache-control']).toBe('private, no-store');
    expect((await pdfResponse.body()).toString()).toContain('Original subtotal');
    await page.getByLabel('Verification state').selectOption('verified');
    await page.getByLabel('Independent corroboration reference').fill('Sample original archive');
    await page.getByLabel('Review notes').fill('Independent fixture review');
    await page.getByLabel('Original subtotal from evidence').fill('925.75');
    await page.getByRole('button',{name:'Record review',exact:true}).click();
    await expect(page.getByRole('status')).toContainText('Independently verify identity and provenance');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
}

if (process.env.DIZZLE_E2E_PASSWORD === 'true' && process.env.SALES_TENANT_AUTHORIZATION_ENABLED === 'true') {
  test('administrator reviews a synthetic organization binding, approves and revokes while live access stays off',async({page})=>{
    await page.setViewportSize({width:390,height:844});await page.goto('/sales');await signIn(page);
    await page.getByRole('link',{name:'Settings',exact:true}).click();
    const review=page.getByRole('region',{name:'Tenant authorization review',exact:true});
    await expect(review).toContainText('authorization-company');await expect(review).toContainText('821729823');
    await expect(review).toContainText('Live financial access is OFF');
    await page.getByLabel('Approved organization reference').fill('synthetic-owner-review');
    await page.getByRole('button',{name:'Approve binding review',exact:true}).click();
    await expect(review).toContainText('approved · Revision 1');
    await page.getByRole('button',{name:'Revoke binding',exact:true}).click();
    await expect(review).toContainText('revoked · Revision 2');
    await expect(review).toContainText('OFF — separate approval');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
  test('administrator reconciles an unknown synthetic source salesperson without creating an employee',async({page})=>{
    await page.setViewportSize({width:390,height:844});await page.goto('/sales');await signIn(page);
    await page.getByRole('link',{name:'Settings',exact:true}).click();
    await page.getByRole('combobox',{name:'Organization employee'}).selectOption({label:'Unmapped representative · sales_rep · Unmapped'});
    await page.getByLabel('Zoho salesperson ID',{exact:true}).fill('999');
    await page.getByLabel('Mapping verification reference',{exact:true}).fill('independent-fixture-999');
    await page.getByRole('button',{name:'Save mapping review',exact:true}).click();
    await expect(page.getByRole('region',{name:'Tenant authorization review',exact:true})).toContainText('No observed unmapped source IDs.');
    await expect(page.getByRole('status')).toContainText('Live financial access remains OFF');
  });
}


if(process.env.DIZZLE_E2E_PASSWORD==='true'&&process.env.SALES_MANAGEMENT_ENGINE_ENABLED==='true'){
 test('administrator compares scoped operational estimates and expands the existing line-item component on mobile',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/sales');await signIn(page);
  await page.getByRole('combobox',{name:'Reporting method',exact:true}).selectOption('operational');
  await page.getByLabel('Reporting date range').selectOption('custom');
  await page.getByLabel('Start date').fill('2026-10-01');await page.getByLabel('End date').fill('2026-11-16');
  await page.getByRole('button',{name:'Apply dates'}).click();
  await expect(page.getByText('24 known qualifying sample invoices')).toBeVisible();
  await expect(page.getByText('Current-cost operational estimates; not historical accounting profit.')).toBeVisible();
  await page.getByLabel('Operational invoice status').selectOption('closed');
  await expect(page.getByText('1 known qualifying sample invoices')).toBeVisible();
  const invoice=page.locator('details').filter({has:page.locator('summary',{hasText:'INV-ENG-1001 · Current line items'})});
  await invoice.locator('summary').click();await expect(invoice.getByRole('region',{name:'Invoice line items'})).toBeVisible();
  await expect(invoice).toContainText('SKU-A');await expect(invoice).toContainText('Profit 118.00');
  await expect(page.getByRole('region',{name:'Operational invoice table'})).toContainText('INV-ENG-1001');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
 test('operational selection preserves Verified reporting and rejects forged organization selection',async({page})=>{
  await page.goto('/sales');await signIn(page);
  await page.getByRole('combobox',{name:'Reporting method',exact:true}).selectOption('operational');
  const denied=await page.request.get('/api/sales-crm/operational?preset=mtd&organizationId=901');expect(denied.status()).toBe(400);
  await page.getByRole('combobox',{name:'Reporting method',exact:true}).selectOption('verified');
  await expect(page.getByRole('heading',{name:'Verified Sales',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Account settings',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Account settings',exact:true})).toBeVisible();
 });
}


if(process.env.DIZZLE_E2E_PASSWORD==='true'&&process.env.SALES_OPERATIONAL_IMPORT_PANEL_ENABLED==='true'){
 test('administrator can preview synthetic imports with live execution disabled on mobile',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/sales');await signIn(page);
  await page.getByRole('link',{name:'Settings',exact:true}).click();
  const panel=page.getByRole('region',{name:'Operational import preflight'});
  await expect(panel).toContainText('Real company not approved');
  await expect(panel).toContainText('Disabled');
  await expect(panel.getByRole('button',{name:'Run approved import chunk'})).toHaveCount(0);
  await panel.getByRole('button',{name:'Preview synthetic import'}).click();
  const preview=panel.getByRole('article',{name:'Synthetic import preview'});
  await expect(preview).toContainText('0 provider requests · 0 database writes');
  await expect(preview).toContainText('eligible');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
 test('preflight comparison and existing administrator navigation remain available',async({page})=>{
  await page.goto('/sales');await signIn(page);
  await page.getByRole('link',{name:'Settings',exact:true}).click();
  const panel=page.getByRole('region',{name:'Operational import preflight'});
  await panel.getByRole('button',{name:'Compare synthetic evidence'}).click();
  await expect(panel.getByText('not-configured',{exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Account settings',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Account settings',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'User management',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Create Employee Account'})).toBeVisible();
 });
}
