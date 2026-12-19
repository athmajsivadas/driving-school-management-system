'use client'
import { numeric } from "../../lib/numeric";
import {useState} from 'react'
import {Input,Submit,field,panel,str,type Send} from '../finance/Controls'
import {money} from '../finance/ledger'
import {currentStatus,type Roster,type Window} from './resources'
type Props={data:Roster;snapshot:{dualControlCars:number;scooters:number};send:Send;now:string;reservations:Parameters<typeof currentStatus>[1];lessons:(Window & {instructorId:string;student:string;status:string;actualMinutes:number|null})[]}
// Use the selected record ID to switch between creating a new entry and editing an existing one.
export function Directory({data,snapshot,send,now,reservations,lessons}:Props){
 const [query,search]=useState(''),[fleet,toggle]=useState(false),[id,select]=useState('')
 const p=data.instructors.find(x=>x.id===id),v=data.vehicles.find(x=>x.id===id)
 const rows=fleet?data.vehicles.map(x=>({id:x.id,title:x.registration+' · '+x.model,status:currentStatus(x,reservations,now)})):
 data.instructors.map(x=>({id:x.id,title:x.name,status:x.active?'Active':'Inactive'}))
 const filtered=rows.filter(x=>(x.title+' '+x.status).toLowerCase().includes(query.toLowerCase()))
 const assigned=lessons.filter(l=>l.instructorId===id)
 return <section className="space-y-5 bg-slate-50 p-4 text-slate-900">
 <p className="font-semibold">{data.instructors.length} instructors · {snapshot.dualControlCars} dual-control cars · {snapshot.scooters} scooters</p>
 <div className="flex flex-wrap gap-4">{['Instructors','Vehicles'].map((t,i)=><button key={t} className="min-h-11 border-b-2 aria-pressed:border-orange-500" aria-pressed={fleet===!!i} onClick={()=>{toggle(!!i);select('');search('')}}>{t}</button>)}</div>
 <div className="grid gap-5 lg:grid-cols-[1fr_2fr]"><aside className={panel}>
 <input className={field} aria-label="Search by name or status" placeholder="Search by name or status" value={query} onChange={e=>search(e.target.value)}/>
 <button className="min-h-11 font-semibold" onClick={()=>select('')}>+ Add {fleet?'vehicle':'instructor'}</button>
 {!filtered.length&&<p>No matches</p>}
 {filtered.map(r=><button key={r.id} aria-pressed={id===r.id} className="flex w-full flex-wrap justify-between gap-2 rounded-lg p-3 text-left aria-pressed:bg-orange-100" onClick={()=>select(r.id)}>{r.title}<small>{r.status}</small></button>)}</aside>
 <div className={panel} key={String(fleet)+id}><h2 className="text-2xl font-semibold">{v?.registration??p?.name??(fleet?'Register vehicle':'Add instructor')}</h2>
 {fleet?<VehicleForm v={v} send={send}/>:
 <><Submit label="Save instructor" run={(f,k)=>send('instructors',{id:p?.id,name:str(f,'name'),phone:str(f,'phone'),active:f.has('active'),womanInstructor:f.has('womanInstructor'),qualifications:f.getAll('type'),preferences:str(f,'preferences'),hourlyRatePaise:Math.round(Number(f.get('rate'))*100),experienceYears:Number(f.get('experienceYears'))},k)}>
 <Input name="name" label="Full name" value={p?.name}/><Input name="phone" type="tel" label="Phone" value={p?.phone}/>
 <label>Hourly rate (INR)<input className={field} {...numeric("money",0,21474836.47)} name="rate" required defaultValue={p?.hourlyRatePaise==null?"":p.hourlyRatePaise/100}/></label>
 <Input name="experienceYears" label="Teaching experience (years)" type="number" value={p?.experienceYears}/>
 <Input name="preferences" label="Preferences" optional value={p?.preferences}/>
 {(['car','scooter'] as const).map(t=><label key={t}><input type="checkbox" name="type" value={t} defaultChecked={p?.qualifications.includes(t)}/> Qualified for {t}</label>)}
 <label><input type="checkbox" name="womanInstructor" defaultChecked={p?.womanInstructor??false}/> Listed for woman instructor requests</label>
 <label><input type="checkbox" name="active" defaultChecked={p?.active??true}/> Active</label></Submit>
 {p&&<><p>{p.hourlyRatePaise==null?"Rate unset":money(p.hourlyRatePaise)} / hour · {assigned.filter(l=>l.status==='completed').reduce((a,l)=>a+(l.actualMinutes??0),0)} minutes taught</p>
 <details><summary>Assigned lessons ({assigned.length})</summary>{assigned.map(l=><p key={l.startsAt}>{l.student} · {l.startsAt} – {l.endsAt} · {l.status}</p>)}</details>
 <details><summary className="cursor-pointer py-3 font-semibold">Report sickness or absence</summary>
 <p>Blocks new bookings immediately. Future lessons get matching cover or are cancelled without charge.</p>
 <Submit label="Block availability" confirm="Apply this absence and process affected lessons?" run={(f,k)=>send('leaves',{instructorId:id,kind:str(f,'kind'),startsAt:str(f,'from')+':00+05:30',endsAt:str(f,'to')+':00+05:30'},k)}>
 <Input name="kind" label="Reason" options={['sick','absence']}/><Input name="from" type="datetime-local" label="From (IST)"/><Input name="to" type="datetime-local" label="Until (IST)"/></Submit></details>
 <h3 className="font-semibold">Weekly availability · IST</h3>
 <Submit label="Add shifts" run={(f,k)=>send('shifts',{instructorId:id,from:str(f,'from'),weekdays:f.getAll('day').map(Number),start:str(f,'start'),end:str(f,'end')},k)}>
 <Input name="from" type="date" label="Week starting"/><div className="flex flex-wrap gap-3">{'Sun Mon Tue Wed Thu Fri Sat'.split(' ').map((d,i)=><label key={d}><input type="checkbox" name="day" value={i}/>{d}</label>)}</div>
 <Input type="time" name="start" label="Start" value="06:00"/><Input type="time" name="end" label="End" value="13:00"/></Submit>
 {data.shifts.filter(s=>s.instructorId===id).map(s=><p key={s.startsAt}>{s.startsAt} – {s.endsAt}</p>)}
 {data.leaves.filter(l=>l.instructorId===id&&l.status==='pending').map(l=><Submit key={l.id} label="Review leave" run={(f,k)=>send('decision',{leaveId:l.id,status:str(f,'status')},k)}>
 <p>{l.kind} · {l.startsAt} – {l.endsAt}</p><Input label="Decision" name="status" options={['approved','rejected']}/></Submit>)}</>}</>}
 </div></div></section>
}

