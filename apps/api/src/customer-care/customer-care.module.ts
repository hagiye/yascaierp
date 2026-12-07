import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import {
  complaintCreateSchema,
  complaintDispositionSchema,
  complaintTriageSchema,
  recallActionSchema,
  recallCreateSchema,
  recallRecoverSchema,
  returnCreateSchema,
  returnReceiveSchema,
} from '@yascai/shared';
import { DatabaseModule } from '../database.service.js';
import { OrdersModule } from '../orders/orders.module.js';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { CustomerCareService } from './customer-care.service.js';

export function parseCare<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException(result.error.issues.map(issue => issue.message).join('; '));
  return result.data;
}

@Controller('customer-care')
class CustomerCareController {
  constructor(@Inject(CustomerCareService) private readonly service: CustomerCareService) {}

  @Get('complaints') @RequirePermissions('customer-care.read')
  list() { return this.service.list(); }

  @Get('complaints/:id') @RequirePermissions('customer-care.read')
  detail(@Param('id', new ParseUUIDPipe()) id: string) { return this.service.detail(id); }

  @Post('complaints') @RequirePermissions('customer-care.write')
  create(@Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.create(parseCare(complaintCreateSchema, body), request.auth!.user);
  }

  @Post('complaints/:id/triage') @HttpCode(200) @RequirePermissions('customer-care.write')
  triage(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.triage(id, parseCare(complaintTriageSchema, body), request.auth!.user);
  }

  @Post('complaints/:id/disposition') @HttpCode(200) @RequirePermissions('customer-care.disposition')
  disposition(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.disposition(id, parseCare(complaintDispositionSchema, body), request.auth!.user);
  }

  @Post('returns') @RequirePermissions('customer-care.write')
  createReturn(@Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.createReturn(parseCare(returnCreateSchema, body), request.auth!.user);
  }

  @Post('returns/:id/receive') @HttpCode(200) @RequirePermissions('customer-care.write')
  receiveReturn(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.receiveReturn(id, parseCare(returnReceiveSchema, body), request.auth!.user);
  }

  @Post('recalls') @RequirePermissions('customer-care.recall')
  createRecall(@Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.createRecall(parseCare(recallCreateSchema, body), request.auth!.user);
  }

  @Post('recalls/:id/approve') @HttpCode(200) @RequirePermissions('customer-care.recall')
  approveRecall(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.approveRecall(id, parseCare(recallActionSchema, body), request.auth!.user);
  }

  @Post('recalls/:id/recover') @HttpCode(200) @RequirePermissions('customer-care.recall')
  recoverRecall(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.recoverRecall(id, parseCare(recallRecoverSchema, body), request.auth!.user);
  }

  @Post('recalls/:id/close') @HttpCode(200) @RequirePermissions('customer-care.close')
  closeRecall(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.closeRecall(id, parseCare(recallActionSchema, body), request.auth!.user);
  }
}

@Module({
  imports: [DatabaseModule, OrdersModule],
  controllers: [CustomerCareController],
  providers: [CustomerCareService],
  exports: [CustomerCareService],
})
export class CustomerCareModule {}
