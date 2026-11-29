import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@yascai/shared';
import { AuthService } from './auth.service.js';
import type { AuthRequest, AuthResponse } from './http.js';
const ACCESS='yascai:access';
type Access={public:true}|{permissions:Permission[]};
export const Public=()=>SetMetadata(ACCESS,{public:true} satisfies Access);
export const RequirePermissions=(...permissions:Permission[])=>SetMetadata(ACCESS,{permissions} satisfies Access);
export const Authenticated=()=>RequirePermissions();
@Injectable()
export class AccessGuard implements CanActivate {
 constructor(@Inject(Reflector) private readonly reflector:Reflector,@Inject(AuthService) private readonly auth:AuthService){}
 async canActivate(context:ExecutionContext){
  const request=context.switchToHttp().getRequest<AuthRequest>();
  const response=context.switchToHttp().getResponse<AuthResponse>();
  response.setHeader('Cache-Control','no-store');
  const access=this.reflector.getAllAndOverride<Access>(ACCESS,[context.getHandler(),context.getClass()]);
  const unsafe=!['GET','HEAD','OPTIONS'].includes(request.method??'');
  if(access && 'public' in access){if(unsafe)this.auth.assertOrigin(request);return true;}
  request.auth=await this.auth.authenticate(request);
  if(unsafe)this.auth.assertCsrf(request,request.auth);
  // Even signed-in users cannot call a route without an explicit access policy.
  if(!access || !('permissions' in access) || !access.permissions.every(p=>request.auth!.user.permissions.includes(p))) throw new ForbiddenException('Permission denied');
  return true;
 }
}
