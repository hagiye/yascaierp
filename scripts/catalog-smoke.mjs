import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { productListSchema, productDetailSchema, sessionSchema } from '@yascai/shared';
const origin='http://127.0.0.1:5173';
const accounts=JSON.parse(await readFile(new URL('../apps/api/.dev-accounts.json',import.meta.url),'utf8')).accounts;
async function signIn(role){
 const account=accounts.find(a=>a.role===role);
 const r=await fetch(origin+'/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email:account.email,password:account.password})});assert.equal(r.status,200);
 return {session:sessionSchema.parse(await r.json()),cookie:r.headers.get('set-cookie').split(';')[0]};
}
const prod=await signIn('PRODUCTION');let qa;
const call=(actor,path,body)=>fetch(origin+path,{method:body?'POST':'GET',headers:{Origin:origin,Cookie:actor.cookie,'X-CSRF-Token':actor.session.csrfToken,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
try {
 const list=await call(prod,'/api/products');assert.equal(list.status,200);const products=productListSchema.parse(await list.json());assert.equal(products.length,6);assert.equal(new Set(products.map(p=>p.category)).size,6);
 for(const p of products){const response=await call(prod,'/api/products/'+p.id);assert.equal(response.status,200);const detail=productDetailSchema.parse(await response.json());assert.equal(detail.templates[0].stages.length,8);assert.equal(detail.specifications.length,9);assert.ok([...detail.boms,...detail.templates,...detail.specifications].every(d=>d.demoOnly&&d.status==='DRAFT'));
  const path=`/api/products/${p.id}/definitions/BOM/${detail.boms[0].id}`;
  assert.equal((await call(prod,path+'/approve-qa',{idempotencyKey:randomUUID(),reason:'DEMO/UNAPPROVED smoke test',evidenceReference:'DEMO/UNAPPROVED'})).status,403);
 }
 qa=await signIn('QA_MANAGER');const p=products[0];const d=productDetailSchema.parse(await (await call(qa,'/api/products/'+p.id)).json());
 assert.equal((await call(qa,`/api/products/${p.id}/definitions/BOM/${d.boms[0].id}/approve-qa`,{idempotencyKey:randomUUID(),reason:'DEMO/UNAPPROVED smoke test',evidenceReference:'DEMO/UNAPPROVED'})).status,409);
 console.log('PASS six live product configurations, 48 stages, 54 demo QC versions; Production cannot approve QA and QA cannot approve demo definitions.');
} finally {
 for(const actor of [prod,qa].filter(Boolean)){const response=await call(actor,'/api/auth/logout',{});assert.equal(response.status,204);}
}
