import {inspectDatabaseHeader,sameDatabaseFile} from './database-files';
import {databaseUsers,type DatabaseUserProbe} from './database-ownership';
export function databasePreflight(identityPath:string,reportingPath:string,probe:DatabaseUserProbe=databaseUsers){
 const identity=inspectDatabaseHeader(identityPath),reporting=inspectDatabaseHeader(reportingPath);
 const identityUsers=identity.exists?probe(identity.path):{status:'unknown' as const,processIds:[]};
 const reportingUsers=reporting.exists?probe(reporting.path):{status:'unknown' as const,processIds:[]};
 const blockers:string[]=[];
 if(identity.issue)blockers.push(identity.issue);
 if(![2,5].includes(identity.schemaVersion??-1))blockers.push('unexpected-identity-version');
 if(identity.journalFormat!=='rollback'||identity.sidecars.length)blockers.push('identity-not-standalone');
 if(identityUsers.status!=='unused')blockers.push(identityUsers.status==='unknown'?'identity-ownership-unknown':'identity-in-use');
 try{if(sameDatabaseFile(identityPath,reportingPath))blockers.push('identity-reporting-path-conflict');}catch{blockers.push('path-comparison-unavailable');}
 return {inspectionOnly:true,sqliteConnectionsOpened:0,sidecarsCreated:false,
  identity:{...identity,users:identityUsers,requiredMigrations:identity.schemaVersion===2?['003-zoho-binding.sql','004-tenant-authorization.sql','005-import-workload.sql']:[]},
  reporting:{...reporting,users:reportingUsers,requiredRuntimeVersion:7,openedByIdentityMaintenance:false},
  identityCandidateReady:blockers.length===0,blockers,
  identityKindVerified:false,executionPermitted:false,
  reason:'Preflight cannot authorize changes. Approved backup, exact plan and identity schema validation are still required.',
  caveat:'Headers do not prove database kind; WAL or active writers can make header versions stale. File reads may affect OS access metadata, never SQLite journals.'};
}
