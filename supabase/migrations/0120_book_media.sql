-- Book/컨텐츠 > 컨텐츠 관리: Guide 영상과 Book음원 파일을 올려 두는 저장소(읽기는 누구나, 올리기·지우기는 본사만).
insert into storage.buckets (id, name, public, file_size_limit) values ('book-media', 'book-media', true, 52428800) on conflict (id) do nothing;
drop policy if exists bm_hq_insert on storage.objects;
create policy bm_hq_insert on storage.objects for insert to authenticated with check (bucket_id = 'book-media' and is_hq());
drop policy if exists bm_hq_update on storage.objects;
create policy bm_hq_update on storage.objects for update to authenticated using (bucket_id = 'book-media' and is_hq()) with check (bucket_id = 'book-media' and is_hq());
drop policy if exists bm_hq_delete on storage.objects;
create policy bm_hq_delete on storage.objects for delete to authenticated using (bucket_id = 'book-media' and is_hq());
