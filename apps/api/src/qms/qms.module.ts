import { BadRequestException,Body,Controller,Get,Inject,Module,Post,Query,Req } from '@nestjs/common';
import { qmsRequestSchema,qmsTraceSchema } from '@yascai/shared';
import { DatabaseModule } from '../database.service.js';
import { OrdersModule } from '../orders/orders.module.js';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { QmsService } from './qms.service.js';
@Controller('quality-management')
export class QmsController {
 constructor(@Inject(QmsService) private readonly service:QmsService){}
 @Get() @RequirePermissions('qms.read') snapshot(){return this.service.snapshot();}
 @Get('trace') @RequirePermissions('qms.read') trace(@Query() q:unknown){const p=qmsTraceSchema.safeParse(q);if(!p.success)throw new BadRequestException(p.error.issues);return this.service.trace(p.data);}
 @Post('commands') @RequirePermissions('qms.write') command(@Req() r:AuthRequest,@Body() body:unknown){const p=qmsRequestSchema.safeParse(body);if(!p.success)throw new BadRequestException(p.error.issues);return this.service.execute(r.auth!.user,p.data.key,p.data.command);}
}
@Module({imports:[DatabaseModule,OrdersModule],controllers:[QmsController],providers:[QmsService]})
export class QmsModule {}
