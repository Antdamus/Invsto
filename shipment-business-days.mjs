// Follow-up policy: two complete business dates after delivery, in New York.
// Weekends and observed US federal holidays are excluded. This is a seller's
// follow-up threshold, not a promise about eBay release or bank arrival.
const formatter = new Intl.DateTimeFormat('en-CA', {timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const iso = date => date.toISOString().slice(0,10);
const next = day => iso(new Date(Date.parse(day+'T12:00:00Z')+86400000));
const weekday = day => new Date(day+'T12:00:00Z').getUTCDay();
export function newYorkDay(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return null;
  const parts=Object.fromEntries(formatter.formatToParts(new Date(value)).map(p=>[p.type,p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
const holidays = new Map();
function federalHolidays(year) {
  if (holidays.has(year)) return holidays.get(year);
  const dates=new Set();
  function fixed(y,m,d) {
    const date=new Date(Date.UTC(y,m-1,d,12)), day=date.getUTCDay();
    dates.add(iso(date));
    if(day===6) date.setUTCDate(date.getUTCDate()-1);
    if(day===0) date.setUTCDate(date.getUTCDate()+1);
    dates.add(iso(date));
  }
  function nth(m,w,n) {
    const d=new Date(Date.UTC(year,m-1,1,12));
    d.setUTCDate(1+(w-d.getUTCDay()+7)%7+7*(n-1));dates.add(iso(d));
  }
  for(const y of [year-1,year,year+1]) for(const [m,d] of [[1,1],[6,19],[7,4],[11,11],[12,25]]) fixed(y,m,d);
  nth(1,1,3);nth(2,1,3);nth(9,1,1);nth(10,1,2);nth(11,4,4);
  const memorial=new Date(Date.UTC(year,4,31,12));memorial.setUTCDate(31-(memorial.getUTCDay()+6)%7);dates.add(iso(memorial));
  holidays.set(year,dates);return dates;
}
export const isBusinessDay = day => ![0,6].includes(weekday(day)) && !federalHolidays(Number(day.slice(0,4))).has(day);
export function deliveryBusinessWindow(deliveredAt, now=Date.now()) {
  const day=newYorkDay(deliveredAt),today=newYorkDay(new Date(now).toISOString());
  if(!day || Date.parse(deliveredAt)>now) return null;
  let dueDay=day,remaining=2;
  while(remaining) {dueDay=next(dueDay);if(isBusinessDay(dueDay))remaining--;}
  let completed=0;
  for(let d=next(day);d<today;d=next(d)) if(isBusinessDay(d))completed++;
  return {deliveryDay:day,dueDay,completed,overdue:today>dueDay};
}
