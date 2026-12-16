import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import '../../mf/mf-pages.css';
import { supabase } from '../../shared/supabase';
import { WR_QUESTIONS, WR_STARTERS, tierOf } from '../../data/writingBank';
import { audioToText, usedModels, fallbackNotes, type AudioCheck } from './audio';

/** 상품·컨텐츠 > Book Summary — 도서 음원을 올리면 ① 책 원문(Text)을 만들어 저장하고 ② 요약 정보(Overview·Characters·Plot·Key events·Setting·Themes·Memorable details)를 만든다.
 *  학습 컨텐츠(Book/컨텐츠)를 뽑기 전에 원문과 요약을 먼저 확보해 두는 사전 작업이다. 저장: Supabase(book_summaries). */
interface Char { name: string; role: 'main' | 'supporting'; desc: string }
interface Place { name: string; desc: string }
interface Info { title: string; author: string; illustrator: string; year: string; publisher: string; series: string; seriesOrder: string; readingLevel: string; pages?: string; note: string; sources: { title: string; url: string }[] }
interface Report { checked: number; verdict: string; fixed: { at: string; was: string; now: string; why: string }[]; removed: { at: string; was: string; why: string }[]; added: { at: string; now: string; why: string }[]; skipped: number }
/** 핵심 사건(Core Events): 책 전체에서 고른 이야기 뼈대 3~5개. 시나리오·SPK Model·WRT가 같은 뼈대를 쓴다. lines = 근거 줄 번호 범위, rank 1 = 가장 중요 */
interface CoreEvent { id: string; en: string; ko: string; lines: [number, number]; kind: string; rank: number }
interface CoreEvents { items: CoreEvent[]; tier: string; complete: boolean; note: string; issues: string[] }
const CE_KINDS = ['problem', 'development', 'clue', 'climax', 'solution', 'ending', 'stage', 'topic'];
const emptyCE = (): CoreEvents => ({ items: [], tier: '', complete: true, note: '', issues: [] });
/** 근거 줄 번호: 모든 항목 끝에 [L12] 처럼 붙는다(Book Text의 줄 번호 = 비어 있지 않은 줄의 순서) */
interface Sum { overview: string; characters: Char[]; relations: string[]; plot: { beginning: string; middle: string; end: string }; events: string[]; problem: { problem: string; attempts: string[]; solution: string }; clues: string[]; settings: Place[]; themes: string[]; details: string[]; quotes: string[]; vocab: string[]; patterns: string[]; textIssues: string[]; info?: Info; report?: Report; confReason?: string; coreEvents?: CoreEvents }
type Conf = '' | 'HIGH' | 'MEDIUM' | 'LOW';
interface BookRow { code: string; title: string; series: string; level: string; lexile: number | null; genre?: string }
interface Meta { confidence: Conf; audio_name: string; has_text: boolean; has_sum: boolean; updated_at: string }
/** 원문 교정(웹 검색 교차 검증) */
interface Fix { find: string; replace: string; type: 'name' | 'spelling' | 'word'; certainty: 'sure' | 'check'; reason: string; source: string }
/** 자동 정리: 같은 낭독이 두 번 들어 있을 때 뒤쪽 반복을 뺀 기록(되돌릴 수 있게 뺀 글을 보관한다) */
/** 원문 정제 기록: 광고문구·앞뒤 안내를 뺀 줄과 제목 확인 결과 */
interface Clean { removed: { text: string; why: string }[]; title?: { ok: boolean; note: string } }
interface Cut { from: number; to: number; count: number; preview: string[]; removed: string }
interface PF { applied: Fix[]; pending: Fix[]; canonical?: { title?: string; author?: string; characters?: string[] }; sttModel?: string; cleanup?: Cut; clean?: Clean; files?: { name: string; from: number; to: number }[]; audioCheck?: AudioCheck[] }
const emptyPF = (): PF => ({ applied: [], pending: [] });
const fixPF = (x: Partial<PF> | undefined): PF => ({ applied: x?.applied ?? [], pending: x?.pending ?? [], canonical: x?.canonical, sttModel: x?.sttModel, cleanup: x?.cleanup, clean: x?.clean, files: x?.files, audioCheck: x?.audioCheck });
/** 새 제안을 확인 목록에 더한다(이미 있거나 원문에 없는 것은 뺀다) */
const mergePending = (p: PF, fixes: Fix[], text: string): PF => ({ ...p, pending: [...p.pending, ...fixes.filter((f) => text.includes(f.find) && !p.pending.some((x) => x.find === f.find && x.replace === f.replace) && !p.applied.some((x) => x.find === f.find && x.replace === f.replace))] });
const replaceAll = (t: string, a: string, b: string) => t.split(a).join(b);
/** 확실한 이름·철자 교정은 바로 적용하고, 나머지는 사람이 확인할 목록으로 둔다 */
function applyProof(text: string, fixes: Fix[]): { text: string; applied: Fix[]; pending: Fix[] } {
  let t = text; const applied: Fix[] = [], pending: Fix[] = [];
  for (const f of [...fixes].sort((a, b) => b.find.length - a.find.length)) { // 긴 것부터 바꿔서 짧은 것이 긴 것의 일부를 망치지 않게 한다
    if (!t.includes(f.find)) continue;
    if (f.certainty === 'sure' && f.type !== 'word') { t = replaceAll(t, f.find, f.replace); applied.push(f); } else pending.push(f);
  }
  return { text: t, applied, pending };
}
async function proofread(b: { title: string; series: string; level: string }, text: string): Promise<{ canonical: PF['canonical']; fixes: Fix[] }> {
  const { data, error } = await supabase.functions.invoke('book-proofread', { body: { title: b.title, series: b.series, level: b.level, text } });
  if (error) throw new Error(await fnError(error));
  const d = data as { canonical?: PF['canonical']; fixes?: Fix[] }; return { canonical: d.canonical, fixes: d.fixes ?? [] };
}
const emptySum = (): Sum => ({ overview: '', characters: [], relations: [], plot: { beginning: '', middle: '', end: '' }, events: [], problem: { problem: '', attempts: [], solution: '' }, clues: [], settings: [], themes: [], details: [], quotes: [], vocab: [], patterns: [], textIssues: [] });
/** 컨텐츠 생성용으로 요약에서 근거 줄 번호([L12])와 검증 리포트를 뺀다 */
const stripEv = (x: unknown): unknown => typeof x === 'string' ? x.replace(/\s*\[L[^\]]*\]/g, '').trim() : Array.isArray(x) ? x.map(stripEv) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'report' && k !== 'info').map(([k, v]) => [k, stripEv(v)])) : x;
const hasSum = (s: Partial<Sum> | undefined) => !!s && !!(s.overview || s.characters?.length || s.plot?.beginning || s.events?.length);
const fix = (s: Partial<Sum> | undefined): Sum => { const e = emptySum(); return { ...e, ...(s ?? {}), plot: { ...e.plot, ...(s?.plot ?? {}) }, problem: { ...e.problem, ...(s?.problem ?? {}), attempts: s?.problem?.attempts ?? [] },
  characters: s?.characters ?? [], settings: s?.settings ?? [], relations: s?.relations ?? [], events: s?.events ?? [], clues: s?.clues ?? [], themes: s?.themes ?? [], details: s?.details ?? [], quotes: s?.quotes ?? [], vocab: s?.vocab ?? [], patterns: s?.patterns ?? [], textIssues: s?.textIssues ?? [] }; };
