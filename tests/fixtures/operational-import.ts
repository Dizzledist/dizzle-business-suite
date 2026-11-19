import {mkdtempSync,realpathSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openSalesIdentity} from '../../server/sales-crm/auth/store';
import {createPasswordAuth} from '../../server/sales-crm/auth/passwords';
import {fixturePassword,fixtureTenant,fixturePolicy} from './tenant-authorization';
import {engineInput,syntheticEngineResponses} from './management-engine';
import {oauthFixtureEnv} from './zoho-oauth';
import {loadZohoConfig,zohoScopes} from '../../server/sales-crm/zoho/config';
import {createZohoConnection} from '../../server/sales-crm/zoho/connection';
import {importPlanSchema,importPlanDigest,loadImportPolicy,type OperationalImportPlan} from '../../server/sales-crm/auth/import-policy';
import {OperationalImportService} from '../../server/sales-crm/reporting/import-service';
import {mirrorInvoice,operationalInvoiceDetail} from '../../server/sales-crm/zoho/invoice';
import type {SalesRole} from '../../shared/sales-auth';
import type {ImportPreviewScenario} from '../../server/sales-crm/reporting/import-preview';

export async function importFixture(options:{now?:number;enabled?:boolean;limits?:Partial<OperationalImportPlan['limits']>;plan?:Partial<OperationalImportPlan>}={}){
 if(process.env.NODE_ENV!=='test')throw Error('Import fixtures require explicit test mode.');
 const folder=realpathSync(mkdtempSync(join(tmpdir(),'dizzle-import-fixture-'))),path=join(folder,'reporting.sqlite'),identityPath=join(folder,'identity.sqlite');
 let at=options.now??Date.parse(engineInput.now);
 const initialPolicy={...fixturePolicy,provisioningApprovalReference:'synthetic-real-provisioning'};
 let identity=openSalesIdentity(identityPath,()=>at,initialPolicy),passwords=await createPasswordAuth(identity);
 const setup=identity.bootstrapPasswordAdministrator('demo-o1',{name:'Synthetic import administrator',email:'import-admin@example.test',department:'sales',team:null});
 await passwords.redeem('import-admin@example.test',setup.code,fixturePassword);
 let admin=await passwords.login('import-admin@example.test',fixturePassword);
 const people:{id:string;email:string;name:string;role:SalesRole;team:string|null}[]=[{id:identity.resolveSession(admin,false)!.id,email:'import-admin@example.test',name:'Synthetic import administrator',role:'admin' as const,team:null as string|null}];
 for(const [name,role,team] of [['North representative','sales_rep','north'],['South representative','sales_rep','south'],['North manager','sales_manager','north']] as const){
  const email=name.toLowerCase().replaceAll(' ','-')+'@example.test',issued=identity.invitePasswordEmployee(admin,{name,email,role,team,department:'sales'});
  await passwords.redeem(email,issued.code,fixturePassword);
  const user=identity.directory(admin,true).users.find(u=>u.email===email)!;people.push({id:user.id,email,name,role,team});
 }
 const provisioning=identity.tenant.planProvisioning(admin,{name:'Synthetic live-shaped import company',kind:'live',reference:'synthetic-provisioning',
  members:people.map(p=>({userId:p.id,role:p.role,team:p.team,status:'active',emailVerificationReference:'independent-synthetic-email'}))});
 identity.close();identity=openSalesIdentity(identityPath,()=>at,{...initialPolicy,provisioningPlanDigest:provisioning.digest});
 passwords=await createPasswordAuth(identity);
 identity.tenant.applyProvisioning(admin,provisioning,{digest:provisioning.digest,reference:initialPolicy.provisioningApprovalReference});
 admin=await passwords.login('import-admin@example.test',fixturePassword);
 const tokens=new Map<string,string>([['admin',admin]]);
 for(const p of people.slice(1))tokens.set(p.name,await passwords.login(p.email,fixturePassword));
 for(const [name,id] of [['North representative','501'],['South representative','502'],['North manager','503']] as const)
  identity.tenant.setMapping(admin,{userId:people.find(p=>p.name===name)!.id,salespersonId:id,verificationReference:'synthetic-stable-id-review',expectedRevision:0});
 identity.changeZohoBinding(admin,{action:'approve',expectedRevision:0,approvalReference:fixturePolicy.approvalReference});
 const plan=importPlanSchema.parse({version:1,tenantId:fixtureTenant,organizationId:'821729823',connectionReference:'existing-zoho-readonly',
  bindingRevision:1,operatorId:people[0].id,from:'2026-10-01',through:'2026-11-16',storageRoot:folder,storagePath:path,
  storageApprovalReference:'synthetic-private-storage',approvalReference:'separate-synthetic-import-approval',
  createdAt:at-1000,expiresAt:at+3600000,allowRescan:true,expectedEligibleInvoices:24,populationEvidenceReference:'pinned-synthetic-count',
  ...options.plan,limits:{maxInventoryRequests:500,maxAccountsRefreshes:10,maxInvoices:1000,recordsPerChunk:100,pagesPerChunk:5,requestsPerChunk:200,transportRetries:0,...options.limits}});
 const policy=loadImportPolicy({SALES_ZOHO_LIVE_IMPORT_ENABLED:options.enabled===false?'false':'true',
  SALES_ZOHO_IMPORT_APPROVED_DIGEST:importPlanDigest(plan),SALES_ZOHO_IMPORT_APPROVAL_REFERENCE:plan.approvalReference});
 const data=syntheticEngineResponses(),calls:Request[]=[];
 let loads=0,saves=0,rotated=false,force401=false,wrongOrg=false;
 const config=loadZohoConfig(oauthFixtureEnv)!;
 const connection=createZohoConnection(config,{now:()=>at,store:{async load(){loads++;return 'synthetic-existing-refresh';},async save(){saves++;}},
  transport:async(input,init)=>{
   const req=new Request(input,init),url=new URL(req.url);calls.push(req);
   if(url.hostname==='accounts.zoho.com'){
    if(req.method!=='POST'||url.pathname!=='/oauth/v2/token')throw Error('Unexpected fixture Accounts operation.');
    return Response.json({access_token:'synthetic-access',expires_in:3600,api_domain:'https://www.zohoapis.com',scope:zohoScopes.join(','),
     ...(rotated?{refresh_token:'synthetic-unapproved-replacement'}:{})});
   }
   if(req.method!=='GET')throw Error('Inventory writes are forbidden.');
   if(force401){force401=false;return new Response(null,{status:401});}
   if(url.pathname.endsWith('/organizations'))return Response.json({code:0,organizations:[{organization_id:wrongOrg?'999':'821729823',name:'Synthetic Inventory company',is_org_active:true}]});
   return data.transport(input,init);
  },wait:async()=>{}});
 const scenario=():ImportPreviewScenario=>{
  const current=structuredClone(data.catalog);
  const invoices=[...data.invoices.values()].map(raw=>mirrorInvoice(fixtureTenant,operationalInvoiceDetail.parse({invoice:raw}).invoice));
  return {source:'synthetic',tenantId:fixtureTenant,organizationId:'821729823',invoices,existing:new Map(),
   checkpoint:{nextPage:1,remaining:0,initialDone:false},catalog:currency=>({
    currency,byItem:new Map(current.items.filter(p=>p.currency===currency).map(p=>[p.item_id,p.cost])),
    bySku:new Map(current.products.filter(p=>p.currency===currency).map(p=>[p.sku,p.cost])),
    byLine:new Map(current.lines.filter(p=>p.currency===currency).map(p=>[p.reference,p.cost])),
    byName:new Map(current.names.filter(p=>p.currency===currency).map(p=>[p.match_key,p.cost])),
    skuByItemId:new Map([...current.items.map(p=>[p.item_id,p.sku] as const),...Object.entries(current.itemLookups)]),
   })};
 };
 const service=new OperationalImportService({identity,policy,plan,connection,preview:scenario,now:()=>at});
 const run=(mode:'continue'|'rescan'|'retry-failed'='continue',credentials:unknown={sessionToken:admin})=>service.execute(credentials,{planId:importPlanDigest(plan),mode});
 function read<T>(work:(db:DatabaseSync)=>T){const db=new DatabaseSync(path,{readOnly:true});try{return work(db);}finally{db.close();}}
 return {folder,path,identityPath,identity,passwords,people,tokens,admin,plan,policy,connection,service,data,calls,scenario,run,read,now:()=>at,
  moveClock:(ms:number)=>{at+=ms;},rotate:()=>{rotated=true;},expireAccess:()=>{force401=true;},wrongOrganization:()=>{wrongOrg=true;},
  get tokenLoads(){return loads;},get tokenSaves(){return saves;},
  close(){service.close();identity.close();
   if(dirname(folder)!==realpathSync(tmpdir())||!basename(folder).startsWith('dizzle-import-fixture-'))throw Error('Unsafe fixture cleanup.');
   if(existsSync(folder))rmSync(folder,{recursive:true,force:true});
  }};
}
