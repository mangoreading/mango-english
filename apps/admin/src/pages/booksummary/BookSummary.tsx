import { useEffect, useMemo, useRef, useState } from 'react';
import '../../mf/mf-pages.css';
import { supabase } from '../../shared/supabase';
import { audioToText } from './audio';

/** 상품·컨텐츠 > Book Summary — 도서 음원을 올리면 ① 책 원문(Text)을 만들어 저장하고 ② 요약 정보(Overview·Characters·Plot·Key events·Setting·Themes·Memorable details)를 만든다.
 *  학습 컨텐츠(Book/컨텐츠)를 뽑기 전에 원문과 요약을 먼저 확보해 두는 사전 작업이다. 저장: Supabase(book_summaries). */
interface Char { name: string; role: 'main' | 'supporting'; desc: string }
interface Place { name: string; desc: string }
interface Sum { overview: string; characters: Char[]; plot: { beginning: string; middle: string; end: string }; events: string[]; settings: Place[]; themes: string[]; details: string[] }
type Conf = '' | 'HIGH' | 'MEDIUM' | 'LOW';
interface BookRow { code: string; title: string; series: string; level: string; lexile: number | null }
interface Meta { confidence: Conf; audio_name: string; has_text: boolean; has_sum: boolean; updated_at: string }
/** 원문 교정(웹 검색 교차 검증) */
interface Fix { find: string; replace: string; type: 'name' | 'spelling' | 'word'; certainty: 'sure' | 'check'; reason: string; source: string }
interface PF { applied: Fix[]; pending: Fix[]; canonical?: { title?: string; author?: string; characters?: string[] } }
const emptyPF = (): PF => ({ applied: [], pending: [] });
const fixPF = (x: Partial<PF> | undefined): PF => ({ applied: x?.applied ?? [], pending: x?.pending ?? [], canonical: x?.canonical });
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
const emptySum = (): Sum => ({ overview: '', characters: [], plot: { beginning: '', middle: '', end: '' }, events: [], settings: [], themes: [], details: [] });
const hasSum = (s: Partial<Sum> | undefined) => !!s && !!(s.overview || s.characters?.length || s.plot?.beginning || s.events?.length);
const fix = (s: Partial<Sum> | undefined): Sum => ({ ...emptySum(), ...(s ?? {}), plot: { ...emptySum().plot, ...(s?.plot ?? {}) }, characters: s?.characters ?? [], settings: s?.settings ?? [], events: s?.events ?? [], themes: s?.themes ?? [], details: s?.details ?? [] });
/** 문장이 끝날 때마다 줄을 바꿔 읽기 좋게 한다(이미 줄이 나뉜 글은 그대로 둔다) */
const sentences = (t: string) => t.replace(/(?<!\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr))([.!?]["'”’)]*)[ \t]+(?=["'“‘(]?[A-Z0-9])/g, '$1\n');
const lines = (a: string[]) => a.join('\n');
const toLines = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean);
const dateOf = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };
const LEVELS = ['1-A', '1-B', '1-C', '1-D', '2-A', '2-B', '2-C', '2-D', '3-A', '3-B', '3-C', '3-D', '4-A', '4-B', '4-C', '4-D', '5-A', '5-B', '5-C', '5-D'];
const DEMO: BookRow[] = [
  { code: '1A-00-01', title: 'Tiger Is a Scaredy Cat', series: 'Step Into Reading (2)', level: '1-A', lexile: 230 }, { code: '1A-00-02', title: 'Snowball Soup', series: 'I Can Read (My First)', level: '1-A', lexile: 230 },
  { code: '1A-00-18', title: 'Going to the Firehouse', series: 'I Can Read (My First)', level: '1-A', lexile: 310 },
];

async function fnError(error: unknown): Promise<string> { let msg = (error as Error).message; try { const j = await (error as unknown as { context: Response }).context.json(); msg = j.error ?? msg; } catch { /* 그대로 */ } return msg; }

