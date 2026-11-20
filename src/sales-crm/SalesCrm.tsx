import { useEffect, useState, type ReactNode } from 'react';
import type { SalesSessionView } from '../../shared/sales-auth';
import { salesCrmApiWorkspace, salesCrmPath, type SalesCrmWorkspace } from '../../shared/sales-crm';
import { requestSales, salesCrmSessionEnabled } from './access';
import { CompanyAccess, UserDirectory } from './CompanyAccess';
import { AccountPassword } from './PasswordAccess';
import { Dashboard, DashboardCard } from './Dashboard';
import { sections } from './sections';
import { SalesReporting } from './Reporting';
import { RevenueReconciliation } from './Reconciliation';
import { HistoricalReportingModes } from './HistoricalReportingModes';
import {ImportPreflight} from './ImportPreflight';
import { TenantBindingReview } from './TenantBindingReview';
import { CompanySetup } from './CompanySetup';
import {crmLiveApi} from '../../shared/crm-demo';
import {CompanyPicker} from './CompanyPicker';
import { DemoWorkspace } from './DemoWorkspace';
import { HistoricalEvidence } from './HistoricalEvidence';

type Access =
  | { status: 'loading' }
  | { status: 'denied' }
  | { status: 'error' }
  | { status: 'ready'; workspace: SalesCrmWorkspace };

const integrationStatus = { 'not-configured': 'Not configured' };
const reconciliationSection = { path: salesCrmPath + '/reconciliation', label: 'Revenue reconciliation', icon: '≋' };
const evidenceSection = { path: salesCrmPath + '/evidence', label: 'Historical evidence', icon: '▤' };
const userSection = { path: salesCrmPath + '/users', label: 'User management', icon: '◎' };
const accountSection = { path: salesCrmPath + '/account', label: 'Account settings', icon: '⚙' };

function Notice({ heading }: { heading: string }) {
  return (
    <main className="sales-crm-notice">
      <h1>{heading}</h1>
      <a className="sales-crm-link" href="/">Return to invoice workflow</a>
    </main>
  );
}