/** 글 속의 [L12] 근거 표시를 눌러 Book Text의 그 줄로 가게 한다 */
function Ev({ s, go, keep }: { s: string; go: (a: number, b: number) => void; keep?: boolean }) {
  if (!keep) return <>{s.replace(/\s*\[L[^\]]*\]/g, '').replace(/\s+([.,;:!?])/g, '$1').trim()}</>; // 요약 화면에서는 근거 줄 번호를 숨긴다(저장된 데이터에는 그대로 있고, 검증 리포트·Text Issues에서만 보여 준다)
  return <>{s.split(/(\[L[^\]]*\])/).map((p, i) => { const m = /^\[(L[^\]]*)\]$/.exec(p); if (!m) return p; const n = [...m[1].matchAll(/\d+/g)].map((x) => +x[0]); if (!n.length) return p;
    return <button type="button" key={i} className="bs-ev" title="Book Text에서 이 줄 보기" onClick={() => go(n[0], n[n.length - 1])}>{p}</button>; })}</>;
}
/** 문장이 끝날 때마다 줄을 바꿔 읽기 좋게 한다(이미 줄이 나뉜 글은 그대로 둔다) */
const sentences = (t: string) => t.replace(/(?<!\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr))([.!?]["'”’)]*)[ \t]+(?=["'“‘(]?[A-Z0-9])/g, '$1\n');
/** 음원에 같은 낭독이 두 번 들어 있으면(앞에서 읽은 글이 뒤에서 통째로 반복) 뒤쪽 반복을 찾아 뺀다.
 *  줄마다 앞에 나온 글과 5단어 묶음이 얼마나 겹치는지 보고, 끝까지 이어지는 반복 구간만 대상으로 한다. */
function trimRepeat(text: string): { text: string; cut?: Cut } {
  const L = sentences(text).split('\n').map((x) => x.trim()).filter(Boolean); const n = L.length; if (n < 40) return { text: L.join('\n') };
  const W = L.map((x) => x.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean));
  const seen = new Set<string>(); const sc: (number | null)[] = [];
  for (let i = 0; i < n; i++) {
    const w = W[i]; const g: string[] = []; for (let k = 0; k + 5 <= w.length; k++) g.push(w.slice(k, k + 5).join(' '));
    sc.push(g.length >= 2 ? g.filter((x) => seen.has(x)).length / g.length : null);
    for (const x of g) seen.add(x);
  }
  let scored = 0, hits = 0, a = -1;
  for (let i = n - 1; i >= 0; i--) { if (sc[i] !== null) { scored++; if ((sc[i] as number) >= 0.6) hits++; } if (scored >= 12 && hits / scored >= 0.75) a = i; }
  if (a < 0) return { text: L.join('\n') };
  while (a < n && !(sc[a] === null || (sc[a] as number) >= 0.6)) a++; // 첫 반복 줄부터
  while (a < n && sc[a] === null) a++;
  const count = n - a; if (a < n * 0.3 || count < 15 || count > n * 0.7) return { text: L.join('\n') };
  return { text: L.slice(0, a).join('\n'), cut: { from: a + 1, to: n, count, preview: L.slice(a, a + 2), removed: L.slice(a).join('\n') } };
}

const CJK = /[　-ヿ㐀-鿿가-힯＀-￯]/;
const STOP = new Set(['the', 'a', 'an', 'of', 'in', 'on', 'and', 'to', 'is', 'at', 'for', 'with', 'by']);
const stem = (w: string) => w.replace(/'s$/, '').replace(/s$/, '');
const toks = (t: string) => t.toLowerCase().replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)).map(stem);
/** 제목과 원문이 같은 책인지 본다: 제목의 낱말이 원문에 얼마나 나오는지, 그리고 음원 앞머리에서 읽어 주는 제목이 같은지 */
function titleCheck(title: string, text: string): { ok: boolean; note: string } {
  const body = new Set(toks(text)); const tt = toks(title); if (!tt.length) return { ok: true, note: '' };
  const found = tt.filter((w) => body.has(w)).length / tt.length;
  const head = text.split('\n').slice(0, 8).join(' '); const m = /\bin this [^,.]{0,40}?(?:story|book),?\s*([^,]{3,80}?),\s*you will/i.exec(head) ?? /\brecording of ([^.]{3,80}?) by /i.exec(text);
  if (m) { const at = [...new Set(toks(m[1]))]; const hit = at.length ? at.filter((w) => tt.includes(w)).length / at.length : 1; if (hit < 0.7) return { ok: false, note: `음원 앞부분에서 읽어 주는 제목은 "${m[1].trim()}"인데 책 제목은 "${title}"이에요. 다른 책의 음원일 수 있어요.` }; }
  if (found < 0.5) return { ok: false, note: `책 제목 "${title}"의 낱말이 원문에 거의 나오지 않아요(${Math.round(found * 100)}%). 음원이 맞는지 확인해 주세요.` };
  return { ok: true, note: '' };
}
/** 원문 정제: 이야기가 아닌 줄(광고문구·한자, 앞 인사말, 뒤쪽 용어 풀이·제작/저작권 안내)을 뺀다. 뺀 줄은 기록으로 남긴다. */
function cleanSource(text: string, title: string): { text: string; clean?: Clean } {
  let L = sentences(text).split('\n').map((x) => x.trim()).filter(Boolean); const removed: Clean['removed'] = [];
  // 1) 광고·워터마크(한자·한글이 섞인 줄, 주소, 구독 안내): 글자 부분만 지우고 영어가 남으면 그 줄은 둔다
  L = L.flatMap((x) => {
    if (/https?:\/\/|www\.|\.com\b|subscribe to|follow us/i.test(x)) { removed.push({ text: x, why: '광고·주소' }); return []; }
    if (!CJK.test(x)) return [x];
    const y = x.replace(/[　-ヿ㐀-鿿가-힯＀-￯][　-ヿ㐀-鿿가-힯＀-￯\s\d.,!?:;()\-]*/g, ' ').replace(/\s{2,}/g, ' ').trim();
    removed.push({ text: x.replace(y, '').trim() || x, why: '광고·외국어 문구' }); return y.length >= 2 && /[A-Za-z]/.test(y) ? [y] : [];
  });
  const pre = L.join('\n'); // 제목 확인은 앞 인사말(음원이 읽어 주는 제목)이 남아 있는 글로 한다
  // 2) 앞 인사말: 맨 앞에서만, 이야기가 시작되기 전 안내 문장
  const HEAD = [/^welcome to the wonderful world of reading/i, /^in this .{0,40}(story|book),/i, /^are you ready to read\??$/i, /^here we go!?$/i, /^this is a (read[- ]aloud )?(recording|audiobook)/i,
    /^this audio program (has been|was) produced/i, /^all rights reserved\.?$/i, /^published and copyrighted\b/i, /^recorded by\b/i, /^(read|narrated|illustrated|retold|adapted) by\b/i, /^listen to the (story|book)\.?$/i, /^step into reading\.?$/i, /^step \d\.?$/i,
    /^step into reading,? step \d\.?$/i, /^listening library presents\b/i, /^read for you by\b/i, /^this is the author,? [A-Z]/i, /^[Bb]y [A-Z][\w.'-]+(?: [A-Z][\w.'-]+){0,3}\.?$/];
  const TITLEBY = /^[^.]{3,80} by [A-Z][\w.'-]+(?: [A-Z][\w.'-]+){0,3}\.?$/; // "제목 by 저자" (맨 앞 6줄에서만)
  // 앞 12줄 안에서 안내 줄을 골라 뺀다(제목 줄이 사이에 끼어 있어도 건너뛴다)
  const hs = new Set<number>(); for (let i = 0; i < Math.min(12, L.length - 5); i++) if (HEAD.some((r) => r.test(L[i])) || (i < 6 && TITLEBY.test(L[i]))) hs.add(i);
  const h = hs.size;
  if (h > 0) { for (const i of hs) removed.push({ text: L[i], why: '앞 인사말·안내' }); L = L.filter((_, i) => !hs.has(i)); }
  // 2-2) 이야기 중간에 끼는 쪽수 안내("Listen to the story found on pages 5 through 11.")는 그 줄만 뺀다
  L = L.filter((x) => { if (/^listen to the (story|chapter|part)s? (found )?(on|in) pages?\b/i.test(x)) { removed.push({ text: x, why: '쪽수 안내' }); return false; } return true; });
  // 2-3) 연습·시험 구간: 반복 따라읽기, 듣기 시험, 받아쓰기 등이 시작되면 그 줄부터 끝까지 뺀다(이야기가 어느 정도 나온 뒤에만)
  const EX = [/^listen and repeat\.?$/i, /^listening test\.?$/i, /^listen to the (song|chant|poem|rhyme)\.?$/i, /^look, listen, and (write|check|circle|match|number)\b/i, /^listen and (write|check|circle|match|number|choose|number)\b/i, /^dictation\.?$/i, /^listening comprehension\.?$/i, /^listen to the question and (choose|select)\b/i, /^(now )?(it'?s|it is) your turn\.?$/i, /^(after you read|comprehension questions|activities)\.?$/i];
  const ex = L.findIndex((x, i) => i >= 5 && i >= L.length * 0.15 && EX.some((r) => r.test(x)));
  if (ex >= 0) { for (const x of L.slice(ex)) removed.push({ text: x, why: '연습·듣기 시험 구간(따라읽기·시험·받아쓰기)' }); L = L.slice(0, ex); }
  // 3) 뒤쪽 안내: 용어 풀이, 녹음·제작·저작권 안내. 뒤쪽 40% 안에서 가장 앞에 나온 표시부터 끝까지 뺀다
  const TAIL = [/^these are the .{0,30}words in this book/i, /we hope you (have )?enjoyed/i, /this program was produced/i, /\b(text|illustrations?|production) copyright\b/i, /all rights reserved/i, /^executive producer/i, /^thank you for listening\.?$/i, /^this is (the author,? )?mary pope osborne\.?$/i, /^(the )?(end|fin)\.?\s*$/i];
  const from = Math.floor(L.length * 0.6); let c = -1; for (let i = from; i < L.length; i++) if (TAIL.some((r) => r.test(L[i]))) { c = i; break; }
  if (c >= 0) { if (c > 0 && /\bwords\.?$/i.test(L[c - 1]) && L[c - 1].split(/\s+/).length <= 5 && !/^(the )?end/i.test(L[c])) c--; const isEnd = /^(the )?(end|fin)\.?\s*$/i.test(L[c]); const cutAt = isEnd ? c + 1 : c; for (const x of L.slice(cutAt)) removed.push({ text: x, why: '뒤쪽 용어 풀이·제작/저작권 안내' }); L = L.slice(0, cutAt); }
  // 4) 이야기 끝 표시 뒤에 붙은 한 줄짜리 군더더기는 1)에서 정리됨
  const t = L.join('\n'); const ck = titleCheck(title, pre);
  if (!removed.length && ck.ok) return { text: t };
  return { text: t, clean: { removed, title: ck.ok ? undefined : ck } };
}
const lines = (a: string[]) => a.join('\n');
const toLines = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean);
const dateOf = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };
const LEVELS = ['1-A', '1-B', '1-C', '1-D', '2-A', '2-B', '2-C', '2-D', '3-A', '3-B', '3-C', '3-D', '4-A', '4-B', '4-C', '4-D', '5-A', '5-B', '5-C', '5-D'];
const DEMO: BookRow[] = [
  { code: '1A-00-01', title: 'Tiger Is a Scaredy Cat', series: 'Step Into Reading (2)', level: '1-A', lexile: 230 }, { code: '1A-00-02', title: 'Snowball Soup', series: 'I Can Read (My First)', level: '1-A', lexile: 230 },
  { code: '1A-00-18', title: 'Going to the Firehouse', series: 'I Can Read (My First)', level: '1-A', lexile: 310 },
];

async function fnError(error: unknown): Promise<string> { let msg = (error as Error).message; try { const j = await (error as unknown as { context: Response }).context.json(); msg = j.error ?? msg; } catch { /* 그대로 */ } if (/non-2xx|Failed to send|Failed to fetch/i.test(msg)) msg = '서버가 시간 안에 끝내지 못했어요(응답 시간 초과). 잠시 뒤 다시 눌러 주세요. 계속되면 항목을 나누어(예: Guide·Vocab·Quiz만, 그다음 WRT·SPK만) 생성해 보세요'; return msg; }

