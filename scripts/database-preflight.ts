import {parseArgs} from 'node:util';
import {databasePreflight} from '../server/database-preflight';
try{
 const {values}=parseArgs({options:{identity:{type:'string'},reporting:{type:'string'}},strict:true,allowPositionals:false});
 if(!values.identity||!values.reporting)throw Error();
 const result=databasePreflight(values.identity,values.reporting);
 process.stdout.write(JSON.stringify(result,null,2)+'\n');if(result.blockers.length)process.exitCode=2;
}catch{process.stderr.write('Preflight requires explicit absolute identity and reporting paths.\n');process.exitCode=1;}
