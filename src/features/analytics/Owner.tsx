'use client'
import {useState} from 'react'
import {BarChart,Bar,XAxis,YAxis,Tooltip,ResponsiveContainer} from 'recharts'
import {panel,button,field} from '../finance/Controls'
import {report,period,csv,type Metrics} from './report'
// Turn the selected reporting period into the figures and breakdowns shown to the owner.
export function Owner({data,today,snapshot}:{data:Metrics;today:string;snapshot:{activeStudents:number;lessonsToday:number;availableVehicles:number;dualControlCars:number;scooters:number;activeInstructors:number;expiringLicences:number|null;fleetAlerts:number}}){
 const [from,start]=useState(period(today,'Month')),[to,end]=useState(today)
 const result=from&&to&&from<=to?report(data,from,to):null
 const rows=result?Object.entries(result.summary):[]
 const series=result?Object.entries(result.charts):[]
 const file=csv([['From',from,'To',to],['Metric','Value'],...rows,...series.flatMap(([k,v])=>v.map(r=>[k,r.name,r.value]))])
 return <section className="space-y-5 bg-slate-50 p-4 text-slate-900">
 <h1 className="text-2xl font-semibold">Business overview</h1>
 <div className="flex flex-wrap items-end gap-3 print:hidden">
 {['Today','Week','Month'].map(t=><button className="min-h-11 rounded-lg border px-4" key={t} onClick={()=>{start(period(today,t));end(today)}}>{t}</button>)}
 <label>From<input className={field} type="date" value={from} onChange={e=>start(e.target.value)}/></label>
 <label>To<input className={field} type="date" value={to} onChange={e=>end(e.target.value)}/></label>
 {result&&<><a className={button} href={'data:text/csv;charset=utf-8,'+encodeURIComponent(file)} download={'FirstGear-'+from+'-'+to+'.csv'}>Export CSV</a>
 <button className={button} onClick={()=>window.print()}>Print</button></>}</div>
 {!result?<p role="alert">Choose a valid date range.</p>:<>
 <p>{from} – {to} · IST</p>
 <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{rows.map(([name,value])=><div key={name} className={panel}>{name}<p className="text-2xl font-semibold">{value?.toLocaleString('en-IN')??'No data'}</p></div>)}</div>
 <p>Fleet utilization covers vehicle days with recorded capacity and uses verified driving intervals.</p>
 <h2 className="text-xl font-semibold">Current operations</h2>
 <div className="flex flex-wrap gap-4">{Object.entries(snapshot).map(([key,value])=><p key={key} className={panel}>{key.replace(/[A-Z]/g,' $&')} <strong>{value??"No data"}</strong></p>)}</div>
 <div className="grid gap-4 lg:grid-cols-2">{series.map(([name,values])=><section className={panel+' min-w-0'} key={name}>
 <h2 className="font-semibold">{name}</h2>
 {!values.length?<p>No records in range.</p>:<><ResponsiveContainer width="100%" height={220}><BarChart data={values}><XAxis dataKey="name"/><YAxis/><Tooltip/><Bar dataKey="value" fill="#F97316" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer>
 <details><summary>View figures</summary>{values.map(v=><p key={v.name}>{v.name} · {v.value.toLocaleString('en-IN')}</p>)}</details></>}</section>)}</div></>}</section>
}
