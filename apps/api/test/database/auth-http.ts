import { demoTenantOwnership } from './tenant-fixture.js';
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Controller, Get, Module, Post } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { permissionsForRoles, sessionSchema, type Role } from '@yascai/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { AuthModule } from '../../src/auth/auth.module.js';
import { AuthService } from '../../src/auth/auth.service.js';
import { RequirePermissions } from '../../src/auth/access.guard.js';
import { hashPassword, tokenHash } from '../../src/auth/password.js';
import { validateEnvironment } from '../../src/config.js';
import type { AuthRequest } from '../../src/auth/http.js';

// Never registered in the application: these exercise the actual global guards
// without implementing a later business milestone or approving any records.
@Controller('__auth_test')
class GuardProbeController {
 @Post('qa') @RequirePermissions('qa.release') qa(){return {allowed:true};}
 @Post('finance') @RequirePermissions('finance.approve') finance(){return {allowed:true};}
 @Get('undeclared') undeclared(){return {shouldNeverRun:true};}
}
export async function verifyAuthHttp(databaseUrl:string,prisma:PrismaClient){
 const origin='http://127.0.0.1:5173';
 class TestModule {}
 Module({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true,validate:env=>validateEnvironment({...env,NODE_ENV:'test',DATABASE_URL:databaseUrl,WEB_ORIGIN:origin,SESSION_TTL_SECONDS:3600})}),AuthModule],controllers:[GuardProbeController]})(TestModule);
 const app=await NestFactory.create(TestModule,{logger:false});app.setGlobalPrefix('api');await app.init();
 try {
  const password='DEMO/UNAPPROVED-test-password';const passwordHash=await hashPassword(password);
  const users=new Map<Role,string>();
  for(const role of ['MARKETING','PRODUCTION','QC_TECHNICIAN','QA_MANAGER','ADMIN','FINANCE'] as const){
   const user=await prisma.user.create({data:{email:`${role.toLowerCase()}@auth-demo.invalid`,displayName:'DEMO/UNAPPROVED '+role,passwordHash,active:true,developmentOnly:true,companyMemberships:{create:demoTenantOwnership}}});
   await prisma.roleAssignment.create({data:{userId:user.id,role,grantedById:user.id}});users.set(role,user.id);
  }
  const http=()=>request(app.getHttpServer());
  const signin=async(role:Role)=>{
   const response=await http().post('/api/auth/login').set('Origin',origin).send({email:role.toLowerCase()+'@auth-demo.invalid',password}).expect(200);
   const session=sessionSchema.parse(response.body);
   const header=response.headers['set-cookie'] as unknown as string[];
   const cookie=header[0]!.split(';')[0]!;
   assert.match(header[0]!,/HttpOnly/);assert.match(header[0]!,/SameSite=Strict/);
   assert.equal(response.headers['cache-control'],'no-store');
   assert.ok(!JSON.stringify(response.body).includes(passwordHash));
   assert.ok(!JSON.stringify(response.body).includes(cookie.split('=')[1]!));
   return {session,cookie};
  };
  await http().get('/api/auth/me').expect(401);
  await http().get('/api/workspace').expect(401);
  await http().post('/api/__auth_test/qa').expect(401);
  await http().post('/api/auth/login').send({email:'admin@auth-demo.invalid',password}).expect(403);
  await http().post('/api/auth/login').set('Origin','https://evil.invalid').send({email:'admin@auth-demo.invalid',password}).expect(403);
  await http().post('/api/auth/login').set('Origin',origin).send({email:'admin@auth-demo.invalid',password,roles:['QA_MANAGER']}).expect(400);
  await http().post('/api/auth/login').set('Origin',origin).send({email:'admin@auth-demo.invalid',password:'wrong'}).expect(401);
  await http().post('/api/auth/login').set('Origin',origin).send({email:'unknown@auth-demo.invalid',password}).expect(401);
  await prisma.user.create({data:{email:'unassigned@auth-demo.invalid',displayName:'DEMO/UNAPPROVED unassigned user',passwordHash,active:true,developmentOnly:true}});
  await http().post('/api/auth/login').set('Origin',origin).send({email:'unassigned@auth-demo.invalid',password}).expect(401);
  for(const role of ['MARKETING','PRODUCTION','QC_TECHNICIAN','ADMIN','QA_MANAGER','FINANCE'] as const){
   const {session,cookie}=await signin(role);
   assert.deepEqual(session.user.permissions,permissionsForRoles([role]));
   assert.deepEqual({companyId:session.activeScope?.companyId,branchId:session.activeScope?.branchId,departmentId:session.activeScope?.departmentId},demoTenantOwnership);
   assert.equal(session.memberships.length,1);
   await http().get('/api/auth/me').set('Cookie',cookie).expect(200);
   await http().get('/api/auth/me').set('Cookie',cookie).set('X-Yascai-Company-Id','00000000-0000-4000-8000-000000000099').expect(403);
   await http().get('/api/__auth_test/undeclared').set('Cookie',cookie).expect(403);
   const workspace=await http().get('/api/workspace').set('Cookie',cookie).expect(200);
   assert.equal(JSON.stringify(workspace.body).includes('Finance Approvals'),['ADMIN','FINANCE'].includes(role));
   await http().post('/api/__auth_test/qa').set('Cookie',cookie).set('Origin',origin).set('X-CSRF-Token',session.csrfToken).expect(role==='QA_MANAGER'?201:403);
   await http().post('/api/__auth_test/finance').set('Cookie',cookie).set('Origin',origin).set('X-CSRF-Token',session.csrfToken).expect(role==='FINANCE'?201:403);
  }
  const signed=await signin('ADMIN');
  const membershipRevoked=await signin('QC_TECHNICIAN');
  await prisma.companyMembership.updateMany({where:{userId:users.get('QC_TECHNICIAN')!},data:{active:false,revokedAt:new Date()}});
  await http().get('/api/auth/me').set('Cookie',membershipRevoked.cookie).expect(401);
  const digest=tokenHash(signed.cookie.split('=')[1]!);
  const saved=await prisma.authSession.findUniqueOrThrow({where:{tokenHash:digest}});
  assert.notEqual(saved.tokenHash,signed.cookie.split('=')[1]);
  await http().post('/api/auth/logout').set('Cookie',signed.cookie).set('Origin',origin).expect(403);
  await http().post('/api/auth/logout').set('Cookie',signed.cookie).set('Origin',origin).set('X-CSRF-Token','0'.repeat(64)).expect(403);
  await http().post('/api/auth/logout').set('Cookie',signed.cookie).set('Origin','https://evil.invalid').set('X-CSRF-Token',signed.session.csrfToken).expect(403);
  await http().post('/api/auth/logout').set('Cookie',signed.cookie).set('Origin',origin).set('X-CSRF-Token',signed.session.csrfToken).expect(204);
  await http().get('/api/auth/me').set('Cookie',signed.cookie).expect(401);
  assert.ok((await prisma.authSession.findUniqueOrThrow({where:{id:saved.id}})).revokedAt);
  const token=randomBytes(32).toString('hex');
  await prisma.authSession.create({data:{userId:users.get('MARKETING')!,tokenHash:tokenHash(token),csrfToken:randomBytes(32).toString('hex'),createdAt:new Date(Date.now()-7200000),expiresAt:new Date(Date.now()-3600000)}});
  await http().get('/api/auth/me').set('Cookie','yascai_session='+token).expect(401);
  const revoked=await signin('MARKETING');
  await prisma.roleAssignment.update({where:{userId_role:{userId:users.get('MARKETING')!,role:'MARKETING'}},data:{revokedAt:new Date()}});
  const changed=await http().get('/api/auth/me').set('Cookie',revoked.cookie).expect(200);assert.deepEqual(changed.body.user.roles,[]);
  await prisma.user.update({where:{id:users.get('MARKETING')!},data:{active:false}});
  await http().get('/api/auth/me').set('Cookie',revoked.cookie).expect(401);
  await http().post('/api/auth/login').set('Origin',origin).send({email:'marketing@auth-demo.invalid',password}).expect(401);
  const rotation=await signin('QA_MANAGER');
  const rotated=await http().post('/api/auth/login').set('Origin',origin).set('Cookie',rotation.cookie).send({email:'qa_manager@auth-demo.invalid',password}).expect(200);
  assert.notEqual(rotated.body.csrfToken,rotation.session.csrfToken);
  await http().get('/api/auth/me').set('Cookie',rotation.cookie).expect(401);
  const configService=app.get(AuthService);
  // Production rejection checks use the same service with production configuration.
  const {ConfigService}=await import('@nestjs/config');
  const production=new AuthService({client:prisma} as never,new ConfigService({NODE_ENV:'production',WEB_ORIGIN:'https://erp.example.invalid',SESSION_TTL_SECONDS:3600}));
  assert.equal(production.cookieName,'__Host-yascai_session');assert.equal(production.cookieOptions.secure,true);
  await assert.rejects(()=>production.login({email:'qa_manager@auth-demo.invalid',password},{headers:{},ip:'production-test'} as AuthRequest),e=>(e as {getStatus():number}).getStatus()===401);
  const cookieHeader=rotated.headers['set-cookie'] as unknown as string[];
  const rawToken=cookieHeader[0]!.split(';')[0]!.split('=')[1]!;
  await assert.rejects(()=>production.authenticate({headers:{cookie:'__Host-yascai_session='+rawToken}} as AuthRequest),e=>(e as {getStatus():number}).getStatus()===401);
  assert.equal(configService.production,false);
  for(let i=0;i<10;i++)await http().post('/api/auth/login').set('Origin',origin).send({email:'limited@auth-demo.invalid',password:'wrong'}).expect(401);
  await http().post('/api/auth/login').set('Origin',origin).send({email:'limited@auth-demo.invalid',password:'wrong'}).expect(429);
  assert.ok(await prisma.auditEntry.count({where:{action:'AUTH_LOGIN'}}));
  assert.equal(await prisma.auditEntry.count({where:{action:'AUTH_LOGOUT'}}),1);
 } finally {await app.close();}
}
