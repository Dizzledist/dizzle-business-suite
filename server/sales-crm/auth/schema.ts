import type {DatabaseSync} from 'node:sqlite';
export const identityVersion=5;
export const identityMigrationNames=['001-identity.sql','002-password-credentials.sql','003-zoho-binding.sql','004-tenant-authorization.sql','005-import-workload.sql'] as const;
export const identityMigrations=identityMigrationNames.map(name=>new URL('./migrations/'+name,import.meta.url));
export const legacyIdentityTables=['sales_users','sales_user_zoho_mappings','sales_sessions','sales_identity_audit',
 'sales_password_credentials','sales_password_actions','sales_password_reset_requests','sales_password_rate_limits'] as const;
export function assertIdentitySchema(db:DatabaseSync,version:number){
 const tables=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row=>String(row.name)));
 const needed=version===2?legacyIdentityTables:[...legacyIdentityTables,'sales_zoho_bindings','sales_organizations','sales_memberships',
  'sales_salesperson_owners','sales_tenant_audit','sales_binding_events','sales_source_salespeople','sales_financial_workloads','sales_import_workload_context'];
 if(![2,5].includes(version)||needed.some(name=>!tables.has(name))||[...tables].some(name=>name.startsWith('reporting_')))
  throw Error('Configured file is not compatible password identity storage.');
 const columns=(table:string)=>new Set(db.prepare('PRAGMA table_info('+table+')').all().map(row=>String(row.name)));
 if(!columns('sales_sessions').has('password_authenticated')||
  ['user_id','login_email','password_hash'].some(name=>!columns('sales_password_credentials').has(name)))
  throw Error('Password identity structure is incomplete.');
}
