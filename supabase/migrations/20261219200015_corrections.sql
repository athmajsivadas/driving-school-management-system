create table firstgear_private.corrections(
 id uuid primary key default gen_random_uuid(),invoice_id uuid not null references invoices,
 kind text not null check(kind in ('refund','void','credit')),amount bigint not null check(amount>0),
 method text check(method in ('upi','card','cash')),reason text not null,actor uuid not null references profiles,created_at timestamptz default now());
create index on firstgear_private.corrections(invoice_id);
create view firstgear_private.bills as
 select i.*,case when c.kind is null then i.items else '[]'::jsonb end effective_items,c.kind correction
 from invoices i left join firstgear_private.corrections c on c.invoice_id=i.id and c.kind in ('void','credit');
create unique index one_reversal on firstgear_private.corrections(invoice_id) where kind in ('void','credit');
create view firstgear_private.cashbook as
 select invoice_id,id,received_at,method,amount_paise::bigint from payments
 union all select invoice_id,id,created_at,method,-amount from firstgear_private.corrections where kind='refund';
