import {z} from 'zod';
import {readJsonBody} from '../../http-body';
import type {LiveCrm} from '../crm-live';
import {crmDemoApi,crmLiveApi} from '../../../shared/crm-demo';
import {demoCrmRoute} from '../crm-demo-routes';
import type {DemoCrm} from '../crm-demo';
import {companySetupApi} from '../../../shared/company-setup';
import {companySetupRoute,organizationContextCookie,requestedOrganization,type CompanySetupService} from './company-setup';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { passwordAuthApi, salesAuthApi, type SalesSessionView } from '../../../shared/sales-auth';
import { reportingApi } from '../../../shared/reporting';
import { salesCrmApiWorkspace } from '../../../shared/sales-crm';
import { ApiError } from '../../workflow';
import type { SyntheticReporting } from '../reporting/demo';
import { getScopedReporting } from '../reporting/routes';
import type { SalesIdentityStore } from './store';
import { csrfToken, hasSessionMutationProtection, requestSession, sessionCookie } from './sessions';
import { changeOwnPassword, managePasswordEmployee } from './password-routes';
import { manageZohoBinding, zohoBindingApi } from './zoho-binding';
import { reconciliationApi } from '../../../shared/reconciliation';
import { getReconciliation } from '../reporting/reconciliation';
import type { PasswordAuth } from './passwords';
import { isTenantAuthorizationEnabled } from '../../../shared/tenant-authorization';
import { evidenceApi, methodsApi, isHistoricalEvidenceEnabled } from '../../../shared/historical-evidence';
import { reportingMethod } from '../reporting/methods';
import { evidenceRoute } from '../reporting/documents';
import {operationalImportApi,isOperationalImportPanelEnabled} from '../../../shared/operational-import';
import {operationalImportRoute} from '../reporting/import-routes';
import type {OperationalImportService} from '../reporting/import-service';
import { managementApi,isManagementEngineEnabled } from '../../../shared/management-engine';
import { managementRoute,managementMethod,type ManagementContext } from '../reporting/management-routes';

