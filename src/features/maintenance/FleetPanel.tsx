'use client'
import {DrivingLog} from './DrivingLog'
import type {overview} from '../finance/overview'
type Admin=Extract<Awaited<ReturnType<typeof overview>>,{role:'admin'}>
import {useState} from 'react'
import {alerts,investigate,type Usage,type Expense,costs} from './fleet'
import {Input,Submit,field,panel,str,type Send} from '../finance/Controls'
import {money,paise} from '../finance/ledger'
import {Breakdown} from '../vehicles/Breakdown'
import type {Vehicle} from '../instructors/resources'
import type {Result} from '../vehicles/incidents'
type Event={vehicleId:string;date:string;description:string;amountPaise:number;category:string}
// Combine the selected vehicle's service, fuel, fine and breakdown records in one screen.
export function Fleet({drivingSessions,metrics,vehicles,usage,expenses,history,open,today,send}:{drivingSessions:Admin['drivingSessions'];metrics:Admin['metrics'];vehicles:Vehicle[];usage:Usage[];expenses:Expense[];history:Event[];open:Record<string,Result>;today:string;send:Send}){
 const [id,select]=useState(vehicles[0]?.id??''),[when,time]=useState('')
 const vehicle=vehicles.find(v=>v.id===id)
 const warnings=alerts(vehicles,today)
 const candidates=investigate(usage,id,when+':00+05:30')
 const monthly=costs(expenses.filter(e=>e.category==='fuel'),today.slice(0,8)+'01',today)
 return <section className="space-y-4 bg-slate-50 p-4 text-slate-900">
 <h1 className="text-2xl font-semibold">Fleet attention</h1>
 {warnings.length?warnings.map(w=><p key={w.vehicle+w.reason} className={w.days<=0?'text-red-800':'text-amber-800'}>{w.vehicle} · {w.reason} · {w.days<=0?'Action needed':w.date}</p>):<p>No upcoming alerts.</p>}
 <select aria-label="Select vehicle" className={field} value={id} onChange={e=>{select(e.target.value);time('')}}>{vehicles.map(v=><option key={v.id} value={v.id}>{v.registration} · {v.model}</option>)}</select>
 {vehicle&&<div key={id} className="space-y-4">
 <p>{vehicle.odometer} km · Fuel this month {money(monthly[id]??0)}</p>
 <Breakdown key={id} vehicleId={id} admin send={send} initial={open[id]}/>
 <DrivingLog sessions={drivingSessions.filter(s=>s.vehicleId===id)} vehicleId={id} today={today} send={send} capacity={metrics.usage.filter(c=>c.vehicle===vehicle.registration)}/>
 <div className="grid gap-4 lg:grid-cols-2">
 <section className={panel}><Submit label="Log fuel" run={(f,k)=>send('fuel',{vehicleId:id,filledAt:str(f,'date')+':00+05:30',litres:Number(f.get('litres')),amountPaise:paise(str(f,'cost')),odometer:Number(f.get('km'))},k)}>
 <Input name="date" label="Filled (IST)" type="datetime-local"/><Input name="litres" label="Litres"/><Input name="cost" label="Cost (₹)"/><Input name="km" type="number" label="Odometer (km)"/></Submit></section>
 <section className={panel}><Submit label="Record service" run={(f,k)=>send('service',{vehicleId:id,servicedOn:str(f,'date'),notes:str(f,'notes'),serviceDueOn:str(f,'due'),serviceDueKm:Number(f.get('km')),amountPaise:paise(str(f,'cost'))},k)}>
 <Input name="date" type="date" label="Serviced"/><Input name="notes" label="Repair details"/><Input name="cost" label="Cost (₹)"/><Input name="due" type="date" label="Next service"/><Input name="km" type="number" label="Next service (km)"/></Submit></section></div>
 <section className={panel}><h2 className="text-xl font-semibold">Traffic fine investigation</h2>
 <Submit label="Record fine" run={(f,k)=>send('fine',{vehicleId:id,occurredAt:when+':00+05:30',details:str(f,'details'),amountPaise:paise(str(f,'cost')),usageId:str(f,'usage')||undefined,paid:f.has('paid')},k)}>
 <label>Violation time (IST)<input required type="datetime-local" className={field} name="when" value={when} onChange={e=>time(e.target.value)}/></label>
 <Input name="details" label="Violation"/><Input name="cost" label="Fine (₹)"/>
 <label>Actual usage · verify responsibility separately<select key={when} name="usage" className={field}><option value="">Match automatically if one driver is logged</option>{candidates.map(u=><option key={u.id} value={u.id}>{u.actualDriverId} · Instructor {u.instructorId??'—'} · Learner {u.studentId??'—'}</option>)}</select></label>
 <label><input name="paid" type="checkbox"/> Paid</label></Submit></section>
 <h2 className="text-xl font-semibold">Vehicle history</h2>
 {history.filter(e=>e.vehicleId===id).map((e,i)=><p key={i}>{e.date} · {e.category} · {e.description} · {money(e.amountPaise)}</p>)}</div>}</section>
}
