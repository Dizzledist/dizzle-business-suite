import { openSalesIdentity } from '../../server/sales-crm/auth/store';
import { createPasswordAuth } from '../../server/sales-crm/auth/passwords';
import { financialCapabilities, type FinancialCapability, type FinancialSource } from '../../shared/tenant-authorization';
import type { SalesRole } from '../../shared/sales-auth';

export const fixtureTenant='authorization-company';
export const fixturePolicy={tenantId:fixtureTenant,approvalReference:'synthetic-owner-review',connectionReference:'existing-zoho-readonly'};
export const fixturePassword='Fixture only! Cobalt Orchard 72';
export const fixtureTime=Date.parse('2026-11-13T19:00:00Z');

export async function seedTenantMembers(identity:ReturnType<typeof openSalesIdentity>,passwords:Awaited<ReturnType<typeof createPasswordAuth>>,
 adminToken:string,target=fixtureTenant){
 if(process.env.NODE_ENV!=='test')throw Error('Synthetic tenant fixtures require test mode.');
 const admin=identity.resolveSession(adminToken)!;
 const people:{id:string;name:string;email:string;role:SalesRole;team:string|null}[]=[
  {id:admin.id,name:'Fixture administrator',email:admin.email,role:'admin',team:null},
 ];
 for(const [name,role,team] of [['North representative','sales_rep','north'],['South representative','sales_rep','south'],
  ['North manager','sales_manager','north'],['Unmapped representative','sales_rep','north']] as const){
  const email=name.toLowerCase().replaceAll(' ','-')+'@example.test';
  const issued=identity.invitePasswordEmployee(adminToken,{name,email,role,team,department:'sales'});
  await passwords.redeem(email,issued.code,fixturePassword);
  const member=identity.directory(adminToken,true).users.find(u=>u.email===email)!;
  people.push({id:member.id,name,email,role,team});
 }
 const plan=identity.tenant.planProvisioning(adminToken,{name:'Synthetic organization rehearsal',kind:'synthetic',reference:'synthetic-provisioning',
  members:people.map(p=>({userId:p.id,role:p.role,team:p.team,status:'active',emailVerificationReference:'fixture-independent-email-review'}))});
 identity.tenant.applyProvisioning(adminToken,plan,{digest:plan.digest,reference:fixturePolicy.approvalReference});
 const source:FinancialSource={tenantId:target,organizationId:'821729823',connectionReference:fixturePolicy.connectionReference,kind:'synthetic'};
 return {people,source};
}
export async function tenantAuthorizationFixture(options:{path?:string;home?:string;capabilities?:readonly FinancialCapability[];now?:()=>number}={}){
 const now=options.now??(()=>fixtureTime);
 const identity=openSalesIdentity(options.path??':memory:',now,fixturePolicy,options.capabilities??financialCapabilities);
 const passwords=await createPasswordAuth(identity);
 const setup=identity.bootstrapPasswordAdministrator(options.home??fixtureTenant,{
  name:'Fixture administrator',email:'tenant-admin@example.test',department:'sales',team:null,
 });
 await passwords.redeem('tenant-admin@example.test',setup.code,fixturePassword);
 let admin=await passwords.login('tenant-admin@example.test',fixturePassword);
 const {people,source}=await seedTenantMembers(identity,passwords,admin);
 admin=await passwords.login('tenant-admin@example.test',fixturePassword);
 const tokens=new Map<string,string>([['admin',admin]]);
 for(const p of people.slice(1))tokens.set(p.name,await passwords.login(p.email,fixturePassword));
 for(const [name,salespersonId] of [['North representative','501'],['South representative','502'],['North manager','503']] as const){
  identity.tenant.setMapping(admin,{userId:people.find(p=>p.name===name)!.id,salespersonId,verificationReference:'synthetic-mapping-review',expectedRevision:0});
 }
 identity.tenant.observeSyntheticSalespeople(source,['501','502','503','999']);
 function approve(expectedRevision=0){return identity.changeZohoBinding(admin,{action:'approve',expectedRevision,approvalReference:fixturePolicy.approvalReference});}
 return {identity,passwords,admin,people,source,tokens,approve,now};
}
