create table firstgear_private.rooms(id uuid primary key default gen_random_uuid(), name text unique not null,kind text not null check(kind in ('theory','simulator')));
alter table bookings alter column vehicle_id drop not null,add column room_id uuid references firstgear_private.rooms,
 add constraint session_resource check(case when kind in ('theory','simulator') then room_id is not null and vehicle_id is null else room_id is null and vehicle_id is not null end);
create index on bookings(room_id,starts_at) where room_id is not null;
