alter table invoices add column is_extra boolean not null default false;
alter table invoices drop constraint invoices_enrollment_id_key;
create unique index course_invoice on invoices(enrollment_id) where not is_extra;
alter table lesson_credits add column extra_invoice_id uuid unique references invoices(id);
