import { ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { SessionUser } from '@yascai/shared';
import { Prisma,type PrismaClient } from '../generated/prisma/client.js';
export type OrderTx=Prisma.TransactionClient;
export async function orderRequest(prisma:PrismaClient,key:string,actor:SessionUser,operation:string,input:unknown,run:(tx:OrderTx,requestHash:string)=>Promise<string>,isolationLevel?:'RepeatableRead'){
 const requestHash=createHash('sha256').update(JSON.stringify({actorId:actor.id,operation,input})).digest('hex');
 try{return await prisma.$transaction(async tx=>{
  const deduplicationKey='orders:'+key;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${deduplicationKey},0))::text AS locked`;
  const previous=await tx.outboxEvent.findUnique({where:{deduplicationKey}});
  if(previous){if((previous.payload as {requestHash?:string}).requestHash!==requestHash)throw new ConflictException('Request key was used for different content or another actor');return previous.entityId;}
  return run(tx,requestHash);
 },{timeout:15000,...(isolationLevel?{isolationLevel}:{})});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError && ['P2002','P2003','P2034'].includes(e.code))throw new ConflictException('Reference conflict or concurrent update. Reload and retry with the same request key.');throw e;}
}
