import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../shared/supabase';
import { WR_QUESTIONS, WR_SECTIONS, WR_STARTERS, tierOf, wrTitle, WR_TITLE_KO, type Kind } from '../../data/writingBank';

/** Book 컨텐츠 등록 팝업의 탭 화면(Guide · Vocab · Book음원 · Quiz · WRT · SPK). */
export type Item = Record<string, string>;
export type ListKey = 'vocab' | 'quiz' | 'wr' | 'ssent' | 'sdlg';
export interface AFile { name: string; url: string; sec: number }
export interface Guide { video: string; en: string; ko: string }
export const LIST_KEYS: ListKey[] = ['vocab', 'quiz', 'wr', 'ssent', 'sdlg'];
const POS = ['NOUN', 'VERB', 'ADJECTIVE', 'ADVERB', 'PREPOSITION', 'PRONOUN', 'CONJUNCTION', 'OTHER'];
const ABCD = ['a', 'b', 'c', 'd'];

/** 예전 모양(ans '1'-'4', sample, prompt, example)을 새 모양으로 바꾼다 */
export function migrate(k: ListKey, it: Item): Item {
  const o = { ...it };
  if (k === 'vocab' && o.ex === undefined && o.example !== undefined) { o.ex = o.example; delete o.example; }
  if (k === 'quiz' && /^[1-4]$/.test(o.ans ?? '')) o.ans = ABCD[+o.ans - 1];
  if (k === 'wr') { if (o.a === undefined && o.sample !== undefined) { o.a = o.sample; delete o.sample; } if (!o.type) o.type = 'main'; if (o.hint === undefined) o.hint = ''; }
  if (k === 'sdlg' && o.a === undefined) { const L = (o.lines ?? '').split('\n'); o.a = (L.find((x) => /^A\s*:/.test(x)) ?? '').replace(/^A\s*:\s*/, ''); o.b = (L.find((x) => /^B\s*:/.test(x)) ?? '').replace(/^B\s*:\s*/, ''); delete o.title; delete o.lines; }
  return o;
}
export const migrateGuide = (g: Partial<Guide> & { summary?: string; topic?: string; questions?: string } | undefined): Guide => ({ video: g?.video ?? '', en: g?.en ?? g?.summary ?? '', ko: g?.ko ?? '' });
export const migrateAudio = (a: { files?: AFile[]; url?: string; file?: string } | undefined): { files: AFile[] } => (a?.files ? { files: a.files } : a?.file || a?.url ? { files: [{ name: a.file || a.url || '', url: a.url ?? '', sec: 0 }] } : { files: [] });

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const sentCount = (t: string) => ((t.match(/[.!?]+(\s|$)/g) ?? []).length) || (t.trim() ? 1 : 0);
const move = <T,>(a: T[], from: number, to: number) => { if (from === to || from < 0 || to < 0) return a; const b = [...a]; const [x] = b.splice(from, 1); b.splice(to, 0, x); return b; };

/** ≡ 손잡이를 끌어서 순서를 바꾸는 줄 */
function useDrag(onMove: (from: number, to: number) => void) {
  const from = useRef<number | null>(null);
  return {
    handle: (i: number) => ({ draggable: true as const, onDragStart: (e: React.DragEvent) => { from.current = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); const row = (e.currentTarget as HTMLElement).closest('.ct-row'); if (row) e.dataTransfer.setDragImage(row, 10, 10); } }),
    row: (i: number) => ({ onDragOver: (e: React.DragEvent) => { if (from.current !== null) e.preventDefault(); }, onDrop: (e: React.DragEvent) => { e.preventDefault(); if (from.current !== null) onMove(from.current, i); from.current = null; } }),
  };
}
const Grip = (p: React.HTMLAttributes<HTMLSpanElement> & { draggable?: boolean }) => <span className="ct-grip" title="끌어서 순서 변경" {...p}>☰</span>;
const Del = ({ onClick }: { onClick: () => void }) => <button type="button" className="ct-del" aria-label="삭제" title="삭제" onClick={onClick}>🗑</button>;

/** 영상·음원 파일을 저장소(book-media)에 올리고 공개 주소를 돌려준다 */
async function uploadMedia(code: string, kind: 'video' | 'audio', f: File): Promise<string> {
  if (!code.trim()) throw new Error('Book Code를 먼저 입력해 주세요.');
  const ext = (f.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
  const base = f.name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40) || kind;
  const path = `${code.trim().replace(/[^A-Za-z0-9_-]+/g, '_')}/${kind}-${Date.now()}-${base}.${ext}`;
  const { error } = await supabase.storage.from('book-media').upload(path, f, { upsert: false, contentType: f.type || undefined });
  if (error) throw new Error(error.message);
  return supabase.storage.from('book-media').getPublicUrl(path).data.publicUrl;
}

