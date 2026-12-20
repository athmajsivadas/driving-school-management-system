do $upgrade$ declare ddl text:=pg_get_functiondef('firstgear_private.school_action(uuid,text,jsonb,text)'::regprocedure); begin
 if strpos(ddl,$old$::date>=least(l.expires_on$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$::date>=least(l.expires_on$old$,$new$::date>least(l.expires_on$new$);
 execute ddl; end $upgrade$;
