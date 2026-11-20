import type {IncomingMessage} from 'node:http';
import {crmDemoApi} from '../../shared/crm-demo';
import {ApiError} from '../workflow';
import {readJsonBody} from '../http-body';
import {hasSessionMutationProtection} from './auth/sessions';
import type {DemoCrm,CrmActor} from './crm-demo';
import type {SalesIdentityStore} from './auth/store';
import {syntheticInvoicePdf} from './reporting/invoice-pdf';
type User=NonNullable<ReturnType<SalesIdentityStore['resolveSession']>>;
export async function demoCrmRoute(req:IncomingMessage,url:URL,user:User,token:string,service:DemoCrm|undefined,origins:readonly string[],identity:SalesIdentityStore,base=crmDemoApi){
 let actor:CrmActor={...user,crmSession:token};
 if(!service)throw new ApiError(404,'Demo workspace unavailable.');
 if(!service.canAccess(actor))throw new ApiError(403,'Demo organization access required.');
 const path=url.pathname.slice(base.length);
 const allowed=path==='/report'?['preset','start','end','payment','q','rep']:[];
 if([...url.searchParams.keys()].some(k=>!allowed.includes(k))||allowed.length===0&&url.search)throw new ApiError(400,'Unexpected demo request parameters.');
 if(req.method==='GET'){
  if(path==='/home')return service.home(actor);
  if(path==='/report')return service.report(actor,url.searchParams);
  const detail=/^\/contacts\/([A-Za-z0-9_-]{1,80})$/.exec(path);if(detail)return service.detail(actor,detail[1]);
  const invoice=/^\/invoices\/([1-9]\d{0,39})(\/pdf)?$/.exec(path);
  if(invoice){const result=service.invoice(actor,invoice[1]);if(!invoice[2])return result;
   const pdf=result.pdfAvailable&&syntheticInvoicePdf(invoice[1]);if(!pdf)throw new ApiError(404,'Sample PDF unavailable.');return pdf;}
 }
 if(!['POST','PATCH'].includes(req.method??''))throw new ApiError(404,'Demo route not found.');
 if(!hasSessionMutationProtection(req,token,origins))throw new ApiError(403,'Demo request could not be verified.');
 const body=await readJsonBody(req);
 const fresh=identity.resolveSession(token,false);if(!fresh)throw new ApiError(401,'Company sign-in required.');
 user=fresh;actor={...user,crmSession:token};if(!service.canAccess(actor))throw new ApiError(403,'Demo organization access required.');
 if(path==='/leads'&&req.method==='POST')return service.saveContact(actor,null,body);
 if(path==='/goal'&&req.method==='POST')return service.goal(actor,body);
 const contact=/^\/contacts\/([A-Za-z0-9_-]{1,80})(?:\/(notes|tasks|convert))?$/.exec(path);
 if(contact){
  if(!contact[2]&&req.method==='PATCH')return service.saveContact(actor,contact[1],body);
  if(req.method==='POST'){
   if(contact[2]==='notes')return service.addNote(actor,contact[1],body);
   if(contact[2]==='tasks')return service.addTask(actor,contact[1],body);
   if(contact[2]==='convert')return service.convert(actor,contact[1],body);
  }
 }
 const note=/^\/notes\/([A-Za-z0-9_-]{1,80})$/.exec(path);if(note&&req.method==='PATCH')return service.editNote(actor,note[1],body);
 const task=/^\/tasks\/([A-Za-z0-9_-]{1,80})\/complete$/.exec(path);if(task&&req.method==='POST')return service.completeTask(actor,task[1],body);
 throw new ApiError(404,'Demo route not found.');
}
