import { healthSchema, readinessSchema, sessionSchema, workspaceSchema, type Login } from '@yascai/shared';
const base=(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/,'');
export class ApiError extends Error {
 constructor(public readonly status:number,message:string){super(message);}
}
export async function request(path:string,options:RequestInit={}) {
 const response=await fetch(base+path,{credentials:'include',signal:AbortSignal.timeout(10000),...options});
 if(!response.ok && response.status>=400 && response.status<500 && response.status!==401){const body=await response.json().catch(()=>null) as {message?:unknown}|null;const message=body?.message;if(typeof message==='string')throw new ApiError(response.status,message);}
 if(!response.ok) throw new ApiError(response.status,response.status===401?'Sign in required':response.status===403?'Permission denied':response.status===429?'Too many sign-in attempts. Try again later.':'Request failed. Please try again.');
 return response;
}
export async function getHealth(){const r=await request('/api/health');return healthSchema.parse(await r.json());}
export async function getReadiness(){
 try {const r=await request('/api/ready');return readinessSchema.parse(await r.json());}
 catch(e){if(e instanceof ApiError)throw new Error('Database unavailable');throw e;}
}
export async function getSession(){
 try {const r=await request('/api/auth/me');return sessionSchema.parse(await r.json());}
 catch(e){if(e instanceof ApiError && e.status===401)return null;throw e;}
}
export async function login(input:Login){
 try {const r=await request('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});return sessionSchema.parse(await r.json());}
 catch(e){if(e instanceof ApiError && e.status===401)throw new Error('Invalid email or password');throw e;}
}
export async function logout(csrfToken:string){
 try {await request('/api/auth/logout',{method:'POST',headers:{'X-CSRF-Token':csrfToken}});}
 catch(e){if(!(e instanceof ApiError && e.status===401))throw e;}
}
export async function getWorkspace(){const r=await request('/api/workspace');return workspaceSchema.parse(await r.json());}
