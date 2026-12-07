import { ConflictException,ForbiddenException } from '@nestjs/common';
import type { SessionUser } from '@yascai/shared';
type Decision={decision:string;actorId:string};
export type ControlledDocument={kind:string;body:unknown;decisions:Decision[]};
export function qaAuthority(actor:SessionUser){if(!actor.roles.includes('QA_MANAGER')||actor.roles.includes('PRODUCTION'))throw new ForbiddenException('Independent QA Manager authority required; ADMIN is not a QA approver');}
export function approvedDocument(d:ControlledDocument){
 const body=d.body as {demoOnly?:boolean};
 const qa=d.decisions.find(v=>v.decision==='QA_APPROVE'),production=d.decisions.find(v=>v.decision==='PRODUCTION_APPROVE');
 return !body.demoOnly&&!d.decisions.some(v=>v.decision==='WITHDRAW')&&!!qa&&(d.kind!=='SOP'||!!production&&production.actorId!==qa.actorId);
}
export function calibrationCovers(d:ControlledDocument,observedAt:Date){
 const body=d.body as {outcome?:string;validFrom?:string;validUntil?:string};
 const day=observedAt.toLocaleDateString('en-CA',{timeZone:'Africa/Nairobi'});
 return approvedDocument(d)&&body.outcome==='PASS'&&!!body.validFrom&&!!body.validUntil&&body.validFrom<=day&&day<body.validUntil;
}
export function requireCompleteInvestigations(rows:{department:string;status:string}[]){
 if(!['QA','PRODUCTION'].every(department=>rows.some(v=>v.department===department&&v.status==='COMPLETE')))throw new ConflictException('Completed QA and Production investigations required');
}
