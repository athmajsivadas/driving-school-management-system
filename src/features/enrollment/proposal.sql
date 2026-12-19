-- Proposal only. Apply once after profiles, before booking FKs, with the lead.
create table students (
 id uuid primary key default gen_random_uuid(), created_at timestamptz default now(),
 profile_id uuid unique references profiles(id), name text not null, phone text not null,
 email text, address text, pickup_location text, emergency_contact text,
 has_ll boolean not null, has_dl boolean not null, status text not null default 'prospect'
);
create table guardian_links (
 guardian_id uuid references profiles(id), student_id uuid references students(id),
 created_at timestamptz default now(), primary key(guardian_id,student_id)
);
create table courses (
 id uuid primary key default gen_random_uuid(), created_at timestamptz default now(),
 name text unique not null, vehicle_type text not null, price_paise int not null check(price_paise>0),
 duration_minutes int not null check(duration_minutes>0), practical_count int not null check(practical_count>0),
 simulator_count int not null default 0, includes_licence boolean not null,
 per_lesson boolean not null, benefits text not null
);
insert into courses(name,vehicle_type,price_paise,duration_minutes,practical_count,simulator_count,includes_licence,per_lesson,benefits) values
('Two-Wheeler','scooter',350000,30,10,0,false,false,'Road signs class'),
('Car Learner','car',750000,45,20,4,false,false,'Home pickup and theory classes'),
('Car + Licence','car',1050000,45,20,4,true,false,'Pickup, theory, licence forms, RTO booking and school test car'),
('Refresher','car',70000,60,1,0,false,true,'Driving licence required');
create table enquiries (
 id uuid primary key default gen_random_uuid(), created_at timestamptz default now(),
 student_id uuid not null references students(id), course_id uuid not null references courses(id),
 source text not null, vehicle text not null, timing text, notes text, trial boolean,
 status text not null, follow_up_at timestamptz, converted_at timestamptz
);
create index on enquiries(student_id);
create index on enquiries(follow_up_at);
create table enrollments (
 id uuid primary key default gen_random_uuid(), created_at timestamptz default now(),
 student_id uuid not null references students(id), enquiry_id uuid unique not null references enquiries(id),
 course_id uuid not null references courses(id), price_paise int not null, duration_minutes int not null,
 practical_count int not null, simulator_count int not null, terms jsonb not null, status text default 'active'
);
create index on enrollments(student_id);
create table licences (
 id uuid primary key default gen_random_uuid(), created_at timestamptz default now(),
 student_id uuid unique not null references students(id), issued_on date, expires_on date, stage text not null
);
create table documents (
 id uuid primary key default gen_random_uuid(), created_at timestamptz default now(),
 student_id uuid not null references students(id), kind text not null, storage_path text unique not null, verified_at timestamptz,
 enrollment_id uuid references enrollments(id), submitted_by uuid not null references profiles(id),
 check((kind='Signature')=(enrollment_id is not null))
);
create index on documents(student_id);
-- Second phase after shared bookings, lesson_credits, instructors, notifications and request_log.
create table assessments (
 id uuid primary key default gen_random_uuid(), created_at timestamptz default now(),
 booking_id uuid not null references bookings(id), skill text not null, rating int check(rating between 1 and 5) not null,
 notes text, unique(booking_id,skill)
);
create table rto_tests (
 id uuid primary key default gen_random_uuid(), created_at timestamptz default now(),
 licence_id uuid not null references licences(id), booking_id uuid not null unique references bookings(id),
 attempt_number int not null, result text check(result in ('pass','fail')), decided_at timestamptz,
 unique(licence_id,attempt_number)
);
create unique index one_pending on rto_tests(licence_id) where result is null;
alter table students enable row level security;
alter table guardian_links enable row level security;
alter table courses enable row level security;
alter table enquiries enable row level security;
alter table enrollments enable row level security;
alter table licences enable row level security;
alter table documents enable row level security;
alter table assessments enable row level security;
alter table rto_tests enable row level security;
-- All browser access is denied. Only a server route with verified session may invoke this RPC.
create function school_action(actor uuid, op text, body jsonb, request_key_in text default null)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 who text; sid uuid:=(body->>'studentId')::uuid; contact jsonb:=body->'contact';
 eid uuid; lid uuid; cid uuid:=(body->>'courseId')::uuid; bid uuid;
 c courses; e enquiries; l licences; r rto_tests; units int; result_data jsonb;
 fingerprint text:=encode(sha256(convert_to(op||body::text,'UTF8')),'hex'); prior request_log;
 start_time timestamptz:=(body->>'startsAt')::timestamptz;
 end_time timestamptz:=(body->>'endsAt')::timestamptz;
 local_day date:=(start_time at time zone 'Asia/Kolkata')::date;
