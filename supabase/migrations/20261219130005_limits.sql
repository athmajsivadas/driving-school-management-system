-- Fixed-window counters shared across application instances. No raw tokens or addresses.
create table firstgear_private.api_limits(
 bucket text primary key, window_start timestamptz not null, hits integer not null check(hits>0));
alter table firstgear_private.api_limits enable row level security;
revoke all on firstgear_private.api_limits from public,anon,authenticated;
grant select,insert,update,delete on firstgear_private.api_limits to service_role;
create index expired_api_limits on firstgear_private.api_limits(window_start);
