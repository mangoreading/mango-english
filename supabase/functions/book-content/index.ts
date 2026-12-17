// Book 컨텐츠 AI 생성: Book Summary(+ 책 원문)를 근거로 Book 컨텐츠 등록 항목을 만든다.
// 본사(hq_admin / hq_editor)만 쓸 수 있다. part 'a' = Guide·Vocab·Quiz, part 'b' = WRT Report·SPK Sentence·SPK 대화문.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { COMMON, TASK_A, TASK_B, TASK_B_SPK, TASK_C, TASK_D, REVIEW, HELP, HELP_META, HELP_SEP, fillT } from './prompts.ts';

const MODEL = Deno.env.get('BOOK_CONTENT_MODEL') ?? Deno.env.get('BOOK_SUMMARY_MODEL') ?? 'claude-sonnet-5-5';
const OPENAI_MODEL = Deno.env.get('OPENAI_TEXT_MODEL') ?? 'gpt-6.2-sol';
const OPENAI_EFFORT = Deno.env.get('OPENAI_REASONING_EFFORT') ?? 'low';
type Ctx = { engine: 'claude' | 'openai'; effort?: string; book?: string; usage: { calls: number; input: number; output: number; reasoning: number; cacheRead: number; cacheWrite: number } }; // 요청마다 따로 쓴다(동시에 여러 요청이 와도 섞이지 않게)
const newCtx = (engine: 'claude' | 'openai'): Ctx => ({ engine, usage: { calls: 0, input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
// 자동 보정용 프롬프트: 관리자 화면에서 고친 값(CUST)이 있으면 그것을, 없으면 prompts.ts 기본값을 쓴다
let CUST: Record<string, string> = {};
const HRAW = (n: string) => CUST['help.' + n] ?? HELP[n];
const HS = (n: string) => HRAW(n).split(HELP_SEP)[0];
const HU = (n: string, v: Record<string, string | number>) => fillT(HRAW(n).split(HELP_SEP)[1] ?? '', v);
const POS = ['NOUN', 'VERB', 'ADJECTIVE', 'ADVERB', 'PREPOSITION', 'PRONOUN', 'CONJUNCTION', 'OTHER'];

const DEFAULTS: Record<string, string> = { 'content.common': COMMON, 'content.a': TASK_A, 'content.b': TASK_B, 'content.spk': TASK_B_SPK.trim(), 'content.scn': TASK_C, 'content.mdl': TASK_D, 'content.review': REVIEW, ...Object.fromEntries(Object.keys(HELP).map((k) => ['help.' + k, HELP[k]])) };

let lastStop = ''; let lastLen = 0; let reqStart = Date.now();
const elapsed = () => Date.now() - reqStart; // 서버 제한(약 150초)을 넘기지 않도록 재시도 전에 경과 시간을 본다
const SYS_BASE = 'You write and check English-learning content for Korean elementary school students from ONE children\'s book, which is given first as BOOK TEXT. Follow the INSTRUCTIONS that come after it. Return JSON only.';
async function callClaude(key: string, rawBody: Record<string, unknown>): Promise<string> {
  const { ctx, effort: effortOv, ...body0 } = rawBody as Record<string, unknown> & { ctx: Ctx; effort?: string };
  let body: Record<string, unknown> = body0;
  // 프롬프트 캐시: 책 원문을 맨 앞(공통 system 다음)에 두고 캐시 표시를 붙인다. 같은 책의 다음 호출들은 이 부분을 10% 값으로 읽는다.
  // 호출마다 다른 지시문(system)은 원문 뒤 user 글로 옮겨, 캐시되는 앞부분이 모든 호출에서 똑같게 한다.
  if (ctx.book && typeof body0.system === 'string' && Array.isArray(body0.messages) && body0.messages.length === 1) {
    const m0 = body0.messages[0] as { content?: unknown }; const pre = `BOOK TEXT:\n${ctx.book}\n\n`;
    if (typeof m0.content === 'string' && m0.content.startsWith(pre)) body = { ...body0, system: SYS_BASE, messages: [{ role: 'user', content: [{ type: 'text', text: pre.trimEnd(), cache_control: { type: 'ephemeral' } }, { type: 'text', text: `INSTRUCTIONS:\n${body0.system}\n\n---\n\n${m0.content.slice(pre.length)}` }] }] };
  }
  const usage = ctx.usage;
  // 일시적인 오류(429 · 5xx · 529 과부하)는 잠깐 쉬었다가 두 번까지 다시 시도한다
  let last = '';
  for (let t = 0; t < 3; t++) {
    if (t) { if (elapsed() > 60000) break; await new Promise((r) => setTimeout(r, t * 3000)); }
    let r: Response;
    try { r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }, body: JSON.stringify({ model: MODEL, ...body, ...((effortOv ?? ctx.effort) ? { output_config: { effort: effortOv ?? ctx.effort } } : {}) }) }); }
    catch (e) { last = '네트워크 오류 ' + (e as Error).message; continue; }
    if (r.ok) { const d = await r.json(); usage.calls++; usage.input += Number(d.usage?.input_tokens ?? 0) + Number(d.usage?.cache_read_input_tokens ?? 0) + Number(d.usage?.cache_creation_input_tokens ?? 0); usage.cacheRead += Number(d.usage?.cache_read_input_tokens ?? 0); usage.cacheWrite += Number(d.usage?.cache_creation_input_tokens ?? 0); usage.output += Number(d.usage?.output_tokens ?? 0); usage.reasoning += Number(d.usage?.output_tokens_details?.thinking_tokens ?? 0); const out = (d.content ?? []).filter((c: { type?: string }) => c.type === 'text').map((c: { text?: string }) => c.text ?? '').join('\n').trim(); lastStop = String(d.stop_reason ?? ''); lastLen = out.length; return out; }
    last = 'AI 응답 오류 ' + r.status + ' ' + (await r.text()).slice(0, 300);
    if (!(r.status === 429 || r.status === 529 || r.status >= 500)) break;
  }
  throw Object.assign(new Error(last), { status: 502 });
}
async function callOpenAI(key: string, rawBody: Record<string, unknown>): Promise<string> {
  const { ctx, ...body } = rawBody as Record<string, unknown> & { ctx: Ctx };
  const usage = ctx.usage;
  const msgs = (body.messages ?? []) as { content: string }[];
  const req: Record<string, unknown> = { model: OPENAI_MODEL, instructions: body.system, input: msgs.map((m) => m.content).join('\n\n'), max_output_tokens: Number(body.max_tokens ?? 8000) + 8000, reasoning: { effort: OPENAI_EFFORT } };
  let last = '';
  for (let t = 0; t < 3; t++) {
    if (t) { if (elapsed() > 60000) break; await new Promise((r) => setTimeout(r, t * 3000)); }
    let r: Response;
    try { r = await fetch('https://api.openai.com/v1/responses', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify(req) }); }
    catch (e) { last = '네트워크 오류 ' + (e as Error).message; continue; }
    if (r.ok) {
      const d = await r.json(); usage.calls++; usage.input += Number(d.usage?.input_tokens ?? 0); usage.output += Number(d.usage?.output_tokens ?? 0); usage.reasoning += Number(d.usage?.output_tokens_details?.reasoning_tokens ?? 0);
      let out = String(d.output_text ?? '');
      if (!out) for (const it of (d.output ?? []) as { type?: string; content?: { type?: string; text?: string }[] }[]) if (it.type === 'message') for (const c of it.content ?? []) if (c.type === 'output_text') out += (c.text ?? '') + '\n';
      out = out.trim(); lastStop = String(d.incomplete_details?.reason ?? d.status ?? ''); lastLen = out.length; return out;
    }
    const txt = (await r.text()).slice(0, 300);
    if (r.status === 400 && /reasoning/i.test(txt) && req.reasoning) { delete req.reasoning; t--; continue; }
    last = 'AI 응답 오류 ' + r.status + ' ' + txt;
    if (!(r.status === 429 || r.status >= 500)) break;
  }
  throw Object.assign(new Error(last), { status: 502 });
}
const claude = (key: string, body: Record<string, unknown>) => ((body.ctx as Ctx).engine === 'openai' ? callOpenAI(key, body) : callClaude(key, body));
const lastJson = (s: string) => { const all = [...s.matchAll(/\{[\s\S]*\}/g)]; const m = all.length ? all[all.length - 1][0] : ''; if (!m) throw Object.assign(new Error('AI 답을 읽지 못했어요'), { status: 502 }); return JSON.parse(m); };
/** AI 답을 받아 JSON 으로 읽는다. 읽지 못하면(중간에 끊김·형식 오류) 한 번 더 시도한다 */
// 정답이 눈에 띄게 가장 긴 문제만 골라, 보기 길이를 비슷하게 다시 쓰게 한다(작은 호출 1번)
const clearlyLongest = (c: string, o: string[]) => { const m = Math.max(...o.map((x) => x.length)); return c.length >= m + 6 && c.length >= m * 1.25; };
async function fixLengthCue(key: string, ctx: Ctx, items: { q: string; a: string; b: string; c: string; d: string }[]): Promise<void> {
  const bad = items.map((x, i) => ({ x, i })).filter(({ x }) => clearlyLongest(x.a, [x.b, x.c, x.d]));
  if (!bad.length) return;
  try {
    const j = await askJson(key, { max_tokens: 3000, system: HS('quizLen'), messages: [{ role: 'user', content: HU('quizLen', { items: JSON.stringify({ items: bad.map(({ x, i }) => ({ i, q: x.q, a: x.a, b: x.b, c: x.c, d: x.d })) }) }) }], ctx });
    for (const r of arr(j.items)) { const t = items[Number(r.i)]; if (!t || !bad.some((y) => y.i === Number(r.i))) continue; const n = [str(r.a), str(r.b), str(r.c), str(r.d)]; if (n.every(Boolean) && new Set(n).size === 4 && !clearlyLongest(n[0], n.slice(1))) { t.a = n[0]; t.b = n[1]; t.c = n[2]; t.d = n[3]; } }
  } catch { /* 고치지 못해도 원래 문제를 그대로 쓴다 */ }
}
async function askJson(key: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  let err: unknown;
  for (let t = 0; t < 2; t++) { if (t && elapsed() > 70000) break; try { return lastJson(await claude(key, body)); } catch (e) { err = e; if ((e as { status?: number }).status === 502 && /AI 응답 오류|네트워크/.test((e as Error).message)) break; } }
  throw Object.assign(new Error(`AI 답을 읽지 못했어요(${lastStop || '알 수 없음'}, ${lastLen}자). 잠시 후 다시 눌러 주세요`), { status: 502, cause: err });
}
const str = (x: unknown) => (typeof x === 'string' ? x.trim() : '');
const arr = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((o) => o && typeof o === 'object') as Record<string, unknown>[] : []);
const norm = (s: string) => s.toLowerCase().replace(/[“”"’']/g, "'").replace(/\s+/g, ' ').trim();

Deno.serve(async (req) => {
  reqStart = Date.now();
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: 'Bearer ' + token } } });
    const { data: u } = await asUser.auth.getUser(token);
    if (!u?.user) return json({ error: '로그인이 필요해요' }, 401);
    const { data: prof } = await asUser.from('profiles').select('role').eq('id', u.user.id).maybeSingle();
    if (!prof || !['hq_admin', 'hq_editor'].includes(prof.role)) return json({ error: '본사 계정만 쓸 수 있어요' }, 403);
    const b = await req.json();
    const ctx = newCtx(b.engine === 'openai' ? 'openai' : 'claude'); const engine = ctx.engine; ctx.effort = ['low', 'medium', 'high'].includes(String(b.effort)) ? String(b.effort) : (Array.isArray(b.only) && b.only.includes('wr') && String(b.text ?? '').length < 25000 ? 'high' : 'medium'); // 규칙이 많은 WRT만 high(긴 책은 생각이 출력 한도를 다 써서 빈 답이 오므로 medium), 나머지는 medium(속도·비용)
    const key = Deno.env.get(engine === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY');
    if (!key) return json({ error: (engine === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY') + ' 가 설정되어 있지 않아요' }, 500);

    // 저장된(수정한) 프롬프트가 있으면 그것을, 없으면 기본 프롬프트를 쓴다
    const { data: saved } = await asUser.from('ai_prompts').select('key,body').in('key', Object.keys(DEFAULTS));
    const cust: Record<string, string> = {}; for (const x of saved ?? []) if (String(x.body ?? '').trim()) cust[x.key] = String(x.body);
    CUST = cust;
    if (b.mode === 'prompts') return json({ defaults: DEFAULTS, custom: cust, helpMeta: HELP_META });
    const P = (k: string) => cust[k] ?? DEFAULTS[k];
    const SYS_A = `${P('content.common')}\n\n${P('content.a')}`; const SPKX = (b.only ?? []).some((k: string) => k === 'sdlg' || k === 'ssent') || !Array.isArray(b.only) || !b.only.length; const SYS_B = `${P('content.common')}\n\n${P('content.b')}${SPKX ? '\n\n' + P('content.spk') : ''}`; // SPK 대화(sdlg/ssent) 지시문은 그것을 요청했을 때만 붙인다
    // only: 만들 항목만 골라 요청한다(병렬 실행용). 없으면 예전처럼 part a/b 전체를 만든다
    const ONLY_OK = ['genre', 'theme', 'guide', 'vocab', 'quiz', 'wr', 'sdlg', 'ssent', 'scn', 'mdl'];
    const only: string[] = Array.isArray(b.only) ? b.only.map(String).filter((k: string) => ONLY_OK.includes(k)) : [];
    const part = only.length ? (only.includes('scn') ? 'c' : only.includes('mdl') ? 'd' : only.some((k) => ['wr', 'sdlg', 'ssent'].includes(k)) ? 'b' : 'a') : (b.part === 'b' ? 'b' : 'a');
    const want = (k: string) => !only.length || only.includes(k);
    const L = String(b.text ?? '').split('\n').map((x: string) => x.trim()).filter(Boolean);
    if (L.join(' ').length < 30) return json({ error: '책 원문이 없어요. 먼저 Book Summary를 만들어 주세요' }, 400);
    if (L.join(' ').length > 80000) return json({ error: '책 원문이 너무 길어요(8만 자 이하)' }, 400);
    const tier = ['B', 'I', 'A'].includes(b.tier) ? b.tier : 'B';
    const genre = b.genre === 'Nonfiction' ? 'Nonfiction' : 'Fiction';
    const lastL = L[L.length - 1] ?? ''; const cutNote = /^(chapter|part|unit)\b/i.test(lastL) || (L.length >= 2 && /^(chapter|part|unit)\b/i.test(L[L.length - 2])) || !/[.!?"”’')]$/.test(lastL) ? '\nTEXT NOTE: the BOOK TEXT seems to stop before the story or book ends (its last lines are a heading or unfinished). Never call its last part "the end", "finally" or "at the end" unless the SUMMARY says that is how the book ends; cover the ending only from the SUMMARY.' : '';
    const head = `Title: ${str(b.title).slice(0, 200)}\nSeries: ${str(b.series).slice(0, 200)}\nLevel: ${str(b.level)}  Lexile: ${Number(b.lexile) > 0 ? Number(b.lexile) + 'L' : 'not given'}  Tier: ${tier}  Genre: ${genre}${cutNote}`;
    // 레벨 구간별 최대 개수(프롬프트의 COUNTS). 어휘·Quiz·시나리오는 5구간(1-A/B, 1-C/D, 2, 3, 4~5), 숫자는 MAX이고 책 분량이 모자라면 적게 만든다
    const ch0 = L.join(' ').length; const ceN = arr(((b.summary ?? {}) as { coreEvents?: { items?: unknown[] } }).coreEvents?.items).length;
    const lvN = parseInt(str(b.level), 10); const lvL = (str(b.level).split('-')[1] ?? '').toUpperCase();
    const band: 'b1ab' | 'b1cd' | 'b2' | 'b3' | 'b45' = lvN === 1 ? (lvL === 'C' || lvL === 'D' ? 'b1cd' : 'b1ab') : lvN === 2 ? 'b2' : lvN === 3 ? 'b3' : lvN >= 4 ? 'b45' : ({ B: 'b2', I: 'b3', A: 'b45' } as Record<string, 'b2' | 'b3' | 'b45'>)[tier];
    const BAND = { b1ab: { vocab: 7, quiz: 5, scn: 8 }, b1cd: { vocab: 10, quiz: 7, scn: 8 }, b2: { vocab: 12, quiz: 10, scn: 11 }, b3: { vocab: 15, quiz: 15, scn: 15 }, b45: { vocab: 20, quiz: 20, scn: 19 } }[band];
    // WRT: 레벨 1~2는 WR03(이야기) 세트 = 핵심 사건 수(2~4) → 전체 6~8세트, 레벨 3은 10~12(원문이 길면 이야기 세트가 늘어남), 레벨 4~5는 15
    const wrPer = band === 'b45' ? [2, 3, 6, 2, 2] : band === 'b3' ? [1, 2, ch0 >= 9000 ? 6 : ch0 >= 6000 ? 5 : 4, 2, 1] : [1, 1, Math.min(4, Math.max(2, ceN || 3)), 1, 1];
    const C = { vocab: BAND.vocab, quiz: BAND.quiz, per: wrPer, rounds: { B: 10, I: 12, A: 14 }[tier as 'B' | 'I' | 'A'], ssent: { B: 6, I: 8, A: 10 }[tier as 'B' | 'I' | 'A'] };
    const vMin = Math.ceil(C.vocab * 0.7), qMin = Math.ceil(C.quiz * 0.7); // 하한: 이보다 적으면 원문 분량 부족으로 경고
    // 모델 대화 줄 수: 레벨 1은 6~7(시나리오 8턴보다 적게), 2는 6~8, 3은 10~12, 4~5는 12~15. 같은 범위 안에서 책 원문 분량(이야기 복잡도)에 따라 코드가 정한다
    const mN = (() => { const ch = ch0; if (band === 'b1ab' || band === 'b1cd') return Math.max(ch < 1500 ? 6 : 7, ceN >= 4 ? 7 : 6); if (band === 'b2') return Math.max(ch < 2500 ? 6 : ch < 4500 ? 7 : 8, ceN >= 4 ? 7 : 6); if (band === 'b3') return ch < 6000 ? 10 : ch < 9000 ? 11 : 12; return ch < 8000 ? 12 : ch < 12000 ? 13 : ch < 16000 ? 14 : 15; })();
    const counts: Record<string, unknown> = {};
    if (part === 'a') { if (want('vocab')) counts.vocab = Array.isArray(b.must) && b.must.length ? Math.min(25, b.must.length) : C.vocab + 3; if (want('vocab') && !(Array.isArray(b.must) && b.must.length)) counts.vocab_min = vMin; if (want('quiz')) { counts.quiz = C.quiz; counts.quiz_min = qMin; } }
    else if (part === 'd') { counts.model_turns = mN; }
    else if (part === 'c') { counts.turns = BAND.scn; counts.model_turns = mN; }
    else { if (want('wr')) { counts.wr = C.per.reduce((x, y) => x + y, 0); counts.wr_per_section = { WR01: C.per[0], WR02: C.per[1], WR03: C.per[2], WR04: C.per[3], WR05: C.per[4] }; } if (want('sdlg') || want('ssent')) { counts.rounds = C.rounds; counts.ssent = C.ssent; } }
    const lines = L.map((s, i) => `[${i + 1}] ${s}`).join('\n');
    ctx.book = lines; // 같은 책의 모든 AI 호출이 맨 앞에 같은 원문을 두어 프롬프트 캐시를 함께 쓴다
    // 핵심 사건(Core Events): Book Summary 단계에서 정한 이야기 뼈대. 레벨별 개수(B 4 · I 4 · A 5 이하)만 쓰고, 모자라면 중요도(rank)가 낮은 것부터 뺀다
    const sumObj = { ...((b.summary ?? {}) as Record<string, unknown>) }; const ceRaw = ((sumObj.coreEvents ?? {}) as { items?: unknown[] }).items; delete sumObj.coreEvents;
    type CEv = { id: string; en: string; lines: [number, number]; kind: string; rank: number };
    const CE: CEv[] = (() => { const cap = tier === 'A' ? 5 : 4; const it = arr(ceRaw).map((o, i) => { const ln = (Array.isArray(o.lines) ? o.lines : []).map((v) => Math.round(Number(v))).filter((v) => v >= 1 && v <= L.length); return { id: str(o.id) || `E${i + 1}`, en: str(o.en), lines: [ln.length ? Math.min(...ln) : 0, ln.length ? Math.max(...ln) : 0] as [number, number], kind: str(o.kind), rank: Number(o.rank) > 0 ? Number(o.rank) : i + 1 }; }).filter((e) => e.en && e.lines[0] >= 1);
      const keep = new Set([...it].sort((x, y) => x.rank - y.rank).slice(0, cap).map((e) => e.id)); return it.filter((e) => keep.has(e.id)).sort((x, y) => x.lines[0] - y.lines[0]); })();
    const ceText = CE.length ? `\n\nCORE EVENTS (the backbone of the story, chosen from the whole book, in story order; "rank" 1 = most important):\n${JSON.stringify(CE.map((e) => ({ id: e.id, event: e.en, lines: `L${e.lines[0]}-${e.lines[1]}`, kind: e.kind, rank: e.rank })))}` : '';
    // 모델 대화·시나리오가 핵심 사건을 모두 다뤘는지 따로 판정한다
    const judgeEvents = async (conv: string): Promise<string[]> => {
      if (!CE.length) return [];
      try {
        const rj = await askJson(key, { max_tokens: 4000, effort: 'low', system: HS('cover'), messages: [{ role: 'user', content: HU('cover', { conv: conv, events: JSON.stringify(CE.map((e) => ({ id: e.id, event: e.en }))) }) }] });
        return arr(rj.covered).filter((c) => c.ok === false).map((c) => str(c.id));
      } catch { return []; }
    };
    const STOP = new Set('that this with from they them their there then than have were been what when where which would could should about into over after before while again also very just only some many more most much such each other these those said says will shall can may might must not and the for but are was has had his her him she out off its our your you who how why all any one two three came went made got put let get ask asked like look make take back down here still even ever never always every both between because though through during until against along around across another being doing done going having having'.split(' '));
    const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, '');
    const freqMap = new Map<string, number>(); for (const w of L.join(' ').toLowerCase().match(/[a-z]{4,}/g) ?? []) { if (STOP.has(w)) continue; const k = stem(w); freqMap.set(k, (freqMap.get(k) ?? 0) + 1); }
    const freqTop = [...freqMap.entries()].sort((a, c) => c[1] - a[1]).slice(0, 45).map(([k, n]) => `${k}:${n}`).join(', ');
    const textNorm = norm(L.join(' '));
    const inText = (s: string) => !!s && textNorm.includes(norm(s));

    const lexV = Number(b.lexile) > 0 ? Number(b.lexile) : ({ B: 400, I: 650, A: 900 } as Record<string, number>)[tier];
    const maxWords = lexV < 500 ? 6 : lexV < 800 ? 10 : lexV < 1000 ? 12 : 16;
    const wcn = (x: string) => x.split(/\s+/).filter(Boolean).length;
    // 자동 보정: 코드가 찾은 길이 위반 문장만 골라 한 번에 줄여 쓰게 한다 (뜻과 사실은 그대로)
    const shorten = async (items: { id: string; text: string; ko?: string; cap: number }[]): Promise<Map<string, { text: string; ko: string }>> => {
      const outM = new Map<string, { text: string; ko: string }>(); if (!items.length) return outM;
      try {
        const rj = await askJson(key, { max_tokens: 6000, effort: 'low', system: HS('shorten'), messages: [{ role: 'user', content: HU('shorten', { items: JSON.stringify(items) }) }], ctx });
        for (const f of arr(rj.fix)) { const it = items.find((x) => x.id === str(f.id)); const t = str(f.text); if (it && t && wcn(t) <= it.cap && !(/\b\w+n't\b/i.test(t))) outM.set(it.id, { text: t, ko: str(f.ko) }); }
      } catch { /* 줄이기 실패는 경고로 남긴다 */ }
      return outM;
    };

    // 짧은 반응 문구("Oh, I see." 등)가 반복되거나 답과 상관없이 쓰이면 돌려 쓸 수 있는 말로 바꾼다(3단어 이하의 일반 반응만 대상, 구체적인 반응은 그대로 둔다)
    const REACT_ALT = ['Good job!', 'That is right!', 'Yes, nice!', 'Great answer!', 'Right!', 'Well done!', 'Yes!', 'Good!'];
    const varyReacts = <T,>(items: T[], get: (x: T) => string, set: (x: T, v: string) => void) => {
      const cnt = new Map<string, number>(); let k = 0; const key = (v: string) => v.toLowerCase().replace(/[^a-z ]/g, '').trim();
      for (const it of items) { const v = get(it); if (!v) continue; const kk = key(v); const generic = v.split(/\s+/).filter(Boolean).length <= 3; const c = cnt.get(kk) ?? 0;
        if (generic && (/^oh,? i see/.test(kk) || c >= 2)) { let t = ''; for (let n = 0; n < REACT_ALT.length; n++) { const cand = REACT_ALT[(k + n) % REACT_ALT.length]; if ((cnt.get(key(cand)) ?? 0) < 2) { t = cand; k = (k + n + 1) % REACT_ALT.length; break; } } if (t) { set(it, t); cnt.set(key(t), (cnt.get(key(t)) ?? 0) + 1); continue; } }
        cnt.set(kk, c + 1); }
    };
    // ---- 단어 수준 상한(AR 기준): 책 AR보다 0.5(한 단계) 아래를 목표로 하고, 기준 지문 96개에서 낸 직선 근사에 허용 폭(+1표준편차)을 더해 상한으로 쓴다 ----
    const arIn = Number(b.ar) > 0 ? Number(b.ar) : ({ B: 1.8, I: 3.0, A: 4.5 } as Record<string, number>)[tier];
    const arT = Math.max(0.6, arIn - 0.5);
    const LEX = { arIn, arT, awl: +(0.259 * arT + 3.184 + 0.23).toFixed(2), l7: +Math.max(0.03, 0.036 * arT - 0.023 + 0.03).toFixed(3) };
    const wordsOf = (t: string) => t.match(/[A-Za-z]+(?:'[a-z]+)?/g) ?? [];
    const bookWords = new Set(wordsOf(L.join(' ')).map((w) => w.toLowerCase().replace(/'s$/, '')));
    const nameWords = new Set<string>(); L.forEach((ln) => wordsOf(ln).forEach((x, i) => { if (i > 0 && /^[A-Z]/.test(x)) nameWords.add(x.toLowerCase().replace(/'s$/, '')); }));
    arr((sumObj as Record<string, unknown>).characters).forEach((c) => str(c.name).split(/\s+/).forEach((nm) => nameWords.add(nm.toLowerCase().replace(/[^a-z]/g, ''))));
    // 쉬운 말에 -ing/-ed/-s/-ly 등이 붙은 꼴(playing, washing)이나 아주 흔한 말(everyone, because)은 '어려운 단어'로 세지 않는다
    const COMMON7 = new Set(['because', 'everyone', 'everything', 'something', 'anything', 'another', 'together', 'brother', 'sister', 'morning', 'evening', 'friends', 'teacher', 'looking', 'thought', 'through', 'without', 'present', 'between', 'picture', 'animals']);
    const easyForm = (k: string): boolean => { if (COMMON7.has(k)) return true; const c: string[] = []; const m = k.match(/^(.+?)(ing|ed|es|s|ly|er|est)$/); if (m) { const r = m[1]; c.push(r, r + 'e'); if (r.length > 2 && r[r.length - 1] === r[r.length - 2]) c.push(r.slice(0, -1)); if (r.endsWith('i')) c.push(r.slice(0, -1) + 'y'); } return c.some((x) => x.length >= 2 && x.length <= 5); };
    const lexStats = (texts: string[]) => { const W = texts.flatMap((t) => wordsOf(t)); const n = W.length || 1; const hard = new Map<string, number>(); W.forEach((w) => { const k = w.toLowerCase().replace(/'s$/, ''); if (k.length >= 7 && !bookWords.has(k) && !nameWords.has(k) && !easyForm(k)) hard.set(k, (hard.get(k) ?? 0) + 1); }); return { n: W.length, awl: W.reduce((a, w) => a + w.length, 0) / n, l7: W.filter((w) => w.length >= 7).length / n, hard }; };
    const lexOver = (st: ReturnType<typeof lexStats>) => st.n >= 20 && (st.awl > LEX.awl || st.l7 > LEX.l7);
    const lexMsg = (label: string, st: ReturnType<typeof lexStats>) => `${label}: 단어가 책 수준(AR ${LEX.arIn})의 한 단계 아래 기준보다 어려워요 — 평균 단어 길이 ${st.awl.toFixed(2)}(상한 ${LEX.awl}), 7글자 이상 단어 ${(st.l7 * 100).toFixed(0)}%(상한 ${(LEX.l7 * 100).toFixed(0)}%)${st.hard.size ? ', 책에 없는 어려운 단어: ' + [...st.hard.keys()].slice(0, 8).join(', ') : ''}`;
    // 책에 없는 어려운 단어(7글자 이상)를 더 쉬운 말로 바꿔 쓰게 한다. 뜻·사실·이름은 그대로, 바뀐 글에 어려운 단어가 줄어든 것만 받는다
    const simplify = async (items: { id: string; text: string; ko?: string; hard: string[] }[]): Promise<Map<string, { text: string; ko: string }>> => {
      const out = new Map<string, { text: string; ko: string }>(); if (!items.length) return out;
      try {
        const rj = await askJson(key, { max_tokens: 6000, effort: 'low', system: HS('simplify'), messages: [{ role: 'user', content: HU('simplify', { items: JSON.stringify(items) }) }], ctx });
        for (const f of arr(rj.fix)) { const it = items.find((x) => x.id === str(f.id)); const t = str(f.text); if (it && t && !/\b\w+n't\b/i.test(t) && lexStats([t]).hard.size < it.hard.length) out.set(it.id, { text: t, ko: str(f.ko) }); }
      } catch { /* 쉬운 말로 바꾸지 못하면 경고로 남긴다 */ }
      return out;
    };

    // 사실 검증: 책 원문만 보고 각 문장이 참인지 따로 판정한다 (생성한 모델의 자기 평가와 분리)
    const verifyClaims = async (claims: { id: string; q: string; a: string }[], extra = ''): Promise<Map<string, string>> => {
      const out = new Map<string, string>(); if (!claims.length) return out;
      try {
        const rj = await askJson(key, { max_tokens: 8000, effort: 'low', system: HS('fact'), messages: [{ role: 'user', content: HU('fact', { lines: lines, extra: extra, claims: JSON.stringify(claims) }) }], ctx });
        for (const c of arr(rj.checks)) if (c.ok === false) out.set(str(c.id), str(c.reason).slice(0, 160));
      } catch { /* 검증 실패는 건너뛴다 */ }
      return out;
    };
    if (b.mode === 'review') {
      const cin = (b.content ?? {}) as Record<string, any>;
      const view: Record<string, unknown> = {};
      if (cin.guide) view.guide = cin.guide;
      if (Array.isArray(cin.vocab)) view.vocab = cin.vocab.map((o: any, i: number) => ({ n: i + 1, word: o.word, pos: o.pos, meaning: o.meaning, def: o.def, ex: o.ex, exKo: o.exKo, count_in_book: 0 }));
      if (Array.isArray(cin.quiz)) view.quiz = cin.quiz.map((o: any, i: number) => ({ n: i + 1, q: o.q, correct: o[o.ans], wrong: ['a', 'b', 'c', 'd'].filter((k) => k !== o.ans).map((k) => o[k]), exp: o.exp, quote: o.quote }));
      if (Array.isArray(cin.wr)) view.wr = cin.wr.map((o: any, i: number) => ({ n: i + 1, sec: o.sec, q: o.q, qKo: o.qKo, a: o.a, aKo: o.aKo, st: o.st, hint: String(o.hint ?? '').split(' / ') }));
      if (Array.isArray(cin.sdlg)) view.sdlg = cin.sdlg.map((o: any, i: number) => ({ n: i + 1, a: o.a, b: o.b }));
      if (Array.isArray(cin.ssent)) view.ssent = cin.ssent.map((o: any, i: number) => ({ n: i + 1, a: o.a, sentence: o.sentence, meaning: o.meaning, r: o.r }));
      if (cin.scenario && Array.isArray(cin.scenario.turns)) view.scenario = cin.scenario.turns.map((o: any, i: number) => ({ n: i + 1, type: o.type, open: o.open, inModel: o.inModel, q: o.q, model: o.model, react: o.react, keys: o.keys, easier: o.easier, follow: o.follow, hint: o.hint }));
      const allT = L.join(' ').toLowerCase();
      if (Array.isArray(view.vocab)) for (const v of view.vocab as any[]) { const q = String(v.word ?? '').toLowerCase().split(/\s+/).map((x) => x.replace(/[^a-z]/g, '')).filter(Boolean); const st = q.map((t) => (t.length >= 6 ? t.slice(0, -2) : t.length >= 4 ? t.slice(0, -1) : t)); v.count_in_book = q.length ? (allT.match(new RegExp('\\b' + st.join('[a-z]* '), 'g')) ?? []).length : 0; }
      if (!['low', 'medium', 'high'].includes(String(b.effort))) ctx.effort = 'high'; // 검수는 기본 high, 요청에서 effort를 주면 그 값을 쓴다
      const ruser = `BOOK TEXT:\n${lines}\n\n${head}\n\nSUMMARY (source of truth):\n${JSON.stringify(sumObj)}\n\nCOUNTS (the numbers that were requested; the scenario has about ${BAND.scn} turns (+/-1) of which ${mN} (+/-1) are inModel, and the SPK Model (ssent) has ${mN} (+/-1) lines; never report a different count for them; vocab, quiz and wr are MAXIMUMS, fewer is fine when the book is short, so never report a lower count as a problem): ${JSON.stringify({ vocab: C.vocab, quiz: C.quiz, wr: C.per.reduce((x, y) => x + y, 0) })}\n\nWORD FREQUENCY IN THE BOOK: ${freqTop}${ceText}\n\nCONTENT TO REVIEW:\n${JSON.stringify(view)}`;
      const rj = await askJson(key, { max_tokens: 16000, system: `${P('content.common')}\n\n${P('content.review')}`, messages: [{ role: 'user', content: ruser }], ctx });
      const out: Record<string, any> = JSON.parse(JSON.stringify(cin)); const issues: { sec: string; n: number; problem: string; fixed: boolean }[] = [];
      const ssB = new Set((Array.isArray(cin.ssent) ? cin.ssent : []).map((x: any) => norm(String(x.sentence ?? ''))));
      for (const it of arr(rj.issues).slice(0, 15)) {
        const sec = str(it.sec); const n = Number(it.n) || 0; const f = it.fix && typeof it.fix === 'object' ? (it.fix as Record<string, unknown>) : null; let fixed = false;
        try {
          if (f && sec === 'quiz' && Array.isArray(out.quiz) && out.quiz[n - 1]) {
            const wrong = (Array.isArray(f.wrong) ? f.wrong : []).map(str).filter(Boolean); const cor = str(f.correct); const qt = str(f.quote);
            if (str(f.q) && cor && wrong.length === 3 && new Set([cor, ...wrong]).size === 4 && (inText(qt) || !qt) && !clearlyLongest(cor, wrong)) {
              const opts = [cor, ...wrong]; for (let i = 3; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [opts[i], opts[k]] = [opts[k], opts[i]]; }
              out.quiz[n - 1] = { q: str(f.q), a: opts[0], b: opts[1], c: opts[2], d: opts[3], ans: ['a', 'b', 'c', 'd'][opts.indexOf(cor)], exp: str(f.exp), quote: qt }; fixed = true;
            }
          } else if (f && sec === 'vocab' && Array.isArray(out.vocab) && out.vocab[n - 1]) {
            const w = str(f.word); const q = w.toLowerCase().split(/\s+/).map((x) => x.replace(/[^a-z]/g, '')).filter(Boolean);
            const inB = q.length > 0 && q.every((t) => new RegExp('\\b' + (t.length >= 6 ? t.slice(0, -2) : t.length >= 4 ? t.slice(0, -1) : t)).test(allT));
            if (inB && str(f.meaning) && str(f.def) && str(f.ex) && POS.includes(str(f.pos).toUpperCase())) { out.vocab[n - 1] = { word: w, pos: str(f.pos).toUpperCase(), meaning: str(f.meaning), def: str(f.def), syn: '', ex: str(f.ex), exKo: str(f.exKo) }; fixed = true; }
          } else if (f && sec === 'wr' && Array.isArray(out.wr) && out.wr[n - 1]) {
            const old = out.wr[n - 1]; const hint = (Array.isArray(f.hint) ? f.hint : []).map(str).filter(Boolean).slice(0, 4);
            const opn = old.sec === 'WR04' || old.sec === 'WR05'; // 의견 칸: Starter·Hint는 바꾸지 않고 답만 다듬는다
            const stNew = tier !== 'B' ? '' : opn ? str(old.st) : str(f.st); // 3~5레벨은 Starter가 없다 const preNew = stNew.split('____')[0].trim().toLowerCase().replace(/\s+/g, ' ');
            if (str(f.q) && str(f.a) && (tier !== 'B' || stNew.includes('____')) && (opn || hint.length >= 1) && (!preNew || str(f.a).toLowerCase().replace(/\s+/g, ' ').startsWith(preNew)) && (!opn || str(f.a).split(/\s+/).length <= (tier === 'B' ? 10 : tier === 'I' ? 14 : 18))) { out.wr[n - 1] = { ...old, q: str(f.q), qKo: str(f.qKo), a: str(f.a), aKo: str(f.aKo), st: stNew, hint: opn ? old.hint : hint.join(' / ') }; fixed = true; }
          } else if (f && sec === 'sdlg' && Array.isArray(out.sdlg) && out.sdlg[n - 1] && !ssB.has(norm(String(out.sdlg[n - 1].b ?? '')))) {
            if (str(f.a).endsWith('?') && str(f.b)) { out.sdlg[n - 1] = { a: str(f.a), b: str(f.b) }; fixed = true; }
          } else if (f && sec === 'scenario' && out.scenario && Array.isArray(out.scenario.turns) && out.scenario.turns[n - 1]) {
            const old = out.scenario.turns[n - 1]; const h = (f.hint ?? {}) as Record<string, unknown>; const words = (Array.isArray(h.words) ? h.words : []).map(str).filter(Boolean).slice(0, 4);
            const keys = (Array.isArray(f.keys) ? f.keys : old.keys ?? []).map((x: unknown) => str(x).toLowerCase()).filter(Boolean).slice(0, 3); const model = str(f.model) || old.model;
            if (str(f.q) && model && str(h.frame).includes('____') && words.length >= 3 && keys.every((k: string) => model.toLowerCase().includes(k.slice(0, Math.max(3, k.length - 2))))) { out.scenario.turns[n - 1] = { ...old, q: str(f.q), qKo: str(f.qKo) || old.qKo, model, modelKo: str(f.modelKo) || old.modelKo, react: f.react === undefined ? old.react : str(f.react), keys, easier: str(f.easier) || old.easier, follow: f.follow === undefined ? old.follow : str(f.follow), hint: { words, frame: str(h.frame) } }; fixed = true; }
          } else if (f && sec === 'ssent' && Array.isArray(out.ssent) && out.ssent[n - 1]) {
            if (str(f.a) && str(f.sentence) && str(f.meaning)) { out.ssent[n - 1] = { a: str(f.a), sentence: str(f.sentence), meaning: str(f.meaning), r: str(f.r) || out.ssent[n - 1].r }; fixed = true; }
          } else if (f && sec === 'guide' && out.guide) {
            if (str(f.en) && str(f.ko)) { out.guide = { en: str(f.en), ko: str(f.ko) }; fixed = true; }
          }
        } catch { /* 고치지 못하면 문제만 알린다 */ }
        issues.push({ sec, n, problem: str(it.problem).slice(0, 300), fixed });
      }
      return json({ content: out, issues, usage: ctx.usage, engine });
    }
    let user = `BOOK TEXT:\n${lines}\n\n${head}\n\nSUMMARY (source of truth):\n${JSON.stringify(sumObj)}\n\nCOUNTS: ${JSON.stringify(counts)}`;
    user += `\n\nWORD LEVEL TARGET (from the book's AR ${LEX.arIn}, one step easier): across everything you write for students, the average word length must be at most ${LEX.awl} letters and at most ${(LEX.l7 * 100).toFixed(0)}% of the words may have 7 or more letters. Prefer short, common words (say "big" not "enormous", "use" not "utilize"). Names, words that appear in the book and the vocabulary words being taught are allowed to be longer.`;
    if (CE.length && ((part === 'b' && want('wr')) || (part === 'a' && want('quiz')) || part === 'c' || part === 'd')) user += ceText;
    if (part === 'a' && want('vocab')) user += `\n\nWORD FREQUENCY IN THE BOOK (word family: count; names excluded by you): ${freqTop}`;
    const must = (Array.isArray(b.must) ? b.must : []).map((x: unknown) => str(x).toLowerCase().replace(/[^a-z' -]/g, '').slice(0, 30)).filter(Boolean).slice(0, 25);
    if (must.length && part === 'a') user += `\n\nREQUIRED VOCAB WORDS (chosen by the teacher): the vocab list must be EXACTLY these words, in this order, each in its base form: ${must.join(', ')}. Do the same full entry for each.`;
    if (only.length) { const keys = part === 'd' ? ['model'] : part === 'c' ? ['scenario'] : part === 'b' ? [...(only.includes('wr') ? ['report', 'wr'] : []), ...(only.includes('sdlg') || only.includes('ssent') ? ['sdlg', 'ssent'] : [])] : only; user += `\n\nPRODUCE ONLY THESE JSON KEYS and omit every other key from the output: ${keys.join(', ')}. Ignore the instructions for the keys you are not asked to produce.`; }

    if (part === 'd') {
      const attemptD = async (fb: string) => {
      const scn = (b.scenario ?? {}) as { turns?: Record<string, unknown>[]; opening?: string };
      const slim = arr(scn.turns).map((t, i) => ({ n: i + 1, ev: str(t.ev), type: t.type, q: t.q, model: t.model, react: t.react, inModel: t.inModel }));
      const duser = `${user}\n\nSCENARIO (source of the facts and of the flow):\n${JSON.stringify({ opening: scn.opening ?? '', turns: slim })}`;
      const j = await askJson(key, { max_tokens: 6000, system: `${P('content.common')}\n\n${P('content.mdl')}`, messages: [{ role: 'user', content: duser + fb }], ctx });
      const want = counts.model_turns as number; const lex = Number(b.lexile) > 0 ? Number(b.lexile) : ({ B: 400, I: 650, A: 900 } as Record<string, number>)[tier];
      const maxW = lex < 500 ? 6 : lex < 800 ? 10 : lex < 1000 ? 12 : 16; // 규칙표의 문장 길이 상한
      const wc = (x: string) => x.split(/\s+/).filter(Boolean).length; const bad: string[] = [];
      const model = arr(j.model).map((o) => ({ a: str(o.a), sentence: str(o.b), meaning: str(o.bKo), r: str(o.r) })).filter((o) => o.a && o.sentence && o.meaning);
      { const items: { id: string; text: string; ko?: string; cap: number }[] = [];
        model.forEach((o, i) => { const sents = o.sentence.split(/(?<=[.!?])\s+/); if (sents.some((x) => wc(x) > maxW)) items.push({ id: `s${i}`, text: o.sentence, ko: o.meaning, cap: maxW }); if (wc(o.a) > maxW * 2 + 2) items.push({ id: `a${i}`, text: o.a, cap: maxW * 2 + 2 }); });
        const fx = await shorten(items); fx.forEach((v, id) => { const i = Number(id.slice(1)); if (id[0] === 's') { model[i].sentence = v.text; if (v.ko) model[i].meaning = v.ko; } else model[i].a = v.text; }); }
      { const mf = (o: { a: string; sentence: string }) => [o.a, o.sentence]; let st = lexStats(model.flatMap(mf)); if (lexOver(st)) { const items: { id: string; text: string; ko?: string; hard: string[] }[] = []; model.forEach((o, i) => { const hs = [...lexStats([o.sentence]).hard.keys()], ha = [...lexStats([o.a]).hard.keys()]; if (hs.length) items.push({ id: `s${i}`, text: o.sentence, ko: o.meaning, hard: hs }); if (ha.length) items.push({ id: `a${i}`, text: o.a, hard: ha }); }); const fx = await simplify(items); fx.forEach((v, id) => { const i = Number(id.slice(1)); if (id[0] === 's') { model[i].sentence = v.text; if (v.ko) model[i].meaning = v.ko; } else model[i].a = v.text; }); st = lexStats(model.flatMap(mf)); } if (lexOver(st)) bad.push(lexMsg('SPK Model', st)); }
      if (model.length < want - 1 || model.length > want + 1) bad.push(`모델 대화 ${model.length}턴(권장 ${want})`);
      model.forEach((o, i) => { const sents = o.sentence.split(/(?<=[.!?])\s+/); if (sents.some((x) => wc(x) > maxW)) bad.push(`${i + 1}번 학생 답이 ${maxW}단어를 넘는 문장을 포함해요`); if (wc(o.a) > maxW * 2 + 2) bad.push(`${i + 1}번 질문이 길어요(${wc(o.a)}단어)`); if (/\b\w+n't\b|\b(he|she|it|that|there)'s\b/i.test(o.sentence)) bad.push(`${i + 1}번 학생 답에 줄임말이 있어요`); if (!o.r) bad.push(`${i + 1}번 AI 반응이 없어요`); });
      if (model.length && !/\?$/.test(model[0].a)) bad.push('첫 질문이 질문이 아니에요');
      { // 학생 답 + AI 도입(bridge) 문장을 한 번에 사실 검증하고, 핵심 사건 포함 여부를 따로 판정한다
        const cl: { id: string; q: string; a: string }[] = model.map((o, i) => ({ id: `m${i}`, q: o.a, a: o.sentence }));
        model.forEach((o, i) => { o.a.split(/(?<=[.!?])\s+/).forEach((x, k2) => { const t = x.trim(); if (t && !/\?$/.test(t) && wcn(t) >= 4 && !/^(let'?s|let us)\b/i.test(t)) cl.push({ id: `b${i}_${k2}`, q: 'Is this statement true according to the book?', a: t }); }); });
        const conv = model.map((o) => `Teacher: ${o.a}\nStudent: ${o.sentence}\nTeacher: ${o.r}`).join('\n');
        const [un, miss] = await Promise.all([verifyClaims(cl), judgeEvents(conv)]);
        un.forEach((why, id) => { if (id[0] === 'm') bad.push(`${Number(id.slice(1)) + 1}번 학생 답이 원문에서 확인되지 않아요 (${why})`); else bad.push(`${Number(id.slice(1).split('_')[0]) + 1}번 AI 도입 문장이 원문에서 확인되지 않아요 (${why})`); });
        miss.forEach((id) => { const e = CE.find((x) => x.id === id); if (e) bad.push(`핵심 사건 ${e.id}(${e.en.slice(0, 40)})이 모델 대화에 없어요`); }); }
      varyReacts(model as { r: string }[], (o) => o.r, (o, v) => { o.r = v; });
      return { model, bad };
      };
      let rd = await attemptD(''); const structD = rd.bad.filter((x) => !/AI 반응/.test(x));
      if (structD.length) { const r2 = await attemptD(`\n\nYOUR PREVIOUS ANSWER HAD THESE PROBLEMS (fix every one, change nothing else that was fine): ${structD.join('; ')}`); if (r2.bad.length < rd.bad.length) rd = r2; }
      return json({ model: rd.model, issues: rd.bad, usage: ctx.usage, engine });
    }
    if (part === 'c') {
      const attemptC = async (fb: string) => {
      const j = await askJson(key, { max_tokens: 12000, system: `${P('content.common')}\n\n${P('content.scn')}`, messages: [{ role: 'user', content: user + fb }], ctx });
      const sc = (j.scenario ?? {}) as Record<string, unknown>; const nLines = L.length;
      const okEv = (e: string) => { if (!e) return true; const nums = [...e.matchAll(/\d+/g)].map((m) => +m[0]); return nums.length > 0 && nums.every((n) => n >= 1 && n <= nLines); };
      const bad: string[] = [];
      const turnsRaw = arr(sc.turns).map((o, i) => {
        const h = (o.hint ?? {}) as Record<string, unknown>; const keys = (Array.isArray(o.keys) ? o.keys : []).map((x) => str(x).toLowerCase()).filter(Boolean).slice(0, 3);
        const words = (Array.isArray(h.words) ? h.words : []).map(str).filter(Boolean).slice(0, 4); const model = str(o.model); const ev = str(o.evidence);
        if (!okEv(ev)) bad.push(`턴 ${i + 1}: 근거 줄 번호가 원문 범위를 벗어났어요`);
        if (o.open !== true && ev && okEv(ev) && keys.length) { const nums = [...ev.matchAll(/\d+/g)].map((m) => +m[0]); const lo = Math.max(1, Math.min(...nums) - 1), hi = Math.min(nLines, Math.max(...nums) + 1); const evT = L.slice(lo - 1, hi).join(' ').toLowerCase(); const miss = keys.filter((k) => !evT.includes(k.slice(0, Math.max(3, k.length - 2)))); if (miss.length) bad.push(`턴 ${i + 1}: 정답 키워드(${miss.join(', ')})가 근거 줄(${ev})에 없어요`); }
        if (keys.some((k) => !model.toLowerCase().includes(k.slice(0, Math.max(3, k.length - 2))))) bad.push(`턴 ${i + 1}: 인정 키워드가 모범 답에 없어요`);
        if (!str(h.frame).includes('____')) bad.push(`턴 ${i + 1}: 힌트 틀에 빈칸이 없어요`);
        if (keys.length && !words.some((w) => keys.some((k) => w.toLowerCase().includes(k.slice(0, Math.max(3, k.length - 2)))))) bad.push(`턴 ${i + 1}: 힌트 단어에 정답 단어가 없어요`);
        return { n: i + 1, evidence: ev, ev: CE.some((e) => e.id === str(o.ev).trim().toUpperCase()) ? str(o.ev).trim().toUpperCase() : '', phase: str(o.phase), type: str(o.type), skill: str(o.skill), q: str(o.q), qKo: str(o.qKo), model, modelKo: str(o.modelKo), react: str(o.react), keys, alt: (Array.isArray(o.alt) ? o.alt : []).map(str).filter(Boolean).slice(0, 3), easier: str(o.easier), follow: str(o.follow), hint: { words, frame: str(h.frame) }, open: o.open === true, inModel: o.inModel === true };
      }).filter((t) => t.q && t.model);
      const turns = turnsRaw;
      { // 사실 턴은 책의 순서(근거 줄)대로 다시 줄 세운다: 첫 턴과 열린 턴(의견·연결·되묻기)의 자리는 그대로 두고, 그 사이의 사실 턴만 정렬
        const ev0 = (t: { evidence: string }) => { const m = t.evidence.match(/\d+/); return m ? +m[0] : 1e9; };
        const midF = turns.slice(1).filter((t) => !t.open).sort((x, y) => ev0(x) - ev0(y)); const rest = turns.slice(1).filter((t) => t.open);
        const re = [turns[0], ...midF, ...rest]; if (re.length === turns.length) { turns.length = 0; turns.push(...re); turns.forEach((t, i) => { t.n = i + 1; }); }
      }
      { // 모델 대화에 들어갈 턴은 코드가 고른다: 첫 턴, 의견 1개, 마지막 되묻기 + 핵심 사건마다 1턴 + 나머지는 책 전체에 고르게 퍼진 사실 턴
        const wantM = counts.model_turns as number; const startOf = (t: { evidence: string }) => { const m = t.evidence.match(/\d+/); return m ? +m[0] : 0; };
        const first = turns[0]; const ask = [...turns].reverse().find((t) => t.type === 'askback') ?? turns[turns.length - 1]; const op = turns.find((t) => t.open && t.type !== 'askback' && t.phase === 'opinion') ?? turns.find((t) => t.open && t.type !== 'askback');
        const base = new Set<number>([first.n, ask.n, ...(op ? [op.n] : [])]); const facts = turns.filter((t) => !t.open && !base.has(t.n));
        const k = Math.max(0, wantM - base.size); const picked = new Set<number>(); const nL = Math.max(1, nLines);
        const covered = new Set(turns.filter((t) => base.has(t.n) && t.ev).map((t) => t.ev));
        for (const e of [...CE].sort((x, y) => x.rank - y.rank)) { // 중요한 핵심 사건부터 한 턴씩(Why 턴 우선, 그다음 근거가 사건 첫 줄에 가까운 턴)
          if (picked.size >= k) break; if (covered.has(e.id)) continue;
          const cand = facts.filter((t) => t.ev === e.id && !picked.has(t.n)).sort((x, y) => (y.type === 'why' ? 1 : 0) - (x.type === 'why' ? 1 : 0) || Math.abs(startOf(x) - e.lines[0]) - Math.abs(startOf(y) - e.lines[0]));
          if (cand.length) { picked.add(cand[0].n); covered.add(e.id); } }
        const kRest = k - picked.size;
        for (let j = 0; j < kRest && picked.size < facts.length; j++) { const target = ((j + 1) / Math.max(1, kRest)) * nL; let best: (typeof facts)[number] | null = null; for (const t of facts) { if (picked.has(t.n) || !startOf(t)) continue; if (!best || Math.abs(startOf(t) - target) < Math.abs(startOf(best) - target)) best = t; } if (best) picked.add(best.n); }
        const whyT = facts.find((t) => t.type === 'why' && startOf(t)); if (whyT && !picked.has(whyT.n) && picked.size && !turns.some((t) => (base.has(t.n) || picked.has(t.n)) && t.type === 'why')) { const ps = [...picked].map((n) => turns.find((t) => t.n === n)!).filter((t) => !CE.some((e) => e.id === t.ev) || turns.filter((u) => u.ev === t.ev && picked.has(u.n)).length > 1); const rep0 = ps.sort((x, y) => Math.abs(startOf(x) - startOf(whyT)) - Math.abs(startOf(y) - startOf(whyT)))[0]; if (rep0) { picked.delete(rep0.n); picked.add(whyT.n); } }
        turns.forEach((t) => { t.inModel = base.has(t.n) || picked.has(t.n); });
      }
      { const claims = turns.filter((t) => !t.open).map((t) => ({ id: `t${t.n}`, q: t.q, a: t.model })); const un = await verifyClaims(claims); un.forEach((why, id) => bad.push(`턴 ${id.slice(1)}: 원문에서 확인되지 않아요 (${why})`)); }
      { const items: { id: string; text: string; ko?: string; cap: number }[] = [];
        turns.forEach((t, i) => { if (wcn(t.model) > maxWords) items.push({ id: `m${i}`, text: t.model, ko: t.modelKo, cap: maxWords }); if (wcn(t.q) > maxWords + 1) items.push({ id: `q${i}`, text: t.q, ko: t.qKo, cap: maxWords + 1 }); });
        const fx = await shorten(items);
        fx.forEach((v, id) => { const i = Number(id.slice(1)); const t = turns[i]; if (id[0] === 'm') { const keepKeys = t.keys.every((k: string) => v.text.toLowerCase().includes(k.slice(0, Math.max(3, k.length - 2)))); if (keepKeys) { t.model = v.text; if (v.ko) t.modelKo = v.ko; } } else { t.q = v.text; if (v.ko) t.qKo = v.ko; } });
        turns.forEach((t, i) => { if (wcn(t.model) > maxWords) bad.push(`턴 ${i + 1}: 모범 답이 ${maxWords}단어를 넘어요`); if (wcn(t.q) > maxWords + 1) bad.push(`턴 ${i + 1}: 질문이 ${maxWords + 1}단어를 넘어요`); }); }
      { const sf = (t: any) => [t.q, t.model]; let st = lexStats(turns.flatMap(sf)); if (lexOver(st)) { const items: { id: string; text: string; ko?: string; hard: string[] }[] = []; turns.forEach((t, i) => { const hq = [...lexStats([t.q]).hard.keys()], hm = [...lexStats([t.model]).hard.keys()]; if (hq.length) items.push({ id: `q${i}`, text: t.q, ko: t.qKo, hard: hq }); if (hm.length) items.push({ id: `m${i}`, text: t.model, ko: t.modelKo, hard: hm }); }); const fx = await simplify(items); fx.forEach((v, id) => { const i = Number(id.slice(1)); const t = turns[i]; if (id[0] === 'm') { const keepKeys = t.keys.every((k: string) => v.text.toLowerCase().includes(k.slice(0, Math.max(3, k.length - 2)))); if (keepKeys) { t.model = v.text; if (v.ko) t.modelKo = v.ko; } } else { t.q = v.text; if (v.ko) t.qKo = v.ko; } }); st = lexStats(turns.flatMap(sf)); } if (lexOver(st)) bad.push(lexMsg('시나리오 질문·모범 답', st)); }
      CE.forEach((e) => { const ts = turns.filter((t) => !t.open && t.ev === e.id); if (!ts.length) { bad.push(`핵심 사건 ${e.id}(${e.en.slice(0, 40)})에 대한 질문이 없어요`); return; }
        if (!ts.some((t) => { const nums = [...t.evidence.matchAll(/\d+/g)].map((m) => +m[0]); return nums.length && Math.min(...nums) <= e.lines[1] + 4 && Math.max(...nums) >= e.lines[0] - 4; })) bad.push(`핵심 사건 ${e.id}: 질문의 근거 줄이 사건 범위(L${e.lines[0]}-${e.lines[1]})와 맞지 않아요`); });
      { const mp = turns.filter((t) => t.inModel && (t.phase === 'plot' || t.phase === 'problem')); const seen3 = [0, 0, 0]; mp.forEach((t) => { const nums = [...t.evidence.matchAll(/\d+/g)].map((m) => +m[0]); if (nums.length) seen3[Math.min(2, Math.floor(((nums[0] - 1) / Math.max(1, nLines)) * 3))]++; }); (['앞', '중간', '끝'] as const).forEach((nm, k) => { if (nLines >= 9 && !seen3[k]) bad.push(`모델 대화(inModel)가 책 ${nm}부분을 다루지 않아요`); }); }
      { const fact = turns.filter((t) => !t.open).length, why = turns.filter((t) => !t.open && t.type === 'why').length, op = turns.filter((t) => t.open && t.type !== 'askback').length; const lim = ({ b1ab: [3, 5, 1, 2, 3], b1cd: [3, 5, 1, 2, 3], b2: [4, 7, 1, 2, 4], b3: [7, 10, 2, 3, 5], b45: [9, 13, 3, 4, 6] } as Record<string, number[]>)[band];
        if (fact < lim[0] || fact > lim[1]) bad.push(`사실 턴 ${fact}개(권장 ${lim[0]}~${lim[1]})`); if (why > lim[2]) bad.push(`Why 턴 ${why}개(최대 ${lim[2]})`); if (op < lim[3] || op > lim[4]) bad.push(`의견·연결 턴 ${op}개(권장 ${lim[3]}~${lim[4]})`); }
      { const mt = turns.filter((t) => t.inModel); const want = counts.model_turns as number; if (mt.length < want - 1 || mt.length > want + 1) bad.push(`모델 턴 ${mt.length}개(권장 ${want})`); if (mt.length && mt[0].n !== 1) bad.push('모델 대화가 첫 턴에서 시작하지 않아요'); if (mt.length && mt[mt.length - 1].type !== 'askback') bad.push('모델 대화가 되묻기로 끝나지 않아요'); if (turns.some((t) => t.inModel && !t.react)) bad.push('모델 턴에 AI 반응(react)이 없어요'); }
      { const plot = turns.filter((t) => t.phase === 'plot' || t.phase === 'problem'); const seen = [0, 0, 0]; plot.forEach((t) => { const nums = [...t.evidence.matchAll(/\d+/g)].map((m) => +m[0]); if (nums.length) seen[Math.min(2, Math.floor(((nums[0] - 1) / Math.max(1, nLines)) * 3))]++; }); (['앞', '중간', '끝'] as const).forEach((nm, k) => { if (nLines >= 9 && !seen[k]) bad.push(`줄거리 턴이 책 ${nm}부분을 다루지 않아요`); }); }
      if (turns.length && turns[turns.length - 1].type !== 'askback') bad.push('마지막 턴이 되묻기(askback)가 아니에요');
      if (turns.some((t, i) => t.type === 'askback' && i < turns.length - 1)) bad.push('되묻기 턴이 마지막이 아니에요');
      varyReacts(turns as { react: string }[], (t) => t.react, (t, v) => { t.react = v; });
      return { scenario: { opening: str(sc.opening), openingKo: str(sc.openingKo), turns, closing: str(sc.closing), closingKo: str(sc.closingKo) }, bad };
      };
      let rc = await attemptC(''); const structC = rc.bad.filter((x) => /사실 턴|Why 턴|의견·연결|모델 턴|되묻기|줄거리 턴|모델 대화\(inModel\)|인정 키워드|근거 줄|원문에서 확인|핵심 사건/.test(x));
      if (structC.length) { const r2 = await attemptC(`\n\nYOUR PREVIOUS ANSWER HAD THESE PROBLEMS (fix every one, keep what was fine): ${structC.join('; ')}`); if (r2.bad.length < rc.bad.length) rc = r2; }
      return json({ scenario: rc.scenario, issues: rc.bad, usage: ctx.usage, engine });
    }
    if (part === 'a') {
      const j = await askJson(key, { max_tokens: 12000, system: SYS_A, messages: [{ role: 'user', content: user }], ctx });
      const allText = L.join(' ').toLowerCase(); const inBook = (w: string) => w.toLowerCase().split(/\s+/).filter(Boolean).every((q) => { const t = q.replace(/[^a-z]/g, ''); if (!t) return true; const st = t.length >= 6 ? t.slice(0, -2) : t.length >= 4 ? t.slice(0, -1) : t; return new RegExp('\\b' + st).test(allText); });
      const vocab0 = arr(j.vocab).map((o) => ({ word: str(o.word), pos: POS.includes(str(o.pos).toUpperCase()) ? str(o.pos).toUpperCase() : 'OTHER', meaning: str(o.meaning), def: str(o.def), syn: '', ex: str(o.ex), exKo: str(o.exKo) })).filter((o) => o.word && o.meaning);
      const occ = (w: string) => { const q = w.toLowerCase().split(/\s+/).map((x) => x.replace(/[^a-z]/g, '')).filter(Boolean); if (!q.length) return 0; const st = q.map((t) => (t.length >= 6 ? t.slice(0, -2) : t.length >= 4 ? t.slice(0, -1) : t)); return (allText.match(new RegExp('\\b' + st.join('[a-z]* '), 'g')) ?? []).length; };
      const vocabIn = vocab0.filter((o) => inBook(o.word)); const maxVoc = Array.isArray(b.must) && b.must.length ? 25 : C.vocab; const mustMode = maxVoc === 25;
      let single = 0; const kept: typeof vocabIn = []; const skipped: typeof vocabIn = [];
      for (const o of vocabIn) { if (!mustMode && occ(o.word) <= 1 && ++single > 3) skipped.push(o); else kept.push(o); }
      const vocab = [...kept, ...skipped].slice(0, maxVoc); const vocabOff = vocab0.length - vocabIn.length;
      // 정답은 항상 a 에 두게 했으므로, 서버가 보기 순서를 섞고 정답 글자를 정한다
      const rawQ = arr(j.quiz) as Record<string, unknown>[]; const fx = rawQ.map((o) => ({ q: str(o.q), a: str(o.a), b: str(o.b), c: str(o.c), d: str(o.d) })); await fixLengthCue(key, ctx, fx); rawQ.forEach((o, i) => { o.a = fx[i].a; o.b = fx[i].b; o.c = fx[i].c; o.d = fx[i].d; });
      const quiz = rawQ.map((o) => { const opts = [str(o.a), str(o.b), str(o.c), str(o.d)]; const ok = opts[0]; for (let i = 3; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [opts[i], opts[k]] = [opts[k], opts[i]]; } return { q: str(o.q), a: opts[0], b: opts[1], c: opts[2], d: opts[3], ans: ['a', 'b', 'c', 'd'][opts.indexOf(ok)], exp: str(o.exp), quote: inText(str(o.quote)) ? str(o.quote) : '', _ok: !!ok }; }).filter((o) => o.q && o.a && o.b && o.c && o.d && o._ok).map(({ _ok, ...r }) => r);
      while (quiz.length > C.quiz) quiz.splice(Math.floor(quiz.length / 2), 1); // 문항이 너무 많이 나오면 가운데 문항부터 뺀다(첫 문항과 결말 문항은 지킨다)
      const g = (j.guide ?? {}) as Record<string, unknown>;
      const cntIssues: string[] = []; if (want('quiz') && quiz.length < qMin) cntIssues.push(`Quiz ${quiz.length}개(이 레벨 ${qMin}~${C.quiz}개): 원문에서 의미 있는 문항이 부족했어요`); if (want('vocab') && !mustMode && vocab.length < vMin) cntIssues.push(`Vocab ${vocab.length}개(이 레벨 ${vMin}~${C.vocab}개): 원문에서 쓸 만한 단어가 부족했어요`);
      if (want('quiz') && quiz.length) { const qf = (o: any) => [o.q, o.a, o.b, o.c, o.d]; let st = lexStats(quiz.flatMap(qf)); if (lexOver(st)) { const items: { id: string; text: string; hard: string[] }[] = []; quiz.forEach((o: any, i) => (['q', 'a', 'b', 'c', 'd'] as const).forEach((k) => { const h = [...lexStats([o[k]]).hard.keys()]; if (h.length) items.push({ id: `${i}:${k}`, text: o[k], hard: h }); })); const fx = await simplify(items); fx.forEach((v, id) => { const [i, k] = id.split(':'); (quiz as any)[Number(i)][k] = v.text; }); st = lexStats(quiz.flatMap(qf)); } if (lexOver(st)) cntIssues.push(lexMsg('Quiz', st)); }
      if (want('guide') && str(g.en)) { const st = lexStats([str(g.en)]); if (lexOver(st)) cntIssues.push(lexMsg('Guide', st)); }
      if (want('vocab') && vocab.length) { const st = lexStats(vocab.flatMap((o: any) => [str(o.def), str(o.ex)])); if (lexOver(st)) cntIssues.push(lexMsg('Vocab 정의·예문', st)); }
      let qb = new Map<string, string>(); if (want('quiz') && quiz.length) { qb = await verifyClaims(quiz.map((o: any, i) => ({ id: `q${i + 1}`, q: o.q, a: o[o.ans] }))); } // 질문의 전제와 정답이 원문에 있는지 따로 확인
      // 오답 보기 점검: 정답과 뜻이 겹치거나 질문에 답이 되지 않는 보기는 한 번만 다시 쓴다
      if (want('quiz') && quiz.length) {
        try {
          const dj = await askJson(key, { max_tokens: 7000, effort: 'low', system: HS('distractor'), messages: [{ role: 'user', content: HU('distractor', { lines: lines, questions: JSON.stringify(quiz.map((o: any, i) => ({ i, q: o.q, a: o.a, b: o.b, c: o.c, d: o.d, correct: o.ans, correctIsLongest: (() => { const ls = ['a', 'b', 'c', 'd'].map((x) => String(o[x]).length); const m = Math.max(...ls); return String(o[o.ans]).length === m && ls.filter((x) => x === m).length === 1; })() }))) }) }], ctx });
          for (const f of arr(dj.fix)) { const t: any = quiz[Number(f.i)]; const k = str(f.opt); const tx = str(f.text); if (t && ['a', 'b', 'c', 'd'].includes(k) && k !== t.ans && tx && tx.split(/\s+/).length <= 8 && !['a', 'b', 'c', 'd'].some((x) => t[x].toLowerCase() === tx.toLowerCase())) t[k] = tx; }
        } catch { /* 점검 실패는 건너뛴다 */ }
      }
      // 보기 겹침 점검(코드): 한 보기가 다른 보기에 통째로 들어 있으면(예: "The rain forest" / "The rain forest pirates") 정답이 티가 나거나 둘 다 맞을 수 있어서, 오답 쪽만 다시 쓴다. 한 단어만 다른 같은 틀의 보기는 좋은 보기라서 건드리지 않는다.
      if (want('quiz') && quiz.length) {
        const nzq = (x: string) => x.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
        const subs = (x: string[], y: string[]) => x.length > 0 && x.length < y.length && x.every((t) => y.includes(t));
        const SILLY = /\b(pirates?|ninjas?|dinosaurs?|mummies|mummy|dragons?|aliens?|robots?|monsters?|wizards?|zombies?|unicorns?|vampires?|superheroes?|spaceships?|mermaids?)\b/g; const bookLow = L.join(' ').toLowerCase(); // 책에 없는 엉뚱한 낱말이 든 오답은 쓰지 않는다
        const offend = (o: any) => { const keys = ['a', 'b', 'c', 'd'] as const; const res = new Set<string>(); keys.forEach((k) => { if (k !== o.ans && (String(o[k]).toLowerCase().match(SILLY) ?? []).some((w) => !bookLow.includes(w.replace(/(ies)$/, 'y').replace(/s$/, '')))) res.add(k); }); for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) { if (i === k) continue; const x = nzq(o[keys[i]]), y = nzq(o[keys[k]]); const same = x.length === y.length && x.every((t, n) => t === y[n]); if (subs(x, y) || same) { if (keys[i] !== o.ans) res.add(keys[i]); else if (keys[k] !== o.ans) res.add(keys[k]); } } return [...res]; };
        const items = quiz.map((o: any, i) => ({ i, q: o.q, a: o.a, b: o.b, c: o.c, d: o.d, correct: o.ans, rewrite: offend(o) })).filter((x) => x.rewrite.length);
        if (items.length) {
          try {
            const rj = await askJson(key, { max_tokens: 4000, effort: 'low', system: HS('overlap'), messages: [{ role: 'user', content: HU('overlap', { lines: lines, items: JSON.stringify(items) }) }], ctx });
            for (const f of arr(rj.fix)) { const t: any = quiz[Number(f.i)]; const k = str(f.opt); const tx = str(f.text); if (!t || !['a', 'b', 'c', 'd'].includes(k) || k === t.ans || !tx || tx.split(/\s+/).length > 8) continue; const keep = { ...t, [k]: tx }; if (offend(keep).includes(k)) continue; t[k] = tx; }
          } catch { /* 보정 실패는 건너뛴다 */ }
          const left = quiz.filter((o: any) => offend(o).length).length; if (left) cntIssues.push(`Quiz 보기가 서로 겹치는 문항 ${left}개`);
        }
        // 자동 고치기: (1) 원문에서 확인되지 않은 문항, (2) 퀴즈 근거가 없는 핵심 사건 — 해당 문항을 원문에 분명히 나온 사실로 다시 쓰게 하고, 사실 확인을 통과한 것만 받아들인다
        {
          const nl2 = L.map((x) => x.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim()); const st2: number[] = []; let J2 = ''; nl2.forEach((x) => { st2.push(J2.length); J2 += x + ' '; });
          const lineOf2 = (qt: string) => { const t = qt.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim(); if (!t) return -1; const k = J2.indexOf(t.slice(0, 50)); if (k < 0) return -1; let ln = 0; for (let n = 0; n < st2.length; n++) { if (st2[n] <= k) ln = n; else break; } return ln + 1; };
          const targets: { i: number; why: string; ev?: CEv }[] = [...qb.keys()].map((id) => ({ i: Number(id.slice(1)) - 1, why: `the claim cannot be confirmed from the text (${qb.get(id)})` }));
          if (CE.length) { const pl = quiz.map((o: any) => lineOf2(o.quote)); const used = new Set(targets.map((t) => t.i));
            CE.forEach((e) => { if (pl.some((p, n) => p > 0 && p >= e.lines[0] - 3 && p <= e.lines[1] + 3 && !used.has(n))) return; if (pl.some((p) => p > 0 && p >= e.lines[0] - 3 && p <= e.lines[1] + 3 && !used.has(pl.indexOf(p)))) return;
              const cand = quiz.map((_, n) => n).filter((n) => !used.has(n) && n < quiz.length - 1).sort((x, y) => { const dx = Math.abs((pl[x] > 0 ? pl[x] : 0) - (e.lines[0] + e.lines[1]) / 2), dy = Math.abs((pl[y] > 0 ? pl[y] : 0) - (e.lines[0] + e.lines[1]) / 2); return dy - dx; }); // 사건에서 가장 먼 곳의 문항을 바꾼다(마지막 문항은 결말 문항이라 건드리지 않는다)
              const covered = (n: number) => CE.some((e2) => e2.id !== e.id && pl[n] > 0 && pl[n] >= e2.lines[0] - 3 && pl[n] <= e2.lines[1] + 3); const pick = cand.find((n) => !covered(n)) ?? cand[0]; if (pick !== undefined) { used.add(pick); targets.push({ i: pick, why: `replace it with a question about core event ${e.id}`, ev: e }); } }); }
          if (targets.length) {
            try {
              const rj = await askJson(key, { max_tokens: 6000, effort: 'low', system: HS('rewriteQuiz'), messages: [{ role: 'user', content: HU('rewriteQuiz', { lines: lines, maxOpt: tier === 'B' ? 5 : tier === 'I' ? 7 : 9, items: JSON.stringify(targets.map((t) => ({ i: t.i, old: { q: (quiz[t.i] as any).q, a: (quiz[t.i] as any)[(quiz[t.i] as any).ans] }, reason: t.why, lines: t.ev ? `L${t.ev.lines[0]}-${t.ev.lines[1]}: ${t.ev.en}` : undefined }))) }) }], ctx });
              const cands = arr(rj.fix).map((f) => ({ i: Number(f.i), q: str(f.q), opts: [str(f.a), str(f.b), str(f.c), str(f.d)], exp: str(f.exp), quote: str(f.quote) })).filter((f) => targets.some((t) => t.i === f.i) && f.q && f.opts.every(Boolean) && inText(f.quote));
              const again = await verifyClaims(cands.map((f) => ({ id: `q${f.i + 1}`, q: f.q, a: f.opts[0] })));
              let okN = 0; for (const f of cands) { if (again.has(`q${f.i + 1}`)) continue; const ok = f.opts[0]; const o = [...f.opts]; for (let n = 3; n > 0; n--) { const k = Math.floor(Math.random() * (n + 1)); [o[n], o[k]] = [o[k], o[n]]; } Object.assign(quiz[f.i], { q: f.q, a: o[0], b: o[1], c: o[2], d: o[3], ans: ['a', 'b', 'c', 'd'][o.indexOf(ok)], exp: f.exp, quote: f.quote }); qb.delete(`q${f.i + 1}`); okN++; }
              cntIssues.push(`Quiz 자동 고치기 ${okN}/${targets.length}건 적용`);
            } catch { /* 고치기 실패는 건너뛴다 */ }
          }
        }
        // 핵심 사건 커버리지: 퀴즈 근거(quote) 줄이 사건 줄 범위(±3)에 들어오는 문항이 있어야 한다
        if (CE.length) {
          const nl = L.map((x) => x.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim()); const starts: number[] = []; let J = ''; nl.forEach((x) => { starts.push(J.length); J += x + ' '; });
          const lineOf = (qt: string) => { const t = qt.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim(); if (!t) return -1; const k = J.indexOf(t.slice(0, 50)); if (k < 0) return -1; let ln = 0; for (let n = 0; n < starts.length; n++) { if (starts[n] <= k) ln = n; else break; } return ln + 1; };
          const pl = quiz.map((o: any) => lineOf(o.quote));
          CE.forEach((e) => { if (!pl.some((p) => p > 0 && p >= e.lines[0] - 3 && p <= e.lines[1] + 3)) cntIssues.push(`핵심 사건 ${e.id}(${e.en.slice(0, 40)})를 근거로 하는 퀴즈가 없어요`); });
        }
      }
      qb.forEach((why, id) => cntIssues.push(`Quiz ${id.slice(1)}번: 원문에서 확인되지 않아요 (${why})`));
      return json({ genre: str(j.genre) === 'Nonfiction' ? 'Nonfiction' : 'Fiction', theme: str(j.theme).slice(0, 40), guide: { en: str(g.en), ko: str(g.ko) }, vocab, quiz, issues: cntIssues, dropped: { quote: quiz.filter((x) => !x.quote).length, vocabNotInText: vocabOff }, usage: ctx.usage, engine });
    }

    const bank = Array.isArray(b.bank) ? b.bank.slice(0, 80).map((x: Record<string, string>) => `${str(x.sec)} | ${str(x.q)} | ${str(x.qKo)} | ${str(x.st)}`).join('\n') : '';
    if (want('wr')) user += `\n\nWRITING QUESTION BANK (sec | question | Korean | standard starter):\n${bank}`;
    const j = await askJson(key, { max_tokens: 16000, system: SYS_B, messages: [{ role: 'user', content: user }], ctx });
    const wrIssues: string[] = [];
    const capR = tier === 'B' ? 10 : tier === 'I' ? 14 : 18;
    const capF = tier === 'B' ? maxWords + 1 : tier === 'I' ? Math.max(16, maxWords + 6) : 99; // 사실 칸 답 길이: B 는 Lexile 표(4~7단어 안팎), I 는 한 칸 1~2문장 안
    const nzf = (x: string) => x.toLowerCase().replace(/\ban?\b/g, 'a').replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim();
    const fitsFrame = (st: string, a: string) => { const parts = st.split(/_{2,}/).map(nzf); const A = nzf(a); let pos = 0; for (let k = 0; k < parts.length; k++) { const p = parts[k]; if (!p) continue; const at = A.indexOf(p, pos); if (at < 0) return false; if (k === 0 && at !== 0) return false; pos = at + p.length; } const last = parts[parts.length - 1]; return !last || A.endsWith(last); };
    const wcw = (x: string) => x.split(/\s+/).filter(Boolean).length;
    const preOf = (st: string) => st.split('____')[0].trim().toLowerCase().replace(/\s+/g, ' ');
    const startsOk = (st: string, a: string) => { const pre = preOf(st); return !pre || a.toLowerCase().replace(/\s+/g, ' ').startsWith(pre); };
    const wr = arr(j.wr).map((o, i) => {
      const hint = (Array.isArray(o.hint) ? o.hint : String(o.hint ?? '').split('/')).map((x) => str(x)).filter(Boolean).slice(0, 4);
      const hint2 = (Array.isArray(o.hint2) ? o.hint2 : String(o.hint2 ?? '').split('/')).map((x) => str(x)).filter(Boolean).slice(0, 4);
      const sec = /^WR0[1-5]$/.test(str(o.sec)) ? str(o.sec) : ''; const opinion = sec === 'WR04' || sec === 'WR05';
      const st = str(o.st); const a = str(o.a); const nb = (st.match(/____/g) ?? []).length;
      const src = (Array.isArray(o.src) ? o.src : []).map((v) => Number(v)).filter((v) => Number.isInteger(v) && v >= 1 && v <= L.length).slice(0, 4);
      if (tier === 'B' && !startsOk(st, a)) wrIssues.push(`${i + 1}번 답이 Starter로 시작하지 않아요.`);
      if (opinion && a.split(/\s+/).filter(Boolean).length > capR) wrIssues.push(`${i + 1}번 의견 답이 ${capR}단어보다 길어요.`);
      if (!opinion && a.split(/\s+/).filter(Boolean).length > capF) wrIssues.push(`${i + 1}번 사실 답이 ${capF}단어보다 길어요.`);
      if (opinion && nb > 1 && tier === 'B' && hint2.length < 2) wrIssues.push(`${i + 1}번 두 번째 빈칸 Hint가 ${hint2.length}개예요.`);
      if (!opinion && !src.length) wrIssues.push(`${i + 1}번 근거 줄(src)이 없어요.`);
      if (!hint.length) wrIssues.push(`${i + 1}번 Hint가 없어요.`);
      const qq = str(o.q).toLowerCase(); const title = sec === 'WR01' ? 'INTRODUCTION' : sec === 'WR02' ? (genre === 'Nonfiction' ? 'TOPIC' : /\b(where|setting|place|time)\b/.test(qq) ? 'SETTING' : 'CHARACTER') : sec === 'WR03' ? (genre === 'Nonfiction' ? 'FACTS' : 'STORY') : sec === 'WR04' ? 'FAVORITE' : sec === 'WR05' ? (/\b(learn|lesson|message|moral)\b/.test(qq) ? 'LESSON' : 'OPINION') : '';
      return { type: 'main', sec, title, q: str(o.q), qKo: str(o.qKo), a, aKo: str(o.aKo), st, hint: hint.join(' / ') + (hint2.length ? ' // ' + hint2.join(' / ') : ''), _n: hint.length, _src: src, _op: opinion };
    }).filter((o) => o.q && o.a && (tier !== 'B' || o.st.includes('____')));
    if (want('wr') && L.length >= 9) { const third = L.length / 3; const seen = [0, 0, 0]; wr.forEach((w) => w._src.forEach((n) => { seen[Math.min(2, Math.floor((n - 1) / third))]++; })); (['앞', '중간', '끝'] as const).forEach((nm, k) => { if (!seen[k]) wrIssues.push(`책 ${nm}부분을 근거로 하는 문항이 없어요.`); }); }
    if (want('wr') && CE.length) CE.forEach((e) => { if (!wr.some((w) => w._src.some((n) => n >= e.lines[0] - 3 && n <= e.lines[1] + 3))) wrIssues.push(`핵심 사건 ${e.id}(${e.en.slice(0, 40)})를 근거로 하는 문항이 없어요.`); });
    // 자동 보정: 의견 답이 길거나, 답이 Starter로 시작하지 않으면 해당 문항만 다시 쓰게 한다
    if (want('wr')) {
      const bad = wr.map((w, idx) => ({ w, idx })).filter(({ w }) => (tier === 'B' && !startsOk(w.st, w.a)) || (w._op && wcw(w.a) > capR) || (!w._op && wcw(w.a) > capF));
      if (bad.length && tier === 'B') {
        try {
          const rj = await askJson(key, { max_tokens: 5000, effort: 'low', system: HS('wrFrame'), messages: [{ role: 'user', content: HU('wrFrame', { capR: capR, capF: capF, tierI: tier === 'I' ? ' For this level you may split a long answer into TWO short simple sentences (each at most 10 words, no "and/so/who/which" clause joining) instead of dropping facts.' : '', items: JSON.stringify(bad.map(({ w, idx }) => ({ i: idx, op: w._op, q: w.q, st: w.st, a: w.a }))) }) }], ctx });
          let fixed = 0;
          arr(rj.fix).forEach((f) => { const t = wr[Number(f.i)]; const na = str(f.a); if (t && na && startsOk(t.st, na) && (t._op ? wcw(na) <= capR : wcw(na) <= capF)) { t.a = na; if (str(f.aKo)) t.aKo = str(f.aKo); fixed++; } });
          for (let k = wrIssues.length - 1; k >= 0; k--) if (/답이 Starter로 시작하지|의견 답이|사실 답이/.test(wrIssues[k])) wrIssues.splice(k, 1);
          wrIssues.push(`자동 보정 ${fixed}/${bad.length}건 적용`);
        } catch { /* 보정 실패는 무시 */ }
      }
    }
    // 사실 검증: 사실 문항(WR01~WR03, 의견 문항 제외)의 답이 원문에서 확인되는지 원문만 보고 따로 판정하고, 확인되지 않는 문항은 원문에 있는 사실만으로 다시 쓰게 한 뒤 한 번 더 검증한다
    if (want('wr') && wr.length) {
      const factIdx = wr.map((w, i) => ({ w, i })).filter(({ w }) => !w._op);
      const claimsOf = (ix: number[]) => ix.map((i) => ({ id: `w${i}`, q: wr[i].q, a: wr[i].a }));
      const XTRA = ' Report-writing allowances: order words such as "At first", "Then", "Finally" are fine when the events really happen in that order in the text; a question such as "What is the first important fact?" only asks for a true fact of the book, so do not judge importance or ranking; judge only whether each fact in the answer is stated in the text.';
      let bad = await verifyClaims(claimsOf(factIdx.map(({ i }) => i)), XTRA); let fixedN = 0;
      for (let round = 0; round < 2 && bad.size; round++) {
        try {
          const items = [...bad.keys()].map((id) => { const i = Number(id.slice(1)); const w = wr[i]; return { i, q: w.q, st: w.st, a: w.a, problem: bad.get(id) }; });
          const rj = await askJson(key, { max_tokens: 6000, effort: 'low', system: HS('wrFact'), messages: [{ role: 'user', content: HU('wrFact', { lines: lines, items: JSON.stringify(items) }) }], ctx });
          const tmp: { i: number; a: string; st: string; hint: string[]; src: number[]; aKo: string }[] = [];
          arr(rj.fix).forEach((f) => { const i = Number(f.i); const t = wr[i]; const na = str(f.a), ns = str(f.st); const hint = (Array.isArray(f.hint) ? f.hint : []).map((x) => str(x)).filter(Boolean).slice(0, 4);
            if (t && !t._op && na && (tier === 'A' || ns.includes('____')) && hint.length && (tier !== 'B' || startsOk(ns, na)) && bad.has(`w${i}`)) tmp.push({ i, a: na, st: ns, hint, src: (Array.isArray(f.src) ? f.src : []).map((v) => Number(v)).filter((v) => Number.isInteger(v) && v >= 1 && v <= L.length).slice(0, 4), aKo: str(f.aKo) }); });
          const again = await verifyClaims(tmp.map((x) => ({ id: `w${x.i}`, q: wr[x.i].q, a: x.a })), XTRA);
          tmp.forEach((x) => { if (again.has(`w${x.i}`)) { bad.set(`w${x.i}`, again.get(`w${x.i}`)!); return; } const t = wr[x.i]; t.a = x.a; t.st = x.st; t.hint = x.hint.join(' / '); t._n = x.hint.length; if (x.src.length) t._src = x.src; if (x.aKo) t.aKo = x.aKo; fixedN++; bad.delete(`w${x.i}`); });
        } catch { break; }
      }
      if (fixedN) wrIssues.push(`사실 검증: 원문에서 확인되지 않은 답 ${fixedN}건을 원문에 있는 사실로 다시 썼어요`);
      bad.forEach((why, id) => { const i = Number(id.slice(1)); wrIssues.push(`${i + 1}번 답이 원문에서 확인되지 않아요 (${why})`); });
    }
    // 길이 보정(사실 검증 뒤): 검증 단계의 다시 쓰기가 답을 길게 만들 수 있어서, 끝에서 한 번 더 상한을 맞춘다. 줄이기만 하므로 사실은 늘지 않는다. 2차에서는 처음보다 확실히 짧아지면(상한+2 이내) 받아들인다.
    if (want('wr')) {
      for (let round = 0; round < 2; round++) {
        const over = wr.map((w, idx) => ({ w, idx })).filter(({ w }) => (w._op ? wcw(w.a) > capR : wcw(w.a) > capF));
        if (!over.length) break;
        try {
          const rj = await askJson(key, { max_tokens: 5000, effort: 'low', system: HS('wrLen'), messages: [{ role: 'user', content: HU('wrLen', { capR: capR, capF: capF, stCond: tier === 'B' ? 'It must still start with the words of its starter "st" before the first blank and fill every blank' : 'It must still begin with the SAME first two words as the old answer', sentForm: tier === 'I' ? 'ONE or TWO short simple sentences (when one sentence needs "and/so/who/which/that" to join clauses, split it into two plain sentences of at most 10 words each)' : 'ONE natural complete sentence', stReturn: tier === 'B' ? 'Also return the matching Sentence Starter "st": it is the answer with the SAME words hidden as "____" (the same number of blanks as the old "st", the same hidden words), written exactly like the new answer, so that filling the blanks gives "a" word for word.' : '', items: JSON.stringify(over.map(({ w, idx }) => ({ i: idx, op: w._op, max: w._op ? capR : capF, now: wcw(w.a), q: w.q, st: w.st, a: w.a }))) }) }], ctx });
          arr(rj.fix).forEach((f) => { const t = wr[Number(f.i)]; const na = str(f.a); if (!t || !na) return; const cap = t._op ? capR : capF; const nw = wcw(na); const ns = str(f.st);
            const stOk = ns.includes('____') && (ns.match(/____/g) ?? []).length === (t.st.match(/____/g) ?? []).length && fitsFrame(ns, na);
            const sameStart = (x: string, y: string) => x.trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase() === y.trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase(); // 3레벨: 새 답이 예전 답과 같은 말로 시작하면 된다(Starter 는 나중에 코드가 다시 만든다)
            const frameOk = tier === 'B' ? startsOk(t.st, na) && (stOk || fitsFrame(t.st, na)) : tier === 'A' || sameStart(t.a, na);
            if ((nw <= cap || (round > 0 && nw <= cap + 2 && nw < wcw(t.a))) && frameOk) { t.a = na; if (tier === 'B' && stOk) t.st = ns; if (str(f.aKo)) t.aKo = str(f.aKo); } });
        } catch { break; }
      }
      const still = wr.filter((w) => (w._op ? wcw(w.a) > capR : wcw(w.a) > capF)).length;
      for (let k = wrIssues.length - 1; k >= 0; k--) if (/사실 답이/.test(wrIssues[k])) wrIssues.splice(k, 1);
      if (still) wrIssues.push(`답 길이 상한을 못 맞춘 문항 ${still}개`);
      if (tier !== 'B') wr.forEach((w) => { // 3~5레벨: Starter 없음. 힌트는 답 문장에 나오는 순서의 짧은 덩어리(2~4개)
        w.st = ''; const al = ' ' + w.a.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ') + ' ';
        let hh = String(w.hint).split(/\s*\/\/?\s*/).map((x) => x.trim()).filter(Boolean).filter((x) => x.split(/\s+/).length <= 4 && al.includes(' ' + x.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim() + ' '));
        hh = hh.filter((x, i) => !hh.some((y, k) => k !== i && (y.toLowerCase() === x.toLowerCase() ? k < i : y.toLowerCase().includes(x.toLowerCase()))));
        hh.sort((x, y) => al.indexOf(' ' + x.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').trim() + ' ') - al.indexOf(' ' + y.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').trim() + ' '));
        if (hh.length < 2) { const STOP = new Set(['that', 'this', 'with', 'then', 'they', 'them', 'were', 'have', 'from', 'what', 'when', 'into', 'there', 'their', 'about', 'because', 'after', 'finally', 'first', 'later', 'next']); const rest = w.a.split(/\s+/).map((x: string) => x.replace(/[^A-Za-z']/g, '')).filter((x: string) => x.length >= 4 && !STOP.has(x.toLowerCase()) && !hh.some((y) => y.toLowerCase().includes(x.toLowerCase()))); for (const x of rest) { if (hh.length >= 3) break; hh.push(x); } }
        w.hint = hh.slice(0, 4).join(' / '); w._n = Math.max(1, hh.length); });
      wr.forEach((w, i) => { if (tier === 'B' && !fitsFrame(w.st, w.a)) wrIssues.push(`${i + 1}번 Starter 틀과 답이 달라요(빈칸을 채우면 답과 같아야 해요)`); });
    }
    const sdlg = arr(j.sdlg).map((o) => ({ a: str(o.a), b: str(o.b) })).filter((o) => o.a && o.b);
    const bset = new Set(sdlg.map((x) => norm(x.b))); // SPK Sentence 는 대화문 속 학생(B) 문장에서만 고른다
    const qOf = new Map(sdlg.map((x) => [norm(x.b), x.a]));
    const ssent = arr(j.ssent).map((o) => ({ a: qOf.get(norm(str(o.sentence))) ?? '', sentence: str(o.sentence), meaning: str(o.meaning) })).filter((o) => bset.has(norm(o.sentence)) && o.meaning && o.a);
    { const st = lexStats(wr.map((o: any) => str(o.a))); if (lexOver(st)) wrIssues.push(lexMsg('WRT 답', st)); } // 사실 검증을 거친 문장이라 자동으로 고치지 않고 경고만 한다
    return json({ wr: wr.map(({ _n, _src, _op, ...r }) => r), wrIssues, ssent, sdlg, dropped: { hint: wr.filter((x) => x._n < 1).length }, usage: ctx.usage, engine });
  } catch (e) {
    const err = e as Error & { status?: number };
    return json({ error: err.message ?? String(e) }, err.status ?? 500);
  }
});
