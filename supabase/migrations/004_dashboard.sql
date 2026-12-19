create function public.firstgear_dashboard() returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 actor uuid:=auth.uid();
 person profiles;
 lessons jsonb:='[]';
 learners jsonb:='[]';
 metrics jsonb:='{}';
begin
 select * into person from profiles where id=actor;
 if not found then raise exception 'FORBIDDEN'; end if;
 if person.role in ('admin','staff') then
   metrics:=jsonb_build_object('Active enrollments',(select count(*) from enrollments where status='active'),
    'Instructors',(select count(*) from instructors),'Vehicles in service',(select count(*) from vehicles where status='available'));
 end if;
 if person.role in ('learner','guardian') then
   select coalesce(jsonb_agg(row_to_json(progress)),'[]') into learners from (
    select s.name,c.name course,e.practical_count as total,
      (select count(*) from bookings b where b.enrollment_id=e.id and b.status='completed' and b.kind='practical') completed,
      case when person.role='learner' then (select count(*) from lesson_credits where enrollment_id=e.id and state='available') end credits
    from students s join enrollments e on e.student_id=s.id join courses c on c.id=e.course_id
    where (person.role='learner' and s.profile_id=actor) or
          (person.role='guardian' and exists(select 1 from guardian_links g where g.guardian_id=actor and g.student_id=s.id))
    order by s.name) progress;
 end if;
 if person.role<>'guardian' then
  select coalesce(jsonb_agg(row_to_json(upcoming)),'[]') into lessons from (
   select b.starts_at,b.ends_at,s.name,i.name instructor,v.registration
   from bookings b join students s on b.student_id=s.id join instructors i on i.id=b.instructor_id join vehicles v on v.id=b.vehicle_id
   where b.status='confirmed' and b.ends_at>now() and (person.role in ('staff','admin')
    or (person.role='learner' and s.profile_id=actor)
    or (person.role='instructor' and i.profile_id=actor)) order by b.starts_at) upcoming;
 end if;
 return jsonb_build_object('profile',to_jsonb(person),'lessons',lessons,'learners',learners,'metrics',metrics);
end $$;
revoke all on function public.firstgear_dashboard() from public,anon;
grant execute on function public.firstgear_dashboard() to authenticated;
notify pgrst,'reload schema';
