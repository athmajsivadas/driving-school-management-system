-- Review only. Apply after shared UUID tables in docs/DATABASE.md and scheduler hooks.
-- Assumes UUID defaults, auth.uid() = profiles.id, text roles/status, JSONB response.
-- Expose only approved RPCs to authenticated users. Deny direct table writes with RLS.
create unique index ops_replay on public.request_log(actor_id,request_key);
create unique index ops_one_breakdown on public.breakdowns(vehicle_id) where resolved_at is null;
create unique index ops_one_payout on public.payroll(booking_id);
create unique index ops_one_cost on public.expenses(category,source_id);
alter table public.breakdowns add column outcome jsonb, add column location text,
  add column severity text, add column photo_path text, add column repair_notes text;
alter table public.instructors add column active boolean default true not null,
  add column phone text, add column preferences text, add column experience_years integer;
alter table public.vehicles add column model text, add column dual_control boolean default false not null,
  add column odometer integer check(odometer>=0), add column document_expires_on date,
  add column service_due_km integer, add column insurance text;
alter table public.leaves add column status text not null default 'pending',
  add column kind text, add constraint leave_range check(starts_at<ends_at);
alter table public.shifts add constraint teaching_range check(starts_at<ends_at and
 (starts_at at time zone 'Asia/Kolkata')::date=(ends_at at time zone 'Asia/Kolkata')::date and
 (starts_at at time zone 'Asia/Kolkata')::time >= time '06:00' and
 (ends_at at time zone 'Asia/Kolkata')::time <= time '20:00');
alter table public.payroll add column paid_at timestamptz;
alter table public.payments add constraint payment_positive check(amount_paise>0);
alter table public.invoices add column invoice_number bigint generated always as identity unique;

-- Completion owner calls within the existing transaction. Do not grant to clients.
create function public.capture_payroll(b uuid) returns void language sql security invoker
set search_path='' as $$
  insert into public.payroll(booking_id,instructor_id,actual_minutes,rate_paise,amount_paise)
  select bkg.id,i.id,bkg.actual_minutes,i.hourly_rate_paise,
    round(bkg.actual_minutes::numeric*i.hourly_rate_paise/60)
  from public.bookings bkg join public.instructors i on i.id=bkg.instructor_id
  where bkg.id=b and bkg.status='completed' and bkg.actual_minutes>0
  on conflict(booking_id) do nothing;
$$;
revoke execute on function public.capture_payroll(uuid) from public,anon,authenticated;

-- The central hook reassign_breakdown(vehicle,incident) returns a JSON array
-- [{bookingId,replacementId|null}], flags RTO for review, queues learner events,
-- and never consumes credits. It must run in this transaction and lock reservations.
create function public.operations_write(op text,target uuid,body jsonb,key_text text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); who text; signature text; previous public.request_log%rowtype;
  due bigint; amount integer; result jsonb; item uuid; state text; lessons jsonb; moved integer;
