// @ts-nocheck
/* MangoFarm 프로토타입(학습일정)을 admin 에 맞게 옮긴 것. root 안에서만 동작하고 mount 가 돌려주는 destroy 로 정리한다. */
export function mount(root,mountOpts={}){
const offs=[];const listen=(t,e,f)=>{t.addEventListener(e,f);offs.push(()=>t.removeEventListener(e,f))};
// ---------- utils ----------
const $=s=>root.querySelector(s);
const $$=s=>[...root.querySelectorAll(s)];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad=n=>String(n).padStart(2,"0");
const TODAY=(()=>{const d=new Date();d.setHours(0,0,0,0);return d})();
const iso=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const parse=s=>{const [y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d)};
const dot=s=>s?s.replace(/-/g,"."):"-";
const addDays=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return iso(d)};
const todayS=iso(TODAY);
const DOW=["일","월","화","수","목","금","토"];
const dowOf=s=>parse(s).getDay();
const label=s=>dot(s)+" ("+DOW[dowOf(s)]+")";
const toMin=t=>{const [h,m]=t.split(":").map(Number);return h*60+m};
const fromMin=m=>pad(Math.floor(m/60))+":"+pad(m%60);
const nowMin=()=>{const d=new Date();return d.getHours()*60+d.getMinutes()};
const uniq=a=>[...new Set(a)];
function toast(m){const t=$("#toast");t.textContent=m;t.classList.add("show");clearTimeout(toast._t);toast._t=setTimeout(()=>t.classList.remove("show"),1800)}
function hash(str){let h=2166136261;for(const c of str){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}h^=h>>>16;h=Math.imul(h,0x85ebca6b);h^=h>>>13;h=Math.imul(h,0xc2b2ae35);h^=h>>>16;return (h>>>0)/4294967296}

// ============================================================
// [예시] 학생 — 도서 대여(js/app.js)와 같은 학생 목록
// 실제 연동 시: 학원관리 > 학생 정보 API/DB 조회로 바꿉니다.
// ============================================================
const STUDENTS=[
 ["ST-1001","김서윤","Sophia","Mango A","1-A"],["ST-1002","이도윤","Daniel","Mango A","1-A"],
 ["ST-1003","박하은","Hannah","Mango B","1-B"],["ST-1004","최지호","Jake","Mango B","1-B"],
 ["ST-1005","정수아","Sua","Mango C","2-A"],["ST-1006","강민준","Min","Mango C","2-A"],
 ["ST-1007","윤지우","Jiwoo","Mango A","1-A"],["ST-1008","임예린","Erin","Mango D","3-A"],
 ["ST-1009","한시우","Shawn","Mango D","3-A"],["ST-1010","오채원","Chloe","Mango B","1-B"],
 ["ST-1011","서준서","Jason","Mango C","2-B"],["ST-1012","신유나","Yuna","Mango D","3-A"]
].map(([code,name,eng,cls,level])=>({code,name,eng,cls,level}));
const stuBy=c=>STUDENTS.find(s=>s.code===c);

// [예시, 읽기 전용] 학습에 쓰는 도서 (M Reading Book 정보 일부)
const BOOKS=[
 ["1A-00-01","Tiger Is a Scaredy Cat","1-A",1.4,"#19a3d8"],["1A-00-02","Snowball Soup","1-A",0.8,"#3b6db5"],
 ["1A-00-03","My New Boy","1-A",1.5,"#19a3d8"],["1A-00-04","Biscuit's Snow Day Race","1-A",1.2,"#3b6db5"],
 ["1A-00-07","JoJo and the Magic Trick","1-A",1.2,"#3b6db5"],["1A-00-12","My Loose Tooth","1-A",1.5,"#19a3d8"],
 ["1B-00-01","Frog and Toad Are Friends","1-B",2.9,"#2e8b57"],["1B-00-02","Henry and Mudge","1-B",2.1,"#c0392b"],
 ["1B-00-03","Nate the Great","1-B",2.0,"#8e44ad"],["1B-00-04","Mercy Watson to the Rescue","1-B",2.6,"#e67e22"],
 ["2A-00-01","Dinosaurs Before Dark","2-A",2.6,"#16a085"],["2A-00-02","Junie B. Jones and the Stupid Smelly Bus","2-A",2.9,"#e84393"],
 ["2A-00-03","Flat Stanley","2-A",3.4,"#2980b9"],["2B-00-01","Because of Winn-Dixie","2-B",3.9,"#5d6d7e"],
 ["2B-00-02","Charlotte's Web","2-B",4.4,"#a04000"],["2B-00-03","Holes","2-B",4.6,"#1e8449"],
 ["3A-00-01","Wonder","3-A",4.8,"#6c3483"],["3A-00-02","Matilda","3-A",5.0,"#2471a3"],
 ["3A-00-03","Diary of a Wimpy Kid","3-A",5.2,"#b8860b"],["3A-00-04","Frindle","3-A",5.4,"#b03a2e"]
].map(([code,title,level,ar,color])=>({code,title,level,ar,color}));
const cover=b=>`<span class="cover sm" style="--c:${b?b.color:"#c9ced8"}" aria-hidden="true"></span>`;

