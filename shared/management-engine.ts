import { isSalesCrmEnabled } from './sales-crm';
import type { InvoiceLine, PaymentFilter } from './reporting';
export const managementApi='/api/sales-crm/operational';
export const managementStartDate='2026-10-01';
export function isManagementEngineEnabled(env:Record<string,string|undefined>){
 return isSalesCrmEnabled(env)&&env.SALES_MANAGEMENT_ENGINE_ENABLED==='true';
}
export interface OperationalInvoiceView {
 id:string;number:string;date:string;currency:string;amount:string;status:string;
 statusBucket:'paid'|'open'|'unknown';cost:number|null;profit:number|null;margin:number|null;
 customerId:string;customerName:string|null;salespersonId:string|null;salespersonName:string|null;
 subtotal:string;balance:string;paymentMade:string|null;creditsApplied:string|null;writeOffAmount:string|null;
 shipping:string|null;tax:string|null;discount:string|null;adjustment:string|null;modifiedAt:string|null;
 lines:InvoiceLine[]|null;skuUnresolved:boolean;
}
export interface OperationalProfitSummary {
 currency:string;count:number;matchedCount:number;sales:number;knownSales:number;cost:number;profit:number;margin:number;
}
export interface OperationalResult {
 source:'synthetic'|'live';basis:'operational';liveAccess:boolean;commissionEligible:false;
 payment:PaymentFilter;count:number;openCount:number;closedCount:number;unknownCount:number;
 invoices:OperationalInvoiceView[];summaries:OperationalProfitSummary[];
 buckets:{date:string;currency:string;count:number;sales:string}[];
 completeness:'complete'|'incomplete'|'unknown';lastSuccessfulSync:string|null;
 estimateLabel:string;exceptions:number;
}
