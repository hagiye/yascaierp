import { ForbiddenException } from '@nestjs/common';
import type { TenantScope } from '@yascai/shared';
import type { AuthRequest } from './http.js';

export function activeTenantScope(request:AuthRequest):TenantScope {
 const scope=request.auth?.activeScope;
 tenantRecordScope(scope);
 return scope!;
}

export function tenantRecordScope(scope:TenantScope|null|undefined) {
 if(!scope?.companyId||!scope.branchId||!scope.departmentId) {
  throw new ForbiddenException('A company, branch and department scope is required');
 }
 return {companyId:scope.companyId,branchId:scope.branchId,departmentId:scope.departmentId};
}
