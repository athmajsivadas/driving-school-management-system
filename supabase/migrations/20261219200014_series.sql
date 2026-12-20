create table firstgear_private.series(fy int primary key,last_number int not null);
alter table invoices add column series_number text unique,add column destination text;
-- AFTER INSERT avoids allocating a number for ON CONFLICT retries.
create function firstgear_private.number_bill() returns trigger language plpgsql set search_path=pg_catalog,public as $$
declare
 fy_start int:=extract(year from (new.issued_at at time zone 'Asia/Kolkata')-interval '3 months');
 seq int; enriched jsonb; local_sale boolean:=coalesce(new.destination,new.seller->>'state')=new.seller->>'state';
begin
 insert into firstgear_private.series as s values(fy_start,1) on conflict(fy) do update set last_number=s.last_number+1 returning last_number into seq;
 select jsonb_agg(line||jsonb_build_object('code',case when line->>'kind'='government' then 'pass-through' else coalesce(line->>'code',new.seller->>'sac') end,
 'cgst',case when local_sale then (tax+1)/2 else 0 end,'sgst',case when local_sale then tax/2 else 0 end,'igst',case when local_sale then 0 else tax end) order by n)
 into enriched from jsonb_array_elements(new.items) with ordinality a(line,n) cross join lateral(select (line->>'taxPaise')::bigint tax) b;
 update invoices set series_number='FG/'||fy_start||'/'||seq,items=coalesce(enriched,'[]') where id=new.id;
 return new;
end $$;
revoke all on function firstgear_private.number_bill() from public,anon,authenticated;
create trigger number_bill after insert on invoices for each row execute function firstgear_private.number_bill();
