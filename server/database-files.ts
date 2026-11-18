import {closeSync,existsSync,lstatSync,openSync,readSync,realpathSync,statSync} from 'node:fs';
import {dirname,isAbsolute,join,parse,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export function pathKey(path:string){const value=resolve(path);return process.platform==='win32'?value.toLowerCase():value;}
export function canonicalDatabaseFile(path:string){
 if(!isAbsolute(path))throw Error('An absolute existing database path is required.');
 const full=resolve(path);
 for(let cursor=full;;cursor=dirname(cursor)){
  if(lstatSync(cursor).isSymbolicLink())throw Error('Database paths cannot contain symbolic links.');
  if(cursor===parse(cursor).root)break;
 }
 if(!lstatSync(full).isFile()||pathKey(realpathSync(full))!==pathKey(full))throw Error('A canonical regular database file is required.');
 return full;
}
export function sameDatabaseFile(a:string,b:string){
 if(pathKey(a)===pathKey(b))return true;
 if(!existsSync(a)||!existsSync(b))return false;
 const left=statSync(a,{bigint:true}),right=statSync(b,{bigint:true});
 return left.dev===right.dev&&left.ino===right.ino;
}
export function databaseUri(path:string,mode:'existing'|'immutable'){
 const url=pathToFileURL(resolve(path));url.search=mode==='existing'?'mode=rw':'mode=ro&immutable=1';return url.href;
}
export interface DatabaseFileInspection {
 path:string;exists:boolean;schemaVersion:number|null;journalFormat:'rollback'|'wal'|'unknown';sidecars:string[];
 issue:string|null;schemaEvidence:'main-file-header-only';sqliteOpened:false;
}
export function inspectDatabaseHeader(path:string):DatabaseFileInspection{
 const result:DatabaseFileInspection={path:resolve(path),exists:existsSync(path),schemaVersion:null,journalFormat:'unknown',sidecars:[],
  issue:null,schemaEvidence:'main-file-header-only',sqliteOpened:false};
 try{
  const full=canonicalDatabaseFile(path);result.path=full;
  result.sidecars=['-wal','-shm','-journal'].filter(suffix=>existsSync(full+suffix)).map(suffix=>full+suffix);
  const bytes=Buffer.alloc(100),fd=openSync(full,'r');let size:number;
  try{size=readSync(fd,bytes,0,100,0);}finally{closeSync(fd);}
  if(size!==100||bytes.subarray(0,16).toString('binary')!=='SQLite format 3\0')throw Error('Invalid SQLite header.');
  result.schemaVersion=bytes.readUInt32BE(60);
  result.journalFormat=bytes[18]===1&&bytes[19]===1?'rollback':bytes[18]===2&&bytes[19]===2?'wal':'unknown';
 }catch{result.issue=result.exists?'unreadable-or-noncanonical-database':'database-missing';}
 return result;
}
export function requireStandaloneDatabase(path:string,versions:readonly number[]){
 const info=inspectDatabaseHeader(path);
 if(info.issue||info.schemaVersion===null||!versions.includes(info.schemaVersion))throw Error('Unexpected or missing database schema.');
 if(info.journalFormat!=='rollback'||info.sidecars.length)throw Error('Quiescent rollback-journal storage without sidecars is required.');
 return info.path;
}
export function outsideEveryGitRoot(path:string){
 for(let folder=dirname(resolve(path));;folder=dirname(folder)){
  if(existsSync(join(folder,'.git')))return false;
  if(folder===parse(folder).root)return true;
 }
}
