import { z } from 'zod';
const schema = z.object({
 NODE_ENV:z.enum(['development','test','production']).default('development'),
 PORT:z.coerce.number().int().min(1).max(65535).default(3000),
 WEB_ORIGIN:z.url().refine(v=>new URL(v).origin===v,'Use an exact origin without a trailing slash').default('http://127.0.0.1:5173'),
 DATABASE_URL:z.url().refine(v=>/^postgres(ql)?:/.test(v),'PostgreSQL URL required'),
 SESSION_TTL_SECONDS:z.coerce.number().int().min(60).max(86400).default(28800),
}).superRefine((v,ctx)=>{
 if(v.NODE_ENV==='production' && !v.WEB_ORIGIN.startsWith('https://')) ctx.addIssue({code:'custom',path:['WEB_ORIGIN'],message:'Production requires an HTTPS web origin'});
});
export function validateEnvironment(env: Record<string, unknown>) {return schema.parse(env);}
