-- Require valid vehicle records through the lesson's IST date and mileage below the service threshold.
create function public.vehicle_eligible(meta jsonb, at_time timestamptz)
returns boolean language plpgsql stable set search_path=pg_catalog as $$
declare due text; lesson_day date := (at_time at time zone 'Asia/Kolkata')::date;
begin
 if lesson_day is null or nullif(trim(meta->>'insurance'),'') is null then return false; end if;
 foreach due in array array[meta->>'insuranceExpiresOn',meta->>'documentExpiresOn',meta->>'serviceDueOn'] loop
   if due is null or due !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or due::date<lesson_day then return false; end if;
 end loop;
 return coalesce((meta->>'odometer')~'^[0-9]+$' and (meta->>'serviceDueKm')~'^[0-9]+$'
   and (meta->>'odometer')::int < (meta->>'serviceDueKm')::int,false);
exception when data_exception then return false;
end $$;
revoke all on function public.vehicle_eligible(jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.vehicle_eligible(jsonb,timestamptz) to service_role;
create or replace function reserve_rto(actor uuid, learner uuid, car uuid, a timestamptz, b timestamptz)
returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare bid uuid;
begin
 if not exists(select 1 from profiles where id=actor and role in ('staff','admin')) then raise exception 'DENIED'; end if;
 if a is null or b is null or a<=now() or b<=a or
    (a at time zone 'Asia/Kolkata')::time<time '06:00' or
    b>((a at time zone 'Asia/Kolkata')::date+time '20:00') at time zone 'Asia/Kolkata'
 then raise exception 'INVALID'; end if;
 lock table bookings in share row exclusive mode;
 if not exists(select 1 from vehicles where id=car and status='available' and vehicle_eligible(ops,a))
    or not exists(select 1 from bookings where student_id=learner and vehicle_id=car and status='completed' and kind in ('practical','extra'))
    or exists(select 1 from bookings where (student_id=learner or vehicle_id=car) and status='confirmed' and occupied_from<b and ends_at>a)
 then raise exception 'VEHICLE_UNAVAILABLE'; end if;
 insert into bookings(student_id,vehicle_id,starts_at,ends_at,kind)
 values(learner,car,a,b,'rto') returning id into bid;
 return bid;
end $$;
revoke all on function reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz) to service_role;

create or replace function firstgear_private.cover_leave() returns trigger
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare b record; replacement record; msg text;
begin
 lock table bookings in share row exclusive mode;
 for b in select x.*,s.profile_id,v.vehicle_type,v.status vehicle_status,v.ops vehicle_ops from bookings x
 join students s on s.id=x.student_id join vehicles v on v.id=x.vehicle_id
 where x.status='confirmed' and x.instructor_id=new.instructor_id
 and x.occupied_from<new.ends_at and x.ends_at>greatest(now(),new.starts_at)
 order by x.starts_at for update of x
 loop
   if b.occupied_from<=now() then
     msg:='Lesson already underway. Contact the school for assistance.';
   else
     select i.id,i.name into replacement from instructors i
     where i.id<>new.instructor_id and b.vehicle_type=any(i.qualifications)
       and b.vehicle_status='available' and vehicle_eligible(b.vehicle_ops,b.starts_at) and b.instructor_preference<>'specific'
       and (b.instructor_preference<>'woman' or i.ops->>'womanInstructor'='true')
       and exists(select from shifts where instructor_id=i.id and starts_at<=b.occupied_from and ends_at>=b.ends_at)
       and not exists(select from leaves where instructor_id=i.id and starts_at<b.ends_at and ends_at>b.occupied_from)
       and not exists(select from bookings where status='confirmed' and instructor_id=i.id and occupied_from<b.ends_at and ends_at>b.occupied_from)
     order by i.name,i.id limit 1;
     if found then
       update bookings set instructor_id=replacement.id where id=b.id;
       update notifications set message='Lesson '||to_char(b.starts_at at time zone 'Asia/Kolkata','DD Mon HH24:MI')||' IST with '||replacement.name where event_key='lesson:'||b.id;
       msg:='Replacement instructor confirmed: '||replacement.name||'.';
     else
       update bookings set status='cancelled' where id=b.id;
       update lesson_credits set state='available',booking_id=null where booking_id=b.id and state='reserved';
       delete from notifications where event_key='lesson:'||b.id;
       if b.kind='trial' then
         update enquiries set status='Contacted' where student_id=b.student_id and course_id=b.trial_course_id and status='Trial Scheduled' and converted_at is null;
       end if;
       msg:='No matching instructor. School cancelled without a credit charge. Please reschedule.';
     end if;
   end if;
   insert into notifications(recipient_id,event_key,due_at,message)
   select id,'cover:'||new.id||':'||b.id,now(),to_char(b.starts_at at time zone 'Asia/Kolkata','DD Mon HH24:MI')||' IST · '||msg
   from profiles where id=b.profile_id or role in ('admin','staff')
      or id=(select profile_id from instructors where id=(select instructor_id from bookings where id=b.id));
 end loop;
 return new;
