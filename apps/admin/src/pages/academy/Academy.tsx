import { useEffect, useMemo, useState } from 'react';
import '../../mf/mf-pages.css';

/** 학원관리 > 학원정보 — MangoFarm 형식(좌측 목록 / 우측 상세). 지금은 예시 데이터를 브라우저(localStorage)에 저장한다. 서버 테이블 연동은 다음 단계. */
type Status = '계약중' | '계약해지' | '일시정지' | '시범운영';
interface Academy {
  id: string; code: string; group: string; name: string; rep: string; phone: string; emailId: string; emailDomain: string;
  zip: string; addr: string; addr2: string; consent: boolean; logo: string; status: Status; reg: string; memo: string;
  mReading: number; mWriting: number; mSchool: number;
}
const KEY = 'mango-english-academies-v1';
const STATUSES: Status[] = ['계약중', '계약해지', '일시정지', '시범운영'];
const today = () => { const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
const region = (a: Academy) => a.addr.split(' ').slice(0, 2).join(' ');
const mk = (n: number, group: string, name: string, rep: string, phone: string, id: string, dom: string, addr: string, status: Status, reg: string, m: [number, number, number]): Academy =>
  ({ id: `A${n}`, code: `CM-${String(n).padStart(3, '0')}`, group, name, rep, phone, emailId: id, emailDomain: dom, zip: '', addr, addr2: '', consent: false, logo: '', status, reg, memo: '', mReading: m[0], mWriting: m[1], mSchool: m[2] });
const SEED: Academy[] = [
  mk(106, 'Mango 직영', '예시 영어학원 A', '홍길동', '010-0000-0106', 'sample106', 'example.com', '경기 고양시 일산동구', '계약중', '2026.11.29', [8, 0, 0]),
  mk(105, '', '예시 영어학원 B', '김가나', '010-0000-0105', 'sample105', 'example.com', '서울 서초구', '시범운영', '2026.11.04', [6, 0, 0]),
  mk(104, '', '예시 영어학원 C', '이다라', '010-0000-0104', 'sample104', 'example.com', '경기 광명시', '시범운영', '2026.03.28', [1, 0, 0]),
  mk(103, '', '예시 영어학원 D', '박마바', '043-000-0103', 'sample103', 'example.com', '충북 청주시', '일시정지', '2026.03.25', [0, 0, 0]),
  mk(102, '', '예시 영어학원 E', '최사아', '010-0000-0102', 'sample102', 'example.com', '경기 파주시', '일시정지', '2026.03.23', [0, 0, 0]),
  mk(101, '', '예시 영어학원 F', '정자차', '031-000-0101', 'sample101', 'example.com', '경기 고양시 덕양구', '일시정지', '2026.02.28', [0, 0, 0]),
  mk(1, 'Mango 직영', '망고 본원(예시)', '대표', '02-0000-0001', 'sample001', 'example.com', '서울 강남구', '시범운영', '2026.02.27', [32, 0, 0]),
];
function load(): { list: Academy[]; groups: string[] } {
  try { const j = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (j?.list) return j; } catch { /* 저장소를 못 읽으면 예시로 시작 */ }
  return { list: SEED, groups: ['Mango 직영'] };
}
const blank = (): Academy => ({ id: '', code: '', group: '', name: '', rep: '', phone: '', emailId: '', emailDomain: '', zip: '', addr: '', addr2: '', consent: false, logo: '', status: '계약중', reg: '', memo: '', mReading: 0, mWriting: 0, mSchool: 0 });
const pillCls = (s: Status) => (s === '계약중' ? 'p-on' : s === '시범운영' ? 'p-warn' : s === '일시정지' ? 'p-stop' : 'p-late');
const TABS = ['학원정보', '원장정보', '상품정보', '세금 계산서 정보'];

export function AcademyInfo() {
  const [db, setDb] = useState(load);
  const [f, setF] = useState({ group: '', region: '', status: '', phone: '', q: '' });
  const [applied, setApplied] = useState(f);
  const [sel, setSel] = useState<string | null>(null);
  const [form, setForm] = useState<Academy>(blank());
  const [tab, setTab] = useState(0);
  const [page, setPage] = useState(1); const [size, setSize] = useState(20);
  const [toast, setToast] = useState(''); const [newGroup, setNewGroup] = useState<string | null>(null); const [err, setErr] = useState('');
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* 저장 실패는 화면 동작에 영향 없음 */ } }, [db]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 1800); return () => clearTimeout(t); }, [toast]);

  const regions = useMemo(() => [...new Set(db.list.map(region).filter(Boolean))], [db.list]);
  const list = useMemo(() => {
    const q = applied.q.trim().toLowerCase(); const ph = applied.phone.replace(/\D/g, '');
    return db.list.filter((a) => (!applied.group || a.group === applied.group) && (!applied.region || region(a) === applied.region) && (!applied.status || a.status === applied.status)
      && (!ph || a.phone.replace(/\D/g, '').includes(ph)) && (!q || (a.name + a.rep).toLowerCase().includes(q))).sort((a, b) => (a.code < b.code ? 1 : -1));
  }, [db.list, applied]);
  const pages = Math.max(1, Math.ceil(list.length / size)); const cur = Math.min(page, pages);
  const rows = list.slice((cur - 1) * size, cur * size);

  const pick = (a: Academy | null) => { setSel(a?.id ?? null); setForm(a ? { ...a } : blank()); setErr(''); setTab(0); };
  const set = <K extends keyof Academy>(k: K, v: Academy[K]) => setForm((p) => ({ ...p, [k]: v }));
  function save() {
    if (!form.name.trim()) return setErr('학원(상호)명을 입력해 주세요.');
    if (!form.rep.trim()) return setErr('대표자 이름을 입력해 주세요.');
    if (form.phone.replace(/\D/g, '').length < 9) return setErr('연락처를 숫자만 9~11자리로 입력해 주세요.');
    if (!form.emailId.trim() || !form.emailDomain.trim()) return setErr('이메일을 입력해 주세요.');
    if (!form.addr.trim()) return setErr('주소를 입력해 주세요.');
    setErr('');
    if (sel) { setDb((d) => ({ ...d, list: d.list.map((a) => (a.id === sel ? { ...form } : a)) })); setToast('저장했어요.'); return; }
    const n = Math.max(100, ...db.list.map((a) => parseInt(a.code.slice(3), 10) || 0)) + 1;
    const a = { ...form, id: `A${Date.now()}`, code: `CM-${n}`, reg: today() };
    setDb((d) => ({ ...d, list: [a, ...d.list] })); setSel(a.id); setForm(a); setToast('등록했어요.');
  }
  function remove() {
    if (!sel || !window.confirm(`'${form.name}' 학원을 목록에서 지울까요?`)) return;
    setDb((d) => ({ ...d, list: d.list.filter((a) => a.id !== sel) })); pick(null); setToast('지웠어요.');
  }
  function addGroup() {
    const g = (newGroup ?? '').trim(); if (!g) { setNewGroup(null); return; }
    setDb((d) => (d.groups.includes(g) ? d : { ...d, groups: [...d.groups, g] })); set('group', g); setNewGroup(null);
  }
  function download() {
    const head = ['No', '구분', '학원 Code', '학원그룹', '학원명', '대표자', '지역', '연락처', '이메일', 'M Reading', 'M Writing', 'M School', '상태', '등록일'];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const body = list.map((a, i) => [i + 1, '학원', a.code, a.group, a.name, a.rep, region(a), a.phone, `${a.emailId}@${a.emailDomain}`, a.mReading, a.mWriting, a.mSchool, a.status, a.reg].map(esc).join(','));
    const url = URL.createObjectURL(new Blob(['﻿' + [head.map(esc).join(','), ...body].join('\n')], { type: 'text/csv;charset=utf-8' }));
    const el = document.createElement('a'); el.href = url; el.download = '학원정보.csv'; el.click(); URL.revokeObjectURL(url);
  }
  function logo(file?: File | null) {
    if (!file) return; if (file.size > 300 * 1024) { setErr('로고 파일은 300KB 이하로 올려 주세요.'); return; }
    const r = new FileReader(); r.onload = () => set('logo', String(r.result)); r.readAsDataURL(file);
  }
  const totals = (k: 'mReading' | 'mWriting' | 'mSchool', v: number) => (v ? <span className="link">{v}</span> : '-');

  return (
    <div className="mf-page">
      <div className="band"><form className="wrap" style={{ display: 'contents' }} onSubmit={(e) => { e.preventDefault(); setApplied(f); setPage(1); }}>
        <div className="wrap" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', paddingBlock: 14 }}>
          <select value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })}><option value="">학원그룹(전체)</option>{db.groups.map((g) => <option key={g}>{g}</option>)}</select>
          <select value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })}><option value="">지역(전체)</option>{regions.map((g) => <option key={g}>{g}</option>)}</select>
          <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">계약(전체)</option>{STATUSES.map((g) => <option key={g}>{g}</option>)}</select>
          <input type="text" placeholder="연락처(숫자만)" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          <input type="text" placeholder="학원명 or 대표자명" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <button className="btn-search" type="submit">Search</button>
        </div>
      </form></div>
      <main className="main wrap" style={{ paddingLeft: 0, paddingRight: 0 }}>
        <section className="left wrap">
          <div className="listhead"><div className="cnt">총 <b>{list.length}</b>건 검색되었습니다.</div><button type="button" className="btn-new acad-new" onClick={() => pick(null)}>＋ New</button></div>
          <div className="tablebox"><table className="acad-t"><thead>
            <tr><th rowSpan={2}>No.</th><th colSpan={7} className="grp">학원정보</th><th colSpan={3} className="grp">학생수</th><th rowSpan={2}>상태</th><th rowSpan={2}>등록일</th></tr>
            <tr><th>구분</th><th>학원 Code</th><th>학원그룹</th><th>학원명</th><th>대표자</th><th>지역</th><th>대표전화/이메일</th><th>M Reading</th><th>M Writing</th><th>M School</th></tr></thead>
            <tbody>{rows.length ? rows.map((a, i) => (
              <tr key={a.id} className={sel === a.id ? 'sel' : ''} onClick={() => pick(a)}>
                <td>{(cur - 1) * size + i + 1}</td><td>학원</td><td>{a.code}</td><td className="l">{a.group || '-'}</td><td className="l">{a.name}</td><td>{a.rep}</td><td className="l">{region(a)}</td>
                <td><span className="link">{a.phone}</span><br /><span className="link">{a.emailId}@{a.emailDomain}</span></td>
                <td>{totals('mReading', a.mReading)}</td><td>{totals('mWriting', a.mWriting)}</td><td>{totals('mSchool', a.mSchool)}</td>
                <td><span className={`pill ${pillCls(a.status)}`}>{a.status}</span></td><td>{a.reg}</td></tr>
            )) : <tr className="empty"><td colSpan={13}>검색 결과가 없습니다.</td></tr>}</tbody></table></div>
          <div className="pager">
            <select value={size} onChange={(e) => { setSize(+e.target.value); setPage(1); }}>{[10, 20, 50].map((n) => <option key={n} value={n}>{n}개씩 보기</option>)}</select>
            <div className="pages"><button type="button" onClick={() => setPage(1)}>|‹</button><button type="button" onClick={() => setPage(Math.max(1, cur - 1))}>‹</button>
              {Array.from({ length: pages }, (_, i) => <button key={i} type="button" className={i + 1 === cur ? 'on' : ''} onClick={() => setPage(i + 1)}>{i + 1}</button>)}
              <button type="button" onClick={() => setPage(Math.min(pages, cur + 1))}>›</button><button type="button" onClick={() => setPage(pages)}>›|</button></div>
            <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn-new" onClick={download}>download</button><button type="button" className="btn-new" onClick={() => setToast('카톡 발송은 연동 준비 중이에요.')}>카톡 발송</button></div>
          </div>
        </section>
        <aside className="right wrap">
          <div className="rtop"><h3>{sel ? form.name || '학원 정보' : '학원 등록'}</h3><button type="button" className="btn-outline" disabled={!sel} onClick={() => setToast('바로접속은 연동 준비 중이에요.')}>바로접속</button></div>
          <div className="rtabs">{TABS.map((t, i) => <div key={t} className={`tab ${i === tab ? 'on' : ''}`} onClick={() => setTab(i)}>{t}</div>)}</div>
          {tab !== 0 ? <p className="hint" style={{ padding: 24 }}>{TABS[tab]}는 준비 중이에요.</p> : (
            <div className="form">
              <div className="frow"><div className="lab">학원 Code</div><div className="fv"><input readOnly value={form.code || '자동 생성됩니다.'} /></div></div>
              <div className="frow"><div className="lab">학원그룹</div><div className="fv">
                <div className="inl"><select value={form.group} onChange={(e) => set('group', e.target.value)}><option value="">학원그룹 없음</option>{db.groups.map((g) => <option key={g}>{g}</option>)}</select>
                  <button type="button" className="btn-gray" style={{ padding: '6px 12px', whiteSpace: 'nowrap', flex: 'none' }} onClick={() => setNewGroup(newGroup === null ? '' : null)}>학원그룹 관리</button></div>
                {newGroup !== null && <div className="inl"><input autoFocus placeholder="새 그룹 이름" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addGroup(); } }} /><button type="button" className="btn-gray" style={{ padding: '6px 12px' }} onClick={addGroup}>추가</button></div>}
              </div></div>
              <div className="frow"><div className="lab">학원(상호)명<span className="req">*</span></div><div className="fv"><input placeholder="학원명을 입력해주세요" value={form.name} onChange={(e) => set('name', e.target.value)} /></div></div>
              <div className="frow"><div className="lab">대표자<span className="req">*</span></div><div className="fv"><input placeholder="이름을 입력해주세요" value={form.rep} onChange={(e) => set('rep', e.target.value)} /></div></div>
              <div className="frow"><div className="lab">연락처<span className="req">*</span></div><div className="fv"><input placeholder="숫자만입력 ('-'제외 11자리 입력)" value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div></div>
              <div className="frow"><div className="lab">이메일<span className="req">*</span></div><div className="fv"><div className="inl"><input placeholder="이메일 입력" value={form.emailId} onChange={(e) => set('emailId', e.target.value)} /><span>@</span><input value={form.emailDomain} onChange={(e) => set('emailDomain', e.target.value)} /></div></div></div>
              <div className="frow"><div className="lab">주소<span className="req">*</span></div><div className="fv">
                <div className="inl"><input placeholder="우편번호" value={form.zip} onChange={(e) => set('zip', e.target.value)} /><button type="button" className="btn-gray" style={{ padding: '6px 12px', whiteSpace: 'nowrap', flex: 'none' }} onClick={() => setToast('우편번호 검색은 연동 준비 중이에요. 주소를 직접 입력해 주세요.')}>우편번호 검색</button></div>
                <input placeholder="주소 (예: 서울 강남구 …)" value={form.addr} onChange={(e) => set('addr', e.target.value)} /><input placeholder="상세주소" value={form.addr2} onChange={(e) => set('addr2', e.target.value)} /></div></div>
              <div className="frow"><div className="lab">정보수신동의</div><div className="fv"><div className="radios">
                <label><input type="radio" checked={form.consent} onChange={() => set('consent', true)} />동의</label><label><input type="radio" checked={!form.consent} onChange={() => set('consent', false)} />미동의</label></div></div></div>
              <div className="frow"><div className="lab">학원 로고</div><div className="fv">
                <label className="btn-gray" style={{ alignSelf: 'flex-start', padding: '6px 14px', cursor: 'pointer' }}>불러오기<input type="file" accept="image/*" hidden onChange={(e) => logo(e.target.files?.[0])} /></label>
                <span className="hint">size : 250*50pixel</span>
                <div style={{ border: '1px dashed var(--line-2)', minHeight: 62, maxWidth: 320, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-3)', fontSize: 12 }}>
                  {form.logo ? <img src={form.logo} alt="학원 로고" style={{ maxWidth: '100%', maxHeight: 60 }} /> : '학원 로고 이미지를 등록하세요.'}</div></div></div>
              <div className="frow"><div className="lab">계약여부</div><div className="fv"><div className="radios">{STATUSES.map((s) => <label key={s}><input type="radio" checked={form.status === s} onChange={() => set('status', s)} />{s}</label>)}</div></div></div>
              <div className="frow"><div className="lab">등록일</div><div className="fv"><input readOnly value={form.reg} /></div></div>
              <div className="frow"><div className="lab">메모</div><div className="fv"><textarea placeholder="메모를 입력하세요" value={form.memo} onChange={(e) => set('memo', e.target.value)} /></div></div>
            </div>)}
          {err && <p className="hint bad" style={{ marginTop: 10 }}>{err}</p>}
          {tab === 0 && <div className="actions">{sel && <button type="button" className="btn-gray" onClick={remove}>삭제</button>}<button type="button" className="btn-save" onClick={save}>{sel ? '저장' : '등록'}</button></div>}
        </aside>
      </main>
      <div className="mf-demo">학원정보 · 예시 데이터 <span className="demo-note">(<button type="button" onClick={() => { setDb({ list: SEED, groups: ['Mango 직영'] }); pick(null); setToast('예시 데이터로 초기화했어요.'); }}>예시 데이터로 초기화</button>)</span></div>
      {toast && <div className="toast show">{toast}</div>}
    </div>
  );
}
