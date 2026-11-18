import { afterEach,describe,expect,it,vi } from 'vitest';
import { mkdtempSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openSalesIdentity,SalesIdentityStore } from '../server/sales-crm/auth/store';
import { createPasswordAuth } from '../server/sales-crm/auth/passwords';
import { openSqliteDatabase } from '../server/sqlite';
import { newSessionToken } from '../server/sales-crm/auth/sessions';
import { financialCapabilities,isTenantAuthorizationEnabled } from '../shared/tenant-authorization';
import { liveFinancialCapabilities } from '../server/sales-crm/auth/tenant-authorization';
import { openSyntheticFinancialStore,querySyntheticFinancial,stageSyntheticInvoice,type SyntheticFinancialStore } from '../server/sales-crm/reporting/authorized-source';
import { saveSalesperson,upsertInvoice } from '../server/sales-crm/reporting/database';
import { invoiceDetail,mirrorInvoice } from '../server/sales-crm/zoho/invoice';
import { invoicePayload } from './fixtures/zoho-invoices';
import { fixturePolicy,fixtureTenant,fixtureTime,fixturePassword,tenantAuthorizationFixture } from './fixtures/tenant-authorization';

const identities:ReturnType<typeof openSalesIdentity>[]=[],stores:SyntheticFinancialStore[]=[],folders:string[]=[];
afterEach(()=>{for(const s of stores.splice(0))s.db.close();for(const s of identities.splice(0))s.close();
 for(const f of folders.splice(0))rmSync(f,{recursive:true,force:true});vi.unstubAllEnvs();});
