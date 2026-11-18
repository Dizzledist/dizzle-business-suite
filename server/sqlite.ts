import {readFileSync} from 'node:fs';
import type {DatabaseSync} from 'node:sqlite';
import {databaseUri} from './database-files';

export interface DatabaseOpenOptions {
 mode?:'migrate'|'current';
 mustExist?:boolean;
 expectedVersions?:readonly number[];
 exclusive?:boolean;
 before?:(db:DatabaseSync,version:number)=>void;
 after?:(db:DatabaseSync,from:number,to:number)=>void;
}
export function openSqliteDatabase(path:string,migrations:readonly URL[],options:DatabaseOpenOptions={}){
 const sqlite=process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
 const db=new sqlite.DatabaseSync(options.mustExist?databaseUri(path,'existing'):path);
 try{
  db.exec('PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON;');
  transaction(db,()=>{
   const version=Number(db.prepare('PRAGMA user_version').get()?.user_version);
   if(version>migrations.length||options.expectedVersions&&!options.expectedVersions.includes(version))throw Error('Unsupported database version.');
   if(options.mode==='current'&&version!==migrations.length)throw Error('Explicit maintenance is required before runtime startup.');
   options.before?.(db,version);
   if(options.mode!=='current')for(let index=version;index<migrations.length;index++){
    db.exec(readFileSync(migrations[index],'utf8'));db.exec('PRAGMA user_version = '+(index+1));
   }
   options.after?.(db,version,migrations.length);
  },options.exclusive?'exclusive':options.mode==='current'?'read':'write');
  return db;
 }catch(error){db.close();throw error;}
}
export function transaction<T>(db:DatabaseSync,work:()=>T,mode:'write'|'read'|'exclusive'='write'):T{
 db.exec(mode==='exclusive'?'BEGIN EXCLUSIVE':mode==='write'?'BEGIN IMMEDIATE':'BEGIN');
 try{const result=work();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}
}
