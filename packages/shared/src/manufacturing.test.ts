import { expect,it } from 'vitest';
import { batchActionSchema,stageCompletionSchema } from './manufacturing.js';
const action={idempotencyKey:'11111111-1111-4111-8111-111111111111',reason:'DEMO/UNAPPROVED'};
const completion={...action,operator:'DEMO operator',quantity:'1.000001',completedAt:'2030-01-01T00:00:00Z',measurements:[{name:'DEMO process reading',value:'-1.000001',unit:'DEMO unit'}],deviations:''};
it('keeps exact production measurements and rejects status injection and invalid quantities',()=>{
 expect(stageCompletionSchema.parse(completion).quantity).toBe('1.000001');
 for(const value of [{...completion,status:'PASSED'},{...completion,quantity:1.1},{...completion,quantity:'0'},{...completion,measurements:[{name:'x',value:'NaN',unit:'x'}]}])expect(stageCompletionSchema.safeParse(value).success).toBe(false);
 expect(batchActionSchema.safeParse({...action,outcome:'PASS'}).success).toBe(false);
});
