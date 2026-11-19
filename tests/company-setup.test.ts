import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {mkdtempSync,realpathSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {DatabaseSync} from 'node:sqlite';
import {createApi} from '../server/api';
import {openSalesIdentity,type SalesIdentityStore} from '../server/sales-crm/auth/store';
import {createPasswordAuth} from '../server/sales-crm/auth/passwords';
import {CompanySetupService,companyApprovalSchema} from '../server/sales-crm/auth/company-setup';
import {csrfToken} from '../server/sales-crm/auth/sessions';
import {runtimeDatabases,validateGuardedRuntime} from '../server/runtime-databases';
import {companySetupApi} from '../shared/company-setup';
import {financialCapabilities} from '../shared/tenant-authorization';
import {fixturePassword} from './fixtures/tenant-authorization';

vi.setConfig({testTimeout:20000});
const cleanup:(()=>void|Promise<void>)[]=[];
beforeEach(()=>{
 vi.stubEnv('NODE_ENV','test');vi.stubEnv('SALES_CRM_ENABLED','true');
 vi.stubEnv('SALES_CRM_AUTH_ENABLED','true');vi.stubEnv('SALES_CRM_PASSWORD_ENABLED','true');
});
afterEach(async()=>{for(const f of cleanup.splice(0).reverse())await f();vi.unstubAllEnvs();});
async function port(){
 const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=(s.address() as {port:number}).port;
 await new Promise<void>(r=>s.close(()=>r()));return p;
}
async function fixture(){
 let clock=Date.parse('2026-11-18T20:00:00Z');
 const folder=realpathSync(mkdtempSync(join(tmpdir(),'dizzle-company-setup-')));
 cleanup.push(()=>{if(dirname(folder)!==realpathSync(tmpdir())||!basename(folder).startsWith('dizzle-company-setup-'))throw Error('Unsafe fixture cleanup');rmSync(folder,{recursive:true,force:true,maxRetries:5});});
 const path=join(folder,'identity.sqlite'),identity=openSalesIdentity(path,()=>clock);
 cleanup.push(()=>identity.close());
 const passwords=await createPasswordAuth(identity),email='company-admin@example.test';
 const setup=identity.bootstrapPasswordAdministrator('demo-o1',{name:'Fictional Company Admin',email,department:'sales',team:null});
 await passwords.redeem(email,setup.code,fixturePassword);
 let admin=await passwords.login(email,fixturePassword);
 const person=identity.resolveSession(admin,false)!;
 const rep=identity.invitePasswordEmployee(admin,{name:'Fictional Company Representative',email:'company-rep@example.test',role:'sales_rep',team:'north',department:'sales'});
 await passwords.redeem('company-rep@example.test',rep.code,fixturePassword);
 const repToken=await passwords.login('company-rep@example.test',fixturePassword);
 let approval:unknown|undefined;
 const evidence={userId:person.id,email,reference:'synthetic-company-email-verification',homeOrganization:'demo-o1',
  method:'Fictional independent verification fixture',verifiedAt:new Date(clock).toISOString()};
 const service=new CompanySetupService({identity,evidence,readApproval:()=>approval,now:()=>clock,
  openIdentity:policy=>openSalesIdentity(path,()=>clock,policy,[],{mode:'current'})});
 const approve=()=>{
  approval={version:1,checkpoint:'B',approved:true,operatorId:person.id,tenantId:'dizzle-distribution',name:'Dizzle Distribution',
   organizationId:'821729823',companyEmailReference:evidence.reference,provisioningReference:'synthetic-company-provision-approval',
   bindingReference:'synthetic-company-binding-approval',approvedAt:clock-1000,expiresAt:clock+3600000,
   addExistingAdministrator:true,preserveHome:true,bindExistingConnection:true,enableFinancialAccess:false};
  return approval as Record<string,unknown>;
 };
 const api=await port(),web=await port(),server=createApi(undefined,undefined,undefined,identity,
  {passwords,ports:{api,web},companySetup:service,reportingDisabled:true});
 server.listen(api,'127.0.0.1');await once(server,'listening');
 cleanup.push(async()=>{await new Promise<void>(r=>server.close(()=>r()));});
 const send=async(path=companySetupApi,token:string|undefined=admin,method='GET',body?:unknown,protect=true,extra:Record<string,string>={})=>{
  const response=await fetch('http://127.0.0.1:'+api+path,{method,headers:{...(token?{Cookie:'__Host-dizzle_sales_session='+token}:{}),
   ...(method!=='GET'?{Origin:'http://127.0.0.1:'+api,'Content-Type':'application/json',...(protect&&token?{'X-CSRF-Token':csrfToken(token)}:{})}:{}),...extra},
   ...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')};
 };
 const login=async()=>{admin=await passwords.login(email,fixturePassword);return admin;};
 const db=()=>{const result=new DatabaseSync(path,{readOnly:true});cleanup.push(()=>result.close());return result;};
 const provision=async()=>{approve();const prepared=await send(companySetupApi+'/prepare',undefined,'POST',{});expect(prepared.status).toBe(200);
  expect((await send(companySetupApi+'/provision',undefined,'POST',{digest:prepared.body.digest})).status).toBe(200);await login();};
 return {folder,path,identity,passwords,person,repToken,service,approve,send,login,db,provision,
  token:()=>admin,clock:(value?:number)=>{if(value!==undefined)clock=value;return clock;},setApproval:(value:unknown)=>{approval=value;}};
}

describe('Existing authenticated administrator company setup',()=>{
 it('requires real external approval despite verified email and working administrator login',async()=>{
  const f=await fixture();
  expect((await f.send()).body).toMatchObject({phase:'approval-required',memberActive:false,readOnly:true,liveAccess:false});
  expect((await f.send(companySetupApi+'/prepare',undefined,'POST',{})).status).toBe(403);
  expect(f.db().prepare("SELECT 1 FROM sales_organizations WHERE id='dizzle-distribution'").get()).toBeUndefined();
 });
 it('rejects unauthenticated, fixture, representative and invalid CSRF requests and client scope overrides',async()=>{
  const f=await fixture();f.approve();
  expect((await f.send(companySetupApi,'')).status).toBe(401);
  expect((await f.send(companySetupApi,f.repToken)).status).toBe(403);
  expect((await f.send(companySetupApi,undefined,'GET',undefined,true,{'X-Demo-Identity':'owner'})).status).toBe(401);
  expect((await f.send(companySetupApi+'/prepare',undefined,'POST',{},false)).status).toBe(403);
  for(const body of [{tenantId:'another-company'},{organizationId:'999'},{role:'admin'},{userId:f.person.id},{liveAccess:true}]){
   expect((await f.send(companySetupApi+'/prepare',undefined,'POST',body)).status).toBe(400);
  }
  expect((await f.send(companySetupApi+'?tenantId=another')).status).toBe(400);
 });
 it('preserves one administrator identity/password/home and creates only the approved additional membership; requires re-login',async()=>{
  const f=await fixture(),db=f.db(),before=db.prepare('SELECT * FROM sales_users ORDER BY id').all(),
   credentials=db.prepare('SELECT * FROM sales_password_credentials ORDER BY user_id').all();
  f.approve();const prepared=await f.send(companySetupApi+'/prepare',undefined,'POST',{}),old=f.token();
  expect(prepared.status).toBe(200);expect(prepared.body).toMatchObject({homePreserved:true,reloginRequired:true,liveAccess:false});
  expect((await f.send(companySetupApi+'/provision',undefined,'POST',{digest:prepared.body.digest})).body)
   .toMatchObject({tenantId:'dizzle-distribution',liveAccess:false,reloginRequired:true});
  expect(f.identity.resolveSession(old,false)).toBeUndefined();
  expect((await f.send(companySetupApi,old)).status).toBe(401);
  expect(db.prepare('SELECT * FROM sales_users ORDER BY id').all()).toEqual(before);
  expect(db.prepare('SELECT * FROM sales_password_credentials ORDER BY user_id').all()).toEqual(credentials);
  expect(db.prepare("SELECT user_id,role,status,origin FROM sales_memberships WHERE organization_id='dizzle-distribution'").all())
   .toEqual([expect.objectContaining({user_id:f.person.id,role:'admin',status:'active',origin:'additional'})]);
  expect(db.prepare("SELECT COUNT(*) AS n FROM sales_users WHERE role='admin'").get()!.n).toBe(1);
  await f.login();expect((await f.send()).body.phase).toBe('ready-to-bind');
 });
 it('binds the existing source after re-login without enabling any financial capability or touching reporting',async()=>{
  const f=await fixture(),report=join(f.folder,'reporting1-sentinel.sqlite');writeFileSync(report,'fictional reporting must stay untouched');
  const bytes=readFileSync(report);await f.provision();
  const bind=await f.send(companySetupApi+'/bind',undefined,'POST',{expectedRevision:0});
  expect(bind.status).toBe(200);expect(bind.body).toMatchObject({tenantId:'dizzle-distribution',organizationId:'821729823',state:'approved',revision:1,liveAccess:false});
  expect((await f.send()).body.phase).toBe('bound');
  expect((await f.send(companySetupApi+'/bind',undefined,'POST',{expectedRevision:0})).status).toBe(409);
  for(const capability of financialCapabilities){
   const scoped=openSalesIdentity(f.path,()=>f.clock(),{tenantId:'dizzle-distribution',approvalReference:'synthetic-company-binding-approval',connectionReference:'existing-zoho-readonly'},[],{mode:'current'});
   try{expect(()=>scoped.tenant.authorize({sessionToken:f.token()},{tenantId:'dizzle-distribution',organizationId:'821729823',connectionReference:'existing-zoho-readonly',kind:'live'},capability)).toThrow('disabled');}
   finally{scoped.close();}
  }
  expect(readFileSync(report)).toEqual(bytes);expect((await f.send('/api/integrations/zoho/status')).status).toBe(404);
 });
 it('does not allow organization context to grant membership or financial access',async()=>{
  const f=await fixture();
  expect((await f.send(companySetupApi+'/select',undefined,'POST',{organizationId:'dizzle-distribution'})).status).toBe(403);
  await f.provision();
  const selected=await f.send(companySetupApi+'/select',undefined,'POST',{organizationId:'dizzle-distribution'});
  expect(selected.body.selectedOrganization).toBe('dizzle-distribution');
  expect(selected.cookie).toContain('HttpOnly');expect(selected.cookie).toContain('Secure');expect(selected.cookie).toContain('SameSite=Lax');
  expect((await f.send(companySetupApi+'/select',undefined,'POST',{organizationId:'another-tenant'})).status).toBe(403);
  expect((await f.send('/api/sales-crm/reporting')).status).toBe(503);
  expect((await f.send(companySetupApi,undefined,'GET',undefined,true,{Cookie:'__Host-dizzle_sales_session='+f.token()+'; __Host-dizzle_sales_organization=another-tenant'})).status).toBe(403);
 });
 it('rejects changed, expired or mismatched approval and stale provisioning plans',async()=>{
  const f=await fixture(),approval=f.approve();
  f.setApproval({...approval,operatorId:'different-operator'});
  expect((await f.send(companySetupApi+'/prepare',undefined,'POST',{})).status).toBe(403);
  f.setApproval({...approval,companyEmailReference:'different-email-event'});
  expect((await f.send(companySetupApi+'/prepare',undefined,'POST',{})).status).toBe(403);
  f.setApproval({...approval,expiresAt:f.clock()-1,approvedAt:f.clock()-60000});
  expect((await f.send(companySetupApi+'/prepare',undefined,'POST',{})).status).toBe(403);
  f.setApproval(approval);const p=await f.send(companySetupApi+'/prepare',undefined,'POST',{});
  f.setApproval({...approval,bindingReference:'changed-approval-event'});
  expect((await f.send(companySetupApi+'/provision',undefined,'POST',{digest:p.body.digest})).status).toBe(403);
  f.setApproval(approval);f.clock(f.clock()+900001);
  expect((await f.send(companySetupApi+'/provision',undefined,'POST',{digest:p.body.digest})).status).toBe(403);
 });
 it('rejects duplicate provisioning, revoked memberships and duplicate/forged contexts',async()=>{
  const f=await fixture();await f.provision();
  expect((await f.send(companySetupApi+'/prepare',undefined,'POST',{})).status).toBe(409);
  const writer=new DatabaseSync(f.path);
  try{writer.prepare("UPDATE sales_memberships SET status='disabled' WHERE organization_id='dizzle-distribution'").run();}
  finally{writer.close();}
  expect((await f.send(companySetupApi+'/select',undefined,'POST',{organizationId:'dizzle-distribution'})).status).toBe(403);
  expect((await f.send(companySetupApi+'/bind',undefined,'POST',{expectedRevision:0})).status).toBe(403);
  expect((await f.send(companySetupApi,undefined,'GET',undefined,true,{Cookie:'__Host-dizzle_sales_session='+f.token()+'; __Host-dizzle_sales_organization=demo-o1; __Host-dizzle_sales_organization=demo-o1'})).status).toBe(400);
 });
 it('keeps response data free of private approval paths, credentials, raw sessions and provider data',async()=>{
  const f=await fixture();f.approve();
  for(const result of [await f.send(),await f.send(companySetupApi+'/prepare',undefined,'POST',{})]){
   expect(JSON.stringify(result.body)).not.toMatch(/client_secret|refresh_token|access_token|password_hash|token_digest|approvalPath|storagePath|synthetic-company-(?:provision|binding|email)/);
   expect(JSON.stringify(result.body)).not.toContain(f.token());
  }
 });
 it('validates the explicit controlled current-schema runtime without changing automatic/guarded defaults',async()=>{
  const f=await fixture();
  const base={SALES_DATABASE_STARTUP_MODE:'controlled',SALES_IDENTITY_DATABASE_PATH:f.path,SALES_REPORTING_ENABLED:'false',SALES_COMPANY_SETUP_ENABLED:'true'};
  const plan=runtimeDatabases(base);expect(plan.mode).toBe('controlled');expect(()=>validateGuardedRuntime(plan)).not.toThrow();
  for(const input of [{...base,ZOHO_ENABLED:'true'},{...base,SALES_REPORTING_ENABLED:'true'},{...base,SALES_ZOHO_LIVE_IMPORT_ENABLED:'true'},{...base,SALES_TENANT_AUTHORIZATION_ENABLED:'true'}])
   expect(()=>runtimeDatabases(input)).toThrow();
  expect(()=>runtimeDatabases({...base,SALES_DATABASE_STARTUP_MODE:'guarded'})).toThrow();
  expect(runtimeDatabases({}).mode).toBe('automatic');
  expect(companyApprovalSchema.safeParse({approved:true}).success).toBe(false);
 });
});
