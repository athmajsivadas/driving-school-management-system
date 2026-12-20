-- Server-only delivery claims. Store no address, raw key or signup challenge.
create table firstgear_private.invites (
  request_hash text primary key,
  enrollment uuid not null,
  recipient text not null,
  requested_at timestamptz default clock_timestamp(),
  result text not null default 'pending' check (result in ('pending','sent','linked','conflict','failed'))
);
create index invite_recipient_time on firstgear_private.invites(recipient,requested_at);
alter table firstgear_private.invites enable row level security;
revoke all on firstgear_private.invites from public, anon, authenticated;
