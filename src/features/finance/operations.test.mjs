import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
registerHooks({resolve(s,c,next){return next(s.startsWith('.')&&!s.endsWith('.ts')?s+'.ts':s,c)}})
const {demoRoster,demoEnrollment}=await import('../instructors/fixtures.ts')
const {weekly,currentStatus,onDuty,resources}=await import('../instructors/resources.ts')
const {report}=await import('../vehicles/incidents.ts')
const {paise,charge,totals,invoiceItems,validatePayment}=await import('./ledger.ts')
const {permitted,once}=await import('./commands.ts')
const {earnings}=await import('../payroll/earnings.ts')
const {investigate,alerts,costs}=await import('../maintenance/fleet.ts')
const date='2026-12-21', roster=demoRoster(date),id=roster.instructors[0].id
const slot={startsAt:date+'T06:00:00+05:30',endsAt:date+'T06:45:00+05:30'}
test('fixture counts and supply omit private details',()=>{
 assert.equal(roster.instructors.length,10)
 assert.equal(resources(roster,date,'car').vehicles.length,12)
 assert.equal(resources(roster,date,'scooter').vehicles.length,6)
 assert.equal('phone' in resources(roster,date,'car').instructors[0],false)
})
test('working hours, qualification and half-open leave boundaries',()=>{
 assert.throws(()=>weekly(id,date,[1],'05:59','12:00'))
 assert.equal(onDuty(roster,id,'car',slot),true)
 assert.equal(onDuty(roster,id,'scooter',slot),false)
 const r={...roster,leaves:[{...slot,instructorId:id,status:'approved'}]}
 assert.equal(onDuty(r,id,'car',slot),false)
 assert.equal(onDuty(r,id,'car',{startsAt:slot.endsAt,endsAt:date+'T07:30:00+05:30'}),true)
})
test('future reservations do not disable vehicles',()=>{
 const v=roster.vehicles[0], reservations=[{...slot,vehicleId:v.id,releasedAt:null}]
 assert.equal(currentStatus(v,reservations,date+'T05:30:00+05:30'),'available')
 assert.equal(currentStatus(v,reservations,slot.startsAt),'in use')
 assert.equal(currentStatus(v,reservations,slot.endsAt),'available')
})
test('duplicate breakdown calls scheduling and staff outbox once',async()=>{
 let state='available',saved,calls=0,alerts=0
 const tx={lockVehicle:async()=>state,canReport:async a=>a==='assigned',openIncident:async()=>saved,
 blockAndInsert:async()=>{state='breakdown';return 'case'},
 reassign:async()=>{calls++;return [{bookingId:'A',replacementId:'car2'},{bookingId:'B',replacementId:null}]},
 saveAndQueueStaffAlert:async r=>{alerts++;saved=r}}
 const send=a=>report(tx,a,'car',{details:'Engine'})
 await assert.rejects(send('other'),/FORBIDDEN/)
 const r=await send('assigned')
 assert.deepEqual(await send('assigned'),r)
 assert.deepEqual([r.reassignedCount,r.unresolvedCount,calls,alerts],[1,1,1,1])
})
test('staff can collect, unrelated roles denied',()=>{
 assert.equal(permitted('staff','payments'),true)
 for(const role of ['guardian','instructor','learner',''])assert.equal(permitted(role,'payments'),false)
 assert.equal(permitted('staff','repair'),false)
})
test('invoice, taxes and government fees reconcile exactly',()=>{
 assert.equal(paise('5000.05'),500005)
 assert.throws(()=>paise('3.001'))
 const items=invoiceItems(demoEnrollment,0,[charge('extra',45000,100),charge('government',10000,0)])
 assert.deepEqual(totals({items,payments:[]}),{schoolPaise:1095000,governmentPaise:10000,taxPaise:450,totalPaise:1105450,paidPaise:0,outstandingPaise:1105450})
})
test('partial payment retries, changed payload and overpayment',async()=>{
 const invoice={items:invoiceItems(demoEnrollment,0),payments:[]}
 const log=new Map(),tx={lockRequest:(a,k)=>log.get(a+k),save:(a,k,v)=>log.set(a+k,v)}
 const send=(key,amountPaise,method='upi')=>once(tx,'staff',key,'/invoices/1/payments',{amountPaise,method},async()=>{
 const due=validatePayment(invoice,amountPaise,method)
 invoice.payments.push({amountPaise,method})
 return due})
 assert.equal(await send('a',500000),550000)
 assert.equal(await send('a',500000),550000)
 await assert.rejects(send('a',1),/KEY_REUSED/)
 await assert.rejects(send('b',550001),/OVERPAYMENT/)
 await assert.rejects(send('c',0),/INVALID_PAYMENT/)
 assert.equal(await send('d',550000,'cash'),0)
 assert.equal(invoice.payments.length,2)
})
test('actual minutes, unique lessons, late cancellation and payout state',()=>{
 const rows=[30,45,60].map((actualMinutes,i)=>({bookingId:String(i),instructorId:id,date,status:'completed',actualMinutes,ratePaise:30000,paidAt:i===0?date:null}))
 const result=earnings([...rows,rows[0],{...rows[1],bookingId:'4',status:'late_cancelled'}],id,date,date)
 assert.deepEqual(result.rows.map(r=>r.amountPaise),[15000,22500,30000])
 assert.equal(result.pending,52500)
})
test('actual usage, mileage and duplicate expense sources',()=>{
 assert.equal(investigate([{...slot,vehicleId:id}],id,slot.endsAt).length,0)
 assert.ok(alerts([{...roster.vehicles[0],odometer:9000}],date).some(x=>x.reason==='Mileage service'))
 const cost={vehicleId:id,category:'fuel',sourceId:'1',amountPaise:500,incurredOn:date}
 assert.equal(costs([cost,cost],date,date)[id],500)
})
const {report:metrics,period,csv}=await import('../analytics/report.ts')
test('IST boundaries, payment versus invoice dates, distinct conversions and empty cohorts',()=>{
 const m={invoices:[{issuedAt:'2026-12-20T18:29:00Z',items:invoiceItems(demoEnrollment,0),payments:[{receivedAt:'2026-12-20T18:30:00Z',amountPaise:500000,method:'upi'}]}],
 expenses:[],enquiries:[],attempts:[],usage:[],teaching:[],breakdowns:[],enrollments:[]}
 const summary=metrics(m,date,date).summary
 assert.equal(summary['Collections (₹)'],5000)
 assert.equal(summary['School charges billed (₹)'],0)
 assert.equal(summary['First-attempt passes (%)'],null)
 assert.equal(period('2026-12-27','Week'),date)
 const e={id:'1',createdAt:slot.startsAt,convertedAt:slot.endsAt}
 m.enquiries=[e,e,{...e,id:'2',convertedAt:null}]
 assert.equal(metrics(m,date,date).summary['Enquiry conversion (%)'],50)
 assert.equal(csv([['=1+1']]),'"\'=1+1"')
})
const {service}=await import('../instructors/service.server.ts')
test('unrelated instructor cannot submit leave, own absence notifies scheduling once without disclosing IDs',async()=>{
 const calls=[],log=new Map()
 const tx={lockRequest:(a,k)=>log.get(k),save:(a,k,v)=>log.set(k,v),ownsInstructor:(a,i)=>a===i,
 requestLeave:l=>{calls.push(l.status);return 'case'},availabilityChanged:()=>{calls.push('notify');return {affectedBookingIds:['private']}}}
 const apply=service({transaction:fn=>fn(tx)},{id,role:'instructor'})
 const body={...slot,kind:'absence',instructorId:id}
 await assert.rejects(apply('leaves',null,{...body,instructorId:'other'},'bad'),/FORBIDDEN/)
 for(let i=0;i<2;i++)assert.deepEqual(await apply('leaves',null,body,'retry'),{id:'case'})
 assert.deepEqual(calls,['approved','notify'])
})
test('server uses enrollment snapshot, rejects unverified usage and notifies on shift changes',async()=>{
 const tx={lockRequest:()=>null,save:()=>{},enrollment:()=>({...demoEnrollment,taxBasisPoints:0,extras:[]}),
 issueInvoiceOnce:(id,items)=>items[0].amountPaise,matchingUsage:()=>false,addShifts:rows=>assert.equal(rows.length,2),availabilityChanged:()=>({affectedBookingIds:[]})}
 const call=service({transaction:fn=>fn(tx),roster:()=>roster},{id,role:'admin'})
 assert.equal((await call('invoices',null,{enrollmentId:'x',pricePaise:1},'a')).invoiceId,1050000)
 await assert.rejects(call('fine',null,{usageId:'wrong'},'b'),/INVALID_INPUT/)
 assert.deepEqual(await call('shifts',null,{instructorId:id,from:date,weekdays:[1,3],start:'13:00',end:'20:00'},'c'),{affectedBookingIds:[]})
 assert.equal((await call('resources',null,{date,vehicleType:'car'},null)).vehicles.length,12)
})