// ============================================================
// [학습일정 전용 데이터] localStorage
// schedules: 학생별 정기 등원 일정 (요일 1=월 … 6=토, 시작 시간, 수업 시간, 적용 기간)
// att: 수동 출결 체크 {"YYYY-MM-DD|학생코드": "출석"|"결석"} — 없으면 학습기록으로 자동 판단
// ============================================================
function seed(){
  const pat=[[[1,3,5],"16:00",60],[[2,4],"17:00",60],[[1,3,5],"15:00",50],[[2,4,6],"16:30",60],[[1,4],"18:00",90],[[2,5],"16:00",60],
             [[1,3],"17:00",60],[[3,5],"19:00",90],[[2,4],"15:30",60],[[1,2,3,4,5],"14:00",50],[[6],"10:00",120],[[1,3,5],"18:00",60]];
  let n=1;
  const schedules=STUDENTS.map((s,i)=>({id:"SC-"+pad(n++)+"0",student:s.code,days:pat[i][0],time:pat[i][1],dur:pat[i][2],start:addDays(todayS,-120),end:"",memo:""}));
  schedules.push({id:"SC-"+pad(n++)+"0",student:"ST-1011",days:[3],time:"17:00",dur:60,start:addDays(todayS,-60),end:"",memo:"보강 (수요일 추가)"});
  // 예시 메모: 각 학생의 가장 최근 지난 수업일에 붙임
  const lastDay=(code,skip)=>{let d=addDays(todayS,-1),k=0;for(let i=0;i<30;i++,d=addDays(d,-1)){if(schedules.some(x=>x.student===code&&activeOn(x,d))&&k++===skip)return d}return todayS};
  const memos={};
  [["ST-1003",0,"감기 기운으로 30분 일찍 귀가. 어머님께 연락드림. #조퇴"],["ST-1006",0,"Quiz 재응시 필요 (어휘 복습 과제 줌) #보강 필요"],["ST-1001",1,"새 시리즈 시작, 읽기 속도 좋아짐"]].forEach(([c,k,t])=>memos[lastDay(c,k)+"|"+c]=t);
  return {schedules,att:{},memos,seq:n};
}
const KEY="mangofarm-learning-schedule-v1";
let db;
try{db=JSON.parse(localStorage.getItem(KEY))}catch(e){db=null}
if(!db||!Array.isArray(db.schedules))db=seed();
if(!db.memos)db.memos={}; // 일자별·학생별 메모 {"YYYY-MM-DD|학생코드": "내용"}
const memoOf=(stu,date)=>db.memos[date+"|"+stu]||"";
function save(){try{localStorage.setItem(KEY,JSON.stringify(db))}catch(e){}}

// ---------- 일정 / 학습기록 / 출결 ----------
function activeOn(sc,date){return sc.start<=date&&(!sc.end||date<=sc.end)&&sc.days.includes(dowOf(date))}

// [예시] 학습기록: 실제로는 학습관리 > 학습현황(학습 로그) 테이블에서 학생+날짜로 조회합니다.
// 여기서는 학생+날짜로 고정된 난수를 써서, 지난 수업의 약 87%에 기록이 있는 것처럼 만듭니다.
function recordOf(stu,date,sc){
  if(date>todayS)return null;
  if(date===todayS&&toMin(sc.time)+sc.dur>nowMin())return null; // 오늘 아직 안 끝난 수업
  const r=hash(stu+"|"+date);
  if(r<0.13)return null;
  const s=stuBy(stu);const pool=BOOKS.filter(b=>b.level===(s?s.level:""));
  const idx=Math.floor(hash(stu+"|wk|"+Math.floor(parse(date).getTime()/(7*864e5)))*pool.length);
  const book=pool[idx]||BOOKS[0];
  const r2=hash(date+"|"+stu),r3=hash("q"+stu+date),r4=hash("w"+date+stu);
  const inM=toMin(sc.time)-Math.floor(r2*12)+3;
  const minutes=Math.max(25,sc.dur-Math.floor(r3*15));
  const vocab=10+Math.floor(r2*6),quiz=5+Math.floor(r3*6);
  const writing=r4<0.6?"평가완료":r4<0.85?"제출":"-";
  const speaking=r4>0.25?"완료":"-";
  const st=["완료",r>0.2?"완료":"진행중",vocab+"/15",quiz+"/10",writing,speaking];
  const sc6=[1,st[1]==="완료"?1:.5,vocab/15,quiz/10,writing==="평가완료"?1:writing==="제출"?.5:0,speaking==="완료"?1:0];
  const pct=Math.round(sc6.reduce((t,x)=>t+x,0)/6*100);
  return {date,student:stu,book,in:fromMin(inM),out:fromMin(inM+minutes),minutes,st,pct,report:writing!=="-"?"WRT":""};
}
function attOf(stu,date,sc){
  const rec=recordOf(stu,date,sc);
  let auto;
  if(rec)auto="출석";
  else if(date>todayS||(date===todayS&&toMin(sc.time)>nowMin()))auto="예정";
  else if(date===todayS)auto="미확인";
  else auto="결석";
  const man=db.att[date+"|"+stu];
  return {status:man||auto,manual:!!man,auto,rec};
}
const ACLS={"출석":"a-ok","결석":"a-bad","미확인":"a-warn","예정":"a-plan"};
const APILL={"출석":"p-ok","결석":"p-late","미확인":"p-warn","예정":"p-stop"};
const pill=s=>`<span class="pill ${APILL[s]}">${s}</span>`;

// ---------- state ----------
const UI_KEY="mangofarm-learning-schedule-ui";
const S=Object.assign({view:"week",anchor:todayS,sel:todayS,cls:"",q:"",hl:""},(()=>{try{return JSON.parse(localStorage.getItem(UI_KEY))||{}}catch(e){return {}}})());
S.anchor=todayS;S.sel=todayS;S.hl="";
const saveUI=()=>{try{localStorage.setItem(UI_KEY,JSON.stringify({view:S.view,cls:S.cls}))}catch(e){}};

function matchStu(code){
  const s=stuBy(code);if(!s)return false;
  if(S.cls&&s.cls!==S.cls)return false;
  const q=S.q.trim().toLowerCase();
  if(q&&!(s.name+" "+s.eng+" "+s.code).toLowerCase().includes(q))return false;
  return true;
}
// 해당 날짜에 등원하는 학생 (같은 학생이 하루 두 번이면 각각 표시)
function entriesOn(date,all){
  return db.schedules.filter(sc=>activeOn(sc,date)&&(all||matchStu(sc.student)))
    .map(sc=>({sc,stu:stuBy(sc.student),a:attOf(sc.student,date,sc)}))
    .filter(e=>e.stu)
    .sort((x,y)=>x.sc.time<y.sc.time?-1:x.sc.time>y.sc.time?1:x.stu.name.localeCompare(y.stu.name));
}
const weekStart=s=>{const w=dowOf(s);return addDays(s,-(w===0?6:w-1))}; // 월요일 시작

