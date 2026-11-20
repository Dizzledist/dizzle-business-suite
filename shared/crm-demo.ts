import type {ReportRange} from './reporting';
import type {OperationalInvoiceView} from './management-engine';
export const crmDemoApi='/api/sales-crm/demo';
export const leadStages=['Lead','Qualified','Presentation','Negotiation','Closed Won','Lost'] as const;
export type LeadStage=typeof leadStages[number];
export interface CrmContact {id:string;kind:'customer'|'lead';company:string;contact:string;phone:string;email:string;address:string;ownerId:string|null;ownerName:string;stage:LeadStage;createdAt:number;lastContacted:number|null;convertedCustomerId:string|null}
export interface CrmEmployee {id:string;name:string;role:string;team:string|null}
export interface CrmNote {id:string;text:string;authorId:string;author:string;at:number;updatedAt:number;editable:boolean}
export interface CrmTask {id:string;contactId:string;company:string;ownerId:string;owner:string;title:string;dueAt:string;completedAt:number|null;at:number}
export interface CrmActivity {id:string;contactId:string;company:string;text:string;at:number;actor:string}
export interface CrmDetail {canEdit:boolean;contact:CrmContact;notes:CrmNote[];tasks:CrmTask[];activity:CrmActivity[];invoices:OperationalInvoiceView[]}
export interface CrmHome {source:'synthetic';organization:'demo-o1';actorId:string;employees:CrmEmployee[];contacts:CrmContact[];leads:CrmContact[];tasks:CrmTask[];activity:CrmActivity[];goal:number;today:string}
export interface CrmReport {source:'synthetic';basis:'operational';range:ReportRange;invoices:OperationalInvoiceView[];allCount:number;openCount:number;closedCount:number;totals:{currency:string;amount:number}[];trend:{date:string;currency:string;amount:number}[]}
export interface CrmInvoiceDetail {invoice:OperationalInvoiceView;lineCosts:(number|null)[];pdfAvailable:boolean}
