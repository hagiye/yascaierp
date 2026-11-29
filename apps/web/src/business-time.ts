export const nairobiNow=()=>new Date(Date.now()+3*3600000).toISOString().slice(0,16);
export const nairobiInstant=(value:string)=>new Date(value+'+03:00').toISOString();
export const nairobiDisplay=(value:string)=>new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Nairobi',dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
