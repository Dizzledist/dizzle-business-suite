import {expect,test,type Page} from '@playwright/test';
import {samplePassword,samplePasswordEmail} from '../fixtures/password-browser';
async function signIn(page:Page){
 await page.getByLabel('Company email').fill(samplePasswordEmail);
 await page.getByLabel('Password',{exact:true}).fill(samplePassword);
 await page.getByRole('button',{name:'Sign In',exact:true}).click();
 await expect(page.getByText('Sample Password Admin',{exact:false})).toBeVisible();
}
if(process.env.DIZZLE_E2E_COMPANY==='true'){
 test('activates only the fictional approved administrator membership and binding; selection grants no financial access',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/sales');await signIn(page);
  await page.getByRole('link',{name:'Settings',exact:true}).click();
  const access=page.getByRole('region',{name:'Company access'});
  await expect(access.getByRole('heading',{name:'Dizzle Distribution'})).toBeVisible();
  await expect(access).toContainText('Company email verified');
  await access.getByRole('button',{name:'Activate company membership'}).click();
  await expect(page.getByRole('heading',{name:'Company sign-in'})).toBeVisible();
  await signIn(page);await page.getByRole('link',{name:'Settings',exact:true}).click();
  await expect(access).toContainText('Administrator membership active');
  await access.getByLabel('CRM organization').selectOption('dizzle-distribution');
  await expect(access.getByLabel('CRM organization')).toHaveValue('dizzle-distribution');
  await access.getByRole('button',{name:'Bind existing Zoho authorization'}).click();
  await expect(access).toContainText('Existing read-only Zoho authorization is bound');
  await expect(access).toContainText('Live invoice import and financial reports remain disabled.');
  expect((await page.request.get('/api/sales-crm/reporting')).status()).toBe(503);
  expect((await page.request.get('/api/integrations/zoho/status')).status()).toBe(404);
  const directory=await(await page.request.get('/api/sales-crm/auth/admin')).json();
  expect(directory.users).toHaveLength(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Sign out'}).click();
  await expect(page.getByRole('heading',{name:'Company sign-in'})).toBeVisible();
  expect((await page.request.get('/api/sales-crm/auth/admin')).status()).toBe(401);
 });
}
