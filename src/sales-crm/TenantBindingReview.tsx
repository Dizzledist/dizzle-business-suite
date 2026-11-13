import { useState, type FormEvent } from 'react';
import { tenantBindingApi, type TenantBindingView } from '../../shared/tenant-authorization';
import type { SalesSessionView } from '../../shared/sales-auth';
import { requestSales } from './access';
import { useReport } from './Reporting';

export function TenantBindingReview({session}:{session:SalesSessionView}){
 const {request,retry}=useReport<TenantBindingView>(tenantBindingApi);
 const data=request?.state==='ready'?request.value:undefined;
 const [reference,setReference]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [employee,setEmployee]=useState(''),[salesperson,setSalesperson]=useState(''),[mappingReference,setMappingReference]=useState('');
 async function send(path:string,body:object){
  setBusy(true);setNotice('');
  try{const response=await requestSales(path,{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:JSON.stringify(body)});
   const result=await response.json();if(!response.ok)throw Error(result.error??'Review failed.');
   setNotice('Review saved. Live financial access remains OFF.');retry();
  }catch(error){setNotice(error instanceof Error?error.message:'Review unavailable.');}
  finally{setBusy(false);}
 }
 function binding(action:'approve'|'revoke'){if(data)void send(tenantBindingApi,{action,expectedRevision:data.revision,approvalReference:reference});}
 function mapping(event:FormEvent){event.preventDefault();const member=data?.review?.members.find(m=>m.id===employee);if(member)
  void send(tenantBindingApi+'/mapping',{userId:member.id,salespersonId:salesperson||null,verificationReference:mappingReference,expectedRevision:member.mappingRevision});}
 return <section className="sales-crm-group tenant-binding-review" aria-label="Tenant authorization review">
  <h2>Tenant authorization review</h2>
  <p>Live financial access is OFF. Binding approval does not enable imports, invoices, customers, documents or dashboards.</p>
  {!request&&<p role="status">Loading organization review…</p>}
  {request&&request.state!=='ready'&&<p role="alert">Organization review unavailable. <button onClick={retry}>Retry organization review</button></p>}
  {notice&&<p role="status">{notice}</p>}
  {data&&<article className="panel sales-crm-card">
   <dl className="reconciliation-fields">
    <dt>Internal organization</dt><dd>{data.review?.name??data.tenantId} · {data.tenantId}</dd>
    <dt>Data classification</dt><dd>{data.review?.kind??'Unclassified'}</dd>
    <dt>Zoho organization</dt><dd>{data.organizationId}</dd>
    <dt>Integration reference</dt><dd>{data.review?.connectionReference??'Unavailable'}</dd>
    <dt>Binding state</dt><dd>{data.state} · Revision {data.revision}</dd>
    <dt>Live financial access</dt><dd>OFF — separate approval and capabilities required</dd>
    <dt>Authorized employees</dt><dd>{data.review?.authorizedEmployeeCount??'Unavailable'}</dd>
    <dt>Active salesperson mappings</dt><dd>{data.review?.mappedSalespersonCount??'Unavailable'}</dd>
    <dt>Unmapped source salesperson IDs</dt><dd>{data.review?.unmappedSalespersonCount??'Unavailable'}</dd>
    <dt>Latest verified approval</dt><dd>{data.review?.approvedAt??'Unavailable'} · {data.review?.approvedBy??'No verified actor'}</dd>
    <dt>Latest revocation</dt><dd>{data.review?.revokedAt??'None'} · {data.review?.revokedBy??'None'}</dd>
   </dl>
   {!data.eligible&&<p>This organization is not eligible for the server-approved Zoho binding. Demo organizations never receive live access.</p>}
   {data.eligible&&<form className="evidence-form" onSubmit={event=>{event.preventDefault();binding('approve');}}>
    <label>Approved organization reference<input required pattern="[A-Za-z0-9][A-Za-z0-9_.-]*" maxLength={64} value={reference} onChange={e=>setReference(e.target.value)}/></label>
    <div className="company-controls"><button disabled={busy}>Approve binding review</button>
     <button type="button" disabled={busy||!reference||data.state!=='approved'} onClick={()=>binding('revoke')}>Revoke binding</button></div>
   </form>}
   <h3>Binding review history</h3>
   {data.review?.history.length?<ul>{data.review.history.map(row=><li key={row.revision}>{row.state} · Revision {row.revision} · {row.at} · {row.actorId} · {row.reference} · {row.kind}</li>)}</ul>:<p>No binding reviews recorded.</p>}
   <h3>Salesperson mapping review</h3>
   <p>Use a stable Zoho salesperson ID and independent verification reference. Shared customer access does not grant private financial reporting.</p>
   {data.review?.unmappedSalespersonIds.length?<p>Unmapped IDs: {data.review.unmappedSalespersonIds.join(', ')}. Original source IDs remain preserved.</p>:<p>No observed unmapped source IDs.</p>}
   {data.eligible&&data.review&&<form className="evidence-form" onSubmit={mapping}>
    <label>Organization employee<select required value={employee} onChange={e=>setEmployee(e.target.value)}><option value="">Select an existing member</option>
     {data.review.members.filter(m=>m.status==='active').map(m=><option key={m.id} value={m.id}>{m.name} · {m.role} · {m.salespersonId??'Unmapped'}</option>)}</select></label>
    <label>Zoho salesperson ID<input pattern="[1-9][0-9]*" maxLength={40} value={salesperson} onChange={e=>setSalesperson(e.target.value)}/></label>
    <label>Mapping verification reference<input required pattern="[A-Za-z0-9][A-Za-z0-9_.-]*" maxLength={64} value={mappingReference} onChange={e=>setMappingReference(e.target.value)}/></label>
    <button disabled={busy||!employee}>Save mapping review</button>
   </form>}
  </article>}
 </section>;
}
