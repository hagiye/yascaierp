import { z } from 'zod';

export const roleSchema = z.enum(['MARKETING','PRODUCTION','STORE','PROCUREMENT','FINANCE','QC_TECHNICIAN','QA_MANAGER','DISPATCH','GENERAL_MANAGER','ADMIN','HR','SUPERVISOR','EMPLOYEE','PAYROLL_REVIEWER']);
export type Role = z.infer<typeof roleSchema>;
export const permissionSchema = z.enum(['qms.read','qms.write','accounting.read','accounting.write','accounting.close','reports.audit','forecasting.write','planning.demand','shipping.request-return','shipping.receive-return','pre-delivery.request','pre-delivery.receive','incoming.read','procurement.receive','materials.request','materials.allocate','materials.reserve','materials.issue','orders.accept','catalog.read','catalog.write','catalog.approve-production','catalog.approve-qa','dashboard.read','orders.read','orders.create','orders.respond','forecasting.read','planning.read','materials.read','procurement.read','procurement.request','finance.read','finance.approve','manufacturing.read','manufacturing.execute','qc.read','qc.review','qa.read','qa.release','pre-delivery.read','shipping.read','shipping.confirm','reports.read','attendance.read','attendance.write','attendance.approve','attendance.import','attendance.payroll','customer-care.read','customer-care.write','customer-care.disposition','customer-care.recall','customer-care.close','maintenance.read','maintenance.write','maintenance.execute','maintenance.approve','sales-extension.read','sales-extension.write','sales-extension.approve','collections.read','collections.write','collections.approve','payroll.integration','payroll.approve']);
export type Permission = z.infer<typeof permissionSchema>;
const policy: Record<Role, readonly Permission[]> = {
 MARKETING:['qms.read','customer-care.read','customer-care.write','forecasting.write','planning.demand','shipping.read','pre-delivery.read','catalog.read','dashboard.read','orders.read','orders.create','orders.respond','forecasting.read','reports.read','sales-extension.read','sales-extension.write','collections.read','collections.write'],
 PRODUCTION:['qms.read','qms.write','customer-care.read','customer-care.write','planning.demand','pre-delivery.read','pre-delivery.request','incoming.read','materials.request','materials.allocate','catalog.read','catalog.write','catalog.approve-production','orders.accept','dashboard.read','orders.read','forecasting.read','planning.read','materials.read','manufacturing.read','manufacturing.execute','qc.read','qa.read','reports.read','maintenance.read','maintenance.write','maintenance.execute'],
 STORE:['qms.read','customer-care.read','customer-care.write','shipping.read','shipping.receive-return','pre-delivery.receive','incoming.read','procurement.receive','materials.reserve','materials.issue','catalog.read','dashboard.read','orders.read','materials.read','procurement.read','manufacturing.read','qa.read','pre-delivery.read','reports.read'],
 PROCUREMENT:['incoming.read','catalog.read','dashboard.read','materials.read','procurement.read','procurement.request','reports.read'],
 FINANCE:['qms.read','customer-care.read','accounting.read','accounting.write','accounting.close','shipping.read','catalog.read','dashboard.read','orders.read','procurement.read','finance.read','finance.approve','reports.read','sales-extension.read','sales-extension.approve','collections.read','collections.approve'],
 QC_TECHNICIAN:['qms.read','qms.write','customer-care.read','incoming.read','catalog.read','dashboard.read','materials.read','manufacturing.read','qc.read','qc.review','reports.read'],
 QA_MANAGER:['qms.read','qms.write','customer-care.read','customer-care.disposition','customer-care.recall','incoming.read','catalog.read','catalog.write','catalog.approve-qa','dashboard.read','manufacturing.read','qc.read','qa.read','qa.release','reports.read'],
 DISPATCH:['qms.read','customer-care.read','customer-care.write','shipping.request-return','catalog.read','dashboard.read','orders.read','pre-delivery.read','shipping.read','shipping.confirm','reports.read'],
 GENERAL_MANAGER:['qms.read','customer-care.read','customer-care.recall','customer-care.close','accounting.read','reports.audit','incoming.read','catalog.read','dashboard.read','orders.read','forecasting.read','planning.read','materials.read','procurement.read','finance.read','manufacturing.read','qc.read','qa.read','pre-delivery.read','shipping.read','reports.read','attendance.read','maintenance.read','maintenance.write','maintenance.approve','sales-extension.read','sales-extension.approve','collections.read','collections.approve','payroll.approve'],
 ADMIN:['qms.read','accounting.read','reports.audit','incoming.read','catalog.read','catalog.write','dashboard.read','orders.read','forecasting.read','planning.read','materials.read','procurement.read','finance.read','manufacturing.read','qc.read','qa.read','pre-delivery.read','shipping.read','reports.read','attendance.read','maintenance.read'],
 HR:['attendance.read','attendance.write','attendance.approve','attendance.import','attendance.payroll','reports.read','payroll.integration','sales-extension.read'],
 SUPERVISOR:['attendance.read','attendance.write','attendance.approve','reports.read'],
 EMPLOYEE:['attendance.read'],
 PAYROLL_REVIEWER:['attendance.read','attendance.payroll','reports.read','payroll.approve','sales-extension.read'],
};
export function permissionsForRoles(roles: readonly Role[]): Permission[] {
 return [...new Set(roles.flatMap(role => policy[role]))].sort();
}
export const navigationModules: {name:string;path:string;phase:string;permission:Permission}[] = [
 {name:'Dashboard',path:'/',phase:'16',permission:'dashboard.read'},
 {name:'Products & Specifications',path:'/products',phase:'04',permission:'catalog.read'},
 {name:'Orders',path:'/orders',phase:'05',permission:'orders.read'},
 {name:'Forecasting',path:'/forecasting',phase:'13',permission:'forecasting.read'},
 {name:'Planning',path:'/planning',phase:'14-15',permission:'planning.read'},
 {name:'Materials',path:'/materials',phase:'06',permission:'materials.read'},
 {name:'Procurement',path:'/procurement',phase:'07',permission:'procurement.read'},
 {name:'Accounting',path:'/accounting',phase:'Accounting',permission:'accounting.read'},
 {name:'Finance Approvals',path:'/finance',phase:'07',permission:'finance.read'},
 {name:'Manufacturing',path:'/manufacturing',phase:'08',permission:'manufacturing.read'},
 {name:'Incoming QC',path:'/incoming-qc',phase:'07',permission:'incoming.read'},
 {name:'QC',path:'/qc',phase:'09',permission:'qc.read'},
 {name:'QA Release',path:'/qa-release',phase:'10',permission:'qa.read'},
 {name:'Pre-Delivery',path:'/pre-delivery',phase:'11',permission:'pre-delivery.read'},
 {name:'Shipping',path:'/shipping',phase:'12',permission:'shipping.read'},
 {name:'Quality Management',path:'/quality-management',phase:'QMS',permission:'qms.read'},
 {name:'Customer Care',path:'/customer-care',phase:'16',permission:'customer-care.read'},
 {name:'Reports',path:'/reports',phase:'18',permission:'reports.read'},
 {name:'Attendance',path:'/attendance',phase:'19',permission:'attendance.read'},
 {name:'Sales & Payroll',path:'/sales-hr',phase:'Follow-up',permission:'sales-extension.read'},
 {name:'Equipment Maintenance',path:'/maintenance',phase:'Follow-up',permission:'maintenance.read'},
];
export const loginSchema = z.object({email:z.email().max(254).transform(v=>v.toLowerCase()),password:z.string().min(1).max(128)}).strict();
export const tenantScopeSchema = z.object({
 companyId:z.uuid(),
 companyCode:z.string(),
 companyName:z.string(),
 branchId:z.uuid().nullable(),
 branchCode:z.string().nullable(),
 branchName:z.string().nullable(),
 departmentId:z.uuid().nullable(),
 departmentCode:z.string().nullable(),
 departmentName:z.string().nullable()
}).strict();
export type TenantScope = z.infer<typeof tenantScopeSchema>;
export const sessionUserSchema = z.object({id:z.uuid(),email:z.email(),displayName:z.string(),developmentOnly:z.boolean(),roles:z.array(roleSchema),permissions:z.array(permissionSchema),activeScope:tenantScopeSchema.nullable().optional()}).strict();
export const sessionSchema = z.object({
 user:sessionUserSchema,
 csrfToken:z.string().regex(/^[a-f0-9]{64}$/),
 expiresAt:z.iso.datetime(),
 memberships:z.array(tenantScopeSchema).default([]),
 activeScope:tenantScopeSchema.nullable().default(null)
}).strict();
export const workspaceSchema = z.object({modules:z.array(z.object({name:z.string(),path:z.string(),phase:z.string(),permission:permissionSchema}).strict())}).strict();
export type SessionUser = z.infer<typeof sessionUserSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type Login = z.infer<typeof loginSchema>;

