import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { configProblem, configured, supabase } from './shared/supabase';
import { Types } from './pages/kinds/Kinds';
import { Templates } from './pages/flow/Flow';
import { Units } from './pages/units/Units';
import { Books } from './pages/books/Books';
import { Studio } from './pages/studio/Studio';
import { Reading } from './pages/reading/Reading';
import { BookContents } from './pages/bookc/BookContents';
import { BookSummary } from './pages/booksummary/BookSummary';
import { AcademyInfo } from './pages/academy/Academy';
import { RentalPage, SchedulePage, type RentalTab } from './mf/MfPages';

export type Tab = 'books' | 'units' | 'tpl' | 'types' | 'studio' | 'reading' | 'schedule' | 'academy' | 'bookc' | 'bsum' | 'billing' | 'consult' | RentalTab;
/** MangoFarm 형식: 상단 메뉴(그룹) → 하위 탭 */
const GROUPS: { k: string; n: string; tabs: [Tab, string][] }[] = [
  { k: 'academy', n: '학원관리', tabs: [['academy', '학원정보']] },
  { k: 'learn', n: '학습관리', tabs: [['schedule', '학습일정']] },
  { k: 'textbook', n: '교과서', tabs: [['books', '교재 관리'], ['units', '단원·콘텐츠'], ['tpl', '흐름 템플릿'], ['types', '활동 템플릿'], ['studio', '이미지/영상 제작']] },
  { k: 'content', n: '상품 · 컨텐츠', tabs: [['bookc', 'Book/컨텐츠'], ['reading', 'PRE원서'], ['bsum', 'Book Summary']] },
  { k: 'rental', n: '도서 대여', tabs: [['rentals', '대여 관리'], ['rstats', '학생별 대여현황'], ['rbooks', '대여 도서 관리']] },
  { k: 'billing', n: '청구 · 결제', tabs: [['billing', '청구·결제 내역']] },
  { k: 'consult', n: '상담 · 문의', tabs: [['consult', '가맹상담']] },
];
const groupOf = (t: Tab) => GROUPS.find((g) => g.tabs.some(([k]) => k === t)) ?? GROUPS[0];
const FULL: Tab[] = ['academy', 'bookc', 'bsum', 'billing', 'consult', 'schedule', 'rentals', 'rstats', 'rbooks']; // 좌측 목록 / 우측 상세 형식으로 화면 전체 폭을 쓰는 화면


export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('bookc');
  useEffect(() => {
    if (!configured) { setReady(true); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  if (!configured) return <Shell><div className="mx-card"><h3>설정이 필요해요</h3><p className="mx-muted">{configProblem}</p></div></Shell>;
  if (!ready) return <Shell><p className="mx-muted">불러오는 중…</p></Shell>;
  return <Shell session={session} tab={tab} setTab={setTab}>{session ? <Gate session={session} tab={tab} setTab={setTab!} /> : <Login />}</Shell>;
}

function Shell({ children, session, tab, setTab }: { children: React.ReactNode; session?: Session | null; tab?: Tab; setTab?: (t: Tab) => void }) {
  const g = tab ? groupOf(tab) : null;
  const full = !!tab && FULL.includes(tab);
  return (
    <div className="mx-app">
      <header className="mx-top">
        <b className="mx-brand"><img src="/img/mangofarm-logo.png" alt="Mang Farm" /></b>
        {session && setTab && <nav className="mx-menu" aria-label="주 메뉴">{GROUPS.map((x) => <button key={x.k} className={g?.k === x.k ? 'on' : ''} onClick={() => setTab(x.tabs[0][0])}>{x.n}</button>)}</nav>}
        {session && <span className="mx-who"><span>{session.user.email}</span><button className="mx-out" onClick={() => supabase.auth.signOut()}>Log Out</button></span>}
      </header>
      {session && g && setTab && (
        <div className="mx-sub">
          <div className="mx-sub-in">
            <div className="mx-crumb">{g.n}<span>&gt;</span><b>{g.tabs.find(([k]) => k === tab)?.[1]}</b></div>
            <div className="mx-tabs" role="tablist">{g.tabs.map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{n}</button>)}</div>
          </div>
        </div>
      )}
      <div className="mx-body">
      <main className={full ? 'mx-full' : 'mx-main'}>{children}</main>
      <footer className="mx-foot">
        <div className="mx-foot-links"><span>이용약관</span><i /><span>개인정보 취급방침</span></div>
        <p>스콜레에듀케이션 대표 : 김미정<i />사업자번호 : 262-57-01028<i />이메일: <a href="mailto:mangoreading.dev@gmail.com">mangoreading.dev@gmail.com</a><br />Copyright © 스콜레에듀케이션 All right reserved.</p>
      </footer>
      </div>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg('');
    const r = await supabase.auth.signInWithPassword({ email, password: pw });
    setBusy(false); if (r.error) setMsg(r.error.message);
  }
  return (
    <form className="mx-card mx-login" onSubmit={submit}>
      <h3>관리자 로그인</h3>
      <label>이메일<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
      <label>비밀번호<input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></label>
      {msg && <p className="mx-err">{msg}</p>}
      <button className="mx-btn" disabled={busy}>로그인</button>
      <p className="mx-muted">본사 계정만 사용할 수 있어요. 계정 만들기는 학습앱(app 주소)에서 가입한 뒤 본사 권한을 받아야 해요.</p>
    </form>
  );
}

/** 본사(hq) 권한 확인 */
function Gate({ session, tab, setTab }: { session: Session; tab: Tab; setTab: (t: Tab) => void }) {
  const [role, setRole] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle().then(({ data }) => setRole((data?.role as string) ?? null));
  }, [session.user.id]);
  if (role === undefined) return <p className="mx-muted">권한 확인 중…</p>;
  if (role !== 'hq_admin' && role !== 'hq_editor') {
    return <div className="mx-card"><h3>권한이 없어요</h3><p className="mx-muted">이 계정({session.user.email})은 본사 권한이 없어요. 현재 권한: {role ?? '없음'}. 본사 권한 부여는 Supabase SQL Editor에서 할 수 있어요.</p></div>;
  }
  return <Main uid={session.user.id} tab={tab} setTab={setTab} />;
}

function Main({ uid, tab, setTab }: { uid: string; tab: Tab; setTab: (t: Tab) => void }) {
  return (
    <>
      {tab === 'books' && <Books />}
      {tab === 'units' && <Units uid={uid} />}
      {tab === 'tpl' && <Templates />}
      {tab === 'types' && <Types />}
      {tab === 'studio' && <Studio />}
      {tab === 'reading' && <Reading />}
      {tab === 'academy' && <AcademyInfo />}
      {tab === 'bookc' && <BookContents />}
      {tab === 'bsum' && <BookSummary />}
      {(tab === 'billing' || tab === 'consult') && <Soon name={tab === 'billing' ? '청구 · 결제' : '상담 · 문의'} />}
      {tab === 'schedule' && <SchedulePage />}
      {(tab === 'rentals' || tab === 'rstats' || tab === 'rbooks') && <RentalPage tab={tab} onTab={setTab} />}
    </>
  );
}

/** 메뉴만 먼저 만든 화면 */
function Soon({ name }: { name: string }) {
  return <div className="mx-card" style={{ maxWidth: 520, margin: '60px auto', textAlign: 'center' }}><h3>{name}</h3><p className="mx-muted">이 메뉴는 준비 중이에요.</p></div>;
}