// ---------- 상단 밴드 ----------
function renderFilters(){
  $("#filters").innerHTML=`
    <form id="ff" style="display:contents">
      <select id="f-cls"><option value="">전체 반</option>${uniq(STUDENTS.map(s=>s.cls)).map(c=>`<option ${S.cls===c?"selected":""}>${esc(c)}</option>`).join("")}</select>
      <input type="text" id="f-q" placeholder="학생명" value="${esc(S.q)}">
      <button class="btn-search" type="submit"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>Search</button>
    </form>
    <div class="printmenu"><button type="button" class="btn-print" id="printBtn" aria-haspopup="true" aria-expanded="false"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="1"/><path d="M6 14h12v7H6z"/></svg>인쇄</button>
      <div class="pm-list" id="pmList" hidden></div></div>
    <button type="button" class="btn-add" id="addBtn" title="일정 등록"><span class="plus">+</span>일정 등록</button>`;
  $("#f-cls").onchange=()=>{S.cls=$("#f-cls").value;saveUI();render()};
  $("#ff").onsubmit=e=>{e.preventDefault();S.q=$("#f-q").value;S.cls=$("#f-cls").value;saveUI();render()};
  $("#addBtn").onclick=()=>openForm(null);
  const pb=$("#printBtn"),pl=$("#pmList");
  pb.onclick=e=>{e.stopPropagation();
    pl.innerHTML=`<button type="button" data-print="cal">${S.view==="week"?"주간":"월간"} 일정표 <small>지금 보는 ${S.view==="week"?"주":"달"} · A4 가로</small></button><button type="button" data-print="day">${label(S.sel)} 출석부 <small>선택한 날짜 · A4 세로 · 확인란, 메모 포함</small></button>`;
    pl.querySelectorAll("[data-print]").forEach(b=>b.onclick=()=>{pl.hidden=true;doPrint(b.dataset.print)});
    pl.hidden=!pl.hidden;pb.setAttribute("aria-expanded",!pl.hidden)};
}

// ---------- 캘린더 ----------
function render(){renderLeft();renderRight()}
const legend=`<div class="legend"><span><i class="a-ok"></i>출석</span><span><i class="a-bad"></i>결석</span><span><i class="a-warn"></i>미확인</span><span><i class="a-plan"></i>예정</span></div>`;
const chip=(e,date,short)=>`<button type="button" class="ev ${ACLS[e.a.status]} ${S.hl===e.stu.code&&S.sel===date?"hl":""}" data-date="${date}" data-stu="${e.stu.code}" title="${esc(e.stu.name)} (${esc(e.stu.eng)}) ${e.sc.time}~${fromMin(toMin(e.sc.time)+e.sc.dur)} · ${e.a.status}"><span class="t">${e.sc.time}</span><span class="n">${esc(e.stu.name)}${short?"":" <span class=\"muted\">"+esc(e.stu.eng)+"</span>"}</span>${memoOf(e.stu.code,date)?`<span class="mm" title="메모 있음">✎</span>`:""}</button>`;

// 테이블 바로 위: [주][월] · ‹ 오늘 › · 기간
function calCtl(){
  const ws=weekStart(S.anchor),a=parse(S.anchor);
  const period=S.view==="week"?`${dot(ws)} ~ ${dot(addDays(ws,6)).slice(5)}`:`${a.getFullYear()}년 ${a.getMonth()+1}월`;
  return `<div class="calctl"><div class="seg" role="group" aria-label="보기 단위"><button type="button" data-view="week" class="${S.view==="week"?"on":""}">주</button><button type="button" data-view="month" class="${S.view==="month"?"on":""}">월</button></div>
    <div class="calnav"><button type="button" data-nav="-1" aria-label="이전">‹</button><button type="button" data-nav="0">오늘</button><button type="button" data-nav="1" aria-label="다음">›</button></div>
    <span class="period">${period}</span></div>`;
}
function bindCalCtl(){
  $$("[data-view]").forEach(b=>b.onclick=()=>{S.view=b.dataset.view;S.anchor=S.sel;saveUI();render()});
  $$("[data-nav]").forEach(b=>b.onclick=()=>{
    const d=+b.dataset.nav;
    if(d===0){S.anchor=todayS;S.sel=todayS}
    else if(S.view==="week"){S.anchor=addDays(S.anchor,7*d);S.sel=addDays(S.sel,7*d)}
    else{const x=parse(S.anchor);x.setDate(1);x.setMonth(x.getMonth()+d);S.anchor=iso(x);S.sel=S.anchor}
    S.hl="";render();
  });
}
function renderLeft(){
  const L=$("#left");
  let total=0;
  if(S.view==="week"){
    const ws=weekStart(S.anchor);const days=[...Array(7)].map((_,i)=>addDays(ws,i));
    const per=days.map(d=>entriesOn(d));
    per.forEach(p=>total+=p.length);
    const mins=per.flat().map(e=>toMin(e.sc.time));
    let h0=Math.min(14,...mins.map(m=>Math.floor(m/60))),h1=Math.max(20,...mins.map(m=>Math.floor(m/60)));
    let rows="";
    for(let h=h0;h<=h1;h++){
      rows+=`<tr><td class="tm">${pad(h)}:00</td>`+days.map((d,i)=>{
        const es=per[i].filter(e=>Math.floor(toMin(e.sc.time)/60)===h);
        return `<td class="cell ${d===S.sel?"sel":""}" data-pick="${d}">${es.map(e=>chip(e,d,true)).join("")}</td>`}).join("")+`</tr>`;
    }
    L.innerHTML=`<div class="listhead calhead">${calCtl()}<div class="calinfo"><div class="cnt">주간 등원 <b>${total}</b>회 · 학생 <b>${uniq(per.flat().map(e=>e.stu.code)).length}</b>명</div>${legend}</div></div>
     <div class="tablebox"><table class="wk"><thead><tr><th class="tcol"></th>${days.map((d,i)=>{const w=dowOf(d);return `<th class="day ${w===0?"sun":w===6?"sat":""} ${d===todayS?"today":""} ${d===S.sel?"sel":""}" data-pick="${d}"><span class="dw">${DOW[w]}</span><span class="dn">${parse(d).getDate()}</span><span class="dc">${per[i].length?per[i].length+"명":"-"}</span></th>`}).join("")}</tr></thead>
     <tbody>${rows}</tbody></table></div>`;
  }else{
    const a=parse(S.anchor),first=iso(new Date(a.getFullYear(),a.getMonth(),1));
    const gs=weekStart(first);let cells="";let shownStu=new Set();
    for(let r=0;r<6;r++){
      cells+="<tr>";
      for(let c=0;c<7;c++){
        const d=addDays(gs,r*7+c),dd=parse(d),out=dd.getMonth()!==a.getMonth(),w=dd.getDay();
        const es=entriesOn(d);if(!out){total+=es.length;es.forEach(e=>shownStu.add(e.stu.code))}
        const done=es.filter(e=>e.a.status==="출석").length,abs=es.filter(e=>e.a.status==="결석").length;
        const sum=!es.length?"":d<=todayS?`<span class="dsum"><b>${done}</b>/${es.length}명${abs?` · <b class="bad">결석 ${abs}</b>`:""}</span>`:`<span class="dsum">${es.length}명</span>`;
        cells+=`<td class="${out?"out":""} ${d===todayS?"today":""} ${d===S.sel?"sel":""} ${w===6?"sat":w===0?"sun":""}" data-pick="${d}"><div class="dhead"><span class="dnum">${dd.getDate()}</span>${sum}</div>${es.map(e=>chip(e,d,true)).join("")}</td>`;
      }
      cells+="</tr>";
      if(addDays(gs,(r+1)*7)>iso(new Date(a.getFullYear(),a.getMonth()+1,0)))break;
    }
    L.innerHTML=`<div class="listhead calhead">${calCtl()}<div class="calinfo"><div class="cnt">이번 달 등원 <b>${total}</b>회 · 학생 <b>${shownStu.size}</b>명</div>${legend}</div></div>
     <div class="tablebox"><table class="mo"><thead><tr>${["월","화","수","목","금","토","일"].map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${cells}</tbody></table></div>`;
  }
  bindCalCtl();
  L.querySelectorAll("[data-pick]").forEach(el=>el.addEventListener("click",e=>{
    const ev=e.target.closest(".ev");
    S.sel=el.dataset.pick;S.hl=ev?ev.dataset.stu:"";
    const pen=ev&&e.target.closest(".mm");
    if(S.view==="month"&&parse(S.sel).getMonth()!==parse(S.anchor).getMonth()){S.anchor=S.sel;renderFilters()}
    render();
    if(pen)return viewMemo(S.hl,S.sel);
    if(ev&&window.innerWidth<=1100)$("#right").scrollIntoView({behavior:"smooth"});
  }));
}

