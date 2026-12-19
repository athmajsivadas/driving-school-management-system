create table firstgear_private.plans(invoice_id uuid primary key references invoices,first_due date not null,final_due date not null check(final_due>first_due),actor uuid not null references profiles);
create view firstgear_private.dues as
with balances as (
 select i.id,coalesce(i.series_number,'FG-'||invoice_number) number,s.name,s.id student_id,s.profile_id,
 (i.issued_at at time zone 'Asia/Kolkata')::date issued,
 (select sum((l->>'amountPaise')::bigint+(l->>'taxPaise')::bigint)::bigint from jsonb_array_elements(i.effective_items) l) total,
 coalesce((select sum(amount_paise) from firstgear_private.cashbook where invoice_id=i.id),0)::bigint paid
 from firstgear_private.bills i join enrollments e on e.id=i.enrollment_id join students s on s.id=e.student_id)
 select b.*,d.due,d.amount,(now() at time zone 'Asia/Kolkata')::date-d.due age
 from balances b left join firstgear_private.plans p on p.invoice_id=b.id
 cross join lateral(values
 (coalesce(first_due,issued),case when first_due is null then total-paid else (total+1)/2-paid end),
 (final_due,least(total/2,total-paid))) d(due,amount)
 where d.due is not null and d.amount>0;
