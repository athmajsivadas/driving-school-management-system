create table firstgear_private.papers(
 id uuid primary key default gen_random_uuid(),vehicle uuid not null references vehicles,kind text not null check(kind in ('RC','Insurance','Pollution','Fitness')),
 expires date not null,content bytea not null check(octet_length(content) between 1 and 4194304),
 media text not null,uploaded_by uuid not null references profiles,verified_by uuid references profiles,archived boolean not null default false);
create unique index verified_paper on firstgear_private.papers(vehicle,kind) where verified_by is not null and not archived;
create function firstgear_private.paper_limit() returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 new.ops:=(new.ops-'paperLimit')||jsonb_strip_nulls(jsonb_build_object('paperLimit',(select min(expires) from firstgear_private.papers where vehicle=new.id and verified_by is not null and not archived)));
 return new;
end $$;
revoke all on function firstgear_private.paper_limit() from public,anon,authenticated;
create trigger paper_limit before update of ops on vehicles for each row execute function firstgear_private.paper_limit();
create or replace function public.vehicle_eligible(category text,meta jsonb,at_time timestamptz)
returns boolean language sql stable set search_path=pg_catalog,public as $$
 select coalesce((category='scooter' or (category='car' and meta->'dualControl'='true'::jsonb)) and public.vehicle_eligible(meta,at_time)
 and (not(meta?'paperLimit') or (meta->>'paperLimit')::date >= (at_time at time zone 'Asia/Kolkata')::date),false)
$$;
do $upgrade$ declare ddl text:=pg_get_functiondef('public.firstgear_schedule(text,jsonb,text)'::regprocedure); begin
 if strpos(ddl,$old$if old_booking.starts_at<=now()$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$if old_booking.starts_at<=now()$old$,$new$if old_booking.room_id is not null then raise exception 'NOT_ACTIVE'; end if; if old_booking.starts_at<=now()$new$);
 execute ddl; end $upgrade$;