/* ============================ Guide ============================ */
export function GuideTab({ g, code, onChange }: { g: Guide; code: string; onChange: (g: Guide) => void }) {
  const [local, setLocal] = useState(''); const [st, setSt] = useState(''); const [bad, setBad] = useState(false);
  useEffect(() => () => { if (local) URL.revokeObjectURL(local); }, [local]);
  async function pick(f: File) {
    setBad(false); setLocal(URL.createObjectURL(f)); setSt('업로드 중… 끝날 때까지 기다려 주세요');
    try { const url = await uploadMedia(code, 'video', f); onChange({ ...g, video: url }); setLocal(''); setSt('업로드했어요. 아래 [저장]을 눌러야 반영돼요.'); }
    catch (e) { setSt('업로드하지 못했어요: ' + (e as Error).message); }
  }
  const src = local || g.video;
  return (
    <div className="ct-form">
      <div className="ct-r"><div className="ct-l">Book Guide Video</div><div className="ct-v">
        {src ? <video key={src} className="ct-video" controls playsInline muted preload="auto" src={src + '#t=0.1'} onError={() => setBad(true)} onLoadedData={() => setBad(false)} /> : <div className="ct-novideo">등록된 영상이 없어요</div>}
        {bad && <div className="hint bad">이 영상은 브라우저에서 재생할 수 없어요. MP4(H.264) 형식으로 올려 주세요.</div>}
        <div className="ct-inl"><input placeholder="https://…" value={g.video} onChange={(e) => onChange({ ...g, video: e.target.value })} />
          <label className="btn-gray bc-sm" style={{ cursor: 'pointer' }}>불러오기<input type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = ''; }} /></label></div>
        <span className="hint">{st || '파일 선택 시 업로드 후 URL 자동 입력됩니다.'}</span></div></div>
      <div className="ct-r"><div className="ct-l">Guide Text<br />(English)</div><div className="ct-v"><textarea className="ct-ta" rows={9} value={g.en} onChange={(e) => onChange({ ...g, en: e.target.value })} /></div></div>
      <div className="ct-r"><div className="ct-l">Guide Text<br />(Korean)</div><div className="ct-v"><textarea className="ct-ta" rows={9} value={g.ko} onChange={(e) => onChange({ ...g, ko: e.target.value })} /></div></div>
    </div>
  );
}

