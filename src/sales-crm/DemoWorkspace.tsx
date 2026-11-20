import './demo.css';
import {useEffect,useRef,useState,type ReactNode,type FormEvent} from 'react';
import {crmDemoApi,leadStages,type CrmHome,type CrmContact,type CrmDetail,type CrmTask,type CrmReport,type CrmInvoiceDetail} from '../../shared/crm-demo';
import {rangeParams,type RangeSelection} from '../../shared/reporting';
import type {SalesSessionView} from '../../shared/sales-auth';
import {requestSales} from './access';
import {useReport,FilterDates,initialRange,InvoiceLines,InvoicePdf} from './Reporting';
const money=(currency:string,amount:number|string)=>new Intl.NumberFormat('en-US',{style:'currency',currency}).format(Number(amount))+' '+currency;
const date=(value:string|number)=>new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
const inputContact=(c:CrmContact)=>({company:c.company,contact:c.contact,phone:c.phone,email:c.email,address:c.address,ownerId:c.ownerId,stage:c.stage});
function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
 const root=useRef<HTMLElement>(null),close=useRef(onClose);close.current=onClose;
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;root.current?.focus();
  const listener=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();close.current();}if(e.key==='Tab'){
   const nodes=[...root.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]')];
   if(!nodes.length)return;const first=nodes[0],last=nodes.at(-1)!;
   if(e.shiftKey&&(document.activeElement===first||document.activeElement===root.current)){e.preventDefault();last.focus();}
   else if(!e.shiftKey&&(document.activeElement===last||document.activeElement===root.current)){e.preventDefault();first.focus();}
  }};document.addEventListener('keydown',listener);return()=>{document.removeEventListener('keydown',listener);previous?.focus();};
 },[]);
 return <div className="crm-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section className="crm-modal panel" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={root}>
   <header className="crm-modal-head"><h2>{title}</h2><button type="button" onClick={onClose} aria-label={'Close '+title}>Close</button></header>{children}
  </section></div>;
}
function TaskList({tasks,onComplete,busy,empty='No follow-ups in this view.'}:{tasks:CrmTask[];onComplete:(id:string)=>void;busy:boolean;empty?:string}){
 return tasks.length?<ul className="crm-list">{tasks.map(t=><li key={t.id}>
  <div><strong>{t.title}</strong><a href={'/sales/customers?contact='+encodeURIComponent(t.contactId)}>{t.company}</a><small>{date(t.dueAt)} · {t.owner}</small>
   {t.completedAt&&<small className="crm-success">Completed {date(t.completedAt)}</small>}</div>
  {!t.completedAt&&<button disabled={busy} onClick={()=>onComplete(t.id)} aria-label={'Complete '+t.title}>Complete</button>}
 </li>)}</ul>:<p className="crm-empty">{empty}</p>;
}
export function DemoWorkspace({section,session,apiBase=crmDemoApi,live=false}:{section:string;session:SalesSessionView;apiBase?:string;live?:boolean}){
 const homeRequest=useReport<CrmHome>(apiBase+'/home');
 const [cachedHome,setCachedHome]=useState<CrmHome>();
 const home=homeRequest.request?.state==='ready'?homeRequest.request.value:live?undefined:cachedHome;
 useEffect(()=>{if(homeRequest.request?.state==='ready')setCachedHome(homeRequest.request.value);},[homeRequest.request]);
 const [selected,setSelected]=useState<string|null>(()=>new URLSearchParams(location.search).get('contact'));
 const [editing,setEditing]=useState<CrmContact|null|undefined>(),[invoiceId,setInvoiceId]=useState<string|null>(null);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [revision,setRevision]=useState(0),[range,setRange]=useState<RangeSelection>(initialRange);
 const [query,setQuery]=useState(''),[owner,setOwner]=useState('all'),[stage,setStage]=useState('all'),[taskView,setTaskView]=useState('open');
 const params=new URLSearchParams(location.search),initialPayment=params.get('payment');
 const [payment,setPayment]=useState(initialPayment==='open'||initialPayment==='closed'?initialPayment:'all');
 const financial=['','invoices','reports'].includes(section);
 const [salesperson,setSalesperson]=useState('all');
 const reportParams=rangeParams(range);if(live)reportParams.set('rep',salesperson);reportParams.set('payment',payment);if(query&&financial)reportParams.set('q',query);
 const reports=useReport<CrmReport>(financial?apiBase+'/report?'+reportParams:null);
 const report=reports.request?.state==='ready'?reports.request.value:undefined;
 async function action(path:string,body:object,method='POST'){
  setBusy(true);setError('');setNotice('');
  try{const response=await requestSales(apiBase+path,{method,headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:JSON.stringify(body)});
   const result=await response.json();if(!response.ok)throw Error(result.error??'The change could not be saved.');
   homeRequest.retry();setRevision(v=>v+1);setNotice(live?'Saved in your company workspace.':'Saved in your demo workspace.');return result;
  }catch(e){setError(e instanceof Error?e.message:'The change could not be saved.');throw e;}finally{setBusy(false);}
 }
 const complete=(id:string)=>{void action('/tasks/'+id+'/complete',{}).catch(()=>{});};
 function select(id:string|null){setSelected(id);setError('');const next=new URLSearchParams(location.search);if(id)next.set('contact',id);else next.delete('contact');history.replaceState(null,'',location.pathname+(next.size?'?'+next:''));}
 function changeRange(value:RangeSelection){setRange(value);const p=rangeParams(value);if(payment!=='all')p.set('payment',payment);history.replaceState(null,'',location.pathname+'?'+p);try{sessionStorage.setItem('dizzle.synthetic-reporting.range',rangeParams(value).toString());}catch{/* Optional date preference. */}}
 function filterPayment(value:string){setPayment(value);const p=rangeParams(range);if(value!=='all')p.set('payment',value);history.replaceState(null,'',location.pathname+'?'+p);}
 const openTasks=home?.tasks.filter(t=>!t.completedAt)??[];
 const overdue=openTasks.filter(t=>Date.parse(t.dueAt)<Date.now()),upcoming=openTasks.filter(t=>Date.parse(t.dueAt)>=Date.now());
 const todayTasks=openTasks.filter(t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t.dueAt))<=(home?.today??''));
 function contactRows(kind:'customer'|'lead'){
  return (kind==='customer'?home?.contacts:home?.leads)?.filter(c=>(owner==='all'||(owner==='unassigned'?c.ownerId===null:c.ownerId===owner))&&
   (stage==='all'||c.stage===stage)&&[c.company,c.contact,c.email,c.phone,c.ownerName].join(' ').toLowerCase().includes(query.toLowerCase()))??[];
 }
 const errorMessage=error&&<p role="alert" className="crm-error">{error}</p>;
 if(!home)return <section className="panel sales-crm-card" role="status">{homeRequest.request?<><p>{live?'Company':'Demo'} workspace could not load.</p><button onClick={homeRequest.retry}>Retry workspace</button></>:live?'Loading company workspace…':'Loading demo workspace…'}</section>;
 const choices=home.employees;
 const contactTable=(kind:'customer'|'lead')=><>
  <div className="crm-toolbar">
   <label>Search {kind==='customer'?'customers':'leads'}<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Company, contact, email or phone"/></label>
   <label>Assigned salesperson<select value={owner} onChange={e=>setOwner(e.target.value)}><option value="all">All salespeople</option><option value="unassigned">Unassigned</option>{choices.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}{!live&&<><option value="rep-a">Rep A (sample)</option><option value="rep-b">Rep B (sample)</option></>}</select></label>
   {kind==='lead'&&<label>Pipeline stage<select value={stage} onChange={e=>setStage(e.target.value)}><option value="all">All stages</option>{leadStages.map(s=><option key={s}>{s}</option>)}</select></label>}
   {kind==='lead'&&<button onClick={()=>setEditing(null)}>Create Lead</button>}
  </div>
  <div className="reporting-table" role="region" aria-label={kind==='customer'?'Customers table':'Leads table'} tabIndex={0}><table>
   <thead><tr><th>Company</th><th>Contact</th><th>Salesperson</th><th>{kind==='lead'?'Stage':'Last contacted'}</th><th>Details</th></tr></thead>
   <tbody>{contactRows(kind).map(c=><tr key={c.id}><th scope="row"><button className="reporting-invoice-link" onClick={()=>select(c.id)}>{c.company}</button></th>
    <td>{c.contact}<small>{c.email}</small></td><td>{c.ownerName}</td><td>{kind==='lead'?<span className="crm-tag">{c.stage}</span>:c.lastContacted?date(c.lastContacted):'Not contacted'}</td>
    <td><button onClick={()=>select(c.id)}>Open details</button></td></tr>)}</tbody></table>
   {contactRows(kind).length===0&&<p className="crm-empty">No {kind==='customer'?'customers':'leads'} match. Try a different search or filter.</p>}
  </div><p className="crm-muted">{contactRows(kind).length} {kind==='customer'?'customers':'leads'} · {live?home.organizationName:'Demo organization'} · Financial history is checked separately for each employee.</p>
 </>;
 return <div className="crm-demo-workspace">
  <div className="crm-demo-banner" role="note">{live?<><strong>LIVE ZOHO · OPERATIONAL SALES</strong><span>{home.organizationName} · Read-only Zoho snapshots · October 1, 2026–{home.sourceThrough} · America/Los_Angeles</span><span>Coverage: {home.coverage??'unverified'} · Last successful sync: {home.lastSuccessfulSync?date(home.lastSuccessfulSync):'Unavailable'}. Current invoice totals; historical original amounts and costs are not verified.</span></>:<><strong>DEMO WORKSPACE · SAMPLE DATA</strong><span>Not actual Dizzle revenue. Demo organization: {home.organization}. Live Zoho access is disabled.</span></>}</div>
  {live&&home.profiles&&<div className="crm-toolbar"><span>Customer profiles: {home.profiles.read}/{home.profiles.total} retrieved.</span>{home.profiles.canRead&&<button disabled={busy} onClick={()=>void action('/profiles/read',{}).catch(()=>{})}>Load approved customer profiles</button>}</div>}
  {notice&&<p role="status" className="crm-success">{notice}</p>}{errorMessage}
  {financial&&<>
   <FilterDates selection={range} loaded={report?.range} onChange={changeRange}/>
   {live&&<label>Invoice salesperson<select value={salesperson} onChange={e=>setSalesperson(e.target.value)}><option value="all">All permitted salespeople</option>{report?.salespeople?.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>}
   {reports.request&&reports.request.state!=='ready'&&<p role="alert">Invoice preview could not load. <button onClick={reports.retry}>Retry invoices</button></p>}
   {!reports.request&&<p role="status">Loading invoices…</p>}
  </>}
  {section===''&&<>
   <div className="crm-toolbar crm-quick"><p>{live?'Operational sales':'Sample operational sales'} · Current invoice date and final total</p><a className="sales-crm-link" href="/sales/customers">View Customers →</a><button onClick={()=>setEditing(null)}>Create Lead</button></div>
   <section aria-label="Sales overview" className="crm-stats">
    <article className="panel sales-crm-card"><span className="crm-muted">{['mtd','this-month','last-month'].includes(range.preset)?'Monthly Sales':'Sales for Selected Range'}</span><strong className="crm-number">{report?.totals.length?report.totals.map(t=><span key={t.currency}>{money(t.currency,t.amount)}</span>):report?'No qualifying invoices':'Loading…'}</strong><small>Selected date range · Management-compatible Operational Sales</small></article>
    <article className="panel sales-crm-card"><span className="crm-muted">Monthly Sales Goal</span><strong className="crm-number">{home.goal===null?'Not configured':money('USD',home.goal)}</strong><form className="crm-inline" onSubmit={e=>{e.preventDefault();const f=e.currentTarget;void action('/goal',{amount:Number(new FormData(f).get('goal'))}).catch(()=>{});}}><label>{live?'Monthly goal (USD)':'Demo monthly goal'}<input key={home.goal} name="goal" type="number" min="1" max="1000000000" step="0.01" required defaultValue={home.goal??''}/></label><button disabled={busy}>Save goal</button></form></article>
    {!live&&<article className="panel sales-crm-card"><span className="crm-muted">Monthly Commission</span><strong className="crm-number crm-muted">Unavailable</strong><p>Commission rules have not been approved. No commission is calculated.</p></article>}
   </section>
   {live&&<section className="crm-stats" aria-label="Live sales amounts">{[['Month to date',report?.mtdTotals],['Open invoice amount',report?.openTotals],['Closed invoice amount',report?.closedTotals]].map(([label,totals])=><article className="panel sales-crm-card" key={String(label)}><span>{String(label)}</span><strong className="crm-number">{(totals as CrmReport['totals']|undefined)?.map(t=><span key={t.currency}>{money(t.currency,t.amount)}</span>)}</strong></article>)}</section>}
   <section className="crm-counts" aria-label="Invoice totals">{[['open','Open Invoices',report?.openCount],['closed','Closed Invoices',report?.closedCount],['all','All Invoices',report?.allCount]].map(([value,label,count])=><a className="panel sales-crm-card" key={value} href={'/sales/invoices?'+rangeParams(range)+'&payment='+value}><span>{label}</span><strong>{count??'—'}</strong><small>View invoices →</small></a>)}</section>
   <section className="panel sales-crm-card" aria-label="Sales Trend"><h2>Sales Trend</h2><p className="crm-muted">{live?'Invoice-date totals':'Sample invoice-date totals'}, separated by currency</p>
    {report?.trend.length?<div className="crm-trend">{report.trend.map(point=><div key={point.date+point.currency}><span>{point.date}</span><div className="crm-trend-track"><i style={{width:Math.max(2,point.amount/Math.max(...report.trend.filter(p=>p.currency===point.currency).map(p=>p.amount))*100)+'%'}}/></div><strong>{money(point.currency,point.amount)}</strong></div>)}</div>:<p className="crm-empty">No {live?'':'sample '}sales in this range.</p>}
   </section>
   {live&&report?.bySalesperson&&<section className="panel sales-crm-card"><h2>Sales by salesperson</h2><table><thead><tr><th>Source salesperson</th><th>Invoices</th><th>Sales</th></tr></thead><tbody>{report.bySalesperson.map((p,i)=><tr key={i}><td>{p.name}</td><td>{p.count}</td><td>{money(p.currency,p.amount)}</td></tr>)}</tbody></table><p>Source salesperson names do not grant employee access.</p></section>}
   <div className="crm-columns"><section className="panel sales-crm-card"><h2>Who to Contact Today</h2><TaskList tasks={todayTasks} onComplete={complete} busy={busy} empty="No calls due today."/></section>
    <section className="panel sales-crm-card"><h2>Upcoming Follow-ups</h2><TaskList tasks={upcoming} onComplete={complete} busy={busy}/></section>
    <section className="panel sales-crm-card"><h2>Overdue Tasks</h2><TaskList tasks={overdue} onComplete={complete} busy={busy} empty="No overdue follow-ups."/></section>
    <section className="panel sales-crm-card"><h2>Recent Customer Activity</h2><Activity items={home.activity}/></section></div>
  </>}
  {section==='customers'&&<section className="panel sales-crm-card">{contactTable('customer')}</section>}
  {section==='leads'&&<section className="panel sales-crm-card">{contactTable('lead')}</section>}
  {section==='pipeline'&&<><div className="crm-toolbar"><p>Move a lead with its stage dropdown. Closed Won does not create a Zoho record.</p><button onClick={()=>setEditing(null)}>Create Lead</button></div>
   <div className="crm-pipeline" role="region" aria-label="Lead pipeline" tabIndex={0}>{leadStages.map(s=><section className="panel sales-crm-card" key={s}><h2>{s}<small>{home.leads.filter(c=>c.stage===s).length}</small></h2>
    {home.leads.filter(c=>c.stage===s).map(c=><article className="crm-pipeline-card" key={c.id}><button className="reporting-invoice-link" onClick={()=>select(c.id)}>{c.company}</button><p>{c.contact}</p><small>{c.ownerName}</small>
     <label>Stage for {c.company}<select disabled={busy||!!c.convertedCustomerId} value={c.stage} onChange={e=>void action('/contacts/'+c.id,{...inputContact(c),ownerId:c.ownerId??(session.role==='sales_rep'?home.actorId:null),stage:e.target.value},'PATCH').catch(()=>{})}>{leadStages.map(v=><option key={v}>{v}</option>)}</select></label>
    </article>)}</section>)}</div></>}
  {section==='tasks'&&<section className="panel sales-crm-card"><div className="crm-toolbar"><label>Follow-up status<select value={taskView} onChange={e=>setTaskView(e.target.value)}><option value="open">Open</option><option value="overdue">Overdue</option><option value="completed">Completed</option><option value="all">All follow-ups</option></select></label><a className="sales-crm-link" href="/sales/customers">Open a customer to schedule a follow-up →</a></div>
   <TaskList tasks={home.tasks.filter(t=>taskView==='all'||(taskView==='completed'?!!t.completedAt:!t.completedAt&&(taskView!=='overdue'||Date.parse(t.dueAt)<Date.now())))} onComplete={complete} busy={busy}/></section>}
  {(section==='invoices'||section==='reports')&&<section className="panel sales-crm-card">
   <div className="crm-toolbar"><div role="group" aria-label="Invoice status filter" className="reporting-toggle">{['all','open','closed'].map(v=><button key={v} aria-pressed={payment===v} onClick={()=>filterPayment(v)}>{v[0].toUpperCase()+v.slice(1)}</button>)}</div><label>Search invoices<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Invoice, customer or salesperson"/></label></div>
   {report&&<><p className="crm-muted">{report.invoices.length} {live?'':'sample '}invoices · Invoice date · Final total · Read-only</p><InvoiceTable live={live} invoices={report.invoices} onOpen={setInvoiceId}/></>}
  </section>}
  {selected&&!invoiceId&&editing===undefined&&<ContactDetail apiBase={apiBase} live={live} key={selected+':'+revision} id={selected} home={home} busy={busy} action={action} onClose={()=>select(null)} onEdit={setEditing} onInvoice={setInvoiceId}/>}
  {editing!==undefined&&<ContactForm contact={editing} home={home} role={home.role??session.role} busy={busy} onClose={()=>setEditing(undefined)} onSave={async body=>{const saved=await action(editing?'/contacts/'+editing.id:'/leads',body,editing?'PATCH':'POST');setEditing(undefined);select(saved.id);}}/>}
  {invoiceId&&<InvoiceDetail apiBase={apiBase} live={live} id={invoiceId} onClose={()=>setInvoiceId(null)}/>}
 </div>;
}
function Activity({items}:{items:CrmHome['activity']}){
 return items.length?<ol className="crm-activity">{items.map(a=><li key={a.id}><strong>{a.text}</strong><a href={'/sales/customers?contact='+a.contactId}>{a.company}</a><small>{date(a.at)} · {a.actor}</small></li>)}</ol>:<p className="crm-empty">No activity yet. Add a call note or schedule a follow-up.</p>;
}
function InvoiceTable({invoices,onOpen,live=false}:{live?:boolean;invoices:CrmReport['invoices'];onOpen:(id:string)=>void}){
 return invoices.length?<div className="reporting-table" role="region" aria-label="Invoices table" tabIndex={0}><table><thead><tr>{['Invoice','Customer','Salesperson','Invoice date','Total','Status'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>
  {invoices.map(i=><tr key={i.id}><th scope="row"><button className="reporting-invoice-link" onClick={()=>onOpen(i.id)}>{i.number}</button></th><td>{i.customerName}</td><td>{i.salespersonName}</td><td>{i.date}</td><td>{money(i.currency,i.amount)}</td><td><span className={'crm-tag '+(i.statusBucket==='paid'?'crm-paid':'crm-open')}>{i.statusBucket==='paid'?'Closed':i.statusBucket==='open'?'Open':'Unknown'} · {i.status}</span></td></tr>)}
 </tbody></table></div>:<p className="crm-empty">No {live?'':'sample '}invoices match this range, status or employee scope.</p>;
}
function ContactForm({contact,home,role,busy,onClose,onSave}:{contact:CrmContact|null;home:CrmHome;role:string;busy:boolean;onClose:()=>void;onSave:(body:object)=>Promise<void>}){
 const [error,setError]=useState('');
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);setError('');
  try{await onSave({company:String(f.get('company')),contact:String(f.get('contact')),phone:String(f.get('phone')),email:String(f.get('email')).trim(),address:String(f.get('address')),ownerId:String(f.get('ownerId'))||null,stage:String(f.get('stage'))});}catch(err){setError(err instanceof Error?err.message:'Could not save contact.');}}
 return <Modal title={contact?'Edit '+(contact.kind==='lead'?'Lead':'Customer'):'Create Lead'} onClose={onClose}><form onSubmit={submit} className="crm-form">
  {error&&<p role="alert" className="crm-error">{error}</p>}
  <label>Company name<input name="company" required maxLength={150} defaultValue={contact?.company}/></label><label>Contact name<input name="contact" required maxLength={150} defaultValue={contact?.contact}/></label>
  <label>Email<input name="email" type="email" maxLength={254} defaultValue={contact?.email}/></label><label>Phone<input name="phone" maxLength={60} defaultValue={contact?.phone}/></label>
  <label className="crm-full">Address<textarea name="address" maxLength={500} defaultValue={contact?.address}/></label>
  <label>Assign Sales Representative<select name="ownerId" defaultValue={contact?.ownerId??home.actorId}>{role!=='sales_rep'&&<option value="">Unassigned</option>}{home.employees.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}{contact?.ownerId&&!home.employees.some(p=>p.id===contact.ownerId)&&<option value={contact.ownerId}>{contact.ownerName} (current sample assignment)</option>}</select></label>
  <label>Pipeline stage<select name="stage" defaultValue={contact?.stage??'Lead'}>{leadStages.map(s=><option key={s}>{s}</option>)}</select></label>
  <div className="crm-form-actions crm-full"><button type="button" onClick={onClose}>Cancel</button><button disabled={busy} type="submit">{contact?'Save changes':'Create Lead'}</button></div>
 </form></Modal>;
}
function ContactDetail({id,home,busy,action,onClose,onEdit,onInvoice,apiBase,live}:{apiBase:string;live:boolean;id:string;home:CrmHome;busy:boolean;action:(p:string,b:object,m?:string)=>Promise<any>;onClose:()=>void;onEdit:(c:CrmContact)=>void;onInvoice:(id:string)=>void}){
 const {request,retry}=useReport<CrmDetail>(apiBase+'/contacts/'+encodeURIComponent(id)),data=request?.state==='ready'?request.value:undefined;
 const [editingNote,setEditingNote]=useState<string|null>(null),[error,setError]=useState('');
 async function save(e:FormEvent<HTMLFormElement>,kind:'note'|'task'){e.preventDefault();const form=e.currentTarget,f=new FormData(form);setError('');
  try{if(kind==='note')await action('/contacts/'+id+'/notes',{text:String(f.get('text'))});else await action('/contacts/'+id+'/tasks',{title:String(f.get('title')),dueAt:new Date(String(f.get('dueAt'))).toISOString(),ownerId:String(f.get('ownerId'))});form.reset();retry();}
  catch(err){setError(err instanceof Error?err.message:'Unable to save.');}}
 return <Modal title={data?.contact.company??'Contact details'} onClose={onClose}>
  {!request&&<p role="status">Loading contact…</p>}{request&&request.state!=='ready'&&<p role="alert">Contact unavailable. <button onClick={retry}>Retry contact</button></p>}
  {error&&<p role="alert" className="crm-error">{error}</p>}
  {data&&<><div className="crm-toolbar"><span className="crm-tag">{data.contact.kind==='lead'?data.contact.stage:'Customer'}</span>{data.canEdit&&<button onClick={()=>onEdit(data.contact)}>Edit {data.contact.kind==='lead'?'Lead':'Customer'}</button>}
   {data.contact.kind==='lead'&&(data.contact.convertedCustomerId?<a className="sales-crm-link" href={'/sales/customers?contact='+data.contact.convertedCustomerId}>Open converted customer →</a>:
    <button disabled={busy} onClick={()=>void action('/contacts/'+id+'/convert',{}).then(r=>{location.href='/sales/customers?contact='+r.customerId;}).catch(err=>setError(err instanceof Error?err.message:'Could not convert lead.'))}>Convert Lead to Customer</button>)}</div>
   <dl className="crm-details"><dt>Company</dt><dd>{data.contact.company}</dd><dt>Contact</dt><dd>{data.contact.contact}</dd><dt>Phone</dt><dd>{data.contact.phone||'Not supplied'}</dd><dt>Email</dt><dd>{data.contact.email||'Not supplied'}</dd><dt>Address</dt><dd>{data.contact.address||'Not supplied'}</dd><dt>Assigned sales representative</dt><dd>{data.contact.ownerName}</dd><dt>Last contacted</dt><dd>{data.contact.lastContacted?date(data.contact.lastContacted):'Not contacted'}</dd></dl>
   <section><h3>Notes</h3><form className="crm-form" onSubmit={e=>void save(e,'note')}><label className="crm-full">Call note<textarea name="text" required maxLength={4000} placeholder="Record a call or useful context"/></label><button disabled={busy}>Add note</button></form>
    {data.notes.length?<ul className="crm-list">{data.notes.map(n=><li key={n.id}><div>{editingNote===n.id?<form onSubmit={e=>{e.preventDefault();const text=String(new FormData(e.currentTarget).get('text'));void action('/notes/'+n.id,{text,updatedAt:n.updatedAt},'PATCH').then(()=>{setEditingNote(null);retry();}).catch(err=>setError(err instanceof Error?err.message:'Could not save note.'));}}><label>Edit note<textarea required maxLength={4000} name="text" defaultValue={n.text}/></label><button disabled={busy}>Save note</button><button type="button" onClick={()=>setEditingNote(null)}>Cancel edit</button></form>:<p className="crm-note">{n.text}</p>}<small>{n.author} · {date(n.at)}{n.updatedAt!==n.at?' · Edited':''}</small></div>{n.editable&&editingNote!==n.id&&<button onClick={()=>setEditingNote(n.id)}>Edit note</button>}</li>)}</ul>:<p className="crm-empty">No call notes yet.</p>}
   </section>
   <section><h3>Schedule follow-up</h3><form className="crm-form" onSubmit={e=>void save(e,'task')}><label className="crm-full">Follow-up title<input required name="title" maxLength={200}/></label><label>Follow-up date and time<input type="datetime-local" required name="dueAt"/></label><label>Follow-up owner<select name="ownerId" defaultValue={home.actorId}>{home.employees.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button disabled={busy}>Schedule follow-up</button></form>
    <h3>Upcoming and previous follow-ups</h3><TaskList tasks={data.tasks} busy={busy} onComplete={task=>void action('/tasks/'+task+'/complete',{}).then(retry).catch(err=>setError(err instanceof Error?err.message:'Could not complete follow-up.'))}/>
   </section>
   <section><h3>Invoice and order history</h3><p className="crm-muted">{live?'Operational invoice snapshots':'Sample invoices'} visible within your financial permissions.</p><InvoiceTable live={live} invoices={data.invoices} onOpen={onInvoice}/></section>
   <section><h3>Customer activity</h3><Activity items={data.activity}/></section>
  </>}
 </Modal>;
}
function InvoiceDetail({id,onClose,apiBase,live}:{apiBase:string;live:boolean;id:string;onClose:()=>void}){
 const {request,retry}=useReport<CrmInvoiceDetail>(apiBase+'/invoices/'+id),[pdf,setPdf]=useState(false),data=request?.state==='ready'?request.value:undefined;
 return <Modal title={data?'Invoice '+data.invoice.number:'Invoice details'} onClose={onClose}>
  {!request&&<p role="status">Loading invoice…</p>}{request&&request.state!=='ready'&&<p role="alert">Invoice unavailable for this employee. <button onClick={retry}>Retry invoice</button></p>}
  {data&&<><p className="crm-demo-banner">{live?'LIVE ZOHO SNAPSHOT':'SYNTHETIC INVOICE'} · Read-only · Management-compatible Operational Sales</p><dl className="crm-details"><dt>Customer</dt><dd>{data.invoice.customerName}</dd><dt>Salesperson</dt><dd>{data.invoice.salespersonName}</dd><dt>Invoice date</dt><dd>{data.invoice.date}</dd><dt>Total</dt><dd>{money(data.invoice.currency,data.invoice.amount)}</dd><dt>Status</dt><dd>{data.invoice.statusBucket==='paid'?'Closed':data.invoice.statusBucket==='open'?'Open':'Unknown'} · {data.invoice.status}</dd><dt>Estimated product cost</dt><dd>{data.invoice.cost===null?'Unknown — cost not available':money(data.invoice.currency,data.invoice.cost)}</dd><dt>Operational profit estimate</dt><dd>{data.invoice.profit===null?'Unknown':money(data.invoice.currency,data.invoice.profit)}</dd></dl>
   <h3>Line items</h3><InvoiceLines lines={data.invoice.lines??[]} currency={data.invoice.currency}/>
   <p>{live?'Line costs':'Sample line costs'}: {data.lineCosts.length?data.lineCosts.map((cost,i)=><span key={i}>{i>0?' · ':''}{data.invoice.lines?.[i]?.sku??'Unknown SKU'}: {cost===null?'Unknown':money(data.invoice.currency,cost)}</span>):'No line items'}</p>
   {!live&&data.pdfAvailable&&<><button aria-pressed={pdf} onClick={()=>setPdf(v=>!v)}>{pdf?'Hide sample PDF':'View sample PDF'}</button>{pdf&&<InvoicePdf path={apiBase+'/invoices/'+id+'/pdf'}/>}</>}
  </>}
 </Modal>;
}
