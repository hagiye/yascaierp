import { BadRequestException,Body,Controller,Get,Inject,Module,Param,ParseUUIDPipe,Post,Query,Req } from '@nestjs/common';
import { z } from 'zod';
import { approvalInputSchema,attendanceImportPreviewSchema,attendanceQuerySchema,correctionInputSchema,employeeInputSchema,leaveInputSchema,overtimeInputSchema,shiftInputSchema } from '@yascai/shared';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { DatabaseModule } from '../database.service.js';
import { AttendanceService } from './attendance.service.js';

function parse<T>(schema:z.ZodType<T>,input:unknown):T{const r=schema.safeParse(input);if(!r.success)throw new BadRequestException(r.error.issues.map(i=>i.message).join('; '));return r.data;}

@Controller('attendance')
export class AttendanceController {
 constructor(@Inject(AttendanceService) private readonly attendance:AttendanceService){}
 @Get('employees') @RequirePermissions('attendance.read') employees(@Query() q:unknown,@Req() req:AuthRequest){return this.attendance.employees(req.auth!.user,parse(attendanceQuerySchema,q));}
 @Post('employees') @RequirePermissions('attendance.write') createEmployee(@Body() b:unknown,@Req() req:AuthRequest){return this.attendance.createEmployee(req.auth!.user,parse(employeeInputSchema,b));}
 @Get('shifts') @RequirePermissions('attendance.read') shifts(@Req() req:AuthRequest){return this.attendance.shifts(req.auth!.user);}
 @Post('shifts') @RequirePermissions('attendance.write') createShift(@Body() b:unknown,@Req() req:AuthRequest){return this.attendance.createShift(req.auth!.user,parse(shiftInputSchema,b));}
 @Get('records') @RequirePermissions('attendance.read') daily(@Query() q:unknown,@Req() req:AuthRequest){return this.attendance.daily(req.auth!.user,parse(attendanceQuerySchema,q));}
 @Post('leave') @RequirePermissions('attendance.write') leave(@Body() b:unknown,@Req() req:AuthRequest){return this.attendance.leave(req.auth!.user,parse(leaveInputSchema,b));}
 @Post('overtime') @RequirePermissions('attendance.write') overtime(@Body() b:unknown,@Req() req:AuthRequest){return this.attendance.overtime(req.auth!.user,parse(overtimeInputSchema,b));}
 @Post('corrections') @RequirePermissions('attendance.write') correction(@Body() b:unknown,@Req() req:AuthRequest){return this.attendance.correction(req.auth!.user,parse(correctionInputSchema,b));}
 @Post('leave/:id/decision') @RequirePermissions('attendance.approve') approveLeave(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() req:AuthRequest){return this.attendance.approveLeave(req.auth!.user,id,parse(approvalInputSchema,b));}
 @Post('overtime/:id/decision') @RequirePermissions('attendance.approve') approveOvertime(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() req:AuthRequest){return this.attendance.approveOvertime(req.auth!.user,id,parse(approvalInputSchema,b));}
 @Post('corrections/:id/decision') @RequirePermissions('attendance.approve') approveCorrection(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() req:AuthRequest){return this.attendance.approveCorrection(req.auth!.user,id,parse(approvalInputSchema,b));}
 @Get('monthly') @RequirePermissions('attendance.read') monthly(@Query() q:unknown,@Req() req:AuthRequest){return this.attendance.monthly(req.auth!.user,parse(attendanceQuerySchema,q));}
 @Post('imports/preview') @RequirePermissions('attendance.import') importPreview(@Body() b:unknown,@Req() req:AuthRequest){return this.attendance.importPreview(req.auth!.user,parse(attendanceImportPreviewSchema,b));}
}

@Module({imports:[DatabaseModule],controllers:[AttendanceController],providers:[AttendanceService],exports:[AttendanceService]})
export class AttendanceModule {}
