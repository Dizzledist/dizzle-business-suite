import {once} from 'node:events';
import {request} from 'node:http';
import type {AddressInfo} from 'node:net';
import {DatabaseSync} from 'node:sqlite';
import {existsSync,readFileSync} from 'node:fs';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {createApi} from '../server/api';
import {sessionCookieName,csrfToken} from '../server/sales-crm/auth/sessions';
import {operationalImportApi} from '../shared/operational-import';
import {importFixture} from './fixtures/operational-import';
import {importPlanDigest} from '../server/sales-crm/auth/import-policy';
vi.setConfig({testTimeout:20000});
const origin='http://127.0.0.1:5173';
let cleanup:(()=>Promise<void>)|undefined;
async function start(enabled=false){
 for(const [key,value] of Object.entries({NODE_ENV:'test',SALES_CRM_ENABLED:'true',SALES_CRM_AUTH_ENABLED:'true',SALES_CRM_PASSWORD_ENABLED:'true',
  SALES_OPERATIONAL_IMPORT_PANEL_ENABLED:'true',SALES_MANAGEMENT_ENGINE_ENABLED:'true'}))vi.stubEnv(key,value);
 const f=await importFixture({enabled});
 const api=createApi(undefined,undefined,undefined,f.identity,{passwords:f.passwords,imports:f.service});
 api.listen(0,'127.0.0.1');await once(api,'listening');const port=(api.address() as AddressInfo).port;
 cleanup=async()=>{api.close();await once(api,'close');f.close();};
 function send(path=operationalImportApi,token:string|undefined=f.admin,method='GET',body?:unknown,csrf=true,headers:Record<string,string>={}){
  const text=body===undefined?undefined:JSON.stringify(body);
  return new Promise<{status:number;body:string}>((resolve,reject)=>{
   const req=request({host:'127.0.0.1',port,path,method,headers:{Host:new URL(origin).host,...(token?{Cookie:sessionCookieName+'='+token}:{}),
    ...(text===undefined?{}:{Origin:origin,'Content-Type':'application/json','Content-Length':Buffer.byteLength(text),...(csrf&&token?{'X-CSRF-Token':csrfToken(token)}:{})}),...headers}},res=>{
     let data='';res.setEncoding('utf8');res.on('data',chunk=>{data+=chunk;});res.on('end',()=>resolve({status:res.statusCode!,body:data}));
    });req.on('error',reject);req.end(text);
  });
 }
 return {...f,send};
}
afterEach(async()=>{await cleanup?.();cleanup=undefined;vi.unstubAllEnvs();});
describe('Administrator preflight and no-write dry-run API',()=>{
 it('requires a password administrator and rejects identity/role impersonation',async()=>{
  const f=await start();
  expect((await f.send(operationalImportApi,'')).status).toBe(401);
  expect((await f.send(operationalImportApi,f.tokens.get('North representative'))).status).toBe(403);
  expect((await f.send(operationalImportApi,f.tokens.get('North manager'))).status).toBe(403);
  expect((await f.send(operationalImportApi,f.admin,'GET',undefined,true,{'X-Demo-Identity':'owner'})).status).toBe(401);
  const readiness=await f.send();expect(readiness.status).toBe(200);
  expect(JSON.parse(readiness.body)).toMatchObject({liveImportEnabled:false,canExecute:false,coverage:'not-started'});
  expect(readiness.body).not.toMatch(/client_secret|access_token|refresh_token|password_hash|storagePath|synthetic-access|synthetic-existing-refresh/);
  expect(f.calls).toHaveLength(0);
 });
 it('enforces query_only identity and zero reporting writes for the HTTP dry run',async()=>{
  const f=await start(),raw=(f.identity as unknown as {db:DatabaseSync}).db;raw.exec('PRAGMA query_only=ON');
  const before=readFileSync(f.identityPath);
  const result=await f.send(operationalImportApi+'/dry-run',f.admin,'POST',{});
  expect(result.status).toBe(200);expect(JSON.parse(result.body)).toMatchObject({source:'synthetic',writes:0,providerRequests:0,count:24});
  expect(readFileSync(f.identityPath)).toEqual(before);expect(existsSync(f.path)).toBe(false);expect(f.calls).toHaveLength(0);
 });
 it('requires CSRF and rejects all organization/source/plan approval overrides',async()=>{
  const f=await start();
  expect((await f.send(operationalImportApi+'/dry-run',f.admin,'POST',{},false)).status).toBe(403);
  for(const override of [{organizationId:'821729823'},{source:'live'},{employeeId:f.people[0].id},{liveImportEnabled:true},{invoices:[]}])
   expect((await f.send(operationalImportApi+'/dry-run',f.admin,'POST',override)).status).toBe(400);
  for(const key of ['tenantId','organizationId','source','role'])
   expect((await f.send(operationalImportApi+'?'+key+'=forged')).status).toBe(400);
  expect(f.calls).toHaveLength(0);expect(existsSync(f.path)).toBe(false);
 });
 it('does not execute live requests just because an administrator has a saved grant and binding',async()=>{
  const f=await start();
  const result=await f.send(operationalImportApi+'/execute',f.admin,'POST',{planId:importPlanDigest(f.plan),mode:'continue'});
  expect(result.status).toBe(403);expect(f.calls).toHaveLength(0);expect(existsSync(f.path)).toBe(false);
  expect((await f.send(operationalImportApi+'/review-exceptions')).status).toBe(403);
  const packet=await f.send(operationalImportApi+'/approval-packet');expect(packet.status).toBe(200);
  expect(JSON.parse(packet.body)).toMatchObject({requiresSeparateApproval:true,liveReporting:false,executionApproved:false});
 });
 it('supports the separately approved mocked execution path without exposing imported financial records or enabling dashboards',async()=>{
  const f=await start(true);
  const result=await f.send(operationalImportApi+'/execute',f.admin,'POST',{planId:importPlanDigest(f.plan),mode:'continue'});
  expect(result.status).toBe(200);expect(JSON.parse(result.body)).toMatchObject({outcome:'complete',liveReporting:false});
  expect(result.body).not.toMatch(/customer|line_items|synthetic-access|synthetic-existing-refresh|current_snapshot/);
  expect((await f.send('/api/sales-crm/operational?preset=mtd')).status).toBe(404);
  const ready=await f.send();expect(JSON.parse(ready.body)).toMatchObject({coverage:'complete'});
  const requestCount=f.calls.length,before=readFileSync(f.path),raw=(f.identity as unknown as {db:DatabaseSync}).db;
  raw.exec('PRAGMA query_only=ON');
  const review=await f.send(operationalImportApi+'/review-exceptions');
  expect(review.status).toBe(200);expect(JSON.parse(review.body).items).toEqual(expect.arrayContaining([expect.objectContaining({category:'missing-cost'})]));
  expect(review.body).not.toMatch(/customer|salesperson_name|total|amount|snapshot|synthetic-access|synthetic-existing-refresh/);
  expect((await f.send(operationalImportApi+'/review-exceptions',f.tokens.get('North representative'))).status).toBe(403);
  expect(readFileSync(f.path)).toEqual(before);expect(f.calls.length).toBe(requestCount);
  raw.exec('PRAGMA query_only=OFF');
  expect((await f.send(operationalImportApi+'/pause',f.admin,'POST',{paused:true})).status).toBe(200);
  expect((await f.send(operationalImportApi+'/execute',f.admin,'POST',{planId:importPlanDigest(f.plan),mode:'continue'})).status).toBe(409);
  expect((await f.send(operationalImportApi+'/pause',f.admin,'POST',{paused:false})).status).toBe(200);
 });
 it('keeps comparison explicitly unconfigured rather than reporting a self-generated match',async()=>{
  const f=await start();const result=await f.send(operationalImportApi+'/reconcile',f.admin,'POST',{});
  expect(result.status).toBe(200);expect(JSON.parse(result.body).status).toBe('not-configured');
  vi.stubEnv('SALES_OPERATIONAL_IMPORT_PANEL_ENABLED','false');expect((await f.send()).status).toBe(404);
 });
});
