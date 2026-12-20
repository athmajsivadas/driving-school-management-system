export type Category = 'car' | 'scooter'
export type Instructor = {
  id: string; name: string; phone: string; active: boolean; qualifications: Category[]
  womanInstructor?: boolean; preferences: string; experienceYears: number; hourlyRatePaise: number
}
export type Vehicle = {
  id: string; registration: string; model: string; vehicleType: Category; dualControl: boolean
  paperLimit?: string; odometer: number; insurance: string; insuranceExpiresOn: string; documentExpiresOn: string
  serviceDueOn: string; serviceDueKm: number
  status: 'available' | 'maintenance' | 'breakdown' | 'inactive'
}
export type Window = { startsAt: string; endsAt: string }
export type Shift = Window & { instructorId: string }
export type Leave = Shift & { kind: 'sick' | 'leave' | 'absence'; id: string; status: 'pending' | 'approved' | 'rejected' }
export type Roster = { instructors: Instructor[]; vehicles: Vehicle[]; shifts: Shift[]; leaves: Leave[] }
export const day = (instant: string) => new Date(Date.parse(instant) + 19800000).toISOString().slice(0,10)
// Calculate the opening and closing times for the selected school date in India.
export function operatingDay(date: string) {
  const startsAt = date + 'T06:00:00+05:30'
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || day(startsAt) !== date) throw Error('Invalid date')
  return { startsAt, endsAt: date + 'T20:00:00+05:30' }
}
const time = Date.parse
export const overlaps = (a: Window,b: Window) => time(a.startsAt)<time(b.endsAt) && time(b.startsAt)<time(a.endsAt)
const covers = (a: Window,b: Window) => time(a.startsAt)<=time(b.startsAt) && time(b.endsAt)<=time(a.endsAt)
// Turn selected weekdays and shift hours into individual dated instructor shifts.
export function weekly(instructorId: string, from: string, weekdays: number[], start: string, end: string) {
  const base = time(operatingDay(from).startsAt)
  if (![start,end].every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) || start<'06:00' || end>'20:00' || start>=end)
    throw Error('Choose working hours within 06:00–20:00 IST')
  return Array.from({length:7},(_,i)=>new Date(base+i*86400000))
    .filter(d=>weekdays.includes(d.getUTCDay())).map(d=>{
      const prefix = day(d.toISOString())+'T'
      return { instructorId, startsAt:prefix+start+':00+05:30', endsAt:prefix+end+':00+05:30' }
    })
}
// Check paperwork and service limits for the requested date before treating a vehicle as usable.
export function compliant(v:Vehicle,date:string) {
  return (!v.paperLimit||v.paperLimit>=date) && !!v.insurance?.trim() && Number.isInteger(v.odometer) && v.odometer>=0 &&
    Number.isInteger(v.serviceDueKm) && v.odometer<v.serviceDueKm &&
    [v.insuranceExpiresOn,v.documentExpiresOn,v.serviceDueOn].every(d=>
      !!d && d>=date && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d)
}
// Provisional supply only. Reservations and travel buffers belong to scheduling.
// Filter the roster by date and vehicle category for the requested lesson.
export function resources(r: Roster,date: string,type: Category) {
  const hours = operatingDay(date)
  const instructors = r.instructors.filter(i=>i.active && i.qualifications.includes(type))
    .map(({id,name,qualifications})=>({id,name,qualifications}))
  const ids = new Set(instructors.map(i=>i.id))
  const relevant = (s: Shift)=>ids.has(s.instructorId) && overlaps(hours,s)
  return {
    instructors,
    vehicles:r.vehicles.filter(v=>v.status==='available' && compliant(v,date) && v.vehicleType===type && (type!=='car'||v.dualControl))
      .map(({id,registration,vehicleType,dualControl})=>({id,registration,vehicleType,dualControl})),
    shifts:r.shifts.filter(relevant),
    leaves:r.leaves.filter(l=>l.status==='approved' && relevant(l)).map(({instructorId,startsAt,endsAt})=>({instructorId,startsAt,endsAt}))
  }
}
// Check whether a shift covers the requested interval and whether leave overlaps it.
export function onDuty(r: Roster,id: string,type: Category,slot: Window) {
  const date = day(slot.startsAt)
  const data = resources(r,date,type)
  return time(slot.startsAt)<time(slot.endsAt) && covers(operatingDay(date),slot)
    && data.shifts.some(s=>s.instructorId===id && covers(s,slot))
    && !data.leaves.some(l=>l.instructorId===id && overlaps(l,slot))
}
// Combine the stored vehicle condition with reservations so future bookings do not make it busy now.
export function currentStatus(vehicle: Vehicle, reservations: (Window & {vehicleId:string;releasedAt:string|null})[], now: string) {
  return vehicle.status==='available' && reservations.some(r=>r.vehicleId===vehicle.id && !r.releasedAt &&
    time(r.startsAt)<=time(now) && time(now)<time(r.endsAt)) ? 'in use' : vehicle.status
}
