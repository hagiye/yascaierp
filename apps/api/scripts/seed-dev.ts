import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { config } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { roleSchema } from '@yascai/shared';
import { hashPassword } from '../src/auth/password.js';
config({quiet:true});
if(process.env.NODE_ENV!=='development')throw new Error('Development seeding requires NODE_ENV=development');
const url=new URL(process.env.DATABASE_URL??'');
if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw new Error('Development seeding requires a local database');
const prisma=new PrismaClient({adapter:new PrismaPg({options:'-c timezone=UTC',connectionString:url.toString()})});
try {
 const accounts=[];
 const company=await prisma.company.upsert({where:{code:'YASCAI'},create:{code:'YASCAI',name:'YASCAI & Family PLC',active:true},update:{name:'YASCAI & Family PLC',active:true}});
 const branch=await prisma.branch.upsert({where:{companyId_code:{companyId:company.id,code:'ADDIS'}},create:{companyId:company.id,code:'ADDIS',name:'DEMO/UNAPPROVED Addis Ababa',active:true},update:{name:'DEMO/UNAPPROVED Addis Ababa',active:true}});
 const department=await prisma.department.upsert({where:{companyId_code:{companyId:company.id,code:'ERP'}},create:{companyId:company.id,branchId:branch.id,code:'ERP',name:'DEMO/UNAPPROVED ERP',active:true},update:{branchId:branch.id,name:'DEMO/UNAPPROVED ERP',active:true}});
 for(const role of roleSchema.options){
  const email=role.toLowerCase()+'@dev.yascai.invalid';const password=randomBytes(24).toString('base64url');
  const passwordHash=await hashPassword(password);
  await prisma.$transaction(async tx=>{
   const existing=await tx.user.findUnique({where:{email}});
   if(existing && !existing.developmentOnly)throw new Error('Refusing to overwrite a non-development account');
   const user=await tx.user.upsert({where:{email},create:{email,displayName:'DEMO/UNAPPROVED '+role,passwordHash,active:true,developmentOnly:true},update:{passwordHash,active:true}});
   await tx.roleAssignment.updateMany({where:{userId:user.id,role:{not:role},revokedAt:null},data:{revokedAt:new Date()}});
   await tx.roleAssignment.upsert({where:{userId_role:{userId:user.id,role}},create:{userId:user.id,role,grantedById:user.id},update:{revokedAt:null}});
   await tx.companyMembership.upsert({where:{userId_companyId_branchId_departmentId:{userId:user.id,companyId:company.id,branchId:branch.id,departmentId:department.id}},create:{userId:user.id,companyId:company.id,branchId:branch.id,departmentId:department.id,active:true},update:{active:true,revokedAt:null}});
   await tx.authSession.updateMany({where:{userId:user.id,revokedAt:null},data:{revokedAt:new Date()}});
   await tx.auditEntry.create({data:{actorId:user.id,entityType:'User',entityId:user.id,action:'DEV_ACCOUNT_SEEDED',currentState:{developmentOnly:true,role},reason:'Explicit local development-only seed; rotates credentials and revokes sessions'}});
  });
  accounts.push({role,email,password});
 }
 await writeFile('.dev-accounts.json',JSON.stringify({notice:'DEVELOPMENT ONLY / DEMO/UNAPPROVED / NEVER USE IN PRODUCTION',accounts},null,2)+'\n',{mode:0o600});
 console.log('Development accounts created. Credentials saved to apps/api/.dev-accounts.json (ignored by source control). Rerunning rotates passwords.');
} finally {await prisma.$disconnect();}
