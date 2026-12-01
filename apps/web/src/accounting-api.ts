import { accountingSnapshotSchema,type AccountingCommand } from '@yascai/shared';
import { request } from './api';
export async function getAccounting(){return accountingSnapshotSchema.parse(await (await request('/api/accounting')).json());}
export async function accountingCommand(command:AccountingCommand,key:string,csrf:string){await request('/api/accounting/commands',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({key,command})});}
