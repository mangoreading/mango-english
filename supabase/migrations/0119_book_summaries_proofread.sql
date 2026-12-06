-- 0119: 원문 교정(웹 검색 교차 검증) 결과 보관. {applied:[자동 적용한 교정], pending:[확인이 필요한 교정], canonical:{title,author,characters}}
alter table public.book_summaries add column if not exists proofread jsonb not null default '{}'::jsonb;
