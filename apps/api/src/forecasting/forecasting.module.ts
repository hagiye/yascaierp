import { BadRequestException,Body,Controller,Get,Inject,Module,Param,ParseUUIDPipe,Post,Query,Req } from '@nestjs/common';
import { z } from 'zod';
import { forecastCreateSchema,forecastRevisionInputSchema,forecastReviewInputSchema,demandPlanInputSchema,baselineQuerySchema,planningRunInputSchema,productionPlanInputSchema } from '@yascai/shared';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { DatabaseModule } from '../database.service.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ForecastingService } from './forecasting.service.js';
function parse<T>(schema:z.ZodType<T>,value:unknown):T{const r=schema.safeParse(value);if(!r.success)throw new BadRequestException(r.error.issues.map(i=>i.message).join('; '));return r.data;}
@Controller('forecasting')
export class ForecastingController {
 constructor(@Inject(ForecastingService) private readonly service:ForecastingService){}
 @Get() @RequirePermissions('forecasting.read') list(@Query() q:unknown){parse(z.object({}).strict(),q);return this.service.list();}
 @Get('options') @RequirePermissions('forecasting.read') options(){return this.service.options();}
 @Get('baseline') @RequirePermissions('forecasting.read') baseline(@Query() q:unknown){const v=parse(baselineQuerySchema,q);return this.service.baseline(v.customerId,v.productId,v.bucket);}
 @Get('plans') @RequirePermissions('forecasting.read') plans(){return this.service.plans();}
 @Get('plans/:id') @RequirePermissions('forecasting.read') plan(@Param('id',new ParseUUIDPipe()) id:string){return this.service.plan(id);}
 @Post() @RequirePermissions('forecasting.write') create(@Body() b:unknown,@Req() req:AuthRequest){return this.service.create(parse(forecastCreateSchema,b),req.auth!.user);}
 @Post('lines/:id/revise') @RequirePermissions('forecasting.write') revise(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() req:AuthRequest){return this.service.revise(id,parse(forecastRevisionInputSchema,b),req.auth!.user);}
 @Post('revisions/:id/review') @RequirePermissions('forecasting.write') review(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() req:AuthRequest){return this.service.review(id,parse(forecastReviewInputSchema,b),req.auth!.user);}
 @Post('plans') @RequirePermissions('planning.demand') createPlan(@Body() b:unknown,@Req() req:AuthRequest){return this.service.createPlan(parse(demandPlanInputSchema,b),req.auth!.user);}
 @Get('planning/runs') @RequirePermissions('planning.read') planningRuns(){return this.service.planningRuns();}
 @Get('planning/runs/:id') @RequirePermissions('planning.read') planningRun(@Param('id',new ParseUUIDPipe()) id:string){return this.service.planningRun(id);}
 @Post('planning/runs') @RequirePermissions('planning.read','planning.demand') createPlanningRun(@Body() b:unknown,@Req() req:AuthRequest){return this.service.createPlanningRun(parse(planningRunInputSchema,b),req.auth!.user);}
 @Get('production-plans') @RequirePermissions('planning.read') productionPlans(){return this.service.productionPlans();}
 @Get('production-plans/:id') @RequirePermissions('planning.read') productionPlan(@Param('id',new ParseUUIDPipe()) id:string){return this.service.productionPlan(id);}
 @Post('production-plans') @RequirePermissions('planning.demand') createProductionPlan(@Body() b:unknown,@Req() req:AuthRequest){return this.service.createProductionPlan(parse(productionPlanInputSchema,b),req.auth!.user);}
 @Post('production-plans/:id/approve') @RequirePermissions('planning.demand') approveProductionPlan(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() req:AuthRequest){const v=parse(z.object({idempotencyKey:z.uuid(),reason:z.string().trim().min(1).max(4000)}).strict(),b);return this.service.approveProductionPlan(id,v,req.auth!.user);}
}
@Module({imports:[DatabaseModule,OrdersModule],controllers:[ForecastingController],providers:[ForecastingService],exports:[ForecastingService]})
export class ForecastingModule {}
