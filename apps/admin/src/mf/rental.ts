// @ts-nocheck
/* MangoFarm 프로토타입(도서 대여)을 admin 에 맞게 옮긴 것. root 안에서만 동작하고 mount 가 돌려주는 destroy 로 정리한다. */
export function mount(root,mountOpts={}){
const offs=[];const listen=(t,e,f)=>{t.addEventListener(e,f);offs.push(()=>t.removeEventListener(e,f))};
// ---------- utils ----------
const $=s=>root.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad=n=>String(n).padStart(2,"0");
const TODAY=(()=>{const d=new Date();d.setHours(0,0,0,0);return d})();
const iso=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const parse=s=>{const [y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d)};
const dot=s=>s?s.replace(/-/g,"."):"-";
const addDays=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return iso(d)};
const diff=(a,b)=>Math.round((parse(b)-parse(a))/864e5);
const todayS=iso(TODAY);
function toast(m){const t=$("#toast");t.textContent=m;t.classList.add("show");clearTimeout(toast._t);toast._t=setTimeout(()=>t.classList.remove("show"),1800)}

// ---------- 학생 (예시) ----------
const STUDENTS=[
 ["ST-1001","김서윤","Sophia","Mango A","1-A"],["ST-1002","이도윤","Daniel","Mango A","1-A"],
 ["ST-1003","박하은","Hannah","Mango B","1-B"],["ST-1004","최지호","Jake","Mango B","1-B"],
 ["ST-1005","정수아","Sua","Mango C","2-A"],["ST-1006","강민준","Min","Mango C","2-A"],
 ["ST-1007","윤지우","Jiwoo","Mango A","1-A"],["ST-1008","임예린","Erin","Mango D","3-A"],
 ["ST-1009","한시우","Shawn","Mango D","3-A"],["ST-1010","오채원","Chloe","Mango B","1-B"],
 ["ST-1011","서준서","Jason","Mango C","2-B"],["ST-1012","신유나","Yuna","Mango D","3-A"]
].map(([code,name,eng,cls,level])=>({code,name,eng,cls,level}));

// ============================================================
// [읽기 전용] M Reading Book 정보 (상품·컨텐츠 > M Reading Book 정보)
// 기존 도서 등록 페이지의 데이터를 "불러오기만" 합니다. 도서 대여 메뉴에서는 수정/추가하지 않습니다.
// 도서 대여에서 쓰는 필드만 가져옴: Book Code, Book Image, Title, Series, Genre, Book Level, AR, Lexile
// 실제 연동 시: 이 배열을 기존 도서 API/DB 조회로 바꾸면 됩니다. img에 표지 URL을 넣으면 실제 표지가 나옵니다.
// ============================================================
const SIR="Step Into Reading (2)",ICR="I Can Read (My First)";
const BOOK_INFO=Object.freeze([
 // code, title, series, genre, level, AR, Lexile
 ["1A-00-01","Tiger Is a Scaredy Cat",SIR,"Fiction","1-A",1.4,230],
 ["1A-00-02","Snowball Soup",ICR,"Fiction","1-A",0.8,230],
 ["1A-00-03","My New Boy",SIR,"Fiction","1-A",1.5,300],
 ["1A-00-04","Biscuit's Snow Day Race",ICR,"Fiction","1-A",1.2,260],
 ["1A-00-05","Biscuit Visits the Firehouse",ICR,"Fiction","1-A",0.7,200],
 ["1A-00-06","Biscuit and Friends a Day at the aquarium",ICR,"Fiction","1-A",1.0,200],
 ["1A-00-07","JoJo and the Magic Trick",ICR,"Fiction","1-A",1.2,260],
 ["1A-00-08","JoJo and the Big Mess",ICR,"Fiction","1-A",1.2,260],
 ["1A-00-09","Biscuit Visits the Big City",ICR,"Fiction","1-A",1.3,230],
 ["1A-00-10","Just Helping My Dad",ICR,"Fiction","1-A",1.4,300],
 ["1A-00-11","Biscuit Goes Camping",ICR,"Fiction","1-A",0.8,250],
 ["1A-00-12","My Loose Tooth",SIR,"Fiction","1-A",1.5,300],
 ["1B-00-01","Frog and Toad Are Friends","I Can Read (Level 2)","Fiction","1-B",2.9,400],
 ["1B-00-02","Henry and Mudge","Ready-to-Read (Level 2)","Fiction","1-B",2.1,460],
 ["1B-00-03","Nate the Great","Nate the Great","Mystery","1-B",2.0,310],
 ["1B-00-04","Mercy Watson to the Rescue","Mercy Watson","Fiction","1-B",2.6,450],
 ["1B-00-05","Frogs!","National Geographic Kids (Level 1)","Non-fiction","1-B",2.3,460],
 ["2A-00-01","Dinosaurs Before Dark","Magic Tree House","Fiction","2-A",2.6,240],
 ["2A-00-02","Junie B. Jones and the Stupid Smelly Bus","Junie B. Jones","Fiction","2-A",2.9,380],
 ["2A-00-03","Flat Stanley","Flat Stanley","Fiction","2-A",3.4,640],
 ["2A-00-04","Who Was Albert Einstein?","Who Was?","Non-fiction","2-A",5.3,790],
 ["2B-00-01","Because of Winn-Dixie","-","Fiction","2-B",3.9,610],
 ["2B-00-02","Charlotte's Web","-","Fiction","2-B",4.4,680],
 ["2B-00-03","Holes","-","Fiction","2-B",4.6,660],
 ["3A-00-01","Wonder","-","Fiction","3-A",4.8,790],
 ["3A-00-02","Matilda","-","Fiction","3-A",5.0,840],
 ["3A-00-03","Diary of a Wimpy Kid","Diary of a Wimpy Kid","Fiction","3-A",5.2,950],
 ["3A-00-04","Frindle","-","Fiction","3-A",5.4,830]
].map(([code,title,series,genre,level,ar,lexile])=>Object.freeze({code,title,series,genre,level,ar,lexile,img:""})));
const SERIES_COLOR={[SIR]:"#19a3d8",[ICR]:"#3b6db5","I Can Read (Level 2)":"#2e8b57","Ready-to-Read (Level 2)":"#c0392b","Nate the Great":"#8e44ad","Mercy Watson":"#e67e22","National Geographic Kids (Level 1)":"#d4ac0d","Magic Tree House":"#16a085","Junie B. Jones":"#e84393","Flat Stanley":"#2980b9","Who Was?":"#7f6a3a","Diary of a Wimpy Kid":"#b8860b"};
const PALETTE=["#5d6d7e","#a04000","#1e8449","#6c3483","#2471a3","#b03a2e"];
const colorOf=b=>SERIES_COLOR[b.series]||PALETTE[b.code.split("").reduce((t,c)=>t+c.charCodeAt(0),0)%PALETTE.length];
// 표지: img가 있으면 실제 이미지, 없으면 시리즈 색으로 만든 임시 표지 (글자 없음)
function cover(b,size){
  if(!b)return `<span class="cover ${size||""}" style="--c:#c9ced8"></span>`;
  if(b.img)return `<span class="cover ${size||""}"><img src="${esc(b.img)}" alt=""></span>`;
  return `<span class="cover ${size||""}" style="--c:${colorOf(b)}" aria-hidden="true"></span>`;
}

