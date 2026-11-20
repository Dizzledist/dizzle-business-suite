import {useEffect,useState} from 'react';
import {companySetupApi} from '../../shared/company-setup';
import type {SalesSessionView} from '../../shared/sales-auth';
import {requestSales} from './access';
export function CompanyPicker({session}:{session:SalesSessionView}){
 const [context,setContext]=useState<{selectedOrganization:string|null;organizations:{id:string;name:string}[]}>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const c=new AbortController();void requestSales(companySetupApi+'/context',{signal:c.signal}).then(async r=>{if(!r.ok)throw Error();setContext(await r.json());}).catch(()=>{if(!c.signal.aborted)setError('Company choices unavailable.');});return()=>c.abort();},[]);
 async function select(id:string){setBusy(true);setError('');try{
  const r=await requestSales(companySetupApi+'/context/select',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:JSON.stringify({organizationId:id})});
  if(!r.ok)throw Error('Company selection unavailable.');location.assign('/sales');
 }catch(e){setError(e instanceof Error?e.message:'Company selection failed.');setBusy(false);}}
 return <div className="crm-toolbar">{error&&<p role="alert">{error}</p>}{context&&<label>Active CRM company<select disabled={busy} value={context.selectedOrganization??''} onChange={e=>void select(e.target.value)}>
  {!context.selectedOrganization&&<option value="">Select an approved company</option>}{context.organizations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
 </select></label>}</div>;
}
