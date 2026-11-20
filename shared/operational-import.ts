import {isSalesCrmEnabled} from './sales-crm';
export const operationalImportApi='/api/sales-crm/operational-import';
export function isOperationalImportPanelEnabled(env:Record<string,string|undefined>){
 return isSalesCrmEnabled(env)&&env.SALES_OPERATIONAL_IMPORT_PANEL_ENABLED==='true';
}
export interface ImportReadiness {
 source:'readiness';organizationId:'821729823';internalOrganization:string|null;bindingState:string;
 liveImportEnabled:boolean;canExecute:boolean;blockers:string[];connection:string;
 from:'2026-10-01';through:string;limits:{recordsPerChunk:number;pagesPerChunk:number;requestsPerChunk:number}|null;
 lastSuccessfulSync:string|null;checkpoint:number|null;processed:number|null;skipped:number|null;awaitingReview:number|null;
 errors:string[];coverage:string;freshness:string;reconciliation:string;planId:string|null;paused:boolean;
 chunkBudget?:{used:number;maximum:number};
 executionBatchLimit?:number;
}
export interface ImportDryRun {
 source:'synthetic';writes:0;providerRequests:0;basis:'operational';eligible:string[];excluded:{id:string;reason:string}[];
 duplicateCount:number;operations:{id:string;action:'insert'|'update'|'unchanged'|'exclude'|'stale'|'skip'}[];
 count:number;summaries:{currency:string;sales:number;cost:number;profit:number;margin:number;matchedCount:number}[];
 missingSku:number;missingCost:number;unmappedSalespeople:number;checkpoint:{nextPage:number;remaining:number;initialDone:boolean};
}