begin
  select role into who from public.profiles where id=actor;
  if who is null or who not in ('staff','admin','instructor') or
    (who='instructor' and op<>'breakdowns') then raise exception 'FORBIDDEN'; end if;
  if op is null or op not in ('payments','breakdowns','repair') or target is null or
    body is null or jsonb_typeof(body)<>'object' or key_text is null or length(key_text) not between 1 and 128
    then raise exception 'INVALID_INPUT'; end if;
  signature:=encode(sha256(convert_to(jsonb_build_array(op,target,body)::text,'UTF8')),'hex');
  perform pg_advisory_xact_lock(hashtextextended(actor::text||key_text,0));
  select * into previous from public.request_log where actor_id=actor and request_key=key_text;
  if found then
    if previous.payload_hash is distinct from signature then raise exception 'KEY_REUSED'; end if;
    return previous.response;
  end if;
  if op='payments' then
    if jsonb_typeof(body->'amountPaise') is distinct from 'number' or
      (body->>'amountPaise') !~ '^[1-9][0-9]{0,9}$' or coalesce(body->>'method','') not in ('cash','upi','card')
      or body - 'method' - 'amountPaise' <> '{}'::jsonb then raise exception 'INVALID_INPUT'; end if;
    amount:=(body->>'amountPaise')::integer;
    perform 1 from public.invoices where id=target for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    select coalesce(sum(amount_paise::bigint+tax_paise),0) into due from public.invoice_items where invoice_id=target;
    due:=due-(select coalesce(sum(amount_paise),0) from public.payments where invoice_id=target);
    if amount>due then raise exception 'OVERPAYMENT'; end if;
    insert into public.payments(invoice_id,amount_paise,method,received_at,request_key)
      values(target,amount,body->>'method',now(),key_text) returning id into item;
    result:=jsonb_build_object('paymentId',item,'outstandingPaise',due-amount);
  elsif op='breakdowns' then
    if length(trim(coalesce(body->>'details',''))) not between 1 and 1000 or
      body ? 'photoPath' then raise exception 'INVALID_INPUT'; end if; -- wait for private Storage ownership check
    select status into state from public.vehicles where id=target for update;
    if who='instructor' and not exists(select 1 from public.bookings b join public.instructors i on i.id=b.instructor_id
      where i.profile_id=actor and b.vehicle_id=target and b.status in ('scheduled','confirmed','in_progress')
      and b.ends_at>now() and (b.starts_at at time zone 'Asia/Kolkata')::date=(now() at time zone 'Asia/Kolkata')::date)
      then raise exception 'FORBIDDEN'; end if;
    if state is null then raise exception 'NOT_FOUND'; end if;
    if state='breakdown' then
      select outcome into result from public.breakdowns where vehicle_id=target and resolved_at is null;
      if result is null then raise exception 'VEHICLE_UNAVAILABLE'; end if;
    elsif state='available' then
      update public.vehicles set status='breakdown' where id=target;
      insert into public.breakdowns(vehicle_id,reported_by,reported_at,details,location,severity)
        values(target,actor,now(),body->>'details',body->>'location',body->>'severity') returning id into item;
      lessons:=public.reassign_breakdown(target,item);
      if jsonb_typeof(lessons) is distinct from 'array' then raise exception 'INVALID_RESULT'; end if;
      select count(*) into moved from jsonb_array_elements(lessons) x where x->>'replacementId' is not null;
      result:=jsonb_build_object('breakdownId',item,'lessons',lessons,'reassignedCount',moved,'unresolvedCount',jsonb_array_length(lessons)-moved);
      update public.breakdowns set outcome=result where id=item;
      insert into public.notifications(recipient_id,event_key,due_at,message)
        select id,'breakdown/'||item,now(),'Vehicle breakdown reported. Review affected lessons.'
        from public.profiles where role in ('admin','staff');
    else raise exception 'VEHICLE_UNAVAILABLE'; end if;
  else
    if who<>'admin' then raise exception 'FORBIDDEN'; end if;
    if length(trim(coalesce(body->>'notes',''))) not between 1 and 1000 then raise exception 'INVALID_INPUT'; end if;
    select vehicle_id into item from public.breakdowns where id=target and resolved_at is null;
    update public.vehicles set status='available' where id=item and status='breakdown';
    if not found then raise exception 'VEHICLE_UNAVAILABLE'; end if;
    update public.breakdowns set resolved_at=now(),repair_notes=body->>'notes' where id=target and resolved_at is null;
    if not found then raise exception 'VEHICLE_UNAVAILABLE'; end if;
    result:=jsonb_build_object('vehicleId',item);
  end if;
  if who='instructor' then result:=result-'lessons'; end if;
  insert into public.request_log(actor_id,request_key,payload_hash,response) values(actor,key_text,signature,result);
  return result;
end $$;
revoke execute on function public.operations_write(text,uuid,jsonb,text) from public,anon;
grant execute on function public.operations_write(text,uuid,jsonb,text) to authenticated;
