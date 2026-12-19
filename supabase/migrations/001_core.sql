create table profiles(id uuid primary key, display_name text not null, role text not null check(role in ('admin','staff','learner','guardian','instructor')));
-- Shared learner tables from Athul's proposal at 9c068ef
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
