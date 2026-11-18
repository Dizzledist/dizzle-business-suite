import {ApiError} from '../../workflow';
import {summarizeManagementProfit} from './management-profit';
import {managementInvoiceLineName} from '../../../shared/management-invoice-line';
import type {OperationalResult} from '../../../shared/management-engine';
import type {OperationalProfitSummary} from '../../../shared/management-engine';
import {moneyUnits,decimalAmount} from './model';
export interface OperationalComparisonRow {
 id:string;date:string;currency:string;total:string;status:string;salespersonId:string|null;
 cost:number|null;lines:unknown;stale:boolean;mappedEmployeeId?:string|null;
}
export interface OperationalComparison {
 source:'synthetic'|'approved-private';organizationId:'821729823';from:string;through:string;
 payment:'all'|'open'|'closed';salespersonScope:string;coverage:'complete'|'incomplete'|'unknown';
 capturedAt:string;currencyFilter?:string|null;rows:OperationalComparisonRow[];summaries?:OperationalProfitSummary[];
}
export function comparisonFromOperational(result:Pick<OperationalResult,'invoices'|'summaries'>,metadata:Omit<OperationalComparison,'rows'|'summaries'>):OperationalComparison{
 return {...metadata,summaries:result.summaries,rows:result.invoices.map(row=>({
  id:row.id,date:row.date,currency:row.currency,total:row.amount,status:row.status,salespersonId:row.salespersonId,cost:row.cost,
  stale:false,lines:row.lines?.map(line=>({sku:line.sku??'',quantity:Number(line.quantity),itemId:line.productId??undefined,
   name:managementInvoiceLineName(line.name,line.description),description:line.description??'',unit:line.unit??'',
   reference:row.number+':'+line.lineId}))??null
 }))};
}
export function reconcileOperationalSnapshots(actual:OperationalComparison,reference:OperationalComparison){
 const keys=['organizationId','from','through','payment','salespersonScope','currencyFilter'] as const;
 if(keys.some(key=>key==='currencyFilter'?(actual[key]??null)!==(reference[key]??null):actual[key]!==reference[key]))throw new ApiError(409,'Comparison populations and filters must match.');
 const left=new Map(actual.rows.map(r=>[r.id,r])),right=new Map(reference.rows.map(r=>[r.id,r]));
 if(left.size!==actual.rows.length||right.size!==reference.rows.length)throw new ApiError(409,'Ambiguous duplicate comparison identity.');
 const findings:{id:string;reasons:string[]}[]=[],revenue=new Map<string,bigint>();
 let matching=0,missing=0,extra=0;
 for(const id of new Set([...left.keys(),...right.keys()])){
  const a=left.get(id),r=right.get(id),reasons:string[]=[];
  if(!a){missing++;reasons.push('missing-in-business-suite');}
  else if(!r){extra++;reasons.push('extra-in-business-suite');}
  if(a&&r){
   if(a.currency!==r.currency)reasons.push('currency-difference');
   if(a.date!==r.date)reasons.push('invoice-date-difference');
   if(a.status!==r.status)reasons.push('status-difference');
   if(moneyUnits(a.total)!==moneyUnits(r.total))reasons.push('current-total-difference');
   if(a.cost!==r.cost)reasons.push('current-cost-difference');
   if(JSON.stringify(a.lines)!==JSON.stringify(r.lines))reasons.push('product-line-difference');
   if(a.salespersonId!==r.salespersonId)reasons.push('salesperson-id-difference');
  }
  if(a&&(!a.salespersonId||a.mappedEmployeeId===null))reasons.push('unmapped-or-missing-salesperson');
  if(a?.stale)reasons.push('stale-source');
  if(a&&r&&!reasons.length)matching++;
  if(reasons.length)findings.push({id,reasons});
  if(a)revenue.set(a.currency,(revenue.get(a.currency)??0n)+moneyUnits(a.total));
  if(r)revenue.set(r.currency,(revenue.get(r.currency)??0n)-moneyUnits(r.total));
 }
 const currencies=[...new Set([...actual.rows,...reference.rows].map(row=>row.currency))].sort();
 const summary=(source:OperationalComparison,currency:string)=>source.summaries?.find(row=>row.currency===currency)??
  {currency,...summarizeManagementProfit(source.rows.map(row=>({currency:row.currency,sales:Number(row.total),cost:row.cost})),currency)};
 const profitability=currencies.map(currency=>{
  const a=summary(actual,currency),r=summary(reference,currency);
  return {currency,costDifference:a.cost-r.cost,profitDifference:a.profit-r.profit,weightedMarginDifference:a.margin-r.margin,
   costedSalesDifference:a.knownSales-r.knownSales};
 });
 return {profitability,matchingInvoiceCount:matching,missingInvoiceCount:missing,extraInvoiceCount:extra,
  revenueDifferences:[...revenue].sort(([a],[b])=>a.localeCompare(b)).map(([currency,value])=>({currency,amount:decimalAmount(value)})),
  incompleteCoverage:actual.coverage!=='complete'||reference.coverage!=='complete',findings,
  status:missing||extra||findings.length||profitability.some(row=>Math.abs(row.profitDifference)>1e-9||Math.abs(row.costDifference)>1e-9||Math.abs(row.costedSalesDifference)>1e-9||Math.abs(row.weightedMarginDifference)>1e-9)||[...revenue.values()].some(value=>value!==0n)?'differences':
   actual.coverage==='complete'&&reference.coverage==='complete'?'matched':'incomplete'};
}
