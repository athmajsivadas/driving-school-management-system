-- Track retry storage age and compact only after an operator sets an explicit retention window.
alter table request_log add column recorded_at timestamptz not null default now();
create index request_log_age on request_log(recorded_at) where payload_hash<>'retired';

-- Keep the primary key permanently. An old retry must conflict, never execute again.
create function firstgear_private.compact_replays() returns integer
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare days integer:=nullif(current_setting('school.replay_days',true),'')::integer; changed integer;
begin
 if days is null then return 0; end if;
 if days<30 then raise exception 'Retention window must be at least 30 days'; end if;
 with batch as (
   select actor_id,request_key from request_log
   where payload_hash<>'retired' and recorded_at<now()-make_interval(days=>days)
   order by recorded_at limit 1000 for update skip locked
 )
 update request_log r set payload_hash='retired',response='null'::jsonb
 from batch b where r.actor_id=b.actor_id and r.request_key=b.request_key;
 get diagnostics changed = row_count;
 return changed;
end $$;
revoke all on function firstgear_private.compact_replays() from public, anon, authenticated;
