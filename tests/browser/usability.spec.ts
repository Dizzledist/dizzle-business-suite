import {expect,test,type Page} from '@playwright/test';
import {samplePassword,samplePasswordEmail} from '../fixtures/password-browser';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
test.use({viewport:{width:1440,height:1000},timezoneId:'America/Los_Angeles'});
async function signIn(page:Page,email=samplePasswordEmail){
 await page.goto('/sales');await page.getByLabel('Company email').fill(email);await page.getByLabel('Password',{exact:true}).fill(samplePassword);
 await page.getByRole('button',{name:'Sign In',exact:true}).click();await expect(page.getByRole('heading',{name:'Sales Dashboard',exact:true})).toBeVisible();
 await expect(page.getByText('DEMO WORKSPACE · SAMPLE DATA',{exact:true})).toBeVisible();
}
async function capture(page:Page,name:string){if(process.env.DIZZLE_CRM_SCREENSHOT_DIR){mkdirSync(process.env.DIZZLE_CRM_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:join(process.env.DIZZLE_CRM_SCREENSHOT_DIR,name+'.png'),fullPage:true});}}
if(process.env.DIZZLE_E2E_USABILITY==='true'){
 test('persists a customer call note, edited note, follow-up, dashboard reminder, completion and activity',async({page})=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));await signIn(page);await capture(page,'CRM_DASHBOARD');
  await page.getByRole('link',{name:'Customers',exact:true}).click();await expect(page.getByRole('region',{name:'Customers table'})).toBeVisible();await capture(page,'CRM_CUSTOMERS');
  await page.getByRole('button',{name:'Juniper Sample Store',exact:true}).click();
  let dialog=page.getByRole('dialog',{name:'Juniper Sample Store',exact:true});
  await dialog.getByLabel('Call note',{exact:true}).fill('Browser call note for a fictional customer.');await dialog.getByRole('button',{name:'Add note',exact:true}).click();
  await expect(dialog.getByText('Browser call note for a fictional customer.',{exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Edit note',exact:true}).click();await dialog.getByRole('textbox',{name:'Edit note',exact:true}).fill('Edited browser call note, retained after refresh.');
  await dialog.getByRole('button',{name:'Save note',exact:true}).click();await expect(dialog.getByText('Edited browser call note, retained after refresh.',{exact:true})).toBeVisible();
  await dialog.getByLabel('Follow-up title',{exact:true}).fill('Browser follow-up reminder');
  await dialog.getByLabel('Follow-up date and time',{exact:true}).fill(new Date(Date.now()+86400000).toISOString().slice(0,16));
  await dialog.getByRole('button',{name:'Schedule follow-up',exact:true}).click();await expect(dialog.getByText('Browser follow-up reminder',{exact:true})).toBeVisible();
  await page.reload();dialog=page.getByRole('dialog',{name:'Juniper Sample Store',exact:true});await expect(dialog.getByText('Edited browser call note, retained after refresh.',{exact:true})).toBeVisible();
  await capture(page,'CRM_CUSTOMER_DETAILS');await dialog.getByRole('button',{name:'Close Juniper Sample Store',exact:true}).click();
  await page.getByRole('link',{name:'Dashboard',exact:true}).click();await expect(page.getByText('Browser follow-up reminder',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Complete Browser follow-up reminder',exact:true}).click();await expect(page.getByRole('button',{name:'Complete Browser follow-up reminder',exact:true})).toHaveCount(0);
  await page.getByRole('link',{name:'Tasks',exact:true}).click();await page.getByLabel('Follow-up status').selectOption('completed');await expect(page.getByText('Browser follow-up reminder',{exact:true})).toBeVisible();
  await page.reload();await page.getByLabel('Follow-up status').selectOption('completed');await expect(page.getByText('Browser follow-up reminder',{exact:true})).toBeVisible();
  expect(errors).toEqual([]);
 });
 test('creates, edits and advances a lead through dropdowns, then converts it with notes preserved',async({page})=>{
  await signIn(page);await page.getByRole('link',{name:'Leads',exact:true}).click();await expect(page.getByRole('region',{name:'Leads table'})).toBeVisible();await capture(page,'CRM_LEADS');
  await page.getByRole('button',{name:'Create Lead',exact:true}).click();let form=page.getByRole('dialog',{name:'Create Lead',exact:true});
  await form.getByLabel('Company name').fill('Browser Sample Market');await form.getByLabel('Contact name').fill('Fictional Buyer');
  await form.getByLabel('Email',{exact:true}).fill('browser-market@example.test');await form.getByLabel('Phone',{exact:true}).fill('202-555-0142');
  await form.getByLabel('Assign Sales Representative').selectOption({label:'Sample Password Admin'});await form.getByRole('button',{name:'Create Lead',exact:true}).click();
  let detail=page.getByRole('dialog',{name:'Browser Sample Market',exact:true});await expect(detail).toBeVisible();
  await detail.getByLabel('Call note',{exact:true}).fill('Lead conversion keeps this fictional note.');await detail.getByRole('button',{name:'Add note',exact:true}).click();
  await expect(detail.getByText('Lead conversion keeps this fictional note.',{exact:true})).toBeVisible();
  await detail.getByRole('button',{name:'Edit Lead',exact:true}).click();form=page.getByRole('dialog',{name:'Edit Lead',exact:true});
  await form.getByLabel('Pipeline stage').selectOption('Presentation');await form.getByRole('button',{name:'Save changes',exact:true}).click();
  detail=page.getByRole('dialog',{name:'Browser Sample Market',exact:true});await expect(detail.getByText('Presentation',{exact:true})).toBeVisible();
  await detail.getByRole('button',{name:'Close Browser Sample Market',exact:true}).click();await page.getByRole('link',{name:'Pipeline',exact:true}).click();
  await page.getByLabel('Stage for Browser Sample Market').selectOption('Negotiation');await expect(page.getByLabel('Stage for Browser Sample Market')).toHaveValue('Negotiation');
  await page.getByRole('button',{name:'Browser Sample Market',exact:true}).click();detail=page.getByRole('dialog',{name:'Browser Sample Market',exact:true});
  await detail.getByRole('button',{name:'Convert Lead to Customer',exact:true}).click();await expect(page).toHaveURL(/\/sales\/customers\?contact=/);
  await expect(page.getByRole('dialog',{name:'Browser Sample Market',exact:true}).getByText('Lead conversion keeps this fictional note.',{exact:true})).toBeVisible();
 });
 test('filters sample invoices, applies custom dates, opens reused line items/PDF and saves a demo goal',async({page})=>{
  await signIn(page);await page.getByLabel('Demo monthly goal').fill('12500');await page.getByRole('button',{name:'Save goal',exact:true}).click();await expect(page.getByLabel('Demo monthly goal')).toHaveValue('12500');
  await page.reload();await expect(page.getByLabel('Demo monthly goal')).toHaveValue('12500');
  await page.getByRole('link',{name:'Invoices',exact:true}).click();await page.getByLabel('Reporting date range').selectOption('ytd');
  await expect(page.getByRole('region',{name:'Invoices table'})).toBeVisible();await capture(page,'CRM_INVOICES');
  await page.getByRole('button',{name:'Closed',exact:true}).click();await expect(page.getByRole('region',{name:'Invoices table'})).not.toContainText('Open ·');
  await page.getByRole('button',{name:'Open',exact:true}).click();await expect(page.getByRole('region',{name:'Invoices table'})).not.toContainText('Closed ·');
  await page.getByRole('button',{name:'All',exact:true}).click();await page.getByRole('button',{name:'DEMO-1001',exact:true}).click();
  const invoice=page.getByRole('dialog',{name:'Invoice DEMO-1001',exact:true});
  await expect(invoice.getByRole('region',{name:'Invoice line items'})).toContainText('SAMPLE-JUNIPER');await expect(invoice).toContainText('$425.00 USD');
  await invoice.getByRole('button',{name:'View sample PDF',exact:true}).click();await expect(invoice.locator('iframe[title="Synthetic invoice PDF"]')).toBeVisible();await capture(page,'CRM_INVOICE_DETAILS');
  await invoice.getByRole('button',{name:'Close Invoice DEMO-1001',exact:true}).click();await page.getByLabel('Reporting date range').selectOption('custom');
  await page.getByLabel('Start date',{exact:true}).fill('2026-01-01');await page.getByLabel('End date',{exact:true}).fill('2026-01-02');await page.getByRole('button',{name:'Apply dates',exact:true}).click();
  await expect(page.getByText('No sample invoices match this range, status or employee scope.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Reset dates',exact:true}).click();await expect(page.getByRole('region',{name:'Invoices table'})).toBeVisible();
 });
 test('checks representative and manager scope through real password logins and denies cross-employee details',async({page})=>{
  await signIn(page,'north-sales@example.test');await page.getByRole('link',{name:'Invoices',exact:true}).click();await page.getByLabel('Reporting date range').selectOption('ytd');
  const table=page.getByRole('region',{name:'Invoices table'});await expect(table).toContainText('North Sales');await expect(table).not.toContainText('South Sales');
  expect((await page.request.get('/api/sales-crm/demo/invoices/1003')).status()).toBe(404);
  await page.getByRole('link',{name:'Customers',exact:true}).click();await page.getByRole('button',{name:'Cedar Sample Store',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Cedar Sample Store',exact:true})).toContainText('No sample invoices match this range, status or employee scope.');
  await page.getByRole('dialog').getByRole('button',{name:'Close Cedar Sample Store',exact:true}).click();await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await signIn(page,'north-manager@example.test');await page.getByRole('link',{name:'Invoices',exact:true}).click();await page.getByLabel('Reporting date range').selectOption('ytd');
  await expect(page.getByRole('region',{name:'Invoices table'})).toContainText('North Sales');await expect(page.getByRole('region',{name:'Invoices table'})).not.toContainText('South Sales');
  expect((await page.request.get('/api/sales-crm/reporting')).status()).toBe(503);
 });
 test('keeps customer forms and navigation usable on a narrow screen',async({page})=>{
  await page.setViewportSize({width:390,height:844});await signIn(page);
  await page.getByRole('link',{name:'Customers',exact:true}).click();await page.getByLabel('Search customers').fill('Juniper');
  await expect(page.getByRole('region',{name:'Customers table'})).toContainText('Juniper Sample Store');await expect(page.getByRole('region',{name:'Customers table'})).not.toContainText('Cedar Sample Store');
  await page.getByRole('button',{name:'Juniper Sample Store',exact:true}).click();await expect(page.getByRole('dialog',{name:'Juniper Sample Store'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await capture(page,'CRM_MOBILE_CUSTOMER');
 });
}
