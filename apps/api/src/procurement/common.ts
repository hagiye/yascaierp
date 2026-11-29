import { BadRequestException,ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { D } from '../materials/calculation.js';
export const named=(v:{id:string;code:string;name:string})=>({id:v.id,code:v.code,name:v.name});
export function money(value:InstanceType<typeof D>){if(!value.isFinite()||value.lt(0)||value.gte('100000000000000'))throw new BadRequestException('Budget exceeds supported precision');return value.toDecimalPlaces(6,D.ROUND_CEIL).toFixed();}
export const specificationInclude={qCCheckDefinition_specification:true} as const;
export async function approvedIncoming(tx:Prisma.TransactionClient,id:string,materialId:string){
 const spec=await tx.qCSpecification.findUnique({where:{id},include:specificationInclude});
 if(!spec||spec.materialId!==materialId||spec.scope!=='INCOMING'||spec.status!=='APPROVED'||spec.demoOnly||!spec.approvedAt||!spec.qaApprovedById||!spec.productionApprovedById||spec.qaApprovedById===spec.productionApprovedById||!spec.qCCheckDefinition_specification.some(c=>c.mandatory))throw new ConflictException('A complete approved non-demo incoming specification for this material is required');return spec;
}
export const checkView=(c:{id:string;code:string;methodReference:string;kind:string;mandatory:boolean;lowerLimit:Prisma.Decimal|null;upperLimit:Prisma.Decimal|null;expectedValue:string|null;sampleRule:string;requiredRole:string;unitId:string|null})=>({id:c.id,code:c.code,methodReference:c.methodReference,kind:c.kind,mandatory:c.mandatory,lowerLimit:c.lowerLimit?.toFixed()??null,upperLimit:c.upperLimit?.toFixed()??null,expectedValue:c.expectedValue,sampleRule:c.sampleRule,requiredRole:c.requiredRole,unitId:c.unitId});
