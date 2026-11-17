import input from './management-engine-input.json';
import { createSyntheticManagementReader } from '../../server/sales-crm/reporting/management-sync';
import { saveSyntheticManagementCatalog } from '../../server/sales-crm/reporting/management-store';
import type { SalesIdentityStore } from '../../server/sales-crm/auth/store';
import type { SyntheticFinancialStore } from '../../server/sales-crm/reporting/authorized-source';

export const engineInput=input;
export function syntheticEngineResponses(){
 if(process.env.NODE_ENV!=='test')throw Error('Synthetic engine fixture requires test mode.');
 const invoices=new Map<string,Record<string,unknown>>(input.invoices.map(row=>[row.invoice_id,structuredClone(row)]));
 const catalog=structuredClone(input.catalog),requests:Request[]=[];
 let fail:((url:URL)=>Response|undefined)|undefined;
 let beforeRead:((url:URL)=>Promise<void>)|undefined;
 const transport:typeof fetch=async(url,init)=>{
  const req=new Request(url,init),address=new URL(req.url);requests.push(req);
  if(req.method!=='GET'||address.searchParams.get('organization_id')!=='821729823')throw Error('Synthetic read boundary violation.');
  await beforeRead?.(address);const rejected=fail?.(address);if(rejected)return rejected;
  if(address.pathname.endsWith('/invoices')){
   const page=Number(address.searchParams.get('page')),perPage=Number(address.searchParams.get('per_page'));
   const sorted=[...invoices.values()].sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.invoice_id).localeCompare(String(a.invoice_id)));
   return Response.json({code:0,invoices:sorted.slice((page-1)*perPage,page*perPage),
    page_context:{page,has_more_page:page*perPage<sorted.length}});
  }
  if(address.pathname.includes('/items/')){
   const id=address.pathname.split('/').at(-1)!;
   return Response.json({code:0,item:{item_id:id,sku:(catalog.itemLookups as Record<string,string>)[id]??''}});
  }
  const row=invoices.get(address.pathname.split('/').at(-1)!);
  return row?Response.json({code:0,invoice:row}):new Response(null,{status:404});
 };
 function phase(index:number){
  const phase=input.phases[index];
  for(const update of phase.updates){
   const row=invoices.get(update.id)!;Object.assign(row,update.changes);
   if(update.lineChanges)Object.assign((row.line_items as object[])[0],update.lineChanges);
  }
  if(phase.skuCostChange)catalog.products.find(p=>p.sku===phase.skuCostChange!.sku)!.cost=phase.skuCostChange.cost;
 }
 return {invoices,catalog,requests,transport,phase,setFailure:(value:typeof fail)=>{fail=value;},
  setBeforeRead:(value:typeof beforeRead)=>{beforeRead=value;},
  source:(options:Parameters<typeof createSyntheticManagementReader>[1]={})=>createSyntheticManagementReader(transport,options)};
}
export function writeEngineCatalog(identity:SalesIdentityStore,credentials:unknown,store:SyntheticFinancialStore,catalog:typeof input.catalog){
 const currencies=[...new Set(catalog.products.map(p=>p.currency).concat(catalog.items.map(p=>p.currency)))].sort();
 for(const currency of currencies){
  const revision=Number(store.db.prepare('SELECT catalog_revision FROM reporting_operational_control WHERE tenant_id=?').get(store.source.tenantId)?.catalog_revision??0);
  const rows=[
   ...catalog.products.filter(p=>p.currency===currency).map(p=>({kind:'sku',key:p.sku,cost:p.cost})),
   ...catalog.items.filter(p=>p.currency===currency).map(p=>({kind:'item',key:p.item_id,cost:p.cost,sku:p.sku})),
   ...catalog.lines.filter(p=>p.currency===currency).map(p=>({kind:'line',key:p.reference,cost:p.cost})),
   ...catalog.names.filter(p=>p.currency===currency).map(p=>({kind:'name',key:p.match_key,cost:p.cost})),
  ];
  saveSyntheticManagementCatalog(identity,credentials,store,{currency,expectedRevision:revision,reference:'synthetic-cost-review',rows});
 }
}
