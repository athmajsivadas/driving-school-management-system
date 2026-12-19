'use client'
import {useState} from 'react'
import {Input,Submit,str,panel,type Send} from '../finance/Controls'
import type {Result} from './incidents'
// Submit a breakdown report and display the number of lessons moved or left for manual review.
export function Breakdown({vehicleId,send,admin=false,initial}:{vehicleId:string;send:Send;admin?:boolean;initial?:Result}){
 const [result,set]=useState<Result|undefined>(initial)
 return <section className={panel}><h2 className="text-xl font-semibold">Report breakdown</h2>
 {!result?<Submit label="Block vehicle and alert staff" confirm="Report this vehicle unavailable and request reassignment?" run={async(f,k)=>set(await send('breakdowns',Object.fromEntries(f),k,vehicleId) as Result)}>
 <Input name="details" label="What happened?"/><Input name="location" label="Location"/>
 <Input name="severity" label="Severity" options={['minor','major','critical']}/></Submit>:
 <><p role="status">{result.reassignedCount+result.unresolvedCount} affected · {result.reassignedCount} reassigned · {result.unresolvedCount} need staff review</p>
 {result.lessons?.map(l=><p key={l.bookingId}>{l.bookingId} · {l.replacementId??'Manual review'}</p>)}
 {admin&&<Submit label="Complete repair" confirm="Restore vehicle availability?" run={async(f,k)=>{await send('repair',{breakdownId:result.breakdownId,notes:str(f,'notes')},k);set(undefined)}}>
 <Input name="notes" label="Repair work completed"/></Submit>}</>}</section>
}
