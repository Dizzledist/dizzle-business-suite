import type { DatabaseSync } from 'node:sqlite';
import { isAbsolute } from 'node:path';
import { existsSync } from 'node:fs';
import { DatabaseSync as ReadOnlyDatabase } from 'node:sqlite';
import { ApiError } from '../../workflow';
import type { FinancialSource } from '../../../shared/tenant-authorization';
import { sourceSchema } from '../auth/tenant-authorization';
import { outsideCheckout } from '../zoho/config';
import { openReportingDatabase } from './database';
export interface SourceBoundFinancialStore {db:DatabaseSync;source:Readonly<FinancialSource>}
export function openBoundReportingStore(path:string,input:unknown,authorizeLive?:()=>void):SourceBoundFinancialStore {
 const source=sourceSchema.parse(input);
 if(source.tenantId==='demo-o1')throw new ApiError(403,'Demo staging is forbidden.');
 if(source.kind==='live'){if(!authorizeLive)throw new ApiError(403,'Live storage authorization required.');authorizeLive();}
 if(path!==':memory:'&&(!isAbsolute(path)||!outsideCheckout(process.cwd(),path)))throw new ApiError(403,'Use an absolute private staging path outside the checkout.');
 if(path!==':memory:'&&existsSync(path)){
  const prior=new ReadOnlyDatabase(path,{readOnly:true});
  try{
   const hasHeader=prior.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='reporting_source_boundary'").get();
   if(!hasHeader&&Number(prior.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get()?.count)>0)
    throw new ApiError(409,'An existing unbound database cannot be reclassified as staging.');
   if(hasHeader){const h=prior.prepare('SELECT * FROM reporting_source_boundary WHERE singleton=1').get();
    if(!h||h.tenant_id!==source.tenantId||h.source_kind!==source.kind||h.organization_id!==source.organizationId||h.connection_reference!==source.connectionReference)
     throw new ApiError(403,'Financial source store mismatch.');}
  }finally{prior.close();}
 }
 const db=openReportingDatabase(path);
 try{
  const boundary=db.prepare('SELECT * FROM reporting_source_boundary WHERE singleton=1').get();
  if(!boundary){
   if(Number(db.prepare('SELECT COUNT(*) AS count FROM reporting_invoices').get()?.count)!==0)
    throw new ApiError(409,'An existing reporting store cannot be reclassified as staging.');
   db.prepare('INSERT INTO reporting_source_boundary VALUES(1,?,?,?,?)').run(source.tenantId,source.kind,source.organizationId,source.connectionReference);
  }else if(boundary.tenant_id!==source.tenantId||boundary.source_kind!==source.kind||boundary.organization_id!==source.organizationId||
   boundary.connection_reference!==source.connectionReference)throw new ApiError(403,'Financial source store mismatch.');
  return {db,source:Object.freeze(source)};
 }catch(error){db.close();throw error;}
}
