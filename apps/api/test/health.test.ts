import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HealthController } from '../src/app.module.js';
import { DatabaseService } from '../src/database.service.js';
import { validateEnvironment } from '../src/config.js';
test('liveness does not depend on database; readiness fails closed without leaking errors', async () => {
 const controller = new HealthController({check:async()=>{throw new Error('secret connection');}} as unknown as DatabaseService);
 assert.deepEqual(controller.health(),{status:'ok',service:'yascai-api'});
 await assert.rejects(controller.ready(),(err:unknown)=> { const e = err as {getStatus():number;getResponse():unknown}; assert.equal(e.getStatus(),503); assert.deepEqual(e.getResponse(),{status:'unavailable',database:'down'}); return true; });
});
test('readiness queries database and configuration rejects invalid inputs', async () => {
 let called=false;
 const controller=new HealthController({check:async()=>{called=true;}} as unknown as DatabaseService);
 assert.deepEqual(await controller.ready(),{status:'ready',database:'up'}); assert.ok(called);
 assert.throws(()=>validateEnvironment({DATABASE_URL:'https://example.com',PORT:0}));
});import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
class HttpTestModule {}
Module({controllers:[HealthController],providers:[{provide:DatabaseService,useValue:{check:async()=>{throw new Error('private');}}}]})(HttpTestModule);
test('HTTP health endpoint returns valid JSON and database failure returns 503', async () => {
 const app=await NestFactory.create(HttpTestModule,{logger:false});
 app.setGlobalPrefix('api');
 await app.init();
 try {
  await request(app.getHttpServer()).get('/api/health').expect(200).expect({status:'ok',service:'yascai-api'});
  await request(app.getHttpServer()).get('/api/ready').expect(503).expect({status:'unavailable',database:'down'});
  await request(app.getHttpServer()).get('/api/orders').expect(404);
 } finally {await app.close();}
});