async function setup(options:Parameters<typeof tenantAuthorizationFixture>[0]={}){
 vi.stubEnv('NODE_ENV','test');const f=await tenantAuthorizationFixture(options);identities.push(f.identity);return f;
}
async function financial(options:Parameters<typeof tenantAuthorizationFixture>[0]={}){
 const f=await setup(options),store=openSyntheticFinancialStore(':memory:',f.source);stores.push(store);
 for(const person of f.people){
  const sourceId=person.name==='North representative'?'501':person.name==='South representative'?'502':person.name==='North manager'?'503':null;
  if(sourceId)saveSalesperson(store.db,fixtureTenant,sourceId,person.id,person.name);
 }
 const rows=[
  ['1001','501','100','120','sent',true,'2026-10-10'],
  ['1002','502','200','220','paid',true,'2026-10-10'],
  ['1003','503','50','55','partially_paid',true,'2026-10-10'],
  ['1004','999','40','44','sent',false,'2026-10-10'],
  ['1005','501','150','165','sent',false,'2026-10-10'],
  ['1006','501','10','10','void',false,'2026-10-10'],
  ['1007','501','15','15','draft',false,'2026-10-10'],
  ['1010','501','100','110','sent',true,'2026-09-30'],
 ] as const;
 for(const [id,sourceId,subtotal,total,status,verified,date] of rows){
  const at=date+'T19:00:00Z';
  const invoice=mirrorInvoice(fixtureTenant,invoiceDetail.parse({invoice:invoicePayload({invoice_id:id,invoice_number:'FIX-'+id,
   salesperson_id:sourceId,sub_total:subtotal,total,balance:status==='paid'?'0':total,payment_made:status==='paid'?total:'0',
   status,is_emailed:true,date,created_time:date+'T18:00:00Z',last_modified_time:at,discount_type:'item_level',is_inclusive_tax:false,
   line_items:[{line_item_id:id+'1',item_id:'301',name:'Fixture product',quantity:'1',rate:subtotal,item_total:subtotal}],
  })}).invoice);
  stageSyntheticInvoice(store,invoice,verified?{status:'verified',source:'Synthetic original receipt',id:'receipt-'+id,
   firstEmailAt:at,subtotal,currency:'USD',salespersonId:sourceId,originalLineRevision:at}:{status:'pending'},'821729823',fixtureTime);
 }
 function query(name='admin',capability:typeof financialCapabilities[number]='invoices',basis:'operational'|'verified'='operational',extra={}){
  const result=querySyntheticFinancial(f.identity,{sessionToken:f.tokens.get(name)!},store,{capability,basis,...extra},fixtureTime);
  if(Buffer.isBuffer(result))throw Error('Expected scoped report');return result;
 }
 return {...f,store,query};
}
describe('Tenant binding and current employee authority',()=>{
 it('preserves false liveAccess and records trusted counts and separate approval/revocation history',async()=>{
  const f=await setup();expect(f.identity.tenant.binding(f.admin,true)).toMatchObject({state:'unconfigured',liveAccess:false,
   review:{kind:'synthetic',authorizedEmployeeCount:5,mappedSalespersonCount:3,unmappedSalespersonCount:1,unmappedSalespersonIds:['999']}});
  f.approve();const view=f.identity.tenant.binding(f.admin,true);
  expect(view).toMatchObject({state:'approved',revision:1,review:{approvedBy:f.people[0].id,approvedAt:new Date(fixtureTime).toISOString()}});
  f.identity.changeZohoBinding(f.admin,{action:'revoke',expectedRevision:1,approvalReference:fixturePolicy.approvalReference});
  expect(f.identity.tenant.binding(f.admin,true)).toMatchObject({state:'revoked',revision:2,liveAccess:false,review:{history:[{state:'revoked'},{state:'approved'}]}});
  expect(JSON.stringify(view)).not.toMatch(/password_hash|refresh_token|access_token|token_digest|csrfToken|client_secret/);
 });
 it.each(['North representative','North manager'])('rejects %s binding administration',async name=>{
  const f=await setup();expect(()=>f.identity.zohoBinding(f.tokens.get(name)!)).toThrow('administrator');
 });
 it.each(['missing','revoked','unapproved'])('denies %s bindings',async state=>{
  const f=await setup();if(state==='revoked'){f.approve();f.identity.changeZohoBinding(f.admin,{action:'revoke',expectedRevision:1,approvalReference:fixturePolicy.approvalReference});}
  expect(()=>f.identity.tenant.authorize({sessionToken:f.admin},f.source,'invoices')).toThrow('binding');
 });
 it('rejects conflicting external associations across two memberships and database connections',async()=>{
  const folder=mkdtempSync(join(tmpdir(),'dizzle-binding-conflict-'));folders.push(folder);const path=join(folder,'identity.sqlite');
  const f=await setup({path});f.approve();
  const policy={...fixturePolicy,tenantId:'another-authorization-company'};
  const second=openSalesIdentity(path,()=>fixtureTime,policy,financialCapabilities);identities.push(second);
  const actor=f.identity.resolveSession(f.admin)!;
  const plan=second.tenant.planProvisioning(f.admin,{name:'Second synthetic organization',kind:'synthetic',reference:'second-provision',
   members:[{userId:actor.id,role:'admin',team:null,status:'active',emailVerificationReference:'independent-second-membership'}]});
  second.tenant.applyProvisioning(f.admin,plan,{digest:plan.digest,reference:policy.approvalReference});
  const token=await f.passwords.login(f.people[0].email,fixturePassword);
  expect(()=>second.changeZohoBinding(token,{action:'approve',expectedRevision:0,approvalReference:policy.approvalReference})).toThrow('Conflicting');
  f.identity.changeZohoBinding(token,{action:'revoke',expectedRevision:1,approvalReference:fixturePolicy.approvalReference});
  expect(second.changeZohoBinding(token,{action:'approve',expectedRevision:0,approvalReference:policy.approvalReference}).liveAccess).toBe(false);
  expect(()=>f.identity.changeZohoBinding(token,{action:'approve',expectedRevision:2,approvalReference:fixturePolicy.approvalReference})).toThrow('Conflicting');
 });
 it('rejects stale concurrent approval attempts without losing the first event',async()=>{
  const f=await setup();f.approve();expect(()=>f.approve()).toThrow('changed');expect(f.identity.zohoBinding(f.admin).revision).toBe(1);
 });
 it.each([{organizationId:'901'},{tenantId:'foreign-company'},{connectionReference:'another-grant'},{tenantId:'demo-o1'}])('rejects wrong source descriptor %j',async delta=>{
  const f=await setup();f.approve();expect(()=>f.identity.tenant.authorize({sessionToken:f.admin},{...f.source,...delta},'invoices')).toThrow();
 });
 it('requires capability approval independently of an approved binding',async()=>{
  const f=await setup({capabilities:[]});f.approve();
  expect(()=>f.identity.tenant.authorize({sessionToken:f.admin},f.source,'invoices')).toThrow('Separate');
 });
 it.each(financialCapabilities)('keeps live %s disabled',async capability=>{
  const f=await setup();f.approve();expect(liveFinancialCapabilities[capability]).toBe(false);
  expect(()=>f.identity.tenant.authorize({sessionToken:f.admin},{...f.source,kind:'live'},capability)).toThrow('disabled');
 });
 it('rejects identity, role and unverified OAuth claims instead of trusting caller context',async()=>{
  const f=await setup();f.approve();
  for(const value of [{employeeId:f.people[0].id,role:'admin'},{sessionToken:f.admin,role:'admin'},
   {issuer:'https://accounts.google.com',subject:'unverified'}, {sessionToken:newSessionToken()}])
   expect(()=>f.identity.tenant.authorize(value,f.source,'invoices')).toThrow();
 });
 it('revokes, expires and disables employee sessions before financial queries',async()=>{
  let at=fixtureTime;const f=await setup({now:()=>at});f.approve();
  const rep=f.people.find(p=>p.name==='North representative')!,token=f.tokens.get(rep.name)!;
  f.identity.logout(token);expect(()=>f.identity.tenant.authorize({sessionToken:token},f.source,'invoices')).toThrow('sign-in');
  const next=await f.passwords.login(rep.email,fixturePassword);
  f.identity.changeAccess(f.admin,rep.id,{role:'sales_rep',team:'north',status:'disabled'});
  expect(()=>f.identity.tenant.authorize({sessionToken:next},f.source,'invoices')).toThrow();
  at+=31*60000;expect(()=>f.identity.tenant.authorize({sessionToken:f.admin},f.source,'invoices')).toThrow('sign-in');
 });
});
describe('Scoped SQL financial reads and immutable source boundary',()=>{
 it('enforces representative, manager and company scopes before aggregation',async()=>{
  const f=await financial();f.approve();
  expect(f.query('North representative').invoices.map(i=>i.id)).toEqual(['1001','1005','1007']);
  expect(f.query('South representative').invoices.map(i=>i.id)).toEqual(['1002']);
  expect(f.query('North manager').invoices.map(i=>i.id)).toEqual(['1001','1003','1005','1007']);
  expect(f.query().invoices.map(i=>i.id)).toEqual(['1001','1002','1003','1004','1005','1007']);
  expect(f.query('Unmapped representative').count).toBe(0);
  expect(f.query().invoices.find(i=>i.id==='1004')).toMatchObject({sourceSalespersonId:'999',creditedEmployeeId:null});
 });
 it.each(['dashboard','invoices','detail','products','pdf','payments','search','export'] as const)('applies identical scope to %s',async capability=>{
  const f=await financial();f.approve();
  const own=querySyntheticFinancial(f.identity,{sessionToken:f.tokens.get('North representative')!},f.store,
   {capability,basis:'operational',...(['detail','pdf','payments'].includes(capability)?{invoiceId:'1001'}:{})},fixtureTime);
  expect(Buffer.isBuffer(own)||own.count>0).toBe(true);
  expect(()=>querySyntheticFinancial(f.identity,{sessionToken:f.tokens.get('North representative')!},f.store,
   {capability,basis:'operational',invoiceId:'1002'},fixtureTime)).toThrow('not found');
 });
 it('keeps original evidence requirements out of Operational but mandatory for Verified',async()=>{
  const f=await financial();f.approve();
  expect(f.query('North representative').totals).toEqual([{currency:'USD',amount:'300.00'}]);
  expect(f.query('North representative','invoices','verified').invoices.map(i=>i.id)).toEqual(['1001']);
  expect(f.query('North representative','invoices','verified').totals).toEqual([{currency:'USD',amount:'100.00'}]);
  expect(f.query().commissionEligible).toBe(false);
 });
 it('rejects cross-tenant rows, malicious browser selectors and mismatched external resources',async()=>{
  const f=await financial();f.approve();
  const row=f.store.db.prepare("SELECT current_snapshot FROM reporting_invoices WHERE invoice_id='1001'").get()!;
  const foreign={...JSON.parse(String(row.current_snapshot)),organizationId:'foreign-company',invoiceId:'9999'};
  upsertInvoice(f.store.db,foreign,{status:'pending'},fixtureTime);
  expect(f.query().invoices.some(i=>i.id==='9999')).toBe(false);
  for(const field of [{organizationId:'foreign-company'},{employeeId:f.people[0].id},{role:'admin'}])
   expect(()=>f.query('North representative','invoices','operational',field)).toThrow();
  expect(()=>stageSyntheticInvoice(f.store,foreign,{status:'pending'},'821729823',fixtureTime)).toThrow('organization');
  expect(()=>stageSyntheticInvoice(f.store,{...foreign,organizationId:fixtureTenant},{status:'pending'},'901',fixtureTime)).toThrow('organization');
 });
 it('does not let another valid organization or store substitute for an approved source',async()=>{
  const f=await financial();f.approve();
  const other=openSyntheticFinancialStore(':memory:',{...f.source,tenantId:'another-company'});stores.push(other);
  expect(()=>querySyntheticFinancial(f.identity,{sessionToken:f.admin},other,{capability:'invoices',basis:'operational'},fixtureTime)).toThrow();
  expect(()=>f.store.db.prepare("UPDATE reporting_source_boundary SET tenant_id='another-company'").run()).toThrow('immutable');
  expect(()=>openSyntheticFinancialStore(':memory:',{...f.source,kind:'live'})).toThrow();
 });
 it('requires admin authority for reconciliation and sync even with a valid team membership',async()=>{
  const f=await financial();f.approve();for(const capability of ['sync','reconciliation'] as const)
   expect(()=>f.query('North manager',capability)).toThrow('Administrator');
 });
 it('preserves first credit and line snapshots after mapping correction and source edits',async()=>{
  const f=await financial();f.approve();const north=f.people.find(p=>p.name==='North representative')!;
  const before=f.query('North representative','invoices','verified').invoices[0];
  f.identity.tenant.setMapping(f.admin,{userId:north.id,salespersonId:'511',verificationReference:'review-new-source-id',expectedRevision:1});
  const row=f.store.db.prepare("SELECT current_snapshot FROM reporting_invoices WHERE invoice_id='1001'").get()!;
  const source={...JSON.parse(String(row.current_snapshot)),subtotal:'900',total:'990',sourceSalespersonId:'502',sourceModifiedAt:'2026-11-13T18:00:00Z'};
  stageSyntheticInvoice(f.store,source,{status:'pending'},'821729823',fixtureTime);
  const frozen=f.store.db.prepare("SELECT credited_user_id,original_snapshot FROM reporting_invoices WHERE invoice_id='1001'").get()!;
  expect(frozen.credited_user_id).toBe(north.id);
  expect(JSON.parse(String(frozen.original_snapshot)).subtotal).toBe('100');
  expect(before.creditedEmployeeId).toBe(north.id);
  expect(()=>f.identity.tenant.setMapping(f.admin,{userId:f.people.find(p=>p.name==='South representative')!.id,
   salespersonId:'501',verificationReference:'conflicting-person',expectedRevision:1})).toThrow('another employee');
 });
});
describe('Provisioning, membership and worker approval boundaries',()=>{
 it('adds explicit membership without renaming demo or changing the password/employee ID',async()=>{
  const f=await setup({home:'demo-o1'});
  expect(f.identity.resolveSession(f.admin)).toMatchObject({id:f.people[0].id,organization_id:'demo-o1'});
  expect(f.identity.tenant.binding(f.admin,true)).toMatchObject({tenantId:fixtureTenant,liveAccess:false,review:{authorizedEmployeeCount:5}});
  const signed=await f.passwords.login(f.people[0].email,fixturePassword);
  expect(f.identity.resolveSession(signed)?.id).toBe(f.people[0].id);
  f.approve();expect(f.identity.tenant.authorize({sessionToken:signed},f.source,'invoices').all).toBe(true);
  expect(()=>f.identity.tenant.authorize({sessionToken:signed},{...f.source,tenantId:'demo-o1'},'invoices')).toThrow();
 });
 it('keeps plans non-mutating and refuses real provisioning without separate server approval',async()=>{
  vi.stubEnv('NODE_ENV','test');const s=openSalesIdentity(':memory:',()=>fixtureTime,fixturePolicy);identities.push(s);
  const p=await createPasswordAuth(s),setup=s.bootstrapPasswordAdministrator('demo-o1',{name:'Fixture admin',email:'plan@example.test',department:'sales',team:null});
  await p.redeem('plan@example.test',setup.code,fixturePassword);const token=await p.login('plan@example.test',fixturePassword),actor=s.resolveSession(token)!;
  const plan=s.tenant.planProvisioning(token,{name:'Fictional live-shaped tenant',kind:'live',reference:'independent-owner-plan',
   members:[{userId:actor.id,role:'admin',team:null,status:'active',emailVerificationReference:'independent-verification'}]});
  expect(()=>s.tenant.binding(token)).toThrow('membership');
  expect(()=>s.tenant.applyProvisioning(token,plan,{digest:plan.digest,reference:fixturePolicy.approvalReference})).toThrow('Separate');
  expect(s.resolveSession(token)?.organization_id).toBe('demo-o1');
 });
 it('models exact operator plan-digest approval using a fictional live-shaped tenant while every live capability stays off',async()=>{
  vi.stubEnv('NODE_ENV','test');const folder=mkdtempSync(join(tmpdir(),'dizzle-provision-digest-'));folders.push(folder);
  const path=join(folder,'identity.sqlite'),policy={...fixturePolicy,provisioningApprovalReference:'separate-fictional-provision-approval'};
  const first=openSalesIdentity(path,()=>fixtureTime,policy);identities.push(first);
  const passwords=await createPasswordAuth(first);
  const setup=first.bootstrapPasswordAdministrator('demo-o1',{name:'Fictional administrator',email:'digest@example.test',department:'sales',team:null});
  await passwords.redeem('digest@example.test',setup.code,fixturePassword);const token=await passwords.login('digest@example.test',fixturePassword);
  const employee=first.resolveSession(token)!;
  const plan=first.tenant.planProvisioning(token,{name:'Fictional organization model',kind:'live',reference:'reviewed-fictional-plan',
   members:[{userId:employee.id,role:'admin',team:null,status:'active',emailVerificationReference:'independent-fictional-identity'}]});
  expect(()=>first.tenant.applyProvisioning(token,plan,{digest:plan.digest,reference:policy.provisioningApprovalReference})).toThrow('Separate');
  const approved=openSalesIdentity(path,()=>fixtureTime,{...policy,provisioningPlanDigest:plan.digest},financialCapabilities);identities.push(approved);
  expect(approved.tenant.applyProvisioning(token,plan,{digest:plan.digest,reference:policy.provisioningApprovalReference}).liveAccess).toBe(false);
  const signed=await passwords.login('digest@example.test',fixturePassword);
  approved.changeZohoBinding(signed,{action:'approve',expectedRevision:0,approvalReference:policy.approvalReference});
  expect(()=>approved.tenant.authorize({sessionToken:signed},{tenantId:fixtureTenant,organizationId:'821729823',
   connectionReference:fixturePolicy.connectionReference,kind:'live'},'invoices')).toThrow('disabled');
  expect(approved.resolveSession(signed)?.organization_id).toBe('demo-o1');
 });
 it('denies a globally active employee whose additional organization membership is revoked and revokes sessions',async()=>{
  const f=await setup({home:'demo-o1'});f.approve();const north=f.people.find(p=>p.name==='North representative')!;
  const token=f.tokens.get(north.name)!;
  f.identity.tenant.changeMembership(f.admin,{userId:north.id,role:'sales_rep',team:'south',status:'disabled',expectedRevision:1,reference:'review-disable'});
  expect(()=>f.identity.tenant.authorize({sessionToken:token},f.source,'invoices')).toThrow('sign-in');
  const signed=await f.passwords.login(north.email,fixturePassword);
  expect(()=>f.identity.tenant.authorize({sessionToken:signed},f.source,'invoices')).toThrow('membership');
 });
 it('preserves a usable password administrator when an additional membership is changed',async()=>{
  const f=await setup({home:'demo-o1'});
  const candidate=f.identity.provisionUser(f.admin,{name:'Non-password fixture principal',email:'nonpassword@example.test',
   issuer:'https://identity.example.test',subject:'nonpassword-fixture',role:'admin',team:null,department:'sales',status:'active'});
  const plan=f.identity.tenant.planProvisioning(f.admin,{name:'Synthetic organization rehearsal',kind:'synthetic',reference:'additional-admin-review',
   members:[{userId:f.people[0].id,role:'admin',team:null,status:'active',emailVerificationReference:'existing-admin-review'},
    {userId:candidate,role:'admin',team:null,status:'active',emailVerificationReference:'nonpassword-review'}]});
  f.identity.tenant.applyProvisioning(f.admin,plan,{digest:plan.digest,reference:fixturePolicy.approvalReference});
  const token=await f.passwords.login(f.people[0].email,fixturePassword);
  expect(()=>f.identity.tenant.changeMembership(token,{userId:f.people[0].id,role:'sales_rep',team:null,status:'active',
   expectedRevision:2,reference:'must-preserve-usable-admin'})).toThrow('Preserve');
 });
 it('limits managers to current team and rejects stale membership edits',async()=>{
  const f=await setup({home:'demo-o1'});f.approve();const north=f.people.find(p=>p.name==='North representative')!;
  f.identity.tenant.changeMembership(f.admin,{userId:north.id,role:'sales_rep',team:'south',status:'active',expectedRevision:1,reference:'team-transfer'});
  const scope=f.identity.tenant.authorize({sessionToken:f.tokens.get('North manager')!},f.source,'invoices');
  expect(scope.employeeIds.includes(north.id)).toBe(false);
  expect(()=>f.identity.tenant.changeMembership(f.admin,{userId:north.id,role:'sales_rep',team:'north',status:'active',expectedRevision:1,reference:'stale-transfer'})).toThrow('changed');
 });
 it('denies an employee from a different tenant even with a valid server session',async()=>{
  const f=await setup();f.approve();
  const id=f.identity.bootstrapAdministrator('foreign-company',{name:'Foreign fixture',email:'foreign@example.test',department:'sales',team:null,
   issuer:'https://identity.example.test',subject:'foreign'});
  expect(id).toBeTruthy();const token=f.identity.startSession({issuer:'https://identity.example.test',subject:'foreign'});
  expect(()=>f.identity.tenant.authorize({sessionToken:token},f.source,'invoices')).toThrow('membership');
 });
 it('restricts workload scope, expiry, revocation and binding revisions without exposing tokens',async()=>{
  let at=fixtureTime;const f=await setup({now:()=>at});f.approve();
  const token=f.identity.tenant.issueSyntheticWorkload(f.admin,10000);
  expect(f.identity.tenant.authorize({workloadToken:token},f.source,'sync').all).toBe(true);
  expect(()=>f.identity.tenant.authorize({workloadToken:token},f.source,'pdf')).toThrow();
  f.identity.changeZohoBinding(f.admin,{action:'revoke',expectedRevision:1,approvalReference:fixturePolicy.approvalReference});
  expect(()=>f.identity.tenant.authorize({workloadToken:token},f.source,'sync')).toThrow();
  f.approve(2);expect(()=>f.identity.tenant.authorize({workloadToken:token},f.source,'sync')).toThrow();
  const next=f.identity.tenant.issueSyntheticWorkload(f.admin,1000);at+=1001;
  expect(()=>f.identity.tenant.authorize({workloadToken:next},f.source,'sync')).toThrow();
  const third=f.identity.tenant.issueSyntheticWorkload(f.admin,1000);f.identity.tenant.revokeWorkload(f.admin,third);
  expect(()=>f.identity.tenant.authorize({workloadToken:third},f.source,'sync')).toThrow();
 });
});
describe('Additive migration and source-file preservation',()=>{
 it('upgrades and reapplies against a preexisting employee without changing credentials, ID or session',async()=>{
  vi.stubEnv('NODE_ENV','test');const folder=mkdtempSync(join(tmpdir(),'dizzle-tenant-migration-'));folders.push(folder);
  const path=join(folder,'identity.sqlite');
  const db=openSqliteDatabase(path,[1,2,3].map((n)=>new URL('../server/sales-crm/auth/migrations/'+[
   '001-identity.sql','002-password-credentials.sql','003-zoho-binding.sql'][n-1],import.meta.url)));
  const old=new SalesIdentityStore(db,()=>fixtureTime),p=await createPasswordAuth(old);
  const setup=old.bootstrapPasswordAdministrator('demo-o1',{name:'Existing fixture administrator',email:'existing@example.test',department:'sales',team:null});
  await p.redeem('existing@example.test',setup.code,fixturePassword);const token=await p.login('existing@example.test',fixturePassword);
  const before=old.resolveSession(token)!;const hash=String(db.prepare('SELECT password_hash FROM sales_password_credentials').get()!.password_hash);
  old.close();const upgraded=openSalesIdentity(path,()=>fixtureTime);identities.push(upgraded);
  expect(upgraded.resolveSession(token)?.id).toBe(before.id);
  const raw=new DatabaseSync(path);
  try{expect(raw.prepare('PRAGMA user_version').get()?.user_version).toBe(5);
   expect(String(raw.prepare('SELECT password_hash FROM sales_password_credentials').get()!.password_hash)===hash).toBe(true);
   const migration=readFileSync(new URL('../server/sales-crm/auth/migrations/004-tenant-authorization.sql',import.meta.url),'utf8');
   raw.exec(migration);raw.exec(migration);
   const importMigration=readFileSync(new URL('../server/sales-crm/auth/migrations/005-import-workload.sql',import.meta.url),'utf8');
   raw.exec(importMigration);raw.exec(importMigration);
   expect(raw.prepare('SELECT COUNT(*) AS count FROM sales_users').get()?.count).toBe(1);
   expect(raw.prepare('SELECT COUNT(*) AS count FROM sales_memberships').get()?.count).toBe(1);
  }finally{raw.close();}
 });
 it('rejects an existing unbound database before changing its schema',()=>{
  const folder=mkdtempSync(join(tmpdir(),'dizzle-source-boundary-'));folders.push(folder);const path=join(folder,'unbound.sqlite');
  const db=new DatabaseSync(path);db.exec('CREATE TABLE unrelated(value TEXT); PRAGMA user_version=42');db.close();
  expect(()=>openSyntheticFinancialStore(path,{tenantId:fixtureTenant,organizationId:'821729823',connectionReference:'existing-zoho-readonly',kind:'synthetic'})).toThrow('reclassified');
  const after=new DatabaseSync(path,{readOnly:true});try{expect(after.prepare('PRAGMA user_version').get()?.user_version).toBe(42);
   expect(after.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table'").get()?.count).toBe(1);}finally{after.close();}
 });
 it('reopens only the same immutable source descriptor',()=>{
  const folder=mkdtempSync(join(tmpdir(),'dizzle-source-reopen-'));folders.push(folder);const path=join(folder,'source.sqlite');
  const source={tenantId:fixtureTenant,organizationId:'821729823',connectionReference:'existing-zoho-readonly',kind:'synthetic'};
  const first=openSyntheticFinancialStore(path,source);first.db.close();
  const next=openSyntheticFinancialStore(path,source);next.db.close();
  expect(()=>openSyntheticFinancialStore(path,{...source,tenantId:'other-company'})).toThrow('mismatch');
  expect(isTenantAuthorizationEnabled({NODE_ENV:'production',SALES_CRM_ENABLED:'true',SALES_TENANT_AUTHORIZATION_ENABLED:'true'})).toBe(false);
 });
});
