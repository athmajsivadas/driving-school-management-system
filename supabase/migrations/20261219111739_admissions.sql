-- The learner owns contact details. Only an explicit guardian link grants account access.
alter table public.students
 add column date_of_birth date,
 add column guardian_name text,
 add column guardian_relationship text,
 add column guardian_phone text;

create schema firstgear_private;
revoke all on schema firstgear_private from public,anon,authenticated;
create table firstgear_private.document_files (
 document_id uuid primary key references public.documents(id) on delete cascade,
 media_type text not null check(media_type in ('application/pdf','image/png','image/jpeg')),
 content bytea not null check(octet_length(content) between 1 and 5242880)
);
alter table firstgear_private.document_files enable row level security;
revoke all on firstgear_private.document_files from public,anon,authenticated;

-- Keep the original authorization, enrollment, credit and replay logic in one place.
alter function public.school_action(uuid,text,jsonb,text) set schema firstgear_private;
grant usage on schema firstgear_private to service_role;
create function public.school_action(actor uuid, op text, body jsonb, request_key_in text default null)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
 contact jsonb:=body->'contact';
 result jsonb;
 dob date;
 today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if op not in ('enquiry','enroll','upload') then
   return firstgear_private.school_action(actor,op,body,request_key_in);
 end if;
 if op in ('enquiry','enroll') and not exists(select from profiles where id=actor and role in ('staff','admin')) then
   raise exception 'DENIED';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text||request_key_in,0));
 if exists(select from request_log where actor_id=actor and request_key=request_key_in) then
   return firstgear_private.school_action(actor,op,body,request_key_in);
 end if;
 if op='enroll' then
   select s.date_of_birth into dob from enquiries e join students s on s.id=e.student_id
     where e.id=(body->>'enquiryId')::uuid for update of e,s;
   if not found then raise exception 'MISSING'; end if;
   if dob is null or dob>(today-interval '18 years')::date then raise exception 'AGE_REQUIRED'; end if;
 elsif op='enquiry' then
   dob:=nullif(contact->>'dateOfBirth','')::date;
   if dob>today or dob<date '1900-01-01' then raise exception 'INVALID'; end if;
   if num_nonnulls(nullif(contact->>'guardianName',''),nullif(contact->>'guardianPhone',''),nullif(contact->>'guardianRelationship','')) not in (0,3) then raise exception 'GUARDIAN_INCOMPLETE'; end if;
 elsif op='upload' then
   perform firstgear_private.school_action(actor,'profile',jsonb_build_object('studentId',body->>'studentId'),null);
   perform 1 from students where id=(body->>'studentId')::uuid for update;
   if exists(select from documents where student_id=(body->>'studentId')::uuid and kind=body->>'kind'
     and enrollment_id is not distinct from (body->>'enrollmentId')::uuid) then raise exception 'ALREADY_COLLECTED'; end if;
 end if;
 result:=firstgear_private.school_action(actor,op,body,request_key_in);
 if op='enquiry' then
   update students set date_of_birth=case when contact?'dateOfBirth' then dob else date_of_birth end,
     guardian_name=case when contact?'guardianName' then nullif(contact->>'guardianName','') else guardian_name end,
     guardian_relationship=case when contact?'guardianRelationship' then nullif(contact->>'guardianRelationship','') else guardian_relationship end,
     guardian_phone=case when contact?'guardianPhone' then nullif(contact->>'guardianPhone','') else guardian_phone end
   where id=(result->>'studentId')::uuid;
 end if;
 return result;
end $$;
revoke all on function public.school_action(uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.school_action(uuid,text,jsonb,text) to service_role;

create table firstgear_private.signature_requests (
 enrollment_id uuid primary key references public.enrollments(id) on delete cascade,
 token_hash text unique not null,
 requested_by uuid not null references public.profiles(id),
 expires_at timestamptz not null default now()+interval '15 minutes'
);
alter table firstgear_private.signature_requests enable row level security;
revoke all on firstgear_private.signature_requests from public,anon,authenticated;
