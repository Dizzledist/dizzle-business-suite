import {requestSales} from './access';
import {useEffect,useState} from 'react';
import type {SalesSessionView} from '../../shared/sales-auth';
import {companySetupApi,type CompanySetupView} from '../../shared/company-setup';
export function CompanySetup({session,live=false}:{session:SalesSessionView;live?:boolean}){
 const [data,setData]=useState<CompanySetupView|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function load(){
  const result=await requestSales(companySetupApi);
  if(!result.ok)throw Error('Company access information is unavailable.');setData(await result.json());
 }
 useEffect(()=>{void load().catch(e=>setError(e.message));},[]);
 async function post(path:string,body:unknown){
  const response=await requestSales(companySetupApi+path,{method:'POST',
   headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:JSON.stringify(body)});
  const result=await response.json();if(!response.ok)throw Error(result.error??'Company action could not complete.');return result;
 }
 async function run(action:()=>Promise<void>){setBusy(true);setError('');try{await action();}catch(e){setError(e instanceof Error?e.message:'Company action failed.');}finally{setBusy(false);}}
 return <section className="panel sales-crm-card" aria-label="Company access">
  <h2>Dizzle Distribution</h2>
  <p>Zoho Inventory organization 821729823 · Read-only access.</p>
  <p>{live?'Approved Operational Sales snapshots are available in the company workspace. Invoice imports remain disabled.':'Live invoice import and financial reports remain disabled.'}</p>
  {error&&<p role="alert">{error}</p>}
  {!data&&!error&&<p role="status">Loading company access…</p>}
  {data&&<>
   <p>Company email verified. Existing administrator and demo organization are preserved.</p>
   {data.phase==='approval-required'&&<p role="status">Company activation is awaiting administrator approval.</p>}
   {data.phase==='ready-to-provision'&&<button disabled={busy} onClick={()=>void run(async()=>{
    const prepared=await post('/prepare',{});await post('/provision',{digest:prepared.digest});window.location.assign('/sales');
   })}>Activate company membership</button>}
   {data.memberActive&&!live&&<>
    <label>CRM organization <select value={data.selectedOrganization} disabled={busy}
     onChange={event=>{const id=event.target.value;void run(async()=>{setData(await post('/select',{organizationId:id}));});}}>
     {data.organizations.map(org=><option key={org.id} value={org.id}>{org.name}</option>)}
    </select></label>
    <p>Administrator membership active. Home organization remains demo-o1.</p>
   </>}
   {data.phase==='ready-to-bind'&&<button disabled={busy} onClick={()=>void run(async()=>{
    await post('/bind',{expectedRevision:data.bindingRevision});await load();
   })}>Bind existing Zoho authorization</button>}
   {data.phase==='bound'&&<p role="status">Existing read-only Zoho authorization is bound to Dizzle Distribution. {live?'The bounded read-only connection was verified.':'Live financial display remains disabled.'}</p>}
  </>}
 </section>;
}
