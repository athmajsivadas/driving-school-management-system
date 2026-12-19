import type { Vehicle } from '../instructors/resources'
export type Usage={id:string;vehicleId:string;startsAt:string;endsAt:string;actualDriverId:string;instructorId?:string;studentId?:string}
// Match the offence time to a vehicle's driving log. A handover timestamp belongs to the next driver.
export function investigate(history:Usage[],vehicleId:string,occurredAt:string){
  const t=Date.parse(occurredAt)
  return history.filter(h=>h.vehicleId===vehicleId && Date.parse(h.startsAt)<=t && t<Date.parse(h.endsAt))
}
// Collect upcoming paperwork deadlines, mileage warnings and unavailable vehicles for the fleet screen.
export function alerts(fleet:Vehicle[],today:string,horizon=30){
  const results=fleet.flatMap(v=>{
    const dates=[['Insurance',v.insuranceExpiresOn],['Documents',v.documentExpiresOn],['Service',v.serviceDueOn]]
    const rows=dates.map(([reason,date])=>({vehicle:v.registration,reason,date,days:(Date.parse(date)-Date.parse(today))/86400000})).filter(a=>a.days<=horizon)
    if(v.serviceDueKm!=null&&v.serviceDueKm-v.odometer<=250) rows.push({vehicle:v.registration,reason:v.odometer>=v.serviceDueKm?'Mileage service':'Service in '+(v.serviceDueKm-v.odometer)+' km',date:today,days:0})
    if(['maintenance','breakdown'].includes(v.status)) rows.push({vehicle:v.registration,reason:v.status,date:today,days:0})
    return rows
  })
  return results.sort((a,b)=>a.days-b.days)
}
export type Expense={vehicleId:string;sourceId:string;category:string;amountPaise:number;incurredOn:string}
// Total vehicle expenses for the requested date range.
export function costs(rows:Expense[],from:string,to:string){
  const seen=new Set<string>()
  const result:Record<string,number> = Object.create(null)
  for(const row of rows){
    const key=row.category+'/'+row.sourceId
    if(seen.has(key)||row.incurredOn<from||row.incurredOn>to)continue
    seen.add(key)
    result[row.vehicleId]=(result[row.vehicleId]??0)+row.amountPaise
  }
  return result
}
