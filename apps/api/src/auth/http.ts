import type { IncomingMessage } from 'node:http';
import type { Session } from '@yascai/shared';
export type AuthContext = Session & {sessionId:string};
export type AuthRequest = IncomingMessage & {ip?:string; auth?:AuthContext; requestId?:string};
export type CookieOptions = {httpOnly:boolean;secure:boolean;sameSite:'strict';path:string;maxAge?:number};
export interface AuthResponse {
 cookie(name:string,value:string,options:CookieOptions): void;
 clearCookie(name:string,options:CookieOptions): void;
 setHeader(name:string,value:string): void;
}
export function readCookie(request: AuthRequest, name: string): string | undefined {
 const values=(request.headers.cookie??'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(name+'='));
 if(values.length!==1) return undefined;
 const token=values[0]!.slice(name.length+1);
 return /^[a-f0-9]{64}$/.test(token)?token:undefined;
}
