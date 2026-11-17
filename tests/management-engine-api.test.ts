import {once} from 'node:events';
import {request} from 'node:http';
import type {AddressInfo} from 'node:net';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {createApi} from '../server/api';
import {csrfToken,sessionCookieName} from '../server/sales-crm/auth/sessions';
import {openSyntheticFinancialStore} from '../server/sales-crm/reporting/authorized-source';
import {ManagementInvoiceSync} from '../server/sales-crm/reporting/management-sync';
import {managementApi} from '../shared/management-engine';
import {methodsApi} from '../shared/historical-evidence';
import {tenantAuthorizationFixture,fixturePassword} from './fixtures/tenant-authorization';
import {engineInput,syntheticEngineResponses,writeEngineCatalog} from './fixtures/management-engine';
let cleanup:(()=>Promise<void>)|undefined;
const origin='http://127.0.0.1:5173',range='?preset=custom&start=2026-10-01&end=2026-11-16';
async function start(enabled=true){
 for(const [name,value] of Object.entries({NODE_ENV:'test',SALES_CRM_ENABLED:'true',SALES_CRM_AUTH_ENABLED:'true',
  SALES_CRM_PASSWORD_ENABLED:'true',SALES_MANAGEMENT_ENGINE_ENABLED:enabled?'true':'false',SALES_HISTORICAL_EVIDENCE_ENABLED:'true'}))vi.stubEnv(name,value);
 const f=await tenantAuthorizationFixture({now:()=>Date.parse(engineInput.now)});f.approve();
 const store=openSyntheticFinancialStore(':memory:',f.source),data=syntheticEngineResponses();
 writeEngineCatalog(f.identity,{sessionToken:f.admin},store,data.catalog);
 data.invoices.get('1019')!.salesperson_id='502';
 await new ManagementInvoiceSync(f.identity,{sessionToken:f.admin},store,data.source(),()=>Date.parse(engineInput.now))
  .run({mode:'scan',maxRecords:100,maxPages:5,maxRequests:100});
 const api=createApi(undefined,undefined,undefined,f.identity,{passwords:f.passwords,management:{store,source:()=>data.source(),now:()=>Date.parse(engineInput.now)}});
 api.listen(0,'127.0.0.1');await once(api,'listening');const port=(api.address() as AddressInfo).port;
 cleanup=async()=>{api.close();await once(api,'close');store.db.close();f.identity.close();};
 function send(path:string,token?:string,method='GET',body?:unknown,csrf=true,extra:Record<string,string>={}){
  const text=body===undefined?undefined:JSON.stringify(body);
  return new Promise<{status:number;body:Buffer;headers:import('node:http').IncomingHttpHeaders}>((resolve,reject)=>{
   const req=request({host:'127.0.0.1',port,path,method,headers:{Host:new URL(origin).host,...(token?{Cookie:sessionCookieName+'='+token}:{}),
    ...(text===undefined?{}:{Origin:origin,'Content-Type':'application/json','Content-Length':Buffer.byteLength(text),...(csrf&&token?{'X-CSRF-Token':csrfToken(token)}:{})}),...extra}},res=>{
     const chunks:Buffer[]=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode!,body:Buffer.concat(chunks),headers:res.headers}));
    });req.on('error',reject);req.end(text);
  });
 }
 return {...f,store,data,send};
}
afterEach(async()=>{await cleanup?.();cleanup=undefined;vi.unstubAllEnvs();});
describe('Authenticated optional operational API',()=>{
 it('requires an active real password session and rejects fixture/role impersonation',async()=>{
  const f=await start();
  expect((await f.send(managementApi+range)).status).toBe(401);
  expect((await f.send(managementApi+range,f.admin,'GET',undefined,true,{'X-Demo-Identity':'owner'})).status).toBe(401);
  const signed=await f.send('/api/sales-crm/auth/password/login',undefined,'POST',{email:'tenant-admin@example.test',password:fixturePassword});
  expect(signed.status).toBe(200);expect(signed.headers['set-cookie']?.[0]).toContain('HttpOnly');
  const result=await f.send(managementApi+range,f.admin);
  expect(result.status).toBe(200);expect(result.body.toString()).not.toMatch(/password_hash|access_token|refresh_token|client_secret|token_digest/);
  expect(JSON.parse(result.body.toString())).toMatchObject({source:'synthetic',liveAccess:false,commissionEligible:false});
 });
 it('scopes details, search, products, exports, payments and synthetic PDF before response construction',async()=>{
  const f=await start(),north=f.tokens.get('North representative')!,south=f.tokens.get('South representative')!;
  for(const capability of ['invoices','products','payments','search','export']){
   const data=await f.send(managementApi+range+'&capability='+capability,north);
   if(capability==='payments'){expect(data.status).toBe(400);continue;}
   expect(data.status).toBe(200);expect(JSON.parse(data.body.toString()).invoices.every((r:{salespersonId:string})=>r.salespersonId==='501')).toBe(true);
  }
  expect((await f.send(managementApi+'/1019'+range,north)).status).toBe(404);
  expect((await f.send(managementApi+'/1019'+range,south)).status).toBe(200);
  expect((await f.send(managementApi+'/1001/pdf'+range,south)).status).toBe(404);
  const pdf=await f.send(managementApi+'/1001/pdf'+range,north);expect(pdf.status).toBe(200);
  expect(pdf.headers['content-type']).toBe('application/pdf');expect(pdf.body.subarray(0,5).toString()).toBe('%PDF-');
 });
 it('rejects arbitrary tenant/source/employee/role query and activation fields',async()=>{
  const f=await start();
  for(const key of ['tenantId','organizationId','source','employeeId','role','basis'])
   expect((await f.send(managementApi+range+'&'+key+'=forged',f.admin)).status).toBe(400);
  const body={mode:'scan',maxRecords:1,maxPages:1,maxRequests:1};
  for(const override of [{liveAccess:true},{organizationId:'901'},{source:'live'},{maxRequests:501}]){
   expect((await f.send(managementApi+'/sync',f.admin,'POST',{...body,...override})).status).toBe(400);
  }
 });
 it('requires administrator membership and CSRF for manual sync, pause and resume',async()=>{
  const f=await start(),body={mode:'scan',maxRecords:1,maxPages:1,maxRequests:1};
  expect((await f.send(managementApi+'/sync',f.admin,'POST',body,false)).status).toBe(403);
  expect((await f.send(managementApi+'/sync',f.tokens.get('North manager'),'POST',body)).status).toBe(403);
  expect((await f.send(managementApi+'/sync',f.tokens.get('North representative'))).status).toBe(403);
  expect((await f.send(managementApi+'/pause',f.admin,'POST',{paused:true})).status).toBe(200);
  const paused=await f.send(managementApi+'/sync',f.admin);expect(paused.status).toBe(200);expect(JSON.parse(paused.body.toString()).control.paused).toBe(1);
  expect((await f.send(managementApi+'/sync',f.admin,'POST',body)).status).toBe(409);
  expect((await f.send(managementApi+'/pause',f.admin,'POST',{paused:false})).status).toBe(200);
  const result=await f.send(managementApi+'/sync',f.admin,'POST',body);expect(result.status).toBe(200);
  expect(JSON.parse(result.body.toString()).requests).toBeLessThanOrEqual(1);
 });
 it('reuses the existing reporting-method selector with tenant/team-scoped Operational results',async()=>{
  const f=await start(),south=f.tokens.get('South representative')!;
  const result=await f.send(methodsApi+range+'&source=synthetic&basis=operational',south);
  expect(result.status).toBe(200);const data=JSON.parse(result.body.toString());
  expect(data).toMatchObject({basis:'operational',count:1,commissionEligible:false,management:{count:1,liveAccess:false}});
  expect(data.invoices[0].id).toBe('1019');
  expect((await f.send(methodsApi+range+'&source=synthetic&basis=verified',south)).status).toBe(403);
 });
 it('revokes binding authorization immediately and retains feature-off behavior',async()=>{
  const f=await start();
  f.identity.changeZohoBinding(f.admin,{action:'revoke',expectedRevision:1,approvalReference:'synthetic-owner-review'});
  expect((await f.send(managementApi+range,f.admin)).status).toBe(403);
  vi.stubEnv('SALES_MANAGEMENT_ENGINE_ENABLED','false');
  expect((await f.send(managementApi+range,f.admin)).status).toBe(404);
 });
});
