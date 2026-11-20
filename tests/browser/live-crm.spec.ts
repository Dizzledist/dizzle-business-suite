import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {expect,test,type Page} from '@playwright/test';
import {fixturePassword} from '../fixtures/tenant-authorization';
if(process.env.DIZZLE_E2E_LIVE_CRM==='true'){
 test.use({viewport:{width:1440,height:1000},timezoneId:'America/Los_Angeles'});
 async function login(page:Page,email='import-admin@example.test'){
  await page.goto('/sales');await page.getByLabel('Company email').fill(email);await page.getByLabel('Password',{exact:true}).fill(fixturePassword);await page.getByRole('button',{name:'Sign In',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Sales Dashboard',exact:true})).toBeVisible();
  await page.getByLabel('Active CRM company').selectOption({label:'Synthetic live-shaped import company'});
  await expect(page.getByText('LIVE ZOHO · OPERATIONAL SALES',{exact:true})).toBeVisible();
 }
 test('opens real-shaped source through company selection, dates, status, source salesperson filters and invoice line details',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await login(page);
  if(process.env.DIZZLE_CRM_SCREENSHOT_DIR){mkdirSync(process.env.DIZZLE_CRM_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:join(process.env.DIZZLE_CRM_SCREENSHOT_DIR,'FICTIONAL_LIVE_CRM_DESKTOP.png')});}
  await expect(page.getByText('DEMO WORKSPACE · SAMPLE DATA',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Monthly Commission',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Coverage: incomplete',{exact:false})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Sales by salesperson',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Invoices',exact:true}).click();await page.getByLabel('Reporting date range').selectOption('ytd');
  const table=page.getByRole('region',{name:'Invoices table'});await expect(table).toBeVisible();
  await page.getByRole('button',{name:'Closed',exact:true}).click();await expect(table).not.toContainText('Open ·');
  await page.getByRole('button',{name:'Open',exact:true}).click();await expect(table).not.toContainText('Closed ·');
  await page.getByRole('button',{name:'All',exact:true}).click();
  await page.getByLabel('Invoice salesperson').selectOption('501');await expect(table).not.toContainText('South');
  await table.getByRole('button').first().click();const detail=page.getByRole('dialog');await expect(detail.getByRole('region',{name:'Invoice line items'})).toBeVisible();
  await expect(detail).toContainText('Unknown — cost not available');expect(await detail.getByRole('button',{name:'View sample PDF',exact:true}).count()).toBe(0);expect(errors).toEqual([]);
 });
 test('keeps customer history, local notes and follow-ups while approved mocked profiles are cached',async({page})=>{
  await login(page);await page.getByRole('button',{name:'Load approved customer profiles',exact:true}).click();await expect(page.getByRole('button',{name:'Load approved customer profiles',exact:true})).toHaveCount(0);
  await page.getByRole('link',{name:'Customers',exact:true}).click();await page.getByRole('region',{name:'Customers table'}).getByRole('button').first().click();
  let detail=page.getByRole('dialog');await expect(detail).toContainText('buyer@example.test');await expect(detail.getByRole('button',{name:'Edit Customer',exact:true})).toHaveCount(0);
  await detail.getByLabel('Call note',{exact:true}).fill('Fictional live-workspace browser note.');await detail.getByRole('button',{name:'Add note',exact:true}).click();await expect(detail.getByText('Fictional live-workspace browser note.',{exact:true})).toBeVisible();
  await detail.getByLabel('Follow-up title').fill('Fictional live follow-up');await detail.getByLabel('Follow-up date and time').fill(new Date(Date.now()+86400000).toISOString().slice(0,16));await detail.getByRole('button',{name:'Schedule follow-up',exact:true}).click();await expect(detail.getByText('Fictional live follow-up',{exact:true})).toBeVisible();
  await page.reload();detail=page.getByRole('dialog');await expect(detail.getByText('Fictional live-workspace browser note.',{exact:true})).toBeVisible();await expect(detail.getByRole('region',{name:'Invoices table'})).toBeVisible();
 });
 test('isolates demo data, denies cross-source APIs and invalid company selection, and preserves private account settings',async({page})=>{
  await login(page);expect((await page.request.get('/api/sales-crm/demo/home')).status()).toBe(403);
  expect((await page.request.post('/api/sales-crm/live/profiles/read',{data:{}})).status()).toBe(403);
  await page.getByRole('link',{name:'Account settings',exact:true}).click();await expect(page.getByRole('heading',{name:'Account settings',exact:true})).toBeVisible();
  await page.getByLabel('Active CRM company').selectOption('demo-o1');await expect(page.getByText('DEMO WORKSPACE · SAMPLE DATA',{exact:true})).toBeVisible();
  expect((await page.request.get('/api/sales-crm/live/home')).status()).toBe(403);
 });
 test('removes the live workspace when the bounded approval expires',async({page})=>{
  let expired=false;await page.clock.install();
  await page.route('**/api/sales-crm/workspace',async route=>{
   const response=await route.fetch(),body=await response.json();
   if(body.liveWorkspaceEnabled){if(!expired){body.liveAccessExpiresAt=new Date(Date.now()+60000).toISOString();}
    else{body.liveWorkspaceEnabled=false;body.liveWorkspaceBlocked=true;body.selectedOrganization=null;}}
   await route.fulfill({response,json:body});
  });
  await login(page);expired=true;await page.clock.fastForward(61000);await expect(page.getByText('This company workspace is unavailable.',{exact:false})).toBeVisible();
  await expect(page.getByText('LIVE ZOHO · OPERATIONAL SALES',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'Sales overview'})).toHaveCount(0);
 });
 test('enforces representative financial scope and denies administrator-only profile reads',async({page})=>{
  await login(page,'north-representative@example.test');await page.getByRole('link',{name:'Invoices',exact:true}).click();await page.getByLabel('Reporting date range').selectOption('ytd');
  const table=page.getByRole('region',{name:'Invoices table'});await expect(table).not.toContainText('South');
  expect((await page.request.get('/api/sales-crm/auth/admin')).status()).toBe(403);
  await expect(page.getByRole('button',{name:'Load approved customer profiles',exact:true})).toHaveCount(0);
 });
}
