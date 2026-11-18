import {expect,test,type Page} from '@playwright/test';
import {samplePassword,samplePasswordEmail} from '../fixtures/password-browser';
async function login(page:Page){
 await page.goto('/sales');await page.getByLabel('Company email').fill(samplePasswordEmail);
 await page.getByLabel('Password',{exact:true}).fill(samplePassword);
 await page.getByRole('button',{name:'Sign In',exact:true}).click();
 await expect(page.getByText('Financial reports are unavailable during account maintenance.',{exact:true})).toBeVisible();
}
if(process.env.DIZZLE_E2E_GUARDED==='true'){
 test('guarded cutover keeps preserved password login, refresh and account settings working on mobile',async({page})=>{
  await page.setViewportSize({width:390,height:844});await login(page);
  await page.reload();await expect(page.getByText('Sample Password Admin',{exact:false})).toBeVisible();
  await page.getByRole('link',{name:'Account settings'}).click();
  await expect(page.getByRole('heading',{name:'Account settings'})).toBeVisible();
  await expect(page.getByLabel('Current password')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
 test('administrator directory uses the original administrator without bootstrap or duplicate membership',async({page})=>{
  await login(page);await page.getByRole('link',{name:'User management'}).click();
  await expect(page.getByRole('heading',{name:'Create Employee Account'})).toBeVisible();
  await expect(page.getByRole('cell',{name:samplePasswordEmail,exact:true})).toBeVisible();
  const directory=await page.request.get('/api/sales-crm/auth/admin');expect(directory.status()).toBe(200);
  expect((await directory.json()).users).toHaveLength(1);
 });
 test('disabled financial pages do not fetch reports, invoices, PDFs, evidence or import data',async({page})=>{
  const calls:string[]=[];page.on('request',request=>{
   const path=new URL(request.url()).pathname;
   if(/^\/api\/sales-crm\/(reporting|reconciliation|reporting-methods|evidence|operational|operational-import)/.test(path))calls.push(path);
  });
  await login(page);
  for(const name of ['Reports','Revenue reconciliation','Dashboard']){
   await page.getByRole('link',{name,exact:true}).click();
   await expect(page.getByText('Financial reports are unavailable during account maintenance.',{exact:true})).toBeVisible();
  }
  expect(calls).toEqual([]);
  await expect(page.getByText('925.75',{exact:false})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'DEMO-1001',exact:true})).toHaveCount(0);
 });
 test('backend requires an authenticated session and rejects disabled financial APIs even with one',async({page,request})=>{
  expect((await request.get('/api/sales-crm/auth/admin')).status()).toBe(401);
  await login(page);
  const response=await page.request.get('/api/sales-crm/reporting');expect(response.status()).toBe(503);
  expect(await response.json()).toMatchObject({error:'Financial reports are unavailable during account maintenance.'});
  const workspace=await (await page.request.get('/api/sales-crm/workspace')).json();
  expect(workspace.reportingDisabled).toBe(true);
  expect(JSON.stringify(workspace)).not.toMatch(/sqlite|password_hash|refresh_token|access_token|client_secret/i);
  expect((await page.request.get('/api/integrations/zoho/status')).status()).toBe(404);
 });
 test('sign-out invalidates the existing session and keeps reports unavailable after a fresh login',async({page})=>{
  await login(page);await page.getByRole('button',{name:'Sign out'}).click();
  await expect(page.getByRole('heading',{name:'Company sign-in'})).toBeVisible();
  expect((await page.request.get('/api/sales-crm/auth/session')).status()).toBe(401);
  await page.getByLabel('Company email').fill(samplePasswordEmail);
  await page.getByLabel('Password',{exact:true}).fill(samplePassword);
  await page.getByRole('button',{name:'Sign In',exact:true}).click();
  await expect(page.getByText('Financial reports are unavailable during account maintenance.',{exact:true})).toBeVisible();
 });
}
