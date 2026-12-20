create table firstgear_private.interruptions(
 booking_id uuid primary key references bookings,
 incident_id uuid not null references breakdowns,
 actor uuid not null references profiles,
 decision text not null check(decision in ('close','replace','reschedule')),
 taught int not null check(taught>=0),
 continuation uuid unique references bookings,
 created_at timestamptz not null default now()
);
alter table firstgear_private.interruptions enable row level security;
revoke all on firstgear_private.interruptions from public,anon,authenticated;