// ============================================================
// [도서 대여 전용 데이터] localStorage
// inv: Book Code별 대여 재고 (보유수량, 보관위치, 대여상태, 메모) — 도서 정보 자체는 저장하지 않음
// rentals: 대여 기록 (학생코드, Book Code, 기간, 반납)
// ============================================================
function seed(){
  let r=7;const rnd=()=>{r=(r*16807)%2147483647;return (r-1)/2147483646};
  const regCodes=["1A-00-01","1A-00-02","1A-00-03","1A-00-04","1A-00-07","1A-00-09","1A-00-12","1B-00-01","1B-00-02","1B-00-03","1B-00-04","2A-00-01","2A-00-02","2A-00-03","2B-00-01","2B-00-02","3A-00-01","3A-00-02","3A-00-03","3A-00-04"];
  const qty=[3,2,2,3,2,2,2,2,2,2,3,4,2,2,2,2,3,2,3,1];
  const inv={};
  regCodes.forEach((c,i)=>{inv[c]={qty:qty[i],shelf:"서가 "+c.slice(0,2)+"-"+(1+i%4),status:"대여가능",memo:"",reg:addDays(todayS,-200+i*3)}});
  const rentals=[];let n=1;
  for(let k=0;k<70;k++){
    const st=STUDENTS[Math.floor(rnd()*STUDENTS.length)];
    const bk=regCodes[Math.floor(rnd()*regCodes.length)];
    const start=addDays(todayS,-Math.floor(10+rnd()*170));
    const period=[3,5,7,7,14][Math.floor(rnd()*5)];
    const ret=addDays(start,Math.max(3,period+Math.floor(rnd()*7)-4));
    rentals.push({id:"RT-"+String(n++).padStart(4,"0"),student:st.code,book:bk,start,period,due:addDays(start,period),returned:ret,memo:""});
  }
  const out=[[0,0,-5,14],[1,3,-12,14],[2,7,-20,14],[3,9,-3,5],[4,11,-25,14],[5,13,-9,7],[7,16,-2,3],[8,18,-16,14],[9,8,-30,14],[11,17,-6,7],[6,4,-11,7],[10,14,-1,5]];
  out.forEach(([s,b,ago,p])=>{const start=addDays(todayS,ago);rentals.push({id:"RT-"+String(n++).padStart(4,"0"),student:STUDENTS[s].code,book:regCodes[b],start,period:p,due:addDays(start,p),returned:null,memo:""})});
  inv["3A-00-04"].status="대여중지";inv["3A-00-04"].memo="표지 훼손, 수선 중";
  rentals.sort((a,b)=>a.start<b.start?1:-1);
  return {inv,rentals,seq:{rental:n}};
}
const KEY="mangofarm-book-rental-v3";
let db;
try{db=JSON.parse(localStorage.getItem(KEY))}catch(e){db=null}
if(!db||!db.inv)db=seed();
function save(){try{localStorage.setItem(KEY,JSON.stringify(db))}catch(e){}}

const stuBy=c=>STUDENTS.find(s=>s.code===c);
const bookBy=c=>BOOK_INFO.find(b=>b.code===c);
const invBy=c=>db.inv[c]||null;
const rentStatus=r=>r.returned?"반납완료":(r.due<todayS?"연체":"대여중");
const outCount=c=>db.rentals.filter(r=>r.book===c&&!r.returned).length;
const avail=c=>{const i=invBy(c);return i?i.qty-outCount(c):0};
const bookStatus=c=>{const i=invBy(c);if(!i)return "미등록";if(i.status!=="대여가능")return i.status;return avail(c)<=0?"전권대여":"대여가능"};
const pill=s=>`<span class="pill ${{"반납완료":"p-ok","대여중":"p-on","연체":"p-late","대여가능":"p-ok","대여중지":"p-stop","분실":"p-late","전권대여":"p-warn","미등록":"p-none"}[s]||""}">${s}</span>`;
const bookCell=(c,size)=>{const b=bookBy(c);return `<span class="bookcell">${cover(b,size||"sm")}<span><b>${esc(b?b.title:"(도서 정보 없음)")}</b><small>${esc(c)}${b?" · "+b.level+" · AR "+b.ar.toFixed(1):""}</small></span></span>`};

// ---------- state ----------
const S={tab:"rentals",page:1,size:20,
  books:{q:"",level:"",series:"",genre:"",reg:"",sel:"1A-00-01"},
  rentals:{q:"",status:"",from:"",to:"",sel:null,period:7},
  stats:{q:"",cls:"",sel:STUDENTS[0].code}};

// ---------- tabs ----------
const NAMES={books:"대여 도서 관리",rentals:"대여 관리",stats:"학생별 대여현황"};
function setTab(t){
  if(!NAMES[t])t="rentals";
  S.tab=t;S.page=1;
  if(mountOpts.onTab)mountOpts.onTab(t);
  renderFilters();render();
}

// ---------- filters ----------
const searchBtn=`<button class="btn-search" type="submit"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>Search</button>`;
const uniq=a=>[...new Set(a)];
const opts=(list,cur,all)=>`<option value="">${all}</option>`+list.map(v=>`<option value="${esc(v)}" ${cur===v?"selected":""}>${esc(v)}</option>`).join("");
function renderFilters(){
  const f=$("#filters");
  if(S.tab==="books"){
    const B=S.books;
    f.innerHTML=`<form id="ff" style="display:contents">
      <select id="f-level">${opts(uniq(BOOK_INFO.map(b=>b.level)),B.level,"Book Level(전체)")}</select>
      <select id="f-series">${opts(uniq(BOOK_INFO.map(b=>b.series)).filter(s=>s!=="-"),B.series,"Series(전체)")}</select>
      <select id="f-genre">${opts(uniq(BOOK_INFO.map(b=>b.genre)),B.genre,"Genre(전체)")}</select>
      <select id="f-reg">${[["","대여등록(전체)"],["Y","대여 도서만"],["N","미등록 도서만"]].map(([v,t])=>`<option value="${v}" ${B.reg===v?"selected":""}>${t}</option>`).join("")}</select>
      <input type="text" id="f-q" placeholder="Book title or Book Code" value="${esc(B.q)}">${searchBtn}</form>`;
  }else if(S.tab==="rentals"){
    f.innerHTML=`<form id="ff" style="display:contents">
      <select id="f-status">${["","대여중","연체","반납완료"].map(s=>`<option value="${s}" ${S.rentals.status===s?"selected":""}>${s||"전체 상태"}</option>`).join("")}</select>
      <input type="date" id="f-from" value="${S.rentals.from}" aria-label="대여일 시작"><span class="tilde">~</span><input type="date" id="f-to" value="${S.rentals.to}" aria-label="대여일 끝">
      <input type="text" id="f-q" placeholder="학생명, Book title or Code" value="${esc(S.rentals.q)}">${searchBtn}</form>`;
  }else{
    f.innerHTML=`<form id="ff" style="display:contents">
      <select id="f-cls">${opts(uniq(STUDENTS.map(s=>s.cls)),S.stats.cls,"전체 반")}</select>
      <input type="text" id="f-q" placeholder="학생명" value="${esc(S.stats.q)}">${searchBtn}</form>`;
  }
  $("#ff").addEventListener("submit",e=>{
    e.preventDefault();S.page=1;
    const q=$("#f-q").value.trim();
    if(S.tab==="books"){Object.assign(S.books,{q,level:$("#f-level").value,series:$("#f-series").value,genre:$("#f-genre").value,reg:$("#f-reg").value})}
    else if(S.tab==="rentals"){S.rentals.q=q;S.rentals.status=$("#f-status").value;S.rentals.from=$("#f-from").value;S.rentals.to=$("#f-to").value}
    else{S.stats.q=q;S.stats.cls=$("#f-cls").value}
    renderLeft();
  });
}

