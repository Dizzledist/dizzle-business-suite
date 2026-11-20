import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';
import {openSalesIdentity} from '../../server/sales-crm/auth/store';
import {createPasswordAuth} from '../../server/sales-crm/auth/passwords';
import {saveSalesperson} from '../../server/sales-crm/reporting/database';
import {openDemoCrm} from '../../server/sales-crm/crm-demo';
import {samplePassword,samplePasswordEmail} from '../fixtures/password-browser';
if(process.env.NODE_ENV!=='test'||process.env.DIZZLE_E2E_USABILITY!=='true'||process.env.SALES_IDENTITY_DATABASE_PATH||process.env.SALES_CRM_DEMO_ROOT)
 throw Error('Usability browser fixture requires explicit test mode without external paths.');
const folder=realpathSync(mkdtempSync(join(tmpdir(),'dizzle-usability-browser-'))),path=join(folder,'identity.sqlite');
const identity=openSalesIdentity(path),passwords=await createPasswordAuth(identity);
const setup=identity.bootstrapPasswordAdministrator('demo-o1',{name:'Sample Password Admin',email:samplePasswordEmail,department:'sales',team:'north'});
await passwords.redeem(samplePasswordEmail,setup.code,samplePassword);
const admin=await passwords.login(samplePasswordEmail,samplePassword),demo=await openDemoCrm(identity,folder);
for(const [name,role,team,source] of [['North Sales','sales_rep','north','1'],['South Sales','sales_rep','south','2'],['North Manager','sales_manager','north','']] as const){
 const email=name.toLowerCase().replaceAll(' ','-')+'@example.test',issued=identity.invitePasswordEmployee(admin,{name,email,role,team,department:'sales'});
 await passwords.redeem(email,issued.code,samplePassword);
 const user=identity.directory(admin,true).users.find(u=>u.email===email)!;
 if(source){identity.setZohoMapping(admin,user.id,{salespersonId:source,verificationReference:'fictional-browser-source-map'});
  saveSalesperson(demo.db,'demo-o1',source,user.id,name);
  demo.db.prepare('UPDATE crm_contacts SET owner_id=? WHERE id=?').run(user.id,source);}
}
demo.db.close();identity.close();
Object.assign(process.env,{NODE_ENV:'development',SALES_CRM_ENABLED:'true',SALES_CRM_AUTH_ENABLED:'true',SALES_CRM_PASSWORD_ENABLED:'true',
 SALES_DATABASE_STARTUP_MODE:'controlled',SALES_IDENTITY_DATABASE_PATH:path,SALES_REPORTING_ENABLED:'false',SALES_CRM_DEMO_MODE:'true',SALES_CRM_DEMO_ROOT:folder,
 ZOHO_ENABLED:'false',SALES_COMPANY_SETUP_ENABLED:'false',SALES_ZOHO_LIVE_IMPORT_ENABLED:'false',SALES_OPERATIONAL_IMPORT_PANEL_ENABLED:'false',
 SALES_TENANT_AUTHORIZATION_ENABLED:'false',SALES_MANAGEMENT_ENGINE_ENABLED:'false',SALES_HISTORICAL_EVIDENCE_ENABLED:'false',SALES_CONTROLLED_IMPORT_APPROVAL_PATH:'',
 SALES_ZOHO_TENANT_ID:'',SALES_ZOHO_APPROVAL_REFERENCE:'',SALES_TENANT_PROVISIONING_APPROVAL_REFERENCE:'',SALES_TENANT_PROVISIONING_PLAN_DIGEST:''});
process.on('exit',()=>{if(dirname(folder)===realpathSync(tmpdir())&&basename(folder).startsWith('dizzle-usability-browser-'))
 try{rmSync(folder,{recursive:true,force:true,maxRetries:3});}catch{/* Temporary fictional files only. */}});
await import('../../server/index');
