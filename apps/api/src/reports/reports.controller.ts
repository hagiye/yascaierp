import { BadRequestException,Body,Controller,Get,Inject,Param,ParseUUIDPipe,Post,Query,Req,Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { reportRequestSchema,reportScheduleSchema,reportQuerySchema } from '@yascai/shared';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { ReportsService } from './reports.service.js';

function parse<T>(schema:z.ZodType<T>,input:unknown):T{
 const result=schema.safeParse(input);
 if(!result.success)throw new BadRequestException(result.error.issues.map(i=>i.message).join('; '));
 return result.data;
}

@Controller('reports')
export class ReportsController {
 constructor(@Inject(ReportsService) private readonly reports:ReportsService){}
 @Get('catalog') @RequirePermissions('reports.read') catalog(){return this.reports.catalog();}
 @Get('recipients') @RequirePermissions('reports.read') recipients(@Req() req:AuthRequest){return this.reports.recipients(req.auth!.user);}
 @Get('preview') @RequirePermissions('reports.read') preview(@Query() q:unknown,@Req() req:AuthRequest){return this.reports.preview(req.auth!.user,parse(reportQuerySchema,q));}
 @Post('run') @RequirePermissions('reports.read') run(@Body() b:unknown,@Req() req:AuthRequest){return this.reports.createRun(req.auth!.user,parse(reportRequestSchema,b));}
 @Get('runs/:id') @RequirePermissions('reports.read') getRun(@Param('id',new ParseUUIDPipe()) id:string,@Req() req:AuthRequest){return this.reports.getRun(req.auth!.user,id);}
 @Get('runs/:id/export') @RequirePermissions('reports.read') export(@Param('id',new ParseUUIDPipe()) id:string,@Query('format') format:string,@Req() req:AuthRequest,@Res({passthrough:true}) res:Response){
  const normalized=format?.toUpperCase();
  if(normalized!=='PDF'&&normalized!=='XLSX')throw new BadRequestException('Export format must be PDF or XLSX');
  return this.reports.exportRun(req.auth!.user,id,normalized).then(file=>{res.setHeader('Cache-Control','private, no-store');return file;});
 }
 @Get('schedules') @RequirePermissions('reports.read') schedules(@Req() req:AuthRequest){return this.reports.schedules(req.auth!.user);}
 @Post('schedules') @RequirePermissions('reports.read') saveSchedule(@Body() b:unknown,@Req() req:AuthRequest){return this.reports.saveSchedule(req.auth!.user,parse(reportScheduleSchema,b));}
 @Get('schedules/:id/runs') @RequirePermissions('reports.read') scheduleRuns(@Param('id',new ParseUUIDPipe()) id:string,@Req() req:AuthRequest){return this.reports.scheduleRuns(req.auth!.user,id);}
 @Post('schedules/:id/run') @RequirePermissions('reports.read') manualRun(@Param('id',new ParseUUIDPipe()) id:string,@Req() req:AuthRequest){return this.reports.manualRun(req.auth!.user,id);}
}