end $$;
revoke all on function firstgear_private.cover_leave() from public,anon,authenticated;
create or replace function public.firstgear_notices() returns jsonb
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
select coalesce(jsonb_agg(n order by n.due_at desc,n.id),'[]'::jsonb)
from (
 select id,message,due_at from notifications
 where recipient_id=auth.uid() and due_at<=now()
   and (event_key not like 'll:%' or due_at>=date_trunc('day',now(),'Asia/Kolkata'))
 union all
 select w.id,'Opening at '||to_char(w.starts_at at time zone 'Asia/Kolkata','DD Mon HH24:MI')||' IST. Check the planner to book.',now()
 from lesson_waitlist w join enrollments e on e.id=w.enrollment_id join students s on s.id=e.student_id join courses c on c.id=e.course_id
 cross join lateral (select w.starts_at-pickup_buffer(s.id,c.vehicle_type) a,w.starts_at+e.duration_minutes*interval '1 minute' z) t
 where w.recipient_id=auth.uid() and s.profile_id=auth.uid() and e.status='active' and a>now()
 and exists(select from lesson_credits where enrollment_id=e.id and state='available')
 and exists(select from instructors i cross join vehicles v where v.status='available' and vehicle_eligible(v.ops,w.starts_at) and v.vehicle_type=c.vehicle_type
   and c.vehicle_type=any(i.qualifications) and (w.instructor_id is null or i.id=w.instructor_id)
   and (w.preference<>'woman' or i.ops->>'womanInstructor'='true')
   and exists(select from shifts where instructor_id=i.id and starts_at<=a and ends_at>=z)
   and not exists(select from leaves where instructor_id=i.id and starts_at<z and ends_at>a)
   and not exists(select from bookings where status='confirmed' and occupied_from<z and ends_at>a and (vehicle_id=v.id or instructor_id=i.id or student_id=s.id)))
 order by 3 desc,1 limit 20
) n
$$;

