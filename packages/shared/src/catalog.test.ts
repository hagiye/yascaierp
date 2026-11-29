import { it,expect } from 'vitest';
import { bomInputSchema,qcInputSchema,decimalSchema,productInputSchema } from './catalog.js';
import { permissionsForRoles } from './auth.js';
const id='11111111-1111-4111-8111-111111111111';
it('accepts decimal strings exactly and rejects floats, excess precision and forged approval fields',()=>{
 expect(decimalSchema.parse('12345678901234.123456')).toBe('12345678901234.123456');expect(decimalSchema.safeParse(0.1).success).toBe(false);expect(decimalSchema.safeParse('0.1234567').success).toBe(false);
 const bom={idempotencyKey:id,demoOnly:true,unitId:id,baseQuantity:'1',yieldFactor:'0.999999999',lines:[{materialId:id,unitId:id,quantity:'0.000001'}]};expect(bomInputSchema.safeParse(bom).success).toBe(true);expect(bomInputSchema.safeParse({...bom,status:'APPROVED'}).success).toBe(false);expect(bomInputSchema.safeParse({...bom,baseQuantity:'0'}).success).toBe(false);
});
it('validates complete qualitative/quantitative QC inputs and independent review roles',()=>{
 const check={code:'TEST',methodReference:'DEMO/UNAPPROVED',kind:'QUALITATIVE',mandatory:true,lowerLimit:null,upperLimit:null,expectedValue:'DEMO/UNAPPROVED',sampleRule:'DEMO/UNAPPROVED',requiredRole:'QC_TECHNICIAN',unitId:null};const qc={idempotencyKey:id,code:'STAGE_1',scope:'STAGE',demoOnly:true,checks:[check]};expect(qcInputSchema.safeParse(qc).success).toBe(true);expect(qcInputSchema.safeParse({...qc,checks:[{...check,expectedValue:null}]}).success).toBe(false);expect(qcInputSchema.safeParse({...qc,checks:[{...check,requiredRole:'PRODUCTION'}]}).success).toBe(false);
 expect(permissionsForRoles(['ADMIN'])).not.toContain('catalog.approve-qa');expect(permissionsForRoles(['PRODUCTION'])).not.toContain('catalog.approve-qa');expect(permissionsForRoles(['QA_MANAGER'])).toContain('catalog.approve-qa');
 expect(productInputSchema.safeParse({idempotencyKey:id,code:'TEST',name:'Test',category:'UNDEFINED',unitId:id}).success).toBe(false);
});
