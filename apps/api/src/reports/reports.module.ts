import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database.service.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { OrdersModule } from '../orders/orders.module.js';

@Module({imports:[DatabaseModule,OrdersModule],controllers:[ReportsController],providers:[ReportsService],exports:[ReportsService]})
export class ReportsModule {}
