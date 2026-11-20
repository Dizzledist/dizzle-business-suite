import {useState} from 'react';
import {operationalImportApi,type ImportReadiness,type ImportDryRun} from '../../shared/operational-import';
import type {SalesSessionView} from '../../shared/sales-auth';
import {requestSales} from './access';
import {useReport} from './Reporting';
export function ImportPreflight({session}:{session:SalesSessionView}){
 const {request,retry}=useReport<ImportReadiness>(operationalImportApi);
 const data=request?.state==='ready'?request.value:undefined;
 const [reviewItems,setReviewItems]=useState<{invoiceId:string;category:string}[]>(),[truncated,setTruncated]=useState(false);
 const [preview,setPreview]=useState<ImportDryRun>(),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 async function reviewExceptions(){
  setBusy(true);setNotice('');
  try{
   const response=await requestSales(operationalImportApi+'/review-exceptions');
   const value=await response.json();if(!response.ok)throw Error(value.error??'Import review unavailable.');
   setReviewItems(value.items);setTruncated(value.truncated);
  }catch(error){setNotice(error instanceof Error?error.message:'Import review unavailable.');}finally{setBusy(false);}
 }
 async function action(path:string,body:object={}){
  setBusy(true);setNotice('');
  try{
   const result=await requestSales(operationalImportApi+path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:JSON.stringify(body)});
   const value=await result.json();if(!result.ok)throw Error(value.error??'Import review unavailable.');
   if(path==='/dry-run')setPreview(value);else setNotice(value.status??value.outcome??'Import control updated.');
   retry();
  }catch(error){setNotice(error instanceof Error?error.message:'Import review unavailable.');}finally{setBusy(false);}
 }
 return <section className="sales-crm-group" aria-label="Operational import preflight">
  <h2>Operational import preflight</h2>
  <p>Live reporting is disabled. A saved Zoho connection does not authorize an import.</p>
  {!request&&<p role="status">Loading import readiness…</p>}
  {request&&request.state!=='ready'&&<p role="alert">Import readiness unavailable. <button onClick={retry}>Retry readiness</button></p>}
  {notice&&<p role="status">{notice}</p>}
  {data&&<article className="panel sales-crm-card">
   <dl className="reconciliation-fields">
    <dt>Zoho organization</dt><dd>{data.organizationId} · {data.connection}</dd>
    <dt>Authorized CRM organization</dt><dd>{data.internalOrganization??'Real company not approved'}</dd>
    <dt>Binding state</dt><dd>{data.bindingState}</dd>
    <dt>Live import</dt><dd>{data.liveImportEnabled?'Enabled by private operator policy':'Disabled'}</dd>
    <dt>Import source</dt><dd>Existing read-only Zoho Inventory connection</dd>
    <dt>Date range</dt><dd>{data.from} to {data.through} · America/Los_Angeles</dd>
    <dt>Configured chunk limits</dt><dd>{data.limits?data.limits.recordsPerChunk+' records · '+data.limits.pagesPerChunk+' pages · '+data.limits.requestsPerChunk+' GET attempts':'No approved limits'}</dd>
    {data.chunkBudget&&<><dt>Approved execution chunks</dt><dd>{data.chunkBudget.used} / {data.chunkBudget.maximum}</dd></>}
    <dt>Last successful sync</dt><dd>{data.lastSuccessfulSync??'Not observed'}</dd>
    <dt>Current checkpoint</dt><dd>{data.checkpoint??'Not started'}</dd>
    <dt>Processed / skipped observations</dt><dd>{data.processed??'Unknown'} / {data.skipped??'Unknown'}</dd>
    <dt>Awaiting review</dt><dd>{data.awaitingReview??'Unknown'}</dd>
    <dt>Error categories</dt><dd>{data.errors.join(', ')||'None observed'}</dd>
    <dt>Coverage</dt><dd>{data.coverage}</dd><dt>Freshness</dt><dd>{data.freshness}</dd>
    <dt>Reconciliation</dt><dd>{data.reconciliation}</dd>
   </dl>
   {data.blockers.length>0&&<><h3>Setup requirements</h3><ul>{data.blockers.map(reason=><li key={reason}>{reason.replaceAll('-',' ')}</li>)}</ul></>}
   <div className="company-controls">
    <button disabled={busy} onClick={()=>void action('/dry-run')}>Preview synthetic import</button>
    <button disabled={busy} onClick={()=>void action('/reconcile')}>Compare synthetic evidence</button>
    {data.planId&&data.processed!==null&&<button disabled={busy||!data.liveImportEnabled} onClick={()=>void reviewExceptions()}>Review staged invoice exceptions</button>}
    {data.canExecute&&data.planId&&(data.executionBatchLimit&&data.executionBatchLimit>1?
     <button disabled={busy} onClick={()=>void action('/execute-history',{planId:data.planId,maxChunks:data.executionBatchLimit})}>Run approved history batch</button>:
     <button disabled={busy} onClick={()=>void action('/execute',{planId:data.planId,mode:'continue'})}>Run approved import chunk</button>)}
    {data.paused&&data.planId&&<button disabled={busy||!data.liveImportEnabled} onClick={()=>void action('/pause',{paused:false})}>Resume approved import</button>}
    {!data.paused&&data.checkpoint!==null&&<button disabled={busy} onClick={()=>void action('/pause',{paused:true})}>Pause import</button>}
   </div>
   {!data.canExecute&&<p>Import action unavailable until company, storage and separate execution approvals are satisfied.</p>}
  </article>}
  {reviewItems&&<article aria-label="Staged invoice review" className="panel sales-crm-card">
   <h3>Staged invoice review</h3><p>Private source invoice identifiers and review categories only. Live reporting remains disabled.</p>
   {reviewItems.length===0?<p>No staged exceptions observed.</p>:<ul>{reviewItems.map(row=><li key={row.invoiceId+row.category}>Invoice {row.invoiceId} · {row.category.replaceAll('-',' ')}</li>)}</ul>}
   {truncated&&<p>First 100 exceptions shown; further private review is required.</p>}
  </article>}
  {preview&&<article className="panel sales-crm-card" aria-label="Synthetic import preview">
   <h3>Synthetic import preview</h3><p>{preview.providerRequests} provider requests · {preview.writes} database writes</p>
   <p>{preview.count} eligible · {preview.excluded.length} excluded · {preview.duplicateCount} duplicate observations</p>
   <p>{preview.missingSku} missing SKU · {preview.missingCost} missing cost · {preview.unmappedSalespeople} unverified employee mappings</p>
   <p>Expected operations: {preview.operations.map(row=>row.action).join(', ')}.</p>
   <p>Resume checkpoint: page {preview.checkpoint.nextPage}; {preview.checkpoint.remaining} pending.</p>
   {preview.summaries.map(row=><p key={row.currency}>{row.currency} {row.sales.toFixed(2)} expected current sales · {row.matchedCount} costed invoices · estimates only</p>)}
  </article>}
 </section>;
}
