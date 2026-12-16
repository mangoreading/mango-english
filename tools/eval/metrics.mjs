// Book 컨텐츠 자동 점검(AI 호출 없음). 코드(supabase/functions/book-content)가 정한 기준과 같은 숫자를 쓴다.
// 입력: { code, level, ar, text, summary, content:{guide,lists:{vocab,quiz,wr,ssent}}, scenario:{turns} }
const W = (s) => String(s ?? '').trim().split(/\s+/).filter(Boolean);
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9\s']/g, ' ').replace(/\s+/g, ' ').trim();
const jac = (a, b) => { const x = new Set(norm(a).split(' ')), y = new Set(norm(b).split(' ')); const i = [...x].filter((t) => y.has(t)).length; return i / Math.max(1, x.size + y.size - i); };
const band = (level) => { const n = parseInt(level, 10), l = String(level).split('-')[1]; return n === 1 ? (l === 'C' || l === 'D' ? 'b1cd' : 'b1ab') : n === 2 ? 'b2' : n === 3 ? 'b3' : 'b45'; };
const BAND = { b1ab: { vocab: 7, quiz: 5, scn: 8, mdl: [6, 7], fact: [3, 5], why: 1, open: [2, 3], wr: [5, 7], wrCap: 10 }, b1cd: { vocab: 10, quiz: 7, scn: 8, mdl: [6, 7], fact: [3, 5], why: 1, open: [2, 3], wr: [5, 7], wrCap: 10 }, b2: { vocab: 12, quiz: 10, scn: 11, mdl: [6, 8], fact: [4, 7], why: 1, open: [2, 4], wr: [5, 8], wrCap: 10 }, b3: { vocab: 15, quiz: 15, scn: 15, mdl: [10, 12], fact: [7, 10], why: 2, open: [3, 5], wr: [9, 12], wrCap: 12 }, b45: { vocab: 20, quiz: 20, scn: 19, mdl: [12, 15], fact: [9, 13], why: 3, open: [4, 6], wr: [13, 17], wrCap: 14 } };
const wordsOnly = (s) => (String(s).match(/[A-Za-z]+(?:'[a-z]+)?/g) ?? []);
function lex(strs, bookWords, names) { // 서버(book-content lexStats)와 같게: 문장 중간의 대문자 이름만 빼고 모든 단어로 평균 글자 수·7글자 이상 비율을 잰다
  const ws = strs.flatMap((s) => wordsOnly(s).map((w, i, a) => ({ w, cap: /^[A-Z]/.test(w) && (i > 0) }))).filter((x) => !x.cap && !names.has(x.w.toLowerCase())).map((x) => x.w.replace(/'.*/, ''));
  if (ws.length < 20) return null; return { n: ws.length, awl: +(ws.reduce((a, w) => a + w.length, 0) / ws.length).toFixed(2), l7: +(ws.filter((w) => w.length >= 7).length / ws.length).toFixed(3) };
}
export function evalBook(b) {
  const bd = band(b.level), B = BAND[bd], L = String(b.text).split('\n').map((x) => x.trim()).filter(Boolean), N = L.length;
  const lexV = Number(b.lexile) > 0 ? Number(b.lexile) : 500, mw = lexV < 500 ? 6 : lexV < 800 ? 10 : lexV < 1000 ? 12 : 16; // 서버의 Lexile 표(book-content maxWords)
  const wrCap = bd === 'b2' || bd === 'b1ab' || bd === 'b1cd' ? mw + 1 : bd === 'b3' ? Math.max(16, mw + 6) : 99; // 사실 칸 답 길이 상한(서버 capF 와 같음)
  const bookWords = new Set(wordsOnly(L.join(' ')).map((w) => w.toLowerCase())); const names = new Set((b.summary?.characters ?? []).flatMap((c) => String(c.name ?? '').toLowerCase().split(/\s+/)));
  const ar = Number(b.ar) || 2, arT = Math.max(0.6, ar - 0.5), awlLim = +(0.259 * arT + 3.184 + 0.23).toFixed(2), l7Lim = +Math.max(0.03, 0.036 * arT - 0.023 + 0.03).toFixed(3);
  const c = b.content ?? {}, vocab = c.lists?.vocab ?? [], quiz = c.lists?.quiz ?? [], wr = c.lists?.wr ?? [], ssent = c.lists?.ssent ?? [], turns = b.scenario?.turns ?? [];
  const R = []; const add = (area, name, value, limit, pass, note = '') => R.push({ area, name, value, limit, pass, note });
  // 개수
  add('개수', 'Vocab', vocab.length, `${Math.ceil(B.vocab * 0.7)}~${B.vocab + 3}`, vocab.length >= Math.ceil(B.vocab * 0.7) && vocab.length <= B.vocab + 3);
  add('개수', 'Quiz', quiz.length, `${Math.ceil(B.quiz * 0.7)}~${B.quiz}`, quiz.length >= Math.ceil(B.quiz * 0.7) && quiz.length <= B.quiz);
  add('개수', 'WRT', wr.length, `${B.wr[0]}~${B.wr[1]}`, wr.length >= B.wr[0] && wr.length <= B.wr[1]);
  add('개수', 'SPK 시나리오 턴', turns.length, `${B.scn}`, Math.abs(turns.length - B.scn) <= 1);
  add('개수', 'SPK Model 턴', ssent.length, `${B.mdl[0]}~${B.mdl[1]}`, ssent.length >= B.mdl[0] - 1 && ssent.length <= B.mdl[1] + 1);
  // WRT
  const fact = wr.filter((w) => !/like|why do you|learn|think|favorite|recommend/i.test(w.q)); const long = fact.filter((w) => W(w.a).length > wrCap);
  add('WRT', '사실 답 길이 초과 비율', +(long.length / Math.max(1, fact.length)).toFixed(2), `단어 ${wrCap} 초과 ≤ 0.10`, long.length / Math.max(1, fact.length) <= 0.1, `최대 ${Math.max(0, ...wr.map((w) => W(w.a).length))}단어`);
  let dup = 0; for (let i = 0; i < wr.length; i++) for (let j = i + 1; j < wr.length; j++) if (jac(wr[i].a, wr[j].a) >= 0.7) dup++;
  add('WRT', '비슷한 답 쌍', dup, '0', dup === 0);
  const stOk = wr.filter((w) => { const p = norm(String(w.st ?? '').split('_')[0]); return !p || norm(w.a).startsWith(p); }).length;
  add('WRT', 'Starter로 시작하는 답 비율', +(stOk / Math.max(1, wr.length)).toFixed(2), '≥ 0.90', stOk / Math.max(1, wr.length) >= 0.9);
  // Quiz
  const longest = quiz.filter((q) => { const o = ['a', 'b', 'c', 'd'].map((k) => String(q[k]).length); const m = Math.max(...o); return String(q[q.ans]).length === m && o.filter((x) => x === m).length === 1; }).length;
  add('Quiz', '정답이 가장 긴 문항 비율', +(longest / Math.max(1, quiz.length)).toFixed(2), '≤ 0.40', longest / Math.max(1, quiz.length) <= 0.4);
  const qCap = bd === 'b3' ? 10 : 8, oCap = bd === 'b3' ? 7 : 5; const qOver = quiz.filter((q) => W(q.q).length > qCap || ['a', 'b', 'c', 'd'].some((k) => W(q[k]).length > oCap)).length;
  add('Quiz', '질문·보기 길이 초과 비율', +(qOver / Math.max(1, quiz.length)).toFixed(2), `질문 ${qCap}/보기 ${oCap}단어 초과 ≤ 0.15`, qOver / Math.max(1, quiz.length) <= 0.15);
  // 한 보기가 다른 보기에 통째로 들어 있거나(예: "The rain forest" / "The rain forest pirates") 같은 보기만 센다. 한 단어만 다른 같은 틀의 보기는 좋은 보기라서 세지 않는다.
  const tk = (x) => norm(x).split(' ').filter(Boolean); let ov = 0;
  quiz.forEach((q) => { const o = ['a', 'b', 'c', 'd'].map((k) => tk(q[k])); for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const x = o[i], y = o[j]; const [s1, l1] = x.length <= y.length ? [x, y] : [y, x]; if (s1.length && s1.every((t) => l1.includes(t))) ov++; } });
  add('Quiz', '한 보기가 다른 보기에 포함된 쌍', ov, '0', ov === 0);
  const NLn = L.map(norm), starts = []; let JN = ''; NLn.forEach((x) => { starts.push(JN.length); JN += x + ' '; }); // 근거 문장이 여러 줄에 걸쳐도 찾도록 줄을 이어 붙인 글에서 찾는다
  const pos = (s) => { const t = norm(s); if (!t) return -1; const k = JN.indexOf(t.slice(0, 50)); if (k < 0) return -1; let ln = 0; for (let n = 0; n < starts.length; n++) { if (starts[n] <= k) ln = n; else break; } return ln; };
  const qp = quiz.map((q) => pos(q.quote)).filter((i) => i >= 0), third = [0, 0, 0]; qp.forEach((i) => third[Math.min(2, Math.floor((i / N) * 3))]++);
  add('Quiz', '근거 위치 앞/중/끝 문항 수', third.join('/'), '각각 ≥ 1', third.every((x) => x > 0), `근거 확인 ${qp.length}/${quiz.length}`);
  add('Quiz', '끝 15% 구간 근거 문항', qp.filter((i) => i >= N * 0.85).length, '≥ 1', qp.some((i) => i >= N * 0.85));
  // Vocab
  add('Vocab', '유의어가 채워진 비율', +(vocab.filter((v) => v.syn).length / Math.max(1, vocab.length)).toFixed(2), '(참고)', true);
  const inB = vocab.filter((v) => bookWords.has(norm(v.word).split(' ')[0]) || L.join(' ').toLowerCase().includes(norm(v.word))).length; add('Vocab', '책에 나오는 단어 비율', +(inB / Math.max(1, vocab.length)).toFixed(2), '≥ 0.95', inB / Math.max(1, vocab.length) >= 0.95);
  // SPK
  const open = turns.filter((t) => t.open && t.type !== 'askback').length, fct = turns.filter((t) => !t.open).length, why = turns.filter((t) => !t.open && t.type === 'why').length;
  add('SPK', '사실 턴 수', fct, `${B.fact[0]}~${B.fact[1]}`, fct >= B.fact[0] && fct <= B.fact[1]); add('SPK', 'Why 턴 수', why, `≤ ${B.why}`, why <= B.why); add('SPK', '의견·연결 턴 수', open, `${B.open[0]}~${B.open[1]}`, open >= B.open[0] && open <= B.open[1]);
  const mt = turns.filter((t) => t.inModel), rec = mt.filter((t) => !['why', 'opinion', 'personal', 'askback'].includes(t.type)).length;
  add('SPK', '모델 턴 중 사실 회상 비율', +(rec / Math.max(1, mt.length)).toFixed(2), '≤ 0.70', rec / Math.max(1, mt.length) <= 0.7);
  const long6 = mt.filter((t) => W(t.model).length > mw).length; add('SPK', `모범 답 ${mw}단어 초과 비율`, +(long6 / Math.max(1, mt.length)).toFixed(2), '≤ 0.20', long6 / Math.max(1, mt.length) <= 0.2);
  const reacts = [...turns.map((t) => t.react), ...ssent.map((s) => s.r)].filter(Boolean).map(norm); // 서버는 시나리오 반응과 Model 대화 반응을 따로 돌려 쓰므로 반복도 목록별로 센다
  const mxOf = (arr) => { const c2 = {}; arr.filter(Boolean).map(norm).forEach((r) => (c2[r] = (c2[r] || 0) + 1)); return Math.max(0, ...Object.values(c2)); }; const mx = Math.max(mxOf(turns.map((t) => t.react)), mxOf(ssent.map((s) => s.r)));
  add('SPK', '같은 반응 문구 최대 반복', mx, '≤ 2', mx <= 2, reacts.filter((r) => /oh,? i see/.test(r)).length ? `"Oh, I see" ${reacts.filter((r) => /oh,? i see/.test(r)).length}회` : '');
  add('SPK', '마지막 턴이 되묻기', turns.length ? turns[turns.length - 1].type === 'askback' : false, '예', turns.length ? turns[turns.length - 1].type === 'askback' : false);
  // 커버리지(핵심 사건)
  const ev = b.summary?.coreEvents?.items ?? [];
  if (ev.length) { const inScn = new Set(mt.map((t) => t.ev).filter(Boolean)); const missS = ev.map((_, i) => 'E' + (i + 1)).filter((e) => !inScn.has(e));
    add('커버리지', '핵심 사건 중 모델 대화에 없는 것', missS.join(',') || '없음', '없음', missS.length === 0);
    const qHit = ev.map((e, i) => (e.lines ? qp.some((p) => p + 1 >= e.lines[0] - 3 && p + 1 <= e.lines[1] + 3) : false)); add('커버리지', '핵심 사건 중 퀴즈 근거가 없는 것', ev.map((_, i) => (qHit[i] ? null : 'E' + (i + 1))).filter(Boolean).join(',') || '없음', '없음', qHit.every(Boolean)); }
  // 단어 수준
  const sec = { Guide: [c.guide?.en], 'Quiz': quiz.flatMap((q) => [q.q, q.a, q.b, q.c, q.d]), 'WRT 답': wr.map((w) => w.a), 'SPK 시나리오': turns.flatMap((t) => [t.q, t.model]), 'SPK Model': ssent.map((s) => s.sentence) };
  for (const [k, v] of Object.entries(sec)) { const s = lex(v.filter(Boolean), bookWords, names); if (s) add('단어 수준', k, `평균 ${s.awl}자 / 7자↑ ${Math.round(s.l7 * 100)}%`, `${awlLim}자 / ${Math.round(l7Lim * 100)}%`, s.awl <= awlLim + 0.05 && s.l7 <= l7Lim + 0.02); }
  return { code: b.code, level: b.level, band: bd, ar, results: R, pass: R.filter((r) => r.pass).length, total: R.length };
}