// ---------- 오른쪽: 선택한 날짜 ----------
function renderRight(){
  const R=$("#right"),d=S.sel,es=entriesOn(d);
  const cnt=k=>es.filter(e=>e.a.status===k).length;
  const future=d>todayS;
  const rows=es.map(e=>{
    const a=e.a,end=fromMin(toMin(e.sc.time)+e.sc.dur);
    const src=a.manual?`<span class="src man">수동 체크</span>`:a.rec?`<span class="src">학습기록 ${a.rec.in}</span>`:a.status==="결석"?`<span class="src">학습기록 없음</span>`:"";
    return `<tr class="${S.hl===e.stu.code?"hl":""}" data-row="${e.stu.code}">
      <td><b>${e.sc.time}</b><br><small class="muted">~${end}</small></td>
      <td class="l"><span class="stu"><b>${esc(e.stu.name)} <span class="muted">${esc(e.stu.eng)}</span>${memoOf(e.stu.code,d)?`<button type="button" class="memo-pen" data-pen="${e.stu.code}" title="메모 보기" aria-label="메모 보기">✎</button>`:""}</b><small>${esc(e.stu.cls)} · ${esc(e.stu.level)}</small><span class="row-links"><button type="button" class="edit-link" data-memo="${e.stu.code}">${memoOf(e.stu.code,d)?"메모 수정":"+ 메모"}</button><button type="button" class="edit-link" data-edit="${e.sc.id}">일정 수정</button></span></span></td>
      <td><label class="ck-att" title="${future?"미래 날짜는 체크할 수 없습니다":"출석 체크"}"><input type="checkbox" data-ck="${e.stu.code}" data-sc="${e.sc.id}" ${a.status==="출석"?"checked":""} ${future?"disabled":""}></label></td>
      <td>${pill(a.status)}${src}</td>
      <td><button type="button" class="btn-sm ${a.rec?"pri":""}" data-res="${e.stu.code}" data-sc="${e.sc.id}" ${future?"disabled":""}>보기</button></td></tr>`}).join("");
  R.innerHTML=`<div class="rtop"><h3>${label(d)} 등원 학생 <span class="muted" style="font-weight:400;font-size:14px">${es.length}명</span></h3>${d===todayS?`<span class="pill p-on">오늘</span>`:""}</div>
   <div class="tiles day-tiles"><div class="tile"><div class="k">등원 예정</div><div class="v">${es.length}<small>명</small></div></div><div class="tile ok"><div class="k">출석</div><div class="v">${cnt("출석")}</div></div><div class="tile bad"><div class="k">결석</div><div class="v">${cnt("결석")}</div></div><div class="tile warn"><div class="k">미확인·예정</div><div class="v">${cnt("미확인")+cnt("예정")}</div></div></div>
   <div class="tablebox"><table class="att"><colgroup><col style="width:70px"><col><col style="width:56px"><col style="width:112px"><col style="width:76px"></colgroup><thead><tr><th>시간</th><th>학생</th><th>출석</th><th>출결</th><th>학습결과</th></tr></thead>
   <tbody>${rows||`<tr class="empty"><td colspan="5">${dowOf(d)===0?"일요일은 수업이 없습니다.":"이 날짜에 등원하는 학생이 없습니다."}<br><button type="button" class="btn-sm pri" style="margin-top:10px" id="emptyAdd">+ 일정 등록</button></td></tr>`}</tbody></table></div>
   <div class="rule"><b>출결 표시 기준</b> · 그날 <b>학습기록이 있으면 자동 출석</b>, 수업이 끝났는데 기록이 없으면 결석(오늘은 미확인)으로 표시합니다.</div>`;
  R.querySelectorAll("[data-ck]").forEach(cb=>cb.addEventListener("change",()=>{
    const stu=cb.dataset.ck,sc=db.schedules.find(x=>x.id===cb.dataset.sc),key=d+"|"+stu;
    // 수동 체크가 있으면 해제 → 원래(자동) 상태로 복귀. 없으면 자동 상태의 반대로 수동 지정
    const auto=attOf(stu,d,sc).auto;
    if(db.att[key])delete db.att[key];
    else if(cb.checked&&auto!=="출석")db.att[key]="출석";
    else if(!cb.checked&&auto==="출석")db.att[key]="결석";
    save();S.hl=stu;toast(stuBy(stu).name+" · "+attOf(stu,d,sc).status+(db.att[key]?" (수동)":" (원래 상태로)"));render();
  }));
  R.querySelectorAll("[data-res]").forEach(b=>b.addEventListener("click",()=>openResult(b.dataset.res,d)));
  R.querySelectorAll("[data-pen]").forEach(b=>b.addEventListener("click",()=>{viewMemo(b.dataset.pen,d)}));
  R.querySelectorAll("[data-memo]").forEach(b=>b.addEventListener("click",()=>openMemo(b.dataset.memo,d)));
  R.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>openForm(db.schedules.find(x=>x.id===b.dataset.edit))));
  R.querySelectorAll("[data-row]").forEach(tr=>tr.addEventListener("click",e=>{if(e.target.closest("button,input,label"))return;S.hl=tr.dataset.row;render()}));
  const ea=$("#emptyAdd");if(ea)ea.onclick=()=>openForm(null);
}

