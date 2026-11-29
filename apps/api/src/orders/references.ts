import { BadRequestException,Inject,Injectable } from '@nestjs/common';
import { customerSchema,contractSchema,orderOptionsSchema,type SessionUser } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { orderRequest,type OrderTx } from './transaction.js';
export const customerView=(c:{id:string;code:string;name:string;active:boolean})=>({id:c.id,code:c.code,name:c.name,active:c.active});
export const person={select:{id:true,displayName:true}};
export const contractInclude={approvedBy:person};
export const contractView=(c:{id:string;customerId:string;reference:string;approvalEvidence:string|null;documentUrl:string|null;approvedAt:Date|null;approvedBy:{id:string;displayName:string}|null})=>contractSchema.parse({id:c.id,customerId:c.customerId,reference:c.reference,approvalEvidence:c.approvalEvidence,documentUrl:c.documentUrl,approvedAt:c.approvedAt?.toISOString(),recordedBy:c.approvedBy});
@Injectable()
export class OrderReferences {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){}
 async options(){
  const [customers,contracts,products]=await this.database.client.$transaction([this.database.client.customer.findMany({where:{active:true},orderBy:{name:'asc'},take:500}),this.database.client.contractReference.findMany({where:{customer:{active:true},approvedAt:{not:null},approvedById:{not:null},approvalEvidence:{not:null}},include:contractInclude,orderBy:{reference:'asc'},take:1000}),this.database.client.product.findMany({where:{active:true},include:{unit:true},orderBy:{name:'asc'},take:500})]);
  return orderOptionsSchema.parse({customers:customers.map(customerView),contracts:contracts.map(contractView),products:products.map(p=>({id:p.id,code:p.code,name:p.name,category:p.category,active:p.active,unit:{id:p.unit.id,code:p.unit.code,name:p.unit.name}}))});
 }
 async createCustomer(input:{idempotencyKey:string;code:string;name:string},actor:SessionUser){
  const id=await orderRequest(this.database.client,input.idempotencyKey,actor,'CUSTOMER_CREATED',input,async(tx,requestHash)=>{const c=await tx.customer.create({data:{code:input.code,name:input.name}});await this.evidence(tx,actor,'CUSTOMER_CREATED','Customer',c.id,input.idempotencyKey,requestHash);return c.id;});return customerSchema.parse(customerView(await this.database.client.customer.findUniqueOrThrow({where:{id}})));
 }
 async recordContract(customerId:string,input:{idempotencyKey:string;reference:string;approvalEvidence:string;externallyApproved:true;documentUrl:string|null},actor:SessionUser){
  const id=await orderRequest(this.database.client,input.idempotencyKey,actor,'CONTRACT_REFERENCE_RECORDED',{customerId,...input},async(tx,requestHash)=>{
   const c=await tx.customer.findUnique({where:{id:customerId}});if(!c?.active)throw new BadRequestException('Choose an active customer');
   const contract=await tx.contractReference.create({data:{customerId,reference:input.reference,approvalEvidence:input.approvalEvidence,documentUrl:input.documentUrl,approvedById:actor.id,approvedAt:new Date()}});await this.evidence(tx,actor,'CONTRACT_REFERENCE_RECORDED','ContractReference',contract.id,input.idempotencyKey,requestHash);return contract.id;
  });return contractView(await this.database.client.contractReference.findUniqueOrThrow({where:{id},include:contractInclude}));
 }
 private async evidence(tx:OrderTx,actor:SessionUser,action:string,type:string,id:string,key:string,requestHash:string){
  await tx.auditEntry.create({data:{actorId:actor.id,action,entityType:type,entityId:id,currentState:{recorded:true},reason:action==='CONTRACT_REFERENCE_RECORDED'?'Marketing recorded evidence of an externally approved contract/PO; this is not contract signing':'Customer master created'}});
  await tx.outboxEvent.create({data:{actorId:actor.id,eventType:action,entityType:type,entityId:id,deduplicationKey:'orders:'+key,payload:{requestHash},status:'DELIVERED',deliveredAt:new Date()}});
 }
}
