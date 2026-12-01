import { forecastPeriod,type ForecastBucket } from '@yascai/shared';

export function planningPeriods(from:string,to:string,bucket:ForecastBucket){
 const fromAt=new Date(from+'T00:00:00+03:00').toISOString();
 const toAt=new Date(to+'T00:00:00+03:00').toISOString();
 if(fromAt>=toAt)throw new RangeError('Planning horizon must be positive');
 const periods:{start:string;end:string}[]=[];
 let cursor=from;
 for(let count=0;count<730;count++){
  const period=forecastPeriod(cursor,bucket);
  const start=period.start<fromAt?fromAt:period.start;
  const end=period.end>toAt?toAt:period.end;
  if(start<end)periods.push({start,end});
  if(period.end>=toAt)return periods;
  // The UTC boundary is the previous Nairobi calendar day. Advance by its local date.
  cursor=new Date(Date.parse(period.end)+3*3600000).toISOString().slice(0,10);
 }
 throw new RangeError('Planning horizon exceeds supported periods');
}