// ---------- 모달 공통 ----------
const M=$("#modal");
M.addEventListener("click",e=>{if(e.target===M||e.target.closest("[data-close]"))M.hidden=true});
listen(document,"keydown",e=>{if(e.key==="Escape"&&!M.hidden)M.hidden=true});

// ---------- 일정 등록 / 수정 ([+]) ----------
const TIMES=[];for(let m=9*60;m<=21*60;m+=30)TIMES.push(fromMin(m));
function openForm(sc){
  const edit=!!sc;
  const F={student:sc?sc.student:(S.hl||""),days:sc?[...sc.days]:(dowOf(S.sel)>=1?[dowOf(S.sel)]:[]),time:sc?sc.time:"16:00",dur:sc?sc.dur:60,start:sc?sc.start:(S.sel>todayS?S.sel:todayS),end:sc?sc.end:"",memo:sc?sc.memo:""};
  const groups=uniq(STUDENTS.map(s=>s.cls));
  M.innerHTML=`<div class="modal-box narrow" role="dialog" aria-modal="true" aria-labelledby="fmTitle">
    <div class="modal-head"><h3 id="fmTitle">${edit?"일정 수정":"일정 등록"} ${edit&&stuBy(sc.student)?`<span class="muted">${esc(stuBy(sc.student).name)}</span>`:""}</h3><button type="button" class="modal-x" data-close aria-label="닫기">×</button></div>
    <form id="sf" class="form">
      <div class="frow"><label for="s-stu">반 / 학생<span class="req">*</span></label><div class="fv">
        <div class="inl"><select id="s-cls" aria-label="반" style="width:150px;flex:none"><option value="">반 전체</option>${groups.map(g=>`<option value="${esc(g)}">${esc(g)} (${STUDENTS.filter(s=>s.cls===g).length}명)</option>`).join("")}</select>
        <select id="s-stu" aria-label="학생" required style="flex:1"></select></div>
      </div></div>
      <div class="frow"><div class="lab">요일<span class="req">*</span></div><div class="fv">
        <div class="daypick" id="s-days">${[1,2,3,4,5,6].map(i=>`<button type="button" data-d="${i}" class="${F.days.includes(i)?"on":""} ${i===6?"sat":""}" aria-pressed="${F.days.includes(i)}">${DOW[i]}</button>`).join("")}</div>
        <div class="quick"><button type="button" data-q="1,3,5">월·수·금</button><button type="button" data-q="2,4">화·목</button><button type="button" data-q="1,2,3,4,5">월~금</button><button type="button" data-q="">선택 해제</button></div>
      </div></div>
      <div class="frow"><label for="s-time">시간<span class="req">*</span></label><div class="fv"><div class="inl">
        <select id="s-time" style="width:120px">${TIMES.map(t=>`<option ${F.time===t?"selected":""}>${t}</option>`).join("")}</select>
        <select id="s-dur" style="width:120px" aria-label="수업 시간">${[50,60,90,120].map(m=>`<option value="${m}" ${F.dur===m?"selected":""}>${m}분 수업</option>`).join("")}</select>
        <span class="hint" id="s-end"></span></div></div></div>
      <div class="frow"><label for="s-start">적용 기간</label><div class="fv"><div class="inl">
        <input type="date" id="s-start" value="${F.start}" required style="width:150px"><span class="tilde">~</span><input type="date" id="s-endd" value="${F.end}" style="width:150px" aria-label="종료일"></div>
        <span class="hint">종료일을 비워두면 계속 적용됩니다.</span></div></div>
      <div class="frow"><label for="s-memo">메모</label><div class="fv"><input type="text" id="s-memo" value="${esc(F.memo)}" placeholder="예: 보강, 시간 변경 사유"></div></div>
      <div class="frow"><div class="lab">기존 일정</div><div class="fv" id="s-exist"></div></div>
    </form>
    <div id="s-confirm"></div>
    <div class="actions">${edit?`<button type="button" class="btn-gray" id="s-del" style="margin-right:auto;color:var(--bad)">삭제</button>`:""}<button type="button" class="btn-gray" data-close>취소</button><button type="button" class="btn-save" id="s-save">${edit?"수정":"등록"}</button></div>
  </div>`;
  M.hidden=false;
  const sel=$("#s-stu");
  const sync=()=>{
    $("#s-end").textContent="→ "+fromMin(toMin($("#s-time").value)+ +$("#s-dur").value)+" 종료";
    const stu=sel.value,list=db.schedules.filter(x=>x.student===stu);
    const days=$$("#s-days .on").map(b=>+b.dataset.d),t0=toMin($("#s-time").value),t1=t0+ +$("#s-dur").value;
    const clash=list.filter(x=>(!sc||x.id!==sc.id)&&x.days.some(dd=>days.includes(dd))&&toMin(x.time)<t1&&t0<toMin(x.time)+x.dur&&(!x.end||x.end>=$("#s-start").value));
    $("#s-exist").innerHTML=!stu?`<span class="hint">학생을 선택하면 등록된 일정이 보입니다.</span>`:!list.length?`<span class="hint">등록된 일정이 없습니다.</span>`:
      `<ul class="existing">${list.map(x=>`<li class="${sc&&x.id===sc.id?"cur":""}"><span>${x.days.map(i=>DOW[i]).join("·")} ${x.time}~${fromMin(toMin(x.time)+x.dur)}${x.memo?" · "+esc(x.memo):""}</span><span>${dot(x.start)} ~ ${x.end?dot(x.end):""}</span></li>`).join("")}</ul>`+
      (clash.length?`<div class="warnbox">같은 요일·시간에 겹치는 일정이 있습니다. 그래도 저장할 수 있습니다.</div>`:"");
  };
  // 반 → 학생: 반을 고르면 그 반 학생만, '반 전체'면 모든 학생을 반별로 묶어서 보여줌
  const fillStu=()=>{
    const c=$("#s-cls").value,q="",keep=sel.value||F.student;
    const list=STUDENTS.filter(s=>(!c||s.cls===c)&&(!q||(s.code+" "+s.name+" "+s.eng).toLowerCase().includes(q)));
    const opt=s=>`<option value="${s.code}" ${keep===s.code?"selected":""}>${esc(s.name)} (${esc(s.eng)}) · ${s.level}</option>`;
    sel.innerHTML=`<option value="">학생 선택 (${list.length}명)</option>`+(c?list.map(opt).join(""):groups.filter(g=>list.some(s=>s.cls===g)).map(g=>`<optgroup label="${esc(g)}">${list.filter(s=>s.cls===g).map(opt).join("")}</optgroup>`).join(""));
    if(!list.some(s=>s.code===keep))sel.value="";
    if(list.length===1&&q)sel.value=list[0].code;
    F.student=sel.value;
    sync();
  };
  $("#s-cls").addEventListener("change",fillStu);
  sel.addEventListener("change",()=>{F.student=sel.value;sync()});
  sel.addEventListener("change",sync);
  ["#s-time","#s-dur","#s-start"].forEach(id=>$(id).addEventListener("change",sync));
  $$("#s-days button").forEach(b=>b.onclick=()=>{b.classList.toggle("on");b.setAttribute("aria-pressed",b.classList.contains("on"));sync()});
  $$(".quick button").forEach(b=>b.onclick=()=>{const v=b.dataset.q?b.dataset.q.split(",").map(Number):[];$$("#s-days button").forEach(x=>{const on=v.includes(+x.dataset.d);x.classList.toggle("on",on);x.setAttribute("aria-pressed",on)});sync()});
  fillStu();
  (sel.value?$("#s-time"):$("#s-cls")).focus();
  $("#s-save").onclick=()=>{
    const stu=sel.value,days=$$("#s-days .on").map(b=>+b.dataset.d).sort();
    const start=$("#s-start").value,end=$("#s-endd").value;
    if(!stu)return toast("학생을 선택하세요."),sel.focus();
    if(!days.length)return toast("요일을 하나 이상 선택하세요.");
    if(!start)return toast("시작일을 입력하세요.");
    if(end&&end<start)return toast("종료일이 시작일보다 빠릅니다.");
    const data={student:stu,days,time:$("#s-time").value,dur:+$("#s-dur").value,start,end,memo:$("#s-memo").value.trim()};
    if(edit)Object.assign(sc,data);else db.schedules.push(Object.assign({id:"SC-"+pad(db.seq++)+"0"},data));
    save();M.hidden=true;
    S.hl=stu;
    // 저장한 일정이 보이도록: 선택 날짜가 해당 요일이 아니면 이번 주의 첫 해당 요일로 이동
    const ws=weekStart(S.sel);if(!days.includes(dowOf(S.sel))){const t=addDays(ws,days[0]-1);S.sel=t<start?start:t;S.anchor=S.sel}
    if(S.q&&!matchStu(stu)){S.q=""}
    if(S.cls&&stuBy(stu).cls!==S.cls){S.cls=""}
    renderFilters();render();
    toast(`${stuBy(stu).name} · ${days.map(i=>DOW[i]).join("·")} ${data.time} 일정을 ${edit?"수정":"등록"}했습니다.`);
  };
  const del=$("#s-del");
  if(del)del.onclick=()=>{
    $("#s-confirm").innerHTML=`<div class="confirm"><span>${esc(stuBy(sc.student).name)} 학생의 이 일정을 삭제할까요? 지난 출결 수동 체크는 남아 있습니다.</span><span class="inl"><button type="button" class="btn-sm" id="s-no">취소</button><button type="button" class="btn-sm" id="s-yes" style="border-color:var(--bad);color:var(--bad)">삭제</button></span></div>`;
    $("#s-no").onclick=()=>$("#s-confirm").innerHTML="";
    $("#s-yes").onclick=()=>{db.schedules=db.schedules.filter(x=>x.id!==sc.id);save();M.hidden=true;render();toast("일정을 삭제했습니다.")};
  };
}

