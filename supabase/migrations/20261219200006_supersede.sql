create function firstgear_private.clear_vehicle_notice() returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 delete from notifications where event_key like 'vehicle:%:'||new.id::text and sent_at is null;
 return new;
end $$;
revoke all on function firstgear_private.clear_vehicle_notice() from public;
create trigger clear_vehicle_notice after update of status,vehicle_id on bookings for each row
when (new.status is distinct from old.status or new.vehicle_id is distinct from old.vehicle_id)
execute function firstgear_private.clear_vehicle_notice();
