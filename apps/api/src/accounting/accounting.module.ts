import { BadRequestException, Body, Controller, Get, Inject, Module, Post, Req } from '@nestjs/common';
import { accountingRequestSchema } from '@yascai/shared';
import { DatabaseModule } from '../database.service.js';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { AccountingService } from './accounting.service.js';
@Controller('accounting')
export class AccountingController {
 constructor(@Inject(AccountingService) private readonly service:AccountingService){}
 @Get('costing') @RequirePermissions('accounting.read') costing(){return this.service.costing();}
 @Get() @RequirePermissions('accounting.read') snapshot(){return this.service.snapshot();}
 @Post('commands') @RequirePermissions('accounting.read') execute(@Req() req:AuthRequest,@Body() body:unknown){const parsed=accountingRequestSchema.safeParse(body);if(!parsed.success)throw new BadRequestException(parsed.error.issues.map(i=>i.message).join('; '));return this.service.execute(req.auth!.user,parsed.data.key,parsed.data.command);}
}
@Module({imports:[DatabaseModule],controllers:[AccountingController],providers:[AccountingService]})
export class AccountingModule {}