// ---------- paging ----------
function pager(total){
  const pages=Math.max(1,Math.ceil(total/S.size));if(S.page>pages)S.page=pages;
  let btns="";for(let i=1;i<=pages;i++)btns+=`<button type="button" data-pg="${i}" class="${i===S.page?"on":""}">${i}</button>`;
  return `<div class="pager"><select id="pgsize" aria-label="보기 개수">${[10,20,50].map(n=>`<option value="${n}" ${S.size===n?"selected":""}>${n}개씩 보기</option>`).join("")}</select>
  <div class="pages"><button type="button" data-pg="1" aria-label="처음">|‹</button><button type="button" data-pg="${Math.max(1,S.page-1)}" aria-label="이전">‹</button>${btns}<button type="button" data-pg="${Math.min(pages,S.page+1)}" aria-label="다음">›</button><button type="button" data-pg="${pages}" aria-label="끝">›|</button></div><span></span></div>`;
}
function bindPager(){
  root.querySelectorAll("[data-pg]").forEach(b=>b.addEventListener("click",()=>{S.page=+b.dataset.pg;renderLeft()}));
  const s=$("#pgsize");if(s)s.addEventListener("change",()=>{S.size=+s.value;S.page=1;renderLeft()});
}
const slice=a=>a.slice((S.page-1)*S.size,S.page*S.size);

// ---------- render ----------
function render(){renderLeft();renderRight()}
function renderLeft(){({books:leftBooks,rentals:leftRentals,stats:leftStats})[S.tab]()}
function renderRight(){({books:rightBooks,rentals:rightRentals,stats:rightStats})[S.tab]()}

