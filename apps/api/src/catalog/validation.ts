import type { Prisma } from '../generated/prisma/client.js';
import type { BomInput, QCInput, TemplateInput } from '@yascai/shared';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma as P } from '../generated/prisma/client.js';
export async function validateBom(tx:Prisma.TransactionClient,productId:string,input:BomInput){
 const product=await tx.product.findUnique({where:{id:productId}});
 if(!product)throw new BadRequestException('Product not found');
 async function compatible(from:string,to:string){if(from===to)return;const units=await tx.unit.findMany({where:{id:{in:[from,to]}}});const conversion=await tx.unitConversion.findUnique({where:{fromUnitId_toUnitId:{fromUnitId:from,toUnitId:to}}});if(units.length!==2||units[0]!.dimension!==units[1]!.dimension||!conversion)throw new BadRequestException('An explicit conversion between compatible units is required');}
 await compatible(product.unitId,input.unitId);
 for(const line of input.lines){const material=await tx.rawMaterial.findUnique({where:{id:line.materialId}});if(!material?.active)throw new BadRequestException('Use an active material');await compatible(line.unitId,material.unitId);if(!input.demoOnly && material.demoOnly)throw new BadRequestException('Demo materials cannot be used in a real BOM');}
 if(new Set(input.lines.map(l=>l.materialId)).size!==input.lines.length)throw new BadRequestException('Duplicate materials must be combined into one BOM line');
}
export function validateChecks(input:QCInput){
 if(new Set(input.checks.map(c=>c.code)).size!==input.checks.length)throw new BadRequestException('Check codes must be unique');
 if(!input.checks.some(c=>c.mandatory))throw new BadRequestException('At least one mandatory check is required');
 for(const c of input.checks)if(c.lowerLimit!==null && c.upperLimit!==null && new P.Decimal(c.lowerLimit).gt(c.upperLimit))throw new BadRequestException('Lower limit exceeds upper limit');
}
export async function validateStages(tx:Prisma.TransactionClient,productId:string,input:TemplateInput,approved=false){
 if(!input.stages.some(s=>s.mandatoryQC))throw new BadRequestException('At least one mandatory QC gate is required');
 for(const stage of input.stages){
  if(stage.mandatoryQC && !stage.qcSpecificationId)throw new BadRequestException('Mandatory stages require a QC specification');
  if(stage.qcSpecificationId){const q=await tx.qCSpecification.findUnique({where:{id:stage.qcSpecificationId},include:{qCCheckDefinition_specification:true}});if(!q || q.productId!==productId || q.scope!=='STAGE')throw new BadRequestException('Stage QC specification must belong to this product');if(!q.qCCheckDefinition_specification.some(c=>c.mandatory))throw new BadRequestException('Stage specification requires mandatory checks');if(approved && (q.status!=='APPROVED' || q.demoOnly))throw new ConflictException('Stage QC specifications must be approved and non-demo before template review');}
 }
}
