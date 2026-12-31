// Monthly offer: Berlin calendar, current month through the 4th, next month from the 5th.
export function monthlyPeriod(now=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).filter(p=>p.type!=="literal").map(p=>[p.type,p.value]));
 const d=new Date(Date.UTC(+parts.year,+parts.month-1+(+parts.day>=5?1:0),1));
 return {key:d.toISOString().slice(0,7),label:new Intl.DateTimeFormat("de-DE",{timeZone:"UTC",month:"long",year:"numeric"}).format(d)};
}
