import { config } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { seedDemoCatalog } from '../src/catalog/demo.js';
config({quiet:true});
if(process.env.NODE_ENV!=='development')throw new Error('Demo catalog seeding requires NODE_ENV=development');
const url=new URL(process.env.DATABASE_URL??'');
if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw new Error('Demo catalog seeding requires a local database');
const prisma=new PrismaClient({adapter:new PrismaPg({options:'-c timezone=UTC',connectionString:url.toString()})});
try {const actor=await prisma.user.findFirst({where:{active:true,developmentOnly:true,roleAssignment_user:{some:{role:'PRODUCTION',revokedAt:null}}}});if(!actor)throw new Error('Run npm run seed:dev first');await seedDemoCatalog(prisma,actor.id);console.log('Six product configurations seeded as DEMO/UNAPPROVED drafts. No validated recipes, methods, QC tolerances or approvals supplied.');}finally{await prisma.$disconnect();}