begin
 select role into who from profiles where id=actor;
 if who is null then raise exception 'DENIED'; end if;
 if op='progress' then
  if not (who in ('admin','staff')
    or (who='guardian' and exists(select 1 from guardian_links where guardian_id=actor and student_id=sid))
    or (who='learner' and exists(select 1 from students where profile_id=actor and id=sid))
    or (who='instructor' and exists(select 1 from bookings b join instructors i on b.instructor_id=i.id where i.profile_id=actor and b.student_id=sid and b.status in ('confirmed','scheduled','reserved'))))
    then raise exception 'DENIED'; end if;
  return jsonb_build_object('name',(select name from students where id=sid),
   'total',(select coalesce(sum(practical_count),0) from enrollments where student_id=sid),
   'lessons',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'enrollmentId',b.enrollment_id,'kind',b.kind,'startsAt',b.starts_at,'endsAt',b.ends_at,'status',b.status,'vehicleId',null,
   'assessments',(select coalesce(jsonb_agg(jsonb_build_object('skill',a.skill,'rating',a.rating,'notes',a.notes)),'[]') from assessments a where a.booking_id=b.id))),'[]') from bookings b where b.student_id=sid and b.status='completed'));
 end if;
 if who not in ('admin','staff') and not (who='learner' and op in ('profile','upload','download','start','submit','attempts') and exists(select 1 from students where id=sid and profile_id=actor)) then raise exception 'DENIED'; end if;
 if op='directory' then
 return jsonb_build_object(
 'students',(select coalesce(jsonb_agg(to_jsonb(s) order by created_at desc),'[]') from students s),
 'enquiries',(select coalesce(jsonb_agg(to_jsonb(q) order by created_at desc),'[]') from enquiries q),
 'courses',(select jsonb_agg(to_jsonb(k) order by price_paise) from courses k),
 'licences',(select coalesce(jsonb_agg(to_jsonb(v)),'[]') from licences v));
 elsif op='profile' then
 if not exists(select 1 from students where id=sid) then raise exception 'MISSING'; end if;
 return jsonb_build_object(
 'student',(select to_jsonb(s) from students s where id=sid),
 'enrollments',(select coalesce(jsonb_agg(to_jsonb(n)||jsonb_build_object('availableCredits',(select count(*) from lesson_credits where enrollment_id=n.id and state='available')) order by created_at desc),'[]') from enrollments n where student_id=sid),
 'lessons',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'enrollmentId',b.enrollment_id,'kind',b.kind,'startsAt',b.starts_at,'endsAt',b.ends_at,'status',b.status,'vehicleId',b.vehicle_id,
 'assessments',(select coalesce(jsonb_agg(jsonb_build_object('skill',a.skill,'rating',a.rating,'notes',a.notes)),'[]') from assessments a where a.booking_id=b.id)) order by starts_at desc),'[]') from bookings b where b.student_id=sid),
 'documents',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'verifiedAt',verified_at) order by created_at desc),'[]') from documents where student_id=sid),
 'licence',(select to_jsonb(v) from licences v where student_id=sid),
 'tests',(select coalesce(jsonb_agg(to_jsonb(t)||jsonb_build_object('startsAt',b.starts_at) order by attempt_number desc),'[]') from rto_tests t join licences v on v.id=t.licence_id join bookings b on b.id=t.booking_id where v.student_id=sid),
 'notifications',(select coalesce(jsonb_agg(message),'[]') from notifications where recipient_id=actor and due_at<=now() and who='learner'));
 elsif op='download' then
 select to_jsonb(storage_path) into result_data from documents where student_id=sid and id=(body->>'id')::uuid;
 if result_data is null then raise exception 'MISSING'; end if;
 return result_data;
 elsif op='attempts' then return school_exam(sid,op,body);
 end if;
 if nullif(request_key_in,'') is null then raise exception 'INVALID'; end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text||request_key_in,0));
 select * into prior from request_log where actor_id=actor and request_key=request_key_in;
 if found then
 if prior.payload_hash<>fingerprint then raise exception 'CONFLICT'; end if;
 return prior.response;
 end if;
 case op
 when 'enquiry' then
 eid:=(body->>'id')::uuid;
 if eid is not null then
 select * into e from enquiries where id=eid for update;
 if not found or e.converted_at is not null or sid is distinct from e.student_id then raise exception 'CONFLICT'; end if;
 end if;
 if not exists(select 1 from courses where id=cid and vehicle_type=body->>'vehicle') then raise exception 'INVALID'; end if;
 if sid is null then
 insert into students(name,phone,email,address,pickup_location,emergency_contact,has_ll,has_dl)
 values(contact->>'name',contact->>'phone',contact->>'email',contact->>'address',contact->>'pickupLocation',contact->>'emergencyContact',(contact->>'hasLL')::boolean,(contact->>'hasDL')::boolean) returning id into sid;
 else
 update students set name=contact->>'name',phone=contact->>'phone',email=contact->>'email',address=contact->>'address',pickup_location=contact->>'pickupLocation',emergency_contact=contact->>'emergencyContact',has_ll=(contact->>'hasLL')::boolean,has_dl=(contact->>'hasDL')::boolean where id=sid;
 if not found then raise exception 'MISSING'; end if;
 end if;
 insert into enquiries(id,student_id,course_id,source,vehicle,timing,notes,trial,status,follow_up_at)
 values(coalesce(eid,gen_random_uuid()),sid,cid,body->>'source',body->>'vehicle',body->>'timing',body->>'notes',(body->>'trial')::boolean,body->>'status',(body->>'followUpAt')::timestamptz)
 on conflict(id) do update set course_id=excluded.course_id,source=excluded.source,vehicle=excluded.vehicle,timing=excluded.timing,notes=excluded.notes,trial=excluded.trial,status=excluded.status,follow_up_at=excluded.follow_up_at returning id into eid;
 result_data:=jsonb_build_object('studentId',sid,'enquiryId',eid);
 when 'enroll' then
 select * into e from enquiries where id=(body->>'enquiryId')::uuid for update;
 if not found then raise exception 'MISSING'; end if;
 if e.converted_at is not null then raise exception 'CONFLICT'; end if;
 sid:=e.student_id;
 perform 1 from students where id=sid for update;
 select * into c from courses where id=cid for share;
 if not found or (c.per_lesson and not (select has_dl from students where id=sid)) then raise exception 'INVALID'; end if;
 units:=case when c.per_lesson then coalesce((body->>'quantity')::int,1) else 1 end;
 if units not between 1 and 100 then raise exception 'INVALID'; end if;
 if (body->>'expectedPaise')::int<>c.price_paise*units then raise exception 'CONFLICT'; end if;
 insert into enrollments(student_id,enquiry_id,course_id,price_paise,duration_minutes,practical_count,simulator_count,terms)
 values(sid,e.id,cid,c.price_paise*units,c.duration_minutes,c.practical_count*units,c.simulator_count,to_jsonb(c)) returning id into eid;
 insert into lesson_credits(enrollment_id,state,source) select eid,'available','course' from generate_series(1,c.practical_count*units);
 update students set status='active' where id=sid;
 update enquiries set converted_at=now(),status='Converted',course_id=cid where id=e.id;
 result_data:=jsonb_build_object('studentId',sid,'enrollmentId',eid,'availableCredits',c.practical_count*units);
 when 'finish' then
 update enrollments set status='completed' where id=(body->>'id')::uuid and student_id=sid and status='active';
 if not found then raise exception 'CONFLICT'; end if;
 update students set status='completed' where id=sid and not exists(select 1 from enrollments where student_id=sid and status='active');
 result_data:='true';

 when 'licence' then
 select * into l from licences where student_id=sid for update;
 if found and exists(select 1 from rto_tests where licence_id=l.id) then raise exception 'CONFLICT'; end if;
 insert into licences(student_id,stage,issued_on,expires_on)
 values(sid,body->>'stage',(body->>'issuedOn')::date,(body->>'expiresOn')::date)
 on conflict(student_id) do update set stage=excluded.stage,issued_on=excluded.issued_on,expires_on=excluded.expires_on returning id into lid;
 update students set has_ll=(body->>'stage'='Issued') where id=sid;
 result_data:=jsonb_build_object('licenceId',lid);
 when 'rto' then
 select * into l from licences where id=(body->>'licenceId')::uuid for update;
 if not found then raise exception 'MISSING'; end if;
 if l.issued_on is null or local_day<l.issued_on+30 then raise exception 'TEST_TOO_EARLY'; end if;
 if start_time<=now() or end_time<=start_time or (end_time at time zone 'Asia/Kolkata')::date>=least(l.expires_on,(l.issued_on+interval '6 months')::date) then raise exception 'INVALID'; end if;
 select * into r from rto_tests where licence_id=l.id order by attempt_number desc limit 1;
 if found and (r.result is distinct from 'fail' or not exists(select 1 from bookings where student_id=l.student_id and kind in ('practical','extra') and status='completed' and starts_at>r.decided_at)) then raise exception 'CONFLICT'; end if;
 if not exists(select 1 from bookings where student_id=l.student_id and kind in ('practical','extra') and status='completed' and vehicle_id=(body->>'vehicleId')::uuid) then raise exception 'VEHICLE_UNAVAILABLE'; end if;
 -- Lead's atomic adapter, never write reservations here.
 bid:=reserve_rto(actor,l.student_id,(body->>'vehicleId')::uuid,start_time,end_time);
 insert into rto_tests(licence_id,booking_id,attempt_number) values(l.id,bid,coalesce(r.attempt_number,0)+1) returning id into eid;
 update licences set stage='Scheduled' where id=l.id;
 result_data:=jsonb_build_object('testId',eid,'bookingId',bid);
 when 'result' then
 select * into l from licences where student_id=sid for update;
 update rto_tests t set result=body->>'result',decided_at=now() from bookings b
 where t.id=(body->>'id')::uuid and t.licence_id=l.id and t.result is null and b.id=t.booking_id and b.ends_at<=now() and b.status<>'cancelled';
 if not found then raise exception 'CONFLICT'; end if;
 update licences set stage=case when body->>'result'='pass' then 'Passed' else 'Further training' end where id=l.id;
 insert into notifications(recipient_id,event_key,due_at,message)
 select profile_id,'result:'||(body->>'id'),now(),case when body->>'result'='pass' then 'Please review your experience. Consider a Refresher lesson next.' else 'Book extra training before scheduling a retest.' end from students where id=sid and profile_id is not null;
 result_data:='true';
 when 'upload' then
 eid:=(body->>'enrollmentId')::uuid;
 if body->>'kind'='Signature' and not exists(select 1 from enrollments where student_id=sid and id=eid) then raise exception 'INVALID'; end if;
 insert into documents(student_id,kind,storage_path,enrollment_id,submitted_by) values(sid,body->>'kind',body->>'path',eid,actor) returning id into eid;
 result_data:=jsonb_build_object('id',eid);
 when 'verify' then
 update documents set verified_at=now() where student_id=sid and id=(body->>'id')::uuid;
 if not found then raise exception 'MISSING'; end if;
 result_data:='true';
 when 'start','submit' then result_data:=school_exam(sid,op,body);
 else raise exception 'INVALID';
 end case;
 insert into request_log(actor_id,request_key,payload_hash,response) values(actor,request_key_in,fingerprint,result_data);
 return result_data;
end $$;
revoke all on function school_action(uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function school_action(uuid,text,jsonb,text) to service_role;
