import { BadRequestException,Body,Controller,ForbiddenException,Get,HttpCode,Inject,Module,Param,ParseUUIDPipe,Post,Query,Req } from '@nestjs/common';
import { z } from 'zod';
import { customerInputSchema,customerShelfLifeSchema,contractInputSchema,newOrderSchema,orderDecisionSchema,orderQuerySchema } from '@yascai/shared';
import { Authenticated,RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { DatabaseModule } from '../database.service.js';
import { OrdersService } from './orders.service.js';
import { OrderReferences } from './references.js';
import { OrderNotifications } from './notifications.js';
import { NotificationsController } from './notification.controller.js';
function parse<T>(schema:z.ZodType<T>,value:unknown):T{const r=schema.safeParse(value);if(!r.success)throw new BadRequestException(r.error.issues.map(i=>i.message).join('; '));return r.data;}
function activeScope(req:AuthRequest){const scope=req.auth?.activeScope;if(!scope?.branchId||!scope.departmentId)throw new ForbiddenException('A company, branch and department scope is required');return scope;}
@Controller('orders')
export class OrdersController {
 constructor(@Inject(OrdersService) private readonly orders:OrdersService,@Inject(OrderReferences) private readonly references:OrderReferences){}
 @Get() @RequirePermissions('orders.read') list(@Query() query:unknown,@Req() req:AuthRequest){return this.orders.list(parse(orderQuerySchema,query),activeScope(req));}
 @Get('options') @RequirePermissions('orders.read') options(@Req() req:AuthRequest){return this.references.options(activeScope(req));}
 @Get('inbox') @RequirePermissions('orders.accept') inbox(@Query() query:unknown,@Req() req:AuthRequest){const q=parse(orderQuerySchema,query);if(q.status && q.status!=='CONFIRMED')throw new BadRequestException('The acceptance inbox contains confirmed orders only');return this.orders.list(q,activeScope(req),true);}
 @Get(':id') @RequirePermissions('orders.read') detail(@Param('id',new ParseUUIDPipe()) id:string,@Req() req:AuthRequest){return this.orders.detail(id,activeScope(req));}
 @Get(':id/workflow') @RequirePermissions('orders.read') workflow(@Param('id',new ParseUUIDPipe()) id:string,@Req() req:AuthRequest){return this.orders.workflow(id,activeScope(req));}
 @Post() @RequirePermissions('orders.create') create(@Body() body:unknown,@Req() req:AuthRequest){const scope=activeScope(req);return this.orders.create(parse(newOrderSchema,body),req.auth!.user,scope);}
 @Post(':id/accept') @HttpCode(200) @RequirePermissions('orders.accept') accept(@Param('id',new ParseUUIDPipe()) id:string,@Body() body:unknown,@Req() req:AuthRequest){const scope=activeScope(req);return this.orders.decide(id,'ACCEPT',parse(orderDecisionSchema,body),req.auth!.user,scope);}
 @Post(':id/request-clarification') @HttpCode(200) @RequirePermissions('orders.accept') clarify(@Param('id',new ParseUUIDPipe()) id:string,@Body() body:unknown,@Req() req:AuthRequest){const scope=activeScope(req);return this.orders.decide(id,'REQUEST_CLARIFICATION',parse(orderDecisionSchema,body),req.auth!.user,scope);}
 @Post(':id/respond-clarification') @HttpCode(200) @RequirePermissions('orders.respond') respond(@Param('id',new ParseUUIDPipe()) id:string,@Body() body:unknown,@Req() req:AuthRequest){const scope=activeScope(req);return this.orders.decide(id,'RESPOND_CLARIFICATION',parse(orderDecisionSchema,body),req.auth!.user,scope);}
}
@Controller('customers')
export class CustomersController {
 constructor(@Inject(OrderReferences) private readonly references:OrderReferences){}
 @Post() @RequirePermissions('orders.create') create(@Body() body:unknown,@Req() req:AuthRequest){const scope=activeScope(req);return this.references.createCustomer(parse(customerInputSchema,body),req.auth!.user,scope);}
 @Post(':id/shelf-life') @RequirePermissions('orders.create') shelfLife(@Param('id',new ParseUUIDPipe()) id:string,@Body() body:unknown,@Req() req:AuthRequest){const scope=activeScope(req);return this.references.setShelfLife(id,parse(customerShelfLifeSchema,body),req.auth!.user,scope);}
 @Post(':id/contracts') @RequirePermissions('orders.create') reference(@Param('id',new ParseUUIDPipe()) id:string,@Body() body:unknown,@Req() req:AuthRequest){const scope=activeScope(req);return this.references.recordContract(id,parse(contractInputSchema,body),req.auth!.user,scope);}
}
@Controller('order-notifications')
export class OrderNotificationsController {
 constructor(@Inject(OrderNotifications) private readonly notifications:OrderNotifications){}
 @Get() @Authenticated() list(@Query() query:unknown,@Req() req:AuthRequest){parse(z.object({}).strict(),query);return this.notifications.list(req.auth!.user);}
 @Post(':id/read') @HttpCode(204) @Authenticated() async read(@Param('id',new ParseUUIDPipe()) id:string,@Body() body:unknown,@Req() req:AuthRequest){parse(z.object({}).strict(),body??{});await this.notifications.read(id,req.auth!.user);}
}
@Module({imports:[DatabaseModule],controllers:[OrdersController,CustomersController,OrderNotificationsController,NotificationsController],providers:[OrdersService,OrderReferences,OrderNotifications],exports:[OrdersService,OrderNotifications]})
export class OrdersModule {}