function Workspace({ section, session, controls }: {
  section: typeof sections[number]; session?: SalesSessionView; controls?: ReactNode;
}) {
  const [access, setAccess] = useState<Access>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await requestSales(salesCrmApiWorkspace, { signal: controller.signal });
        if ([401, 403, 404].includes(response.status)) {
          if (!controller.signal.aborted) setAccess({ status: 'denied' });
          return;
        }
        if (!response.ok) throw new Error('Workspace request failed.');
        const workspace: SalesCrmWorkspace = await response.json();
        if (!controller.signal.aborted) setAccess({ status: 'ready', workspace });
      } catch {
        if (!controller.signal.aborted) setAccess({ status: 'error' });
      }
    }

    function recheckRestoredPage(event: PageTransitionEvent) {
      if (event.persisted) {
        setAccess({ status: 'loading' });
        setAttempt(value => value + 1);
      }
    }

    void load();
    window.addEventListener('pageshow', recheckRestoredPage);
    return () => {
      controller.abort();
      window.removeEventListener('pageshow', recheckRestoredPage);
    };
  }, [attempt]);

  const liveExpiry=access.status==='ready'&&access.workspace.liveWorkspaceEnabled?access.workspace.liveAccessExpiresAt:undefined;
  useEffect(()=>{
    if(!liveExpiry)return;
    const check=()=>{if(Date.now()>=Date.parse(liveExpiry)){setAccess({status:'loading'});setAttempt(v=>v+1);}};
    const timer=setTimeout(check,Math.max(0,Date.parse(liveExpiry)-Date.now()));
    window.addEventListener('focus',check);return()=>{clearTimeout(timer);window.removeEventListener('focus',check);};
  },[liveExpiry]);
  if (access.status === 'loading') return <div className="sales-crm-notice" role="status">Loading workspace…</div>;
  if (access.status === 'denied') return <Notice heading="Workspace unavailable" />;
  if (access.status === 'error') return (
    <main className="sales-crm-notice">
      <h1>Workspace could not load</h1>
      <p role="alert">The local API request failed.</p>
      <button onClick={() => { setAccess({ status: 'loading' }); setAttempt(value => value + 1); }}>Retry</button>
    </main>
  );
  const { displayName, integrations } = access.workspace;
  const liveEnabled=access.workspace.liveWorkspaceEnabled===true;
  const blocked=access.workspace.liveWorkspaceBlocked===true;
  const demoEnabled=access.workspace.demoWorkspaceEnabled===true||liveEnabled;
  const financialDisabled=access.workspace.reportingDisabled===true;
  const dashboard = section.path === salesCrmPath;
  const settings = section.path === salesCrmPath + '/settings';
  const reports = section.path === salesCrmPath + '/reports';
  const users = section.path === userSection.path;
  const account = section.path === accountSection.path;
  const reconciliation = section.path === reconciliationSection.path;
  const evidence = section.path === evidenceSection.path;
  const historicalEnabled = !!access.workspace.historicalEvidenceEnabled && session?.role === 'admin';
  const importReviewEnabled=!!access.workspace.operationalImportEnabled&&!!session?.email;
  const tenantReviewEnabled = !!access.workspace.tenantAuthorizationEnabled && !!session?.email;
  const standardNavigation = !session ? sections : session.role === 'admin' ? [...sections, userSection]
    : sections.filter(item => item.path !== salesCrmPath + '/settings' || tenantReviewEnabled || importReviewEnabled);
  const baseNavigation = session?.email ? [...standardNavigation, accountSection,
    ...(session.role === 'admin' ? [reconciliationSection, ...(historicalEnabled ? [evidenceSection] : [])] : [])] : standardNavigation;
  const navigation=demoEnabled?baseNavigation.filter(item=>!['/sales/assistant','/sales/field-sales','/sales/reconciliation','/sales/evidence'].includes(item.path)):baseNavigation.filter(item=>item.path!=='/sales/invoices');
  if (evidence && (!historicalEnabled || !session?.email)) return <Notice heading="Historical evidence unavailable" />;
  if (reconciliation && (!session?.email || session.role !== 'admin')) return <Notice heading="Administrator access required" />;
  if (account && !session?.email) return <Notice heading="Account settings unavailable" />;
  if (session && session.role !== 'admin' && (users || (settings && !tenantReviewEnabled && !importReviewEnabled))) return <Notice heading="Administrator access required" />;

  return (
    <div className={'sales-crm-shell'+(demoEnabled?' crm-demo-shell':'')}>
      <aside className="sales-crm-sidebar">
        <a className="brand" href="/" aria-label="Dizzle home"><span className="brand-mark">d.</span> DIZZLE</a>
        <p className="eyebrow">SALES CRM</p>
        <nav aria-label="Sales CRM sections">
          {navigation.map(item => (
            <a key={item.path} href={item.path} aria-current={item.path === section.path ? 'page' : undefined}>
              <span aria-hidden="true">{item.icon}</span>{item.label}
            </a>
          ))}
        </nav>
        <a className="sales-crm-link" href="/">← Invoice workflow</a>
      </aside>
      <main className="sales-crm-page">
        <header className="sales-crm-header">
          <p className="eyebrow">LOCAL DEVELOPMENT</p>
          <h1>{dashboard ? 'Sales Dashboard' : section.label}</h1>
          <p>Viewing as {displayName}. {liveEnabled?'Dizzle Distribution · Live read-only Operational Sales.':demoEnabled?'Demo workspace · Sample data, not actual Dizzle revenue.':financialDisabled?'Financial reporting is currently unavailable.':'This local workspace uses synthetic data.'}</p>
          {controls}
          {access.workspace.companySwitchingEnabled&&session&&<CompanyPicker session={session}/>}
          {liveEnabled&&<p>Live display approval expires {new Date(access.workspace.liveAccessExpiresAt!).toLocaleString()}. No automatic import is enabled.</p>}
          {blocked&&<p role="alert">This company workspace is unavailable. Current approval and a verified employee assignment are required. Select the demo organization to use sample data.</p>}
        </header>
        {!blocked&&!demoEnabled&&financialDisabled&&(dashboard||reports||reconciliation||evidence)&&<section className="sales-crm-notice" role="status">Financial reports are unavailable during account maintenance.</section>}
        {!demoEnabled&&!financialDisabled&&(dashboard && historicalEnabled ? <HistoricalReportingModes /> : (dashboard || reports) && <SalesReporting dashboard={dashboard} />)}
        {!demoEnabled&&dashboard&&!financialDisabled && <Dashboard />}
        {demoEnabled&&session&&(dashboard||['leads','customers','pipeline','tasks','invoices','reports'].some(p=>section.path==='/sales/'+p))&&<DemoWorkspace key={access.workspace.selectedOrganization??'demo'} apiBase={liveEnabled?crmLiveApi:undefined} live={liveEnabled} section={section.path.replace(/^\/sales\/?/,'')} session={session}/>}
        {settings && (
          <section className="sales-crm-group" aria-label="Integrations">
            <h2>Integrations</h2>
            <div className="sales-crm-cards">
              <DashboardCard title="Zoho Inventory" status={access.workspace.companySetupEnabled?'Company access configuration':integrationStatus[integrations.zohoInventory]} detail={access.workspace.companySetupEnabled?'Manage the existing read-only authorization below.':'Invoice and purchase data are pending.'} />
              <DashboardCard title="ShipStation" status={integrationStatus[integrations.shipStation]} detail="Shipment data is pending." />
            </div>
          </section>
        )}
        {settings&&access.workspace.companySetupEnabled&&session&&<CompanySetup session={session} live={liveEnabled}/>}
        {settings && access.workspace.tenantAuthorizationEnabled && session && <TenantBindingReview session={session} />}
        {settings&&importReviewEnabled&&session&&<ImportPreflight session={session}/>}
        {users && session && <UserDirectory session={session} />}
        {account && session && <AccountPassword session={session} />}
        {reconciliation&&!financialDisabled && <RevenueReconciliation />}
        {evidence&&!financialDisabled && session && <HistoricalEvidence session={session} />}
        {!blocked && !demoEnabled && !dashboard && !reports && !users && !account && !reconciliation && !evidence && (
          <section className="panel sales-crm-card">
            <h2>Development placeholder</h2>
            <p>{section.label} functionality is planned for a future phase.</p>
          </section>
        )}
      </main>
    </div>
  );
}

export default function SalesCrm() {
  const path = window.location.pathname.replace(/\/$/, '');
  const section = sections.find(item => item.path === path) ??
    (salesCrmSessionEnabled ? [userSection, accountSection, reconciliationSection, evidenceSection].find(item => item.path === path) : undefined);
  if (!section) return <Notice heading="Page unavailable" />;
  if (!salesCrmSessionEnabled) return <Workspace section={section} />;
  return <CompanyAccess>{(session, controls) => <Workspace section={section} session={session} controls={controls} />}</CompanyAccess>;
}