/* ============================ Book음원 ============================ */
export function AudioTab({ files, code, onChange }: { files: AFile[]; code: string; onChange: (f: AFile[]) => void }) {
  const [st, setSt] = useState('');
  const au = useRef<HTMLAudioElement>(null); const blobs = useRef(new Map<string, string>()); // 이번 접속 동안만 재생할 수 있는 파일
  const [now, setNow] = useState<{ i: number; t: number } | null>(null); const [playing, setPlaying] = useState(false);
  const drag = useDrag((a, b) => onChange(move(files, a, b)));
  useEffect(() => () => { blobs.current.forEach((u) => URL.revokeObjectURL(u)); }, []);
  const dur = (u: string) => new Promise<number>((res) => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => res(isFinite(a.duration) ? a.duration : 0); a.onerror = () => res(0); a.src = u; });
  async function add(list: FileList | null) {
    if (!list?.length) return; const out: AFile[] = []; const fails: string[] = []; const arr = [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const [n, f] of arr.entries()) {
      setSt(`업로드 중… ${n + 1}/${arr.length}`); const u = URL.createObjectURL(f); const name = f.name.replace(/\.[^.]+$/, ''); blobs.current.set(name, u); const sec = Math.round(await dur(u));
      let url = ''; try { url = await uploadMedia(code, 'audio', f); } catch (e) { fails.push(`${f.name}: ${(e as Error).message}`); }
      out.push({ name, url, sec });
    }
    onChange([...files, ...out]); setSt(fails.length ? `업로드하지 못한 파일이 있어요(이름과 길이만 기록): ${fails[0]}` : `${arr.length}개를 올렸어요. 아래 [저장]을 눌러야 반영돼요.`);
  }
  async function addUrl() {
    const url = window.prompt('음원 주소(URL)를 넣어 주세요'); if (!url?.trim()) return; const name = decodeURIComponent(url.trim().split('/').pop()?.split('?')[0] ?? 'audio').replace(/\.[^.]+$/, '');
    onChange([...files, { name, url: url.trim(), sec: Math.round(await dur(url.trim())) }]);
  }
  function play(i: number) {
    const el = au.current; const f = files[i]; if (!el || !f) return; const u = f.url || blobs.current.get(f.name);
    if (!u) { window.alert('이 음원은 파일만 기록돼 있어서 지금은 들을 수 없어요. 주소(URL)로 등록하면 들을 수 있어요.'); return; }
    if (now?.i === i && playing) { el.pause(); return; }
    if (now?.i !== i) { el.src = u; setNow({ i, t: 0 }); } el.play().catch(() => undefined);
  }
  return (
    <div className="ct-form">
      <div className="ct-r"><div className="ct-l">Book Audio</div><div className="ct-v">
        <audio ref={au} onTimeUpdate={(e) => setNow((n) => (n ? { ...n, t: e.currentTarget.currentTime } : n))} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setNow(null); }} />
        {files.length ? files.map((f, i) => { const on = now?.i === i; const p = on && f.sec ? Math.min(100, (now!.t / f.sec) * 100) : 0; return (
          <div className="ct-row ct-arow" key={i} {...drag.row(i)}><Grip {...drag.handle(i)} /><b>{i + 1}</b>
            <button type="button" className="ct-play" aria-label="재생" onClick={() => play(i)}>{on && playing ? '❚❚' : '▷'}</button>
            <span className="ct-an" title={f.url || '파일만 기록됨'}>{f.name}</span><span className="ct-pbar"><i style={{ width: `${p}%` }} /></span>
            <span className="ct-time">{mmss(on ? now!.t : 0)} / {mmss(f.sec)}</span><Del onClick={() => onChange(files.filter((_, j) => j !== i))} /></div>); })
          : <div className="ct-empty">등록된 음원이 없어요.</div>}
        <div className="ct-inl" style={{ marginTop: 8 }}><label className="btn-gray bc-sm" style={{ cursor: 'pointer' }}>＋ 음원 파일 추가<input type="file" accept="audio/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} /></label>
          <button type="button" className="btn-gray bc-sm" onClick={addUrl}>＋ URL로 추가</button></div>
        <span className="hint">{st || '☰ 를 끌어 순서를 바꿔요. 파일을 고르면 업로드 후 주소가 자동으로 들어가요.'}</span></div></div>
    </div>
  );
}

/* ============================ 목록 탭 ============================ */
const blank = (k: ListKey): Item => ({ ...(k === 'vocab' ? { word: '', pos: 'NOUN', meaning: '', def: '', syn: '', ex: '', exKo: '' } : k === 'quiz' ? { q: '', a: '', b: '', c: '', d: '', ans: 'a', exp: '', quote: '' }
  : k === 'ssent' ? { a: '', sentence: '', meaning: '', r: '' } : k === 'wr' ? { type: 'main', sec: '', q: '', qKo: '', a: '', aKo: '', st: '', hint: '' } : { a: '', b: '' }) });

interface ListProps { k: ListKey; items: Item[]; onChange: (i: Item[]) => void; edit: boolean; genre?: string; level?: string }

