import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { AppModule } from './app.module.js';
import { ApiExceptionFilter } from './common/api-exception.filter.js';
import type { AuthRequest } from './auth/http.js';
const app = await NestFactory.create(AppModule);
const config = app.get(ConfigService);
app.setGlobalPrefix('api');
app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true,forbidUnknownValues:true}));
app.useGlobalFilters(new ApiExceptionFilter());
app.enableCors({origin:config.getOrThrow<string>('WEB_ORIGIN'),credentials:true});
app.enableShutdownHooks();
app.use((request: AuthRequest, response: { setHeader(name: string, value: string): void }, next: () => void) => {
 const requestIdHeader=request.headers['x-request-id'];
 const requestId=typeof requestIdHeader==='string' && requestIdHeader.length<=128 ? requestIdHeader : randomUUID();
 request.requestId=requestId;
 response.setHeader('X-Request-ID',requestId);
 next();
});
const openApi=new DocumentBuilder()
 .setTitle('YASCAI SmartERP API')
 .setDescription('Controlled ERP API; real manufacturing and financial actions require authorized YASCAI policies.')
 .setVersion('1.0')
 .addBearerAuth()
 .build();
SwaggerModule.setup('api/docs',app,SwaggerModule.createDocument(app,openApi),{
 jsonDocumentUrl:'api/openapi.json',
});
const host=config.getOrThrow<string>('NODE_ENV')==='production'?'0.0.0.0':'127.0.0.1';
await app.listen(config.getOrThrow<number>('PORT'), host);
