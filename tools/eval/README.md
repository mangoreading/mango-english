# Book 컨텐츠 품질 점검(AI 호출 없음, 비용 0)

- `eval-set.json`: 고정 점검 책 6권(2~3레벨, 원문이 끝까지 있는 책). 책 원문은 이 저장소에 두지 않는다.
- `metrics.mjs`: `evalBook({code, level, ar, text, summary, content, scenario})` → 항목별 값·기준·통과 여부.
  기준 숫자는 `supabase/functions/book-content/index.ts` 와 같은 값(개수 BAND, 사실/Why/의견 턴, AR 단어 수준 상한)을 쓰고,
  WRT 답 길이(2레벨 10단어, 3레벨 12단어), 퀴즈 질문·보기 길이, 같은 반응 문구 반복, 정답이 가장 긴 비율 등은 제안값이다.
- 실행: 관리자 화면 브라우저 창에서 DB(catalog_books.content, book_summaries, book_scenarios)를 읽어 `evalBook` 에 넣는다.
  `npx esbuild metrics.mjs --bundle --format=iife --global-name=EV` 로 묶어서 쓴다.
- 근거 위치는 여러 줄에 걸친 문장도 찾도록 줄을 이어 붙인 글에서 찾고, "비슷한 보기"는 한 보기가 다른 보기에 통째로 들어 있는 경우만 센다.
  사실 정확성(원문 대조)과 문항의 교육적 품질은 이 도구로 알 수 없다(AI 사실 확인·사람 검토가 필요).