// ===== 대여 도서 관리: 기존 도서 정보를 불러와 대여 재고만 설정 =====
function filteredBooks(){
  const B=S.books,q=B.q.toLowerCase();
  return BOOK_INFO.filter(b=>(!B.level||b.level===B.level)&&(!B.series||b.series===B.series)&&(!B.genre||b.genre===B.genre)
    &&(!B.reg||(B.reg==="Y")===!!invBy(b.code))&&(!q||(b.title+" "+b.code).toLowerCase().includes(q)));
}
function leftBooks(){
  const B=S.books,bulk=!!B.bulk,picked=B.picked||(B.picked=[]);
  const list=filteredBooks(),rows=slice(list),start=(S.page-1)*S.size;
  const regN=Object.keys(db.inv).length,regQty=Object.values(db.inv).reduce((t,i)=>t+i.qty,0);
  const selectable=list.filter(b=>!invBy(b.code)),allOn=selectable.length>0&&selectable.every(b=>picked.includes(b.code));
  $("#left").innerHTML=`<div class="listhead"><div class="cnt">총 <b>${list.length}</b>건 검색되었습니다. <span class="muted">· 대여 도서 ${regN}종 ${regQty}권</span></div>
   ${bulk?`<div class="inl"><span class="bulk-cnt">일괄등록 · <b>${picked.length}</b>권 선택</span><button type="button" class="btn-new" id="bulkOff">취소</button></div>`:`<button type="button" class="btn-new" id="bulkOn">☑ 일괄등록</button>`}</div>
  ${bulk?`<div class="bulk-bar">등록할 도서를 체크하세요. 검색 조건을 바꿔도 선택은 유지됩니다. 이미 대여 도서로 등록된 책은 선택할 수 없습니다.</div>`:""}
  <div class="tablebox"><table class="booktable ${bulk?"bulk":""}"><thead>
   <tr>${bulk?`<th rowspan="2" class="ck"><input type="checkbox" id="ckAll" ${allOn?"checked":""} ${selectable.length?"":"disabled"} aria-label="검색된 미등록 도서 전체 선택" title="검색된 미등록 도서 전체 선택"></th>`:""}<th rowspan="2">No.</th><th colspan="5" class="grp">Book 정보 <span class="ro">불러옴</span></th><th colspan="2" class="grp g-level">Book Level</th><th colspan="4" class="grp g-rent">대여 재고</th></tr>
   <tr><th>Book<br>Code</th><th>Book<br>Image</th><th>Book Title</th><th>Series</th><th>Genre</th><th class="g-level">Book<br>Level</th><th class="g-level">AR</th><th class="g-rent">보유</th><th class="g-rent">대여중</th><th class="g-rent">대여<br>가능</th><th class="g-rent">상태</th></tr></thead>
  <tbody>${rows.length?rows.map((b,i)=>{const inv=invBy(b.code),o=outCount(b.code),a=inv?inv.qty-o:0,on=picked.includes(b.code);
    return `<tr data-id="${b.code}" class="${!bulk&&B.sel===b.code?"sel":""} ${bulk&&on?"picked":""} ${inv?"":"unreg"}">${bulk?`<td class="ck"><input type="checkbox" data-ck="${b.code}" ${on?"checked":""} ${inv?"disabled":""} aria-label="${esc(b.title)} 선택"></td>`:""}<td>${start+i+1}</td><td>${b.code}</td><td>${cover(b)}</td><td class="l">${esc(b.title)}</td><td class="l" style="max-width:150px">${esc(b.series)}</td><td>${esc(b.genre)}</td><td>${b.level}</td><td>${b.ar.toFixed(1)}</td>
    <td>${inv?inv.qty:"-"}</td><td>${inv?(o?`<span class="link">${o}</span>`:"0"):"-"}</td><td>${inv?(a>0?a:`<span style="color:var(--bad)">0</span>`):"-"}</td><td>${pill(bookStatus(b.code))}</td></tr>`}).join(""):`<tr class="empty"><td colspan="${bulk?13:12}">검색 결과가 없습니다.</td></tr>`}
  </tbody></table></div>${pager(list.length)}`;
  bindPager();
  const refresh=()=>{leftBooks();rightBooks()};
  const toggle=c=>{if(invBy(c))return;const k=picked.indexOf(c);if(k<0)picked.push(c);else picked.splice(k,1);refresh()};
  if(bulk){
    $("#bulkOff").onclick=()=>{B.bulk=false;B.picked=[];refresh()};
    const ca=$("#ckAll");if(ca)ca.onclick=e=>{e.stopPropagation();if(allOn)selectable.forEach(b=>{const k=picked.indexOf(b.code);if(k>=0)picked.splice(k,1)});else selectable.forEach(b=>{if(!picked.includes(b.code))picked.push(b.code)});refresh()};
  }else $("#bulkOn").onclick=()=>{B.bulk=true;B.picked=[];if(B.reg==="Y")B.reg="";refresh()};
  root.querySelectorAll("#left tbody tr[data-id]").forEach(tr=>tr.addEventListener("click",e=>{
    if(bulk){if(e.target.matches("input[data-ck]"))e.preventDefault();toggle(tr.dataset.id);return}
    B.sel=tr.dataset.id;refresh()}));
}
function rightBulk(){
  const B=S.books,picked=B.picked;
  $("#right").innerHTML=`<div class="rtop"><h3>대여 도서 일괄등록</h3></div>
  <div class="rtabs"><div>선택한 도서</div><span class="rtabs-note">${picked.length}권</span></div>
  ${picked.length?`<ul class="bulk-list">${picked.map(c=>`<li>${bookCell(c)}<button type="button" class="bulk-x" data-x="${c}" aria-label="선택 해제">×</button></li>`).join("")}</ul>`:`<div class="placeholder" style="padding:30px 10px">왼쪽 목록에서 등록할 도서를 체크하세요.</div>`}
  <div class="rtabs" style="margin-top:18px"><div>대여 재고 (공통 적용)</div></div>
  <form id="bulkForm" autocomplete="off"><div class="form">
   <div class="frow"><label for="k-qty">보유수량<span class="req">*</span></label><div class="fv"><div class="inl"><input id="k-qty" type="number" min="1" value="${B.kqty||1}" style="width:90px"><span class="hint">권씩</span></div></div></div>
   <div class="frow"><label for="k-shelf">보관위치</label><div class="fv"><input id="k-shelf" value="${esc(B.kshelf||"")}" placeholder="예) 서가 1A-3 (비우면 나중에 개별 입력)"></div></div>
   <div class="frow"><div class="lab">대여상태</div><div class="fv"><div class="radios">${["대여가능","대여중지"].map((s,i)=>`<label><input type="radio" name="k-status" value="${s}" ${i?"":"checked"}>${s}</label>`).join("")}</div></div></div>
  </div>
  <div class="actions"><button type="submit" class="btn-save" ${picked.length?"":"disabled"}>${picked.length}권 일괄 등록</button></div></form>`;
  root.querySelectorAll("[data-x]").forEach(x=>x.onclick=()=>{picked.splice(picked.indexOf(x.dataset.x),1);leftBooks();rightBooks()});
  $("#k-qty").oninput=e=>B.kqty=e.target.value;$("#k-shelf").oninput=e=>B.kshelf=e.target.value;
  $("#bulkForm").addEventListener("submit",e=>{
    e.preventDefault();if(!picked.length)return;
    const qty=Math.max(1,parseInt($("#k-qty").value,10)||1),shelf=$("#k-shelf").value.trim(),status=(root.querySelector("[name=k-status]:checked")||{}).value||"대여가능";
    const todo=picked.filter(c=>!invBy(c));
    todo.forEach(c=>{db.inv[c]={qty,shelf,status,memo:"",reg:todayS}});
    save();const n=todo.length;B.bulk=false;B.picked=[];B.kqty="";B.kshelf="";B.sel=todo[0]||B.sel;
    toast(`${n}권을 대여 도서로 등록했습니다.`);leftBooks();rightBooks();
  });
}
function rightBooks(){
  if(S.books.bulk)return rightBulk();
  const b=S.books.sel?bookBy(S.books.sel):null;
  if(!b){$("#right").innerHTML=`<div class="rtop"><h3>대여 도서 설정</h3></div><div class="placeholder">왼쪽 목록에서 도서를 선택하세요.</div>`;return}
  const inv=invBy(b.code);
  const v=inv||{qty:1,shelf:"",status:"대여가능",memo:"",reg:todayS};
  const out=inv?db.rentals.filter(r=>r.book===b.code&&!r.returned):[];
  const hist=db.rentals.filter(r=>r.book===b.code).length;
  $("#right").innerHTML=`<div class="rtop"><h3>대여 도서 설정</h3>${inv&&inv.status==="대여가능"?`<button type="button" class="btn-outline" id="goRent">이 도서 대여하기</button>`:""}</div>
  <div class="rtabs"><div>Book 정보</div><span class="rtabs-note">M Reading Book 정보에서 불러옴 (읽기 전용)</span></div>
  <div class="bookinfo">${cover(b,"lg")}
   <dl><dt>Book Code</dt><dd>${b.code}</dd><dt>Book Title</dt><dd>${esc(b.title)}</dd><dt>Series</dt><dd>${esc(b.series)}</dd><dt>Genre</dt><dd>${esc(b.genre)}</dd><dt>Book Level</dt><dd>${b.level}</dd><dt>AR / Lexile</dt><dd>${b.ar.toFixed(1)} / ${b.lexile}</dd></dl></div>
  <div class="rtabs" style="margin-top:18px"><div>대여 재고</div>${inv?"":`<span class="rtabs-note">아직 대여 도서로 등록되지 않았습니다.</span>`}</div>
  <form id="invForm" autocomplete="off"><div class="form">
   <div class="frow"><label for="b-qty">보유수량<span class="req">*</span></label><div class="fv"><div class="inl"><input id="b-qty" type="number" min="1" value="${v.qty}" style="width:90px"><span class="hint">권</span></div>${inv?`<span class="hint">현재 ${out.length}권 대여중 · ${inv.qty-out.length}권 대여가능 · 누적 대여 ${hist}건</span>`:""}</div></div>
   <div class="frow"><label for="b-shelf">보관위치</label><div class="fv"><input id="b-shelf" value="${esc(v.shelf)}" placeholder="예) 서가 1A-3"></div></div>
   <div class="frow"><div class="lab">대여상태</div><div class="fv"><div class="radios">${["대여가능","대여중지","분실"].map(s=>`<label><input type="radio" name="b-status" value="${s}" ${v.status===s?"checked":""}>${s}</label>`).join("")}</div></div></div>
   <div class="frow"><label for="b-memo">메모</label><div class="fv"><textarea id="b-memo" placeholder="예) 1권 표지 구김">${esc(v.memo)}</textarea></div></div>
   ${inv?`<div class="frow"><div class="lab">대여 등록일</div><div class="fv"><input value="${dot(v.reg)}" readonly></div></div>`:""}
  </div>
  ${out.length?`<div class="sec-title">현재 대여중인 학생 <span>${out.length}명</span></div><table class="hist"><tbody>${out.map(r=>{const s=stuBy(r.student);return `<tr style="cursor:default"><td class="l">${esc(s.name)} <span class="muted">${s.cls}</span></td><td>${dot(r.start)} ~ ${dot(r.due)}</td><td>${pill(rentStatus(r))}</td></tr>`}).join("")}</tbody></table>`:""}
  <div id="delBox"></div>
  <div class="actions">${inv?`<button type="button" class="btn-gray" id="delInv">대여 해제</button><button type="submit" class="btn-save">저장</button>`:`<button type="submit" class="btn-save">대여 도서로 등록</button>`}</div></form>`;
  $("#invForm").addEventListener("submit",e=>{
    e.preventDefault();
    const d={qty:Math.max(1,parseInt($("#b-qty").value,10)||1),shelf:$("#b-shelf").value.trim(),status:(root.querySelector("[name=b-status]:checked")||{}).value||"대여가능",memo:$("#b-memo").value.trim()};
    if(inv){if(d.qty<out.length){toast(`현재 ${out.length}권이 대여중이라 보유수량을 그보다 줄일 수 없습니다.`);return}Object.assign(inv,d);toast("대여 재고를 저장했습니다.")}
    else{db.inv[b.code]=Object.assign({reg:todayS},d);toast(`'${b.title}'을(를) 대여 도서로 등록했습니다.`)}
    save();leftBooks();rightBooks();
  });
  const g=$("#goRent");if(g)g.addEventListener("click",()=>{S.rentals.sel=null;S.rentals.preBook=b.code;setTab("rentals")});
  if(inv){
    $("#delInv").addEventListener("click",()=>{
      if(out.length){toast("대여중인 도서는 해제할 수 없습니다. 반납 처리 후 해제해 주세요.");return}
      $("#delBox").innerHTML=`<div class="confirm"><span>'${esc(b.title)}'을(를) 대여 도서에서 해제할까요? 도서 정보와 대여 이력은 그대로 남습니다.</span><span class="inl"><button type="button" class="btn-gray" style="padding:6px 12px" id="delNo">취소</button><button type="button" class="btn-dark" style="padding:6px 12px;background:var(--bad)" id="delYes">해제</button></span></div>`;
      $("#delNo").onclick=()=>$("#delBox").innerHTML="";
      $("#delYes").onclick=()=>{delete db.inv[b.code];save();toast("대여 도서에서 해제했습니다.");leftBooks();rightBooks()};
    });
  }
}

