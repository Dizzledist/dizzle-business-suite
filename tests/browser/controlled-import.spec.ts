import {expect,test} from '@playwright/test';
import {fixturePassword} from '../fixtures/tenant-authorization';
if(process.env.DIZZLE_E2E_CONTROLLED_IMPORT==='true'){
 test('runs one mocked approved chunk through existing password settings and preserves financial denial on reload',async({page})=>{
  await page.goto('/sales');
  await page.getByLabel('Company email').fill('import-admin@example.test');
  await page.getByLabel('Password',{exact:true}).fill(fixturePassword);
  await page.getByRole('button',{name:'Sign In',exact:true}).click();
  await page.getByRole('link',{name:'Settings',exact:true}).click();
  const panel=page.getByRole('region',{name:'Operational import preflight'});
  await expect(panel).toContainText('0 / 1');
  await panel.getByRole('button',{name:'Run approved import chunk'}).click();
  await expect(panel).toContainText('1 / 1');
  await expect(panel).toContainText('approved chunk budget exhausted');
  await expect(panel.getByRole('button',{name:'Run approved import chunk'})).toHaveCount(0);
  expect((await page.request.get('/api/sales-crm/reporting')).status()).toBe(503);
  const readiness=await(await page.request.get('/api/sales-crm/operational-import')).json();
  expect(readiness).toMatchObject({canExecute:false,coverage:'incomplete',chunkBudget:{used:1,maximum:1}});
  await page.reload();await expect(panel).toContainText('1 / 1');
  await expect(panel.getByRole('button',{name:'Run approved import chunk'})).toHaveCount(0);
  expect((await page.request.get('/api/sales-crm/reporting')).status()).toBe(503);
  expect((await page.request.get('/api/integrations/zoho/status')).status()).toBe(404);
 });
}