type Vehicle = Roster['vehicles'][number]
// The owner and receptionist use the same fields. Convert numeric inputs before sending them to the API.
function VehicleForm({v,send}:{v?:Vehicle;send:Send}){
 return <>{v?.status==='breakdown'?<p>Resolve the open breakdown before editing this vehicle.</p>:
 <Submit label="Save vehicle" run={async(f,k)=>{
 const affected=v?await send('vehicleImpact',{id:v.id},crypto.randomUUID()) as {id:string;kind:string;starts_at:string}[]:[];
 if(affected.length&&!window.confirm(affected.map(b=>b.kind+' '+new Date(b.starts_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})).join('\n')+'\nIST. Save and reassign affected lessons if necessary? The edit stops if any replacement is unsafe.'))throw Error('Edit cancelled');
 return send('vehicles',{...Object.fromEntries(f),reviewed:affected.map(b=>b.id),id:v?.id,dualControl:f.has('dualControl'),odometer:Number(f.get('odometer')),serviceDueKm:Number(f.get('serviceDueKm'))},k)
 }}>
 {(['registration','model','insurance','insuranceExpiresOn','documentExpiresOn','serviceDueOn','odometer','serviceDueKm'] as const).map(n=><Input key={n} name={n} label={{registration:'Registration',model:'Model',insurance:'Insurance policy number',insuranceExpiresOn:'Insurance expiry',documentExpiresOn:'Document expiry',serviceDueOn:'Next service date',odometer:'Current odometer (km)',serviceDueKm:'Next service at (km)'}[n]} value={v?.[n]} type={n.endsWith('On')?'date':n==='odometer'||n.endsWith('Km')?'number':'text'}/>)}
 <Input name="vehicleType" label="Category" options={['car','scooter']} value={v?.vehicleType}/>
 <Input name="status" label="Operational status" options={['available','maintenance','inactive']} value={v?.status}/>
 <label><input type="checkbox" name="dualControl" defaultChecked={v?.dualControl}/> Dual controls</label></Submit>}</>
}

// Let reception choose a vehicle without opening the owner's instructor and payroll controls.
export function VehicleDesk({vehicles,send}:{vehicles:Vehicle[];send:Send}){
 const [id,select]=useState("")
 const current=vehicles.find(v=>v.id===id)
 return <details className={panel}>
  <summary className="cursor-pointer text-lg font-semibold">Vehicles and paperwork</summary>
  <label>Vehicle
   <select className={field} value={id} onChange={e=>select(e.target.value)}>
    <option value="">Register a vehicle</option>
    {vehicles.map(v=><option key={v.id} value={v.id}>{v.registration} {v.model}</option>)}
   </select>
  </label>
  <VehicleForm key={id} v={current} send={send}/>
 </details>
}
