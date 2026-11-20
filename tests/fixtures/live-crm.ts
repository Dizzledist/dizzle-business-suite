import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {importFixture} from './operational-import';
import {fixturePolicy} from './tenant-authorization';
import {openSalesIdentity} from '../../server/sales-crm/auth/store';
import {createPasswordAuth} from '../../server/sales-crm/auth/passwords';
import {loadLiveCrmPolicy,liveCrmPlanSchema,liveCrmPlanDigest,type LiveCrmPlan} from '../../server/sales-crm/auth/live-crm';
import {openLiveCrm,contactCohortDigest} from '../../server/sales-crm/crm-live';
import {createZohoConnection} from '../../server/sales-crm/zoho/connection';
import {loadZohoConfig,zohoScopes} from '../../server/sales-crm/zoho/config';
import {oauthFixtureEnv} from './zoho-oauth';
export async function liveCrmFixture(options:{plan?:Partial<LiveCrmPlan>;now?:number;contactRequests?:number;multipleCustomers?:boolean}={}){
 if(process.env.NODE_ENV!=='test')throw Error('Fictional live-shaped fixtures only.');
 const f=await importFixture({now:options.now,plan:{allowRescan:false,expectedEligibleInvoices:null,populationEvidenceReference:null}});
 if(options.multipleCustomers){let i=0;for(const row of f.data.invoices.values()){row.customer_id=String(700001+i++%2);row.customer_name='Fictional customer '+row.customer_id;}}
 await f.run();f.service.close();
 const source={tenantId:f.plan.tenantId,organizationId:f.plan.organizationId,connectionReference:f.plan.connectionReference,kind:'live' as const};
 const ids=f.read(db=>db.prepare("SELECT DISTINCT json_extract(snapshot,'$.customerId') AS id FROM reporting_operational_invoices WHERE active=1 AND snapshot IS NOT NULL").all()).map(r=>String(r.id)).sort();
 const sha=(path:string)=>createHash('sha256').update(readFileSync(path)).digest('hex'),save=(path:string,value:unknown)=>writeFileSync(path,JSON.stringify(value));
 const paths={cohort:join(f.folder,'cohort.json'),validation:join(f.folder,'validation.json'),backup:join(f.folder,'backup.sqlite'),manifest:join(f.folder,'manifest.json'),readiness:join(f.folder,'readiness.json'),approval:join(f.folder,'E.json')};
 copyFileSync(f.path,paths.backup);save(paths.cohort,ids);save(paths.validation,{fictional:true,findings:0});
 const priorDigest='a'.repeat(64),proof={version:1,planDigest:priorDigest,source,operatorId:f.people[0].id,bindingRevision:1,storagePath:f.path,through:f.plan.through,
 validationPath:paths.validation,validationSha256:sha(paths.validation),backupManifestPath:paths.manifest,sourceScanStatus:'complete',queue:0,comparisonFindings:0,duplicates:0,
 snapshotCount:24,customerCount:ids.length,customerIdSetDigest:contactCohortDigest(ids),lastSuccessfulSync:new Date(f.now()).toISOString(),coverage:'incomplete',storageApprovalReference:f.plan.storageApprovalReference};
 save(paths.manifest,{verified:true,planDigest:priorDigest,source:f.path,backup:paths.backup,backupSha256:sha(paths.backup)});save(paths.readiness,proof);
 const plan=liveCrmPlanSchema.parse({version:1,source,bindingRevision:1,bindingReference:fixturePolicy.approvalReference,operatorId:f.people[0].id,companyName:'Fictional test company',
 from:'2026-10-01',through:f.plan.through,timeZone:'America/Los_Angeles',storagePath:f.path,storageApprovalReference:f.plan.storageApprovalReference,readinessPath:paths.readiness,
 approvalReference:'fictional-live-display-approval',createdAt:f.now()-1000,expiresAt:f.now()+3600000,capabilities:['dashboard','invoices','detail','products','search'],
 roles:['admin','sales_manager','sales_rep'],acknowledgeUnverifiedCoverage:true,localCrmWrites:true,
 contacts:{maximumRecords:ids.length,maximumRequests:options.contactRequests??ids.length*2,maximumRefreshes:2,transportRetries:1,cohortDigest:contactCohortDigest(ids),cohortPath:paths.cohort},...options.plan});
 const envelope={version:1,checkpoint:'E',approved:true,plan,planDigest:liveCrmPlanDigest(plan),approvedAt:f.now()-500};save(paths.approval,envelope);
 const env={SALES_DATABASE_STARTUP_MODE:'controlled',SALES_REPORTING_ENABLED:'false',SALES_CRM_DEMO_MODE:'true',SALES_LIVE_CRM_APPROVAL_PATH:paths.approval};
 const policy=loadLiveCrmPolicy(env,f.now())!,identity=openSalesIdentity(f.identityPath,f.now,fixturePolicy,[],{mode:'current',liveCrmPolicy:policy}),passwords=await createPasswordAuth(identity);
 const requests:Request[]=[];let reject=false,failures=0,beforeRead:(()=>Promise<void>)|undefined;
 const connection=createZohoConnection(loadZohoConfig(oauthFixtureEnv)!,{now:f.now,store:{async load(){return 'fictional-refresh';},async save(){throw Error('Unexpected grant replacement');}},
 transport:async(input,init)=>{
  const req=new Request(input,init),url=new URL(req.url);requests.push(req);
  if(url.hostname==='accounts.zoho.com')return Response.json({access_token:'fictional-access',expires_in:3600,api_domain:'https://www.zohoapis.com',scope:zohoScopes.join(',')});
  await beforeRead?.();if(reject)return new Response(null,{status:429});if(failures-->0)return new Response(null,{status:503});
  const id=url.pathname.split('/').at(-1)!;
  if(req.method!=='GET'||!url.pathname.includes('/contacts/')||url.searchParams.get('organization_id')!=='821729823'||!ids.includes(id))throw Error('Unexpected fictional provider path');
  return Response.json({code:0,contact:{contact_id:id,contact_name:'Fictional profile '+id,company_name:'Fictional customer '+id,contact_type:'customer',status:'active',
   primary_contact_id:'9001',contact_persons:[{contact_person_id:'9001',first_name:'Example',last_name:'Buyer',is_primary_contact:true,email:'buyer@example.test',phone:'202-555-0111'}],
   billing_address:{address:'100 Fictional Street',city:'Example City',state:'CA',zip:'90000',country:'US'}}});
 },wait:async()=>{}});
 const live=openLiveCrm(identity,policy,{now:f.now,connection:()=>connection});
 const actor=(token=f.admin)=>({...identity.resolveSession(token,false)!,crmSession:token});
 return {f,identity,passwords,live,policy,plan,envelope,proof,paths,env,ids,requests,connection,actor,save,
 setRateLimit:()=>{reject=true;},failOnce:()=>{failures=1;},beforeRead:(fn:()=>Promise<void>)=>{beforeRead=fn;},
 close(){live.close();identity.close();f.close();}};
}
