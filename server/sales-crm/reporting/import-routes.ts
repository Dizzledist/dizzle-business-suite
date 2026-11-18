import type {IncomingMessage} from 'node:http';
import {z} from 'zod';
import {operationalImportApi,isOperationalImportPanelEnabled} from '../../../shared/operational-import';
import type {OperationalImportService} from './import-service';
import {hasSessionMutationProtection} from '../auth/sessions';
import {readJsonBody} from '../../http-body';
import {ApiError} from '../../workflow';
const empty=z.object({}).strict();
export async function operationalImportRoute(req:IncomingMessage,url:URL,token:string,
 service:OperationalImportService|undefined,origins:readonly string[]){
 if(!service||!isOperationalImportPanelEnabled(process.env))throw new ApiError(404,'Route not found.');
 if(url.search)throw new ApiError(400,'Import controls accept no organization or source overrides.');
 const path=url.pathname.slice(operationalImportApi.length);
 if(req.method==='GET'&&path==='')return service.readiness(token);
 if(req.method==='GET'&&path==='/approval-packet')return service.approvalPacket(token);
 if(req.method==='GET'&&path==='/review-exceptions')return service.reviewExceptions(token);
 if(req.method!=='POST'||!['/dry-run','/reconcile','/execute','/execute-history','/pause'].includes(path))throw new ApiError(404,'Route not found.');
 if(!hasSessionMutationProtection(req,token,origins))throw new ApiError(403,'Import request could not be verified.');
 const body=await readJsonBody(req);
 if(path==='/execute-history')return service.executeHistory({sessionToken:token},body);
 if(path==='/execute')return service.execute({sessionToken:token},body);
 if(path==='/pause')return service.pause(token,z.object({paused:z.boolean()}).strict().parse(body).paused);
 empty.parse(body);
 return path==='/dry-run'?service.dryRun(token):service.reconcile(token);
}
