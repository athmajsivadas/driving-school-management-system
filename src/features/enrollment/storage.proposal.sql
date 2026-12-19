-- Supabase-only proposal. Use a new dedicated bucket with no browser policies.
-- Audit existing bucket-wide storage.objects policies before deployment.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('firstgear-private','firstgear-private',false,5242880,array['image/jpeg','image/png','application/pdf']);
-- Restrictive policies also limit any broader permissive policies on this bucket.
create policy firstgear_server_files on storage.objects as restrictive for all to anon,authenticated
using (bucket_id <> 'firstgear-private') with check (bucket_id <> 'firstgear-private');
