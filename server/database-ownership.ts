import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
export interface DatabaseUsers {status:'unused'|'in-use'|'unknown';processIds:number[]}
export type DatabaseUserProbe=(path:string)=>DatabaseUsers;
export function databaseUsers(path:string):DatabaseUsers{
 if(process.platform!=='win32')return {status:'unknown',processIds:[]};
 try{
  const raw=execFileSync('pwsh.exe',['-NoProfile','-NonInteractive','-File',
   fileURLToPath(new URL('./windows-database-users.ps1',import.meta.url)),'-DatabasePath',path],
   {encoding:'utf8',windowsHide:true,timeout:20000,stdio:['ignore','pipe','ignore']});
  const parsed=JSON.parse(raw.trim());
  if(!['unused','in-use','unknown'].includes(parsed.status)||!Array.isArray(parsed.processIds)||
   parsed.processIds.some((id:unknown)=>!Number.isInteger(id)||Number(id)<=0))throw Error();
  return parsed;
 }catch{return {status:'unknown',processIds:[]};}
}
export function requireNoOtherDatabaseUsers(path:string,probe:DatabaseUserProbe=databaseUsers,allowThisProcess=false){
 const result=probe(path);
 if(result.status==='unknown')throw Error('Database ownership could not be verified.');
 if(result.processIds.some(id=>!allowThisProcess||id!==process.pid)||result.status==='in-use'&&!result.processIds.length)
  throw Error('Database is in use; approved shutdown is required.');
}
