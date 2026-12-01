import { Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';
@Injectable()
export class DatabaseService implements OnModuleDestroy {
 readonly client: PrismaClient;
 constructor(@Inject(ConfigService) config: ConfigService) {
  // Prisma's PostgreSQL adapter serializes datetime arguments without a zone suffix.
  // Pin each session to UTC so server defaults cannot shift quality and planning instants.
  // Business locks may legitimately wait for another bounded 15-second action.
  // A shorter query timeout turns an otherwise safe idempotent replay into a 500.
  this.client = new PrismaClient({adapter:new PrismaPg({options:'-c timezone=UTC',connectionString:config.getOrThrow<string>('DATABASE_URL'),connectionTimeoutMillis:2000,query_timeout:15000})});
 }
 async check() { await this.client.$queryRaw`SELECT 1`; }
 async onModuleDestroy() { await this.client.$disconnect(); }
}
@Module({providers:[DatabaseService],exports:[DatabaseService]})
export class DatabaseModule {}
