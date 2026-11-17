import type { IncomingMessage } from 'node:http';
import { managementApi,isManagementEngineEnabled } from '../../../shared/management-engine';
import { parseRange } from '../../../shared/reporting';
import type { MethodReport } from '../../../shared/historical-evidence';
import type { SalesIdentityStore } from '../auth/store';
import { ApiError } from '../../workflow';
import { readJsonBody } from '../../http-body';
import { hasSessionMutationProtection } from '../auth/sessions';
import type { SyntheticFinancialStore } from './authorized-source';
import { readManagementOperational,setOperationalPause,operationalSyncStatus } from './management-store';
import { ManagementInvoiceSync,type SyntheticManagementReader } from './management-sync';
import { reportingCalendar } from './dates';
import { decimalAmount,moneyUnits } from './model';
import { syntheticInvoicePdf } from './invoice-pdf';

export interface ManagementContext {
 store:SyntheticFinancialStore;source:()=>SyntheticManagementReader;now?:()=>number;
}
function selection(url:URL,method=false){
 const allowed=new Set(method?['source','basis','preset','start','end','payment']:['preset','start','end','payment','search','capability']);
 for(const key of url.searchParams.keys())if(!allowed.has(key)||url.searchParams.getAll(key).length!==1)throw new ApiError(400,'Invalid operational query.');
 if(method&&(url.searchParams.get('source')!=='synthetic'||url.searchParams.get('basis')!=='operational'))throw new ApiError(400,'Select synthetic Operational Sales.');
 let range;try{range=parseRange(url.searchParams);}catch{throw new ApiError(400,'Invalid date range.');}
 return range;
}
export function managementMethod(identity:SalesIdentityStore,token:string,context:ManagementContext,url:URL):MethodReport{
 const at=(context.now??Date.now)(),calendar=reportingCalendar('America/Los_Angeles'),range=calendar.resolve(selection(url,true),at);
 const result=readManagementOperational(identity,{sessionToken:token},context.store,{start:range.selected.start,end:range.selected.end,
  payment:url.searchParams.get('payment')??'all',capability:'dashboard'},at);
 const grouped=new Map<string,{value:bigint;count:number}>();
 for(const row of result.buckets){const value=grouped.get(row.currency)??{value:0n,count:0};value.value+=moneyUnits(row.sales);value.count+=row.count;grouped.set(row.currency,value);}
 const totals=[...grouped].sort(([a],[b])=>a.localeCompare(b)).map(([currency,value])=>({currency,subtotal:decimalAmount(value.value),count:value.count}));
 return {source:'synthetic',basis:'operational',label:'Operational Sales: Dizzle Management Method',recognitionDate:'Invoice date',
  amountDefinition:'Current final invoice total',range,payment:result.payment,coverageStart:'2026-10-01',
  coverageIncomplete:range.selected.start<'2026-10-01',completeness:result.completeness,lastSuccessfulSync:result.lastSuccessfulSync,
  lastObservedAt:result.lastSuccessfulSync,verification:'Operational eligibility does not verify first-send revenue.',
  commissionEligible:false,totals:result.completeness==='complete'?totals:null,count:result.count,unverifiedCount:result.count,
  missingCurrentSnapshots:0,invoices:result.invoices.slice(0,20).map(i=>({id:i.id,number:i.number,date:i.date,currency:i.currency,amount:i.amount,status:i.status})),
  management:{...result,invoices:result.invoices.slice(0,20)}};
}
export async function managementRoute(req:IncomingMessage,url:URL,identity:SalesIdentityStore,token:string,
 context:ManagementContext|undefined,origins:readonly string[]){
 if(!context||!isManagementEngineEnabled(process.env))throw new ApiError(404,'Route not found.');
 const path=url.pathname.slice(managementApi.length),credentials={sessionToken:token};
 if(path==='/sync'&&req.method==='GET'&&!url.search)return operationalSyncStatus(identity,credentials,context.store);
 if(path==='/sync'||path==='/pause'){
  if(url.search||req.method!=='POST')throw new ApiError(404,'Route not found.');
  if(!hasSessionMutationProtection(req,token,origins))throw new ApiError(403,'Operational request could not be verified.');
  const body=await readJsonBody(req);
  if(path==='/sync')return new ManagementInvoiceSync(identity,credentials,context.store,context.source(),context.now).run(body);
  const keys=body&&typeof body==='object'?Object.keys(body):[];
  if(keys.length!==1||keys[0]!=='paused'||typeof (body as {paused?:unknown}).paused!=='boolean')throw new ApiError(400,'Invalid pause request.');
  setOperationalPause(identity,credentials,context.store,(body as {paused:boolean}).paused);return {liveAccess:false};
 }
 if(req.method!=='GET')throw new ApiError(404,'Route not found.');
 const match=/^\/([1-9]\d{0,39})(\/pdf)?$/.exec(path);
 if(path&&!match)throw new ApiError(404,'Route not found.');
 const at=(context.now??Date.now)(),range=reportingCalendar('America/Los_Angeles').resolve(selection(url),at);
 const capability=match?.[2]?'pdf':match?'detail':url.searchParams.get('capability')??'invoices';
 const result=readManagementOperational(identity,credentials,context.store,{start:range.selected.start,end:range.selected.end,
  payment:url.searchParams.get('payment')??'all',capability,
  ...(match?{invoiceId:match[1]}:{}),...(url.searchParams.has('search')?{search:url.searchParams.get('search')}: {})},at);
 if(match?.[2]){
  const pdf=syntheticInvoicePdf(match[1]);if(!pdf)throw new ApiError(404,'Synthetic PDF unavailable.');return pdf;
 }
 return result;
}
