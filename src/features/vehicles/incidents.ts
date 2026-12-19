export type Incident = {details:string; location?:string; severity?:'minor'|'major'|'critical'; photoPath?:string}
export type Outcome = {bookingId:string; replacementId:string|null}
export type Result = {breakdownId:string; reassignedCount:number; unresolvedCount:number; lessons:Outcome[]}
export interface IncidentTransaction {
  lockVehicle(id:string):Promise<'available'|'maintenance'|'inactive'|'breakdown'|null>
  canReport(actorId:string,vehicleId:string):Promise<boolean>
  openIncident(id:string):Promise<Result|null>
  blockAndInsert(vehicleId:string,actorId:string,incident:Incident):Promise<string>
  // Provided by the central scheduler in this same transaction.
  reassign(vehicleId:string,breakdownId:string):Promise<Outcome[]>
  saveAndQueueStaffAlert(result:Result):Promise<void>
}
// Called inside actor/key replay protection. A second key cannot reassign an open incident.
// Handle a breakdown as one transaction so the vehicle status, lesson changes and alerts stay consistent.
export async function report(tx:IncidentTransaction,actorId:string,id:string,incident:Incident) {
  const state=await tx.lockVehicle(id)
  if(!await tx.canReport(actorId,id)) throw Error('FORBIDDEN')
  if(!state) throw Error('NOT_FOUND')
  // A second report can reuse the open incident so staff do not receive duplicate alerts.
  if(state==='breakdown'){
    const previous=await tx.openIncident(id)
    if(previous) return previous
  }
  if(state!=='available') throw Error('VEHICLE_UNAVAILABLE')
  // Block the vehicle before searching so the broken vehicle cannot be chosen as its own replacement.
  const breakdownId=await tx.blockAndInsert(id,actorId,incident)
  const lessons=await tx.reassign(id,breakdownId)
  const reassignedCount=lessons.filter(l=>l.replacementId!==null).length
  const result={breakdownId,lessons,reassignedCount,unresolvedCount:lessons.length-reassignedCount}
  await tx.saveAndQueueStaffAlert(result)
  return result
}
