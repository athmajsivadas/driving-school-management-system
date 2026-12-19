'use client'
import {useState} from 'react'
import {earnings,type Completed} from './earnings'
import {period,csv} from '../analytics/report'
import {button,panel,Submit,type Send} from '../finance/Controls'
import {money} from '../finance/ledger'
// Show teaching records and payment information for the selected instructor or period.
export function Salary({records,id,today,send}:{send?:Send;records:Completed[];id:string;today:string}){
 const [preset,set]=useState('Month')
 const from=period(today,preset)
 const result=earnings(records,id,from,today)
 const file=csv([['Instructor',id,'From',from,'To',today],['Booking','Date','Minutes','Rate (paise)','Pay (paise)','Paid on'],...result.rows.map(r=>[r.bookingId,r.date,r.actualMinutes,r.ratePaise,r.amountPaise,r.paidAt??'Pending'])])
 return <section className={panel}><h2 className="text-2xl font-semibold">Teaching pay</h2>
 <div className="flex flex-wrap gap-3">{['Today','Week','Month'].map(p=><button key={p} className="min-h-11 px-3 aria-pressed:bg-orange-100" aria-pressed={preset===p} onClick={()=>set(p)}>{p}</button>)}</div>
 <p>{from} – {today} · {result.minutes} minutes · {money(result.earned)} earned · {money(result.pending)} pending</p>
 {!result.rows.length&&<p>No completed teaching records.</p>}
 {result.rows.map(r=><div key={r.bookingId}><p>{r.date} · {r.actualMinutes} min · {money(r.amountPaise)} · {r.paidAt?'Paid '+new Date(r.paidAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}):'Pending'}</p>
 {send&&!r.paidAt&&<Submit label="Mark paid" confirm={'Confirm that '+money(r.amountPaise)+' for '+r.date+' was already paid. This only updates the payroll record.'} run={(_,k)=>send('settlePayroll',{bookingId:r.bookingId},k)}><span>Record an existing payment</span></Submit>}</div>)}
 <a className={button} href={'data:text/csv;charset=utf-8,'+encodeURIComponent(file)} download={'salary-'+from+'-'+today+'.csv'}>Download salary report</a></section>
}
