'use client'
import type {ReactNode} from 'react'
import {MapPin} from 'lucide-react'
import {Breakdown} from '../vehicles/Breakdown'
import {Input,Submit,panel,str,type Send} from '../finance/Controls'
import {money} from '../finance/ledger'
import {day,type Window} from '../instructors/resources'
type Stop=Window & {id:string;instructorId:string;student:string;pickup:string;vehicleId:string;registration:string;lessonNumber:number;feedback:string;status:string}
const clock=(s:string)=>new Date(s).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'})
// Show assigned lessons and allow an instructor to report an absence or vehicle issue.
export function Today({stops,id,send,now,minutes,earned,actions}:{stops:Stop[];id:string;send:Send;now:string;minutes:number;earned:number;actions:(stop:Stop)=>ReactNode}){
 const list=stops.filter(s=>s.instructorId===id&&day(s.startsAt)===day(now)).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt))
 const next=list.find(s=>['confirmed','scheduled','in_progress'].includes(s.status)&&Date.parse(s.endsAt)>Date.parse(now))
 return <section className="mx-auto max-w-3xl space-y-4 bg-slate-50 p-4 text-slate-900">
 <h1 className="text-2xl font-semibold">Today’s lessons</h1>
 {!list.length&&<p>No lessons today.</p>}
 {list.map(s=><article key={s.id} className={panel}>
 {next===s&&<strong className="text-orange-800">Next stop</strong>}
 <p>{clock(s.startsAt)} – {clock(s.endsAt)} · {s.registration}</p>
 <h2 className="text-xl font-semibold">{s.student} · Lesson {s.lessonNumber}</h2>
 <p><MapPin className="inline" size={18}/> {s.pickup}</p><p>{s.feedback||'No recent feedback'}</p>
 {actions(s)}{next===s&&<details><summary className="min-h-11">Report breakdown</summary><Breakdown vehicleId={s.vehicleId} send={send}/></details>}
 </article>)}
 <p>{minutes} minutes taught · {money(earned)} earned</p>
 <Submit label="Submit leave" run={(f,k)=>send('leaves',{instructorId:id,kind:str(f,'kind'),startsAt:str(f,'from')+':00+05:30',endsAt:str(f,'to')+':00+05:30'},k)}>
 <p>Sick and absence reports take effect immediately. Other leave needs approval.</p><Input name="kind" label="Request" options={['leave','sick','absence']}/><Input name="from" type="datetime-local" label="From (IST)"/><Input name="to" type="datetime-local" label="Until (IST)"/></Submit></section>
}
