import type {ZohoInvoice} from '../zoho/invoice';
import type {SalesIdentityStore} from '../auth/store';
import type {ManagementCostCatalog} from './management-profit';
import {loadManagementCatalog} from './management-store';
import {managementEligible,managementToday,operationalView,summarizeOperational} from './management-operational';
import {exactInstant} from './model';
import {ApiError} from '../../workflow';
import {isImportInvoiceDate} from '../auth/import-policy';
import type {ImportDryRun} from '../../../shared/operational-import';
import type {SyntheticReporting} from './demo';

export interface ImportPreviewScenario {
 source:'synthetic';tenantId:string;organizationId:'821729823';invoices:readonly ZohoInvoice[];
 catalog:(currency:string)=>ManagementCostCatalog;
 existing:ReadonlyMap<string,{snapshot:ZohoInvoice|null;modifiedAt:number|null;active:boolean}>;
 checkpoint:{nextPage:number;remaining:number;initialDone:boolean};
}
export function demoImportScenario(reporting:SyntheticReporting):ImportPreviewScenario{
 const tenantId='demo-o1';
 const invoices=reporting.db.prepare('SELECT current_snapshot FROM reporting_invoices WHERE organization_id=?').all(tenantId)
  .flatMap(row=>row.current_snapshot?[JSON.parse(String(row.current_snapshot)) as ZohoInvoice]:[]);
 return {source:'synthetic',tenantId,organizationId:'821729823',invoices,
  catalog:currency=>loadManagementCatalog(reporting.db,tenantId,currency),existing:new Map(),
  checkpoint:{nextPage:1,remaining:0,initialDone:false}};
}
export function previewOperationalImport(identity:SalesIdentityStore,token:string,scenario:ImportPreviewScenario,now:number,through?:string):ImportDryRun{
 identity.tenant.readinessAdministrator(token);
 if(scenario.source!=='synthetic'||scenario.organizationId!=='821729823'||scenario.invoices.length>5000||
  scenario.invoices.some(row=>row.organizationId!==scenario.tenantId))throw new ApiError(403,'Trusted synthetic preview source required.');
 const today=managementToday(now),end=through&&through<today?through:today;
 const unique=new Map<string,ZohoInvoice>();let duplicateCount=0;
 for(const row of scenario.invoices){
  identity.tenant.previewAttribution(token,scenario.tenantId,row.sourceSalespersonId);
  const prior=unique.get(row.invoiceId);if(prior)duplicateCount++;
  if(!prior||(exactInstant(row.sourceModifiedAt)??0)>=(exactInstant(prior.sourceModifiedAt)??0))unique.set(row.invoiceId,row);
 }
 const eligible:string[]=[],excluded:ImportDryRun['excluded']=[],operations:ImportDryRun['operations']=[];
 const views=[];let unmappedSalespeople=0;
 for(const row of unique.values()){
  const prior=scenario.existing.get(row.invoiceId),modified=exactInstant(row.sourceModifiedAt);
  if(prior?.modifiedAt!==null&&prior?.modifiedAt!==undefined&&(modified===null||modified<prior.modifiedAt)){
   operations.push({id:row.invoiceId,action:'stale'});continue;
  }
  if(!managementEligible(row,end)||!isImportInvoiceDate(row.invoiceDate,end)){
   excluded.push({id:row.invoiceId,reason:row.emailed!==true?'not-emailed':row.status==='void'?'void':'outside-invoice-date-range'});
   operations.push({id:row.invoiceId,action:!prior&&(!row.invoiceDate||row.invoiceDate<'2026-10-01'||row.invoiceDate>end)?'skip':'exclude'});continue;
  }
  eligible.push(row.invoiceId);
  const catalog=scenario.catalog(row.currency);
  const lines=row.lineItems?.map(line=>({...line,sku:line.sku||(line.productId?catalog.skuByItemId?.get(line.productId):null)||null}))??null;
  const view=operationalView(row,lines,catalog);views.push(view);
  const mapping=identity.tenant.previewAttribution(token,scenario.tenantId,row.sourceSalespersonId);
  if(!mapping.status.startsWith('approved-'))unmappedSalespeople++;
  operations.push({id:row.invoiceId,action:!prior?'insert':prior.active&&JSON.stringify(prior.snapshot)===JSON.stringify(row)?'unchanged':'update'});
 }
 const summary=summarizeOperational(views);
 return {source:'synthetic',writes:0,providerRequests:0,basis:'operational',eligible:eligible.sort(),excluded,duplicateCount,operations,
  count:summary.count,summaries:summary.summaries,missingSku:views.filter(v=>v.skuUnresolved).length,
  missingCost:views.filter(v=>v.cost===null).length,unmappedSalespeople,checkpoint:{...scenario.checkpoint}};
}
