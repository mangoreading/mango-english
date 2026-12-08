import { useEffect, useState } from 'react';
import { supabase } from '../../shared/supabase';

/** SPK 시나리오(AI 토론용) — book_scenarios 테이블의 한 권 분량을 보고 고친다. 간략보기 / 전체보기 */
type Hint = { frame?: string; words?: string[] };
type Turn = { n?: number; phase?: string; type?: string; skill?: string; q?: string; qKo?: string; model?: string; modelKo?: string; react?: string; keys?: string[]; alt?: string[]; open?: boolean; easier?: string; follow?: string; hint?: Hint; inModel?: boolean };
type Scn = { opening?: string; openingKo?: string; closing?: string; closingKo?: string; turns: Turn[] };

export const scnCodes = new Set<string>();
export async function loadScnCodes() { const { data } = await supabase.from('book_scenarios').select('code'); scnCodes.clear(); (data ?? []).forEach((r: { code: string }) => scnCodes.add(r.code)); }

const csv = (a?: string[]) => (a ?? []).join(', ');
const unCsv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

export function ScenarioTab({ code, onSaved }: { code: string; onSaved?: () => void }) {
  const [s, setS] = useState<Scn | null>(null); const [msg, setMsg] = useState('불러오는 중…'); const [full, setFull] = useState(false); const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState<Set<number>>(new Set()); const [dirty, setDirty] = useState(false);
  useEffect(() => { setS(null); setEdit(false); setDirty(false); setOpen(new Set()); if (!code) { setMsg('Book Code를 먼저 저장하세요.'); return; }
    supabase.from('book_scenarios').select('scenario').eq('code', code).maybeSingle().then(({ data, error }) => { if (error) setMsg('불러오지 못했어요: ' + error.message); else if (!data) setMsg('등록된 시나리오가 없어요. Book Summary의 [AI 생성]에서 "SPK 시나리오"를 만들어 주세요.'); else setS({ ...(data.scenario as Scn), turns: (data.scenario as Scn).turns ?? [] }); }); }, [code]);
  if (!s) return <div className="ct-empty">{msg}</div>;
  const setTurn = (i: number, p: Partial<Turn>) => { setDirty(true); setS({ ...s, turns: s.turns.map((t, j) => (j === i ? { ...t, ...p } : t)) }); };
  const top = (p: Partial<Scn>) => { setDirty(true); setS({ ...s, ...p }); };
  const save = async () => { const { error } = await supabase.from('book_scenarios').upsert({ code, scenario: s, updated_at: new Date().toISOString() }, { onConflict: 'code' }); if (error) return setMsg('저장하지 못했어요: ' + error.message); setDirty(false); setEdit(false); setMsg('저장했어요.'); onSaved?.(); };
  const toggle = (i: number) => setOpen((o) => { const n = new Set(o); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const In = (v: string | undefined, f: (x: string) => void, ph?: string) => <input className="ct-in" placeholder={ph} value={v ?? ''} onChange={(e) => f(e.target.value)} />;
  const Row = (l: string, v: React.ReactNode, ok = false) => v ? <div className="ct-spkr"><span className="ct-spkl">{l}</span><span className={ok ? 'ok' : ''}>{v}</span></div> : null;

  const ends = (full || edit) && <div className="ct-row ct-spkv"><div className="ct-spkh"><b>시작·끝</b></div><div className="ct-spkb">
    {edit ? <>{In(s.opening, (x) => top({ opening: x }), '시작 멘트(영어)')}{In(s.openingKo, (x) => top({ openingKo: x }), '시작 멘트(한글)')}{In(s.closing, (x) => top({ closing: x }), '마무리 멘트(영어)')}{In(s.closingKo, (x) => top({ closingKo: x }), '마무리 멘트(한글)')}</>
      : <>{Row('시작 멘트', s.opening)}{Row('시작(한글)', s.openingKo)}{Row('마무리 멘트', s.closing)}{Row('마무리(한글)', s.closingKo)}</>}</div></div>;

  const body = s.turns.map((t, i) => edit ? (
    <div className="ct-row ct-card" key={i}><div className="ct-ch"><b>{i + 1}</b><span className="muted">{t.phase} · {t.type} · {t.skill}{t.open ? ' · 열린 질문' : ''}</span></div>
      {In(t.q, (x) => setTurn(i, { q: x }), 'A 질문(영어)')}{In(t.qKo, (x) => setTurn(i, { qKo: x }), 'A 질문(한글)')}{In(t.model, (x) => setTurn(i, { model: x }), 'B 모범 답')}{In(t.modelKo, (x) => setTurn(i, { modelKo: x }), 'B 모범 답(한글)')}
      {In(t.react, (x) => setTurn(i, { react: x }), 'AI 반응')}{In(csv(t.alt), (x) => setTurn(i, { alt: unCsv(x) }), '허용하는 다른 답 (쉼표로 구분)')}{In(csv(t.keys), (x) => setTurn(i, { keys: unCsv(x) }), '핵심 단어 (쉼표로 구분)')}
      {In(t.easier, (x) => setTurn(i, { easier: x }), '막힐 때 쉬운 질문')}{In(t.follow, (x) => setTurn(i, { follow: x }), '후속 질문')}
      {In(t.hint?.frame, (x) => setTurn(i, { hint: { ...t.hint, frame: x } }), '힌트 문장 틀 예: I like ____ because ____.')}{In(csv(t.hint?.words), (x) => setTurn(i, { hint: { ...t.hint, words: unCsv(x) } }), '힌트 단어 3~4개 (쉼표로 구분)')}</div>
  ) : full ? (
    <div className="ct-row ct-spkv" key={i}><div className="ct-spkh"><b>{i + 1}</b></div><div className="ct-spkb">
      {Row('단계 / 유형', [t.phase, t.type, t.skill, t.open ? '열린 질문' : ''].filter(Boolean).join(' · '))}{Row('A : AI Tutor (질문)', t.q)}{Row('질문 한글', t.qKo)}{Row('B : 학생 모범 답', t.model, true)}{Row('답 한글', t.modelKo)}{Row('A : AI 반응', t.react)}
      {Row('허용하는 다른 답', csv(t.alt))}{Row('핵심 단어', csv(t.keys))}{Row('쉬운 질문(막힐 때)', t.easier)}{Row('후속 질문', t.follow)}{Row('힌트 문장 틀', t.hint?.frame)}{Row('힌트 단어', csv(t.hint?.words))}</div></div>
  ) : (
    <div className="ct-row ct-q" key={i}><div className="ct-qh" onClick={() => toggle(i)}><b>{i + 1}</b><span><div>A: {t.q}</div><div className="ok">B: {t.model || '(열린 질문)'}</div>{t.react && <div>A: {t.react}</div>}</span></div>
      {open.has(i) && <div className="ct-qb">{t.qKo && <div className="ct-s">{t.qKo}</div>}{t.modelKo && <div className="ct-s">{t.modelKo}</div>}{t.hint?.frame && <div className="ct-s">힌트: {t.hint.frame} ({csv(t.hint.words)})</div>}</div>}</div>));

  return <div className="ct-list">
    <div className="ct-bar"><span>총 <b>{s.turns.length}</b>턴</span><span style={{ flex: 1 }} />
      <button type="button" className={`ct-vw ${!full ? 'on' : ''}`} onClick={() => setFull(false)}>간략보기</button><span className="muted">|</span><button type="button" className={`ct-vw ${full ? 'on' : ''}`} onClick={() => setFull(true)}>전체보기</button></div>
    <div className="ct-body">{ends}{body}</div>
    <div className="ct-actions" style={{ marginTop: 8 }}>{msg && <span className="hint">{msg}</span>}<span style={{ flex: 1 }} />
      {edit && dirty && <button type="button" className="ct-b ai" onClick={save}>저장</button>}<button type="button" className="ct-b teal" onClick={() => { setEdit(!edit); setMsg(''); }}>{edit ? '편집 완료' : '시나리오 편집'}</button></div>
    <p className="hint">{full || edit ? '' : '행을 클릭하면 한글 번역과 힌트가 펼쳐집니다. '}편집 후에는 [저장]을 눌러야 반영됩니다.</p></div>;
}
