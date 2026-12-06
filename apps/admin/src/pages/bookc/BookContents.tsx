import { useEffect, useMemo, useRef, useState } from 'react';
import '../../mf/mf-pages.css';
import { supabase } from '../../shared/supabase';

/** 상품·컨텐츠 > Book/컨텐츠 — Book 목록과 컨텐츠 등록(Info·Guide·Vocab·음원·Quiz·WRT·SPK) 팝업.
 *  Supabase(catalog_books)에 저장한다. 서버를 못 읽으면 브라우저(localStorage) 예시 데이터로 보여 준다. */
type ListKey = 'vocab' | 'quiz' | 'wsent' | 'wq' | 'wrpt' | 'ssent' | 'sdlg';
type Item = Record<string, string>;
interface Book {
  code: string; title: string; series: string; img: string; genre: 'Fiction' | 'Nonfiction'; theme: string; author: string; publisher: string;
  level: string; ar: number; lexile: number; pages: number; year: number; use: boolean; reg: string; updated: string;
  guide: { summary: string; topic: string; questions: string }; audio: { url: string; file: string };
  lists: Record<ListKey, Item[]>;
}
interface Field { k: string; label: string; area?: boolean; opts?: string[] }
const LISTS: Record<ListKey, { label: string; hint: string; fields: Field[] }> = {
  vocab: { label: 'Vocab', hint: '책에 나오는 핵심 단어를 등록해요.', fields: [{ k: 'word', label: '단어' }, { k: 'meaning', label: '뜻' }, { k: 'example', label: '예문', area: true }] },
  quiz: { label: 'Quiz', hint: '4지선다 문항이에요.', fields: [{ k: 'q', label: '문제', area: true }, { k: 'a', label: '보기 1' }, { k: 'b', label: '보기 2' }, { k: 'c', label: '보기 3' }, { k: 'd', label: '보기 4' }, { k: 'ans', label: '정답', opts: ['1', '2', '3', '4'] }, { k: 'exp', label: '해설' }] },
  wsent: { label: 'WRT Sentence', hint: '따라 쓰거나 바꿔 쓸 문장이에요.', fields: [{ k: 'sentence', label: '문장', area: true }, { k: 'meaning', label: '뜻' }] },
  wq: { label: 'WRT Question', hint: '책을 읽고 답을 쓰는 질문이에요.', fields: [{ k: 'q', label: '질문', area: true }, { k: 'sample', label: '예시 답', area: true }] },
  wrpt: { label: 'WRT Book RPT', hint: '독후감(Book Report) 작성 안내예요.', fields: [{ k: 'prompt', label: '작성 안내', area: true }] },
  ssent: { label: 'SPK Sentence', hint: '소리 내어 말해 볼 문장이에요.', fields: [{ k: 'sentence', label: '문장', area: true }, { k: 'meaning', label: '뜻' }] },
  sdlg: { label: 'SPK 대화문', hint: '한 줄에 한 사람씩 "A: …" 형식으로 써요.', fields: [{ k: 'title', label: '제목' }, { k: 'lines', label: '대화', area: true }] },
};
const LIST_KEYS = Object.keys(LISTS) as ListKey[];
type TabKey = 'info' | 'guide' | 'vocab' | 'audio' | 'quiz' | 'wsent' | 'wq' | 'wrpt' | 'ssent' | 'sdlg';
const TABS: [TabKey, string][] = [['info', 'Info'], ['guide', 'Guide'], ['vocab', 'Vocab'], ['audio', 'Book음원'], ['quiz', 'Quiz'], ['wsent', 'WRT Sentence'], ['wq', 'WRT Question'], ['wrpt', 'WRT Book RPT'], ['ssent', 'SPK Sentence'], ['sdlg', 'SPK 대화문']];
/** 목록 컬럼: dot = 등록 여부(●/○), 그 밖에는 등록된 개수 한 개 */
const COLS: [TabKey, string, boolean][] = [['info', 'Info', true], ['guide', 'Guide', true], ['vocab', 'Vocab.', false], ['audio', '음원', true], ['quiz', 'Quiz', false], ['wsent', 'WRT Sentence', false], ['wq', 'WRT Question', false], ['wrpt', 'WRT Book RPT', false], ['ssent', 'SPK Sentence', false], ['sdlg', 'SPK 대화문', false]];
/** 목록 머리글: 길면 두 줄로 */
const HEAD2: Partial<Record<TabKey, [string, string]>> = { wsent: ['WRT', 'Sentence'], wq: ['WRT', 'Question'], wrpt: ['WRT', 'Book RPT'], ssent: ['SPK', 'Sentence'], sdlg: ['SPK', '대화문'] };
const LEVELS = ['PRE', '1-A', '1-B', '1-C', '1-D', '2-A', '2-B', '2-C', '2-D', '3-A', '3-B', '3-C', '3-D', '4-A', '4-B', '4-C', '4-D', '5-A', '5-B', '5-C', '5-D'];
const KEY = 'mango-english-bookcontents-v1';
const today = () => { const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
const SIR = 'Step Into Reading (2)', ICR = 'I Can Read (My First)';
const emptyLists = (): Record<ListKey, Item[]> => ({ vocab: [], quiz: [], wsent: [], wq: [], wrpt: [], ssent: [], sdlg: [] });
const blankBook = (level = '1-A'): Book => ({ code: '', title: '', series: '', img: '', genre: 'Fiction', theme: '', author: '', publisher: '', level, ar: 0, lexile: 0, pages: 0, year: 0, use: true, reg: today(), updated: '', guide: { summary: '', topic: '', questions: '' }, audio: { url: '', file: '' }, lists: emptyLists() });
const hasInfo = (b: Book) => !!(b.title && b.series && b.theme);
const hasGuide = (b: Book) => !!(b.guide.summary || b.guide.topic || b.guide.questions);
const hasAudio = (b: Book) => !!(b.audio.url || b.audio.file);
const count = (b: Book, k: TabKey): number => (k === 'info' ? +hasInfo(b) : k === 'guide' ? +hasGuide(b) : k === 'audio' ? +hasAudio(b) : b.lists[k as ListKey].length);
const total = (b: Book) => COLS.reduce((t, [k]) => t + count(b, k), 0);

const RAW: [string, string, string, string, string, number, number][] = [
  ['1A-00-01', 'Tiger Is a Scaredy Cat', SIR, 'Fiction', '1-A', 1.4, 230], ['1A-00-02', 'Snowball Soup', ICR, 'Fiction', '1-A', 0.8, 230], ['1A-00-03', 'My New Boy', SIR, 'Fiction', '1-A', 1.5, 300],
  ['1A-00-04', "Biscuit's Snow Day Race", ICR, 'Fiction', '1-A', 1.2, 260], ['1A-00-05', 'Biscuit Visits the Firehouse', ICR, 'Fiction', '1-A', 0.7, 200], ['1A-00-06', 'Biscuit and Friends a Day at the aquarium', ICR, 'Fiction', '1-A', 1.0, 200],
  ['1A-00-07', 'JoJo and the Magic Trick', ICR, 'Fiction', '1-A', 1.2, 260], ['1A-00-08', 'JoJo and the Big Mess', ICR, 'Fiction', '1-A', 1.2, 260], ['1A-00-09', 'Biscuit Visits the Big City', ICR, 'Fiction', '1-A', 1.3, 230],
  ['1A-00-10', 'Just Helping My Dad', ICR, 'Fiction', '1-A', 1.4, 300], ['1A-00-11', 'Biscuit Goes Camping', ICR, 'Fiction', '1-A', 0.8, 250], ['1A-00-12', 'My Loose Tooth', SIR, 'Fiction', '1-A', 1.5, 300],
  ['1B-00-01', 'Frog and Toad Are Friends', 'I Can Read (Level 2)', 'Fiction', '1-B', 2.9, 400], ['1B-00-02', 'Henry and Mudge', 'Ready-to-Read (Level 2)', 'Fiction', '1-B', 2.1, 460], ['1B-00-03', 'Nate the Great', 'Nate the Great', 'Fiction', '1-B', 2.0, 310],
  ['1B-00-04', 'Mercy Watson to the Rescue', 'Mercy Watson', 'Fiction', '1-B', 2.6, 450], ['1B-00-05', 'Frogs!', 'National Geographic Kids (Level 1)', 'Nonfiction', '1-B', 2.3, 460],
  ['2A-00-01', 'Dinosaurs Before Dark', 'Magic Tree House', 'Fiction', '2-A', 2.6, 240], ['2A-00-02', 'Junie B. Jones and the Stupid Smelly Bus', 'Junie B. Jones', 'Fiction', '2-A', 2.9, 380], ['2A-00-03', 'Flat Stanley', 'Flat Stanley', 'Fiction', '2-A', 3.4, 640],
  ['2B-00-01', 'Because of Winn-Dixie', '', 'Fiction', '2-B', 3.9, 610], ['2B-00-02', "Charlotte's Web", '', 'Fiction', '2-B', 4.4, 680], ['3A-00-01', 'Wonder', '', 'Fiction', '3-A', 4.8, 790],
];
function seed(): Book[] {
  return RAW.map(([code, title, series, genre, level, ar, lexile], i) => {
    const b = { ...blankBook(level), code, title, series, genre: genre as Book['genre'], ar, lexile, reg: '2026.02.27', updated: '2026.02.27 09:00' };
    if (i < 9) { // 앞의 몇 권만 예시 컨텐츠를 채워 둔다 (실제 책 내용이 아니라 자리표시 예시)
      b.theme = '(예시) 주제'; b.guide = { summary: '(예시) 책 소개', topic: '(예시) 핵심 주제', questions: '(예시) 토론 질문' };
      b.audio = { url: '', file: '(예시) audio.mp3' };
      const n = (k: ListKey, c: number, f: (j: number) => Item) => { b.lists[k] = Array.from({ length: c }, (_, j) => f(j + 1)); };
      n('vocab', 7 + (i % 3), (j) => ({ word: `(예시) word ${j}`, meaning: '', example: '' })); n('quiz', 5, (j) => ({ q: `(예시) 문제 ${j}`, a: '', b: '', c: '', d: '', ans: '1', exp: '' }));
      n('wsent', 5, (j) => ({ sentence: `(예시) 문장 ${j}`, meaning: '' })); n('wq', 5, (j) => ({ q: `(예시) 질문 ${j}`, sample: '' })); n('wrpt', 5, (j) => ({ prompt: `(예시) 안내 ${j}` }));
      n('ssent', 5, (j) => ({ sentence: `(예시) 문장 ${j}`, meaning: '' })); n('sdlg', 7, (j) => ({ title: `(예시) 대화 ${j}`, lines: 'A: \nB: ' }));
    }
    return b;
  });
}
function load(): { books: Book[]; series: string[] } {
  try { const j = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (j?.books) return j; } catch { /* 읽지 못하면 예시로 시작 */ }
  const books = seed(); return { books, series: [...new Set(books.map((b) => b.series).filter(Boolean))] };
}

type Row = { code: string; level: string; title: string; series: string; genre: string; theme: string; author: string; publisher: string; ar: number | null; lexile: number | null; pages: number | null; year: number | null; use: boolean; img: string; content: { guide?: Book['guide']; audio?: Book['audio']; lists?: Partial<Record<ListKey, Item[]>> }; reg: string; updated_at: string };
const fmt = (iso: string, time: boolean) => { const d = new Date(iso); const p = (x: number) => String(x).padStart(2, '0'); return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}${time ? ` ${p(d.getHours())}:${p(d.getMinutes())}` : ''}`; };
const fromRow = (r: Row): Book => ({ ...blankBook(r.level), code: r.code, title: r.title, series: r.series, genre: r.genre === 'Nonfiction' ? 'Nonfiction' : 'Fiction', theme: r.theme, author: r.author, publisher: r.publisher, ar: r.ar ?? 0, lexile: r.lexile ?? 0, pages: r.pages ?? 0, year: r.year ?? 0, use: r.use, img: r.img, reg: fmt(r.reg, false), updated: fmt(r.updated_at, true), guide: r.content?.guide ?? { summary: '', topic: '', questions: '' }, audio: r.content?.audio ?? { url: '', file: '' }, lists: { ...emptyLists(), ...(r.content?.lists ?? {}) } });
const toRow = (b: Book) => ({ code: b.code, level: b.level, title: b.title, series: b.series, genre: b.genre, theme: b.theme, author: b.author, publisher: b.publisher, ar: b.ar || null, lexile: b.lexile || null, pages: b.pages || null, year: b.year || null, use: b.use, img: b.img, content: { guide: b.guide, audio: b.audio, lists: b.lists }, updated_at: new Date().toISOString() });
async function fetchAll(): Promise<Book[] | null> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('catalog_books').select('*').order('code').range(from, from + 999);
    if (error) return null; out.push(...((data ?? []) as Row[])); if ((data ?? []).length < 1000) break;
  }
  return out.map(fromRow);
}
const hue = (s: string) => [...s].reduce((t, c) => t + c.charCodeAt(0), 0) % 360;
const Cover = ({ b, big }: { b: Book; big?: boolean }) => b.img ? <img className={`bc-cover ${big ? 'big' : ''}`} src={b.img} alt="" /> : <span className={`bc-cover ${big ? 'big' : ''}`} style={{ background: `hsl(${hue(b.series || b.title)} 45% 42%)` }} />;
const Cell = ({ b, k, dot }: { b: Book; k: TabKey; dot: boolean }) => { const n = count(b, k); return dot ? <span className={n ? 'bc-dot on' : 'bc-dot'}>{n ? '●' : '○'}</span> : <span className={n ? '' : 'muted'}>{n || '-'}</span>; };

export function BookContents() {
  const [db, setDb] = useState<DB>({ books: [], series: []});
  const [remote, setRemote] = useState<'loading' | 'ok' | 'off'>('loading'); // ok = Supabase 사용, off = 서버를 못 읽어 브라우저 예시 데이터
  const reload = async () => { const bs = await fetchAll(); if (bs) { setDb({ books: bs, series: [...new Set(bs.map((b) => b.series).filter(Boolean))].sort() }); setRemote('ok'); } else { setDb(load()); setRemote('off'); } };
  const [role, setRole] = useState<string>('');
  const [msg, setMsg] = useState<{ t: 'ok' | 'err'; s: string } | null>(null); // 가져오기 결과는 사라지지 않게 화면에 둔다
  useEffect(() => { reload(); supabase.auth.getUser().then(async ({ data }) => { const id = data.user?.id; if (!id) return setRole('로그인 정보 없음'); const r = await supabase.from('profiles').select('role').eq('id', id).maybeSingle(); setRole(r.data?.role ?? '없음'); }); }, []);
  const [f, setF] = useState({ level: '', series: '', genre: '', empty: false, use: '', q: '' });
  const [ap, setAp] = useState(f);
  const [page, setPage] = useState(1); const [size, setSize] = useState(20);
  const [pop, setPop] = useState<string | null>(null); // 팝업에서 선택한 책 코드 (null = 닫힘)
  useEffect(() => { if (remote !== 'off') return; try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* 저장 실패는 화면에 영향 없음 */ } }, [db, remote]);
  const [toast, setToast] = useState(''); useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 1800); return () => clearTimeout(t); }, [toast]);

  const list = useMemo(() => {
    const q = ap.q.trim().toLowerCase();
    return db.books.filter((b) => (!ap.level || b.level === ap.level) && (!ap.series || b.series === ap.series) && (!ap.genre || b.genre === ap.genre) && (!ap.empty || total(b) === 0)
      && (!ap.use || (ap.use === 'Y') === b.use) && (!q || (b.title + b.code).toLowerCase().includes(q))).sort((a, b) => (a.code > b.code ? 1 : -1));
  }, [db.books, ap]);
  async function importList(file?: File) {
    if (!file) return;
    if (remote !== 'ok') { setToast('서버에 연결된 상태에서만 가져올 수 있어요.'); return; }
    try {
      const arr = JSON.parse(await file.text()) as { code: string; level: string; title: string; series: string; week: number | null; book_no: number | null; ar: number | null; lexile: number | null; pages: number | null; note: string | null }[];
      if (!Array.isArray(arr) || !arr.every((o) => o.code && o.level)) throw new Error('엑셀 변환 파일이 아니에요');
      if (!window.confirm(`${arr.length}권을 가져올까요? 이미 있는 Book Code는 제목·시리즈·AR·Lexile 등 목록 정보만 갱신하고, 등록된 컨텐츠는 그대로 둬요.`)) return;
      for (let i = 0; i < arr.length; i += 200) { // 컨텐츠 열(content, theme 등)은 보내지 않아서 기존 값이 유지된다
        const { error } = await supabase.from('catalog_books').upsert(arr.slice(i, i + 200).map((o) => ({ code: o.code, level: o.level, title: o.title, series: o.series, week: o.week, book_no: o.book_no, ar: o.ar, lexile: o.lexile, pages: o.pages, note: o.note, updated_at: new Date().toISOString() })), { onConflict: 'code' });
        if (error) { setMsg({ t: 'err', s: `가져오기 실패: ${error.message}` }); return; }
      }
      const bs = await fetchAll(); await reload(); setMsg(bs && bs.length ? { t: 'ok', s: `${arr.length}권을 가져왔고, 서버에서 ${bs.length}권을 읽었어요.` } : { t: 'err', s: `${arr.length}권을 보냈지만 서버에서 읽히는 책이 0권이에요. 현재 계정 권한(role): ${role || '확인 중'} — hq_admin 또는 hq_editor 여야 해요.` });
    } catch (e) { setMsg({ t: 'err', s: '파일을 읽지 못했어요: ' + (e as Error).message }); }
  }
  const pages = Math.max(1, Math.ceil(list.length / size)); const cur = Math.min(page, pages); const rows = list.slice((cur - 1) * size, cur * size);

  return (
    <div className="mf-page">
      <div className="band"><form className="wrap" style={{ display: 'contents' }} onSubmit={(e) => { e.preventDefault(); setAp(f); setPage(1); }}>
        <div className="wrap" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', paddingBlock: 14 }}>
          <select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}><option value="">Book Level(전체)</option>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select>
          <select value={f.series} onChange={(e) => setF({ ...f, series: e.target.value })}><option value="">Series(전체)</option>{db.series.map((s) => <option key={s}>{s}</option>)}</select>
          <select value={f.genre} onChange={(e) => setF({ ...f, genre: e.target.value })}><option value="">Genre(전체)</option><option>Fiction</option><option>Nonfiction</option></select>
          <label className="bc-chk"><input type="checkbox" checked={f.empty} onChange={(e) => setF({ ...f, empty: e.target.checked })} />컨텐츠 미등록</label>
          <select value={f.use} onChange={(e) => setF({ ...f, use: e.target.value })}><option value="">사용여부(전체)</option><option value="Y">사용</option><option value="N">미사용</option></select>
          <input type="text" placeholder="Book title" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <button className="btn-search" type="submit">Search</button>
        </div>
      </form></div>
      <div className="wrap" style={{ paddingBlock: 14 }}>
        {msg && <div style={{ marginBottom: 10, padding: '10px 14px', borderRadius: 6, background: msg.t === 'ok' ? '#e8f5e9' : '#fdecea', color: msg.t === 'ok' ? '#1b5e20' : '#b71c1c' }}>{msg.s}</div>}
        {remote === 'ok' && !db.books.length && !msg && <div style={{ marginBottom: 10, padding: '10px 14px', borderRadius: 6, background: '#fff8e1', color: '#6d4c00' }}>서버(catalog_books)에서 읽은 Book이 0권이에요. 목록이 올라오지 않았다면 "엑셀 목록 가져오기"를 눌러 주세요. 현재 계정 권한(role): {role || '확인 중'} (hq_admin / hq_editor 여야 보여요)</div>}
        <div className="listhead"><div className="cnt">총 <b>{list.length}</b>건 검색되었습니다.</div>
          <div style={{ display: 'flex', gap: 8 }}><label className="btn-new" style={{ cursor: 'pointer' }}>엑셀 목록 가져오기<input type="file" accept=".json,application/json" hidden onChange={(e) => { importList(e.target.files?.[0]); e.target.value = ''; }} /></label><button type="button" className="btn-new" onClick={() => setToast('레벨 전체 재생성은 연동 준비 중이에요.')}>레벨 전체 재생성</button><button type="button" className="btn-new acad-new" onClick={() => setPop('')}>＋ New</button></div></div>
        <div className="tablebox"><table className="bc-t"><thead>
          <tr><th rowSpan={2}>No.</th><th colSpan={5} className="grp bc-g1">Book 정보</th><th colSpan={3} className="grp bc-g2">Book Level</th><th colSpan={COLS.length} className="grp bc-g3">컨텐츠 등록</th><th rowSpan={2}>사용<br />여부</th><th rowSpan={2}>등록일</th><th rowSpan={2}>보기/편집</th></tr>
          <tr><th>Book Code</th><th>Book Title</th><th>Series</th><th>Genre</th><th>Theme</th><th>Book<br />Level</th><th>AR</th><th>Lexile</th>{COLS.map(([k, n]) => <th key={k} className={HEAD2[k] ? 'bc-h2' : ''}>{HEAD2[k] ? <>{HEAD2[k]![0]}<br />{HEAD2[k]![1]}</> : n}</th>)}</tr></thead>
          <tbody>{rows.length ? rows.map((b, i) => (
            <tr key={b.code} onClick={() => setPop(b.code)}>
              <td>{(cur - 1) * size + i + 1}</td><td>{b.code}</td><td className="l"><span className="bookcell"><Cover b={b} /><b style={{ fontWeight: 400 }}>{b.title}</b></span></td>
              <td className="l">{b.series || '-'}</td><td>{b.genre}</td><td className="l">{b.theme || '-'}</td><td>{b.level}</td><td>{b.ar ? b.ar.toFixed(1) : '-'}</td><td>{b.lexile || '-'}</td>
              {COLS.map(([k, , dot]) => <td key={k}><Cell b={b} k={k} dot={dot} /></td>)}
              <td>{b.use ? '사용' : '미사용'}</td><td>{b.reg}</td><td><button type="button" className="bc-view" onClick={(e) => { e.stopPropagation(); setPop(b.code); }}>View/edit</button></td></tr>
          )) : <tr className="empty"><td colSpan={9 + COLS.length + 3}>검색 결과가 없습니다.</td></tr>}</tbody></table></div>
        <Pager total={list.length} page={cur} pages={pages} size={size} setPage={setPage} setSize={(n) => { setSize(n); setPage(1); }} />
      </div>
      {remote === 'off' && <div className="mf-demo">Book/컨텐츠 · 서버(catalog_books)를 읽지 못해 브라우저 예시 데이터를 보여 줘요 <span className="demo-note">(<button type="button" onClick={() => { const books = seed(); setDb({ books, series: [...new Set(books.map((b) => b.series).filter(Boolean))] }); setToast('예시 데이터로 초기화했어요.'); }}>예시 데이터로 초기화</button> · <button type="button" onClick={reload}>다시 읽기</button>)</span></div>}
      {pop !== null && <ContentsPopup remote={remote === 'ok'} db={db} setDb={setDb} startCode={pop} onClose={() => setPop(null)} note={setToast} />}
      {toast && <div className="toast show" style={{ zIndex: 120 }}>{toast}</div>}
    </div>
  );
}

function Pager({ total, page, pages, size, setPage, setSize, compact }: { total: number; page: number; pages: number; size: number; setPage: (n: number) => void; setSize?: (n: number) => void; compact?: boolean }) {
  const win = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => Math.abs(n - page) <= 2);
  return (
    <div className="pager">
      {setSize ? <select value={size} onChange={(e) => setSize(+e.target.value)}>{[10, 20, 50].map((n) => <option key={n} value={n}>{n}개씩 보기</option>)}</select> : <span className="muted">총 {total}건</span>}
      <div className="pages"><button type="button" onClick={() => setPage(1)}>|‹</button><button type="button" onClick={() => setPage(Math.max(1, page - 1))}>‹</button>
        {win.map((n) => <button key={n} type="button" className={n === page ? 'on' : ''} onClick={() => setPage(n)}>{n}</button>)}
        <button type="button" onClick={() => setPage(Math.min(pages, page + 1))}>›</button><button type="button" onClick={() => setPage(pages)}>›|</button></div>
      {compact ? <span /> : <span />}
    </div>
  );
}

/* ===================== 팝업: 컨텐츠 관리 ===================== */
interface DB { books: Book[]; series: string[] }
function ContentsPopup({ remote, db, setDb, startCode, onClose, note }: { remote: boolean; db: DB; setDb: React.Dispatch<React.SetStateAction<DB>>; startCode: string; onClose: () => void; note: (m: string) => void }) {
  const first = db.books.find((b) => b.code === startCode);
  const [level, setLevel] = useState(first?.level ?? '1-A');
  const [orig, setOrig] = useState<string | null>(first ? first.code : null); // null = 새 책
  const [d, setD] = useState<Book>(first ? structuredClone(first) : blankBook('1-A'));
  const [tab, setTab] = useState<TabKey>('info'); const tabsRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1); const [err, setErr] = useState(''); const [newSeries, setNewSeries] = useState<string | null>(null);
  const saved = orig ? db.books.find((b) => b.code === orig) : undefined;
  const dirty = JSON.stringify(d) !== JSON.stringify(saved ?? blankBook(d.level)) ;
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') tryClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); });
  const ok = () => !dirty || window.confirm('저장하지 않은 변경이 있어요. 버리고 계속할까요?');
  const tryClose = () => { if (ok()) onClose(); };
  const levelBooks = db.books.filter((b) => b.level === level).sort((a, b) => (a.code > b.code ? 1 : -1));
  const PS = 15; const pages = Math.max(1, Math.ceil(levelBooks.length / PS)); const cur = Math.min(page, pages);
  const pick = (b: Book | null) => { if (!ok()) return; setErr(''); setOrig(b ? b.code : null); setD(b ? structuredClone(b) : blankBook(level)); setTab('info'); };
  const up = <K extends keyof Book>(k: K, v: Book[K]) => setD((p) => ({ ...p, [k]: v }));

  async function save() {
    const code = d.code.trim(); if (!code) return setErr('Book Code를 입력해 주세요.'); if (!d.title.trim()) return setErr('Book title을 입력해 주세요.');
    if (db.books.some((b) => b.code === code && b.code !== orig)) return setErr('이미 있는 Book Code예요.');
    const n = new Date(); const p2 = (x: number) => String(x).padStart(2, '0');
    const next = { ...d, code, series: d.series, updated: `${n.getFullYear()}.${p2(n.getMonth() + 1)}.${p2(n.getDate())} ${p2(n.getHours())}:${p2(n.getMinutes())}` };
    if (remote) { const { error } = await supabase.from('catalog_books').upsert(toRow(next), { onConflict: 'code' }); if (error) return setErr('저장하지 못했어요: ' + error.message);
      if (orig && orig !== code) await supabase.from('catalog_books').delete().eq('code', orig); }
    setDb((s) => ({ books: orig ? s.books.map((b) => (b.code === orig ? next : b)) : [next, ...s.books], series: next.series && !s.series.includes(next.series) ? [...s.series, next.series] : s.series }));
    setOrig(code); setD(next); setLevel(next.level); setErr(''); note('저장했어요.');
  }
  async function remove() {
    if (!orig || !window.confirm(`'${d.title}' 책과 등록된 컨텐츠를 모두 지울까요?`)) return;
    if (remote) { const { error } = await supabase.from('catalog_books').delete().eq('code', orig); if (error) return setErr('지우지 못했어요: ' + error.message); }
    setDb((s) => ({ ...s, books: s.books.filter((b) => b.code !== orig) })); setOrig(null); setD(blankBook(level)); note('지웠어요.');
  }
  function image(file?: File | null) {
    if (!file) return; if (file.size > 300 * 1024) { setErr('이미지는 300KB 이하로 올려 주세요.'); return; }
    const r = new FileReader(); r.onload = () => up('img', String(r.result)); r.readAsDataURL(file);
  }
  const num = (k: 'ar' | 'lexile' | 'pages' | 'year', v: string) => up(k, k === 'ar' ? parseFloat(v) || 0 : parseInt(v, 10) || 0);

  const info = (
    <div className="form">
      <Row label="Book Code"><input value={d.code} onChange={(e) => up('code', e.target.value)} placeholder="예) 1A-00-01" /></Row>
      <Row label="Book title"><input value={d.title} onChange={(e) => up('title', e.target.value)} /></Row>
      <Row label="Book Series">
        <div className="inl"><select value={d.series} onChange={(e) => up('series', e.target.value)}><option value="">선택</option>{db.series.map((s) => <option key={s}>{s}</option>)}</select><button type="button" className="btn-gray bc-sm" onClick={() => setNewSeries(newSeries === null ? '' : null)}>Series 관리</button></div>
        {newSeries !== null && <div className="inl"><input autoFocus placeholder="새 시리즈 이름" value={newSeries} onChange={(e) => setNewSeries(e.target.value)} /><button type="button" className="btn-gray bc-sm" onClick={() => { const s = newSeries.trim(); if (s) { setDb((x) => (x.series.includes(s) ? x : { ...x, series: [...x.series, s] })); up('series', s); } setNewSeries(null); }}>추가</button></div>}</Row>
      <Row label="Book Image">
        <div className="inl"><input readOnly value={d.img ? '이미지 등록됨' : ''} placeholder="size : 120*180pixel" /><label className="btn-gray bc-sm" style={{ cursor: 'pointer' }}>불러오기<input type="file" accept="image/*" hidden onChange={(e) => image(e.target.files?.[0])} /></label></div>
        {d.img && <Cover b={d} big />}</Row>
      <Row label="Genre"><div className="radios">{(['Fiction', 'Nonfiction'] as const).map((g) => <label key={g}><input type="radio" checked={d.genre === g} onChange={() => up('genre', g)} />{g}</label>)}</div></Row>
      <Row label="Theme"><input value={d.theme} onChange={(e) => up('theme', e.target.value)} /></Row>
      <Row label="저자"><input value={d.author} onChange={(e) => up('author', e.target.value)} /></Row>
      <Row label="AR"><input inputMode="decimal" value={d.ar || ''} onChange={(e) => num('ar', e.target.value)} /></Row>
      <Row label="Lexile"><input inputMode="numeric" value={d.lexile || ''} onChange={(e) => num('lexile', e.target.value)} /></Row>
      <Row label="Pages"><input inputMode="numeric" value={d.pages || ''} onChange={(e) => num('pages', e.target.value)} /></Row>
      <Row label="출판사"><input value={d.publisher} onChange={(e) => up('publisher', e.target.value)} /></Row>
      <Row label="발간연도"><input inputMode="numeric" maxLength={4} value={d.year || ''} onChange={(e) => num('year', e.target.value)} /></Row>
      <Row label="Mango Level"><select value={d.level} onChange={(e) => up('level', e.target.value)}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select></Row>
      <Row label="사용여부"><div className="radios"><label><input type="radio" checked={d.use} onChange={() => up('use', true)} />사용</label><label><input type="radio" checked={!d.use} onChange={() => up('use', false)} />미사용</label></div></Row>
      <Row label="등록일"><div className="inl"><input readOnly value={d.updated || d.reg} /><span className="hint" style={{ whiteSpace: 'nowrap' }}>*Last Update</span></div></Row>
    </div>);
  const guide = (
    <div className="form">
      <Row label="책 소개"><textarea value={d.guide.summary} onChange={(e) => up('guide', { ...d.guide, summary: e.target.value })} /></Row>
      <Row label="핵심 주제"><textarea value={d.guide.topic} onChange={(e) => up('guide', { ...d.guide, topic: e.target.value })} /></Row>
      <Row label="토론 질문"><textarea placeholder="한 줄에 질문 하나씩" value={d.guide.questions} onChange={(e) => up('guide', { ...d.guide, questions: e.target.value })} /></Row>
    </div>);
  const audio = (
    <div className="form">
      <Row label="음원 주소"><input placeholder="https://…" value={d.audio.url} onChange={(e) => up('audio', { ...d.audio, url: e.target.value })} /></Row>
      <Row label="음원 파일"><div className="inl"><input readOnly value={d.audio.file} placeholder="선택한 파일 이름" /><label className="btn-gray bc-sm" style={{ cursor: 'pointer' }}>불러오기<input type="file" accept="audio/*" hidden onChange={(e) => { const fl = e.target.files?.[0]; if (fl) up('audio', { ...d.audio, file: fl.name }); }} /></label></div>
        <span className="hint">지금은 파일 이름만 기록해요. 실제 파일 업로드는 Supabase 연동 때 붙입니다.</span></Row>
    </div>);

  return (
    <div className="bc-modal" role="dialog" aria-modal="true" aria-label="컨텐츠 관리">
      <div className="bc-head"><b>컨텐츠 관리</b><button type="button" aria-label="닫기" onClick={tryClose}>✕</button></div>
      <div className="bc-body">
        <section className="bc-col bc-lv"><h3>Book Level/Series</h3>
          <div className="tablebox"><table><thead><tr><th>No.</th><th>Book Level</th><th>수량</th></tr></thead><tbody>
            {LEVELS.map((l, i) => <tr key={l} className={l === level ? 'sel' : ''} onClick={() => { if (ok()) { setLevel(l); setPage(1); setOrig(null); setD(blankBook(l)); setErr(''); } }}><td>{String(i + 1).padStart(2, '0')}</td><td>{l}</td><td>{db.books.filter((b) => b.level === l).length}</td></tr>)}</tbody></table></div></section>
        <section className="bc-col bc-bk"><div className="bc-bk-h"><h3>Book 정보</h3><button type="button" className="btn-new acad-new" onClick={() => pick(null)}>＋ New</button></div>
          <div className="tablebox"><table><thead><tr><th>No.</th><th>Book Code</th><th>Book title</th><th>AR</th><th>Lexile</th><th>컨텐츠 등록</th></tr></thead><tbody>
            {levelBooks.slice((cur - 1) * PS, cur * PS).map((b, i) => <tr key={b.code} className={b.code === orig ? 'sel' : ''} onClick={() => pick(b)}>
              <td>{(cur - 1) * PS + i + 1}</td><td>{b.code}</td><td className="l">{b.title}</td><td>{b.ar ? b.ar.toFixed(1) : '-'}</td><td>{b.lexile || '-'}</td>
              <td><span className="bc-mini">{COLS.map(([k, n, dot]) => <i key={k} title={n} className={count(b, k) ? 'on' : ''}>{dot ? (count(b, k) ? '●' : '○') : count(b, k) || '-'}</i>)}</span></td></tr>)}
            {!levelBooks.length && <tr className="empty"><td colSpan={6}>이 레벨에는 책이 없어요. ＋ New로 추가해 보세요.</td></tr>}</tbody></table></div>
          <Pager total={levelBooks.length} page={cur} pages={pages} size={PS} setPage={setPage} /></section>
        <section className="bc-col bc-ed"><h3>Book 컨텐츠 등록{!orig && <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>새 책</span>}</h3>
          <div className="bc-tabwrap"><button type="button" className="bc-arr" aria-label="이전 탭" onClick={() => tabsRef.current?.scrollBy({ left: -160, behavior: 'smooth' })}>‹</button><div className="bc-tabs" ref={tabsRef}>{TABS.map(([k, n]) => <button key={k} type="button" className={k === tab ? 'on' : ''} onClick={() => setTab(k)}>{n}{k !== 'info' && k !== 'guide' && k !== 'audio' && d.lists[k as ListKey].length > 0 && <small>{d.lists[k as ListKey].length}</small>}</button>)}</div><button type="button" className="bc-arr" aria-label="다음 탭" onClick={() => tabsRef.current?.scrollBy({ left: 160, behavior: 'smooth' })}>›</button></div>
          <div className="bc-edit">{tab === 'info' ? info : tab === 'guide' ? guide : tab === 'audio' ? audio : <ListEditor k={tab as ListKey} items={d.lists[tab as ListKey]} onChange={(items) => up('lists', { ...d.lists, [tab]: items })} />}</div></section>
      </div>
      <div className="bc-foot"><button type="button" className="bc-del" disabled={!orig} onClick={remove}>삭제</button>{err && <span className="hint bad">{err}</span>}<span style={{ flex: 1 }} /><button type="button" className="btn-save" onClick={save}>저장</button></div>
    </div>
  );
}
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="frow"><div className="lab">{label}</div><div className="fv">{children}</div></div>;

function ListEditor({ k, items, onChange }: { k: ListKey; items: Item[]; onChange: (i: Item[]) => void }) {
  const cfg = LISTS[k];
  const set = (i: number, key: string, v: string) => onChange(items.map((it, j) => (j === i ? { ...it, [key]: v } : it)));
  const add = () => onChange([...items, Object.fromEntries(cfg.fields.map((f) => [f.k, f.opts ? f.opts[0] : '']))]);
  return (
    <div className="bc-list">
      <p className="hint">{cfg.hint} · 등록 <b>{items.length}</b>개</p>
      {items.map((it, i) => (
        <div key={i} className="bc-item"><div className="bc-item-h"><b>{i + 1}</b><span style={{ flex: 1 }} />
          <button type="button" disabled={i === 0} onClick={() => { const a = [...items]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; onChange(a); }}>↑</button>
          <button type="button" disabled={i === items.length - 1} onClick={() => { const a = [...items]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; onChange(a); }}>↓</button>
          <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))}>삭제</button></div>
          {cfg.fields.map((fl) => <div key={fl.k} className="bc-fld"><label>{fl.label}</label>
            {fl.opts ? <select value={it[fl.k] ?? fl.opts[0]} onChange={(e) => set(i, fl.k, e.target.value)}>{fl.opts.map((o) => <option key={o}>{o}</option>)}</select>
              : fl.area ? <textarea value={it[fl.k] ?? ''} onChange={(e) => set(i, fl.k, e.target.value)} /> : <input value={it[fl.k] ?? ''} onChange={(e) => set(i, fl.k, e.target.value)} />}</div>)}
        </div>))}
      <button type="button" className="btn-outline" onClick={add}>＋ 추가</button>
    </div>
  );
}
