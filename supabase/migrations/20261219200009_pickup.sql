alter table public.students add column pickup_minutes integer check(pickup_minutes between 0 and 120);
-- Existing reservations keep their original start. Capture travel on new bookings.
create or replace function pickup_buffer(learner uuid, category text) returns interval
language sql stable set search_path=pg_catalog,public,pg_temp as $$
 select case when category='car' and exists(
   select 1 from students where id=learner and nullif(trim(pickup_location),'') is not null
 ) then make_interval(mins=>greatest(0,least(120,coalesce((select pickup_minutes from students where id=learner),nullif(current_setting('school.pickup_minutes',true),'')::int,15))))
 else interval '0' end
$$;
do $upgrade$ declare ddl text:=pg_get_functiondef('public.school_action(uuid,text,jsonb,text)'::regprocedure); begin
 if strpos(ddl,$old$update students set date_of_birth=$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$update students set date_of_birth=$old$,$new$update students set pickup_minutes=case when contact?'pickupMinutes' then nullif(contact->>'pickupMinutes','')::int else pickup_minutes end,date_of_birth=$new$);
 execute ddl; end $upgrade$;
