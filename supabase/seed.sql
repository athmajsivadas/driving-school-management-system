insert into profiles values('00000000-0000-4000-8000-000000000001','Athmaj','admin');
insert into instructors(name,qualifications) values
 ('Priya Nair','{car,scooter}'),('Kabir Shah','{car}'),('Neha Rao','{scooter}'),
 ('Asha Demo','{car}'),('Dev Demo','{car}'),('Mira Demo','{car}'),('Nila Demo','{car}'),
 ('Rohan Demo','{car,scooter}'),('Tara Demo','{car,scooter}'),('Jaya Demo','{scooter}');
insert into vehicles(registration,vehicle_type)
select 'Car '||lpad(n::text,2,'0'),'car' from generate_series(1,12) n
union all
select 'Scooter '||lpad(n::text,2,'0'),'scooter' from generate_series(1,6) n;
insert into shifts(instructor_id,starts_at,ends_at)
select id, (d+time '06:00') at time zone 'Asia/Kolkata',(d+time '20:00') at time zone 'Asia/Kolkata'
from instructors cross join (select (now() at time zone 'Asia/Kolkata')::date+i d from generate_series(0,30)i) dates;
insert into students(name,phone,has_ll,has_dl,status) values ('Arjun Kumar','0000000001',true,false,'active'),('Meera Roy','0000000002',true,false,'active'),('Ravi Das','0000000003',true,false,'active');
insert into enquiries(student_id,course_id,source,vehicle,status) select s.id,c.id,'phone',c.vehicle_type,'converted' from students s join courses c on c.name=case when s.phone='0000000003' then 'Two-Wheeler' else 'Car Learner' end;
insert into enrollments(student_id,enquiry_id,course_id,price_paise,duration_minutes,practical_count,simulator_count,terms)
select e.student_id,e.id,c.id,c.price_paise,c.duration_minutes,c.practical_count,c.simulator_count,'{}' from enquiries e join courses c on c.id=e.course_id;
insert into lesson_credits(enrollment_id) select id from enrollments cross join lateral generate_series(1,practical_count);
