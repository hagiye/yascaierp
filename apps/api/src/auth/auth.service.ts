import { ForbiddenException, HttpException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { permissionsForRoles, sessionSchema, type Login } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { dummyHash, tokenHash, verifyPassword } from './password.js';
import { readCookie, type AuthContext, type AuthRequest, type CookieOptions } from './http.js';
import type { TenantScope } from '@yascai/shared';

function tenantScope(membership: {
 companyId:string;
 branchId:string|null;
 departmentId:string|null;
 company:{code:string;name:string};
 branch:{code:string;name:string}|null;
 department:{code:string;name:string}|null;
}):TenantScope {
 return {
  companyId:membership.companyId,
  companyCode:membership.company.code,
  companyName:membership.company.name,
  branchId:membership.branchId,
  branchCode:membership.branch?.code??null,
  branchName:membership.branch?.name??null,
  departmentId:membership.departmentId,
  departmentCode:membership.department?.code??null,
  departmentName:membership.department?.name??null
 };
}

export function resolveActiveScope(memberships:TenantScope[],request:AuthRequest):TenantScope|null {
 if(!memberships.length)return null;
 const companyId=request.headers['x-yascai-company-id'];
 const branchId=request.headers['x-yascai-branch-id'];
 const departmentId=request.headers['x-yascai-department-id'];
 if(typeof companyId!=='string' && typeof branchId!=='string' && typeof departmentId!=='string')return memberships[0]!;
 return memberships.find(scope =>
  (typeof companyId!=='string'||scope.companyId===companyId) &&
  (typeof branchId!=='string'||scope.branchId===branchId) &&
  (typeof departmentId!=='string'||scope.departmentId===departmentId)
 )??null;
}

@Injectable()
export class AuthService {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService, @Inject(ConfigService) private readonly config:ConfigService) {}
 get production(){return this.config.getOrThrow<string>('NODE_ENV')==='production';}
 get cookieName(){return this.production?'__Host-yascai_session':'yascai_session';}
 get cookieOptions():CookieOptions{return {httpOnly:true,secure:this.production,sameSite:'strict',path:'/'};}
 assertOrigin(request:AuthRequest) {
  if(request.headers.origin!==this.config.getOrThrow<string>('WEB_ORIGIN')) throw new ForbiddenException('Untrusted request origin');
 }
 assertCsrf(request:AuthRequest, auth:AuthContext) {
  this.assertOrigin(request);
  const csrf=request.headers['x-csrf-token'];
  if(typeof csrf!=='string' || !/^[a-f0-9]{64}$/.test(csrf) || !timingSafeEqual(Buffer.from(csrf),Buffer.from(auth.csrfToken))) throw new ForbiddenException('Invalid CSRF token');
 }
 private async throttle(email:string,ip:string) {
  const windowStart=new Date(Math.floor(Date.now()/900000)*900000);
  for(const [key,limit] of [[tokenHash('email:'+email),10],[tokenHash('ip:'+ip),100]] as const){
   const rows=await this.database.client.$queryRaw<{attempts:number}[]>`
    INSERT INTO "LoginThrottle" (id,key,"windowStart",attempts,"createdAt") VALUES (gen_random_uuid(),${key},${windowStart},1,now())
    ON CONFLICT (key) DO UPDATE SET attempts=CASE WHEN "LoginThrottle"."windowStart"=EXCLUDED."windowStart" THEN "LoginThrottle".attempts+1 ELSE 1 END,"windowStart"=EXCLUDED."windowStart" RETURNING attempts`;
   if(rows[0]!.attempts>limit) throw new HttpException('Too many sign-in attempts. Try again later.',429);
  }
 }
 async login(input:Login,request:AuthRequest) {
  await this.throttle(input.email,request.ip??request.socket?.remoteAddress??'unknown');
  const user=await this.database.client.user.findUnique({where:{email:input.email},include:{roleAssignment_user:{where:{revokedAt:null}},companyMemberships:{where:{active:true,revokedAt:null},include:{company:true,branch:true,department:true},orderBy:{createdAt:'asc'}}}});
  const valid=await verifyPassword(input.password,user?.passwordHash??dummyHash);
  if(!valid || !user?.active || (this.production && user.developmentOnly)) throw new UnauthorizedException('Invalid email or password');
  if(!user.companyMemberships.length) throw new UnauthorizedException('No active company, branch or department membership');
  const token=randomBytes(32).toString('hex'); const csrfToken=randomBytes(32).toString('hex');
  const expiresAt=new Date(Date.now()+this.config.getOrThrow<number>('SESSION_TTL_SECONDS')*1000);
  const oldToken=readCookie(request,this.cookieName);
  await this.database.client.$transaction(async tx=>{
   if(oldToken) await tx.authSession.updateMany({where:{tokenHash:tokenHash(oldToken),revokedAt:null},data:{revokedAt:new Date()}});
   const session=await tx.authSession.create({data:{userId:user.id,tokenHash:tokenHash(token),csrfToken,expiresAt}});
   await tx.auditEntry.create({data:{actorId:user.id,action:'AUTH_LOGIN',entityType:'AuthSession',entityId:session.id,currentState:{authenticated:true},reason:'Password authentication'}});
  });
  const memberships=user.companyMemberships.map(tenantScope);
  const activeScope=resolveActiveScope(memberships,request);
  if(!activeScope) throw new ForbiddenException('Requested tenant scope is not assigned to this user');
  return {token,session:sessionSchema.parse({user:{id:user.id,email:user.email,displayName:user.displayName,developmentOnly:user.developmentOnly,roles:user.roleAssignment_user.map(r=>r.role),permissions:permissionsForRoles(user.roleAssignment_user.map(r=>r.role)),activeScope},csrfToken,expiresAt:expiresAt.toISOString(),memberships,activeScope})};
 }
 async authenticate(request:AuthRequest):Promise<AuthContext> {
  const token=readCookie(request,this.cookieName);
  if(!token) throw new UnauthorizedException('Sign in required');
  const session=await this.database.client.authSession.findUnique({where:{tokenHash:tokenHash(token)},include:{user:{include:{roleAssignment_user:{where:{revokedAt:null}},companyMemberships:{where:{active:true,revokedAt:null},include:{company:true,branch:true,department:true},orderBy:{createdAt:'asc'}}}}}});
  if(!session || session.revokedAt || session.expiresAt<=new Date() || !session.user.active || (this.production && session.user.developmentOnly)) throw new UnauthorizedException('Session expired or invalid');
  const user=session.user; const roles=user.roleAssignment_user.map(r=>r.role);
  const memberships=user.companyMemberships.map(tenantScope);
  if(!memberships.length) throw new UnauthorizedException('No active company, branch or department membership');
  const activeScope=resolveActiveScope(memberships,request);
  if(!activeScope) throw new ForbiddenException('Requested tenant scope is not assigned to this user');
  return {...sessionSchema.parse({user:{id:user.id,email:user.email,displayName:user.displayName,developmentOnly:user.developmentOnly,roles,permissions:permissionsForRoles(roles),activeScope},csrfToken:session.csrfToken,expiresAt:session.expiresAt.toISOString(),memberships,activeScope}),sessionId:session.id};
 }
 async logout(auth:AuthContext) {
  await this.database.client.$transaction(async tx=>{
   const changed=await tx.authSession.updateMany({where:{id:auth.sessionId,revokedAt:null},data:{revokedAt:new Date()}});
   if(changed.count) await tx.auditEntry.create({data:{actorId:auth.user.id,action:'AUTH_LOGOUT',entityType:'AuthSession',entityId:auth.sessionId,priorState:{authenticated:true},currentState:{authenticated:false},reason:'User signed out'}});
  });
 }
}
