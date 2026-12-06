-- book-media 올리기가 "row-level security" 오류로 막히던 문제: 올릴 때 본사 계정이 저장소 목록을 읽을 수 있어야 한다.
drop policy if exists bm_hq_select on storage.objects;
create policy bm_hq_select on storage.objects for select to authenticated using (bucket_id = 'book-media' and is_hq());
