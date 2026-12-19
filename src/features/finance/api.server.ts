import {phone} from "../../lib/numeric"
import { permitted } from './commands'
import {z} from 'zod'
const uuid=z.string().uuid()
const category=z.enum(['car','scooter'])
const date=z.iso.date()
const positive=z.number().int().positive().max(2147483647)
const text=z.string().trim().min(1).max(1000)
const instant=z.iso.datetime({offset:true})
export const schemas={
  resources:z.strictObject({date,vehicleType:category}),
  extraPrice:z.strictObject({pricePaise:positive.max(20000000),taxBps:z.number().int().min(0).max(10000)}),
  extras:z.strictObject({enrollmentId:uuid,confirmed:z.literal(true),amountPaise:positive}),
  payments:z.strictObject({amountPaise:positive,method:z.enum(['cash','upi','card'])}),
  breakdowns:z.strictObject({details:text,location:text.optional(),severity:z.enum(['minor','major','critical']).optional(),
    photoPath:z.string().regex(/^breakdowns\/[a-f0-9-]+\/[a-f0-9-]+\.(jpg|png|webp)$/).optional()}),
  instructors:z.strictObject({id:uuid.optional(),name:text,phone,active:z.boolean(),womanInstructor:z.boolean().optional(),
    qualifications:z.array(category).min(1).max(2),preferences:z.string().max(500),hourlyRatePaise:z.number().int().min(0).max(2147483647).optional(),experienceYears:z.number().int().min(0).max(80)}),
  interruption:z.strictObject({bookingId:uuid,incidentId:uuid,minutes:z.number().int().nonnegative(),decision:z.enum(['replace','reschedule','close']),start:instant.optional()}),
  vehicleImpact:z.strictObject({id:uuid}),
  vehicles:z.strictObject({reviewed:z.array(uuid).optional(),id:uuid.optional(),registration:text,model:text,vehicleType:category,dualControl:z.boolean(),
    odometer:z.number().int().nonnegative().max(2147483647),insurance:text,insuranceExpiresOn:date,documentExpiresOn:date,serviceDueOn:date,
    serviceDueKm:positive,status:z.enum(['available','maintenance','inactive'])}),
  shifts:z.strictObject({instructorId:uuid,from:date,weekdays:z.array(z.number().int().min(0).max(6)).min(1),
    start:z.string().regex(/^(0[6-9]|1\d):[0-5]\d$/),end:z.string().regex(/^((0[6-9]|1\d):[0-5]\d|20:00)$/)}).refine(v=>v.start<v.end),
  leaves:z.strictObject({instructorId:uuid,startsAt:instant,endsAt:instant,kind:z.enum(['sick','leave','absence'])}).refine(v=>Date.parse(v.startsAt)<Date.parse(v.endsAt)),
  decision:z.strictObject({leaveId:uuid,status:z.enum(['approved','rejected'])}),
  capacity:z.strictObject({vehicleId:uuid,date,availableMinutes:z.number().int().min(0).max(840)}),
  usage:z.strictObject({bookingId:uuid,driver:z.enum(['learner','instructor']),startsAt:instant,endsAt:instant}).refine(v=>Date.parse(v.startsAt)<Date.parse(v.endsAt)),
  settlePayroll:z.strictObject({bookingId:uuid}),
  repair:z.strictObject({breakdownId:uuid,notes:text}),
  invoices:z.strictObject({enrollmentId:uuid,taxBasisPoints:z.number().int().min(0).max(10000).optional()}),
  fuel:z.strictObject({vehicleId:uuid,filledAt:instant,litres:z.number().positive().max(2147483647).multipleOf(0.001),odometer:z.number().int().nonnegative().max(2147483647),amountPaise:positive}),
  service:z.strictObject({vehicleId:uuid,servicedOn:date,notes:text,amountPaise:positive,serviceDueOn:date,serviceDueKm:positive}),
  fine:z.strictObject({vehicleId:uuid,occurredAt:instant,details:text,amountPaise:positive,usageId:uuid.optional(),paid:z.boolean()}),
}
export type Action=keyof typeof schemas
export type Session={id:string;role:string}
export interface Backend {
  session(request:Request):Promise<Session|null>
  // Session-scoped Supabase RPC. Recheck role and record links inside each transaction.
  execute(action:Action,target:string|null,body:unknown,key:string|null):Promise<unknown>
}
const fail=(status:number,code:string,message:string)=>Response.json({error:{code,message}},{status})
// Validate the user's role, request method and input before calling the operation.
export function handler(db:Backend,action:Action){
  return async(request:Request,id?:string)=>{
    try{
      const actor=await db.session(request)
      if(!actor)return fail(401,'UNAUTHORIZED','Sign in to continue.')
      const read=action==='resources'
      if(request.method!==(read?'GET':'POST'))return fail(405,'METHOD','Unsupported method.')
      const allowed=permitted(actor.role,action)
      if(!allowed)return fail(403,'FORBIDDEN','Access denied.')
      const key=request.headers.get('Idempotency-Key')
      if(!read&&!key?.match(/^[\x21-\x7e]{1,128}$/))return fail(422,'INVALID_KEY','Provide an Idempotency-Key.')
      if(['payments','breakdowns'].includes(action)&&!uuid.safeParse(id).success)return fail(422,'INVALID_ID','Invalid record ID.')
      const input=read?Object.fromEntries(new URL(request.url).searchParams):await request.json().catch(()=>null)
      const parsed=schemas[action].safeParse(input)
      if(!parsed.success)return fail(422,'INVALID_INPUT',parsed.error.issues[0].message)
      return Response.json({data:await db.execute(action,id??null,parsed.data,key)},{headers:{'Cache-Control':'private, no-store'}})
    }catch(e){
      const code=e instanceof Error?e.message:''
      if(code==="ODOMETER_DECREASE")return fail(422,code,"Odometer cannot be lower than the saved reading.");

      if(code==='TAX_REQUIRED')return fail(422,code,'Ask the owner to enter the approved course tax rate before invoicing.')
      if(code==='TAX_LOCKED')return fail(409,code,'The enrollment rate is already set. Refresh before invoicing.')
      const status=({FORBIDDEN:403,NOT_FOUND:404,KEY_REUSED:409,OVERPAYMENT:409,VEHICLE_UNAVAILABLE:409,INVALID_INPUT:422} as Record<string,number>)[code]
      return typeof status==='number'?fail(status,code,'Check access and refresh the record.'):fail(500,'FAILED','Could not complete request. Retry with the same key.')
    }
  }
}
