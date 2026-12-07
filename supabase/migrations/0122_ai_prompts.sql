-- 0122: 수정 가능한 AI 프롬프트(Book Summary > [AI 생성 프롬프트]). 비어 있으면 서버의 기본 프롬프트를 쓴다.
create table if not exists public.ai_prompts (
  key text primary key,
  body text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.ai_prompts enable row level security;
drop policy if exists ai_prompts_hq on public.ai_prompts;
create policy ai_prompts_hq on public.ai_prompts for all to authenticated using (is_hq()) with check (is_hq());
