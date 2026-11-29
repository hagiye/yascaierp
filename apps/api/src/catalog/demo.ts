import type { PrismaClient, ProductCategory } from '../generated/prisma/client.js';
export const demoRoutes:{code:string;name:string;category:ProductCategory;stages:string[]}[]=[
 {code:'LABELING-CASEIN',name:'Labeling Adhesive (Casein-based)',category:'LABELING_CASEIN',stages:['Material QC','Weighing','Hydration','Mixing','Conditioning','Screening','Final application test','Packaging']},
 {code:'CORRUGATION-PASTING',name:'Corrugation and Pasting Starch',category:'CORRUGATION_PASTING',stages:['Material QC','Weighing','Carrier phase (if applicable)','Secondary starch','Blend','Condition','Bond/application test','Packaging']},
 {code:'SIZING',name:'Sizing Starch',category:'SIZING',stages:['Material QC','Recipe selection','Dispersion','Cooking/treatment if applicable','Adjustment','Stabilization','Sizing test','Packaging']},
 {code:'LAMINATION',name:'Lamination Adhesive',category:'LAMINATION',stages:['Incoming QC','Formulation','Mixing','Dispersion','Conditioning','Filtration','Laminate bond test','Packaging']},
 {code:'WOOD',name:'Wood Adhesive',category:'WOOD',stages:['Incoming QC','Grade selection','Charging','Blending','Conditioning','Screening','Wood bond test','Packaging']},
 {code:'PET',name:'PET Adhesive',category:'PET',stages:['Incoming QC','Application selection','Mixing','Conditioning','Property adjustment','Screening','PET adhesion/compatibility test','Packaging']},
];
const label='DEMO/UNAPPROVED';
export async function seedDemoCatalog(prisma:PrismaClient,actorId:string){
 for(const route of demoRoutes)await prisma.$transaction(async tx=>{
  const unit=await tx.unit.upsert({where:{code:'KG'},create:{code:'KG',name:'Kilogram',dimension:'mass'},update:{}});
  if(unit.dimension!=='mass')throw new Error('KG unit conflicts with existing data');
  const material=await tx.rawMaterial.upsert({where:{code:'DEMO-PLACEHOLDER'},create:{code:'DEMO-PLACEHOLDER',name:label+' placeholder material (not a recipe)',unitId:unit.id,demoOnly:true},update:{}});
  if(!material.demoOnly || material.unitId!==unit.id || !material.name.startsWith(label))throw new Error('Refusing to use a real material as a demo placeholder');
  const p=await tx.product.upsert({where:{code:route.code},create:{code:route.code,name:route.name,category:route.category,unitId:unit.id},update:{}});
  if(p.category!==route.category || p.unitId!==unit.id)throw new Error('Seed product conflicts with existing configuration');
  await tx.$queryRaw`SELECT id FROM "Product" WHERE id=${p.id}::uuid FOR UPDATE`;
  const key='seed:catalog:'+route.code+':v1';if(await tx.outboxEvent.findUnique({where:{deduplicationKey:key}}))return;
  const specs:string[]=[];
  for(let i=0;i<route.stages.length+1;i++){
   const scope=i===route.stages.length?'FINAL':'STAGE';const code=scope==='FINAL'?'DEMO_FINAL':'DEMO_STAGE_'+String(i+1).padStart(2,'0');
   const latest=await tx.qCSpecification.aggregate({where:{productId:p.id,code,scope},_max:{version:true}});
   const q=await tx.qCSpecification.create({data:{productId:p.id,code,scope,version:(latest._max.version??0)+1,createdById:actorId,demoOnly:true,qCCheckDefinition_specification:{create:{code:'DEMO_CHECK',kind:'QUALITATIVE',mandatory:true,methodReference:label+' / QA must define the actual method',expectedValue:label+' / QA must define the actual acceptance criteria',sampleRule:label+' / QA must define sample identity and sampling rules',requiredRole:'QC_TECHNICIAN'}}}});specs.push(q.id);
  }
  const latestBom=await tx.bomRevision.aggregate({where:{productId:p.id},_max:{revision:true}});
  await tx.bomRevision.create({data:{productId:p.id,revision:(latestBom._max.revision??0)+1,createdById:actorId,unitId:unit.id,baseQuantity:'1',yieldFactor:'1',demoOnly:true,bomLine_bom:{create:{lineNumber:1,materialId:material.id,unitId:unit.id,quantity:'1'}}}});
  const latestTemplate=await tx.productionTemplateVersion.aggregate({where:{productId:p.id},_max:{version:true}});
  await tx.productionTemplateVersion.create({data:{productId:p.id,version:(latestTemplate._max.version??0)+1,name:label+' / '+route.name,createdById:actorId,demoOnly:true,stageDefinition_template:{create:route.stages.map((name,i)=>({sequence:i+1,name,instructions:label+' / Illustrative stage only. YASCAI Production and QA must define and sign off instructions, parameters and SOPs.',mandatoryQC:true,requiredRole:'PRODUCTION',qcSpecificationId:specs[i]!}))}}});
  await tx.auditEntry.create({data:{actorId,action:'DEMO_CATALOG_SEEDED',entityType:'Product',entityId:p.id,currentState:{demoOnly:true,category:route.category},reason:label+' / Explicit local development seed; no validated recipe or QC limit supplied'}});
  await tx.outboxEvent.create({data:{actorId,eventType:'DEMO_CATALOG_SEEDED',entityType:'Product',entityId:p.id,payload:{demoOnly:true},deduplicationKey:key}});
 },{timeout:15000});
}
