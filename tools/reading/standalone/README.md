# 원서 단독 실행판 (Pre_Level_Prototype.html)
학습앱의 원서 엔진(`packages/mr`)을 서버 없이 도는 단독 HTML 로 만든다. 진도·영상은 브라우저(localStorage·IndexedDB), 음성은 브라우저 음성. Azure 는 쓰지 않는다.
```
npm i esbuild            # 한 번
node tools/reading/standalone/build.mjs <reading_import.json> <원서 폴더> [단어이미지 폴더]
```
이미지는 `<원서 폴더>/assets/`(covers, pages, bg)를 그대로 쓴다. 학습앱 개발과는 별개(빌드·배포에 포함되지 않음).
