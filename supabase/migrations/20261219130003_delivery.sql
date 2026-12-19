-- Lease due reminders briefly and isolate failed deliveries.
alter table notifications add column attempts integer not null default 0 check(attempts>=0),
 add column retry_at timestamptz, add column claim_id uuid, add column failed_at timestamptz;
create index notifications_pending_due on notifications(due_at,id) where sent_at is null and failed_at is null;
