import { AccountingModule } from './accounting/accounting.module.js';
import { Controller, Get, Inject, Module, ServiceUnavailableException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { healthSchema, readinessSchema } from '@yascai/shared';
import { DatabaseModule, DatabaseService } from './database.service.js';
import { validateEnvironment } from './config.js';
import { AuthModule } from './auth/auth.module.js';
import { Public } from './auth/access.guard.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { MaterialsModule } from './materials/materials.module.js';
import { ProcurementModule } from './procurement/procurement.module.js';
import { ManufacturingModule } from './manufacturing/manufacturing.module.js';
import { QualityModule } from './quality/quality.module.js';
import { ReleaseModule } from './release/release.module.js';
import { WarehouseModule } from './warehouse/warehouse.module.js';
import { ShippingModule } from './shipping/shipping.module.js';
import { ForecastingModule } from './forecasting/forecasting.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { AttendanceModule } from './attendance/attendance.controller.js';
import { CustomerCareModule } from './customer-care/customer-care.module.js';
import { QmsModule } from './qms/qms.module.js';
import { MaintenanceModule } from './maintenance/maintenance.module.js';
import { SalesHrModule } from './sales-hr/sales-hr.module.js';
@Controller()
export class HealthController {
 constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
 @Get('health') @Public() health() { return healthSchema.parse({status:'ok',service:'yascai-api'}); }
 @Get('ready') @Public() async ready() {
  try { await this.database.check(); return readinessSchema.parse({status:'ready',database:'up'}); }
  catch { throw new ServiceUnavailableException({status:'unavailable',database:'down'}); }
 }
}
@Module({imports:[QmsModule,SalesHrModule,MaintenanceModule,AccountingModule,ConfigModule.forRoot({isGlobal:true,validate:validateEnvironment}),DatabaseModule,AuthModule,CatalogModule,OrdersModule,MaterialsModule,ProcurementModule,ManufacturingModule,QualityModule,ReleaseModule,WarehouseModule,ShippingModule,ForecastingModule,DashboardModule,ReportsModule,AttendanceModule,CustomerCareModule],controllers:[HealthController]})
export class AppModule {}
