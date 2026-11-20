import {liveCrmFixture} from '../fixtures/live-crm';
import {openDemoCrm} from '../../server/sales-crm/crm-demo';
import {createApi} from '../../server/api';
import {localPorts} from '../../shared/local-ports';
if(process.env.NODE_ENV!=='test'||process.env.DIZZLE_E2E_LIVE_CRM!=='true'||process.env.SALES_IDENTITY_DATABASE_PATH||process.env.SALES_LIVE_CRM_APPROVAL_PATH||process.env.ZOHO_ENABLED==='true')
 throw Error('Live workspace browser tests require fictional data only.');
Object.assign(process.env,{SALES_CRM_ENABLED:'true',SALES_CRM_AUTH_ENABLED:'true',SALES_CRM_PASSWORD_ENABLED:'true'});
const f=await liveCrmFixture({now:Date.now()}),demo=await openDemoCrm(f.identity,f.f.folder);
const server=createApi(undefined,undefined,undefined,f.identity,{passwords:f.passwords,ports:localPorts(process.env),reportingDisabled:true,demoCrm:demo,liveCrm:f.live});
server.listen(localPorts(process.env).api,'127.0.0.1');
server.once('close',()=>{demo.db.close();f.close();});
for(const signal of ['SIGINT','SIGTERM'] as const)process.on(signal,()=>server.close());