// ---------- 학습결과 상세 ----------
function openResult(stu,date){
  const s=stuBy(stu);
  const scs=db.schedules.filter(x=>x.student===stu&&activeOn(x,date));
  const sc=scs[0];
  const a=sc?attOf(stu,date,sc):{status:"-",rec:null,manual:false};
  const r=a.rec;
  // 최근 수업 10회 (오늘까지)
  const recent=[];let d=date>todayS?todayS:date;
  for(let i=0;i<120&&recent.length<10;i++,d=addDays(d,-1)){
    const x=db.schedules.find(y=>y.student===stu&&activeOn(y,d));
    if(x)recent.push({d,sc:x,a:attOf(stu,d,x)});
  }
  const withRec=recent.filter(x=>x.a.rec);
  const avg=withRec.length?Math.round(withRec.reduce((t,x)=>t+x.a.rec.pct,0)/withRec.length):0;
  const attRate=recent.length?Math.round(recent.filter(x=>x.a.status==="출석").length/recent.filter(x=>x.a.status!=="예정").length*100)||0:0;
  M.innerHTML=`<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="rmTitle">
   <div class="modal-head"><h3 id="rmTitle">학습결과 상세 <span class="muted">${esc(s.name)} (${esc(s.eng)}) · ${esc(s.cls)} · Level ${s.level}</span></h3><button type="button" class="modal-x" data-close aria-label="닫기">×</button></div>
   <div class="res-top">
     <div><div class="k">학습일</div><div class="v">${label(date)}</div></div>
     <div><div class="k">수업 시간</div><div class="v">${sc?sc.time+" ~ "+fromMin(toMin(sc.time)+sc.dur):"-"}</div></div>
     <div><div class="k">학습 시간 (기록)</div><div class="v">${r?r.in+" ~ "+r.out+" · "+r.minutes+"분":"-"}</div></div>
     <div><div class="k">출결</div><div class="v">${a.status==="-"?"-":pill(a.status)} <small class="muted" style="font-weight:400;font-size:12px">${a.manual?"수동 체크":r?"학습기록 자동":""}</small></div></div>
   </div>
   ${r?`<div class="tablebox" style="border-top-width:1px"><table class="learn"><thead>
     <tr><th rowspan="2">Book Title</th><th rowspan="2">AR</th><th colspan="6" class="grp">학습 현황</th><th rowspan="2">Report</th><th rowspan="2">진도율</th></tr>
     <tr><th>Book Info</th><th>Book Reading</th><th>Vocab.</th><th>Quiz</th><th>Writing</th><th>Speaking</th></tr></thead>
     <tbody><tr style="cursor:default"><td class="l"><span class="bookcell">${cover(r.book)}<span><b>${esc(r.book.title)}</b><small>${r.book.code} · ${r.book.level}</small></span></span></td><td>${r.book.ar.toFixed(1)}</td>${r.st.map(v=>`<td class="${v==="-"?"muted":v==="진행중"||v==="제출"?"st-ing":""}">${v}</td>`).join("")}<td>${r.report?`<span class="badge">${r.report}</span>`:"-"}</td><td><b>${r.pct}%</b></td></tr></tbody></table></div>`
   :`<div class="noresult">${date>todayS?"아직 수업 전입니다.":a.manual&&a.status==="출석"?"수동으로 출석 처리했지만, 이 날짜의 학습기록은 없습니다.":"이 날짜의 학습기록이 없습니다."}</div>`}
   <div class="sec-title">그날 메모 <span>${esc(s.name)} · ${label(date)}</span></div>
   <div class="memo-box"><textarea id="rm-memo" placeholder="그날 있었던 일을 적어 두세요. 예: 지각 사유, 컨디션, 상담 내용, 과제">${esc(memoOf(stu,date))}</textarea><button type="button" class="btn-sm pri" id="rm-save">메모 저장</button></div>
   <div class="sec-title">최근 수업 ${recent.length}회 <span>출석률 ${attRate}% · 평균 진도율 ${avg}% · 행을 누르면 그날 결과를 봅니다</span></div>
   <div class="tablebox" style="border-top-width:1px"><table class="recent"><thead><tr><th>날짜</th><th>수업 시간</th><th>출결</th><th>Book Title</th><th>Quiz</th><th>Writing</th><th>진도율</th><th>메모</th></tr></thead>
   <tbody>${recent.map(x=>`<tr class="${x.d===date?"cur":""}" data-go="${x.d}"><td>${label(x.d)}</td><td>${x.sc.time}</td><td>${pill(x.a.status)}${x.a.manual?`<span class="src man">수동</span>`:""}</td><td class="l">${x.a.rec?esc(x.a.rec.book.title):"<span class='muted'>-</span>"}</td><td>${x.a.rec?x.a.rec.st[3]:"-"}</td><td>${x.a.rec?x.a.rec.st[4]:"-"}</td><td>${x.a.rec?"<b>"+x.a.rec.pct+"%</b>":"-"}</td><td class="l memo-cell" title="${esc(memoOf(stu,x.d))}">${memoOf(stu,x.d)?esc(memoOf(stu,x.d)):"<span class='muted'>-</span>"}</td></tr>`).join("")||`<tr class="empty"><td colspan="8">최근 수업이 없습니다.</td></tr>`}</tbody></table></div>
   <div class="modal-foot"><span class="hint">예시 데이터입니다. 실제 연동 시 학습관리 &gt; 학습현황의 학습 로그를 학생 ID + 날짜로 조회합니다.</span><button type="button" class="btn-gray" data-close>닫기</button></div>
  </div>`;
  M.hidden=false;
  M.querySelectorAll("[data-go]").forEach(tr=>tr.addEventListener("click",()=>openResult(stu,tr.dataset.go)));
  $("#rm-save").onclick=()=>{setMemo(stu,date,$("#rm-memo").value);toast("메모를 저장했습니다.");render();openResult(stu,date)};
  M.querySelector(".modal-x").focus();
}