create or replace function public.firstgear_schedule(path text, payload jsonb, request_key_in text default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
 actor uuid := auth.uid();
 person profiles;
 staff boolean;
 e record;
 old_booking bookings;
 previous request_log;
 digest text := md5(jsonb_build_array(path,payload)::text);
 result jsonb;
 target uuid;
 lesson uuid;
 credit uuid;
 consumed boolean := false;
 day_ist date;
 selected_start timestamptz;
 selected_end timestamptz;
 teacher uuid;
 car uuid;
 slots jsonb;
 pref text:=coalesce(payload->>'preference','any');
 changing boolean := path not in ('schedule','availability');
begin
 select * into person from profiles where id=actor;
 if not found or person.role not in ('admin','staff','learner') then raise exception 'FORBIDDEN'; end if;
 staff := person.role in ('staff','admin');
 if path='schedule' then
  return jsonb_build_object('profile',to_jsonb(person),
  'watches',coalesce((select jsonb_agg(jsonb_build_object('enrollmentId',enrollment_id,'startsAt',starts_at,'preference',preference) order by starts_at)
    from lesson_waitlist where recipient_id=actor and starts_at>now()),'[]'),
  'enrollments',coalesce((select jsonb_agg(item order by item.name) from (
  select en.id,en.student_id,s.name,s.profile_id,c.name course,c.vehicle_type,en.duration_minutes,
   (select count(*) from lesson_credits where enrollment_id=en.id and state='available') credits
  from enrollments en join students s on s.id=en.student_id join courses c on c.id=en.course_id
  where en.status='active' and (staff or s.profile_id=actor)) item),'[]'),
  'lessons',coalesce((select jsonb_agg(item order by item.starts_at) from (
  select b.id,b.instructor_preference,b.instructor_id,b.enrollment_id,b.starts_at,b.ends_at,s.name,i.name instructor,v.registration
  from bookings b join students s on s.id=b.student_id join vehicles v on v.id=b.vehicle_id join instructors i on i.id=b.instructor_id
  where (staff or s.profile_id=actor) and b.status='confirmed' and b.ends_at>now()) item),'[]'));
 end if;
 if path is null or payload is null or (path not in ('availability','bookings','waitlist') and path !~ '^bookings/[0-9a-f-]{36}/(move|cancel)$') then raise exception 'INVALID'; end if;
 if changing then
  if coalesce(length(request_key_in),0) not between 1 and 128 then raise exception 'KEY_REQUIRED'; end if;
  lock table bookings in share row exclusive mode;
  select * into previous from request_log where actor_id=actor and request_key=request_key_in;
  if found then
   if previous.payload_hash<>digest then raise exception 'KEY_REUSED'; end if;
   return previous.response;
  end if;
 end if;
 if path like 'bookings/%' then
  select b.* into old_booking from bookings b join students s on s.id=b.student_id
  where b.id=split_part(path,'/',2)::uuid and b.status='confirmed' and (staff or s.profile_id=actor);
  if not found then raise exception 'NOT_ACTIVE'; end if;
  if old_booking.starts_at<=now() then raise exception 'STARTED'; end if;
  target:=old_booking.enrollment_id;
 else
  target:=(payload->>'enrollmentId')::uuid;
 end if;
 select en.student_id,en.duration_minutes,s.profile_id,c.vehicle_type into e from enrollments en
 join students s on s.id=en.student_id join courses c on c.id=en.course_id
 where en.id=target and en.status='active' and (staff or s.profile_id=actor);
 if not found then raise exception 'FORBIDDEN'; end if;
 if old_booking.id is not null and not (payload?'preference') then pref:=old_booking.instructor_preference; end if;
 if pref not in ('any','woman','specific') then raise exception 'INVALID'; end if;
 if path='waitlist' then
   if person.role<>'learner' or e.profile_id is distinct from actor then raise exception 'FORBIDDEN'; end if;
   selected_start:=(payload->>'startsAt')::timestamptz;
   if selected_start is null or not isfinite(selected_start) then raise exception 'INVALID'; end if;
   if payload->>'remove'='true' then
     delete from lesson_waitlist where enrollment_id=target and starts_at=selected_start and recipient_id=actor;
   else
     day_ist:=(selected_start at time zone 'Asia/Kolkata')::date;
     if selected_start-pickup_buffer(e.student_id,e.vehicle_type)<=now()
       or selected_start-pickup_buffer(e.student_id,e.vehicle_type)<((day_ist+time '06:00') at time zone 'Asia/Kolkata')
       or selected_start+e.duration_minutes*interval '1 minute'>((day_ist+time '20:00') at time zone 'Asia/Kolkata')
       or mod(extract(epoch from selected_start),900)<>0 or ((select count(*) from lesson_waitlist where recipient_id=actor and starts_at>now())>=10
           and not exists(select from lesson_waitlist where enrollment_id=target and starts_at=selected_start and recipient_id=actor))
       then raise exception 'INVALID'; end if;
     teacher:=case when pref='specific' then (payload->>'instructorId')::uuid end;
     if pref='specific' and not exists(select from instructors where id=teacher and e.vehicle_type=any(qualifications)) then raise exception 'INVALID'; end if;
     insert into lesson_waitlist(enrollment_id,recipient_id,starts_at,preference,instructor_id)
     values(target,actor,selected_start,pref,teacher)
     on conflict(enrollment_id,starts_at) do update set preference=excluded.preference,instructor_id=excluded.instructor_id,recipient_id=excluded.recipient_id;
   end if;
   result:=jsonb_build_object('watching',payload->>'remove' is distinct from 'true');
   insert into request_log values(actor,request_key_in,digest,result);
   return result;
 end if;
 if old_booking.id is not null then
  consumed:=old_booking.starts_at<now()+interval '3 hours';
  update bookings set status='cancelled' where id=old_booking.id;
  update lesson_credits set state=case when consumed then 'consumed' else 'available' end,
   booking_id=case when consumed then booking_id else null end where booking_id=old_booking.id;
  delete from notifications where event_key='lesson:'||old_booking.id;
 end if;
 if split_part(path,'/',3)='cancel' then
  result:=jsonb_build_object('status','cancelled','creditConsumed',consumed);
 else
  if changing then
   if coalesce(payload->>'kind','practical')<>'practical' then raise exception 'INVALID'; end if;
   selected_start:=(payload->>'startsAt')::timestamptz;
   teacher:=(payload->>'instructorId')::uuid;
   car:=(payload->>'vehicleId')::uuid;
   day_ist:=(selected_start at time zone 'Asia/Kolkata')::date;
  else
   day_ist:=(payload->>'date')::date;
  end if;
  if day_ist is null or not isfinite(day_ist) then raise exception 'INVALID'; end if;
  with times as (select x at time zone 'Asia/Kolkata' a,
    (x at time zone 'Asia/Kolkata')+e.duration_minutes*interval '1 minute' b
    from generate_series(day_ist+time '06:00',day_ist+time '20:00',interval '15 minutes') g(x))
  select jsonb_agg(jsonb_build_object('startsAt',a,'endsAt',b,'instructorId',i.id,'vehicleId',v.id,
    'womanInstructor',coalesce(i.ops->>'womanInstructor'='true',false),'instructor',i.name,'vehicle',v.registration) order by a,i.name,v.registration)
  into slots from times cross join instructors i cross join vehicles v
  cross join (select pickup_buffer(e.student_id,e.vehicle_type) as travel) pickup
 where a-travel>now() and ((a at time zone 'Asia/Kolkata')::time - time '06:00')>=travel and b<=((day_ist+time '20:00') at time zone 'Asia/Kolkata')
  and (pref<>'woman' or i.ops->>'womanInstructor'='true')
  and (not changing or pref<>'specific' or old_booking.id is null or payload?'preference' or i.id=old_booking.instructor_id)
  and (not changing or (a=selected_start and i.id=teacher and v.id=car))
  and v.status='available' and vehicle_eligible(v.ops,a) and v.vehicle_type=e.vehicle_type and e.vehicle_type=any(i.qualifications)
  and exists(select 1 from shifts where instructor_id=i.id and starts_at<=a-travel and ends_at>=b)
  and not exists(select 1 from leaves where instructor_id=i.id and starts_at<b and ends_at>a-travel)
  and not exists(select 1 from bookings where status='confirmed' and occupied_from<b and ends_at>a-travel
    and (vehicle_id=v.id or instructor_id=i.id or student_id=e.student_id));
  if not changing then return jsonb_build_object('slots',coalesce(slots,'[]')); end if;
  if slots is null then raise exception 'SLOT_CONFLICT'; end if;
  selected_end:=(slots->0->>'endsAt')::timestamptz;
  select id into credit from lesson_credits where enrollment_id=target and state='available' limit 1 for update;
  if not found then raise exception 'NO_CREDITS'; end if;
  insert into bookings(enrollment_id,student_id,instructor_id,vehicle_id,starts_at,ends_at,instructor_preference)
   values(target,e.student_id,teacher,car,selected_start,selected_end,pref) returning id into lesson;
  delete from lesson_waitlist where enrollment_id=target and starts_at=selected_start;
  update lesson_credits set state='reserved',booking_id=lesson where id=credit;
  if e.profile_id is not null then
   insert into notifications(recipient_id,event_key,due_at,message)
   values(e.profile_id,'lesson:'||lesson,selected_start-interval '24 hours','Lesson '||to_char(selected_start at time zone 'Asia/Kolkata','DD Mon HH24:MI')||' IST with '||(slots->0->>'instructor'));
  end if;
  result:=jsonb_build_object('status','confirmed','bookingId',lesson,'startsAt',selected_start,'endsAt',selected_end);
 end if;
 result:=result||jsonb_build_object('availableCredits',(select count(*) from lesson_credits where enrollment_id=target and state='available'));
 insert into request_log values(actor,request_key_in,digest,result);
 return result;
end $$;
revoke all on function public.firstgear_schedule(text,jsonb,text) from public,anon;
grant execute on function public.firstgear_schedule(text,jsonb,text) to authenticated;
notify pgrst,'reload schema';
