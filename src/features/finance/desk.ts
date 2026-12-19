import {schedule} from "../bookings/service";
import {z} from "zod";
import type {Query} from "../../lib/db";
import {queries} from "./database";
const uuid=z.string().uuid(),label=z.string().trim().min(1).max(120);
const instant=z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/).transform(t=>t+"+05:30");
function requireAccess(value:boolean){if(!value)throw Error("FORBIDDEN")}
export async function desk(q:Query,actor:string,body:Record<string,unknown>){
 const {one,rows}=queries(q);
 const role=(await rows("select role from profiles where id=$1",actor))[0]?.role;
 const owner=role==="admin",office=owner||role==="staff";
 requireAccess(office||role==="instructor");
 const action=body.action;
 if(action!=="read")await q("lock table bookings in share row exclusive mode");
 if(action==="room"){
 requireAccess(office);
 return one("insert into firstgear_private.rooms(name,kind) values($1,$2) returning id",label.parse(body.name),z.enum(["theory","simulator"]).parse(body.kind));
 }
 if(action==="allocate"){
 requireAccess(office);
 return one(`insert into bookings(enrollment_id,student_id,instructor_id,room_id,kind,starts_at,ends_at)
 select e.id,e.student_id,i.id,r.id,r.kind,t.a,t.b from enrollments e join courses c on c.id=e.course_id
 cross join instructors i cross join firstgear_private.rooms r
 cross join (select $4::timestamptz a,$4::timestamptz+interval '30 minutes' b)t
 where e.id=$1 and i.id=$2 and r.id=$3 and e.status='active' and t.a>now()
 and (t.a at time zone 'Asia/Kolkata')::time between '06:00' and '19:30'
 and exists(select from shifts where instructor_id=i.id and starts_at<=t.a and ends_at>=t.b)
 and not exists(select from leaves where instructor_id=i.id and starts_at<t.b and ends_at>t.a)
 and not exists(select from bookings where status='confirmed' and (room_id=r.id or instructor_id=i.id or student_id=e.student_id) and occupied_from<t.b and ends_at>t.a)
 and (select count(*) from bookings where enrollment_id=e.id and kind=r.kind and status in ('confirmed','completed'))<
 case when r.kind='simulator' then e.simulator_count when c.name='Refresher' then 0 else 1 end returning id`,uuid.parse(body.course),uuid.parse(body.teacher),uuid.parse(body.room),instant.parse(body.start));
 }
 if(action==="cancelClass"){
 requireAccess(office);
 return one("update bookings set status='cancelled' where id=$1 and room_id is not null and starts_at>now() and status='confirmed' returning id",uuid.parse(body.session));
 }
 if(action==="attend"){
 const id=uuid.parse(body.session);
 await one("select id from bookings where id=$1 and room_id is not null",id);
 const actualMinutes=z.coerce.number().int().min(0).max(30).parse(body.minutes);
 return schedule(q,actor,"bookings/"+id+"/complete",actualMinutes?{actualMinutes,assessments:[]}:{present:false},crypto.randomUUID());
 }
 // actions
 requireAccess(action==="read");
 const view:Record<string,unknown>={};
 if(office){
 view.rooms=await rows("select id,name label from firstgear_private.rooms");
 view.teachers=await rows("select id,name label from instructors");
 view.courses=await rows(`select e.id,s.name||' - '||c.name||' / simulator '||count(b.id) filter(where b.kind='simulator')||' of '||e.simulator_count||' / '||case when c.vehicle_type='scooter' then 'road signs' else 'theory' end||' '||count(b.id) filter(where b.kind='theory') label from enrollments e join students s on s.id=e.student_id join courses c on c.id=e.course_id left join bookings b on b.enrollment_id=e.id and b.status='completed' where e.status='active' group by e.id,s.name,c.name,c.vehicle_type`);
 }
 view.sessions=await rows(`select b.id,s.name||' / '||r.name||' / '||(b.starts_at at time zone 'Asia/Kolkata') label from bookings b join firstgear_private.rooms r on r.id=b.room_id join students s on s.id=b.student_id join instructors i on i.id=b.instructor_id where b.status='confirmed' and ($1 or i.profile_id=$2)`,office,actor);

 // views
 return view;
}
