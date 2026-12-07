import { BadRequestException, Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import {
  equipmentCreateSchema,
  maintenancePlanCreateSchema,
  sparePartIssueSchema,
  workOrderActionSchema,
  workOrderCreateSchema,
} from '@yascai/shared';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { MaintenanceService } from './maintenance.service.js';

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException(result.error.issues.map(issue => issue.message).join('; '));
  return result.data;
}

@Controller('maintenance')
export class MaintenanceController {
  constructor(@Inject(MaintenanceService) private readonly service: MaintenanceService) {}

  @Get('options') @RequirePermissions('maintenance.read')
  options() { return this.service.options(); }

  @Get('dashboard') @RequirePermissions('maintenance.read')
  dashboard() { return this.service.dashboard(); }

  @Post('equipment') @RequirePermissions('maintenance.write')
  createEquipment(@Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.createEquipment(parse(equipmentCreateSchema, body), request.auth!.user);
  }

  @Post('plans') @RequirePermissions('maintenance.write')
  createPlan(@Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.createPlan(parse(maintenancePlanCreateSchema, body), request.auth!.user);
  }

  @Post('work-orders') @RequirePermissions('maintenance.write')
  createWorkOrder(@Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.createWorkOrder(parse(workOrderCreateSchema, body), request.auth!.user);
  }

  @Post('work-orders/:id/action') @RequirePermissions('maintenance.execute')
  action(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    return this.service.workOrderAction(id, parse(workOrderActionSchema, body), request.auth!.user);
  }

  @Post('work-orders/:id/spare-parts') @RequirePermissions('maintenance.execute')
  issueSparePart(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const input = parse(sparePartIssueSchema, body);
    if (input.workOrderId !== id) throw new BadRequestException('Work order mismatch');
    return this.service.issueSparePart(id, input, request.auth!.user);
  }
}