export function BookSummary() {
  const [books, setBooks] = useState<BookRow[]>([]); const [meta, setMeta] = useState<Record<string, Meta>>({}); const [offline, setOffline] = useState(false);
  const [f, setF] = useState({ level: '', series: '', q: '', conf: '' }); const [ap, setAp] = useState(f);
  const [page, setPage] = useState(1); const [size, setSize] = useState(20);
  const [sel, setSel] = useState<string>('');
  const [text, setText] = useState(''); const [sum, setSum] = useState<Sum>(emptySum()); const [conf, setConf] = useState<Conf>(''); const [audio, setAudio] = useState(''); const [upd, setUpd] = useState('');
  const [edit, setEdit] = useState<Sum | null>(null); const [editConf, setEditConf] = useState<Conf>('');
  const [pf, setPf] = useState<PF>(emptyPF());
  const [focus, setFocus] = useState<[number, number] | null>(null); const [textPop, setTextPop] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]); // 올려 둔(아직 분석 전) 음원 파일
  const [genSel, setGenSel] = useState<BookRow | null>(null); const [promptOpen, setPromptOpen] = useState(false); const [genCode, setGenCode] = useState(''); const [done, setDone] = useState<Set<string>>(new Set()); const [busy, setBusy] = useState(''); const [msg, setMsg] = useState<{ t: 'ok' | 'err'; s: string; keep?: boolean } | null>(null);

  async function loadList() {
    const bs: BookRow[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('catalog_books').select('code,title,series,level,lexile,genre').order('code').range(from, from + 999);
      if (error) { setOffline(true); setBooks(DEMO); return; }
      bs.push(...((data ?? []) as BookRow[])); if ((data ?? []).length < 1000) break;
    }
    setBooks(bs); setOffline(false);
    const m: Record<string, Meta> = {};
    for (let from = 0; ; from += 1000) {
      const { data } = await supabase.from('book_summaries').select('code,confidence,audio_name,has_text,summary,updated_at').range(from, from + 999);
      for (const r of (data ?? []) as { code: string; confidence: Conf; audio_name: string; has_text: boolean; summary: Partial<Sum>; updated_at: string }[]) m[r.code] = { confidence: r.confidence, audio_name: r.audio_name, has_text: r.has_text, has_sum: hasSum(r.summary), updated_at: r.updated_at };
      if ((data ?? []).length < 1000) break;
    }
    setMeta(m);
    // 이미 컨텐츠가 만들어진 도서(Guide 글이나 첫 Quiz 문제가 있는 도서)는 버튼을 '다시 생성'으로 보여 준다
    const has = new Set<string>();
    for (let from = 0; ; from += 1000) {
      const { data } = await supabase.from('catalog_books').select('code,g:content->guide->>en,q:content->lists->quiz->0->>q,v:content->lists->vocab->0->>word').order('code').range(from, from + 999);
      for (const r of (data ?? []) as { code: string; g: string | null; q: string | null; v: string | null }[]) if (r.g || r.q || r.v) has.add(r.code);
      if ((data ?? []).length < 1000) break;
    }
    setDone(has);
  }
  useEffect(() => { loadList(); }, []);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 6000); return () => clearTimeout(t); }, [msg]);

  async function open(code: string) {
    setSel(code); setEdit(null); setFiles([]); setText(''); setSum(emptySum()); setConf(''); setAudio(''); setUpd(''); setPf(emptyPF());
    if (offline) return;
    const { data } = await supabase.from('book_summaries').select('*').eq('code', code).maybeSingle();
    if (data) { setText(data.book_text ?? ''); setSum(fix(data.summary)); setConf(data.confidence ?? ''); setAudio(data.audio_name ?? ''); setUpd(data.updated_at ?? ''); setPf(fixPF(data.proofread)); }
  }
  const book = books.find((b) => b.code === sel);

  /** 현재 화면의 값을 서버에 저장하고 목록 표시도 맞춘다 */
  async function persist(code: string, v: { text: string; sum: Sum; conf: Conf; audio: string; pf?: PF }): Promise<boolean> {
    const now = new Date().toISOString();
    if (!offline) {
      const { error } = await supabase.from('book_summaries').upsert({ code, confidence: v.conf, audio_name: v.audio, book_text: v.text, summary: v.sum, ...(v.pf ? { proofread: v.pf } : {}), updated_at: now }, { onConflict: 'code' });
      if (error) { setMsg({ t: 'err', s: '저장하지 못했어요: ' + error.message }); return false; }
    }
    setMeta((m) => ({ ...m, [code]: { confidence: v.conf, audio_name: v.audio, has_text: !!v.text, has_sum: hasSum(v.sum), updated_at: now } })); setUpd(now); return true;
  }
  /** 요약 만들기 3단계: ① 줄 번호 근거가 붙은 요약 → ② 원문과 다시 대조(고침·삭제·추가) → ③ 웹에서 책 정보 확인(실패해도 요약은 유지) */
  async function makeSummary(b: BookRow, t: string, prevInfo?: Info): Promise<{ sum: Sum; conf: Conf; note: string; fixes: Fix[] }> { let reason = '';
    const base = { title: b.title, series: b.series, level: b.level, lexile: b.lexile, text: sentences(t) };
    const call = async <T,>(body: Record<string, unknown>): Promise<T> => { const { data, error } = await supabase.functions.invoke('book-summary', { body: { ...base, ...body } }); if (error) throw new Error(await fnError(error)); return data as T; };
    setBusy('① 요약을 뽑는 중… (원문 줄마다 근거를 붙여요)');
    const a = await call<{ summary?: Partial<Sum>; confidence?: Conf; confReason?: string; noEvidence?: number }>({ mode: 'summary' }); if (!a.summary) throw new Error('요약을 받지 못했어요'); reason = a.confReason ?? '';
    let sum = fix(a.summary); let conf = (['HIGH', 'MEDIUM', 'LOW'].includes(String(a.confidence)) ? a.confidence : 'MEDIUM') as Conf; let note = ''; let fixes: Fix[] = [];
    try {
      setBusy('② 원문과 한 줄씩 대조해 확인하는 중…');
      const v = await call<{ summary?: Partial<Sum>; confidence?: Conf; confReason?: string; report?: Report; textFixes?: { line: number; find: string; replace: string; why: string }[] }>({ mode: 'verify', summary: sum });
      fixes = (v.textFixes ?? []).map((x) => ({ find: x.find, replace: x.replace, type: 'spelling' as const, certainty: 'check' as const, reason: `${x.why} (L${x.line})`, source: '원문 대조' }));
      if (v.summary) { sum = fix(v.summary); sum.report = v.report; if (['HIGH', 'MEDIUM', 'LOW'].includes(String(v.confidence))) { conf = v.confidence as Conf; reason = v.confReason ?? ''; } const r = v.report; if (r) note += ` 검증: 고침 ${r.fixed.length} · 삭제 ${r.removed.length} · 추가 ${r.added.length}.`; }
    } catch (e) { note += ' (검증 단계 실패: ' + (e as Error).message + ' — 검증 전 요약이에요. [재생성]으로 다시 해 보세요.)'; if (conf === 'HIGH') conf = 'MEDIUM'; }
    try {
      setBusy('③ 핵심 사건을 고르는 중… (이야기 뼈대 3~5개)');
      const r = await call<{ coreEvents?: CoreEvents }>({ mode: 'events', summary: sum, genre: b.genre === 'Nonfiction' ? 'Nonfiction' : 'Fiction' }); if (r.coreEvents) sum.coreEvents = r.coreEvents;
    } catch (e) { note += ' (핵심 사건 선정 실패: ' + (e as Error).message + ' — 요약 화면의 [핵심 사건 만들기]로 다시 해 보세요.)'; }
    try {
      if (prevInfo?.author && prevInfo?.publisher && prevInfo?.year && prevInfo?.pages) sum.info = prevInfo; // 이미 확인한 책 정보는 다시 웹 검색하지 않는다(비용 절감)
      else { setBusy('④ 웹에서 책 정보를 확인하는 중…');
      const r = await call<{ info?: Info }>({ mode: 'info' }); if (r.info) sum.info = r.info; }
    } catch (e) { note += ' (책 정보 확인 실패: ' + (e as Error).message + ')'; }
    sum.confReason = conf === 'HIGH' ? '' : reason || (conf === 'MEDIUM' && /검증 단계 실패/.test(note) ? '검증 단계가 실패해 검증 전 요약이에요' : reason);
    return { sum, conf, note, fixes };
  }

  /** 음원 올리기 → 책 원문(Text) 저장 → 요약 만들기·저장 */
  function pick(picked?: FileList | null) { if (picked?.length) setFiles([...picked].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))); } // 파일 이름 순서(1, 2, … 10)대로 이어 붙인다
  async function analyze() {
    if (!files.length || !book) return;
    if ((text || hasSum(sum)) && !window.confirm('이미 만들어 둔 Book Text와 요약이 있어요. 새로 분석하면 바뀌어요. 계속할까요?')) return;
    if (offline) { setMsg({ t: 'err', s: '서버에 연결된 상태에서만 만들 수 있어요.' }); return; }
    const code = book.code;
    try {
      const parts: string[] = []; const checks: AudioCheck[] = []; usedModels.clear(); fallbackNotes.length = 0;
      for (const [fi, file] of files.entries()) { setBusy(`음원 ${fi + 1}/${files.length} 읽는 중…`); const r0 = await audioToText(file, (d, n) => setBusy(`음원 ${fi + 1}/${files.length}을 글자로 바꾸는 중… ${d}/${n}`), `${book.title}. ${book.series}`); parts.push(r0.text); checks.push(r0.check); }
      let at = 0; const fmap = files.map((f, i) => { const n = sentences(parts[i] ?? '').split('\n').filter((x) => x.trim()).length; const o = { name: f.name, from: n ? at + 1 : 0, to: at + n }; at += n; return o; }); // 음원 파일마다 원문 몇 번째 줄부터인지
      const t = sentences(parts.filter(Boolean).join('\n\n')); const names = files.map((x) => x.name).join(', ');
      if (t.length < 30) throw new Error('음원에서 글자를 거의 찾지 못했어요. 영어 음원이 맞는지 확인해 주세요.');
      const tr = trimRepeat(t); const cs = cleanSource(tr.text, book.title); const t1 = cs.text;
      if (cs.clean?.title && !window.confirm(cs.clean.title.note + '\n\n그래도 이 음원으로 계속할까요?')) { setBusy(''); return; }
      let tt = t1; let npf: PF = { ...emptyPF(), sttModel: [...usedModels].join(', '), cleanup: tr.cut, clean: cs.clean, files: fmap, audioCheck: checks }; let note = (cs.clean?.removed.length ? ` 이야기가 아닌 ${cs.clean.removed.length}줄(광고·안내 등)을 뺐어요.` : '') + ` 변환 모델: ${[...usedModels].join(', ') || '-'}${fallbackNotes.length ? ' (새 모델 실패로 기존 모델 사용: ' + fallbackNotes[0] + ')' : ''}.` + (tr.cut ? ` 같은 낭독이 두 번 들어 있어 뒤쪽 ${tr.cut.count}줄(L${tr.cut.from}–${tr.cut.to})을 뺐어요(검증 리포트에서 되돌릴 수 있어요).` : '');
      setBusy('웹 검색으로 이름·철자를 확인하는 중…');
      try { const r = await proofread(book, t1); const a = applyProof(t1, r.fixes); tt = a.text; npf = { applied: a.applied, pending: a.pending, canonical: r.canonical, sttModel: npf.sttModel }; note += ` 이름·철자 ${a.applied.length}건을 자동 교정했고, 확인이 필요한 ${a.pending.length}건은 Book Text 보기에서 볼 수 있어요.`; }
      catch (e) { note += ` (웹 검색 교정은 건너뛰었어요: ${(e as Error).message})`; }
      setText(tt); setAudio(names); setFiles([]); setPf(npf); if (!(await persist(code, { text: tt, sum, conf, audio: names, pf: npf }))) return;
      const r = await makeSummary(book, tt, sum.info); npf = mergePending(npf, r.fixes, tt); setPf(npf);
      setSum(r.sum); setConf(r.conf); if (await persist(code, { text: tt, sum: r.sum, conf: r.conf, audio: names, pf: npf })) setMsg({ t: 'ok', s: 'Book Text와 요약을 만들어 저장했어요.' + note + r.note });
    } catch (e) { setMsg({ t: 'err', s: (e as Error).message }); } finally { setBusy(''); }
  }
  async function regen() {
    if (!book || !text) return setMsg({ t: 'err', s: '먼저 음원을 올려 Book Text를 만들어 주세요.' });
    if (!window.confirm('Book Text를 바탕으로 요약을 다시 만들까요? 지금 요약은 바뀌어요.')) return;
    setBusy('요약을 다시 만드는 중…');
    try {
      const tr = trimRepeat(text); const cs = cleanSource(tr.cut ? tr.text : text, book.title); const tx = tr.cut || cs.clean?.removed.length ? cs.text : text; if (cs.clean?.title && !window.confirm(cs.clean.title.note + '\n\n그래도 요약을 다시 만들까요?')) { setBusy(''); return; } const np0: PF = { ...pf, ...(tr.cut ? { cleanup: tr.cut } : {}), clean: cs.clean ?? pf.clean }; // 같은 낭독이 두 번 들어 있으면 뒤쪽 반복을 먼저 뺀다
      const r = await makeSummary(book, tx, sum.info); const np = mergePending(np0, r.fixes, tx); setSum(r.sum); setConf(r.conf); setPf(np); if (tx !== text) setText(tx);
      if (await persist(book.code, { text: tx, sum: r.sum, conf: r.conf, audio, pf: np })) setMsg({ t: 'ok', s: '요약을 다시 만들었어요.' + (cs.clean?.removed.length ? ` 이야기가 아닌 ${cs.clean.removed.length}줄(광고·안내 등)을 뺐어요.` : '') + (tr.cut ? ` 같은 낭독이 두 번 들어 있어 뒤쪽 ${tr.cut.count}줄(L${tr.cut.from}–${tr.cut.to})을 뺐어요.` : '') + r.note });
    }
    catch (e) { setMsg({ t: 'err', s: (e as Error).message }); } finally { setBusy(''); }
  }
  /** 자동으로 뺀 반복 구간을 Book Text 뒤에 다시 붙인다 */
  async function restoreCut() {
    const c = pf.cleanup; if (!book || !c) return; if (!window.confirm(`뺀 ${c.count}줄을 Book Text 뒤에 다시 붙일까요? 요약의 줄 번호가 어긋나니 [재생성]이 필요해요.`)) return;
    const np: PF = { ...pf, cleanup: undefined }; const tx = text + '\n' + c.removed;
    if (await persist(book.code, { text: tx, sum, conf, audio, pf: np })) { setText(tx); setPf(np); setMsg({ t: 'ok', s: '뺐던 글을 되돌렸어요.' }); }
  }
  async function remove() {
    if (!book || !window.confirm(`'${book.title}'의 Book Text와 요약을 모두 지울까요?`)) return;
    if (!offline) { const { error } = await supabase.from('book_summaries').delete().eq('code', book.code); if (error) return setMsg({ t: 'err', s: '지우지 못했어요: ' + error.message }); }
    setMeta((m) => { const n = { ...m }; delete n[book.code]; return n; }); setText(''); setSum(emptySum()); setConf(''); setAudio(''); setUpd(''); setEdit(null); setMsg({ t: 'ok', s: '지웠어요.' });
  }
  async function saveEdit() { if (!book || !edit) return; if (await persist(book.code, { text, sum: edit, conf: editConf, audio })) { setSum(edit); setConf(editConf); setEdit(null); setMsg({ t: 'ok', s: '저장했어요.' }); } }
  async function saveText(t: string, np: PF) { if (!book) return; if (await persist(book.code, { text: t, sum, conf, audio, pf: np })) { setText(t); setPf(np); setTextPop(null); setFocus(null); const moved = hasSum(sum) && sentences(t).split('\n').filter((x) => x.trim()).length !== sentences(text).split('\n').filter((x) => x.trim()).length; setMsg({ t: 'ok', s: 'Book Text를 저장했어요.' + (moved ? ' 줄 수가 바뀌어 요약의 근거 줄 번호가 어긋날 수 있어요. [재생성]으로 요약을 다시 만들어 주세요.' : '') }); } }

  /** 전체 AI 생성: Book Text는 있는데 요약이 없는 책의 요약을 차례로 만든다 */
  async function genAll() {
    const todo = books.filter((b) => meta[b.code]?.has_text && !meta[b.code]?.has_sum); if (!todo.length) return setMsg({ t: 'ok', s: '요약이 필요한 책(Book Text는 있고 요약은 없는 책)이 없어요.' });
    if (!window.confirm(`Book Text는 있고 요약이 없는 ${todo.length}권의 요약을 만들까요? 시간이 걸려요.`)) return;
    let ok = 0; const skipped: string[] = [];
    for (const [i, b] of todo.entries()) {
      try {
        setBusy(`요약 만드는 중… ${i + 1}/${todo.length}`); const { data } = await supabase.from('book_summaries').select('book_text,audio_name,proofread').eq('code', b.code).maybeSingle();
        const cs = cleanSource(data?.book_text ?? '', b.title); if (cs.clean?.title) { skipped.push(`${b.title}: ${cs.clean.title.note}`); continue; } const tx = cs.text; const pf0 = fixPF(data?.proofread); const r = await makeSummary(b, tx, ((await supabase.from('book_summaries').select('summary').eq('code', b.code).maybeSingle()).data?.summary as Partial<Sum> | undefined)?.info); const np = mergePending({ ...pf0, clean: cs.clean ?? pf0.clean }, r.fixes, tx); if (await persist(b.code, { text: tx, sum: r.sum, conf: r.conf, audio: data?.audio_name ?? '', pf: np })) ok++;
      } catch (e) { setMsg({ t: 'err', s: `${b.title}: ${(e as Error).message}` }); break; }
    }
    setBusy(''); if (ok || skipped.length) setMsg({ t: skipped.length ? 'err' : 'ok', keep: true, s: `${ok}권의 요약을 만들었어요.` + (skipped.length ? ` 제목과 원문이 달라 보여 건너뛴 책: ${skipped.join(' / ')}` : '') }); if (sel) open(sel);
  }
  /** Import: [{code, text?, summary?, confidence?}] JSON 을 올려 원문·요약을 한꺼번에 넣는다 */
  /** 도서의 Book Summary를 근거로 Book 컨텐츠 등록 항목(Guide·Vocab·Quiz·WRT Report·SPK)을 만들어 저장한다 */
  async function genContent(b: BookRow, sel: Set<string>) {
    if (busy) return; if (offline) return setMsg({ t: 'err', s: '서버에 연결되지 않아서 만들 수 없어요.' });
    const { data: s } = await supabase.from('book_summaries').select('book_text,summary').eq('code', b.code).maybeSingle();
    if (!s?.book_text || !hasSum(s.summary as Partial<Sum>)) return setMsg({ t: 'err', s: '먼저 Book Summary(원문과 요약)를 만들어 주세요.' });
    { const ck = titleCheck(b.title, s.book_text); if (!ck.ok && !window.confirm(ck.note + '\n\n그래도 컨텐츠를 만들까요?')) return; }
    const { data: row } = await supabase.from('catalog_books').select('content,genre,theme,author,publisher,year,ar').eq('code', b.code).maybeSingle();
    const old = (row?.content ?? {}) as { guide?: { video?: string; en?: string; ko?: string }; lists?: Record<string, unknown[]> };
    const has = (k: string) => sel.has(k);
    if ((['vocab', 'quiz', 'wr', 'ssent', 'sdlg'].some((k) => has(k) && (old.lists?.[k]?.length ?? 0) > 0) || (has('guide') && (old.guide?.en || old.guide?.ko))) && !window.confirm('이미 등록된 컨텐츠가 있어요. AI가 만든 내용으로 덮어쓸까요?\n(Guide 영상과 Book음원은 그대로 둬요)')) return;
    const tier = tierOf(b.level);
    const base = { title: b.title, series: b.series, level: b.level, lexile: b.lexile, ar: Number((row as { ar?: number | null } | null)?.ar) || 0, tier, genre: row?.genre === 'Nonfiction' ? 'Nonfiction' : 'Fiction', text: s.book_text, summary: stripEv(s.summary) } as Record<string, unknown>;
    const call = async <T,>(only: string[], extra: Record<string, unknown> = {}): Promise<T> => { const { data, error } = await supabase.functions.invoke('book-content', { body: { ...base, ...extra, only } }); if (error) throw new Error(await fnError(error)); return data as T; };
    setGenCode(b.code);
    let inf = (s.summary as Sum).info; // 책 정보(저자·출판사·연도)가 아직 없으면 먼저 웹에서 확인해 요약에 저장해 둔다
    if (has('info') && (!inf?.author || !inf?.publisher || !inf?.year || !inf?.pages)) {
      setBusy(`『${b.title}』 책 정보를 웹에서 확인하는 중…`);
      try { const { data } = await supabase.functions.invoke('book-summary', { body: { mode: 'info', title: b.title, series: b.series, level: b.level, lexile: b.lexile } }); if (data?.info) { const n = data.info as Info; const o = (inf ?? {}) as Partial<Info>; inf = { ...n, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v)) } as Info; await supabase.from('book_summaries').update({ summary: { ...(s.summary as Sum), info: inf } }).eq('code', b.code); } } catch { /* 책 정보 없이 계속 */ }
    }
    if (['wr', 'scn', 'ssent'].some(has) && !(s.summary as Sum).coreEvents?.items?.length) { // 핵심 사건이 아직 없으면 먼저 골라 요약에 저장해 둔다(시나리오·SPK Model·WRT가 같은 뼈대를 쓴다)
      setBusy(`『${b.title}』 핵심 사건을 고르는 중…`);
      try { const { data, error } = await supabase.functions.invoke('book-summary', { body: { mode: 'events', title: b.title, series: b.series, level: b.level, lexile: b.lexile, genre: row?.genre === 'Nonfiction' ? 'Nonfiction' : 'Fiction', text: sentences(s.book_text), summary: s.summary } }); if (error) throw new Error(await fnError(error));
        const ce = (data as { coreEvents?: CoreEvents })?.coreEvents; if (ce?.items?.length) { const ns = { ...(s.summary as Sum), coreEvents: ce }; await supabase.from('book_summaries').update({ summary: ns }).eq('code', b.code); (s as { summary: unknown }).summary = ns; base.summary = stripEv(ns); } } catch { /* 핵심 사건 없이 계속 */ }
    }
    const needAny = ['guide', 'vocab', 'quiz', 'wr', 'ssent', 'sdlg'].some(has);
    try {
      // ① 장르 판별(짧게) ② 나머지는 항목별로 동시에 만든다 — 한 번에 오래 걸리지 않게
      let genre: 'Fiction' | 'Nonfiction' = row?.genre === 'Nonfiction' ? 'Nonfiction' : 'Fiction'; let theme = '';
      if (needAny) {
        setBusy(`『${b.title}』 장르 확인 중…`);
        try { const g = await call<{ genre: string; theme: string }>(['genre', 'theme']); genre = g.genre === 'Nonfiction' ? 'Nonfiction' : 'Fiction'; theme = g.theme ?? ''; } catch { /* 기존 장르로 계속 */ }
      }
      base.genre = genre; const kind = genre === 'Nonfiction' ? 'N' : 'F';
      const bank = WR_QUESTIONS.filter((x) => x[0] === kind && x[2] === tier).map((x) => ({ sec: x[1], q: x[4], qKo: x[5], st: WR_STARTERS.find((y) => y[0] === kind && y[1] === x[1] && y[2] === tier)?.[3] ?? '' }));
      type Job = { name: string; keys: string[]; run: (x?: Record<string, unknown>) => Promise<Record<string, unknown>> };
      const jobs: Job[] = [];
      if (has('guide') || has('vocab')) jobs.push({ name: 'Guide·Vocab', keys: ['guide', 'vocab'], run: (x) => call(['guide', 'vocab'], x) });
      if (has('quiz')) jobs.push({ name: 'Quiz', keys: ['quiz'], run: (x) => call(['quiz'], x) });
      if (has('wr')) jobs.push({ name: 'WRT Report', keys: ['wr'], run: (x) => call(['wr'], { bank, ...x }) });
      if (has('scn') || has('ssent')) jobs.push({ name: 'SPK 시나리오', keys: ['scenario'], run: (x) => call(['scn'], x) });
      if (has('sdlg')) jobs.push({ name: 'SPK', keys: ['sdlg'], run: (x) => call(['sdlg'], x) }); // SPK Model(ssent)은 시나리오의 모델 턴에서 만든다
      let finished = 0; const total = jobs.length;
      if (total) setBusy(`『${b.title}』 컨텐츠를 만드는 중… 0/${total} 완료`);
      const withRetry = async (jb: Job) => { let e1: Error; try { return await jb.run(); } catch (e) { e1 = e as Error; } await new Promise((r) => setTimeout(r, 5000)); try { return await jb.run(/max_tokens/.test(e1.message) ? { effort: 'medium' } : undefined); } catch (e) { if (!/max_tokens/.test((e as Error).message)) throw e; return await jb.run({ effort: 'low' }); } }; // 생각하느라 출력 한도를 다 써서 빈 답이 오면(max_tokens) 두 번째는 생각 강도를 한 단계 낮춘다 // 일시적인 실패(서버 혼잡·시간 초과)는 한 번 더 자동으로 시도한다
      const res = await Promise.allSettled(jobs.map((jb) => withRetry(jb).finally(() => { finished++; setBusy(`『${b.title}』 컨텐츠를 만드는 중… ${finished}/${total} 완료`); })));
      const out: Record<string, unknown> = {}; const failed: string[] = [];
      res.forEach((r, k) => { if (r.status === 'fulfilled') { for (const key of jobs[k].keys) if (key in r.value) out[key] = r.value[key]; } // 이 작업이 맡은 항목만 합친다(다른 작업의 빈 항목이 덮어쓰지 않게)
         else failed.push(`${jobs[k].name}: ${(r.reason as Error).message}`); });
      const countNotes: string[] = []; res.forEach((r) => { if (r.status === 'fulfilled') { const iss = (r.value as { issues?: unknown }).issues; if (Array.isArray(iss)) for (const x of iss) if (typeof x === 'string') countNotes.push(x); } }); // 개수 하한 미만 경고(원문 분량 부족)
      const ok = (name: string) => !failed.some((f) => f.startsWith(name + ':'));
      // ②-2 SPK Model: 시나리오를 바탕으로 학생이 읽고 따라 말할 모델 대화를 따로 만든다(자연스러운 흐름이 가장 중요)
      let modelNote = '';
      if (has('ssent') && ok('SPK 시나리오') && out.scenario) {
        setBusy(`『${b.title}』 모델 대화를 만드는 중…`);
        try { const r = await withRetry({ name: 'SPK Model', keys: [], run: () => call(['mdl'], { scenario: out.scenario }) }) as unknown as { model: unknown[]; issues: string[] }; out.ssent = r.model; if (r.issues?.length) modelNote = ' 모델 대화 확인 필요: ' + r.issues.join(' / ') + '.'; }
        catch (e) { failed.push('SPK Model: ' + (e as Error).message); }
      }
      // ③ 검수: 만든 내용을 책 원문·요약과 다시 대조해 사실 오류·난이도·커버리지·문항 품질을 점검하고, 확실한 문제는 고친다
      let review = '';
      const rv: Record<string, unknown> = {};
      if (has('guide') && ok('Guide·Vocab') && out.guide) rv.guide = out.guide;
      if (has('vocab') && ok('Guide·Vocab') && out.vocab) rv.vocab = out.vocab;
      if (has('quiz') && ok('Quiz') && out.quiz) rv.quiz = out.quiz;
      if (has('wr') && ok('WRT Report') && out.wr) rv.wr = out.wr;
      if (has('sdlg') && ok('SPK') && out.sdlg) rv.sdlg = out.sdlg;
      if ((has('scn') || has('ssent')) && ok('SPK 시나리오') && out.scenario) rv.scenario = out.scenario;
      if (has('ssent') && ok('SPK Model') && out.ssent) rv.ssent = out.ssent;
      if (Object.keys(rv).length) {
        setBusy(`『${b.title}』 만든 내용을 검수하는 중… (1~2분)`);
        try {
          const r = await withRetry({ name: '검수', keys: [], run: async () => { try { return await call([], { mode: 'review', content: rv }); } catch { return await call([], { mode: 'review', content: rv, effort: 'low' }); } } }) as unknown as { content: Record<string, unknown>; issues: { sec: string; n: number; problem: string; fixed: boolean }[] };
          Object.assign(out, r.content);
          const nm: Record<string, string> = { guide: 'Guide', vocab: 'Vocab', quiz: 'Quiz', wr: 'WRT', sdlg: 'SPK 대화', ssent: 'SPK 문장', coverage: '커버리지', scenario: 'SPK 시나리오' };
          const fx = r.issues.filter((i) => i.fixed), rest = r.issues.filter((i) => !i.fixed);
          review = r.issues.length ? `검수: ${r.issues.length}건 발견, ${fx.length}건 자동 수정.` + (rest.length ? ' 확인 필요: ' + rest.map((i) => `${nm[i.sec] ?? i.sec}${i.n ? ' ' + i.n + '번' : ''} ${i.problem}`).join(' / ') : '') : '검수: 문제를 찾지 못했어요.';
        } catch (e) { review = '검수는 건너뛰었어요: ' + (e as Error).message; }
      }
      const g = (out.guide ?? {}) as { en?: string; ko?: string };
      const lists: Record<string, unknown[]> = { ...(old.lists ?? {}) };
      if (has('vocab') && ok('Guide·Vocab')) lists.vocab = (out.vocab as unknown[]) ?? []; if (has('quiz') && ok('Quiz')) lists.quiz = (out.quiz as unknown[]) ?? [];
      if (has('wr') && ok('WRT Report')) lists.wr = (out.wr as unknown[]) ?? []; if (has('ssent') && ok('SPK Model') && out.ssent) lists.ssent = out.ssent as unknown[]; if (has('sdlg') && ok('SPK')) lists.sdlg = (out.sdlg as unknown[]) ?? [];
      const content = { ...(row?.content ?? {}), guide: has('guide') && ok('Guide·Vocab') ? { video: old.guide?.video ?? '', en: g.en ?? '', ko: g.ko ?? '' } : (old.guide ?? { video: '', en: '', ko: '' }), lists };
      const a = (has('guide') || has('vocab') || has('quiz')) ? { theme } : null;
      const fill: Record<string, unknown> = a ? { genre } : {}; const filled: string[] = [];
      const put = (col: string, label: string, v: unknown) => { if (v && !(row as Record<string, unknown> | null)?.[col]) { fill[col] = v; filled.push(label); } };
      put('theme', 'Theme', a?.theme); if (has('info')) { put('author', 'Author', inf?.author); put('publisher', 'Publisher', inf?.publisher); put('pages', 'Pages', /^\d{1,4}$/.test(inf?.pages ?? '') ? +inf!.pages! : 0); put('year', 'Year', /^\d{4}$/.test(inf?.year ?? '') ? +inf!.year : 0); }
      if ((has('scn') || has('ssent')) && ok('SPK 시나리오') && out.scenario) { const { error: se } = await supabase.from('book_scenarios').upsert({ code: b.code, scenario: out.scenario, updated_at: new Date().toISOString() }); if (se) failed.push('SPK 시나리오 저장: ' + se.message); }
      const { error } = await supabase.from('catalog_books').update({ ...fill, content, updated_at: new Date().toISOString() }).eq('code', b.code);
      if (error) throw new Error(error.message);
      if (jobs.length && failed.length < jobs.length) setDone((d) => new Set(d).add(b.code));
      if (!failed.length && review) setMsg({ t: 'ok', s: '컨텐츠를 만들었어요. ' + review + modelNote + (countNotes.length ? ' 개수 확인: ' + countNotes.join(' / ') + '.' : ''), keep: true });
      if (failed.length) setMsg({ t: 'err', s: (failed.length < jobs.length ? '일부만 만들었어요. 실패한 항목: ' : '컨텐츠를 만들지 못했어요: ') + failed.join(' / ') + (failed.length < jobs.length ? ' — 실패한 항목만 선택해서 다시 생성해 주세요.' : '') + (review ? ' ' + review : '') + modelNote, keep: true });
    } catch (e) { setMsg({ t: 'err', s: '컨텐츠를 만들지 못했어요: ' + (e as Error).message }); } finally { setBusy(''); setGenCode(''); }
  }
  async function importFile(file?: File) {
    if (!file) return;
    try {
      const arr = JSON.parse(await file.text()) as { code: string; text?: string; summary?: Partial<Sum>; confidence?: Conf }[]; if (!Array.isArray(arr) || !arr.every((o) => o.code)) throw new Error('code 가 있는 목록이어야 해요');
      if (offline) throw new Error('서버에 연결된 상태에서만 가져올 수 있어요');
      let n = 0; for (const o of arr) { const { error } = await supabase.from('book_summaries').upsert({ code: o.code, book_text: o.text ?? '', summary: fix(o.summary), confidence: o.confidence ?? '', updated_at: new Date().toISOString() }, { onConflict: 'code' }); if (error) throw new Error(`${o.code}: ${error.message}`); n++; }
      await loadList(); setMsg({ t: 'ok', keep: true, s: `${n}권을 가져왔어요.` });
    } catch (e) { setMsg({ t: 'err', s: '가져오지 못했어요: ' + (e as Error).message }); }
  }

  /** 저장된 요약에서 핵심 사건 3~5개를 (다시) 고른다 */
  async function regenEvents() {
    if (!book || busy) return; if (offline) return setMsg({ t: 'err', s: '서버에 연결된 상태에서만 만들 수 있어요.' });
    if (!text || !hasSum(sum)) return setMsg({ t: 'err', s: '먼저 Book Text와 요약을 만들어 주세요.' });
    if (sum.coreEvents?.items?.length && !window.confirm('이미 골라 둔 핵심 사건이 있어요. 새로 고르면 바뀌어요. 계속할까요?')) return;
    setBusy('핵심 사건을 고르는 중…');
    try {
      const { data, error } = await supabase.functions.invoke('book-summary', { body: { mode: 'events', title: book.title, series: book.series, level: book.level, lexile: book.lexile, genre: book.genre === 'Nonfiction' ? 'Nonfiction' : 'Fiction', text: sentences(text), summary: sum } });
      if (error) throw new Error(await fnError(error));
      const ce = (data as { coreEvents?: CoreEvents })?.coreEvents; if (!ce?.items?.length) throw new Error('핵심 사건을 받지 못했어요');
      const next = { ...sum, coreEvents: ce }; if (await persist(book.code, { text, sum: next, conf, audio, pf })) { setSum(next); setMsg({ t: 'ok', s: `핵심 사건 ${ce.items.length}개를 골랐어요.${ce.issues.length ? ' (확인할 점 ' + ce.issues.length + '건)' : ''}` }); }
    } catch (er) { setMsg({ t: 'err', s: (er as Error).message }); } finally { setBusy(''); }
  }
  const series = useMemo(() => [...new Set(books.map((b) => b.series).filter(Boolean))].sort(), [books]);
  const list = useMemo(() => { const q = ap.q.trim().toLowerCase(); const s = ap.series.trim().toLowerCase();
    return books.filter((b) => (!ap.level || b.level === ap.level) && (!s || b.series.toLowerCase().includes(s)) && (!q || (b.title + b.code).toLowerCase().includes(q)) && (!ap.conf || meta[b.code]?.confidence === ap.conf)); }, [books, meta, ap]);
  const pages = Math.max(1, Math.ceil(list.length / size)); const cur = Math.min(page, pages); const rows = list.slice((cur - 1) * size, cur * size);
  const e = edit; const shown = e ?? sum;
  const go = (a: number, b: number) => { setFocus([a, b]); setTextPop(sentences(text)); };
  /** 문장 목록(보기/편집) */
  const lst = (title: string, key: 'relations' | 'clues' | 'quotes' | 'vocab' | 'patterns' | 'themes' | 'details' | 'events', rows = 6, always = true) => {
    const v = shown[key]; if (!always && !e && !v.length) return null;
    return <><h4>{title}</h4>{e ? <textarea rows={rows} placeholder="한 줄에 하나씩 (끝의 [L12] 는 근거 줄 번호)" value={lines(e[key])} onChange={(ev) => setEdit({ ...e, [key]: toLines(ev.target.value) })} />
      : v.length ? <ul>{v.map((x, i) => <li key={i}><Ev s={x} go={go} /></li>)}</ul> : <span className="muted">-</span>}</>;
  };

  return (
    <div className="mf-page bs">
      <div className="band"><form className="wrap" style={{ display: 'contents' }} onSubmit={(ev) => { ev.preventDefault(); setAp(f); setPage(1); }}>
        <div className="wrap" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', paddingBlock: 14 }}>
          <select value={f.level} onChange={(ev) => setF({ ...f, level: ev.target.value })}><option value="">Book Level(전체)</option>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select>
          <input list="bs-series" placeholder="Series" value={f.series} onChange={(ev) => setF({ ...f, series: ev.target.value })} /><datalist id="bs-series">{series.map((s) => <option key={s} value={s} />)}</datalist>
          <input type="text" placeholder="Book title" value={f.q} onChange={(ev) => setF({ ...f, q: ev.target.value })} />
          <select value={f.conf} onChange={(ev) => setF({ ...f, conf: ev.target.value })}><option value="">Confidence(전체)</option><option>HIGH</option><option>MEDIUM</option><option>LOW</option></select>
          <button className="btn-search" type="submit">Search</button>
        </div></form></div>
      {promptOpen && <PromptPopup onClose={() => setPromptOpen(false)} />}
      {genSel && <GenPick title={genSel.title} again={done.has(genSel.code)} onClose={() => setGenSel(null)} onGo={(sel) => { const b = genSel; setGenSel(null); void genContent(b, sel); }} />}
      {busy && <div className="bs-busy bs-busy-top" role="status" aria-live="polite"><i className="bs-spin" /><span>{busy}</span><small>끝날 때까지 화면을 닫지 마세요</small><div className="bs-bar"><b /></div></div>}
      {msg && (msg.t === 'err' || msg.keep) && <div className="bs-msg" data-t={msg.t}>{msg.s}</div>}
      {offline && <div className="bs-msg" data-t="warn">서버(catalog_books)를 읽지 못해 예시 3권만 보여 줘요. 이 상태에서는 만들거나 저장할 수 없어요.</div>}
      <div className="bs-split">
        <section className="bs-left">
          <div className="listhead"><div className="cnt">총 <b>{list.length}</b>건 검색되었습니다.</div>
            <div style={{ display: 'flex', gap: 8 }}><button type="button" className="bs-gen-prompt" onClick={() => setPromptOpen(true)}>✎ AI 생성 프롬프트</button><button type="button" className="bs-ai" disabled={!!busy} onClick={genAll}>✦ 전체 AI 생성</button>
              <label className="btn-new acad-new" style={{ cursor: 'pointer' }}>⭱ Import<input type="file" accept=".json,application/json" hidden onChange={(ev) => { importFile(ev.target.files?.[0]); ev.target.value = ''; }} /></label></div></div>
          <div className="tablebox"><table className="bs-t"><thead><tr><th>No.</th><th>Code</th><th>Title</th><th>Level</th><th>Lexile</th><th>Text</th><th>Summary</th><th>Confidence</th><th>컨텐츠 생성</th></tr></thead><tbody>
            {rows.length ? rows.map((b, i) => { const m = meta[b.code]; return (
              <tr key={b.code} className={b.code === sel ? 'sel' : ''} onClick={() => open(b.code)}>
                <td>{(cur - 1) * size + i + 1}</td><td>{b.code}</td><td className="l">{b.title}</td><td>{b.level}</td><td>{b.lexile ?? '-'}</td>
                <td><span className={m?.has_text ? 'bc-dot on' : 'bc-dot'}>{m?.has_text ? '●' : '○'}</span></td><td><span className={m?.has_sum ? 'bc-dot on' : 'bc-dot'}>{m?.has_sum ? '●' : '○'}</span></td><td>{m?.confidence ? <span className={`bs-conf ${m.confidence}`}>{m.confidence}</span> : <span className="muted">-</span>}</td>
                <td onClick={(ev) => ev.stopPropagation()}><button type="button" className="bs-gen" disabled={!!busy || !m?.has_sum} title={m?.has_sum ? '' : '먼저 Book Summary를 만들어 주세요'} onClick={() => setGenSel(b)}>{genCode === b.code ? <><i className="bs-spin sm" /> 생성 중…</> : done.has(b.code) ? '다시 생성' : 'AI 생성'}</button></td></tr>); })
              : <tr className="empty"><td colSpan={9}>검색 결과가 없습니다.</td></tr>}</tbody></table></div>
          <div className="bs-pager"><select value={size} onChange={(ev) => { setSize(+ev.target.value); setPage(1); }}>{[20, 50, 100].map((n) => <option key={n} value={n}>{n}개씩 보기</option>)}</select>
            <div className="pg"><button type="button" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>‹</button><span>{cur} / {pages}</span><button type="button" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>›</button></div></div>
        </section>
        <section className="bs-right">
          {!book ? <div className="bs-none">왼쪽 목록에서 책을 선택해 주세요.</div> : (<>
            <div className="bs-rh">Content Summary</div>
            
            <div className="bs-body">
              <div className="bs-title"><b>{book.title}</b><span>{book.series || '-'} · {book.level}{book.lexile ? ` · Lexile ${book.lexile}` : ''}</span></div>
              <div className="bs-textbar">
                <label className={`bs-btn ${busy ? 'dis' : ''}`}>음원 업로드<input type="file" accept="audio/*" multiple hidden disabled={!!busy} onChange={(ev) => { pick(ev.target.files); ev.target.value = ''; }} /></label>
                <button type="button" className="bs-btn teal" disabled={!!busy || !files.length} onClick={analyze}>분석</button>
                {text && <button type="button" className="bs-btn" onClick={() => setTextPop(sentences(text))}>Book Text 보기</button>}
                <span className="bs-aud">{busy ? <b>{busy}</b> : files.length ? `올린 음원 ${files.length}개: ${files.map((x) => x.name).join(', ')} — [분석]을 누르면 Book Text와 요약을 만들어요.` : audio ? `분석한 음원: ${audio}${pf.sttModel ? ` · 변환 모델: ${pf.sttModel}` : ''}` : '음원을 올리고 [분석]을 누르면 Book Text와 요약을 만들어요. 음원이 여러 개면 한꺼번에 선택하세요(파일 이름 순서대로 이어 붙여요).'}</span>
              </div>
              <h4>Confidence</h4>
              {e ? <select value={editConf} onChange={(ev) => setEditConf(ev.target.value as Conf)}><option value="">-</option><option>HIGH</option><option>MEDIUM</option><option>LOW</option></select> : conf ? <span className={`bs-conf ${conf}`}>{conf}</span> : <span className="muted">-</span>}{!e && conf && conf !== 'HIGH' && shown.confReason && <p className="bs-confwhy">{shown.confReason}</p>}
              {shown.info && <><h4>Book Info <small className="muted">웹에서 확인한 책 정보 · 줄거리에는 쓰지 않아요</small></h4><div className="bs-info">
                {([['제목', shown.info.title], ['저자', shown.info.author], ['삽화', shown.info.illustrator], ['출간', shown.info.year], ['출판사', shown.info.publisher], ['시리즈', [shown.info.series, shown.info.seriesOrder].filter(Boolean).join(' · ')], ['레벨', shown.info.readingLevel], ['쪽수', shown.info.pages ?? '']] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><span>{k}</span>{v}</div>)}
                {shown.info.note && <div className="note">{shown.info.note}</div>}
                {shown.info.sources.length > 0 && <div className="src">{shown.info.sources.map((x, i) => <a key={i} href={x.url} target="_blank" rel="noreferrer noopener">{x.title || x.url}</a>)}</div>}</div></>}
              <h4>Book Overview</h4>{e ? <textarea rows={6} value={e.overview} onChange={(ev) => setEdit({ ...e, overview: ev.target.value })} /> : <p>{shown.overview ? <Ev s={shown.overview} go={go} /> : <span className="muted">-</span>}</p>}
              <h4>Characters</h4>
              {e ? <>{e.characters.map((c, i) => <div className="bs-card" key={i}><div className="bs-row"><input placeholder="이름" value={c.name} onChange={(ev) => setEdit({ ...e, characters: e.characters.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)) })} />
                <select value={c.role} onChange={(ev) => setEdit({ ...e, characters: e.characters.map((x, j) => (j === i ? { ...x, role: ev.target.value as Char['role'] } : x)) })}><option value="main">main</option><option value="supporting">supporting</option></select>
                <button type="button" onClick={() => setEdit({ ...e, characters: e.characters.filter((_, j) => j !== i) })}>삭제</button></div>
                <textarea rows={4} value={c.desc} onChange={(ev) => setEdit({ ...e, characters: e.characters.map((x, j) => (j === i ? { ...x, desc: ev.target.value } : x)) })} /></div>)}
                <button type="button" className="bs-add" onClick={() => setEdit({ ...e, characters: [...e.characters, { name: '', role: 'supporting', desc: '' }] })}>＋ 인물 추가</button></>
                : shown.characters.length ? shown.characters.map((c, i) => <div className="bs-card" key={i}><div className="bs-ct"><b>{c.name}</b><i>{c.role}</i></div><p><Ev s={c.desc} go={go} /></p></div>) : <span className="muted">-</span>}
              {lst('Relationships', 'relations', 5, false)}
              <h4>Plot Summary</h4>
              {(['beginning', 'middle', 'end'] as const).map((k) => <div key={k}><h5>{k[0].toUpperCase() + k.slice(1)}</h5>{e ? <textarea rows={5} value={e.plot[k]} onChange={(ev) => setEdit({ ...e, plot: { ...e.plot, [k]: ev.target.value } })} /> : <p>{shown.plot[k] ? <Ev s={shown.plot[k]} go={go} /> : <span className="muted">-</span>}</p>}</div>)}
              {(e || shown.problem.problem || shown.problem.solution || shown.problem.attempts.length > 0) && <><h4>Problem &amp; Solution</h4>
                {e ? <><h5>Problem</h5><textarea rows={3} value={e.problem.problem} onChange={(ev) => setEdit({ ...e, problem: { ...e.problem, problem: ev.target.value } })} />
                  <h5>Attempts (한 줄에 하나씩)</h5><textarea rows={5} value={lines(e.problem.attempts)} onChange={(ev) => setEdit({ ...e, problem: { ...e.problem, attempts: toLines(ev.target.value) } })} />
                  <h5>Solution</h5><textarea rows={3} value={e.problem.solution} onChange={(ev) => setEdit({ ...e, problem: { ...e.problem, solution: ev.target.value } })} /></>
                  : <><h5>Problem</h5><p>{shown.problem.problem ? <Ev s={shown.problem.problem} go={go} /> : <span className="muted">-</span>}</p>
                    {shown.problem.attempts.length > 0 && <><h5>Attempts</h5><ol>{shown.problem.attempts.map((x, i) => <li key={i}><Ev s={x} go={go} /></li>)}</ol></>}
                    <h5>Solution</h5><p>{shown.problem.solution ? <Ev s={shown.problem.solution} go={go} /> : <span className="muted">-</span>}</p></>}</>}
              <h4>Core Events (핵심 사건){!e && <button type="button" className="bs-add" disabled={!!busy || !text} style={{ marginLeft: 10 }} onClick={regenEvents}>{shown.coreEvents?.items?.length ? '다시 고르기' : '핵심 사건 만들기'}</button>}</h4>
              {e ? <>{(e.coreEvents?.items ?? []).map((x, i) => { const ce0 = e.coreEvents ?? emptyCE(); const setItems = (items: CoreEvent[]) => setEdit({ ...e, coreEvents: { ...ce0, items: items.map((y, k) => ({ ...y, id: `E${k + 1}` })) } });
                const upd = (patch: Partial<CoreEvent>) => setItems(ce0.items.map((y, j) => (j === i ? { ...y, ...patch } : y)));
                return <div className="bs-card" key={i}><div className="bs-row"><b>{x.id}</b>
                  <select value={x.kind} onChange={(ev) => upd({ kind: ev.target.value })}>{CE_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
                  <input type="number" min={1} style={{ width: 70 }} title="근거 시작 줄" value={x.lines[0]} onChange={(ev) => upd({ lines: [Number(ev.target.value) || 1, x.lines[1]] })} />~<input type="number" min={1} style={{ width: 70 }} title="근거 끝 줄" value={x.lines[1]} onChange={(ev) => upd({ lines: [x.lines[0], Number(ev.target.value) || 1] })} />
                  <input type="number" min={1} max={5} style={{ width: 60 }} title="중요도(1이 가장 중요)" value={x.rank} onChange={(ev) => upd({ rank: Number(ev.target.value) || 1 })} />
                  <button type="button" onClick={() => setItems(ce0.items.filter((_, j) => j !== i))}>삭제</button></div>
                  <textarea rows={2} placeholder="이 사건을 한 문장으로(영어, 원문에 있는 사실만)" value={x.en} onChange={(ev) => upd({ en: ev.target.value })} />
                  <input placeholder="한국어" value={x.ko} onChange={(ev) => upd({ ko: ev.target.value })} /></div>; })}
                <button type="button" className="bs-add" onClick={() => { const ce0 = e.coreEvents ?? emptyCE(); setEdit({ ...e, coreEvents: { ...ce0, items: [...ce0.items, { id: `E${ce0.items.length + 1}`, en: '', ko: '', lines: [1, 1], kind: 'stage', rank: ce0.items.length + 1 }] } }); }}>＋ 사건 추가</button></>
                : shown.coreEvents?.items?.length ? <><ol className="bs-core">{shown.coreEvents.items.map((x) => <li key={x.id}><b>{x.id}</b> <i>{x.kind}</i> · 중요도 {x.rank} · <button type="button" className="bs-ev" title="Book Text에서 이 줄 보기" onClick={() => go(x.lines[0], x.lines[1])}>L{x.lines[0]}-{x.lines[1]}</button><br />{x.en}{x.ko && <><br /><span className="muted">{x.ko}</span></>}</li>)}</ol>
                  <p className="muted">레벨별로 B·I는 4개, A는 5개까지 컨텐츠 생성에 써요. 모자라면 중요도가 낮은 것부터 빠져요.</p>
                  {!shown.coreEvents.complete && <p style={{ color: '#b45309' }}>⚠ {shown.coreEvents.note || '원문이 이야기 끝까지 오지 않은 것 같아요'}</p>}
                  {shown.coreEvents.issues.length > 0 && <details className="bs-rep"><summary>확인할 점 {shown.coreEvents.issues.length}건</summary><ul>{shown.coreEvents.issues.map((x, i) => <li key={i}>{x}</li>)}</ul></details>}</>
                  : <span className="muted">아직 고르지 않았어요. [핵심 사건 만들기]를 눌러 주세요.</span>}
              {lst('Key Events', 'events', 12)}
              {lst('Clues & Reasoning', 'clues', 6, false)}
              <h4>Settings</h4>
              {e ? <>{e.settings.map((c, i) => <div className="bs-card" key={i}><div className="bs-row"><input placeholder="장소 이름" value={c.name} onChange={(ev) => setEdit({ ...e, settings: e.settings.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)) })} /><button type="button" onClick={() => setEdit({ ...e, settings: e.settings.filter((_, j) => j !== i) })}>삭제</button></div>
                <textarea rows={3} value={c.desc} onChange={(ev) => setEdit({ ...e, settings: e.settings.map((x, j) => (j === i ? { ...x, desc: ev.target.value } : x)) })} /></div>)}
                <button type="button" className="bs-add" onClick={() => setEdit({ ...e, settings: [...e.settings, { name: '', desc: '' }] })}>＋ 장소 추가</button></>
                : shown.settings.length ? shown.settings.map((c, i) => <div className="bs-card" key={i}><div className="bs-ct"><b>{c.name}</b></div><p><Ev s={c.desc} go={go} /></p></div>) : <span className="muted">-</span>}
              {lst('Themes', 'themes', 4)}
              {lst('Memorable Details', 'details', 10)}
              {lst('Key Quotes', 'quotes', 8, false)}
              {lst('Vocabulary', 'vocab', 8, false)}
              {lst('Sentence Patterns', 'patterns', 5, false)}
              {shown.textIssues.length > 0 && <><h4>Text Issues <small className="muted">원문에서 의심되는 줄 — Book Text에서 고치면 정확해져요</small></h4>
                {e ? <textarea rows={4} value={lines(e.textIssues)} onChange={(ev) => setEdit({ ...e, textIssues: toLines(ev.target.value) })} /> : <ul>{shown.textIssues.map((x, i) => <li key={i}><Ev s={x.replace(/\bL(\d+)\b/g, '[L$1]')} go={go} keep /></li>)}</ul>}</>}
              {(shown.report || pf.cleanup || pf.files?.length || pf.audioCheck?.length) && <details className="bs-rep" open={!!pf.cleanup || !!pf.audioCheck?.some((c) => c.flags.length)}><summary>검증 리포트{shown.report ? ` — ${shown.report.checked}개 확인 · 고침 ${shown.report.fixed.length} · 삭제 ${shown.report.removed.length} · 추가 ${shown.report.added.length}${shown.report.skipped ? ` · 적용 못 함 ${shown.report.skipped}` : ''}` : ''}{pf.cleanup && <span className="bs-cutflag"> · 자동 정리 1건</span>}</summary>
                {pf.clean && <div className="bs-cut"><b>원문 정제{pf.clean.removed.length ? ` · 이야기가 아닌 ${pf.clean.removed.length}줄을 뺐어요` : ''}</b>{pf.clean.title && <span style={{ color: '#b42318' }}>⚠ {pf.clean.title.note}</span>}{pf.clean.removed.length > 0 && <details><summary>뺀 줄 보기</summary>{pf.clean.removed.map((r, i) => <div key={i}><small className="muted">[{r.why}]</small> {r.text}</div>)}</details>}</div>}
                {pf.cleanup && <div className="bs-cut"><b>자동 정리 · 같은 낭독이 두 번 들어 있어 뒤쪽을 뺐어요</b><span>원문 L{pf.cleanup.from}–L{pf.cleanup.to} ({pf.cleanup.count}줄)이 앞부분과 같아서 Book Text에서 뺐어요. 음원에 같은 글이 두 번 읽혀 있을 때 퀴즈에서 같은 문장이 중복으로 뽑히는 걸 막기 위해서예요.</span>{pf.cleanup.preview.map((x, i) => <code key={i}>{x}</code>)}<button type="button" onClick={restoreCut} disabled={!!busy}>되돌리기</button></div>}
                {pf.audioCheck && pf.audioCheck.length > 0 && (() => { const mm = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; const bad = pf.audioCheck.filter((c) => c.flags.length); return <div className={bad.length ? 'bs-cut' : 'bs-ok'}>
                  <b>변환 점검 · {bad.length ? `의심 구간 ${bad.reduce((a, c) => a + c.flags.length, 0)}곳 — 음원 그 부분을 들어 보세요` : '글이 빠진 곳은 없어 보여요'}</b>
                  <span>음원 {pf.audioCheck.length}개 · 총 {mm(pf.audioCheck.reduce((a, c) => a + c.secs, 0))} · {pf.audioCheck.reduce((a, c) => a + c.words, 0)}단어 (분당 평균 {Math.round((pf.audioCheck.reduce((a, c) => a + c.words, 0) / Math.max(1, pf.audioCheck.reduce((a, c) => a + c.secs, 0))) * 60)}단어). 구간마다 말하는 속도와 글 양을 비교한 결과예요.</span>
                  {bad.map((c) => c.flags.map((f, i) => <code key={c.name + i}>{c.name} {mm(f.from)}–{mm(f.to)} · {f.words}단어(분당 {f.wpm}) · {f.why}</code>))}</div>; })()}
                {pf.files && pf.files.length > 0 && <div className="bs-files"><b>음원 파일 ↔ 원문 줄</b> <small className="muted">분석할 때 기준(Book Text를 고치면 달라질 수 있어요)</small><div>{pf.files.map((f, i) => { const cut = !!pf.cleanup && f.from >= pf.cleanup.from; const part = !cut && !!pf.cleanup && f.to >= pf.cleanup.from; return <span key={i} className={cut ? 'cut' : part ? 'part' : ''}><b>{f.name}</b> {f.from ? `L${f.from}–${f.to}` : '글자 없음'}{cut ? ' · 뺌' : part ? ' · 일부 뺌' : ''}</span>; })}</div></div>}
                {shown.report && <>{shown.report.verdict && <p className="v">{shown.report.verdict}</p>}
                {shown.report.fixed.map((x, i) => <div key={'f' + i} className="rp"><b>고침 · {x.at}</b><del><Ev s={x.was} go={go} keep /></del><ins><Ev s={x.now} go={go} keep /></ins><small>{x.why}</small></div>)}
                {shown.report.removed.map((x, i) => <div key={'r' + i} className="rp"><b>삭제 · {x.at}</b><del><Ev s={x.was} go={go} keep /></del><small>{x.why}</small></div>)}
                {shown.report.added.map((x, i) => <div key={'a' + i} className="rp"><b>추가 · {x.at}</b><ins><Ev s={x.now} go={go} keep /></ins><small>{x.why}</small></div>)}
                {!shown.report.fixed.length && !shown.report.removed.length && !shown.report.added.length && <p className="muted">고칠 곳이 없었어요.</p>}</>}</details>}
              {upd && <div className="bs-upd">수정: {dateOf(upd)}</div>}
            </div>
            <div className="bs-foot"><button type="button" className="bs-del" onClick={remove} disabled={!!busy || (!text && !hasSum(sum))}>🗑 삭제</button>
              <div style={{ display: 'flex', gap: 8 }}>{e ? <><button type="button" className="bs-btn" onClick={() => setEdit(null)}>취소</button><button type="button" className="bs-btn teal" onClick={saveEdit}>저장</button></>
                : <><button type="button" className="bs-btn" disabled={!!busy || !text} onClick={regen}>{busy ? '⏳ 진행 중…' : '↻ 재생성'}</button><button type="button" className="bs-btn teal" disabled={!!busy} onClick={() => { setEdit(structuredClone(sum)); setEditConf(conf); }}>✎ 편집</button></>}</div></div>
          </>)}
        </section>
      </div>
      {textPop !== null && <TextPopup title={book?.title ?? ''} text={textPop} focus={focus} pf={pf} onProof={(t) => proofread(book ?? { title: '', series: '', level: '' }, t)} onClose={() => { setTextPop(null); setFocus(null); }} onSave={saveText} />}
    </div>
  );
}

