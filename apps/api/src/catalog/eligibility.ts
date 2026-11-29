import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
// Reuse in later batch-creation transactions; it never creates or advances a batch.
export async function assertProductionEligible(tx:Prisma.TransactionClient,selection:{productId:string;bomId:string;templateId:string;finalSpecificationId:string}){
 const {productId,bomId,templateId,finalSpecificationId}=selection;
 const [product,bom,template,final]=await Promise.all([tx.product.findUnique({where:{id:productId}}),tx.bomRevision.findUnique({where:{id:bomId},include:{bomLine_bom:{include:{material:true}}}}),tx.productionTemplateVersion.findUnique({where:{id:templateId},include:{stageDefinition_template:{include:{qcSpecification:{include:{qCCheckDefinition_specification:true}}}}}}),tx.qCSpecification.findUnique({where:{id:finalSpecificationId},include:{qCCheckDefinition_specification:true}})]);
 const approved=(d:{status:string;demoOnly:boolean;productId:string|null;qaApprovedById:string|null;productionApprovedById:string|null;approvedAt:Date|null}|null)=>d && d.productId===productId && d.status==='APPROVED' && !d.demoOnly && d.approvedAt && d.qaApprovedById && d.productionApprovedById && d.qaApprovedById!==d.productionApprovedById;
 if(!product?.active || !approved(bom) || !approved(template) || !approved(final) || final?.scope!=='FINAL' || !bom?.bomLine_bom.length || bom.bomLine_bom.some(l=>!l.material.active || l.material.demoOnly) || !template?.stageDefinition_template.length || !final.qCCheckDefinition_specification.some(c=>c.mandatory))throw new ConflictException('Production requires complete, approved, non-demo product definitions');
 for(const stage of template.stageDefinition_template){if(stage.mandatoryQC && (!approved(stage.qcSpecification) || !stage.qcSpecification?.qCCheckDefinition_specification.some(c=>c.mandatory)))throw new ConflictException('A mandatory stage QC specification is unapproved or incomplete');}
}
