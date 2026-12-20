do $upgrade$ declare ddl text:=pg_get_functiondef('firstgear_private.school_action(uuid,text,jsonb,text)'::regprocedure); begin
 if strpos(ddl,$old$d.days >= (now() at time zone 'Asia/Kolkata')::date;$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$d.days >= (now() at time zone 'Asia/Kolkata')::date;$old$,$new$d.days >= (now() at time zone 'Asia/Kolkata')::date on conflict(recipient_id,event_key) do nothing;$new$);
 execute ddl; end $upgrade$;