export async function getAuthenticatedSalesCrm(
  req: IncomingMessage, res: ServerResponse, url: URL, identity: SalesIdentityStore | undefined,
  reporting: SyntheticReporting | undefined, origins: readonly string[],
  passwordMode: boolean, passwords?: PasswordAuth,management?:ManagementContext,imports?:OperationalImportService,reportingDisabled=false,companySetup?:CompanySetupService,demoCrm?:DemoCrm,liveCrm?:LiveCrm,
) {
  if (!identity) throw new ApiError(503, 'Company sign-in is unavailable.');
  if (req.headers['x-demo-identity'] !== undefined) throw new ApiError(401, 'Company sign-in required.');
  const token = requestSession(req);
  const logout = req.method === 'POST' && url.pathname === salesAuthApi + '/logout';
  const importReadOnly=[operationalImportApi,operationalImportApi+'/approval-packet',operationalImportApi+'/review-exceptions',operationalImportApi+'/dry-run',operationalImportApi+'/reconcile'].includes(url.pathname);
  const user = identity.resolveSession(token, !logout&&!importReadOnly);
  if (!token || !user || user.password_authenticated !== Number(passwordMode)) throw new ApiError(401, 'Company sign-in required.');

  if (logout) {
    if (url.search || req.headers['transfer-encoding'] || Number(req.headers['content-length'] ?? 0) !== 0 ||
        !hasSessionMutationProtection(req, token, origins)) throw new ApiError(403, 'Logout request could not be verified.');
    identity.logout(token);
    res.setHeader('Set-Cookie', companySetup||identity.tenant.liveCompanyConfigured()?[sessionCookie(null),organizationContextCookie(null)]:sessionCookie(null));
    return { signedOut: true };
  }

  const selected=requestedOrganization(req);
  const crmActor={...user,crmSession:token};
  const context=()=>identity.tenant.organizationContext(token,selected);
  if(identity.tenant.liveCompanyConfigured()&&url.pathname===companySetupApi+'/context'){
    if(req.method!=='GET'||url.search)throw new ApiError(400,'Invalid company context request.');
    return context();
  }
  if(identity.tenant.liveCompanyConfigured()&&url.pathname===companySetupApi+'/context/select'){
    if(req.method!=='POST'||url.search||!hasSessionMutationProtection(req,token,origins))throw new ApiError(403,'Company request could not be verified.');
    const body=z.object({organizationId:z.string().min(1).max(80)}).strict().parse(await readJsonBody(req));
    const result=identity.tenant.organizationContext(token,body.organizationId);
    if(!result.selectedOrganization)throw new ApiError(403,'Active approved company membership required.');
    res.setHeader('Set-Cookie',organizationContextCookie(result.selectedOrganization));return result;
  }
  if(url.pathname===crmLiveApi||url.pathname.startsWith(crmLiveApi+'/')){
    if(!passwordMode||!liveCrm||selected!==liveCrm.policy.plan.source.tenantId||context().selectedOrganization!==selected)
      throw new ApiError(403,'Select an approved company workspace.');
    if(url.pathname===crmLiveApi+'/home'&&req.method==='GET'&&!url.search)return liveCrm.home(crmActor);
    if(url.pathname===crmLiveApi+'/profiles/read'){
      if(req.method!=='POST'||url.search||!hasSessionMutationProtection(req,token,origins))throw new ApiError(403,'Customer read request could not be verified.');
      z.object({}).strict().parse(await readJsonBody(req));return liveCrm.readProfiles(crmActor);
    }
    return demoCrmRoute(req,url,user,token,liveCrm.crm,origins,identity,crmLiveApi);
  }
  if(url.pathname===crmDemoApi||url.pathname.startsWith(crmDemoApi+'/')){
    if(!passwordMode)throw new ApiError(403,'Company password sign-in required.');
    if(identity.tenant.liveCompanyConfigured()&&context().selectedOrganization!=='demo-o1')throw new ApiError(403,'Select the demo organization for sample data.');
    return demoCrmRoute(req,url,user,token,demoCrm,origins,identity);
  }
  if(url.pathname===companySetupApi||url.pathname.startsWith(companySetupApi+'/')){
    if(!passwordMode)throw new ApiError(403,'Company password sign-in required.');
    return companySetupRoute(req,res,url,token,companySetup,origins);
  }

  if(reportingDisabled&&!(imports&&isOperationalImportPanelEnabled(process.env)&&
    (url.pathname===operationalImportApi||url.pathname.startsWith(operationalImportApi+'/')))&&
    [reportingApi,methodsApi,evidenceApi,reconciliationApi,managementApi,operationalImportApi].some(path=>url.pathname===path||url.pathname.startsWith(path+'/')))
    throw new ApiError(503,'Financial reports are unavailable during account maintenance.');

  if(url.pathname===operationalImportApi||url.pathname.startsWith(operationalImportApi+'/')){
    if(!passwordMode)throw new ApiError(403,'Company password session required.');
    return operationalImportRoute(req,url,token,imports,origins);
  }
  if (url.pathname === managementApi || url.pathname.startsWith(managementApi+'/')) {
    if(!passwordMode)throw new ApiError(403,'Company password session required.');
    return managementRoute(req,url,identity,token,management,origins);
  }
  if (url.pathname === methodsApi && url.searchParams.get('basis')==='operational' && management && isManagementEngineEnabled(process.env)) {
    if(!passwordMode||req.method!=='GET')throw new ApiError(403,'Company password session required.');
    return managementMethod(identity,token,management,url);
  }

  if (url.pathname === methodsApi || url.pathname === evidenceApi || url.pathname.startsWith(evidenceApi + '/')) {
    if (!isHistoricalEvidenceEnabled(process.env)) throw new ApiError(404, 'Route not found.');
    if (!passwordMode || user.role !== 'admin') throw new ApiError(403, 'Password administrator access required.');
    if (url.pathname === methodsApi) {
      if (req.method !== 'GET') throw new ApiError(404, 'Route not found.');
      return reportingMethod(url, reporting, user.organization_id);
    }
    return evidenceRoute(req, url, reporting, { tenant: user.organization_id, id: user.id },
      hasSessionMutationProtection(req, token, origins));
  }

  if (url.pathname === zohoBindingApi || url.pathname === zohoBindingApi + '/mapping') {
    if (!passwordMode) throw new ApiError(403, 'Password administrator access required.');
    return manageZohoBinding(req, url, token, identity, origins);
  }
  if (url.pathname === reconciliationApi) {
    if (!passwordMode || user.role !== 'admin') throw new ApiError(403, 'Password administrator access required.');
    if (req.method !== 'GET') throw new ApiError(404, 'Route not found.');
    return getReconciliation(url, reporting, user.organization_id);
  }

  if (passwords && req.method === 'POST' && url.pathname === passwordAuthApi + '/change') {
    return changeOwnPassword(req, res, url, token, passwords, origins);
  }
  if (passwords && req.method !== 'GET' && url.pathname.startsWith(salesAuthApi + '/admin/users')) {
    if (user.role !== 'admin') throw new ApiError(403, 'Administrator access required.');
    return managePasswordEmployee(req, url, token, identity, origins);
  }
  if (req.method !== 'GET') throw new ApiError(404, 'Route not found.');
  if (url.pathname === salesAuthApi + '/session' && !url.search) {
    const result: SalesSessionView = {
      displayName: user.name,
      ...(passwordMode&&imports&&isOperationalImportPanelEnabled(process.env)&&imports.canReview(token)?{operationalImportEnabled:true}:{}), role: user.role, csrfToken: csrfToken(token), expiresAt: new Date(user.expires_at).toISOString(),
      ...(passwordMode ? { email: user.email } : {}),
    };
    return result;
  }
  if (url.pathname === salesAuthApi + '/admin' && !url.search) return identity.directory(token, passwordMode);
  if (url.pathname === salesCrmApiWorkspace) {
    return {
      displayName: user.name,
      ...(reportingDisabled?{reportingDisabled:true}:{}),
      ...(demoCrm?.canAccess(user)&&(!identity.tenant.liveCompanyConfigured()||context().selectedOrganization==='demo-o1')?{demoWorkspaceEnabled:true}:{}),
      ...(identity.tenant.liveCompanyConfigured()?{companySwitchingEnabled:true,selectedOrganization:context().selectedOrganization,
        liveWorkspaceEnabled:!!liveCrm&&selected===liveCrm.policy.plan.source.tenantId&&context().selectedOrganization===selected&&liveCrm.canAccess(crmActor),
        liveWorkspaceBlocked:context().selectedOrganization===null||context().selectedOrganization!=='demo-o1'&&(!liveCrm||!liveCrm.canAccess(crmActor)),
        liveAccessExpiresAt:liveCrm?new Date(liveCrm.policy.plan.expiresAt).toISOString():undefined}:{}),
      ...(passwordMode&&companySetup?.canReview(token)?{companySetupEnabled:true}:{}),
      ...(passwordMode&&imports&&isOperationalImportPanelEnabled(process.env)&&imports.canReview(token)?{operationalImportEnabled:true}:{}),
      ...(passwordMode && isTenantAuthorizationEnabled(process.env) && identity.tenant.canReview(token) ? {tenantAuthorizationEnabled:true} : {}),
      ...(passwordMode && user.role === 'admin' && isHistoricalEvidenceEnabled(process.env) ? { historicalEvidenceEnabled: true } : {}),
      integrations: { zohoInventory: 'not-configured', shipStation: 'not-configured' },
    };
  }
  if (url.pathname === reportingApi || url.pathname === reportingApi + '/products' ||
      url.pathname.startsWith(reportingApi + '/invoices/')) {
    return getScopedReporting(url, reporting, identity.reportingScope(user), passwordMode);
  }
  throw new ApiError(404, 'Route not found.');
}
