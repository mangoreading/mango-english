// 사용: node tools/reading/standalone/build.mjs <reading_import.json> <출력 폴더(원서 폴더)> [단어이미지 폴더]
// 결과: Pre_Level_Prototype.html + mr-app.js/css + books-data.js (이미지는 출력 폴더의 assets/ 를 그대로 사용)
import { build } from 'esbuild';
import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const [jsonPath, outDir, wordsDir] = process.argv.slice(2);
if (!jsonPath || !outDir) { console.error('사용법: build.mjs <reading_import.json> <출력 폴더> [단어이미지 폴더]'); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });
const src = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const images = Object.fromEntries(src.images.map((i) => [i.dest, i.src]));
let words = [];
if (wordsDir && fs.existsSync(wordsDir)) {
  fs.mkdirSync(path.join(outDir, 'assets/words'), { recursive: true });
  for (const f of fs.readdirSync(wordsDir).filter((f) => /\.png$/i.test(f))) { fs.copyFileSync(path.join(wordsDir, f), path.join(outDir, 'assets/words', f.toLowerCase())); words.push(f.replace(/\.png$/i, '').toLowerCase()); }
}
const books = [...src.books].sort((a, b) => a.ord - b.ord);
fs.writeFileSync(path.join(outDir, 'books-data.js'), 'window.MR_DATA=' + JSON.stringify({ books, images, words }) + ';\n');
const tmp = path.join(outDir, '.build'); fs.mkdirSync(tmp, { recursive: true });
await build({ entryPoints: [path.join(here, 'entry.ts')], bundle: true, format: 'iife', target: 'es2019', outfile: path.join(tmp, 'mr-app.js'), loader: { '.css': 'css', '.png': 'dataurl', '.jpg': 'dataurl' }, minify: true, logLevel: 'error' });
let js = fs.readFileSync(path.join(tmp, 'mr-app.js'), 'utf8')
  .split('/reading/bg/').join('assets/bg/').split('/img/logo.png').join('images/mango_english_logo.png');
fs.writeFileSync(path.join(outDir, 'mr-app.js'), js);
fs.copyFileSync(path.join(tmp, 'mr-app.css'), path.join(outDir, 'mr-app.css'));
fs.rmSync(tmp, { recursive: true, force: true });
fs.writeFileSync(path.join(outDir, 'Pre_Level_Prototype.html'), `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mango English · 원서 읽기 (Pre)</title><link rel="stylesheet" href="mr-app.css"><style>#userChip{display:none!important}</style></head>
<body style="margin:0"><div id="root"></div>
<script src="books-data.js"></script><script src="mr-app.js"></script></body></html>
`);
console.log('done', books.length, 'books,', words.length, 'word images');
