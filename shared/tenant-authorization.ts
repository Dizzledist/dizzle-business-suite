import { isSalesCrmEnabled } from './sales-crm';
import type { SalesRole } from './sales-auth';

export const tenantBindingApi = '/api/sales-crm/auth/admin/zoho-binding';
export const financialCapabilities = ['dashboard','invoices','detail','products','pdf','payments','search','reconciliation','export','sync'] as const;
export type FinancialCapability = typeof financialCapabilities[number];
export type SourceKind = 'synthetic' | 'live';
export interface FinancialSource {
  tenantId: string; organizationId: string; connectionReference: string; kind: SourceKind;
}
export interface TenantBindingView {
  tenantId: string; organizationId: string; eligible: boolean;
  state: 'unconfigured' | 'approved' | 'revoked'; revision: number; liveAccess: false;
  review?: {
    name: string; kind: 'unclassified' | SourceKind; connectionReference: string;
    approvedBy: string | null; approvedAt: string | null; revokedBy: string | null; revokedAt: string | null;
    authorizedEmployeeCount: number; mappedSalespersonCount: number; unmappedSalespersonCount: number;
    members: {id:string;name:string;role:SalesRole;team:string|null;status:string;credentialReady:boolean;salespersonId:string|null;mappingRevision:number}[];
    unmappedSalespersonIds: string[];
    history: {revision:number;state:string;actorId:string;at:string;reference:string;kind:string}[];
  };
}
export function isTenantAuthorizationEnabled(env: Record<string,string|undefined>) {
  return isSalesCrmEnabled(env) && env.SALES_TENANT_AUTHORIZATION_ENABLED === 'true';
}
