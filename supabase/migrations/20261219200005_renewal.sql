alter table licences add column archived_at timestamptz;
alter table licences drop constraint licences_student_id_key;
create unique index current_licence on licences(student_id) where archived_at is null;
do $upgrade$ declare ddl text:=pg_get_functiondef('firstgear_private.school_action(uuid,text,jsonb,text)'::regprocedure); begin
 if strpos(ddl,$old$from licences v));$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$from licences v));$old$,$new$from licences v where archived_at is null));$new$);
 if strpos(ddl,$old$from licences v where student_id=sid)$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$from licences v where student_id=sid)$old$,$new$from licences v where student_id=sid and archived_at is null)$new$);
 if strpos(ddl,$old$from licences where student_id=sid for update$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$from licences where student_id=sid for update$old$,$new$from licences where student_id=sid and archived_at is null for update$new$);
 if strpos(ddl,$old$if found and exists(select 1 from rto_tests where licence_id=l.id) then raise exception 'CONFLICT'; end if;$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$if found and exists(select 1 from rto_tests where licence_id=l.id) then raise exception 'CONFLICT'; end if;$old$,$new$if found and exists(select 1 from rto_tests where licence_id=l.id) then
   if body->>'stage' is distinct from 'Issued' or (body->>'issuedOn') is null or (body->>'issuedOn')::date<=l.issued_on
     or exists(select from rto_tests where licence_id=l.id and result is null) then raise exception 'CONFLICT'; end if;
   update licences set archived_at=now() where id=l.id;
   delete from notifications where event_key like 'll:'||l.id||':%' and sent_at is null;
 end if;$new$);
 if strpos(ddl,$old$on conflict(student_id) do update set stage$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$on conflict(student_id) do update set stage$old$,$new$on conflict(student_id) where archived_at is null do update set stage$new$);
 if strpos(ddl,$old$where id=(body->>'licenceId')::uuid for update$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$where id=(body->>'licenceId')::uuid for update$old$,$new$where id=(body->>'licenceId')::uuid and archived_at is null for update$new$);
 if strpos(ddl,$old$from rto_tests where licence_id=l.id order by attempt_number$old$)=0 then raise exception 'Unexpected function definition'; end if;
 ddl:=replace(ddl,$old$from rto_tests where licence_id=l.id order by attempt_number$old$,$new$from rto_tests where licence_id in(select id from licences where student_id=l.student_id) order by attempt_number$new$);
 execute ddl; end $upgrade$;
