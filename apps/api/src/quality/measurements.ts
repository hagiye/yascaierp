import { BadRequestException } from '@nestjs/common';
import type { QualityInspection } from '@yascai/shared';
import type { FrozenQCCheck,QCResult } from '../generated/prisma/client.js';
import { D } from '../materials/calculation.js';
export function requiredResultsPassed(checks:FrozenQCCheck[],results:Pick<QCResult,'checkId'|'outcome'|'numericValue'|'qualitativeValue'>[]){
 const mandatory=checks.filter(c=>c.mandatory);return mandatory.length>0&&mandatory.every(c=>{const r=results.find(r=>r.checkId===c.id);if(!r||r.outcome!=='PASS')return false;return c.kind==='QUALITATIVE'?!!c.expectedValue&&r.qualitativeValue===c.expectedValue:r.numericValue!==null&&(c.lowerLimit!==null||c.upperLimit!==null)&&(c.lowerLimit===null||r.numericValue.gte(c.lowerLimit))&&(c.upperLimit===null||r.numericValue.lte(c.upperLimit));});
}
export function measuredResults(checks:FrozenQCCheck[],values:QualityInspection['results']){
 const results=[];for(const c of checks){const r=values.find(r=>r.checkId===c.id);if(!r&&c.mandatory)throw new BadRequestException('Every mandatory frozen check requires measured evidence');if(!r)continue;if(r.methodReference!==c.methodReference)throw new BadRequestException('Use the exact frozen test method/reference');let pass=false;
  if(c.kind==='QUANTITATIVE'){if(r.numericValue===null||r.qualitativeValue!==null)throw new BadRequestException('Numeric check requires only a Decimal measurement');const v=new D(r.numericValue);pass=(c.lowerLimit!==null||c.upperLimit!==null)&&(c.lowerLimit===null||v.gte(c.lowerLimit.toFixed()))&&(c.upperLimit===null||v.lte(c.upperLimit.toFixed()));}
  else{if(r.qualitativeValue===null||r.numericValue!==null)throw new BadRequestException('Qualitative check requires only a text observation');pass=!!c.expectedValue&&r.qualitativeValue===c.expectedValue;}
  results.push({checkId:c.id,outcome:pass?'PASS' as const:'FAIL' as const,numericValue:r.numericValue,qualitativeValue:r.qualitativeValue,evidence:{methodReference:r.methodReference,reference:r.evidence,attachments:r.attachments}});
 }
 if(results.length!==values.length)throw new BadRequestException('Check does not belong to this inspection subject');return results;
}
