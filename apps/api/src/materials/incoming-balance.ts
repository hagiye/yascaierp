import { D } from './calculation.js';
type DecimalValue={toFixed:()=>string};
// Physical on-hand includes held/rejected stock. Only the accepted portion can be consumed.
export function incomingUsableOnHand(lot:{incomingWorkflowVersion:number;receivedQuantity:DecimalValue;acceptedQuantity:DecimalValue|null;onHandQuantity:DecimalValue}){
 const onHand=new D(lot.onHandQuantity.toFixed());
 if(lot.incomingWorkflowVersion===0)return onHand;
 return D.max(0,onHand.minus(new D(lot.receivedQuantity.toFixed()).minus(lot.acceptedQuantity?.toFixed()??'0')));
}
