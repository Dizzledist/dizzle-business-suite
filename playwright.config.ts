import { defineConfig } from '@playwright/test';
import { isSalesAuthEnabled, isSalesPasswordEnabled } from './shared/sales-auth';
import { localPorts } from './shared/local-ports';

const liveCrmFixtures=process.env.DIZZLE_E2E_LIVE_CRM==='true';
const usabilityFixtures=process.env.DIZZLE_E2E_USABILITY==='true';
const controlledImportFixtures = process.env.DIZZLE_E2E_CONTROLLED_IMPORT === 'true';
const companyFixtures = process.env.DIZZLE_E2E_COMPANY === 'true';
const guardedFixtures = process.env.DIZZLE_E2E_GUARDED === 'true';
const authFixtures = isSalesAuthEnabled(process.env) && !!process.env.DIZZLE_E2E_IDENTITY_DB;
const passwordFixtures = isSalesPasswordEnabled(process.env) && process.env.DIZZLE_E2E_PASSWORD === 'true';
const { web, api } = localPorts(process.env);
const webOrigin = 'http://127.0.0.1:' + web;
export default defineConfig({
  testDir: './tests/browser', workers: 1, fullyParallel: false,
  ...(liveCrmFixtures?{testMatch:['**/live-crm.spec.ts','**/workflow.spec.ts']}:usabilityFixtures?{testMatch:['**/usability.spec.ts','**/workflow.spec.ts']}:controlledImportFixtures?{testMatch:['**/controlled-import.spec.ts','**/workflow.spec.ts']}:companyFixtures?{testMatch:['**/company-setup.spec.ts','**/workflow.spec.ts']}:guardedFixtures?{testMatch:['**/guarded-cutover.spec.ts','**/workflow.spec.ts']}:{testIgnore:['**/live-crm.spec.ts','**/usability.spec.ts','**/guarded-cutover.spec.ts','**/company-setup.spec.ts','**/controlled-import.spec.ts']}),
  use: { baseURL: webOrigin, trace: 'retain-on-failure' },
  webServer: [
    {
      command: liveCrmFixtures ? 'node --import tsx tests/browser/live-crm-server.ts' : usabilityFixtures ? 'node --import tsx tests/browser/usability-server.ts' : controlledImportFixtures ? 'node --import tsx tests/browser/controlled-import-server.ts' : companyFixtures ? 'node --import tsx tests/browser/company-server.ts' : guardedFixtures ? 'node --import tsx tests/browser/guarded-server.ts' : passwordFixtures ? 'node --import tsx tests/browser/password-server.ts'
        : authFixtures ? 'node --import tsx tests/browser/auth-server.ts' : 'npm run dev:api',
      url: 'http://127.0.0.1:' + api + '/api/health', env: { NODE_ENV: 'test' },
      reuseExistingServer: false, timeout: 60_000,
    },
    { command: 'npm run dev:web', url: webOrigin + '/api/health', env: { CI: 'true' }, reuseExistingServer: false, timeout: 60_000 },
  ],
});
