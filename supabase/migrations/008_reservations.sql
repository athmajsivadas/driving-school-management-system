alter table bookings alter column enrollment_id drop not null,
 alter column instructor_id drop not null,
 add column trial_course_id uuid references courses,
 add constraint required_resources check (
   (kind='rto' and instructor_id is null and enrollment_id is null)
   or (kind='trial' and trial_course_id is not null and instructor_id is not null and enrollment_id is null)
   or (kind not in ('rto','trial') and instructor_id is not null and enrollment_id is not null)
 );
create unique index active_trial on bookings(student_id,trial_course_id) where kind='trial' and status='confirmed';

create function reserve_rto(actor uuid, learner uuid, car uuid, a timestamptz, b timestamptz)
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
    or exists(select 1 from bookings where (student_id=learner or vehicle_id=car) and status='confirmed' and starts_at<b and ends_at>a)
 then raise exception 'VEHICLE_UNAVAILABLE'; end if;
 insert into bookings(student_id,vehicle_id,starts_at,ends_at,kind)
 values(learner,car,a,b,'rto') returning id into bid;
 return bid;
end $$;
revoke all on function reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz) to service_role;
