export const companySetupApi='/api/sales-crm/auth/admin/company-setup';
export interface CompanySetupView {
 company:{id:'dizzle-distribution';name:'Dizzle Distribution';organizationId:'821729823'};
 phase:'approval-required'|'ready-to-provision'|'ready-to-bind'|'bound';
 companyEmailVerified:true;memberActive:boolean;bindingRevision:number;readOnly:true;liveAccess:false;
 selectedOrganization:string;
 organizations:{id:string;name:string}[];
}
