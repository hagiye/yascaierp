import { expect, it } from 'vitest';
import { healthSchema, readinessSchema } from './index.js';
it('rejects malformed health and readiness responses', () => {
 expect(healthSchema.safeParse({status:'ok',service:'other'}).success).toBe(false);
 expect(readinessSchema.safeParse({status:'ready',database:'up',secret:'hidden'}).success).toBe(false);
 expect(readinessSchema.safeParse({status:'ready',database:'down'}).success).toBe(false);
});
