import {resources,weekly,type Roster,type Category,type Leave,type Vehicle} from './resources'
import {invoiceItems,type Line} from '../finance/ledger'
import {once,permitted,type Replay} from '../finance/commands'
import type {Action,Session,schemas} from '../finance/api.server'
import type {z} from 'zod'
type Input<K extends Action>=z.infer<(typeof schemas)[K]>
type Log=Input<'fuel'>|Input<'service'>
// All methods use the same server transaction. Lock affected rows before inspecting them.
export interface Transaction extends Replay<unknown>{
  saveInstructor(input:Input<'instructors'>):Promise<string>
  saveVehicle(input:Omit<Vehicle,'id'> & {id?:string;reviewed?:string[]}):Promise<string>
  addShifts(rows:Roster['shifts']):Promise<void>
  ownsInstructor(actor:string,instructorId:string):Promise<boolean>
  requestLeave(data:Omit<Leave,'id'>):Promise<string>
  decidePending(id:string,status:'approved'|'rejected'):Promise<Leave>
  availabilityChanged(kind:'vehicle'|'instructor',id:string):Promise<{affectedBookingIds:string[]}>
  enrollment(id:string):Promise<{pricePaise:number;taxBasisPoints:number;extras:Line[]}>
  issueInvoiceOnce(enrollmentId:string,items:Line[]):Promise<string>
  recordWithExpense(kind:'service'|'fuel',data:Log):Promise<string>
  matchingUsage(id:string,vehicleId:string,at:string):Promise<boolean>
  recordFine(data:Input<'fine'>):Promise<string>
}
export interface Store{
  roster(date:string,type:Category):Promise<Roster>
  transaction<T>(fn:(tx:Transaction)=>Promise<T>):Promise<T>
}
// Apply instructor and fleet business rules before saving changes through the transaction adapter.
export function service(store:Store,actor:Session){
 return async(action:Action,_id:string|null,body:unknown,key:string|null)=>{
  if(!permitted(actor.role,action))throw Error('FORBIDDEN')
  if(action==='resources'){
    const {date,vehicleType}=body as Input<'resources'>
    return resources(await store.roster(date,vehicleType),date,vehicleType)
  }
  if(!key)throw Error('INVALID_INPUT')
  return store.transaction(tx=>once(tx,actor.id,key,action,body as Record<string,unknown>,async()=>{
    switch(action){
      case 'instructors':{
        const id=await tx.saveInstructor(body as Input<'instructors'>)
        return {id,...await tx.availabilityChanged('instructor',id)}
      }
      case 'vehicles':{
        const id=await tx.saveVehicle(body as Input<'vehicles'>)
        return {id,...await tx.availabilityChanged('vehicle',id)}
      }
      case 'shifts':{
        const {instructorId,from,weekdays,start,end}=body as Input<'shifts'>
        await tx.addShifts(weekly(instructorId,from,weekdays,start,end))
        return tx.availabilityChanged('instructor',instructorId)
      }
      case 'leaves':{
        const input=body as Input<'leaves'>
        if(actor.role==='instructor'&&!await tx.ownsInstructor(actor.id,input.instructorId))throw Error('FORBIDDEN')
        const absent=input.kind==='absence'||input.kind==='sick'
        const id=await tx.requestLeave({...input,status:absent?'approved':'pending'})
        if(absent){
          const affected=await tx.availabilityChanged('instructor',input.instructorId)
          if(actor.role==='admin')return {id,...affected}
        }
        return {id}
      }
      case 'decision':{
        const {leaveId,status}=body as Input<'decision'>
        const leave=await tx.decidePending(leaveId,status)
        return status==='approved'?tx.availabilityChanged('instructor',leave.instructorId):{id:leaveId}
      }
      case 'invoices':{
        const {enrollmentId}=body as Input<'invoices'>
        const terms=await tx.enrollment(enrollmentId)
        const items=invoiceItems(terms,terms.taxBasisPoints,terms.extras)
        return {invoiceId:await tx.issueInvoiceOnce(enrollmentId,items)}
      }
      case 'service':case 'fuel':return {id:await tx.recordWithExpense(action,body as Log)}
      case 'fine':{
        const fine=body as Input<'fine'>
        if(fine.usageId&&!await tx.matchingUsage(fine.usageId,fine.vehicleId,fine.occurredAt))throw Error('INVALID_INPUT')
        return {id:await tx.recordFine(fine)}
      }
      default:throw Error('INVALID_INPUT')
    }
  }))
 }
}
