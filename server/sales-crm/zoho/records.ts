import { z } from 'zod';
import { optionalId, optionalText, optionalDecimal, zohoId } from './invoice';

export const pageContext = z.object({ page: z.number().int().positive(), has_more_page: z.boolean() });

export const organizations = z.object({
  organizations: z.array(z.object({
    organization_id: zohoId,
    name: z.string().trim().min(1).max(200),
    is_org_active: z.boolean().optional(),
  })),
});

const contact = z.object({
  contact_id: zohoId,
  contact_name: optionalText,
  company_name: optionalText,
  contact_type: z.literal('customer'),
  status: optionalText,
});

const item = z.object({
  item_id: zohoId,
  name: optionalText,
  sku: optionalText,
  status: optionalText,
});

export const contactPage = z.object({ contacts: z.array(contact).max(200), page_context: pageContext });
export const itemPage = z.object({ items: z.array(item).max(200), page_context: pageContext });
// Optional profile fields documented by Zoho Inventory GET /contacts/{contact_id}.
// Only selected CRM fields are retained; unrelated provider fields remain stripped.
const person=z.object({contact_person_id:optionalId,first_name:optionalText,last_name:optionalText,email:optionalText,phone:optionalText,mobile:optionalText,is_primary_contact:z.boolean().nullish()});
export const contactDetail = z.object({ contact:contact.extend({
 primary_contact_id:optionalId.optional(),salesperson_id:optionalId.optional(),
 email:optionalText.optional(),phone:optionalText.optional(),mobile:optionalText.optional(),
 contact_persons:z.array(person).max(500).nullish(),
 billing_address:z.object({address:optionalText,street2:optionalText,city:optionalText,state:optionalText,
  zip:z.union([z.string(),z.number().transform(String)]).nullish(),country:optionalText}).nullish(),
}) });
export type ZohoCustomerProfile=z.infer<typeof contactDetail>['contact'];
export const itemDetail = z.object({ item });
export const invoicePayments = z.object({
  payments: z.array(z.object({
    payment_id: zohoId,
    invoice_id: optionalId,
    invoice_payment_id: optionalId,
    amount: optionalDecimal,
    date: optionalText,
  })),
});
