-- 0118: Book Summary (상품·컨텐츠 > Book Summary). 도서 음원 → 원문(Text) → 요약(summary) 정보.
-- 학습 컨텐츠를 뽑기 전에 책 원문과 요약을 먼저 만들어 두는 사전 작업 결과를 책 코드별로 저장한다.
create table if not exists public.book_summaries (
  code text primary key references public.catalog_books(code) on delete cascade on update cascade,
  confidence text not null default '' check (confidence in ('', 'HIGH', 'MEDIUM', 'LOW')),
  audio_name text not null default '',
  book_text text not null default '',                 -- 음원에서 변환한 책 전체 글
  has_text boolean generated always as (book_text <> '') stored,
  summary jsonb not null default '{}'::jsonb,         -- overview, characters, plot, events, settings, themes, details
  updated_at timestamptz not null default now()
);
alter table public.book_summaries enable row level security;
drop policy if exists bs_hq on public.book_summaries;
create policy bs_hq on public.book_summaries for all to authenticated using (is_hq()) with check (is_hq());
