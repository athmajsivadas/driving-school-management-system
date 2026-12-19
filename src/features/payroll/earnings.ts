export type Completed = {bookingId:string;instructorId:string;status:string;actualMinutes:number|null;ratePaise:number;date:string;paidAt?:string}
// Calculate teaching pay from actual minutes and the rate recorded for the lesson.
export function payroll(records:Completed[]) {
  const seen=new Set<string>()
  return records.flatMap(r=>{
    if(r.status!=='completed'||r.actualMinutes===null||r.actualMinutes===0||seen.has(r.bookingId)) return []
    const minutes=r.actualMinutes
    if(!Number.isSafeInteger(minutes)||minutes<0||!Number.isSafeInteger(r.ratePaise)||r.ratePaise<0||
       !Number.isSafeInteger(minutes*r.ratePaise+30)) throw Error('Invalid teaching record')
    seen.add(r.bookingId)
    return [{...r,actualMinutes:minutes,amountPaise:Math.floor((minutes*r.ratePaise+30)/60)}]
  })
}
// Summarize the instructor's recorded teaching earnings.
export function earnings(records:Completed[],id:string,from:string,to:string){
  const rows=payroll(records.filter(r=>r.instructorId===id && r.date>=from && r.date<=to))
  return {rows,minutes:rows.reduce((n,r)=>n+r.actualMinutes,0),earned:rows.reduce((n,r)=>n+r.amountPaise,0),
    pending:rows.reduce((n,r)=>n+(r.paidAt?0:r.amountPaise),0)}
}