// ===== 학습 진행 (예시) =====
// 실제 연동 시: 학습관리의 커리큘럼/학습 현황 데이터를 대여번호(학생+Book Code+기간)로 조회합니다.
function learnOf(r){
  let h=0;for(const c of r.id+r.book)h=(h*31+c.charCodeAt(0))%2147483647;
  const rnd=()=>{h=(h*16807)%2147483647;return h/2147483647};
  const b=bookBy(r.book),lv=b?b.level.replace("-",""):"00";
  const d=parse(r.start),wk="W"+pad(Math.ceil((d.getDate()+new Date(d.getFullYear(),d.getMonth(),1).getDay())/7)+ (d.getMonth()%3)*4);
  const elapsed=Math.max(0,Math.min(1,(diff(r.start,todayS)+1)/Math.max(1,r.period)));
  const k=r.start>todayS?0:r.returned?4+Math.floor(rnd()*3):Math.min(6,Math.floor(elapsed*6*(0.6+rnd()*0.6)));
  const quizFull=6+Math.floor(rnd()*5);
  const st=[
    i=>i<k?"완료":"-",
    i=>i<k?"완료":i===k?"진행중":"-",
    i=>i<k?"15/15":i===k?Math.floor(rnd()*15)+"/15":"-",
    i=>i<k?quizFull+"/10":i===k?Math.floor(rnd()*quizFull)+"/10":"-",
    i=>i<k?"평가완료":i===k?"제출":"-",
    i=>i<k?"완료":"-"
  ].map((f,i)=>f(i));
  const sc=[st[0]==="완료"?1:0,st[1]==="완료"?1:0,st[2]==="-"?0:+st[2].split("/")[0]/15,st[3]==="-"?0:+st[3].split("/")[0]/10,st[4]==="평가완료"?1:st[4]==="제출"?.5:0,st[5]==="완료"?1:0];
  const pct=Math.round(sc.reduce((t,x)=>t+x,0)/6*100);
  const done=pct>=100?(r.returned&&r.returned<r.due?r.returned:r.due):"";
  return {cur:"CC-"+lv+"-00",wk,period:dot(r.start).slice(5)+"~"+dot(r.due).slice(5),st,pct,report:st[4]!=="-"?"WRT":"",done};
}
function openLearn(r){
  const b=bookBy(r.book),s=stuBy(r.student),L=learnOf(r);
  let m=$("#learnModal");
  if(!m){m=document.createElement("div");m.id="learnModal";m.className="modal";root.appendChild(m);
    m.addEventListener("click",e=>{if(e.target===m||e.target.closest("[data-close]"))m.hidden=true});
    listen(document,"keydown",e=>{if(e.key==="Escape")m.hidden=true})}
  m.innerHTML=`<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="lmTitle">
   <div class="modal-head"><h3 id="lmTitle">학습 진행 상세 <span class="muted">${esc(s.name)} (${esc(s.eng)}) · ${r.id}</span></h3><button type="button" class="modal-x" data-close aria-label="닫기">×</button></div>
   <div class="tablebox" style="border-top-width:1px"><table class="learn"><thead>
    <tr><th rowspan="2" colspan="2">커리큘럼</th><th rowspan="2">기간</th><th rowspan="2">Book Title</th><th rowspan="2">AR</th><th colspan="6" class="grp">학습 현황</th><th rowspan="2">Report</th><th rowspan="2">진도율</th><th rowspan="2">완료일</th></tr>
    <tr><th>Book Info</th><th>Book Reading</th><th>Vocab.</th><th>Quiz</th><th>Writing</th><th>Speaking</th></tr></thead>
   <tbody><tr style="cursor:default"><td>${L.cur}</td><td>${L.wk}</td><td>${L.period}</td><td class="l"><span class="bookcell">${cover(b)}<span>${esc(b?b.title:r.book)}</span></span></td><td>${b?b.ar.toFixed(1):"-"}</td>${L.st.map(v=>`<td class="${v==="-"?"muted":v==="진행중"||v==="제출"?"st-ing":""}">${v}</td>`).join("")}<td>${L.report?`<span class="badge">${L.report}</span>`:"-"}</td><td><b>${L.pct}%</b></td><td>${L.done?dot(L.done).slice(5):"-"}</td></tr></tbody></table></div></div>`;
  m.hidden=false;m.querySelector(".modal-x").focus();
}