/** 표준 Question · Sentence Starter 은행(레벨·장르에 맞는 것만 보여 주고, 골라 담는다) */
function WrBank({ items, onChange, genre, level }: { items: Item[]; onChange: (i: Item[]) => void; genre: string; level: string }) {
  const kind: Kind = genre === 'Nonfiction' ? 'N' : 'F'; const tier = tierOf(level); const [sec, setSec] = useState('WR01'); const [open, setOpen] = useState(false);
  const qs = WR_QUESTIONS.filter((x) => x[0] === kind && x[1] === sec && x[2] === tier); const sts = WR_STARTERS.filter((x) => x[0] === kind && x[1] === sec && x[2] === tier);
  const used = new Set(items.map((x) => x.q));
  const add = (q: string, qKo: string, st = '') => onChange([...items, { type: 'main', sec, q, qKo, st, a: '', hint: '' }]);
  const all = () => onChange([...items, ...WR_SECTIONS.flatMap((s) => WR_QUESTIONS.filter((x) => x[0] === kind && x[1] === s.id && x[2] === tier && !used.has(x[4])).slice(0, 1).map((x) => ({ type: 'main', sec: s.id, q: x[4], qKo: x[5], st: WR_STARTERS.find((y) => y[0] === kind && y[1] === s.id && y[2] === tier)?.[3] ?? '', a: '', hint: '' })))]);
  return (
    !open ? <button type="button" className="btn-gray bc-sm" style={{ margin: '8px 0' }} onClick={() => setOpen(true)}>표준 질문 은행 열기</button> :
    <div className="ct-bank"><div className="ct-bh"><b>표준 은행</b><span className="muted">{kind === 'N' ? 'Nonfiction' : 'Fiction'} · {level || '-'} → {({ B: 'Beginner', I: 'Intermediate', A: 'Advanced' })[tier]}</span><span style={{ flex: 1 }} />
      <button type="button" className="btn-gray bc-sm" onClick={all}>섹션별 1개씩 담기</button><button type="button" className="btn-gray bc-sm" onClick={() => setOpen(false)}>닫기</button></div>
      <div className="ct-bt">{WR_SECTIONS.map((s, i) => <button type="button" key={s.id} className={s.id === sec ? 'on' : ''} onClick={() => setSec(s.id)}>{i + 1}. {kind === 'N' ? s.koN : s.ko}</button>)}</div>
      {qs.map((x) => <div className="ct-bq" key={x[3]}><span>{x[4]}<br /><small className="muted">{x[5]}</small></span><button type="button" className="btn-gray bc-sm" disabled={used.has(x[4])} onClick={() => add(x[4], x[5], sts[0]?.[3] ?? '')}>{used.has(x[4]) ? '담김' : '＋ 담기'}</button></div>)}
      <div className="ct-bs">{sts.map((x, i) => <span key={i}>{x[3]}</span>)}</div></div>
  );
}

