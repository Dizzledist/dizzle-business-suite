import { OperationalImportService } from '../../server/sales-crm/reporting/import-service';
import { demoImportScenario } from '../../server/sales-crm/reporting/import-preview';
import { loadImportPolicy } from '../../server/sales-crm/auth/import-policy';
import { isOperationalImportPanelEnabled } from '../../shared/operational-import';
import { createApi } from '../../server/api';
import { createPasswordAuth } from '../../server/sales-crm/auth/passwords';
import { openSalesIdentity } from '../../server/sales-crm/auth/store';
import { createSyntheticReporting } from '../../server/sales-crm/reporting/demo';
import { isSalesPasswordEnabled } from '../../shared/sales-auth';
import { isSalesCrmEnabled } from '../../shared/sales-crm';
import { localPorts } from '../../shared/local-ports';
import { seedTenantMembers, fixturePolicy } from '../fixtures/tenant-authorization';
import { financialCapabilities } from '../../shared/tenant-authorization';
import { isManagementEngineEnabled } from '../../shared/management-engine';
import { ManagementInvoiceSync } from '../../server/sales-crm/reporting/management-sync';
import { openSyntheticFinancialStore } from '../../server/sales-crm/reporting/authorized-source';
import type { ManagementContext } from '../../server/sales-crm/reporting/management-routes';
import { syntheticEngineResponses,writeEngineCatalog,engineInput } from '../fixtures/management-engine';
import { samplePassword, samplePasswordEmail } from '../fixtures/password-browser';

if (process.env.NODE_ENV !== 'test' || process.env.DIZZLE_E2E_PASSWORD !== 'true' ||
    !isSalesCrmEnabled(process.env) || !isSalesPasswordEnabled(process.env)) {
  throw new Error('The password browser server requires explicit synthetic test mode.');
}
const ports = localPorts(process.env);
const managementEnabled=isManagementEngineEnabled(process.env);
let management:ManagementContext|undefined;
const tenantReview = process.env.SALES_TENANT_AUTHORIZATION_ENABLED === 'true'||managementEnabled;
const identity = openSalesIdentity(':memory:', Date.now, tenantReview ? fixturePolicy : undefined,managementEnabled?financialCapabilities:[]);
const passwords = await createPasswordAuth(identity);
const setup = identity.bootstrapPasswordAdministrator('demo-o1', {
  name: 'Sample Password Admin', email: samplePasswordEmail, department: 'sales', team: null,
});
await passwords.redeem(samplePasswordEmail, setup.code, samplePassword);
if (tenantReview) {
  const admin = await passwords.login(samplePasswordEmail, samplePassword);
  const seeded = await seedTenantMembers(identity, passwords, admin);
  const reviewer = await passwords.login(samplePasswordEmail, samplePassword);
  for (const [name, id] of [['North representative','501'],['South representative','502'],['North manager','503']]) {
    identity.tenant.setMapping(reviewer, {userId: seeded.people.find(p => p.name === name)!.id, salespersonId:id,
      verificationReference:'synthetic-mapping-review',expectedRevision:0});
  }
  identity.tenant.observeSyntheticSalespeople(seeded.source, ['501','502','503','999']);
  if(managementEnabled){
    identity.changeZohoBinding(reviewer,{action:'approve',expectedRevision:0,approvalReference:fixturePolicy.approvalReference});
    const store=openSyntheticFinancialStore(':memory:',seeded.source),data=syntheticEngineResponses();
    writeEngineCatalog(identity,{sessionToken:reviewer},store,data.catalog);
    const clock=()=>Date.parse(engineInput.now);
    await new ManagementInvoiceSync(identity,{sessionToken:reviewer},store,data.source(),clock).run({mode:'scan',maxRecords:100,maxPages:5,maxRequests:100});
    management={store,source:()=>data.source(),now:clock};
  }
}
const reporting = await createSyntheticReporting({ path: ':memory:' });
const imports = isOperationalImportPanelEnabled(process.env) ? new OperationalImportService({
  identity, policy: loadImportPolicy({}), preview: () => demoImportScenario(reporting),
}) : undefined;
const server = createApi(undefined, undefined, reporting, identity, { ports, passwords, management, imports });
server.listen(ports.api, '127.0.0.1');
server.once('close', () => { reporting.db.close(); management?.store.db.close(); identity.close(); });
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => server.close());