// ===== 대여 관리 =====
function filteredRentals(){
  const R=S.rentals,q=R.q.toLowerCase();
  return db.rentals.filter(r=>{
    const s=stuBy(r.student),b=bookBy(r.book);
    if(R.status&&rentStatus(r)!==R.status)return false;
    if(R.from&&r.start<R.from)return false;
    if(R.to&&r.start>R.to)return false;
    if(q&&!((s?s.name+" "+s.eng:"")+" "+r.book+" "+(b?b.title:"")).toLowerCase().includes(q))return false;
    return true;
  }).sort((a,b)=>{const o={"연체":0,"대여중":1,"반납완료":2};const d=o[rentStatus(a)]-o[rentStatus(b)];return d||(a.start<b.start?1:-1)});
}
function leftRentals(){
  const list=filteredRentals(),rows=slice(list),start=(S.page-1)*S.size;
  const onCnt=db.rentals.filter(r=>!r.returned).length,late=db.rentals.filter(r=>rentStatus(r)==="연체").length;
  $("#left").innerHTML=`<div class="listhead"><div class="cnt">총 <b>${list.length}</b>건 검색되었습니다. <span class="muted">· 대여중 ${onCnt}건 · 연체 <span style="color:var(--bad)">${late}</span>건</span></div><button type="button" class="btn-new" id="newRent">＋ 대여 등록</button></div>
  <div class="tablebox"><table><thead>
  <tr><th rowspan="2">No.</th><th rowspan="2">대여번호</th><th colspan="2" class="grp">학생</th><th rowspan="2">도서</th><th colspan="3" class="grp">대여기간</th><th rowspan="2">상태</th><th rowspan="2">남은일</th></tr>
  <tr><th>학생명</th><th>반</th><th>대여일</th><th>반납예정일</th><th>반납일</th></tr></thead>
  <tbody>${rows.length?rows.map((r,i)=>{const s=stuBy(r.student),st=rentStatus(r);const dd=r.returned?"-":(()=>{const n=diff(todayS,r.due);return n<0?`<span style="color:var(--bad)">${-n}일 초과</span>`:n===0?`<span style="color:var(--warn)">오늘</span>`:`D-${n}`})();
    return `<tr data-id="${r.id}" class="${S.rentals.sel===r.id?"sel":""}"><td>${start+i+1}</td><td>${r.id}</td><td>${esc(s?s.name:"-")}</td><td>${s?s.cls:"-"}</td><td class="l">${bookCell(r.book)}</td><td>${dot(r.start)}</td><td>${dot(r.due)}</td><td>${r.returned?dot(r.returned):"-"}</td><td>${pill(st)}</td><td>${dd}</td></tr>`}).join(""):`<tr class="empty"><td colspan="10">검색 결과가 없습니다.</td></tr>`}
  </tbody></table></div>${pager(list.length)}`;
  bindPager();
  $("#newRent").addEventListener("click",()=>{S.rentals.sel=null;leftRentals();rightRentals()});
  root.querySelectorAll("#left tbody tr[data-id]").forEach(tr=>tr.addEventListener("click",()=>{S.rentals.sel=tr.dataset.id;leftRentals();rightRentals()}));
}
function rightRentals(){
  const R=S.rentals;
  const r=R.sel?db.rentals.find(x=>x.id===R.sel):null;
  if(r){
    const s=stuBy(r.student),b=bookBy(r.book),inv=invBy(r.book),st=rentStatus(r);
    const late=!r.returned&&r.due<todayS?diff(r.due,todayS):0;
    $("#right").innerHTML=`<div class="rtop"><h3>대여 상세 <span class="muted" style="font-weight:400;font-size:13px">${r.id}</span></h3><button type="button" class="btn-outline" id="toNew">＋ 새 대여</button></div>
    <div class="rtabs"><div>대여정보</div></div>
    <div class="form">
     <div class="frow"><div class="lab">학생</div><div class="fv"><div class="infocard"><span>이름</span><b>${esc(s.name)} (${esc(s.eng)})</b><span>반 / 레벨</span><b>${s.cls} · ${s.level}</b></div></div></div>
     <div class="frow"><div class="lab">도서</div><div class="fv"><div class="bookmini">${cover(b)}<div class="infocard"><span>Book Code</span><b>${r.book}</b><span>도서명</span><b>${esc(b?b.title:"-")}</b>${b?`<span>Level</span><b>${b.level} · AR ${b.ar.toFixed(1)}</b>`:""}${inv?`<span>보관위치</span><b>${esc(inv.shelf||"-")}</b>`:""}</div></div></div></div>
     <div class="frow"><div class="lab">대여기간</div><div class="fv"><input value="${dot(r.start)} ~ ${dot(r.due)} (${r.period}일)" readonly></div></div>
     <div class="frow"><div class="lab">반납일</div><div class="fv"><input value="${r.returned?dot(r.returned):"미반납"}" readonly></div></div>
     <div class="frow"><div class="lab">상태</div><div class="fv" style="padding-block:10px">${pill(st)}${late?`<span class="hint bad">반납예정일보다 ${late}일 지났습니다.</span>`:""}</div></div>
     <div class="frow"><label for="r-memo2">메모</label><div class="fv"><textarea id="r-memo2">${esc(r.memo)}</textarea></div></div>
     <div class="frow"><div class="lab">학습 진행율</div><div class="fv" style="padding-block:10px"><div class="inl prog"><b>${learnOf(r).pct}%</b><span class="pbar"><i style="width:${learnOf(r).pct}%"></i></span><button type="button" class="link-btn" id="learnDetail">(detail)</button></div></div></div>
    </div>
    <div class="actions">${r.returned?`<button type="button" class="btn-gray" id="undoRet">반납 취소</button>`:`<button type="button" class="btn-gray" id="extend">7일 연장</button><button type="button" class="btn-dark" id="doRet">반납 처리</button>`}<button type="button" class="btn-save" id="saveMemo">저장</button></div>`;
    $("#toNew").onclick=()=>{R.sel=null;leftRentals();rightRentals()};
    $("#learnDetail").onclick=()=>openLearn(r);
    $("#saveMemo").onclick=()=>{r.memo=$("#r-memo2").value.trim();save();toast("메모를 저장했습니다.")};
    if(r.returned){$("#undoRet").onclick=()=>{r.returned=null;save();toast("반납을 취소했습니다.");leftRentals();rightRentals()}}
    else{
      $("#doRet").onclick=()=>{r.returned=todayS;save();toast(`${s.name} 학생의 '${b?b.title:"도서"}' 반납을 처리했습니다.`);leftRentals();rightRentals()};
      $("#extend").onclick=()=>{r.due=addDays(r.due,7);r.period+=7;save();toast(`반납예정일을 ${dot(r.due)}로 연장했습니다.`);leftRentals();rightRentals()};
    }
    return;
  }
  // 신규 대여: 대여 도서로 등록된 책만 선택 가능
  const pre=R.preBook||"";R.preBook=null;const preStu=R.preStu||"";R.preStu=null;
  const books=BOOK_INFO.filter(b=>invBy(b.code)&&invBy(b.code).status==="대여가능");
  $("#right").innerHTML=`<div class="rtop"><h3>도서 대여 등록</h3></div>
  <div class="rtabs"><div>대여정보</div></div>
  <form id="rentForm" autocomplete="off"><div class="form">
   <div class="frow"><label for="r-cls">반 / 학생<span class="req">*</span></label><div class="fv"><div class="inl"><select id="r-cls" style="flex:none;width:110px">${opts(uniq(STUDENTS.map(s=>s.cls)),"","반전체")}</select><select id="r-stu" style="flex:1"></select></div><div id="stuInfo"></div></div></div>
   <div class="frow"><label for="r-lv">레벨 / 도서<span class="req">*</span></label><div class="fv"><div class="inl"><select id="r-lv" style="flex:none;width:110px">${opts(uniq(BOOK_INFO.map(b=>b.level)),"","레벨전체")}</select><select id="r-book" style="flex:1"></select><button type="button" class="xs-toggle" id="xsToggle" aria-expanded="false">＋ 확장검색</button></div><div id="xs" class="xs" hidden><input id="xs-q" type="search" placeholder="Book Title 또는 Book Code로 전체 레벨에서 검색"><ul id="xs-list" class="xs-list"></ul></div><div id="bookInfo"></div></div></div>
   <div class="frow"><label for="r-start">대여일<span class="req">*</span></label><div class="fv"><input type="date" id="r-start" value="${todayS}"></div></div>
   <div class="frow"><div class="lab">대여기간<span class="req">*</span></div><div class="fv"><div class="chips" id="periods">${[3,5,7,14].map(p=>`<button type="button" data-p="${p}" class="${R.period===p?"on":""}">${p}일</button>`).join("")}</div></div></div>
   <div class="frow"><div class="lab">반납예정일</div><div class="fv"><input id="r-due" readonly></div></div>
   <div class="frow"><label for="r-memo">메모</label><div class="fv"><textarea id="r-memo" placeholder="예) 2권 세트 대여, 표지 약간 구김"></textarea></div></div>
  </div>
  <div class="actions"><button type="submit" class="btn-save">대여 등록</button></div></form>`;
  const fillStu=keep=>{const c=$("#r-cls").value,list=STUDENTS.filter(s=>!c||s.cls===c);
    $("#r-stu").innerHTML=`<option value="">학생 선택 (${list.length}명)</option>`+list.map(s=>`<option value="${s.code}" ${keep===s.code?"selected":""}>${s.name} (${s.eng})${c?"":" · "+s.cls} · ${s.level}</option>`).join("")};
  const fillBook=keep=>{const l=$("#r-lv").value,list=books.filter(b=>!l||b.level===l);
    $("#r-book").innerHTML=`<option value="">도서 선택 (${list.length}종)</option>`+list.map(b=>{const a=avail(b.code);return `<option value="${b.code}" ${a<=0?"disabled":""} ${keep===b.code?"selected":""}>[${b.code}] ${esc(b.title)} (${a>0?`${a}권 가능`:"대여불가"})</option>`}).join("")};
  const upd=()=>{
    $("#r-due").value=$("#r-start").value?dot(addDays($("#r-start").value,R.period)):"";
    const sc=$("#r-stu").value,bc=$("#r-book").value;
    if(sc){const s=stuBy(sc),mine=db.rentals.filter(x=>x.student===sc&&!x.returned),lt=mine.filter(x=>rentStatus(x)==="연체").length;
      $("#stuInfo").innerHTML=`<div class="infocard"><span>반 / 레벨</span><b>${s.cls} · ${s.level}</b><span>현재 대여</span><b>${mine.length}권${mine.length?" · "+mine.map(x=>esc((bookBy(x.book)||{title:x.book}).title)).join(", "):""}</b></div>${lt?`<span class="hint bad">연체 중인 도서가 ${lt}권 있습니다.</span>`:""}`}
    else $("#stuInfo").innerHTML="";
    if(bc){const b=bookBy(bc),inv=invBy(bc),a=avail(bc),dup=sc&&db.rentals.some(x=>x.student===sc&&x.book===bc&&!x.returned),s=sc&&stuBy(sc);
      $("#bookInfo").innerHTML=`<div class="bookmini">${cover(b)}<div class="infocard"><span>Level</span><b>${b.level} · AR ${b.ar.toFixed(1)} · Lexile ${b.lexile}</b><span>위치</span><b>${esc(inv.shelf||"-")}</b><span>재고</span><b>보유 ${inv.qty}권 · 대여가능 ${a}권</b></div></div>${dup?`<span class="hint bad">이 학생이 이미 대여중인 도서입니다.</span>`:""}${s&&s.level!==b.level&&!dup?`<span class="hint">학생 레벨(${s.level})과 도서 레벨(${b.level})이 다릅니다.</span>`:""}`}
    else $("#bookInfo").innerHTML="";
  };
  ["r-book","r-start"].forEach(id=>$("#"+id).addEventListener("change",upd));
  $("#r-cls").addEventListener("change",()=>{fillStu($("#r-stu").value);upd()});
  $("#r-lv").addEventListener("change",()=>{fillBook($("#r-book").value);upd()});
  // 학생을 고르면 레벨 기본값 = 학생의 현재 레벨 (그 레벨 도서만 표시)
  $("#r-stu").addEventListener("change",()=>{const s=stuBy($("#r-stu").value);if(s){$("#r-cls").value=s.cls;fillStu(s.code);$("#r-lv").value=s.level;fillBook($("#r-book").value)}upd()});
  // 확장검색: 레벨과 관계없이 Title/Book Code로 대여 도서를 찾아 선택
  const xsRender=()=>{const q=$("#xs-q").value.trim().toLowerCase();
    if(!q){$("#xs-list").innerHTML=`<li class="xs-empty">도서명이나 Book Code를 입력하세요.</li>`;return}
    const hits=books.filter(b=>(b.title+" "+b.code).toLowerCase().includes(q)).slice(0,8);
    $("#xs-list").innerHTML=hits.length?hits.map(b=>{const a=avail(b.code);return `<li><button type="button" data-code="${b.code}" ${a<=0?"disabled":""}>${bookCell(b.code)}<span class="xs-av ${a>0?"":"no"}">${a>0?a+"권 가능":"대여불가"}</span></button></li>`}).join(""):`<li class="xs-empty">대여 가능한 도서 중 검색 결과가 없습니다.</li>`;
    $("#xs-list").querySelectorAll("button[data-code]").forEach(bt=>bt.addEventListener("click",()=>{const b=bookBy(bt.dataset.code);$("#r-lv").value=b.level;fillBook(b.code);xsShow(false);upd()}));
  };
  const xsShow=on=>{$("#xs").hidden=!on;$("#xsToggle").textContent=on?"－ 확장검색 닫기":"＋ 확장검색";$("#xsToggle").setAttribute("aria-expanded",on);if(on){$("#xs-q").value="";xsRender();$("#xs-q").focus()}};
  $("#xsToggle").addEventListener("click",()=>xsShow($("#xs").hidden));
  $("#xs-q").addEventListener("input",xsRender);
  $("#xs-q").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();const f=$("#xs-list button[data-code]:not([disabled])");if(f)f.click()}});
  // 초기값: 반전체 / 레벨전체. 학생에서 넘어오면 그 학생의 반·레벨, 도서에서 넘어오면 그 도서의 레벨
  const ps=preStu&&stuBy(preStu),pb=pre&&bookBy(pre);
  if(ps){$("#r-cls").value=ps.cls;$("#r-lv").value=ps.level}
  if(pb)$("#r-lv").value=pb.level;
  fillStu(preStu);fillBook(pre);
  root.querySelectorAll("#periods button").forEach(bt=>bt.addEventListener("click",()=>{R.period=+bt.dataset.p;root.querySelectorAll("#periods button").forEach(x=>x.classList.toggle("on",x===bt));upd()}));
  upd();
  $("#rentForm").addEventListener("submit",e=>{
    e.preventDefault();
    const sc=$("#r-stu").value,bc=$("#r-book").value,st=$("#r-start").value;
    if(!sc){toast("학생을 선택해 주세요.");return}
    if(!bc){toast("도서를 선택해 주세요.");return}
    if(!st){toast("대여일을 입력해 주세요.");return}
    if(avail(bc)<=0){toast("대여가능한 재고가 없습니다.");return}
    if(db.rentals.some(x=>x.student===sc&&x.book===bc&&!x.returned)){toast("이 학생이 이미 대여중인 도서입니다.");return}
    const nr={id:"RT-"+String(db.seq.rental++).padStart(4,"0"),student:sc,book:bc,start:st,period:R.period,due:addDays(st,R.period),returned:null,memo:$("#r-memo").value.trim()};
    db.rentals.unshift(nr);save();R.sel=nr.id;
    toast(`${stuBy(sc).name} 학생에게 '${bookBy(bc).title}' 대여를 등록했습니다.`);leftRentals();rightRentals();
  });
}