export function BookSummary() {
  const [books, setBooks] = useState<BookRow[]>([]); const [meta, setMeta] = useState<Record<string, Meta>>({}); const [offline, setOffline] = useState(false);
  const [f, setF] = useState({ level: '', series: '', q: '', conf: '' }); const [ap, setAp] = useState(f);
  const [page, setPage] = useState(1); const [size, setSize] = useState(20);
  const [sel, setSel] = useState<string>('');
  const [text, setText] = useState(''); const [sum, setSum] = useState<Sum>(emptySum()); const [conf, setConf] = useState<Conf>(''); const [audio, setAudio] = useState(''); const [upd, setUpd] = useState('');
  const [edit, setEdit] = useState<Sum | null>(null); const [editConf, setEditConf] = useState<Conf>('');
  const [pf, setPf] = useState<PF>(emptyPF());
  const [textPop, setTextPop] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]); // 올려 둔(아직 분석 전) 음원 파일
  const [busy, setBusy] = useState(''); const [msg, setMsg] = useState<{ t: 'ok' | 'err'; s: string } | null>(null);

  async function loadList() {
    const bs: BookRow[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('catalog_books').select('code,title,series,level,lexile').order('code').range(from, from + 999);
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
      const { error } = await supabase.from('book_summaries').upsert({ code, confidence: v.conf, audio_name: v.audio, book_text: v.text, summary: v.sum, proofread: v.pf ?? pf, updated_at: now }, { onConflict: 'code' });
      if (error) { setMsg({ t: 'err', s: '저장하지 못했어요: ' + error.message }); return false; }
    }
    setMeta((m) => ({ ...m, [code]: { confidence: v.conf, audio_name: v.audio, has_text: !!v.text, has_sum: hasSum(v.sum), updated_at: now } })); setUpd(now); return true;
  }
  async function makeSummary(b: BookRow, t: string): Promise<{ sum: Sum; conf: Conf }> {
    const { data, error } = await supabase.functions.invoke('book-summary', { body: { title: b.title, series: b.series, level: b.level, lexile: b.lexile, text: t } });
    if (error) throw new Error(await fnError(error));
    const s = (data as { summary?: Partial<Sum> & { confidence?: Conf } }).summary; if (!s) throw new Error('요약을 받지 못했어요');
    const c = (['HIGH', 'MEDIUM', 'LOW'].includes(String(s.confidence)) ? s.confidence : 'MEDIUM') as Conf;
    return { sum: fix(s), conf: c };
  }

  /** 음원 올리기 → 책 원문(Text) 저장 → 요약 만들기·저장 */
  function pick(picked?: FileList | null) { if (picked?.length) setFiles([...picked].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))); } // 파일 이름 순서(1, 2, … 10)대로 이어 붙인다
  async function analyze() {
    if (!files.length || !book) return;
    if ((text || hasSum(sum)) && !window.confirm('이미 만들어 둔 Book Text와 요약이 있어요. 새로 분석하면 바뀌어요. 계속할까요?')) return;
    if (offline) { setMsg({ t: 'err', s: '서버에 연결된 상태에서만 만들 수 있어요.' }); return; }
    const code = book.code;
    try {
      const parts: string[] = [];
      for (const [fi, file] of files.entries()) { setBusy(`음원 ${fi + 1}/${files.length} 읽는 중…`); parts.push(await audioToText(file, (d, n) => setBusy(`음원 ${fi + 1}/${files.length}을 글자로 바꾸는 중… ${d}/${n}`), `${book.title}. ${book.series}`)); }
      const t = sentences(parts.filter(Boolean).join('\n\n')); const names = files.map((x) => x.name).join(', ');
      if (t.length < 30) throw new Error('음원에서 글자를 거의 찾지 못했어요. 영어 음원이 맞는지 확인해 주세요.');
      let tt = t; let npf = emptyPF(); let note = '';
      setBusy('웹 검색으로 이름·철자를 확인하는 중…');
      try { const r = await proofread(book, t); const a = applyProof(t, r.fixes); tt = a.text; npf = { applied: a.applied, pending: a.pending, canonical: r.canonical }; note = ` 이름·철자 ${a.applied.length}건을 자동 교정했고, 확인이 필요한 ${a.pending.length}건은 Book Text 보기에서 볼 수 있어요.`; }
      catch (e) { note = ` (웹 검색 교정은 건너뛰었어요: ${(e as Error).message})`; }
      setText(tt); setAudio(names); setFiles([]); setPf(npf); if (!(await persist(code, { text: tt, sum, conf, audio: names, pf: npf }))) return;
      setBusy('요약 정보를 만드는 중…'); const r = await makeSummary(book, tt);
      setSum(r.sum); setConf(r.conf); if (await persist(code, { text: tt, sum: r.sum, conf: r.conf, audio: names, pf: npf })) setMsg({ t: 'ok', s: 'Book Text와 요약을 만들어 저장했어요.' + note });
    } catch (e) { setMsg({ t: 'err', s: (e as Error).message }); } finally { setBusy(''); }
  }
  async function regen() {
    if (!book || !text) return setMsg({ t: 'err', s: '먼저 음원을 올려 Book Text를 만들어 주세요.' });
    if (!window.confirm('Book Text를 바탕으로 요약을 다시 만들까요? 지금 요약은 바뀌어요.')) return;
    try { setBusy('요약 정보를 만드는 중…'); const r = await makeSummary(book, text); setSum(r.sum); setConf(r.conf); if (await persist(book.code, { text, sum: r.sum, conf: r.conf, audio })) setMsg({ t: 'ok', s: '요약을 다시 만들었어요.' }); }
    catch (e) { setMsg({ t: 'err', s: (e as Error).message }); } finally { setBusy(''); }
  }
  async function remove() {
    if (!book || !window.confirm(`'${book.title}'의 Book Text와 요약을 모두 지울까요?`)) return;
    if (!offline) { const { error } = await supabase.from('book_summaries').delete().eq('code', book.code); if (error) return setMsg({ t: 'err', s: '지우지 못했어요: ' + error.message }); }
    setMeta((m) => { const n = { ...m }; delete n[book.code]; return n; }); setText(''); setSum(emptySum()); setConf(''); setAudio(''); setUpd(''); setEdit(null); setMsg({ t: 'ok', s: '지웠어요.' });
  }
  async function saveEdit() { if (!book || !edit) return; if (await persist(book.code, { text, sum: edit, conf: editConf, audio })) { setSum(edit); setConf(editConf); setEdit(null); setMsg({ t: 'ok', s: '저장했어요.' }); } }
  async function saveText(t: string, np: PF) { if (!book) return; if (await persist(book.code, { text: t, sum, conf, audio, pf: np })) { setText(t); setPf(np); setTextPop(null); setMsg({ t: 'ok', s: 'Book Text를 저장했어요.' }); } }

  /** 전체 AI 생성: Book Text는 있는데 요약이 없는 책의 요약을 차례로 만든다 */
  async function genAll() {
    const todo = books.filter((b) => meta[b.code]?.has_text && !meta[b.code]?.has_sum); if (!todo.length) return setMsg({ t: 'ok', s: '요약이 필요한 책(Book Text는 있고 요약은 없는 책)이 없어요.' });
    if (!window.confirm(`Book Text는 있고 요약이 없는 ${todo.length}권의 요약을 만들까요? 시간이 걸려요.`)) return;
    let ok = 0;
    for (const [i, b] of todo.entries()) {
      try {
        setBusy(`요약 만드는 중… ${i + 1}/${todo.length}`); const { data } = await supabase.from('book_summaries').select('book_text,audio_name').eq('code', b.code).maybeSingle();
        const r = await makeSummary(b, data?.book_text ?? ''); if (await persist(b.code, { text: data?.book_text ?? '', sum: r.sum, conf: r.conf, audio: data?.audio_name ?? '' })) ok++;
      } catch (e) { setMsg({ t: 'err', s: `${b.title}: ${(e as Error).message}` }); break; }
    }
    setBusy(''); if (ok) setMsg({ t: 'ok', s: `${ok}권의 요약을 만들었어요.` }); if (sel) open(sel);
  }
  /** Import: [{code, text?, summary?, confidence?}] JSON 을 올려 원문·요약을 한꺼번에 넣는다 */
  async function importFile(file?: File) {
    if (!file) return;
    try {
      const arr = JSON.parse(await file.text()) as { code: string; text?: string; summary?: Partial<Sum>; confidence?: Conf }[]; if (!Array.isArray(arr) || !arr.every((o) => o.code)) throw new Error('code 가 있는 목록이어야 해요');
      if (offline) throw new Error('서버에 연결된 상태에서만 가져올 수 있어요');
      let n = 0; for (const o of arr) { const { error } = await supabase.from('book_summaries').upsert({ code: o.code, book_text: o.text ?? '', summary: fix(o.summary), confidence: o.confidence ?? '', updated_at: new Date().toISOString() }, { onConflict: 'code' }); if (error) throw new Error(`${o.code}: ${error.message}`); n++; }
      await loadList(); setMsg({ t: 'ok', s: `${n}권을 가져왔어요.` });
    } catch (e) { setMsg({ t: 'err', s: '가져오지 못했어요: ' + (e as Error).message }); }
  }

  const series = useMemo(() => [...new Set(books.map((b) => b.series).filter(Boolean))].sort(), [books]);
  const list = useMemo(() => { const q = ap.q.trim().toLowerCase(); const s = ap.series.trim().toLowerCase();
    return books.filter((b) => (!ap.level || b.level === ap.level) && (!s || b.series.toLowerCase().includes(s)) && (!q || (b.title + b.code).toLowerCase().includes(q)) && (!ap.conf || meta[b.code]?.confidence === ap.conf)); }, [books, meta, ap]);
  const pages = Math.max(1, Math.ceil(list.length / size)); const cur = Math.min(page, pages); const rows = list.slice((cur - 1) * size, cur * size);
  const e = edit; const shown = e ?? sum;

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
      {msg && <div className="bs-msg" data-t={msg.t}>{msg.s}</div>}
      {offline && <div className="bs-msg" data-t="warn">서버(catalog_books)를 읽지 못해 예시 3권만 보여 줘요. 이 상태에서는 만들거나 저장할 수 없어요.</div>}
      <div className="bs-split">
        <section className="bs-left">
          <div className="listhead"><div className="cnt">총 <b>{list.length}</b>건 검색되었습니다.</div>
            <div style={{ display: 'flex', gap: 8 }}><button type="button" className="bs-ai" disabled={!!busy} onClick={genAll}>✦ 전체 AI 생성</button>
              <label className="btn-new acad-new" style={{ cursor: 'pointer' }}>⭱ Import<input type="file" accept=".json,application/json" hidden onChange={(ev) => { importFile(ev.target.files?.[0]); ev.target.value = ''; }} /></label></div></div>
          <div className="tablebox"><table className="bs-t"><thead><tr><th>No.</th><th>Code</th><th>Title</th><th>Level</th><th>Lexile</th><th>Text</th><th>Summary</th><th>Confidence</th></tr></thead><tbody>
            {rows.length ? rows.map((b, i) => { const m = meta[b.code]; return (
              <tr key={b.code} className={b.code === sel ? 'sel' : ''} onClick={() => open(b.code)}>
                <td>{(cur - 1) * size + i + 1}</td><td>{b.code}</td><td className="l">{b.title}</td><td>{b.level}</td><td>{b.lexile ?? '-'}</td>
                <td><span className={m?.has_text ? 'bc-dot on' : 'bc-dot'}>{m?.has_text ? '●' : '○'}</span></td><td><span className={m?.has_sum ? 'bc-dot on' : 'bc-dot'}>{m?.has_sum ? '●' : '○'}</span></td><td>{m?.confidence ? <span className={`bs-conf ${m.confidence}`}>{m.confidence}</span> : <span className="muted">-</span>}</td></tr>); })
              : <tr className="empty"><td colSpan={8}>검색 결과가 없습니다.</td></tr>}</tbody></table></div>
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
                <span className="bs-aud">{busy ? <b>{busy}</b> : files.length ? `올린 음원 ${files.length}개: ${files.map((x) => x.name).join(', ')} — [분석]을 누르면 Book Text와 요약을 만들어요.` : audio ? `분석한 음원: ${audio}` : '음원을 올리고 [분석]을 누르면 Book Text와 요약을 만들어요. 음원이 여러 개면 한꺼번에 선택하세요(파일 이름 순서대로 이어 붙여요).'}</span>
              </div>
              <h4>Confidence</h4>
              {e ? <select value={editConf} onChange={(ev) => setEditConf(ev.target.value as Conf)}><option value="">-</option><option>HIGH</option><option>MEDIUM</option><option>LOW</option></select> : conf ? <span className={`bs-conf ${conf}`}>{conf}</span> : <span className="muted">-</span>}
              <h4>Book Overview</h4>{e ? <textarea rows={5} value={e.overview} onChange={(ev) => setEdit({ ...e, overview: ev.target.value })} /> : <p>{shown.overview || <span className="muted">-</span>}</p>}
              <h4>Characters</h4>
              {e ? <>{e.characters.map((c, i) => <div className="bs-card" key={i}><div className="bs-row"><input placeholder="이름" value={c.name} onChange={(ev) => setEdit({ ...e, characters: e.characters.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)) })} />
                <select value={c.role} onChange={(ev) => setEdit({ ...e, characters: e.characters.map((x, j) => (j === i ? { ...x, role: ev.target.value as Char['role'] } : x)) })}><option value="main">main</option><option value="supporting">supporting</option></select>
                <button type="button" onClick={() => setEdit({ ...e, characters: e.characters.filter((_, j) => j !== i) })}>삭제</button></div>
                <textarea rows={3} value={c.desc} onChange={(ev) => setEdit({ ...e, characters: e.characters.map((x, j) => (j === i ? { ...x, desc: ev.target.value } : x)) })} /></div>)}
                <button type="button" className="bs-add" onClick={() => setEdit({ ...e, characters: [...e.characters, { name: '', role: 'supporting', desc: '' }] })}>＋ 인물 추가</button></>
                : shown.characters.length ? shown.characters.map((c, i) => <div className="bs-card" key={i}><div className="bs-ct"><b>{c.name}</b><i>{c.role}</i></div><p>{c.desc}</p></div>) : <span className="muted">-</span>}
              <h4>Plot Summary</h4>
              {(['beginning', 'middle', 'end'] as const).map((k) => <div key={k}><h5>{k[0].toUpperCase() + k.slice(1)}</h5>{e ? <textarea rows={4} value={e.plot[k]} onChange={(ev) => setEdit({ ...e, plot: { ...e.plot, [k]: ev.target.value } })} /> : <p>{shown.plot[k] || <span className="muted">-</span>}</p>}</div>)}
              <h4>Key Events</h4>{e ? <textarea rows={8} placeholder="한 줄에 하나씩" value={lines(e.events)} onChange={(ev) => setEdit({ ...e, events: toLines(ev.target.value) })} /> : shown.events.length ? <ul>{shown.events.map((x, i) => <li key={i}>{x}</li>)}</ul> : <span className="muted">-</span>}
              <h4>Settings</h4>
              {e ? <>{e.settings.map((c, i) => <div className="bs-card" key={i}><div className="bs-row"><input placeholder="장소 이름" value={c.name} onChange={(ev) => setEdit({ ...e, settings: e.settings.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)) })} /><button type="button" onClick={() => setEdit({ ...e, settings: e.settings.filter((_, j) => j !== i) })}>삭제</button></div>
                <textarea rows={3} value={c.desc} onChange={(ev) => setEdit({ ...e, settings: e.settings.map((x, j) => (j === i ? { ...x, desc: ev.target.value } : x)) })} /></div>)}
                <button type="button" className="bs-add" onClick={() => setEdit({ ...e, settings: [...e.settings, { name: '', desc: '' }] })}>＋ 장소 추가</button></>
                : shown.settings.length ? shown.settings.map((c, i) => <div className="bs-card" key={i}><div className="bs-ct"><b>{c.name}</b></div><p>{c.desc}</p></div>) : <span className="muted">-</span>}
              <h4>Themes</h4>{e ? <textarea rows={4} placeholder="한 줄에 하나씩" value={lines(e.themes)} onChange={(ev) => setEdit({ ...e, themes: toLines(ev.target.value) })} /> : shown.themes.length ? <ul>{shown.themes.map((x, i) => <li key={i}>{x}</li>)}</ul> : <span className="muted">-</span>}
              <h4>Memorable Details</h4>{e ? <textarea rows={6} placeholder="한 줄에 하나씩" value={lines(e.details)} onChange={(ev) => setEdit({ ...e, details: toLines(ev.target.value) })} /> : shown.details.length ? <ul>{shown.details.map((x, i) => <li key={i}>{x}</li>)}</ul> : <span className="muted">-</span>}
              {upd && <div className="bs-upd">수정: {dateOf(upd)}</div>}
            </div>
            <div className="bs-foot"><button type="button" className="bs-del" onClick={remove} disabled={!!busy || (!text && !hasSum(sum))}>🗑 삭제</button>
              <div style={{ display: 'flex', gap: 8 }}>{e ? <><button type="button" className="bs-btn" onClick={() => setEdit(null)}>취소</button><button type="button" className="bs-btn teal" onClick={saveEdit}>저장</button></>
                : <><button type="button" className="bs-btn" disabled={!!busy || !text} onClick={regen}>↻ 재생성</button><button type="button" className="bs-btn teal" disabled={!!busy} onClick={() => { setEdit(structuredClone(sum)); setEditConf(conf); }}>✎ 편집</button></>}</div></div>
          </>)}
        </section>
      </div>
      {textPop !== null && <TextPopup title={book?.title ?? ''} text={textPop} pf={pf} onProof={(t) => proofread(book ?? { title: '', series: '', level: '' }, t)} onClose={() => setTextPop(null)} onSave={saveText} />}
    </div>
  );
}

function TextPopup({ title, text, pf, onProof, onClose, onSave }: { title: string; text: string; pf: PF; onProof: (t: string) => Promise<{ canonical: PF['canonical']; fixes: Fix[] }>; onClose: () => void; onSave: (t: string, pf: PF) => void }) {
  const [t, setT] = useState(text); const [p, setP] = useState<PF>(pf); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [showApplied, setShowApplied] = useState(false); const ta = useRef<HTMLTextAreaElement>(null);
  const dirty = t !== text || JSON.stringify(p) !== JSON.stringify(pf);
  const close = () => { if (!dirty || window.confirm('저장하지 않은 변경이 있어요. 닫을까요?')) onClose(); };
  useEffect(() => { const h = (ev: KeyboardEvent) => { if (ev.key === 'Escape') close(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); });
  async function check() {
    setBusy(true); setErr('');
    try { const r = await onProof(t); const a = applyProof(t, r.fixes); setT(a.text); setP({ applied: [...p.applied, ...a.applied], pending: a.pending, canonical: r.canonical }); if (!a.applied.length && !a.pending.length) setErr('고칠 곳을 찾지 못했어요.'); }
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
