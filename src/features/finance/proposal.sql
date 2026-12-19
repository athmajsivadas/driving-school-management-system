-- Review with Athmaj after 001_core and 002_schedule. No client grants.
alter table instructors add column ops jsonb not null default '{}', add column hourly_rate_paise integer check(hourly_rate_paise>=0);
alter table vehicles add column ops jsonb not null default '{}';
create table leave_requests(id uuid primary key default gen_random_uuid(), instructor_id uuid not null references instructors, starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),kind text not null,status text not null);
create table breakdowns(id uuid primary key default gen_random_uuid(),vehicle_id uuid not null references vehicles,reported_by uuid not null references profiles,reported_at timestamptz not null default now(),details jsonb not null,outcome jsonb,resolved_at timestamptz,repair_notes text);
create unique index one_open_incident on breakdowns(vehicle_id) where resolved_at is null;
create table invoices(id uuid primary key default gen_random_uuid(),enrollment_id uuid not null unique references enrollments,invoice_number bigint generated always as identity unique,issued_at timestamptz not null default now(),items jsonb not null);
create table payments(id uuid primary key default gen_random_uuid(),invoice_id uuid not null references invoices,received_at timestamptz not null default now(),amount_paise int not null check(amount_paise>0),method text not null check(method in ('cash','upi','card')),received_by uuid not null references profiles);
create table vehicle_usage(id uuid primary key default gen_random_uuid(),vehicle_id uuid not null references vehicles,actual_driver_id uuid not null references profiles,instructor_id uuid references instructors,student_id uuid references students,starts_at timestamptz not null,ends_at timestamptz not null check(ends_at>starts_at));
create table fleet_events(id uuid primary key default gen_random_uuid(),vehicle_id uuid not null references vehicles,category text not null,incurred_on date not null,amount_paise int not null check(amount_paise>0),details jsonb not null);
create table payroll(booking_id uuid primary key references bookings,instructor_id uuid not null references instructors,actual_minutes int not null check(actual_minutes>0),rate_paise int not null check(rate_paise>=0),paid_at timestamptz);
alter table leave_requests enable row level security;
alter table breakdowns enable row level security;
alter table invoices enable row level security;
alter table payments enable row level security;
alter table vehicle_usage enable row level security;
alter table fleet_events enable row level security;
alter table payroll enable row level security;
