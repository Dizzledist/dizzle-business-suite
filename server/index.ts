import { createApi } from './api';
import { loadZohoConfig } from './sales-crm/zoho/config';
import { createZohoConnection } from './sales-crm/zoho/connection';
import type { ZohoManagement } from './sales-crm/zoho/routes';
import { isSalesCrmEnabled } from '../shared/sales-crm';
import type { SyntheticReporting } from './sales-crm/reporting/demo';
import { isSalesAuthEnabled, isSalesPasswordEnabled } from '../shared/sales-auth';
import { localPorts } from '../shared/local-ports';
import type { PasswordAuth } from './sales-crm/auth/passwords';
import type { SalesIdentityStore } from './sales-crm/auth/store';
import {isOperationalImportPanelEnabled} from '../shared/operational-import';
import {loadImportPolicy} from './sales-crm/auth/import-policy';
import {OperationalImportService,loadOptionalImportPlan} from './sales-crm/reporting/import-service';
import {demoImportScenario} from './sales-crm/reporting/import-preview';
import {loadCompanySetup} from './sales-crm/auth/company-setup';
import {runtimeDatabases,validateGuardedRuntime} from './runtime-databases';

if (process.env.NODE_ENV === 'production') throw new Error('Local fixture API cannot run in production mode.');
process.env.NODE_ENV ??= 'development';
const ports = localPorts(process.env);
const databases=runtimeDatabases(process.env);
if(databases.mode!=='automatic'&&isSalesCrmEnabled(process.env)){
 if(!isSalesPasswordEnabled(process.env))throw Error('Guarded cutover requires existing password authentication.');
 validateGuardedRuntime(databases);
}
let zoho: ZohoManagement | undefined;
try {
  const config = loadZohoConfig(process.env);
  if (config) zoho = { config, connection: createZohoConnection(config) };
} catch {
  console.warn('Zoho integration disabled. Check the local Zoho configuration.');
}
let reporting: SyntheticReporting | undefined;
if (isSalesCrmEnabled(process.env)&&databases.reportingEnabled) {
  try {
    const { createSyntheticReporting } = await import('./sales-crm/reporting/demo');
    reporting = await createSyntheticReporting({
      path: databases.mode!=='automatic'?databases.reportingPath:process.env.NODE_ENV === 'test' ? ':memory:' : undefined,
      mode:databases.mode!=='automatic'?'existing':'demo',
      timeZone: process.env.SALES_REPORTING_TIME_ZONE,
      coverageStart: process.env.INITIAL_SALES_RECOGNITION_DATE,
    });
  } catch (error) {
    if(databases.mode!=='automatic')throw error;
    console.warn('Synthetic Sales CRM reporting is unavailable. Check the reporting timezone and local database.');
  }
}
let salesIdentity: SalesIdentityStore | undefined;
if (isSalesCrmEnabled(process.env) && isSalesAuthEnabled(process.env)) {
  try {
    const { openSalesIdentity } = await import('./sales-crm/auth/store');
    const { loadZohoBindingPolicy } = await import('./sales-crm/auth/zoho-binding');
    let bindingPolicy;
    try { bindingPolicy = databases.liveCrmPolicy?{tenantId:databases.liveCrmPolicy.plan.source.tenantId,approvalReference:databases.liveCrmPolicy.plan.bindingReference,connectionReference:databases.liveCrmPolicy.plan.source.connectionReference}:loadZohoBindingPolicy(process.env); }
    catch { console.warn('Zoho tenant binding disabled. Review its server configuration.'); }
    salesIdentity = openSalesIdentity(databases.mode!=='automatic'?databases.identityPath:process.env.NODE_ENV === 'test' ? ':memory:' : undefined, Date.now, bindingPolicy,[],databases.mode!=='automatic'?{mode:'current',liveCrmPolicy:databases.liveCrmPolicy}:{});
  } catch (error) {
    if(databases.mode!=='automatic')throw error;
    console.warn('Company sign-in is unavailable. Check the local identity database.');
  }
}
let passwords: PasswordAuth | undefined;
if (salesIdentity && isSalesPasswordEnabled(process.env)) {
  try {
    const { createPasswordAuth } = await import('./sales-crm/auth/passwords');
    passwords = await createPasswordAuth(salesIdentity);
  } catch {
    console.warn('Password sign-in is unavailable. Check the local authentication runtime.');
  }
}
let imports:OperationalImportService|undefined;
if(salesIdentity&&passwords&&isOperationalImportPanelEnabled(process.env)){
 let policy,plan,configurationError=false;
 try{policy=loadImportPolicy(process.env);plan=loadOptionalImportPlan(process.env);}catch{configurationError=true;policy=loadImportPolicy({});}
 imports=new OperationalImportService({identity:salesIdentity,policy,plan,connection:zoho?.connection,
  preview:reporting?()=>demoImportScenario(reporting!):undefined,configurationError,executionControl:databases.controlledImport});
}
let demoCrm:import('./sales-crm/crm-demo').DemoCrm|undefined;
if(process.env.SALES_CRM_DEMO_MODE==='true'){
 if(!salesIdentity||!passwords||databases.mode!=='controlled'||databases.reportingEnabled||zoho||imports)
  throw Error('Demo CRM requires existing password identity, controlled account mode and no provider/import capability.');
 const {openDemoCrm}=await import('./sales-crm/crm-demo');demoCrm=await openDemoCrm(salesIdentity,process.env.SALES_CRM_DEMO_ROOT??process.cwd());
}
let liveCrm:import('./sales-crm/crm-live').LiveCrm|undefined;
if(databases.liveCrmPolicy){
 if(!salesIdentity||!passwords||!demoCrm)throw Error('Existing authenticated CRM required for approved live workspace.');
 const {openLiveCrm}=await import('./sales-crm/crm-live');liveCrm=openLiveCrm(salesIdentity,databases.liveCrmPolicy);
}
const companySetup=salesIdentity&&passwords?loadCompanySetup(process.env,databases.identityPath,salesIdentity):undefined;
// Controlled import exposes the connection only through its budgeted source; OAuth/sample management stays on the existing separate backend.
const server = createApi(undefined, databases.controlledImport?undefined:zoho, reporting, salesIdentity, { passwords, ports, imports,reportingDisabled:!databases.reportingEnabled,companySetup,demoCrm,liveCrm });
server.once('close', () => {
  imports?.close();
  demoCrm?.db.close();
  liveCrm?.close();
  reporting?.db.close();
  salesIdentity?.close();
});
server.listen(ports.api, '127.0.0.1', () => console.log('Dizzle fixture API: http://127.0.0.1:' + ports.api));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.close(() => process.exit(0)));
