import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join} from 'node:path';
import {openSalesIdentity} from '../../server/sales-crm/auth/store';
import {createPasswordAuth} from '../../server/sales-crm/auth/passwords';
import {openSqliteDatabase} from '../../server/sqlite';
import {samplePassword,samplePasswordEmail} from '../fixtures/password-browser';

if(process.env.NODE_ENV!=='test'||process.env.DIZZLE_E2E_GUARDED!=='true'||
 process.env.SALES_IDENTITY_DATABASE_PATH||process.env.SALES_REPORTING_DATABASE_PATH)
 throw Error('Guarded browser rehearsal requires explicit disposable test mode without external paths.');
const folder=realpathSync(mkdtempSync(join(tmpdir(),'dizzle-guarded-browser-')));
const path=join(folder,'identity.sqlite'),reporting=join(folder,'reporting.sqlite');
const identity=openSalesIdentity(path),passwords=await createPasswordAuth(identity);
const setup=identity.bootstrapPasswordAdministrator('demo-o1',{name:'Sample Password Admin',email:samplePasswordEmail,department:'sales',team:null});
await passwords.redeem(samplePasswordEmail,setup.code,samplePassword);identity.close();
openSqliteDatabase(reporting,[new URL('../../server/sales-crm/reporting/migrations/001-invoice-reporting.sql',import.meta.url)]).close();
Object.assign(process.env,{NODE_ENV:'development',SALES_DATABASE_STARTUP_MODE:'guarded',SALES_IDENTITY_DATABASE_PATH:path,
 SALES_REPORTING_DATABASE_PATH:reporting,SALES_REPORTING_ENABLED:'false',SALES_CRM_ENABLED:'true',
 SALES_CRM_AUTH_ENABLED:'true',SALES_CRM_PASSWORD_ENABLED:'true',ZOHO_ENABLED:'false',SALES_ZOHO_LIVE_IMPORT_ENABLED:'false',
 SALES_OPERATIONAL_IMPORT_PANEL_ENABLED:'false',SALES_TENANT_AUTHORIZATION_ENABLED:'false',SALES_MANAGEMENT_ENGINE_ENABLED:'false',
 SALES_ZOHO_TENANT_ID:'',SALES_ZOHO_APPROVAL_REFERENCE:'',SALES_TENANT_PROVISIONING_APPROVAL_REFERENCE:'',
 SALES_TENANT_PROVISIONING_PLAN_DIGEST:'',SALES_ZOHO_IMPORT_PLAN_PATH:''});
process.on('exit',()=>{
 if(dirname(folder)===realpathSync(tmpdir())&&basename(folder).startsWith('dizzle-guarded-browser-'))
  try{rmSync(folder,{recursive:true,force:true});}catch{/* An abruptly killed Windows test may leave fictional temp files only. */}
});
await import('../../server/index');
