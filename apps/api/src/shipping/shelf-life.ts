import { ConflictException } from '@nestjs/common';
export function localDay(date:Date){return date.toLocaleDateString('en-CA',{timeZone:'Africa/Nairobi'});}
export function assertShelfLife(release:{createdAt:Date;expiresOn:Date|null},at:Date,minimumDays:number){
 const manufactured=localDay(release.createdAt),day=localDay(at),expiry=release.expiresOn?.toISOString().slice(0,10);
 if(!expiry||expiry<=manufactured||day<manufactured)throw new ConflictException('Valid QA release manufacturing date and expiry date required');
 const remaining=(Date.parse(expiry)-Date.parse(day))/86400000;
 if(remaining<=0||remaining<minimumDays)throw new ConflictException('Expired stock or insufficient customer remaining shelf life');
 return {manufacturedOn:manufactured,expiresOn:expiry};
}
