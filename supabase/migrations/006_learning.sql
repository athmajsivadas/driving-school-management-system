-- Shared admissions, training and licence workflows. Apply with 007 and 008.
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
create table course_reviews (
 student_id uuid primary key references students(id),rating int not null check(rating between 1 and 5),
 feedback text not null, created_at timestamptz default now()
);
alter table course_reviews enable row level security;
create table training_drafts(
 booking_id uuid references bookings(id), author_id uuid references profiles(id),
 payload jsonb not null,updated_at timestamptz default now(),primary key(booking_id,author_id)
);
alter table training_drafts enable row level security;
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
 if op in ('draft','assess') then
 bid:=(body->>'bookingId')::uuid;
 if not exists(select 1 from bookings b join instructors i on i.id=b.instructor_id
 where b.id=bid and b.status=case when op='draft' then 'confirmed' else 'completed' end and (who='admin' or (who='instructor' and i.profile_id=actor))) then raise exception 'DENIED'; end if;
 end if;
 if op='access' then
 return jsonb_build_object('role',who,'assigned',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',s.name,'kind',b.kind,'startsAt',b.starts_at,'endsAt',b.ends_at,'status',b.status,'draft',d.payload) order by b.starts_at),'[]')
 from bookings b join students s on b.student_id=s.id join instructors i on i.id=b.instructor_id left join training_drafts d on d.booking_id=b.id and d.author_id=actor
 where (b.status='confirmed' or (b.status='completed' and not exists(select 1 from assessments a where a.booking_id=b.id))) and (who='admin' or (who='instructor' and i.profile_id=actor))),'students',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.name),'[]') from students s
 where (who='learner' and s.profile_id=actor) or (who='guardian' and exists(select 1 from guardian_links g where g.guardian_id=actor and g.student_id=s.id))
 or (who='instructor' and exists(select 1 from instructors i join bookings b on b.instructor_id=i.id where i.profile_id=actor and b.student_id=s.id and b.status in ('confirmed','scheduled','reserved')))));
 end if;
 if op in ('course','guardian') and who<>'admin' then raise exception 'DENIED'; end if;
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
 if op not in ('draft','assess') and who not in ('admin','staff') and not (who='learner' and op in ('profile','upload','download','start','submit','attempts','review','feedback') and exists(select 1 from students where id=sid and profile_id=actor)) then raise exception 'DENIED'; end if;
 if op='directory' then
 return jsonb_build_object(
 'admin',who='admin',
 'readiness',(select coalesce(jsonb_agg(jsonb_build_object('studentId',a.student_id,'score',a.score,'total',a.total,'ready',a.score*100>=a.total*a.threshold)),'[]') from (select distinct on (student_id) * from test_attempts where submitted_at is not null order by student_id,submitted_at desc) a),
 'students',(select coalesce(jsonb_agg(to_jsonb(s) order by created_at desc),'[]') from students s),
 'enquiries',(select coalesce(jsonb_agg(to_jsonb(q) order by created_at desc),'[]') from enquiries q),
 'courses',(select jsonb_agg(to_jsonb(k) order by price_paise) from courses k),
 'licences',(select coalesce(jsonb_agg(to_jsonb(v)),'[]') from licences v));
 elsif op='profile' then
 if not exists(select 1 from students where id=sid) then raise exception 'MISSING'; end if;
 return jsonb_build_object(
 'guardians',case when who='admin' then (select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.display_name,'linked',exists(select 1 from guardian_links gl where gl.guardian_id=g.id and gl.student_id=sid)) order by g.display_name),'[]') from profiles g where g.role='guardian') end,
 'history',case when who in ('admin','staff') then (select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'source',q.source,'status',q.status,'notes',q.notes,'trial',q.trial,'timing',q.timing,'createdAt',q.created_at,'followUpAt',q.follow_up_at,'convertedAt',q.converted_at,'course',cat.name) order by q.created_at desc),'[]') from enquiries q join courses cat on cat.id=q.course_id where q.student_id=sid) end,
 'review',(select jsonb_build_object('rating',rating,'feedback',feedback) from course_reviews where student_id=sid),
 'student',(select to_jsonb(s) from students s where id=sid),
 'enrollments',(select coalesce(jsonb_agg(to_jsonb(n)||jsonb_build_object('terms',coalesce(nullif(n.terms,'{}'::jsonb),(select to_jsonb(cat) from courses cat where cat.id=n.course_id)),'availableCredits',(select count(*) from lesson_credits where enrollment_id=n.id and state='available')) order by created_at desc),'[]') from enrollments n where student_id=sid),
 'lessons',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'enrollmentId',b.enrollment_id,'kind',b.kind,'startsAt',b.starts_at,'endsAt',b.ends_at,'status',b.status,'vehicleId',b.vehicle_id,
 'assessments',(select coalesce(jsonb_agg(jsonb_build_object('skill',a.skill,'rating',a.rating,'notes',a.notes)),'[]') from assessments a where a.booking_id=b.id)) order by starts_at desc),'[]') from bookings b where b.student_id=sid),
 'documents',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'verifiedAt',verified_at,'enrollmentId',enrollment_id,'createdAt',created_at) order by created_at desc),'[]') from documents where student_id=sid),
 'licence',(select to_jsonb(v) from licences v where student_id=sid),
 'tests',(select coalesce(jsonb_agg(to_jsonb(t)||jsonb_build_object('startsAt',b.starts_at) order by attempt_number desc),'[]') from rto_tests t join licences v on v.id=t.licence_id join bookings b on b.id=t.booking_id where v.student_id=sid),
 'notifications',(select coalesce(jsonb_agg(message),'[]') from notifications where recipient_id=actor and due_at<=now() and who='learner' and (event_key not like 'll:%' or (due_at at time zone 'Asia/Kolkata')::date=(now() at time zone 'Asia/Kolkata')::date)));
 elsif op='download' then
 select to_jsonb(storage_path) into result_data from documents where student_id=sid and id=(body->>'id')::uuid;
 if result_data is null then raise exception 'MISSING'; end if;
 return result_data;
 elsif op in ('attempts','review') then return school_exam(sid,op,body);
 end if;
 if nullif(request_key_in,'') is null then raise exception 'INVALID'; end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text||request_key_in,0));
 select * into prior from request_log where actor_id=actor and request_key=request_key_in;
 if found then
 if prior.payload_hash<>fingerprint then raise exception 'CONFLICT'; end if;
 return prior.response;
 end if;
 case op
 when 'feedback' then
 if who<>'learner' then raise exception 'DENIED'; end if;
 if not exists(select 1 from licences where student_id=sid and stage='Passed') then raise exception 'INVALID'; end if;
 insert into course_reviews(student_id,rating,feedback) values(sid,(body->>'rating')::int,body->>'feedback') on conflict do nothing;
 if not found then raise exception 'CONFLICT'; end if;
 result_data:='true';
 when 'assess' then
 perform 1 from bookings where id=bid and status='completed' for update;
 if not found or exists(select 1 from assessments where booking_id=bid) then raise exception 'CONFLICT'; end if;
 insert into assessments(booking_id,skill,rating,notes)
 select bid,x->>'skill',(x->>'rating')::int,x->>'notes' from jsonb_array_elements(body->'assessments') x;
 delete from training_drafts where booking_id=bid;
 result_data:='true';
 when 'draft' then
 perform 1 from bookings where id=bid and status='confirmed' for update;
 if not found then raise exception 'CONFLICT'; end if;
 insert into training_drafts(booking_id,author_id,payload) values(bid,actor,body)
 on conflict(booking_id,author_id) do update set payload=excluded.payload,updated_at=now();
 result_data:='true';
 when 'guardian' then
 perform 1 from students where id=sid for update;
 if not found or not exists(select 1 from profiles where id=(body->>'guardianId')::uuid and role='guardian') then raise exception 'MISSING'; end if;
 if (body->>'linked')::boolean then
 insert into guardian_links(guardian_id,student_id) values((body->>'guardianId')::uuid,sid) on conflict do nothing;
 else delete from guardian_links where guardian_id=(body->>'guardianId')::uuid and student_id=sid;
 end if;
 result_data:='true';
 when 'course' then
 select * into c from courses where id=cid for update;
 if not found then raise exception 'MISSING'; end if;
 if c.price_paise<>(body->>'originalPrice')::int or (c.per_lesson and (body->>'practicalCount')::int<>1) then raise exception 'CONFLICT'; end if;
 -- Some planner fixtures predate snapshots. Preserve their original catalogue details.
 update enrollments set terms=to_jsonb(c) where course_id=cid and terms='{}'::jsonb;
 update courses set price_paise=(body->>'pricePaise')::int,practical_count=(body->>'practicalCount')::int,
 duration_minutes=(body->>'durationMinutes')::int,simulator_count=(body->>'simulatorCount')::int,
 benefits=body->>'benefits' where id=cid;
 result_data:='true';
 when 'enquiry' then
 eid:=(body->>'id')::uuid;
 if eid is not null then
 select * into e from enquiries where id=eid for update;
 if not found or lower(e.status)='converted' or e.converted_at is not null or sid is distinct from e.student_id then raise exception 'CONFLICT'; end if;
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
 if e.converted_at is not null or lower(e.status)='converted' then raise exception 'CONFLICT'; end if;
 sid:=e.student_id;
 perform 1 from students where id=sid for update;
 select * into c from courses where id=cid for share;
 if not found or (c.per_lesson and not (select has_dl from students where id=sid)) then raise exception 'INVALID'; end if;
 units:=case when c.per_lesson then coalesce((body->>'quantity')::int,1) else 1 end;
 if units not between 1 and 100 then raise exception 'INVALID'; end if;
 if (body->>'expectedPaise')::int<>c.price_paise*units then raise exception 'CONFLICT'; end if;
 insert into enrollments(student_id,enquiry_id,course_id,price_paise,duration_minutes,practical_count,simulator_count,terms)
 values(sid,e.id,cid,c.price_paise*units,c.duration_minutes,c.practical_count*units,c.simulator_count,
 to_jsonb(c)||jsonb_strip_nulls(jsonb_build_object('taxBasisPoints',nullif(current_setting('school.course_tax_bps',true),'')::int))) returning id into eid;
 insert into lesson_credits(enrollment_id,state,source) select eid,'available','course' from generate_series(1,c.practical_count*units);
 update students set status='active' where id=sid;
 update enquiries set converted_at=now(),status='Converted',course_id=cid where id=e.id;
 result_data:=jsonb_build_object('studentId',sid,'enrollmentId',eid,'availableCredits',c.practical_count*units);
 when 'finish' then
 if exists(select 1 from lesson_credits where enrollment_id=(body->>'id')::uuid and state='reserved') then raise exception 'CONFLICT'; end if;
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
 delete from notifications where event_key like 'll:'||lid::text||':%' and sent_at is null;
 if body->>'stage'='Issued' then
 select * into l from licences where id=lid;
 insert into notifications(recipient_id,event_key,due_at,message)
 select p.id,'ll:'||lid::text||':'||l.issued_on::text||':'||d.days,
 ((least(l.expires_on,(l.issued_on+interval '6 months')::date)-d.days)+time '08:00') at time zone 'Asia/Kolkata',
 case when p.role='learner' then 'Your learner licence' else 'Learner licence for '||s.name end ||
 case when d.days=0 then ' expires today.' else ' expires in '||d.days||' days.' end
 from students s join profiles p on (p.id=s.profile_id or p.role in ('staff','admin')) cross join (values (30),(7),(1),(0)) d(days)
 where s.id=sid and least(l.expires_on,(l.issued_on+interval '6 months')::date)-d.days >= (now() at time zone 'Asia/Kolkata')::date;
 end if;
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
 update bookings set status='completed' where id=(select booking_id from rto_tests where id=(body->>'id')::uuid);
 update licences set stage=case when body->>'result'='pass' then 'Passed' else 'Further training' end where id=l.id;
 if body->>'result'='pass' then
 update students set has_dl=true where id=sid;
 delete from notifications where event_key like 'll:'||l.id::text||':%' and sent_at is null;
 end if;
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
