create index notifications_recent on public.notifications(recipient_id,due_at desc);
create function public.firstgear_notices() returns jsonb
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select coalesce(jsonb_agg(n order by n.due_at desc,n.id),'[]'::jsonb)
  from (
    select id,message,due_at from public.notifications
    where recipient_id=auth.uid() and due_at<=now()
      and (event_key not like 'll:%' or due_at>=date_trunc('day',now(),'Asia/Kolkata'))
    order by due_at desc,id limit 10
  ) n
$$;
revoke execute on function public.firstgear_notices() from public,anon;
grant execute on function public.firstgear_notices() to authenticated;
