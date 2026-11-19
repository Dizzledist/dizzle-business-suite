import {mkdtempSync,realpathSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';
import {openSalesIdentity} from '../../server/sales-crm/auth/store';
import {createPasswordAuth} from '../../server/sales-crm/auth/passwords';
import {openSqliteDatabase} from '../../server/sqlite';
import {samplePassword,samplePasswordEmail} from '../fixtures/password-browser';
if(process.env.NODE_ENV!=='test'||process.env.DIZZLE_E2E_COMPANY!=='true'||
 process.env.SALES_IDENTITY_DATABASE_PATH||process.env.SALES_REPORTING_DATABASE_PATH||
 process.env.SALES_COMPANY_EMAIL_EVIDENCE_PATH||process.env.SALES_COMPANY_APPROVAL_PATH)
 throw Error('Company browser fixture requires explicit test mode without external paths.');
const folder=realpathSync(mkdtempSync(join(tmpdir(),'dizzle-company-browser-')));
const path=join(folder,'identity.sqlite'),reporting=join(folder,'reporting.sqlite');
const identity=openSalesIdentity(path),passwords=await createPasswordAuth(identity);
const setup=identity.bootstrapPasswordAdministrator('demo-o1',{name:'Sample Password Admin',email:samplePasswordEmail,department:'sales',team:null});
await passwords.redeem(samplePasswordEmail,setup.code,samplePassword);
const token=await passwords.login(samplePasswordEmail,samplePassword),actor=identity.resolveSession(token,false)!;
identity.close();
openSqliteDatabase(reporting,[new URL('../../server/sales-crm/reporting/migrations/001-invoice-reporting.sql',import.meta.url)]).close();
const evidence=join(folder,'email.json'),approval=join(folder,'approval.json');
writeFileSync(evidence,JSON.stringify({userId:actor.id,email:samplePasswordEmail,reference:'synthetic-company-email',
 homeOrganization:'demo-o1',verifiedAt:new Date().toISOString(),method:'Fictional browser verification'}));
writeFileSync(approval,JSON.stringify({version:1,checkpoint:'B',approved:true,operatorId:actor.id,
 tenantId:'dizzle-distribution',name:'Dizzle Distribution',organizationId:'821729823',companyEmailReference:'synthetic-company-email',
 provisioningReference:'synthetic-browser-provision-approval',bindingReference:'synthetic-browser-binding-approval',
 approvedAt:Date.now()-1000,expiresAt:Date.now()+3600000,addExistingAdministrator:true,preserveHome:true,
 bindExistingConnection:true,enableFinancialAccess:false}));
Object.assign(process.env,{NODE_ENV:'development',SALES_DATABASE_STARTUP_MODE:'controlled',
 SALES_IDENTITY_DATABASE_PATH:path,SALES_REPORTING_DATABASE_PATH:reporting,SALES_REPORTING_ENABLED:'false',
 SALES_CRM_ENABLED:'true',SALES_CRM_AUTH_ENABLED:'true',SALES_CRM_PASSWORD_ENABLED:'true',ZOHO_ENABLED:'false',
 SALES_COMPANY_SETUP_ENABLED:'true',SALES_COMPANY_EMAIL_EVIDENCE_PATH:evidence,SALES_COMPANY_APPROVAL_PATH:approval,
 SALES_ZOHO_LIVE_IMPORT_ENABLED:'false',SALES_OPERATIONAL_IMPORT_PANEL_ENABLED:'false',SALES_TENANT_AUTHORIZATION_ENABLED:'false',
 SALES_MANAGEMENT_ENGINE_ENABLED:'false',SALES_HISTORICAL_EVIDENCE_ENABLED:'false',SALES_ZOHO_TENANT_ID:'',
 SALES_ZOHO_APPROVAL_REFERENCE:'',SALES_TENANT_PROVISIONING_APPROVAL_REFERENCE:'',SALES_TENANT_PROVISIONING_PLAN_DIGEST:'',
 SALES_ZOHO_IMPORT_PLAN_PATH:''});
process.on('exit',()=>{if(dirname(folder)===realpathSync(tmpdir())&&basename(folder).startsWith('dizzle-company-browser-'))
 try{rmSync(folder,{recursive:true,force:true,maxRetries:3});}catch{/* Fictional fixtures only if Windows forced termination interrupts cleanup. */}});
await import('../../server/index');
