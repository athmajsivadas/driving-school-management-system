-- Existing reservations keep their original start. Capture travel on new bookings.
create function pickup_buffer(learner uuid, category text) returns interval
language sql stable set search_path=pg_catalog,public,pg_temp as $$
 select case when category='car' and exists(
   select 1 from students where id=learner and nullif(trim(pickup_location),'') is not null
 ) then make_interval(mins=>greatest(0,least(120,coalesce(nullif(current_setting('school.pickup_minutes',true),'')::int,15))))
 else interval '0' end
$$;
revoke all on function pickup_buffer(uuid,text) from public,anon,authenticated;
grant execute on function pickup_buffer(uuid,text) to service_role;
alter table bookings add column occupied_from timestamptz;
update bookings set occupied_from=starts_at;
alter table bookings alter column occupied_from set not null;
create function capture_pickup() returns trigger language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
 new.occupied_from:=new.starts_at;
 if new.kind in ('practical','trial','extra') then
   new.occupied_from:=new.starts_at-pickup_buffer(new.student_id,(select vehicle_type from vehicles where id=new.vehicle_id));
 end if;
 return new;
end $$;
create trigger pickup_start before insert or update of starts_at,student_id on bookings
for each row execute function capture_pickup();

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
 if not exists(select 1 from vehicles where id=car and status='available')
    or not exists(select 1 from bookings where student_id=learner and vehicle_id=car and status='completed' and kind in ('practical','extra'))
    or exists(select 1 from bookings where (student_id=learner or vehicle_id=car) and status='confirmed' and occupied_from<b and ends_at>a)
 then raise exception 'VEHICLE_UNAVAILABLE'; end if;
 insert into bookings(student_id,vehicle_id,starts_at,ends_at,kind)
 values(learner,car,a,b,'rto') returning id into bid;
 return bid;
end $$;
revoke all on function reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz) to service_role;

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
 changing boolean := path not in ('schedule','availability');
begin
 select * into person from profiles where id=actor;
 if not found or person.role not in ('admin','staff','learner') then raise exception 'FORBIDDEN'; end if;
 staff := person.role in ('staff','admin');
 if path='schedule' then
  return jsonb_build_object('profile',to_jsonb(person),
  'enrollments',coalesce((select jsonb_agg(item order by item.name) from (
  select en.id,en.student_id,s.name,s.profile_id,c.name course,c.vehicle_type,en.duration_minutes,
   (select count(*) from lesson_credits where enrollment_id=en.id and state='available') credits
  from enrollments en join students s on s.id=en.student_id join courses c on c.id=en.course_id
  where en.status='active' and (staff or s.profile_id=actor)) item),'[]'),
  'lessons',coalesce((select jsonb_agg(item order by item.starts_at) from (
  select b.id,b.enrollment_id,b.starts_at,b.ends_at,s.name,i.name instructor,v.registration
  from bookings b join students s on s.id=b.student_id join vehicles v on v.id=b.vehicle_id join instructors i on i.id=b.instructor_id
  where (staff or s.profile_id=actor) and b.status='confirmed' and b.ends_at>now()) item),'[]'));
 end if;
 if path is null or payload is null or (path not in ('availability','bookings') and path !~ '^bookings/[0-9a-f-]{36}/(move|cancel)$') then raise exception 'INVALID'; end if;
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
    'instructor',i.name,'vehicle',v.registration) order by a,i.name,v.registration)
  into slots from times cross join instructors i cross join vehicles v
  cross join (select pickup_buffer(e.student_id,e.vehicle_type) as travel) pickup
 where a-travel>now() and ((a at time zone 'Asia/Kolkata')::time - time '06:00')>=travel and b<=((day_ist+time '20:00') at time zone 'Asia/Kolkata')
  and (not changing or (a=selected_start and i.id=teacher and v.id=car))
  and v.status='available' and v.vehicle_type=e.vehicle_type and e.vehicle_type=any(i.qualifications)
  and exists(select 1 from shifts where instructor_id=i.id and starts_at<=a-travel and ends_at>=b)
  and not exists(select 1 from leaves where instructor_id=i.id and starts_at<b and ends_at>a-travel)
  and not exists(select 1 from bookings where status='confirmed' and occupied_from<b and ends_at>a-travel
    and (vehicle_id=v.id or instructor_id=i.id or student_id=e.student_id));
  if not changing then return jsonb_build_object('slots',coalesce(slots,'[]')); end if;
  if slots is null then raise exception 'SLOT_CONFLICT'; end if;
  selected_end:=(slots->0->>'endsAt')::timestamptz;
  select id into credit from lesson_credits where enrollment_id=target and state='available' limit 1 for update;
  if not found then raise exception 'NO_CREDITS'; end if;
  insert into bookings(enrollment_id,student_id,instructor_id,vehicle_id,starts_at,ends_at)
   values(target,e.student_id,teacher,car,selected_start,selected_end) returning id into lesson;
  update lesson_credits set state='reserved',booking_id=lesson where id=credit;
  if e.profile_id is not null then
   insert into notifications(recipient_id,event_key,due_at,message)
   values(e.profile_id,'lesson:'||lesson,selected_start-interval '24 hours','Upcoming lesson with '||(slots->0->>'instructor'));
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
