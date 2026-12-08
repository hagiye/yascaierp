import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database.service.js';
import { SalesHrController } from './sales-hr.controller.js';
import { SalesHrService } from './sales-hr.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [SalesHrController],
  providers: [SalesHrService],
  exports: [SalesHrService],
})
export class SalesHrModule {}
