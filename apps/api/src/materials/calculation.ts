import { ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
// Keep intermediate arithmetic above PostgreSQL numeric precision; round demand up once.
export const D=Prisma.Decimal.clone({precision:60});
export function demand(quantity:string,conversion:string,base:string,yieldFactor:string,lineQuantity:string,materialConversion:string){
 const value=new D(quantity).mul(conversion).div(base).div(yieldFactor).mul(lineQuantity).mul(materialConversion).toDecimalPlaces(6,D.ROUND_CEIL);
 if(!value.isFinite() || value.lte(0) || value.gte('100000000000000'))throw new ConflictException('Calculated demand exceeds supported quantity precision');
 return value.toFixed();
}
export const zero=()=>new D(0);