function TextPopup({ title, text, focus, pf, onProof, onClose, onSave }: { title: string; text: string; focus: [number, number] | null; pf: PF; onProof: (t: string) => Promise<{ canonical: PF['canonical']; fixes: Fix[] }>; onClose: () => void; onSave: (t: string, pf: PF) => void }) {
  const [t, setT] = useState(text); const [p, setP] = useState<PF>(pf); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [showApplied, setShowApplied] = useState(false); const ta = useRef<HTMLTextAreaElement>(null);
  /** 근거 [L12] 를 눌러 열면 그 줄(들)을 선택해서 보여 준다 — 줄 번호 = 비어 있지 않은 줄의 순서 */
  useEffect(() => { if (!focus || !ta.current) return; const el = ta.current; const ls: [number, number][] = []; let o = 0; for (const ln of text.split('\n')) { if (ln.trim()) ls.push([o, o + ln.length]); o += ln.length + 1; }
    const a = ls[Math.min(focus[0], ls.length) - 1], z = ls[Math.min(Math.max(focus[1], focus[0]), ls.length) - 1]; if (!a || !z) return;
    el.focus(); el.setSelectionRange(a[0], z[1]); el.scrollTop = Math.max(0, (a[0] / Math.max(1, text.length)) * el.scrollHeight - el.clientHeight / 2); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = t !== text || JSON.stringify(p) !== JSON.stringify(pf);
  const close = () => { if (!dirty || window.confirm('저장하지 않은 변경이 있어요. 닫을까요?')) onClose(); };
  useEffect(() => { const h = (ev: KeyboardEvent) => { if (ev.key === 'Escape') close(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); });
  async function check() {
    setBusy(true); setErr('');
    try { const r = await onProof(t); const a = applyProof(t, r.fixes); setT(a.text); setP({ ...p, applied: [...p.applied, ...a.applied], pending: a.pending, canonical: r.canonical }); if (!a.applied.length && !a.pending.length) setErr('고칠 곳을 찾지 못했어요.'); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  const apply = (f: Fix) => { setT(replaceAll(t, f.find, f.replace)); setP({ ...p, applied: [...p.applied, f], pending: p.pending.filter((x) => x !== f) }); };
    /** 글 속에서 find 가 나오는 모든 위치 */
  const where = (f: Fix) => { const r: number[] = []; let i = t.indexOf(f.find); while (i >= 0) { r.push(i); i = t.indexOf(f.find, i + f.find.length); } return r; };
  const lineAt = (i: number) => { const s0 = t.lastIndexOf('\n', i - 1) + 1; const e0 = t.indexOf('\n', i); return [s0, e0 < 0 ? t.length : e0] as const; };
  /** 본문에서 그 위치를 선택하고 그 근처로 스크롤 */
  const goto = (f: Fix, i: number) => { const el = ta.current; if (!el) return; el.focus(); el.setSelectionRange(i, i + f.find.length); el.scrollTop = Math.max(0, (i / Math.max(1, t.length)) * el.scrollHeight - el.clientHeight / 2); };
  const applyOne = (f: Fix, i: number) => { setT(t.slice(0, i) + f.replace + t.slice(i + f.find.length)); setP({ ...p, applied: p.applied.includes(f) ? p.applied : [...p.applied, f] }); };
  const skip = (f: Fix) => setP({ ...p, pending: p.pending.filter((x) => x !== f) });
  const cn = p.canonical;
  return (
    <div className="bs-pop" role="dialog" aria-modal="true">
      <div className="bs-pbox">
        <div className="bs-ph"><b>Book Text</b><span>{title}</span><button type="button" aria-label="닫기" onClick={close}>✕</button></div>
        <textarea ref={ta} className="bs-ptext" value={t} onChange={(ev) => setT(ev.target.value)} spellCheck={false} />
        {(cn?.title || p.applied.length > 0 || p.pending.length > 0 || err) && <div className="bs-proof">
          {cn?.title && <div className="bs-canon">웹에서 확인한 정보: <b>{cn.title}</b>{cn.author ? ` · ${cn.author}` : ''}{cn.characters?.length ? ` · 인물: ${cn.characters.join(', ')}` : ''}</div>}
          {err && <div className="bs-perr">{err}</div>}
          {p.applied.length > 0 && <div><button type="button" className="bs-link" onClick={() => setShowApplied(!showApplied)}>{showApplied ? '▾' : '▸'} 자동으로 고친 곳 {p.applied.length}건</button>
            {showApplied && p.applied.map((f, i) => <div className="bs-fix done" key={i}><code>{f.find}</code> → <code>{f.replace}</code><small>{f.reason}{f.source ? ` · ${f.source}` : ''}</small></div>)}</div>}
          {p.pending.some((f) => t.includes(f.find)) && <div><b className="bs-ptitle">확인이 필요한 곳 {p.pending.filter((f) => t.includes(f.find)).length}건 <small className="muted">— 문장을 보고 맞는 곳만 적용하세요</small></b>
            {p.pending.filter((f) => t.includes(f.find)).map((f, k) => { const at = where(f); return (
              <div className="bs-fix" key={k}><div className="bs-fx">
                <div><code>{f.find}</code> → <code>{f.replace}</code> <small>{at.length}곳 · {f.reason}{f.source ? ` · ${f.source}` : ''}</small></div>
                {at.slice(0, 5).map((i) => { const [a, b] = lineAt(i); const pa = a > 0 ? lineAt(a - 1) : null; const nb = b < t.length ? lineAt(b + 1) : null; return (
                  <div className="bs-ctx" key={i}>
                    {pa && <div className="dim">{t.slice(pa[0], pa[1])}</div>}
                    <div><span>{t.slice(a, i)}</span><mark>{f.find}</mark><span>{t.slice(i + f.find.length, b)}</span></div>
                    {nb && <div className="dim">{t.slice(nb[0], nb[1])}</div>}
                    <span className="bs-fb"><button type="button" onClick={() => goto(f, i)}>위치 보기</button><button type="button" onClick={() => applyOne(f, i)}>이 곳만 적용</button></span>
                  </div>); })}
                {at.length > 5 && <small className="muted">… 외 {at.length - 5}곳 (모두 적용을 누르면 함께 바뀌어요)</small>}
              </div>
              <span className="bs-fb" style={{ flexDirection: 'column' }}><button type="button" onClick={() => apply(f)}>모두 적용</button><button type="button" onClick={() => skip(f)}>무시</button></span></div>); })}
          </div>}
        </div>}
        <div className="bs-pf"><span className="hint">{t.trim() ? t.trim().split(/\s+/).length : 0} words — 음원에서 변환한 글이에요. 틀린 곳은 고쳐서 저장할 수 있어요.</span>
          <div style={{ display: 'flex', gap: 8 }}><button type="button" className="bs-btn" disabled={busy} onClick={check}>{busy ? '검사 중…' : '🔎 교정 검사'}</button><button type="button" className="bs-btn" onClick={close}>닫기</button><button type="button" className="bs-btn teal" disabled={!dirty} onClick={() => onSave(t, { ...p, pending: p.pending.filter((f) => t.includes(f.find)) })}>저장</button></div></div>
      </div>
    </div>
  );
}

/** [AI 생성]이 쓰는 프롬프트를 보여 주고 고칠 수 있게 하는 창. 저장하면 다음 생성부터 바로 쓰인다(비워 두거나 기본값이면 서버 기본 프롬프트 사용). */
const PROMPT_BOXES: [string, string, string][] = [
  ['content.common', '① 공통 규칙', '모든 항목에 적용되는 규칙: 사용할 근거(Summary·원문), 사실만 쓰기, 레벨별 난이도, 한국어 품질.'],
  ['content.a', '② Guide · Vocab · Quiz', '첫 번째 호출: Info(Genre·Theme)와 Guide, Vocab, Quiz를 만드는 지시와 출력 형식.'],
  ['content.b', '③ WRT Report', '두 번째 호출: WRT Report(질문 프레임, 하나의 Book Report로 이어지는 답변, 레벨별 Starter·Hint)를 만드는 지시와 출력 형식.'],
  ['content.spk', '④ SPK 대화문 · SPK Sentence', 'WRT와 함께 요청될 때 ③ 뒤에 붙는 지시: SPK 대화문(sdlg)과 SPK Sentence(ssent).'],
  ['content.scn', '⑤ SPK 시나리오 (AI 토론용)', 'AI 선생님과 학생이 나누는 토론의 계획(턴 구성, 질문·모델 답·힌트).'],
  ['content.mdl', '⑥ SPK Model (모델 대화)', '시나리오를 바탕으로 학생이 읽고 따라 말하는 모델 대화를 만드는 지시.'],
  ['content.review', '⑦ 검수 (AI 검수·보정)', '생성된 콘텐츠를 원문과 대조해 문제를 찾고 고치는 검수자 지시. 코드가 이미 검사하는 항목(길이·개수·보기 겹침 등)은 넣지 않아요.'],
];
const GEN_ITEMS: [string, string][] = [['info', 'Info (저자·출판사·연도·쪽수)'], ['guide', 'Guide'], ['vocab', 'Vocab'], ['quiz', 'Quiz'], ['wr', 'WRT Report'], ['ssent', 'SPK Model (시나리오의 모델 대화)'], ['scn', 'SPK 시나리오(AI 토론용)']];
function GenPick({ title, again, onClose, onGo }: { title: string; again: boolean; onClose: () => void; onGo: (s: Set<string>) => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set(GEN_ITEMS.map((x) => x[0])));
  const tg = (k: string) => setSel((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const all = sel.size === GEN_ITEMS.length;
  return (<div className="bs-pop" role="dialog" aria-modal="true" onClick={onClose}><div className="bs-pbox bs-genpick" onClick={(e) => e.stopPropagation()}>
    <h3>『{title}』 {again ? '다시 생성' : 'AI 생성'}</h3><p className="muted">만들 항목을 선택하세요. 기본은 전체입니다.</p>
    <label className="bs-gp-all"><input type="checkbox" checked={all} onChange={() => setSel(all ? new Set() : new Set(GEN_ITEMS.map((x) => x[0])))} /> 전체</label>
    {GEN_ITEMS.map(([k, l]) => <label key={k}><input type="checkbox" checked={sel.has(k)} onChange={() => tg(k)} /> {l}</label>)}
    <div className="bs-gp-f"><button type="button" className="bs-btn" onClick={onClose}>취소</button><button type="button" className="bs-btn teal" disabled={!sel.size} onClick={() => onGo(sel)}>{again ? '다시 생성' : '생성'}</button></div></div></div>);
}
function AutoTa({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const r = useRef<HTMLTextAreaElement>(null);
  const fit = () => { const e = r.current; if (e) { e.style.height = 'auto'; e.style.height = e.scrollHeight + 2 + 'px'; } };
  useLayoutEffect(fit, [value]);
  useEffect(() => { window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit); }, []);
  return <textarea ref={r} rows={3} style={{ width: '100%', boxSizing: 'border-box', marginTop: 4, border: '1px solid var(--line)', borderRadius: 4, padding: 10, fontSize: 13, lineHeight: 1.55, fontFamily: 'ui-monospace,Menlo,Consolas,monospace', overflow: 'hidden', resize: 'none' }} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} />;
}
function PromptPopup({ onClose }: { onClose: () => void }) {
  const [def, setDef] = useState<Record<string, string>>({}); const [val, setVal] = useState<Record<string, string>>({}); const [orig, setOrig] = useState<Record<string, string>>({});
  const [st, setSt] = useState('불러오는 중…'); const [saving, setSaving] = useState(false);
  const [help, setHelp] = useState<[string, string, string, string[]][]>([]); // ⑧ 자동 보정용: [키, 제목, 설명, 꼭 있어야 하는 {자리}]
  useEffect(() => { (async () => {
    const { data, error } = await supabase.functions.invoke('book-content', { body: { mode: 'prompts' } });
    if (error) { setSt('불러오지 못했어요: ' + await fnError(error)); return; }
    const d = data.defaults as Record<string, string>; const c = data.custom as Record<string, string>;
    const hm = (data.helpMeta ?? {}) as Record<string, { title: string; desc: string; vars: string[] }>;
    const hl: [string, string, string, string[]][] = Object.keys(hm).map((n) => ['help.' + n, hm[n].title, hm[n].desc, hm[n].vars]); setHelp(hl);
    const v = Object.fromEntries([...PROMPT_BOXES.map(([k]) => k), ...hl.map(([k]) => k)].map((k) => [k, c[k] ?? d[k]]));
    setDef(d); setVal(v); setOrig(v); setSt('');
  })(); }, []);
  const dirty = JSON.stringify(val) !== JSON.stringify(orig);
  const close = () => { if (!dirty || window.confirm('저장하지 않은 변경이 있어요. 닫을까요?')) onClose(); };
  async function save() {
    const miss = help.filter(([k, , , vars]) => vars.some((x) => !(val[k] ?? '').includes('{' + x + '}'))); // 서버가 값을 채우는 {자리}가 지워졌으면 저장하지 않는다
    if (miss.length) return setSt('저장하지 않았어요: ' + miss.map(([, t, , vars]) => `${t}(${vars.map((x) => '{' + x + '}').join(' ')})`).join(', ') + ' 의 {자리}를 지우면 안 돼요.');
    setSaving(true);
    const rows = [...PROMPT_BOXES.map(([k]) => k), ...help.map(([k]) => k)].map((k) => ({ key: k, body: val[k] === def[k] ? '' : val[k], updated_at: new Date().toISOString() }));
    const { error } = await supabase.from('ai_prompts').upsert(rows, { onConflict: 'key' }); setSaving(false);
    if (error) return setSt('저장하지 못했어요: ' + error.message);
    setOrig(val); setSt('저장했어요. 다음 [AI 생성]부터 적용돼요.');
  }
  return (
    <div className="bs-pop" role="dialog" aria-modal="true"><div className="bs-pbox" style={{ height: 'min(88vh,900px)', width: 'min(1000px,100%)' }}>
      <div className="bs-ph"><b>AI 생성 프롬프트</b><span>[AI 생성] 버튼을 누를 때 AI에게 주는 지시문이에요</span><button type="button" onClick={close}>✕</button></div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '10px 18px' }}>
        <p className="muted" style={{ fontSize: 13, lineHeight: 1.6 }}>AI에게는 이 지시문과 함께 <b>① 그 도서의 Book Summary ② 책 원문(줄 번호 포함) ③ 도서 정보(제목·시리즈·Level·Genre) ④ 레벨·장르에 맞는 WRT 표준 질문 은행</b>이 자동으로 전달돼요. 지시문을 고칠 때 <b>JSON 키 이름(guide, vocab, quiz, wr, ssent, sdlg 등)과 출력 형식은 바꾸지 마세요</b>. 형식이 달라지면 결과를 읽지 못해요.</p>
        {PROMPT_BOXES.map(([k, title, desc]) => (
          <div key={k} style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><b>{title}</b><span className="muted" style={{ fontSize: 12, flex: 1 }}>{desc}</span>
              <button type="button" className="btn-gray bc-sm" disabled={val[k] === def[k]} onClick={() => setVal({ ...val, [k]: def[k] })}>기본값으로</button></div>
            <AutoTa value={val[k] ?? ''} onChange={(v) => setVal({ ...val, [k]: v })} disabled={!def[k]} />
          </div>))}
        {help.length > 0 && <div style={{ marginTop: 18, paddingTop: 10, borderTop: '2px solid var(--line)' }}><b>⑧ 자동 보정용 프롬프트</b><p className="muted" style={{ fontSize: 12, lineHeight: 1.6 }}>생성 직후 문제를 자동으로 고칠 때 쓰는 짧은 지시문이에요. <b>{'{items}'} 처럼 중괄호로 묶인 이름은 서버가 실제 값을 채우는 자리라서 지우거나 바꾸면 안 돼요.</b> 위쪽 줄은 system 문구, <code>=====USER=====</code> 아래는 user 문구예요.</p>
          {help.map(([k, title, desc, vars]) => (
            <div key={k} style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><b>{title}</b><span className="muted" style={{ fontSize: 12, flex: 1 }}>{desc} · 자리: {vars.map((x) => '{' + x + '}').join(' ')}</span>
                <button type="button" className="btn-gray bc-sm" disabled={val[k] === def[k]} onClick={() => setVal({ ...val, [k]: def[k] })}>기본값으로</button></div>
              <AutoTa value={val[k] ?? ''} onChange={(v) => setVal({ ...val, [k]: v })} disabled={!def[k]} />
            </div>))}</div>}
      </div>
      <div className="bs-pf"><span className="muted">{st}</span><span style={{ display: 'flex', gap: 8 }}><button type="button" className="btn-gray" onClick={close}>닫기</button><button type="button" className="bs-ai" disabled={!dirty || saving} onClick={save}>저장</button></span></div>
    </div></div>
  );
}
