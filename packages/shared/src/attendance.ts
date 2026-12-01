import { z } from 'zod';

export const attendanceDepartmentSchema=z.enum(['MARKETING','PRODUCTION','STORE','PROCUREMENT','FINANCE','QC','QA','DISPATCH','PLANNING','MANAGEMENT','HR']);
export const attendanceStatusSchema=z.enum(['PRESENT','ABSENT','LATE','EARLY_LEAVE','LEAVE','MISSING_PUNCH','HOLIDAY','CORRECTION_PENDING']);
export const leaveStatusSchema=z.enum(['PENDING','APPROVED','REJECTED']);
export const overtimeStatusSchema=z.enum(['PENDING','APPROVED','REJECTED']);
export const correctionStatusSchema=z.enum(['PENDING','APPROVED','REJECTED']);

export const attendanceEmployeeSchema=z.object({id:z.uuid(),employeeCode:z.string(),displayName:z.string(),department:attendanceDepartmentSchema,timezone:z.string(),active:z.boolean(),userId:z.uuid().nullable()}).strict();
export const workShiftSchema=z.object({id:z.uuid(),name:z.string(),timezone:z.string(),startTime:z.string(),endTime:z.string(),crossesMidnight:z.boolean(),lateGraceMinutes:z.number().int().nonnegative(),active:z.boolean()}).strict();
export const attendanceRecordSchema=z.object({id:z.uuid(),employeeId:z.uuid(),date:z.iso.date(),shiftId:z.uuid().nullable(),checkInAt:z.iso.datetime().nullable(),checkOutAt:z.iso.datetime().nullable(),status:attendanceStatusSchema,missingPunch:z.boolean(),latenessMinutes:z.number().int().nonnegative(),reviewedAt:z.iso.datetime().nullable()}).strict();
export const leaveRequestSchema=z.object({id:z.uuid(),employeeId:z.uuid(),fromDate:z.iso.date(),toDate:z.iso.date(),reason:z.string(),status:leaveStatusSchema}).strict();
export const overtimeRequestSchema=z.object({id:z.uuid(),employeeId:z.uuid(),date:z.iso.date(),minutes:z.number().int().positive(),reason:z.string(),status:overtimeStatusSchema}).strict();
export const correctionRequestSchema=z.object({id:z.uuid(),recordId:z.uuid(),employeeId:z.uuid(),checkInAt:z.iso.datetime().nullable(),checkOutAt:z.iso.datetime().nullable(),reason:z.string(),status:correctionStatusSchema}).strict();
const monthSchema=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const monthlyAttendanceSchema=z.object({month:monthSchema,timezone:z.string(),department:attendanceDepartmentSchema.optional(),rows:z.array(z.object({employeeId:z.uuid(),employeeCode:z.string(),employeeName:z.string(),present:z.number().int().nonnegative(),absent:z.number().int().nonnegative(),leave:z.number().int().nonnegative(),late:z.number().int().nonnegative(),missingPunch:z.number().int().nonnegative(),approvedOvertimeMinutes:z.number().int().nonnegative(),reviewed:z.boolean()}).strict())}).strict();

export const attendanceQuerySchema=z.object({date:z.iso.date().optional(),month:monthSchema.optional(),department:attendanceDepartmentSchema.optional(),employeeId:z.uuid().optional(),search:z.string().trim().max(200).default('')}).strict();
export const employeeInputSchema=z.object({employeeCode:z.string().trim().min(1).max(40),displayName:z.string().trim().min(1).max(120),department:attendanceDepartmentSchema,timezone:z.string().min(1).max(100),userId:z.uuid().nullable().optional(),active:z.boolean().default(true)}).strict();
export const shiftInputSchema=z.object({name:z.string().trim().min(1).max(80),timezone:z.string().min(1).max(100),startTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),endTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),lateGraceMinutes:z.number().int().min(0).max(240),active:z.boolean().default(true)}).strict();
export const leaveInputSchema=z.object({employeeId:z.uuid(),fromDate:z.iso.date(),toDate:z.iso.date(),reason:z.string().trim().min(1).max(2000)}).strict();
export const overtimeInputSchema=z.object({employeeId:z.uuid(),date:z.iso.date(),minutes:z.number().int().positive().max(1440),reason:z.string().trim().min(1).max(2000)}).strict();
export const correctionInputSchema=z.object({recordId:z.uuid(),checkInAt:z.iso.datetime().nullable(),checkOutAt:z.iso.datetime().nullable(),reason:z.string().trim().min(1).max(2000)}).strict();
export const approvalInputSchema=z.object({decision:z.enum(['APPROVE','REJECT']),reason:z.string().trim().min(1).max(2000)}).strict();
export const attendanceImportPreviewSchema=z.object({sourceFormat:z.enum(['CSV','XLSX']),contentBase64:z.string().min(1).max(10*1024*1024),filename:z.string().trim().max(255)}).strict();
export type AttendanceQuery=z.infer<typeof attendanceQuerySchema>;
export type EmployeeInput=z.infer<typeof employeeInputSchema>;
export type ShiftInput=z.infer<typeof shiftInputSchema>;
export type LeaveInput=z.infer<typeof leaveInputSchema>;
export type OvertimeInput=z.infer<typeof overtimeInputSchema>;
