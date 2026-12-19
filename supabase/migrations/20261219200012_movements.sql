alter table vehicle_usage add column purpose text check(purpose in ('maintenance','pickup','staff'));
