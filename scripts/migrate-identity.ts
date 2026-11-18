import {parseArgs} from 'node:util';
import {maintenanceApproval,migrateIdentityOnly,readIdentityMaintenancePlan} from '../server/sales-crm/auth/maintenance';
try{
 const policy=maintenanceApproval(process.env);
 if(!policy.enabled)throw Error('Separate identity maintenance approval is disabled.');
 const {values}=parseArgs({options:{plan:{type:'string'}},strict:true,allowPositionals:false});
 if(!values.plan)throw Error('An exact private maintenance plan is required.');
 const result=migrateIdentityOnly(readIdentityMaintenancePlan(values.plan),policy);
 process.stdout.write(JSON.stringify(result,null,2)+'\n');
}catch(error){
 process.stderr.write((error instanceof Error&&error.message==='Separate identity maintenance approval is disabled.'
  ?error.message:'Identity maintenance stopped. Review the approved plan, backup, paths and database ownership.')+'\n');
 process.exitCode=1;
}
