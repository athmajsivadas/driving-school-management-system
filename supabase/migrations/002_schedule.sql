create table instructors(id uuid primary key default gen_random_uuid(), profile_id uuid unique references profiles, name text not null, qualifications text[] not null);
create table vehicles(id uuid primary key default gen_random_uuid(), registration text unique not null, vehicle_type text not null, status text not null default 'available');
create table shifts(id uuid primary key default gen_random_uuid(), instructor_id uuid not null references instructors, starts_at timestamptz not null, ends_at timestamptz not null);
create table leaves(like shifts including all);
alter table leaves add foreign key(instructor_id) references instructors;
create table bookings(
 id uuid primary key default gen_random_uuid(), enrollment_id uuid not null references enrollments,
 student_id uuid not null references students, instructor_id uuid not null references instructors, vehicle_id uuid not null references vehicles,
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 kind text default 'practical', status text not null default 'confirmed', actual_minutes int);
create index booking_time on bookings(starts_at,ends_at);
create table lesson_credits(id uuid primary key default gen_random_uuid(), enrollment_id uuid not null references enrollments, booking_id uuid unique references bookings, state text not null default 'available' check(state in ('available','reserved','consumed')), source text default 'course');
create table notifications(id uuid primary key default gen_random_uuid(),recipient_id uuid references profiles, event_key text not null, due_at timestamptz not null, message text not null,sent_at timestamptz, unique(recipient_id,event_key));
create table request_log(actor_id uuid references profiles,request_key text,payload_hash text not null,response jsonb not null,primary key(actor_id,request_key));
do $$ declare t text; begin
foreach t in array array['profiles','students','guardian_links','courses','enquiries','enrollments','instructors','vehicles','shifts','leaves','bookings','lesson_credits','notifications','request_log'] loop
execute format('alter table %I enable row level security',t);
end loop; end $$;
