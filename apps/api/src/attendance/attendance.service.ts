import { BadRequestException,ForbiddenException,Inject,Injectable,NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { AttendanceQuery,EmployeeInput,ShiftInput,LeaveInput,OvertimeInput,SessionUser } from '@yascai/shared';
import { attendanceEmployeeSchema,attendanceRecordSchema,correctionRequestSchema,leaveRequestSchema,monthlyAttendanceSchema,overtimeRequestSchema,workShiftSchema } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';

type ApprovalInput={decision:'APPROVE'|'REJECT';reason:string};
type CorrectionInput={recordId:string;checkInAt:string|null;checkOutAt:string|null;reason:string};

export function reconciledStatus(input:{checkInAt:Date|null;checkOutAt:Date|null;shiftStartMinutes:number|null;shiftLateGrace:number;leaveApproved:boolean;holiday:boolean}){
 if(input.holiday)return 'HOLIDAY';
 if(input.leaveApproved)return 'LEAVE';
 if(!input.checkInAt&&!input.checkOutAt)return 'MISSING_PUNCH';
 if(!input.checkInAt||!input.checkOutAt)return 'MISSING_PUNCH';
 if(input.shiftStartMinutes!==null){
  const checkMinutes=input.checkInAt.getUTCHours()*60+input.checkInAt.getUTCMinutes();
  if(checkMinutes>input.shiftStartMinutes+input.shiftLateGrace)return 'LATE';
 }
 return 'PRESENT';
}

@Injectable()
export class AttendanceService {
 constructor(@Inject(DatabaseService) private readonly db:DatabaseService){}
 private ownEmployee(actor:SessionUser){return this.db.client.employee.findUnique({where:{userId:actor.id}});}
 private canManage(actor:SessionUser){return actor.permissions.includes('attendance.write')||actor.permissions.includes('attendance.approve')||actor.permissions.includes('attendance.import')||actor.permissions.includes('attendance.payroll');}
 async employees(actor:SessionUser,query:AttendanceQuery){
  if(!actor.permissions.includes('attendance.read'))throw new ForbiddenException('Attendance permission required');
  const where={active:true,...(query.department?{department:query.department}:{}),...(query.search?{OR:[{employeeCode:{contains:query.search,mode:'insensitive' as const}},{displayName:{contains:query.search,mode:'insensitive' as const}}]}:{})};
  return (await this.db.client.employee.findMany({where,orderBy:{employeeCode:'asc'}})).map(e=>attendanceEmployeeSchema.parse({...e,employeeCode:e.employeeCode}));
 }
 async createEmployee(actor:SessionUser,input:EmployeeInput){
  if(!actor.permissions.includes('attendance.write'))throw new ForbiddenException('Attendance write permission required');
  const employee=await this.db.client.$transaction(async tx=>{
   if(input.userId){
    const linked=await tx.employee.findUnique({where:{userId:input.userId}});
    if(linked)throw new BadRequestException('User is already linked to an employee');
   }
   const created=await tx.employee.create({data:{...input,userId:input.userId??null}});
   await tx.attendanceImport.create({data:{actorId:actor.id,filename:'EMPLOYEE_REGISTRY',sourceFormat:'SYSTEM',status:'COMMITTED',mapping:{employeeId:created.id},preview:{action:'CREATE_EMPLOYEE'}}}).catch(()=>undefined);
   await tx.auditEntry.create({data:{actorId:actor.id,action:'ATTENDANCE_EMPLOYEE_CREATED',entityType:'Employee',entityId:created.id,currentState:{active:created.active,department:created.department},reason:'HR employee registry change'}});
   return created;
  });
  return attendanceEmployeeSchema.parse(employee);
 }
 async shifts(actor:SessionUser){
  if(!actor.permissions.includes('attendance.read'))throw new ForbiddenException('Attendance permission required');
  return (await this.db.client.workShift.findMany({where:{active:true},orderBy:{name:'asc'}})).map(s=>workShiftSchema.parse(s));
 }
 async createShift(actor:SessionUser,input:ShiftInput){
  if(!actor.permissions.includes('attendance.write'))throw new ForbiddenException('Attendance write permission required');
  const crossesMidnight=input.startTime>input.endTime;
  const shift=await this.db.client.workShift.create({data:{...input,crossesMidnight}});
  await this.db.client.auditEntry.create({data:{actorId:actor.id,action:'ATTENDANCE_SHIFT_CREATED',entityType:'WorkShift',entityId:shift.id,currentState:{name:shift.name,crossesMidnight},reason:'HR shift configuration'}});
  return workShiftSchema.parse(shift);
 }
 async daily(actor:SessionUser,query:AttendanceQuery){
  if(!actor.permissions.includes('attendance.read'))throw new ForbiddenException('Attendance permission required');
  const date=query.date??new Date().toISOString().slice(0,10);
  const owned=await this.ownEmployee(actor);
  const rows=await this.db.client.attendanceRecord.findMany({where:{date,...(query.department?{employee:{department:query.department}}:{}),...(query.employeeId?{employeeId:query.employeeId}:owned&&!this.canManage(actor)?{employeeId:owned.id}:{}),...(query.search?{employee:{OR:[{employeeCode:{contains:query.search,mode:'insensitive'}},{displayName:{contains:query.search,mode:'insensitive'}}]}}:{})},include:{employee:true,shift:true},orderBy:{employee:{employeeCode:'asc'}}});
  return rows.map(r=>attendanceRecordSchema.parse({id:r.id,employeeId:r.employeeId,date:r.date,shiftId:r.shiftId,checkInAt:r.checkInAt?.toISOString()??null,checkOutAt:r.checkOutAt?.toISOString()??null,status:r.status,missingPunch:r.missingPunch,latenessMinutes:r.latenessMinutes,reviewedAt:r.reviewedAt?.toISOString()??null}));
 }
 async leave(actor:SessionUser,input:LeaveInput){
  if(!actor.permissions.includes('attendance.write'))throw new ForbiddenException('Attendance leave permission required');
  if(input.fromDate>input.toDate)throw new BadRequestException('Leave start must not exceed end');
  const leave=await this.db.client.leaveRequest.create({data:{employeeId:input.employeeId,fromDate:input.fromDate,toDate:input.toDate,reason:input.reason,requestedById:actor.id,status:'PENDING'}});
  await this.db.client.auditEntry.create({data:{actorId:actor.id,action:'ATTENDANCE_LEAVE_REQUESTED',entityType:'LeaveRequest',entityId:leave.id,currentState:{status:'PENDING'},reason:'Leave request submitted'}});
  return leaveRequestSchema.parse(leave);
 }
 async overtime(actor:SessionUser,input:OvertimeInput){
  if(!actor.permissions.includes('attendance.write'))throw new ForbiddenException('Attendance overtime permission required');
  const overtime=await this.db.client.overtimeRequest.create({data:{employeeId:input.employeeId,date:input.date,minutes:input.minutes,reason:input.reason,requestedById:actor.id,status:'PENDING'}});
  await this.db.client.auditEntry.create({data:{actorId:actor.id,action:'ATTENDANCE_OVERTIME_REQUESTED',entityType:'OvertimeRequest',entityId:overtime.id,currentState:{status:'PENDING'},reason:'Overtime request submitted'}});
  return overtimeRequestSchema.parse(overtime);
 }
 async correction(actor:SessionUser,input:CorrectionInput){
  if(!actor.permissions.includes('attendance.write'))throw new ForbiddenException('Attendance correction permission required');
  const record=await this.db.client.attendanceRecord.findUnique({where:{id:input.recordId}});
  if(!record)throw new NotFoundException('Attendance record not found');
  const owned=await this.ownEmployee(actor);
  if(!this.canManage(actor)&&owned?.id!==record.employeeId)throw new ForbiddenException('Correction may only target your own attendance record');
  if(record.reviewedAt)throw new BadRequestException('Reviewed attendance cannot be corrected directly');
  const correction=await this.db.client.attendanceCorrection.create({data:{recordId:record.id,employeeId:record.employeeId,requestedById:actor.id,priorCheckInAt:record.checkInAt,priorCheckOutAt:record.checkOutAt,requestedCheckInAt:input.checkInAt?new Date(input.checkInAt):null,requestedCheckOutAt:input.checkOutAt?new Date(input.checkOutAt):null,reason:input.reason,status:'PENDING'}});
  await this.db.client.attendanceRecord.update({where:{id:record.id},data:{status:'CORRECTION_PENDING'}});
  await this.db.client.auditEntry.create({data:{actorId:actor.id,action:'ATTENDANCE_CORRECTION_REQUESTED',entityType:'AttendanceCorrection',entityId:correction.id,currentState:{status:'PENDING'},reason:'Supervisor correction request submitted'}});
  return correctionRequestSchema.parse({...correction,employeeId:correction.employeeId,checkInAt:correction.requestedCheckInAt?.toISOString()??null,checkOutAt:correction.requestedCheckOutAt?.toISOString()??null});
 }
 async approveLeave(actor:SessionUser,id:string,input:ApprovalInput){
  if(!actor.permissions.includes('attendance.approve'))throw new ForbiddenException('Leave approval permission required');
  return this.db.client.$transaction(async tx=>{
   const leave=await tx.leaveRequest.findUnique({where:{id}});if(!leave)throw new NotFoundException('Leave request not found');if(leave.status!=='PENDING')throw new BadRequestException('Leave request already decided');
   const updated=await tx.leaveRequest.update({where:{id},data:{status:input.decision==='APPROVE'?'APPROVED':'REJECTED',decidedById:actor.id,decidedAt:new Date(),decisionReason:input.reason}});
   await tx.auditEntry.create({data:{actorId:actor.id,action:'ATTENDANCE_LEAVE_DECIDED',entityType:'LeaveRequest',entityId:id,priorState:{status:'PENDING'},currentState:{status:updated.status},reason:input.reason}});
   return leaveRequestSchema.parse(updated);
  });
 }
 async approveOvertime(actor:SessionUser,id:string,input:ApprovalInput){
  if(!actor.permissions.includes('attendance.approve'))throw new ForbiddenException('Overtime approval permission required');
  return this.db.client.$transaction(async tx=>{
   const overtime=await tx.overtimeRequest.findUnique({where:{id}});if(!overtime)throw new NotFoundException('Overtime request not found');if(overtime.status!=='PENDING')throw new BadRequestException('Overtime request already decided');
   const updated=await tx.overtimeRequest.update({where:{id},data:{status:input.decision==='APPROVE'?'APPROVED':'REJECTED',decidedById:actor.id,decidedAt:new Date(),decisionReason:input.reason}});
   await tx.auditEntry.create({data:{actorId:actor.id,action:'ATTENDANCE_OVERTIME_DECIDED',entityType:'OvertimeRequest',entityId:id,priorState:{status:'PENDING'},currentState:{status:updated.status},reason:input.reason}});
   return overtimeRequestSchema.parse(updated);
  });
 }
 async approveCorrection(actor:SessionUser,id:string,input:ApprovalInput){
  if(!actor.permissions.includes('attendance.approve'))throw new ForbiddenException('Correction approval permission required');
  return this.db.client.$transaction(async tx=>{
   const correction=await tx.attendanceCorrection.findUnique({where:{id}});if(!correction)throw new NotFoundException('Correction request not found');if(correction.status!=='PENDING')throw new BadRequestException('Correction request already decided');
   const updated=await tx.attendanceCorrection.update({where:{id},data:{status:input.decision==='APPROVE'?'APPROVED':'REJECTED',decidedById:actor.id,decidedAt:new Date(),decisionReason:input.reason}});
   if(input.decision==='APPROVE')await tx.attendanceRecord.update({where:{id:correction.recordId},data:{checkInAt:correction.requestedCheckInAt,checkOutAt:correction.requestedCheckOutAt,status:'PRESENT'}});
   else await tx.attendanceRecord.update({where:{id:correction.recordId},data:{status:'MISSING_PUNCH'}});
   await tx.auditEntry.create({data:{actorId:actor.id,action:'ATTENDANCE_CORRECTION_DECIDED',entityType:'AttendanceCorrection',entityId:id,priorState:{status:'PENDING'},currentState:{status:updated.status},reason:input.reason}});
   return correctionRequestSchema.parse({...updated,employeeId:updated.employeeId,checkInAt:updated.requestedCheckInAt?.toISOString()??null,checkOutAt:updated.requestedCheckOutAt?.toISOString()??null});
  });
 }
 async monthly(actor:SessionUser,query:AttendanceQuery){
  if(!actor.permissions.includes('attendance.read')&&!actor.permissions.includes('attendance.payroll'))throw new ForbiddenException('Attendance permission required');
  const month=query.month??new Date().toISOString().slice(0,7),timezone='Africa/Nairobi';
  const start=`${month}-01`,endMonth=new Date(`${month}-01T00:00:00Z`);
  endMonth.setUTCMonth(endMonth.getUTCMonth()+1);const end=endMonth.toISOString().slice(0,10);
  const owned=await this.ownEmployee(actor);
  const employees=await this.db.client.employee.findMany({where:{active:true,...(query.department?{department:query.department}:{}),...(query.employeeId?{id:query.employeeId}:owned&&!this.canManage(actor)?{id:owned.id}:{})},orderBy:{employeeCode:'asc'}});
  const rows=[];
  for(const employee of employees){
   const records=await this.db.client.attendanceRecord.findMany({where:{employeeId:employee.id,date:{gte:start,lt:end}}});
   const overtime=await this.db.client.overtimeRequest.aggregate({where:{employeeId:employee.id,date:{gte:start,lt:end},status:'APPROVED'},_sum:{minutes:true}});
   const reviewed=records.length>0&&records.every(r=>r.reviewedAt);
   rows.push({employeeId:employee.id,employeeCode:employee.employeeCode,employeeName:employee.displayName,present:records.filter(r=>r.status==='PRESENT').length,absent:records.filter(r=>r.status==='ABSENT').length,leave:records.filter(r=>r.status==='LEAVE').length,late:records.filter(r=>r.status==='LATE').length,missingPunch:records.filter(r=>r.missingPunch).length,approvedOvertimeMinutes:overtime._sum.minutes??0,reviewed});
  }
  return monthlyAttendanceSchema.parse({month,timezone,department:query.department,rows});
 }
 async importPreview(actor:SessionUser,input:{sourceFormat:'CSV'|'XLSX';contentBase64:string;filename:string}){
  if(!actor.permissions.includes('attendance.import'))throw new ForbiddenException('Attendance import permission required');
  let text='';
  if(input.sourceFormat==='CSV')text=Buffer.from(input.contentBase64,'base64').toString('utf8');
  else throw new BadRequestException('XLSX import preview is not implemented; CSV is supported');
  const lines=text.split(/\r?\n/).filter(Boolean);if(lines.length>10001)throw new BadRequestException('Import exceeds 10,000 rows');
  const header=lines.shift()?.split(',').map(v=>v.trim())??[];const required=['employeeCode','date','checkInAt','checkOutAt'];
  if(required.some(v=>!header.includes(v)))throw new BadRequestException('CSV mapping requires employeeCode,date,checkInAt,checkOutAt');
  const preview=lines.slice(0,100).map(line=>Object.fromEntries(header.map((h,i)=>[h,line.split(',')[i]?.trim()??''])));const contentHash=randomUUID();
  await this.db.client.attendanceImport.create({data:{actorId:actor.id,filename:input.filename,sourceFormat:input.sourceFormat,status:'PREVIEW',mapping:Object.fromEntries(required.map(k=>[k,k])),preview:{rows:preview,contentHash},deduplicatedCount:0,rejectedCount:preview.filter(r=>!r.employeeCode||!r.date).length}});
  return {filename:input.filename,mapping:Object.fromEntries(required.map(k=>[k,k])),rows:preview.slice(0,20),deduplicatedCount:0,rejectedCount:preview.filter(r=>!r.employeeCode||!r.date).length};
 }
}
