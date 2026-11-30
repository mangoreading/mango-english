-- 원서 퀴즈 3차 조정: 순서·원인 질문을 더 쉬운 문장으로(first/after/at the end/How 등 제거). 기존 질문 문구가 그대로일 때만 갱신(관리자가 수정한 건 건드리지 않음)
create or replace function pg_temp.rq(p_code text, p_idx int, p_old text, p_new jsonb) returns void language plpgsql as $f$
begin
  update public.reading_books set content = jsonb_set(content, array['quizzes', p_idx::text], p_new), version = version + 1, updated_at = now()
   where code = p_code and content->'quizzes'->p_idx->>'q' = p_old;
  if not found then raise notice 'skip % q% (not matched)', p_code, p_idx; end if;
end $f$;
select pg_temp.rq($c$THE_SNOWFLAKE$c$, 1, $c$Who sees a snowflake after Pen Hen?$c$, $c${"q": "Who sees a snowflake, too?", "options": [{"label": "Peg the Chick", "pic": "🐤", "correct": true}, {"label": "Nat the Cat", "pic": "🐱"}, {"label": "Sly Fox", "pic": "🦊"}, {"label": "Crab", "pic": "🦀"}]}$c$::jsonb);
select pg_temp.rq($c$THE_SNOWMAN$c$, 1, $c$Who helps Big Pig first?$c$, $c${"q": "Who helps Big Pig?", "options": [{"label": "Nat the Cat", "pic": "🐱", "correct": true}, {"label": "Crab", "pic": "🦀"}, {"label": "Sly Fox", "pic": "🦊"}, {"label": "Dotty Duck", "pic": "🦆"}]}$c$::jsonb);
select pg_temp.rq($c$THE_SNOWMAN$c$, 2, $c$Who helps at the end?$c$, $c${"q": "Who helps last?", "options": [{"label": "Pen Hen", "pic": "🐔", "correct": true}, {"label": "Nat the Cat", "pic": "🐱"}, {"label": "Tug the Pup", "pic": "🐶"}, {"label": "Peg the Chick", "pic": "🐤"}]}$c$::jsonb);
select pg_temp.rq($c$PEN_HEN$c$, 2, $c$What does Pen Hen like to do at the end?$c$, $c${"q": "What does Pen Hen like to do, too?", "options": [{"label": "Knit", "pic": "🧶", "correct": true}, {"label": "Swim", "pic": "🏊"}, {"label": "Fly", "pic": "🕊️"}, {"label": "Drive", "pic": "🚗"}]}$c$::jsonb);
select pg_temp.rq($c$THE_BOAT$c$, 1, $c$How do Tug and Nat feel at first?$c$, $c${"q": "What do Tug and Nat see in the water?", "options": [{"label": "Snakes", "pic": "🐍", "correct": true}, {"label": "Fish", "pic": "🐟"}, {"label": "A boat", "pic": "⛵"}, {"label": "A cat", "pic": "🐱"}]}$c$::jsonb);
select pg_temp.rq($c$THE_CORN$c$, 1, $c$How does Big Pig get the corn?$c$, $c${"q": "What does Big Pig do to get the corn?", "options": [{"label": "Shake", "pic": "🌽", "correct": true}, {"label": "Sing", "pic": "🎵"}, {"label": "Swim", "pic": "🏊"}, {"label": "Sleep", "pic": "💤"}]}$c$::jsonb);
select pg_temp.rq($c$THE_PIE$c$, 2, $c$What happens to the pie?$c$, $c${"q": "What flies?", "options": [{"label": "The pie", "pic": "🥧", "correct": true}, {"label": "The cat", "pic": "🐱"}, {"label": "The hen", "pic": "🐔"}, {"label": "The tree", "pic": "🌳"}]}$c$::jsonb);
select pg_temp.rq($c$THE_LOST_CRAB$c$, 2, $c$What do Big Pig and Tug do for Crab?$c$, $c${"q": "Who helps Crab?", "options": [{"label": "Big Pig and Tug", "pic": "🐷", "correct": true}, {"label": "Pen Hen", "pic": "🐔"}, {"label": "Sly Fox", "pic": "🦊"}, {"label": "Nobody", "pic": "🚫"}]}$c$::jsonb);