// ---------- 메모 (일자별·학생별) ----------
function setMemo(stu,date,txt){const k=date+"|"+stu;txt=txt.trim();if(txt)db.memos[k]=txt;else delete db.memos[k];save()}
// 메모 보기 팝업 (✎ 아이콘)
function viewMemo(stu,date){
  const s=stuBy(stu),m=memoOf(stu,date);if(!s||!m)return;
  M.innerHTML=`<div class="modal-box memo-view" role="dialog" aria-modal="true" aria-labelledby="mvTitle">
    <div class="modal-head"><h3 id="mvTitle">✎ 메모 <span class="muted">${esc(s.name)} (${esc(s.eng)}) · ${esc(s.cls)} · ${label(date)}</span></h3><button type="button" class="modal-x" data-close aria-label="닫기">×</button></div>
    <div class="memo-read">${esc(m)}</div>
    <div class="actions"><button type="button" class="btn-gray" data-close>닫기</button><button type="button" class="btn-dark" id="mv-edit">메모 수정</button></div></div>`;
  M.hidden=false;$("#mv-edit").onclick=()=>openMemo(stu,date);M.querySelector(".modal-x").focus();
}
function openMemo(stu,date){
  const s=stuBy(stu),cur=memoOf(stu,date);
  M.innerHTML=`<div class="modal-box narrow" role="dialog" aria-modal="true" aria-labelledby="mmTitle">
    <div class="modal-head"><h3 id="mmTitle">메모 <span class="muted">${esc(s.name)} (${esc(s.eng)}) · ${label(date)}</span></h3><button type="button" class="modal-x" data-close aria-label="닫기">×</button></div>
    <div class="memo-box"><textarea id="mm-txt" rows="5" placeholder="그날 있었던 일을 적어 두세요. 예: 지각 사유, 컨디션, 상담 내용, 과제">${esc(cur)}</textarea></div>
    <div class="quick" style="margin-top:6px">${["지각","조퇴","컨디션 저조","보강 필요","학부모 상담","과제 미제출"].map(t=>`<button type="button" data-tag="${t}">#${t}</button>`).join("")}</div>
    <div class="actions">${cur?`<button type="button" class="btn-gray" id="mm-del" style="margin-right:auto;color:var(--bad)">메모 삭제</button>`:""}<button type="button" class="btn-gray" data-close>취소</button><button type="button" class="btn-save" id="mm-save">저장</button></div></div>`;
  M.hidden=false;const ta=$("#mm-txt");ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);
  M.querySelectorAll("[data-tag]").forEach(b=>b.onclick=()=>{ta.value=(ta.value.trim()?ta.value.trim()+" ":"")+"#"+b.dataset.tag+" ";ta.focus()});
  $("#mm-save").onclick=()=>{setMemo(stu,date,ta.value);M.hidden=true;S.hl=stu;render();toast(ta.value.trim()?"메모를 저장했습니다.":"메모를 지웠습니다.")};
  const del=$("#mm-del");if(del)del.onclick=()=>{setMemo(stu,date,"");M.hidden=true;render();toast("메모를 삭제했습니다.")};
}

// ---------- 인쇄 ----------
const MARK={"출석":"○","결석":"×","미확인":"?","예정":""};
function doPrint(mode){
  const P=document.getElementById("printArea"),filt=[S.cls||"전체 반",S.q?"검색: "+S.q:""].filter(Boolean).join(" · ");
  const stamp="출력일 "+dot(todayS)+" · MangoFarm 학습관리";
  const pe=(e,d)=>`<div class="pe ${ACLS[e.a.status]}"><span>${e.sc.time}</span> ${esc(e.stu.name)} <i>${esc(e.stu.level)}</i>${MARK[e.a.status]?` <b>${MARK[e.a.status]}</b>`:""}${memoOf(e.stu.code,d)?" *":""}</div>`;
  const legendP=`<div class="p-legend">○ 출석 · × 결석 · ? 미확인 · 표시 없음 = 예정 · * 메모 있음 (아래 메모 목록)</div>`;
  let html="",orient="landscape",memoRows=[];
  const collect=(d,es)=>es.forEach(e=>{const m=memoOf(e.stu.code,d);if(m)memoRows.push([d,e,m])});
  if(mode==="cal"&&S.view==="week"){
    const ws=weekStart(S.anchor),days=[...Array(7)].map((_,i)=>addDays(ws,i)).filter(d=>dowOf(d)!==0||entriesOn(d).length);
    const per=days.map(d=>entriesOn(d));days.forEach((d,i)=>collect(d,per[i]));
    const hours=uniq(per.flat().map(e=>Math.floor(toMin(e.sc.time)/60))).sort((a,b)=>a-b);
    html=`<h1>주간 학습일정 <small>${dot(ws)} ~ ${dot(addDays(ws,6)).slice(5)} · ${esc(filt)}</small></h1>${legendP}
     <table class="p-cal"><thead><tr><th style="width:52px">시간</th>${days.map((d,i)=>`<th>${DOW[dowOf(d)]} ${parse(d).getMonth()+1}/${parse(d).getDate()}<br><small>${per[i].length}명</small></th>`).join("")}</tr></thead>
     <tbody>${hours.map(h=>`<tr><td class="tm">${pad(h)}:00</td>${days.map((d,i)=>`<td>${per[i].filter(e=>Math.floor(toMin(e.sc.time)/60)===h).map(e=>pe(e,d)).join("")}</td>`).join("")}</tr>`).join("")||`<tr><td colspan="${days.length+1}">일정이 없습니다.</td></tr>`}</tbody></table>`;
  }else if(mode==="cal"){
    const a=parse(S.anchor),first=iso(new Date(a.getFullYear(),a.getMonth(),1)),last=iso(new Date(a.getFullYear(),a.getMonth()+1,0)),gs=weekStart(first);
    let rows="";
    for(let r=0;r<6&&addDays(gs,r*7)<=last;r++){
      rows+="<tr>"+[...Array(7)].map((_,c)=>{const d=addDays(gs,r*7+c),out=d<first||d>last;const es=out?[]:entriesOn(d);collect(d,es);
        return `<td class="${out?"out":""}"><div class="p-dn">${parse(d).getDate()}${es.length?` <small>${es.length}명</small>`:""}</div>${es.map(e=>pe(e,d)).join("")}</td>`}).join("")+"</tr>";
    }
    html=`<h1>월간 학습일정 <small>${a.getFullYear()}년 ${a.getMonth()+1}월 · ${esc(filt)}</small></h1>${legendP}
     <table class="p-cal p-mo"><thead><tr>${["월","화","수","목","금","토","일"].map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
  }else{
    orient="portrait";const d=S.sel,es=entriesOn(d);
    html=`<h1>출석부 <small>${label(d)} · ${esc(filt)} · ${es.length}명</small></h1>
     <table class="p-roll"><thead><tr><th style="width:28px">No</th><th style="width:72px">시간</th><th>이름</th><th style="width:64px">반</th><th style="width:44px">레벨</th><th style="width:54px">출결</th><th style="width:64px">확인</th><th style="width:38%">메모</th></tr></thead>
     <tbody>${es.map((e,i)=>`<tr><td>${i+1}</td><td>${e.sc.time}~${fromMin(toMin(e.sc.time)+e.sc.dur)}</td><td class="l">${esc(e.stu.name)} <small>${esc(e.stu.eng)}</small></td><td>${esc(e.stu.cls)}</td><td>${esc(e.stu.level)}</td><td>${e.a.status==="예정"?"":e.a.status}</td><td></td><td class="l">${esc(memoOf(e.stu.code,d))}</td></tr>`).join("")||`<tr><td colspan="8">등원 학생이 없습니다.</td></tr>`}</tbody></table>`;
  }
  if(memoRows.length)html+=`<h2>메모 (${memoRows.length})</h2><table class="p-roll"><thead><tr><th style="width:110px">날짜</th><th style="width:130px">학생</th><th>메모</th></tr></thead><tbody>${memoRows.map(([d,e,m])=>`<tr><td>${label(d)}</td><td class="l">${esc(e.stu.name)} <small>${esc(e.stu.cls)} · ${esc(e.stu.level)}</small></td><td class="l">${esc(m)}</td></tr>`).join("")}</tbody></table>`;
  P.innerHTML=html+`<div class="p-foot">${stamp}</div>`;
  let st=$("#pageStyle");if(!st){st=document.createElement("style");st.id="pageStyle";document.head.appendChild(st)}
  st.textContent=`@page{size:A4 ${orient};margin:10mm}`;
  document.body.classList.add("printing");
  const done=()=>{document.body.classList.remove("printing");window.removeEventListener("afterprint",done)};
  window.addEventListener("afterprint",done);
  setTimeout(()=>{window.print();setTimeout(done,500)},50);
}
listen(document,"click",e=>{const pl=$("#pmList");if(pl&&!pl.hidden&&!e.target.closest(".printmenu"))pl.hidden=true});

// ---------- 기타 ----------
const rb=$("#resetBtn");if(rb)rb.addEventListener("click",()=>{db=seed();save();S.hl="";S.sel=todayS;S.anchor=todayS;renderFilters();render();toast("예시 데이터로 초기화했습니다.")});
renderFilters();render();
return {destroy:()=>{offs.forEach(f=>f());document.body.classList.remove("printing");const ps=document.getElementById("pageStyle");if(ps)ps.remove()}};
}
