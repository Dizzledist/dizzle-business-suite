import {importFixture} from '../fixtures/operational-import';
import {OperationalImportService} from '../../server/sales-crm/reporting/import-service';
import {createApi} from '../../server/api';
import {localPorts} from '../../shared/local-ports';
if(process.env.NODE_ENV!=='test'||process.env.DIZZLE_E2E_CONTROLLED_IMPORT!=='true'||
 process.env.ZOHO_ENABLED==='true'||process.env.SALES_IDENTITY_DATABASE_PATH||process.env.SALES_ZOHO_IMPORT_PLAN_PATH||
 process.env.SALES_CONTROLLED_IMPORT_APPROVAL_PATH)throw Error('Controlled import browser fixture requires mock-only test configuration.');
Object.assign(process.env,{SALES_CRM_ENABLED:'true',SALES_CRM_AUTH_ENABLED:'true',SALES_CRM_PASSWORD_ENABLED:'true',
 SALES_OPERATIONAL_IMPORT_PANEL_ENABLED:'true',SALES_MANAGEMENT_ENGINE_ENABLED:'false'});
const expanded=process.env.DIZZLE_E2E_EXPANDED_IMPORT==='true';
const f=await importFixture({now:Date.now(),limits:expanded?{maxInventoryRequests:1000,maxAccountsRefreshes:10,maxInvoices:500,recordsPerChunk:2,pagesPerChunk:1,requestsPerChunk:100,chunksPerExecution:3,transportRetries:1}:{maxInventoryRequests:40,maxAccountsRefreshes:2,maxInvoices:10,recordsPerChunk:10,
 pagesPerChunk:1,requestsPerChunk:40,chunksPerExecution:1,transportRetries:0},
 plan:{through:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),allowRescan:false,expectedEligibleInvoices:null,populationEvidenceReference:null}});
const imports=new OperationalImportService({identity:f.identity,plan:f.plan,policy:f.policy,connection:f.connection,now:f.now,
 executionControl:{maxTotalChunks:expanded?3:1,initialOnly:!expanded}});
const ports=localPorts(process.env),server=createApi(undefined,undefined,undefined,f.identity,{passwords:f.passwords,ports,imports,reportingDisabled:true});
server.listen(ports.api,'127.0.0.1');
server.once('close',()=>{imports.close();f.close();});
for(const signal of ['SIGTERM','SIGINT'] as const)process.on(signal,()=>server.close());
