-- 0117: Book/컨텐츠 마스터(상품·컨텐츠 > Book/컨텐츠). 교과서 books 와 별개.
-- 목록(엑셀) 메타는 admin 의 '엑셀 목록 가져오기'로 올리고, 컨텐츠(guide/audio/lists)는 content(jsonb)에 둔다.
create table if not exists public.catalog_books (
  code text primary key,                            -- 예: 1A-00-01
  level text not null,                              -- 예: 1-A
  title text not null default '',
  series text not null default '',
  genre text not null default 'Fiction',
  theme text not null default '',
  author text not null default '',
  publisher text not null default '',
  ar numeric,
  lexile int,
  pages int,
  year int,
  week int,
  book_no int,
  note text,
  use boolean not null default true,
  img text not null default '',
  content jsonb not null default '{}'::jsonb,       -- {guide, audio, lists}
  reg date not null default current_date,
  updated_at timestamptz not null default now()
);
create index if not exists catalog_books_level_idx on public.catalog_books(level, code);
alter table public.catalog_books enable row level security;
drop policy if exists cb_hq on public.catalog_books;
create policy cb_hq on public.catalog_books for all to authenticated using (is_hq()) with check (is_hq());
