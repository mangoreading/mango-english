-- 0123: Speaking 시나리오(AI와 책 토론용 대화 계획). 턴별 질문·모범 답·인정 키워드·쉬운 재질문·심화 질문·힌트를 책 코드별로 저장한다.
-- 컨텐츠 등록 화면이 catalog_books.content 를 통째로 다시 쓰기 때문에, 덮어써지지 않도록 별도 표에 둔다.
create table if not exists public.book_scenarios (
  code text primary key references public.catalog_books(code) on delete cascade on update cascade,
  scenario jsonb not null default '{}'::jsonb,        -- opening, turns[], closing
  updated_at timestamptz not null default now()
);
alter table public.book_scenarios enable row level security;
drop policy if exists bsc_hq on public.book_scenarios;
create policy bsc_hq on public.book_scenarios for all to authenticated using (is_hq()) with check (is_hq());
