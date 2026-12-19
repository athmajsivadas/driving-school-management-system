-- Capacity is entered by an administrator for a specific vehicle and local day.
create table vehicle_capacity (
  vehicle_id uuid not null references vehicles,
  service_day date not null,
  available_minutes integer not null check (available_minutes between 0 and 840),
  recorded_by uuid not null references profiles,
  updated_at timestamptz not null default now(),
  primary key (vehicle_id,service_day)
);
alter table vehicle_capacity enable row level security;
alter table vehicle_usage add column booking_id uuid references bookings;
create index vehicle_usage_window on vehicle_usage(vehicle_id,starts_at,ends_at);
create index bookings_student_history on bookings(student_id,ends_at desc) where status='completed';
