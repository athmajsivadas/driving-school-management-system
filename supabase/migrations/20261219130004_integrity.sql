-- Reject invalid scheduling state on writes without rewriting historical rows.
alter table bookings add constraint booking_state_known check(status is not null and status in
 ('confirmed','completed','cancelled','absent','scheduled','reserved')) not valid,
 add constraint booking_kind_known check(kind is not null and kind in
 ('practical','trial','extra','rto','theory','simulator')) not valid;
alter table vehicles add constraint vehicle_state_known check(status is not null and status in
 ('available','inactive','maintenance','breakdown')) not valid;
alter table enrollments add constraint enrollment_state_known check(status is not null and status in
 ('active','completed','cancelled')) not valid;
create index booking_student_interval on bookings(student_id,occupied_from,ends_at) where status='confirmed';
create index credit_balance on lesson_credits(enrollment_id,state);
create index instructor_shift_start on shifts(instructor_id,starts_at);
create index invoice_receipts on payments(invoice_id,received_at);
create index extra_orders on invoices(enrollment_id,issued_at desc) where is_extra;
