import type { PaymentFilter } from '../../../shared/reporting';
import { managementStartDate, type OperationalInvoiceView } from '../../../shared/management-engine';
import type { ZohoInvoice } from '../zoho/invoice';
import type { ManagementCostCatalog } from './management-profit';
import { calculateManagementInvoiceCost, summarizeManagementProfit } from './management-profit';
import { decimalAmount,moneyUnits } from './model';
import { reportingCalendar } from './dates';

// Ported from lib/invoice-sales.ts at Management f8da43c.
export function managementSales(total:unknown){
 const value=typeof total==='number'?total:typeof total==='string'&&total.trim()?Number(total):NaN;
 if(!Number.isFinite(value))throw new RangeError('Invoice is missing a valid final total.');
 return value;
}

// Ports lib/invoice-filters.ts / lib/sync-policy.ts at Management f8da43c.
export function managementStatus(status?:string|null):'paid'|'open'|'unknown'{
 if(!status)return 'unknown';return status.toLowerCase()==='paid'?'paid':'open';
}
export function managementDateEligible(date:string|null|undefined,today:string){
 return !!date&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&date>=managementStartDate&&date<=today;
}
export function managementEligible(invoice:ZohoInvoice,today:string){
 return managementDateEligible(invoice.invoiceDate,today)&&invoice.emailed===true&&invoice.status!=='void';
}
export function matchesManagementStatus(status:string|null|undefined,filter:PaymentFilter){
 const bucket=managementStatus(status);return filter==='all'||(filter==='closed'?bucket==='paid':bucket==='open');
}
export function managementToday(now:number){
 return reportingCalendar('America/Los_Angeles').localDate(now);
}
export function operationalView(invoice:ZohoInvoice,lines:ZohoInvoice['lineItems'],catalog:ManagementCostCatalog):OperationalInvoiceView{
 const cost=calculateManagementInvoiceCost({number:invoice.invoiceNumber,currency:invoice.currency,lines:lines??[]},catalog);
 const sales=managementSales(invoice.total),profit=cost===null?null:sales-cost;
 return {id:invoice.invoiceId,number:invoice.invoiceNumber,date:invoice.invoiceDate!,currency:invoice.currency,amount:invoice.total,
 status:invoice.status,statusBucket:managementStatus(invoice.status),cost,profit,margin:profit===null?null:sales?profit/sales*100:0,
 customerId:invoice.customerId,customerName:invoice.customerName,salespersonId:invoice.sourceSalespersonId,
 salespersonName:invoice.sourceSalespersonName,subtotal:invoice.subtotal,balance:invoice.balance,
 paymentMade:invoice.paymentMade,creditsApplied:invoice.creditsApplied,writeOffAmount:invoice.writeOffAmount,
 shipping:invoice.shippingCharge??null,tax:invoice.taxTotal??null,discount:invoice.invoiceDiscount??null,
 adjustment:invoice.invoiceAdjustment??null,modifiedAt:invoice.sourceModifiedAt,lines:lines??null,
 skuUnresolved:!!lines?.some(line=>!line.sku)};
}
export function summarizeOperational(invoices:OperationalInvoiceView[]){
 const currencies=[...new Set(invoices.map(i=>i.currency))].sort();
 const summaries=currencies.map(currency=>({currency,...summarizeManagementProfit(invoices.map(i=>({
  currency:i.currency,sales:Number(i.amount),cost:i.cost})),currency)}));
 const dates=new Map<string,{date:string;currency:string;count:number;sales:bigint}>();
 for(const row of invoices){
  const key=row.date+'\0'+row.currency,entry=dates.get(key)??{date:row.date,currency:row.currency,count:0,sales:0n};
  entry.count++;entry.sales+=moneyUnits(row.amount);dates.set(key,entry);
 }
 return {count:invoices.length,openCount:invoices.filter(i=>i.statusBucket==='open').length,
  closedCount:invoices.filter(i=>i.statusBucket==='paid').length,unknownCount:invoices.filter(i=>i.statusBucket==='unknown').length,
  summaries,buckets:[...dates.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.currency.localeCompare(b.currency))
   .map(row=>({...row,sales:decimalAmount(row.sales)}))};
}