// ===== 학생별 대여현황 =====
function stuStats(code){
  const rs=db.rentals.filter(r=>r.student===code);
  const ret=rs.filter(r=>r.returned);
  const onTime=ret.filter(r=>r.returned<=r.due).length;
  return {all:rs.length,on:rs.filter(r=>!r.returned).length,late:rs.filter(r=>rentStatus(r)==="연체").length,ret:ret.length,
    avgDays:ret.length?Math.round(ret.reduce((t,r)=>t+diff(r.start,r.returned),0)/ret.length*10)/10:0,
    onTimeRate:ret.length?Math.round(onTime/ret.length*100):0,last:rs.reduce((m,r)=>r.start>m?r.start:m,""),rs};
}
function months6(){const out=[];for(let i=5;i>=0;i--){const d=new Date(TODAY.getFullYear(),TODAY.getMonth()-i,1);out.push(d.getFullYear()+"-"+pad(d.getMonth()+1))}return out}
function barChart(rs){
  const ms=months6(),cnt=ms.map(m=>rs.filter(r=>r.start.slice(0,7)===m).length),max=Math.max(1,...cnt);
  return `<div class="bars">${cnt.map((c,i)=>`<div class="col ${i===5?"cur":""}"><span class="n">${c}</span><div class="bar" style="height:${c/max*100*0.82}%"></div></div>`).join("")}</div><div class="bars-x">${ms.map(m=>`<div>${+m.slice(5)}월</div>`).join("")}</div>`;
}
function leftStats(){
  const q=S.stats.q.toLowerCase();
  const list=STUDENTS.filter(s=>(!S.stats.cls||s.cls===S.stats.cls)&&(!q||(s.name+" "+s.eng+" "+s.code).toLowerCase().includes(q)));
  const rows=slice(list),start=(S.page-1)*S.size;
  $("#left").innerHTML=`
  <div class="listhead"><div class="cnt">총 <b>${list.length}</b>명 검색되었습니다.</div></div>
  <div class="tablebox"><table><thead>
   <tr><th rowspan="2">No.</th><th colspan="3" class="grp">학생정보</th><th colspan="4" class="grp">대여현황 (권)</th><th rowspan="2">기한 내<br>반납률</th><th rowspan="2">최근 대여일</th></tr>
   <tr><th>학생명</th><th>반</th><th>레벨</th><th>누적</th><th>대여중</th><th>연체</th><th>반납</th></tr></thead>
  <tbody>${rows.length?rows.map((s,i)=>{const t=stuStats(s.code);return `<tr data-id="${s.code}" class="${S.stats.sel===s.code?"sel":""}"><td>${start+i+1}</td><td>${esc(s.name)}</td><td>${s.cls}</td><td>${s.level}</td><td><b>${t.all}</b></td><td>${t.on?`<span class="link">${t.on}</span>`:"0"}</td><td>${t.late?`<span style="color:var(--bad);font-weight:700">${t.late}</span>`:"0"}</td><td>${t.ret}</td><td>${t.ret?t.onTimeRate+"%":"-"}</td><td>${t.last?`<span class="link">${dot(t.last)}</span>`:"-"}</td></tr>`}).join(""):`<tr class="empty"><td colspan="10">검색 결과가 없습니다.</td></tr>`}
  </tbody></table></div>${pager(list.length)}`;
  bindPager();
  root.querySelectorAll("#left tbody tr[data-id]").forEach(tr=>tr.addEventListener("click",()=>{S.stats.sel=tr.dataset.id;leftStats();rightStats()}));
}
function rightStats(){
  const s=stuBy(S.stats.sel);if(!s){$("#right").innerHTML="";return}
  const t=stuStats(s.code);
  const hist=t.rs.slice().sort((a,b)=>a.start<b.start?1:-1);
  $("#right").innerHTML=`<div class="rtop"><h3>${esc(s.name)} <span class="muted" style="font-weight:400;font-size:13px">${esc(s.eng)} · ${s.cls}</span></h3><button type="button" class="btn-outline" id="rentFor">이 학생 대여 등록</button></div>
  <div class="rtabs"><div>대여 통계</div></div>
  <div class="infocard" style="margin-bottom:14px"><span>반</span><b>${s.cls}</b><span>레벨</span><b>${s.level}</b><span>현재 대여</span><b>${t.on}권${t.late?` <span style="color:var(--bad)">(연체 ${t.late}권)</span>`:""}</b></div>
  <div class="mini"><div><div class="k">누적 대여</div><div class="v">${t.all}권</div></div><div><div class="k">평균 대여일</div><div class="v">${t.ret?t.avgDays+"일":"-"}</div></div><div><div class="k">기한 내 반납률</div><div class="v">${t.ret?t.onTimeRate+"%":"-"}</div></div></div>
  <div class="sec-title">월별 대여 권수 <span>최근 6개월</span></div>${barChart(t.rs)}
  <div class="sec-title">대여 이력 <span>${hist.length}건</span></div>
  <div class="tablebox" style="border-top-width:1px"><table class="hist"><thead><tr><th>도서</th><th>대여일</th><th>반납</th><th>상태</th></tr></thead><tbody>
  ${hist.length?hist.map(r=>`<tr data-rid="${r.id}"><td class="l" style="max-width:200px">${bookCell(r.book)}</td><td>${dot(r.start).slice(2)}</td><td>${r.returned?dot(r.returned).slice(2):`<span class="muted">${dot(r.due).slice(2)} 예정</span>`}</td><td>${pill(rentStatus(r))}</td></tr>`).join(""):`<tr class="empty"><td colspan="4">대여 이력이 없습니다.</td></tr>`}
  </tbody></table></div>`;
  $("#rentFor").onclick=()=>{S.rentals.sel=null;S.rentals.preStu=s.code;setTab("rentals")};
  root.querySelectorAll("#right tr[data-rid]").forEach(tr=>tr.addEventListener("click",()=>{S.rentals.sel=tr.dataset.rid;setTab("rentals")}));
}

const rb=$("#resetBtn");if(rb)rb.addEventListener("click",()=>{db=seed();save();S.books.sel="1A-00-01";S.rentals.sel=null;toast("예시 데이터로 초기화했습니다.");renderFilters();render()});

setTab(mountOpts.tab||"rentals");
return {setTab:t=>{if(t!==S.tab)setTab(t)},destroy:()=>{offs.forEach(f=>f());const lm=root.querySelector("#learnModal");if(lm)lm.remove()}};
}
