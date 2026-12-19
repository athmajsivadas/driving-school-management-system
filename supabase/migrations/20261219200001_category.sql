create function public.vehicle_eligible(category text,meta jsonb,at_time timestamptz)
returns boolean language sql stable set search_path=pg_catalog,public as $$
 select coalesce((category='scooter' or (category='car' and meta->'dualControl'='true'::jsonb)) and public.vehicle_eligible(meta,at_time),false)
$$;
revoke all on function public.vehicle_eligible(text,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.vehicle_eligible(text,jsonb,timestamptz) to service_role;
do $upgrade$ declare ddl text:=pg_get_functiondef('reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz)'::regprocedure); begin
 if strpos(ddl,$old$vehicle_eligible(ops,a)$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$vehicle_eligible(ops,a)$old$,$new$vehicle_eligible(vehicle_type,ops,a)$new$);
 execute ddl; end $upgrade$;
do $upgrade$ declare ddl text:=pg_get_functiondef('firstgear_private.cover_leave()'::regprocedure); begin
 if strpos(ddl,$old$vehicle_eligible(b.vehicle_ops,b.starts_at)$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$vehicle_eligible(b.vehicle_ops,b.starts_at)$old$,$new$vehicle_eligible(b.vehicle_type,b.vehicle_ops,b.starts_at)$new$);
 execute ddl; end $upgrade$;
do $upgrade$ declare ddl text:=pg_get_functiondef('firstgear_notices()'::regprocedure); begin
 if strpos(ddl,$old$vehicle_eligible(v.ops,w.starts_at)$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$vehicle_eligible(v.ops,w.starts_at)$old$,$new$vehicle_eligible(v.vehicle_type,v.ops,w.starts_at)$new$);
 execute ddl; end $upgrade$;
do $upgrade$ declare ddl text:=pg_get_functiondef('firstgear_schedule(text,jsonb,text)'::regprocedure); begin
 if strpos(ddl,$old$vehicle_eligible(v.ops,a)$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$vehicle_eligible(v.ops,a)$old$,$new$vehicle_eligible(v.vehicle_type,v.ops,a)$new$);
 execute ddl; end $upgrade$;
