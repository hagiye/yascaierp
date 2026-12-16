import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Module, Post, Req, Res } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { loginSchema, navigationModules, sessionSchema, workspaceSchema } from '@yascai/shared';
import { AuthService } from './auth.service.js';
import { AccessGuard, Authenticated, Public } from './access.guard.js';
import type { AuthRequest, AuthResponse } from './http.js';
import { DatabaseModule } from '../database.service.js';
@Controller('auth')
export class AuthController {
 constructor(@Inject(AuthService) private readonly auth:AuthService){}
 @Post('login') @Public() @HttpCode(200)
 async login(@Body() body:unknown,@Req() request:AuthRequest,@Res({passthrough:true}) response:AuthResponse){
  const parsed=loginSchema.safeParse(body);
  if(!parsed.success)throw new BadRequestException('Valid email and password required; unknown fields are not allowed');
  const result=await this.auth.login(parsed.data,request);
  response.cookie(this.auth.cookieName,result.token,{...this.auth.cookieOptions,maxAge:Math.max(0,Date.parse(result.session.expiresAt)-Date.now())});
  return result.session;
 }
 @Get('me') @Authenticated()
 me(@Req() request:AuthRequest){const {user,csrfToken,expiresAt,memberships,activeScope}=request.auth!;return sessionSchema.parse({user:{...user,activeScope},csrfToken,expiresAt,memberships,activeScope});}
 @Post('logout') @Authenticated() @HttpCode(204)
 async logout(@Req() request:AuthRequest,@Res({passthrough:true}) response:AuthResponse){
  await this.auth.logout(request.auth!); response.clearCookie(this.auth.cookieName,this.auth.cookieOptions);
 }
}
@Controller('workspace')
export class WorkspaceController {
 @Get() @Authenticated()
 work(@Req() request:AuthRequest){return workspaceSchema.parse({modules:navigationModules.filter(m=>request.auth!.user.permissions.includes(m.permission))});}
}
@Module({imports:[DatabaseModule],controllers:[AuthController,WorkspaceController],providers:[AuthService,{provide:APP_GUARD,useClass:AccessGuard}],exports:[AuthService]})
export class AuthModule {}
