import { BadRequestException,Body,Controller,Get,HttpCode,Inject,Param,ParseUUIDPipe,Post,Query,Req } from '@nestjs/common';
import { z } from 'zod';
import { notificationPreferencesSchema,notificationQuerySchema } from '@yascai/shared';
import { Authenticated } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { OrderNotifications } from './notifications.js';
function parse<T>(schema:z.ZodType<T>,input:unknown):T{const r=schema.safeParse(input);if(!r.success)throw new BadRequestException('Invalid notification input');return r.data;}
@Controller('notifications')
export class NotificationsController {
 constructor(@Inject(OrderNotifications) private readonly service:OrderNotifications){}
 @Get() @Authenticated() list(@Query() q:unknown,@Req() req:AuthRequest){return this.service.center(req.auth!.user,parse(notificationQuerySchema,q));}
 @Get('preferences') @Authenticated() preferences(@Req() req:AuthRequest){return this.service.preferences(req.auth!.user);}
 @Post('preferences') @Authenticated() save(@Body() b:unknown,@Req() req:AuthRequest){return this.service.savePreferences(req.auth!.user,parse(notificationPreferencesSchema,b).mutedDepartments);}
 @Get(':id/source') @Authenticated() source(@Param('id',new ParseUUIDPipe()) id:string,@Req() req:AuthRequest){return this.service.source(id,req.auth!.user);}
 @Post(':id/read') @HttpCode(204) @Authenticated() async read(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() req:AuthRequest){parse(z.object({}).strict(),b??{});await this.service.read(id,req.auth!.user);}
 @Post(':id/acknowledge') @HttpCode(204) @Authenticated() async acknowledge(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() req:AuthRequest){parse(z.object({}).strict(),b??{});await this.service.acknowledge(id,req.auth!.user);}
}
