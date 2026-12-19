-- Private school practice content. Thresholds are internal recommendations.
create table questions(id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), prompt text unique, choices jsonb not null, correct_choice int not null, topic text not null);
create table test_attempts(id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), student_id uuid not null references students(id), total int not null, score int, submitted_at timestamptz, deadline timestamptz not null, items jsonb not null, threshold int not null);
create unique index one_open_quiz on test_attempts(student_id) where submitted_at is null;
create table test_answers(id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), attempt_id uuid references test_attempts(id),question_id uuid references questions(id),choice int,unique(attempt_id,question_id));
alter table questions enable row level security;
alter table test_attempts enable row level security;
alter table test_answers enable row level security;
insert into questions(prompt,choices,correct_choice,topic) values
('Which sign shape is associated with STOP?','["Octagon","Circle","Diamond"]',0,'Road signs'),
('A red disc with a white horizontal bar means?','["Rest area","No entry","Turn left"]',1,'Road signs'),
('A blue circular arrow pointing left indicates?','["No left turn","Parking","Proceed left"]',2,'Road signs'),
('A triangle showing children warns of?','["Fuel station","Children crossing","End of road"]',1,'Road signs'),
('A crossed out horn means?','["Sound horn","Music allowed","No honking"]',2,'Road signs'),
('A red circle around 40 indicates?','["Maximum speed 40","Distance to town","Minimum age"]',0,'Road signs'),
('A sign showing falling rocks warns about?','["Loose seat belts","Steep ascent only","Debris on road"]',2,'Road signs'),
('A blue P sign indicates?','["Parking","Pedestrian crossing","Police checkpoint"]',0,'Road signs'),
('An inverted give way triangle asks you to?','["Accelerate","Yield to priority traffic","Stop indefinitely"]',1,'Road signs'),
('A curved U arrow crossed out means?','["No U-turn","Roundabout","Compulsory U-turn"]',0,'Road signs'),
('A warning sign with a worker digging indicates?','["Farming area","Road works","Parking ahead"]',1,'Road signs'),
('A warning sign showing a hump indicates?','["Tunnel","Hospital","Speed hump"]',2,'Road signs'),
('A triangle with a winding arrow warns of?','["Straight motorway","Successive bends","Bus stop"]',1,'Road signs'),
('A crossed out right turn arrow indicates?','["Right turn required","Keep right","Right turn prohibited"]',2,'Road signs'),
('A warning sign showing a car with skid marks indicates?','["Slippery surface","Parking bay","Car wash"]',0,'Road signs'),
('Before changing lanes what should you check?','["Radio volume","Fuel receipt","Mirrors and blind spot"]',2,'Traffic awareness'),
('Rain reduces visibility. What helps?','["Slow down and increase the gap","Follow closely","Accelerate"]',0,'Traffic awareness'),
('How should you approach a blind bend?','["Overtake quickly","Reduce speed before entering","Coast in neutral"]',1,'Traffic awareness'),
('Someone steps onto a crossing. What do you do?','["Stop safely and let them cross","Swerve around them","Race through"]',0,'Traffic awareness'),
('When should you adjust the seat?','["During a turn","Before setting off","While reversing"]',1,'Traffic awareness'),
('Why avoid following too closely?','["It saves tyres","It dims headlights","You need stopping space"]',2,'Traffic awareness'),
('You miss your turn. What next?','["Reverse into traffic","Find a safe alternative route","Stop in the junction"]',1,'Traffic awareness'),
('How should you respond to fatigue?','["Drive faster","Read messages","Pull over safely to rest"]',2,'Traffic awareness'),
('What helps when reversing near children?','["Stop if you lose sight of them","Rely only on sound","Reverse faster"]',0,'Traffic awareness'),
('Before opening a roadside door check for?','["Dashboard clock","Tyre pressure","Passing cyclists and traffic"]',2,'Traffic awareness'),
('Where should you use a handheld phone?','["Safely parked off the road","In a moving queue","On a bend"]',0,'Traffic awareness'),
('A parked bus hides the pavement. Expect?','["An empty road","People emerging","Guaranteed priority"]',1,'Traffic awareness'),
('An emergency vehicle approaches behind you. What helps?','["Make space safely","Block its route","Follow it closely"]',0,'Traffic awareness'),
('What should you do before moving off?','["Disable mirrors","Secure seat belts and check surroundings","Release brakes immediately"]',1,'Traffic awareness'),
('What is a blind spot?','["A dashboard light","A parking ticket","An area hidden from mirror view"]',2,'Traffic awareness');
create function school_exam(sid uuid,op text,body jsonb) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare a test_attempts; response jsonb; target int:=coalesce(nullif(current_setting('school.readiness',true),'')::int,80);
begin
 perform 1 from students where id=sid for update;
 if not found then raise exception 'MISSING'; end if;
 if op='attempts' then
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'score',score,'total',total,'submittedAt',submitted_at,'threshold',threshold,'ready',score*100>=total*threshold) order by submitted_at desc),'[]') from test_attempts where student_id=sid and submitted_at is not null);
 elsif op='review' then
 select * into a from test_attempts where student_id=sid and id=(body->>'id')::uuid and submitted_at is not null;
 if not found then raise exception 'MISSING'; end if;
 select jsonb_agg(x||jsonb_build_object('choice',t.choice)) into response from jsonb_array_elements(a.items) x join test_answers t on t.question_id=(x->>'id')::uuid where t.attempt_id=a.id;
 return jsonb_build_object('score',a.score,'total',a.total,'ready',100*a.score>=a.total*a.threshold,'threshold',a.threshold,'review',response);
 elsif op='start' then
 select * into a from test_attempts where student_id=sid and submitted_at is null;
 if not found then
 insert into test_attempts(student_id,total,deadline,items,threshold)
 select sid,count(*),now()+interval '10 minutes',jsonb_agg(to_jsonb(q)),target from (select id,prompt,choices,topic,correct_choice from questions where body->>'topic' is null or topic=body->>'topic' order by random() limit 10) q returning * into a;
 end if;
 return jsonb_build_object('id',a.id,'deadline',a.deadline,'items',(select jsonb_agg(x-'correct_choice') from jsonb_array_elements(a.items) x));
 elsif op='submit' then
 select * into a from test_attempts where student_id=sid and id=(body->>'id')::uuid and submitted_at is null for update;
 if not found then raise exception 'CONFLICT'; end if;
 insert into test_answers(attempt_id,question_id,choice)
 select a.id,(x->>'id')::uuid,case when now()<=a.deadline then (body->'answers'->>(x->>'id'))::int end from jsonb_array_elements(a.items) x;
 select jsonb_agg(x||jsonb_build_object('choice',t.choice)) into response from jsonb_array_elements(a.items) x join test_answers t on t.question_id=(x->>'id')::uuid where t.attempt_id=a.id;
 update test_attempts set submitted_at=now(),score=(select count(*) from jsonb_array_elements(response) x where x->>'choice'=x->>'correct_choice') where id=a.id returning * into a;
 return jsonb_build_object('score',a.score,'total',a.total,'ready',100*a.score>=a.total*a.threshold,'threshold',a.threshold,'review',response);
 end if;
 raise exception 'INVALID';
end $$;
revoke all on function school_exam(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function school_exam(uuid,text,jsonb) to service_role;