export function ListTab({ k, items, onChange, edit, genre = 'Fiction', level = '1-A' }: ListProps) {
  const vis = items.map((it, i) => ({ it, i }));
  const [fresh, setFresh] = useState<Set<number>>(new Set()); const ed = (i: number) => edit || fresh.has(i); const [full, setFull] = useState(false); const [open, setOpen] = useState<Set<number>>(new Set());
  const drag = useDrag((a, b) => onChange(move(items, vis[a].i, vis[b].i)));
  const set = (i: number, key: string, v: string) => onChange(items.map((it, j) => (j === i ? { ...it, [key]: v } : it)));
  const del = (i: number) => { setFresh(new Set()); onChange(items.filter((_, j) => j !== i)); };
  const hasView = k === 'vocab' || k === 'quiz' || k === 'wr' || k === 'ssent' || k === 'sdlg';
  const compactSpk = (k === 'ssent' || k === 'sdlg') && !full && !edit && fresh.size === 0; // 간략보기: 한 줄씩 보이고 클릭하면 펼쳐진다(편집 중에는 표로)
  const toggle = (i: number) => setOpen((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const F = (i: number, key: string, ph?: string, area?: boolean) => area ? <textarea className="ct-in" rows={2} placeholder={ph} value={items[i][key] ?? ''} onChange={(e) => set(i, key, e.target.value)} /> : <input className="ct-in" placeholder={ph} value={items[i][key] ?? ''} onChange={(e) => set(i, key, e.target.value)} />;
  const typeNo = (n: number) => { const t = vis[n].it.type === 'sub' ? 'sub' : 'main'; return vis.slice(0, n + 1).filter((x) => (x.it.type === 'sub' ? 'sub' : 'main') === t).length; };

  const rowTools = (n: number, i: number) => <><Grip {...drag.handle(n)} />{ed(i) && <Del onClick={() => del(i)} />}</>;
  let body: React.ReactNode;
  if (k === 'vocab') body = vis.map(({ it, i }, n) => ed(i) ? (
    <div className="ct-row ct-card" key={i} {...drag.row(n)}><div className="ct-ch">{rowTools(n, i)}<b>{n + 1}</b></div>
      <div className="ct-g">{F(i, 'word', '단어')}<select className="ct-in" value={it.pos || 'NOUN'} onChange={(e) => set(i, 'pos', e.target.value)}>{POS.map((p) => <option key={p}>{p}</option>)}</select></div>
      {F(i, 'meaning', '뜻(한글)')}{F(i, 'def', '영어 뜻풀이', true)}{F(i, 'syn', '비슷한 말 (쉼표로 구분)')}{F(i, 'ex', '예문', true)}{F(i, 'exKo', '예문 번역', true)}</div>
  ) : full ? (
    <div className="ct-row ct-vfull" key={i} {...drag.row(n)}><Grip {...drag.handle(n)} /><div><b className="ct-w">{it.word}</b>
      <div>{it.pos ? `(${it.pos}) ` : ''}{it.meaning}</div>{it.def && <div className="ct-s">{it.def}</div>}{it.syn && <div className="ct-s">{it.syn}</div>}{it.ex && <div className="ct-s">{it.ex}</div>}{it.exKo && <div className="ct-s">{it.exKo}</div>}</div></div>
  ) : <div className="ct-row ct-line" key={i} {...drag.row(n)}><Grip {...drag.handle(n)} /><b className="ct-w">{it.word}</b><span>{it.meaning}</span></div>);
  else if (k === 'quiz') body = vis.map(({ it, i }, n) => ed(i) ? (
    <div className="ct-row ct-card" key={i} {...drag.row(n)}><div className="ct-ch">{rowTools(n, i)}<b>Q{n + 1}</b></div>{F(i, 'q', '문제', true)}
      {ABCD.map((c) => <div className="ct-opt" key={c}><label><input type="radio" name={`ans${i}`} checked={(it.ans || 'a') === c} onChange={() => set(i, 'ans', c)} />{c}.</label>{F(i, c, `보기 ${c}`)}</div>)}
      {F(i, 'exp', '해설(한글)', true)}{F(i, 'quote', '인용(책 속 문장)', true)}</div>
  ) : (
    <div className="ct-row ct-q" key={i} {...drag.row(n)}><div className="ct-qh" onClick={() => !full && toggle(i)}><Grip {...drag.handle(n)} /><b>Q{n + 1}</b><span>{it.q}</span></div>
      {(full || open.has(i)) && <div className="ct-qb">{ABCD.map((c) => it[c] ? <div key={c} className={(it.ans || 'a') === c ? 'ok' : ''}>{c}. {it[c]}</div> : null)}{it.exp && <div className="ct-s">해설: {it.exp}</div>}{it.quote && <div className="ct-s q">인용: “{it.quote}”</div>}</div>}</div>));
  else if (k === 'ssent' && compactSpk) body = vis.map(({ it, i }, n) => (
    <div className="ct-row ct-q" key={i} {...drag.row(n)}><div className="ct-qh" onClick={() => toggle(i)}><Grip {...drag.handle(n)} /><b>{n + 1}</b><span><div>A: {it.a || '-'}</div><div className="ok">B: {it.sentence}</div>{it.r && <div>A: {it.r}</div>}</span></div>
      {open.has(i) && <div className="ct-qb">{it.meaning && <div className="ct-s">{it.meaning}</div>}</div>}</div>));
  else if (k === 'sdlg' && compactSpk) body = vis.map(({ it, i }, n) => (
    <div className="ct-row ct-q" key={i} {...drag.row(n)}><div className="ct-qh"><Grip {...drag.handle(n)} /><b>{n + 1}</b><span><div>A: {it.a}</div><div className="ok">B: {it.b}</div></span></div></div>));
  else if ((k === 'ssent' || k === 'sdlg') && full && !edit && fresh.size === 0) body = vis.map(({ it, i }, n) => { // 전체보기: 항목을 가로 표가 아니라 세로로 나열
    const rows: [string, string, boolean][] = k === 'ssent'
      ? [['A : AI Tutor (질문)', it.a, false], ['B : 학생 모범 답 (따라 말하기)', it.sentence, true], ['한글 번역', it.meaning, false], ['A : AI 반응', it.r, false]]
      : [['A : AI Tutor (질문)', it.a, false], ['B : 학생 (답)', it.b, true]];
    return <div className="ct-row ct-spkv" key={i} {...drag.row(n)}><div className="ct-spkh"><Grip {...drag.handle(n)} /><b>{n + 1}</b></div>
      <div className="ct-spkb">{rows.map(([label, v, ok]) => <div key={label} className="ct-spkr"><span className="ct-spkl">{label}</span><span className={ok ? 'ok' : ''}>{v || '-'}</span></div>)}</div></div>; });
  else if (k === 'ssent') body = <table className="ct-tb"><thead><tr><th /><th>No.</th><th>A : AI Tutor (질문)</th><th>B : 학생 모범 답 (따라 말하기)</th><th>한글 번역</th><th>A : AI 반응</th></tr></thead><tbody>
    {vis.map(({ it, i }, n) => <tr className="ct-row" key={i} {...drag.row(n)}><td className="ct-tg">{rowTools(n, i)}</td><td>{n + 1}</td><td>{ed(i) ? F(i, 'a', '', true) : it.a}</td><td>{ed(i) ? F(i, 'sentence', '', true) : it.sentence}</td><td>{ed(i) ? F(i, 'meaning', '', true) : it.meaning}</td><td>{ed(i) ? F(i, 'r', '', true) : it.r}</td></tr>)}</tbody></table>;
  else if (k === 'wr') body = vis.map(({ it, i }, n) => { const hints = (it.hint ?? '').split(/\n|\//).map((x) => x.trim()).filter(Boolean); return (
    <div className="ct-row ct-card ct-wrc" key={i} {...drag.row(n)}><div className="ct-ch">{rowTools(n, i)}<b>{n + 1}</b>{wrTitle(it.sec, genre, it.q) && <span className="ct-wrt">{wrTitle(it.sec, genre, it.q)} · {WR_TITLE_KO[wrTitle(it.sec, genre, it.q)]}</span>}</div>
      {ed(i) ? <>
        {F(i, 'q', '질문(영어)  예: What did you learn from the story?')}{F(i, 'qKo', '질문(한글)  예: 이야기에서 무엇을 배웠나요?')}
        {F(i, 'st', 'Sentence Starter  예: I learned that _________')}{F(i, 'a', '답변(Full sentence)  예: I learned that about diligence', true)}{F(i, 'aKo', '답변 한글 해석  예: 나는 성실함에 대해 배웠어요')}
        {F(i, 'hint', 'Hint  예: diligence / believe  (답의 핵심 단어 1~4개, / 로 구분)')}
        {hints.length > 4 && <div className="hint bad">Hint {hints.length}개 (1~4개 권장)</div>}</>
      : full || open.has(i)
        ? <div className="ct-wrv" onClick={() => !full && toggle(i)} style={{ cursor: full ? 'default' : 'pointer' }}><div>{it.q}</div><div>{it.qKo}</div><div>{it.st}</div><div>{it.a}</div><div>{it.aKo}</div><div>{hints.length ? hints.join(' / ') : 'hint 없음'}</div></div>
        : <div className="ct-wrv ct-wrs" onClick={() => toggle(i)}><div><b>Q.</b> {it.q}</div><div><b>A.</b> {it.a}</div></div>}</div>); });
  else body = <table className="ct-tb"><thead><tr><th /><th>No.</th><th>A : AI Tutor</th><th>B : 학생</th></tr></thead><tbody>
    {vis.map(({ it, i }, n) => <tr className="ct-row" key={i} {...drag.row(n)}><td className="ct-tg">{rowTools(n, i)}</td><td>{n + 1}</td><td>{ed(i) ? F(i, 'a', '', true) : it.a}</td><td>{ed(i) ? F(i, 'b', '', true) : it.b}</td></tr>)}</tbody></table>;

  return (
    <div className="ct-list">
      <div className="ct-bar"><span>총 <b>{vis.length}</b>개</span>
        <span style={{ flex: 1 }} />
        {hasView && <><button type="button" className={`ct-vw ${!full ? 'on' : ''}`} onClick={() => setFull(false)}>간략보기</button><span className="muted">|</span><button type="button" className={`ct-vw ${full ? 'on' : ''}`} onClick={() => setFull(true)}>전체보기</button></>}</div>
      <div className="ct-body">{body}{!vis.length && <div className="ct-empty">등록된 항목이 없어요. +New 를 눌러 입력해 보세요.</div>}</div>
      {k === 'wr' && <WrBank items={items} onChange={onChange} genre={genre} level={level} />}
      <button type="button" className="ct-new" onClick={() => { setFresh((f) => new Set(f).add(items.length)); onChange([...items, blank(k)]); setTimeout(() => document.querySelector('.ct-list .ct-body')?.lastElementChild?.scrollIntoView({ block: 'nearest' }), 50); }}>+New</button>
      <p className="hint">{k === 'quiz' && !full ? '행을 클릭하면 보기와 정답이 펼쳐집니다. ' : ''}{compactSpk ? '행을 클릭하면 ' + (k === 'ssent' ? '한글 번역이 펼쳐집니다. ' : 'A·B 대화가 보입니다(세로 상세는 전체보기). ') : ''}{k === 'wr' && !full ? '항목을 클릭하면 전체 내용이 펼쳐집니다. ' : ''}☰ 아이콘을 드래그하여 순서를 변경할 수 있습니다.{edit ? ' 지금은 목록 편집 중이에요.' : ''}</p>
    </div>
  );
}
