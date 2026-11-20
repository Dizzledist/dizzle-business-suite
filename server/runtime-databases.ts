import {isAbsolute,resolve} from 'node:path';
import {loadLiveCrmPolicy,type LiveCrmPolicy} from './sales-crm/auth/live-crm';
import {loadControlledImport} from './sales-crm/auth/controlled-import';
import {requireStandaloneDatabase,sameDatabaseFile} from './database-files';
export interface RuntimeDatabases {
 mode:'automatic'|'guarded'|'controlled';identityPath:string;reportingPath:string;reportingEnabled:boolean;
 controlledImport?:{maxTotalChunks:number;initialOnly:boolean};liveCrmPolicy?:LiveCrmPolicy;
}
export function runtimeDatabases(env:Record<string,string|undefined>,cwd=process.cwd()):RuntimeDatabases{
 const mode=env.SALES_DATABASE_STARTUP_MODE??'automatic';
 if(!['automatic','guarded','controlled'].includes(mode))throw Error('Invalid database startup mode.');
 if(env.SALES_REPORTING_ENABLED!==undefined&&!['true','false'].includes(env.SALES_REPORTING_ENABLED))throw Error('Invalid reporting flag.');
 if(mode==='automatic'&&(env.SALES_IDENTITY_DATABASE_PATH||env.SALES_REPORTING_DATABASE_PATH))
  throw Error('Explicit database paths require guarded startup.');
 const reportingEnabled=env.SALES_REPORTING_ENABLED!=='false';
 if(env.SALES_CRM_DEMO_MODE==='true'&&(mode!=='controlled'||reportingEnabled||
  ['ZOHO_ENABLED','SALES_ZOHO_LIVE_IMPORT_ENABLED','SALES_OPERATIONAL_IMPORT_PANEL_ENABLED','SALES_TENANT_AUTHORIZATION_ENABLED'].some(key=>env[key]==='true')))
  throw Error('Demo CRM requires controlled account mode with all live capabilities off.');
 const identityPath=env.SALES_IDENTITY_DATABASE_PATH??resolve(cwd,'.sales-auth-private','identity.sqlite');
 const reportingPath=env.SALES_REPORTING_DATABASE_PATH??resolve(cwd,'.sales-reporting-demo','invoices.sqlite');
 if(env.SALES_COMPANY_SETUP_ENABLED==='true'&&mode!=='controlled')throw Error('Company setup requires controlled startup.');
 const controlledImport=mode==='controlled'?loadControlledImport(env):undefined;
 const liveCrmPolicy=loadLiveCrmPolicy(env);
 if(mode==='controlled'&&(reportingEnabled||env.SALES_TENANT_AUTHORIZATION_ENABLED==='true'))
  throw Error('Controlled startup cannot enable financial reporting or tenant management.');
 if(mode!=='automatic'){
  if(!env.SALES_IDENTITY_DATABASE_PATH||!isAbsolute(identityPath)||reportingEnabled&&(!env.SALES_REPORTING_DATABASE_PATH||!isAbsolute(reportingPath)))
   throw Error('Guarded startup requires explicit absolute paths for enabled databases.');
  if(!controlledImport&&(env.ZOHO_ENABLED==='true'||env.SALES_ZOHO_LIVE_IMPORT_ENABLED==='true'||
   env.SALES_TENANT_AUTHORIZATION_ENABLED==='true'||env.SALES_OPERATIONAL_IMPORT_PANEL_ENABLED==='true'||
   ['SALES_ZOHO_TENANT_ID','SALES_ZOHO_APPROVAL_REFERENCE','SALES_TENANT_PROVISIONING_APPROVAL_REFERENCE','SALES_TENANT_PROVISIONING_PLAN_DIGEST'].some(key=>!!env[key])))
   throw Error('Guarded account cutover cannot enable provider, tenant or import operations.');
 }
 return {mode:mode as RuntimeDatabases['mode'],identityPath:resolve(identityPath),reportingPath:resolve(reportingPath),reportingEnabled,...(controlledImport?{controlledImport}:{}),...(liveCrmPolicy?{liveCrmPolicy}:{})};
}
export function validateGuardedRuntime(plan:RuntimeDatabases){
 if(plan.mode==='automatic')return;
 requireStandaloneDatabase(plan.identityPath,[5]);
 if(plan.reportingEnabled){
  if(sameDatabaseFile(plan.identityPath,plan.reportingPath))throw Error('Identity and reporting storage must differ.');
  requireStandaloneDatabase(plan.reportingPath,[7]);
 }
}
