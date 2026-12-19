import {day,operatingDay} from '../instructors/resources'
import {totals,type Invoice} from '../finance/ledger'
import {costs,type Expense} from '../maintenance/fleet'
export type Metrics={
 payrollLines?:{date:string;amount:number}[];drives?:{vehicle:string;date:string}[]
 invoices:Invoice[];expenses:Expense[]
 enquiries:{id:string;createdAt:string;convertedAt:string|null}[]
 attempts:{attemptNumber:number;date:string;result:'pass'|'fail'|'pending'}[]
 teaching:{name:string;date:string;minutes:number}[]
 breakdowns:{vehicle:string;date:string}[]
 usage:{vehicle:string;date:string;usedMinutes:number;availableMinutes:number}[]
 enrollments:{date:string}[]
}
// Calculate the date range used by the report filters.
export function period(today:string,preset:string){
 const d=new Date(operatingDay(today).startsAt)
 if(preset==='Week')d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7)
 if(preset==='Month')d.setUTCDate(1)
 return day(d.toISOString())
}
// Group related records within the selected dates so the owner can compare totals by category.
export function report(m:Metrics,from:string,to:string){
 operatingDay(from);operatingDay(to)
 if(from>to)throw Error('Invalid date range')
 const inside=(d:string)=>d>=from&&d<=to
 const billed=m.invoices.filter(i=>inside(day(i.issuedAt)))
 const payments=m.invoices.flatMap(i=>i.payments).filter(p=>inside(day(p.receivedAt)))
 const enquiries=new Map(m.enquiries.filter(e=>inside(day(e.createdAt))).map(e=>[e.id,e]))
 const tests=m.attempts.filter(t=>inside(t.date)&&t.attemptNumber===1&&t.result!=='pending')
 const rate=(n:number,d:number)=>d?Math.round(1000*n/d)/10:null
 const group=(rows:[string,number][])=>{
   const buckets=new Map<string,number>()
   for(const [key,value] of rows)buckets.set(key,(buckets.get(key)??0)+value)
   return Array.from(buckets,([name,value])=>({name,value})).sort((a,b)=>a.name.localeCompare(b.name))
 }
 const vehicleCosts=costs(m.expenses,from,to)
 const usage=m.usage.filter(u=>inside(u.date))
 const expenses=m.expenses.filter(e=>inside(e.incurredOn))
 const unique=[...new Map(expenses.map(e=>[e.category+'/'+e.sourceId,e])).values()]
 return {
  summary:{
   'Payroll (INR)':(m.payrollLines??[]).filter(l=>inside(l.date)).reduce((s,l)=>s+Number(l.amount),0)/100,
   'Collections (₹)':payments.reduce((s,p)=>s+p.amountPaise,0)/100,
   'School charges billed (₹)':billed.reduce((s,i)=>s+totals(i).schoolPaise,0)/100,
   'Outstanding now (₹)':m.invoices.reduce((s,i)=>s+totals(i).outstandingPaise,0)/100,
   'Fleet expenses (₹)':Object.values(vehicleCosts).reduce((a,b)=>a+b,0)/100,
   'New enrollments':m.enrollments.filter(e=>inside(e.date)).length,
   'Enquiry conversion (%)':rate([...enquiries.values()].filter(e=>e.convertedAt&&day(e.convertedAt)<=to).length,enquiries.size),
   'First-attempt passes (%)':rate(tests.filter(t=>t.result==='pass').length,tests.length),
   'Fleet utilization (%)':rate(usage.reduce((n,u)=>n+u.usedMinutes,0),usage.reduce((n,u)=>n+u.availableMinutes,0))
  },
  charts:{
   'School charges by category (INR)':group(billed.flatMap(i=>i.items.filter(l=>l.kind!=='government').map(l=>[l.kind,l.amountPaise/100] as [string,number]))),
   'Running costs by category (INR)':group(unique.map(e=>[e.category,e.amountPaise/100])),
   'Cost per completed drive (INR)':group((m.drives??[]).filter(d=>inside(d.date)).map(d=>[d.vehicle,1])).map(d=>({name:d.name,value:(vehicleCosts[d.name]??0)/100/d.value})),
   'Billed by date (₹)':group(billed.map(i=>[day(i.issuedAt),totals(i).schoolPaise/100])),
   'School charges by course (₹)':group(billed.map(i=>[i.course,totals(i).schoolPaise/100])),
   'Collections by method (₹)':group(payments.map(p=>[p.method,p.amountPaise/100])),
   'Monthly expenses (₹)':group(unique.map(e=>[e.incurredOn.slice(0,7),e.amountPaise/100])),
   'Vehicle cost (₹)':group(Object.entries(vehicleCosts).map(([k,v])=>[k,v/100])),
   'Teaching hours':group(m.teaching.filter(t=>inside(t.date)).map(t=>[t.name,t.minutes/60])),
   'Breakdowns':group(m.breakdowns.filter(b=>inside(b.date)).map(b=>[b.vehicle,1]))
  }
 }
}
// Convert the report to spreadsheet rows. Quoting keeps punctuation inside a single cell.
export function csv(rows:(string|number|null)[][]){
 return rows.map(row=>row.map(v=>{
   const s=String(v??'')
   return '"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
 }).join(',')).join('\r\n')
}
