create table firstgear_private.business(singleton boolean primary key default true check(singleton),identity_data jsonb not null);
insert into firstgear_private.business(identity_data) values('{"name":"FirstGear","address":"Pune","state":"MH","warn":"yes"}');
alter table invoices add column seller jsonb;
update invoices set seller=(select identity_data from firstgear_private.business);
create function firstgear_private.snapshot_identity() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 select identity_data into new.seller from firstgear_private.business;
 return new;
end $$;
revoke all on function firstgear_private.snapshot_identity() from public,anon,authenticated;
create trigger snapshot_identity before insert on invoices for each row execute function firstgear_private.snapshot_identity();
