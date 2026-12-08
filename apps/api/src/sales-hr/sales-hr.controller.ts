import { BadRequestException, Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import {
  creditProfileSchema,
  collectionPromiseSchema,
  payrollRunCreateSchema,
  payrollRunDecisionSchema,
  quotationCreateSchema,
  quotationDecisionSchema,
} from '@yascai/shared';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { SalesHrService } from './sales-hr.service.js';

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException(result.error.issues.map(issue => issue.message).join('; '));
  return result.data;
}

@Controller('sales-hr')
export class SalesHrController {
  constructor(@Inject(SalesHrService) private readonly service: SalesHrService) {}

  @Get('snapshot') @RequirePermissions('sales-extension.read')
  snapshot() { return this.service.snapshot(); }

  @Post('quotations') @RequirePermissions('sales-extension.write')
  quotation(@Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.createQuotation(parse(quotationCreateSchema, body), request.auth!.user);
  }

  @Post('quotations/:id/decision') @RequirePermissions('sales-extension.approve')
  quotationDecision(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.decideQuotation(id, parse(quotationDecisionSchema, body), request.auth!.user);
  }

  @Post('credit-profiles') @RequirePermissions('sales-extension.approve')
  credit(@Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.approveCredit(parse(creditProfileSchema, body), request.auth!.user);
  }

  @Post('collection-promises') @RequirePermissions('collections.write')
  promise(@Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.createCollectionPromise(parse(collectionPromiseSchema, body), request.auth!.user);
  }

  @Post('payroll-runs') @RequirePermissions('payroll.integration')
  payroll(@Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.createPayrollRun(parse(payrollRunCreateSchema, body), request.auth!.user);
  }

  @Post('payroll-runs/:id/decision') @RequirePermissions('payroll.approve')
  payrollDecision(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.decidePayrollRun(id, parse(payrollRunDecisionSchema, body), request.auth!.user);
  }
}
