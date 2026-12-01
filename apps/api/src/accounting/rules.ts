import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
export const D=(v:string|number|Prisma.Decimal)=>new Prisma.Decimal(v);
export function exact(v:string,precision:number){const n=D(v);if(!n.isFinite()||n.abs().gte('1000000000000000000')||n.decimalPlaces()>precision)throw new BadRequestException('Amount exceeds configured currency precision');return n;}
export function openDate(date:string,lockedThrough:string|null){if(lockedThrough&&date<=lockedThrough)throw new ConflictException('Accounting period is locked');if(date>new Date().toISOString().slice(0,10))throw new BadRequestException('Future accounting dates cannot be posted');}
export function balanced(lines:{debit:string;credit:string}[]){let debit=D(0),credit=D(0);for(const l of lines){const d=D(l.debit),c=D(l.credit);if(d.lt(0)||c.lt(0)||d.gt(0)===c.gt(0))throw new BadRequestException('Each journal line must have one positive debit or credit');debit=debit.plus(d);credit=credit.plus(c);}if(!debit.gt(0)||!debit.eq(credit))throw new BadRequestException('Journal entry must balance');}
export function paymentLimit(amount:string,outstanding:string){if(!D(amount).gt(0)||D(amount).gt(outstanding))throw new ConflictException('Payment exceeds outstanding balance');}
