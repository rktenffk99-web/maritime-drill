// v5.69: 선박안전관리사 3급 필기 — 공식 교재 내용을 바탕으로 새로 쓴 문제와 장별 핵심 정리.
// 교재 원문은 넣지 않습니다(문제·해설·정리는 모두 새로 작성, 해설에 교재 쪽수만 표시).
// 문제는 기존 기출 흐름(MD_PAST)을 그대로 써서 학습·모의시험·오답노트·북마크·Drive 동기화를 공유합니다.
(function(global){
  'use strict';
  if(typeof SUBJECTS==='undefined'||typeof PAST_GRADE_MAP==='undefined'||typeof PAST_DATA_FILES==='undefined')return;
  const ID='safety3',SHORT='ssm',YEAR=2026,DATA_FILE='ssm-written-data.js';
  const SUBJECT_NAMES=['선박관계법규','해사안전관리론','해사안전경영론','선박자원관리론','산업안전관리'];
  const SUBJECT_RE=new RegExp('(?:'+YEAR+'년\\s*)?(\\d+)회\\s*·\\s*('+SUBJECT_NAMES.join('|')+')','g');
  const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

  // 과목 등록: 선박안전관리사 그룹에 '3급(필기)' 추가
  if(!SUBJECTS.some(s=>s.id===ID))SUBJECTS.push({id:ID,name:'선박안전관리사 3급',description:'필기 · 교재 기반 문제와 장별 핵심 정리'});
  const group=typeof SUBJECT_GROUPS!=='undefined'&&SUBJECT_GROUPS.find(g=>g.group==='선박안전관리사');
  if(group&&!group.ids.includes(ID)){group.ids.push(ID);group.desc='1·2급 면접 기출 · 3급 필기 문제';}
  PAST_GRADE_MAP[ID]=[SHORT];
  if(typeof BASE_GRADE_LABEL!=='undefined')BASE_GRADE_LABEL[SHORT]='선박안전관리사 3급';

  // 데이터는 처음 열 때 한 번만 불러옵니다. 기출 로더가 찾는 가상 파일 이름 하나를 이 데이터에 연결합니다.
  const VIRTUAL_FILE=`past-${YEAR}-${SHORT}-1.js`;
  let dataPromise=null;
  function loadData(){
    if(global.MD_SSM&&global.MD_SSM.chapters)return Promise.resolve(true);
    if(dataPromise)return dataPromise;
    dataPromise=new Promise(resolve=>{
      const script=document.createElement('script');
      const v=typeof APP_VERSION!=='undefined'?APP_VERSION:'';
      script.src=DATA_FILE+(v?'?v='+encodeURIComponent(v):'');
      script.async=true;
      script.onload=()=>{const ok=!!(global.MD_SSM&&global.MD_SSM.chapters);if(!ok)dataPromise=null;resolve(ok)};
      script.onerror=()=>{dataPromise=null;script.remove();resolve(false)};
      document.head.appendChild(script);
    });
    return dataPromise;
  }
  if(!PAST_DATA_FILES.includes(VIRTUAL_FILE))PAST_DATA_FILES.push(VIRTUAL_FILE);
  const originalLoad=global.loadOptionalScript;
  if(typeof originalLoad==='function')global.loadOptionalScript=function(src){
    if(src===VIRTUAL_FILE)return loadData();
    return originalLoad.apply(this,arguments);
  };

  const chapters=()=>((global.MD_SSM&&global.MD_SSM.chapters)||[]);
  const chapterOf=n=>chapters().find(c=>Number(c.n)===Number(n));
  const examOf=n=>global.MD_PAST&&global.MD_PAST[`${YEAR}-${SHORT}-${n}`];
  const usable=(p,q)=>typeof mdSourceQuestionUsable!=='function'||mdSourceQuestionUsable(p,q);
  const color=()=>(group&&group.color)||'#0369A1';

  function placeLabel(q){
    const c=chapterOf(q&&q['회차']);
    return c?`교재 ${c.label}`:`교재 ${q&&q['회차']}장`;
  }
  global.mdSsmPlaceLabel=placeLabel;

  // v5.75: 선택과목(항해·기관·산업안전관리 중 1). 항해를 고르면 산업안전관리는 접고,
  // 항해는 3급 항해사 기출의 '항해' 과목으로 공부한다. 이 기기에만 저장.
  const ELECTIVE_KEY='md-ssm-elective-v575';
  const ELECTIVES=['항해','산업안전관리'];
  function elective(){
    try{const v=localStorage.getItem(ELECTIVE_KEY);if(ELECTIVES.includes(v))return v}catch(error){}
    return '항해';
  }
  function setElective(value){
    if(!ELECTIVES.includes(value))return;
    try{localStorage.setItem(ELECTIVE_KEY,value)}catch(error){}
    renderHome();
  }
  async function openNavigation(){
    if(typeof renderPastHome!=='function'){showToast('3급 항해사 기출을 열 수 없습니다.');return}
    await renderPastHome('navi3');
    const checks=[...document.querySelectorAll('.past-allyears-subj-check')];
    if(checks.some(c=>c.value==='항해'))checks.forEach(c=>{c.checked=c.value==='항해'});
  }
  global.mdSsmSetElective=setElective;
  global.mdSsmOpenNavigation=openNavigation;

  // ── 3급 필기 첫 화면: 모의시험 + 과목별 장 목록 ──
  function renderHome(){
    currentMode='past-menu';pastReturnView=null;
    pastSubjectId=ID;pastBaseShort=SHORT;pastYearPickVariant='all';
    const gColor=color(),list=chapters();
    const exams=list.map(c=>examOf(c.n)).filter(Boolean);
    const bySubject=new Map();
    exams.forEach(p=>p.questions.forEach(q=>{if(usable(p,q))bySubject.set(q['과목'],(bySubject.get(q['과목'])||0)+1)}));
    const subjects=SUBJECT_NAMES.filter(name=>bySubject.has(name));
    const pick=elective();
    const mockSubjects=subjects.filter(name=>name!=='산업안전관리'||pick==='산업안전관리');
    const electiveBtn=name=>`<button type="button" class="btn ${pick===name?'btn-accent':'btn-outline'}" style="flex:1;margin:0;padding:10px;font-size:14px;font-weight:800;border-color:${gColor};${pick===name?`background:${gColor}`:`color:${gColor}`}" onclick="mdSsmSetElective('${name}')">${name}</button>`;
    const total=[...bySubject.values()].reduce((a,b)=>a+b,0);
    // v5.76: 장 하나 = 버튼 하나. 누르면 개념 학습(읽기 → 가리고 떠올리기 → 바로 문제)으로 들어간다.
    const concept=global.__mdSsmConcept;
    const chapterRows=subject=>list.filter(c=>c.subject===subject).map(c=>{
      const p=examOf(c.n),count=p?p.questions.length:0;
      const cards=(c.core||[]).length+(c.more||[]).length;
      const done=concept?concept.learnedCount(c):0;
      return `<button class="btn btn-outline" style="width:100%;margin:0;text-align:left;padding:12px 14px;border-color:${gColor};color:var(--text);font-size:14px;font-weight:700" onclick="${concept?`mdSsmConceptChapter(${c.n})`:`mdSsmStartChapter(${c.n},'study')`}">
          <span style="color:${gColor};font-weight:900">${esc(c.label)}</span> ${esc(c.title)}
          <span style="display:block;margin-top:3px;color:var(--textDim);font-weight:600;font-size:12px">카드 ${cards}장 · 문제 ${count}개${done?` · 익힌 카드 ${done}/${cards}`:''}</span>
        </button>`;
    }).join('');
    app.innerHTML=`
      <div style="padding-top:24px;margin-bottom:20px">
        <button type="button" class="text-nav" onclick="renderSubjectSelect()">${icon('arrowLeft',14)} 과목 선택으로</button>
        <h1 style="font-size:22px;font-weight:800;margin:0 0 4px 0;color:${gColor}">선박안전관리사 3급 <span style="font-size:14px;font-weight:600;color:var(--textDim)">· 필기</span></h1>
        <p style="font-size:13px;color:var(--textDim)">${list.length}개 장 · 총 ${total}문제 · 공식 교재 내용을 바탕으로 새로 만든 문제</p>
      </div>
      ${concept?concept.homeCard():''}
      ${typeof renderPastResumeCard==='function'?renderPastResumeCard(ID):''}
      <div class="card" style="border-left:3px solid ${gColor}">
        <div style="font-size:14px;font-weight:800;margin-bottom:4px">과목 선택 학습 · 모의시험</div>
        <div style="font-size:11px;color:var(--textDim);margin-bottom:12px">실제 시험처럼 과목당 ${PAST_MOCK_PER_SUBJECT}문항 무작위 · 4지 택일 · 과목별 40점 이상, 평균 60점 이상 합격${pick==='항해'?'<br>선택과목 항해 문제는 위 오늘의 개념 학습에 함께 나옵니다':''}</div>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px">
          ${mockSubjects.map(name=>`<label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid #E5E7EB;border-radius:8px;cursor:pointer;background:#fff">
            <input type="checkbox" class="past-allyears-subj-check" value="${esc(name)}" checked style="width:18px;height:18px;accent-color:${gColor}">
            <span style="flex:1;font-size:14px;font-weight:600">${esc(name)}</span>
            <span style="font-size:12px;color:var(--textDim)">${bySubject.get(name)}문</span></label>`).join('')}
        </div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <button class="btn btn-accent" style="width:100%;border-color:${gColor};background:${gColor};padding:14px;font-size:15px;font-weight:800" onclick="startPastAllYearsSession('mock')">선택한 과목 모의시험 (과목당 ${PAST_MOCK_PER_SUBJECT}문)</button>
          <button class="btn btn-outline" style="width:100%;border-color:${gColor};color:${gColor};padding:14px;font-size:15px;font-weight:800" onclick="startPastAllYearsSession('study')">선택한 과목 전체 학습</button>
        </div>
      </div>
      <div class="card" style="border-left:3px solid ${gColor}">
        <div style="font-size:14px;font-weight:800;margin-bottom:4px">선택과목</div>
        <div style="font-size:11px;color:var(--textDim);margin-bottom:10px">항해·기관·산업안전관리 중 하나 · 3급 이상 항해사·기관사 면허가 있으면 면제</div>
        <div style="display:flex;gap:8px;margin-bottom:${pick==='항해'?'10px':'0'}">${ELECTIVES.map(electiveBtn).join('')}</div>
        ${pick==='항해'?`<div style="font-size:12px;color:var(--textDim);margin-bottom:8px">항해 문제(3급 항해사 기출)는 오늘의 개념 학습에 하루 10문제씩, 틀린 것은 복습으로 함께 나옵니다. 항해만 몰아서 풀려면:</div><button class="btn btn-outline" style="width:100%;margin:0;border-color:${gColor};color:${gColor};padding:12px;font-size:14px;font-weight:800" onclick="mdSsmOpenNavigation()">3급 항해사 기출 '항해' 과목 열기</button>`:''}
      </div>
      ${subjects.filter(name=>name!=='산업안전관리'||pick==='산업안전관리').map(name=>`<div class="card">
        <div style="font-size:14px;font-weight:800;margin-bottom:10px">${esc(name)} <span style="font-size:12px;font-weight:600;color:var(--textDim)">· 장별 학습</span></div>
        <div style="display:flex;flex-direction:column;gap:8px">${chapterRows(name)}</div>
      </div>`).join('')}
      ${pick==='항해'&&subjects.includes('산업안전관리')?`<details class="card" style="background:#F8FAFC">
        <summary style="font-size:13px;font-weight:700;color:#64748B;cursor:pointer">산업안전관리 (선택과목을 항해로 골라 접어 둠)</summary>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">${chapterRows('산업안전관리')}</div>
      </details>`:''}
      <p style="font-size:11px;color:var(--textMuted);margin:4px 2px 24px">해설의 쪽수는 해양수산부 선박안전관리사 교재 기준입니다. 교재 발간 뒤 바뀐 법령은 현행 법령을 함께 확인하세요.</p>`;
    if(typeof window.scrollTo==='function')window.scrollTo(0,0);
  }

  // v5.74: 핵심 정리 — '꼭 외울 것'과 '한 번 읽어 둘 것'으로 나누고, 수치·핵심어는 형광펜,
  // 어려운 용어는 점선 밑줄(누르거나 마우스를 올리면 풀이).
  const escRe=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  let termPattern=null;
  function termRegex(){
    const terms=(global.MDSsmGlossary&&global.MDSsmGlossary.terms)||[];
    if(!terms.length)return null;
    if(!termPattern||termPattern.size!==terms.length){
      termPattern={size:terms.length,re:new RegExp(terms.map(t=>t[0]).sort((a,b)=>b.length-a.length).map(escRe).join('|'),'g')};
    }
    return termPattern.re;
  }
  function withTerms(text,seen){
    const re=termRegex();if(!re)return esc(text);
    let out='',last=0;
    text.replace(re,(m,offset)=>{
      out+=esc(text.slice(last,offset));
      // A Latin term inside a longer word (STC in STCW, SMC in SMCP) stays plain text.
      const glued=/[A-Za-z]/.test(m[0])&&/[A-Za-z]/.test(text[offset-1]||'')||/[A-Za-z]/.test(m[m.length-1])&&/[A-Za-z]/.test(text[offset+m.length]||'');
      if(glued||seen.has(m))out+=esc(m);
      else{out+=`<span class="mdw" data-mdt="${esc(m)}">${esc(m)}</span>`;seen.add(m);}
      last=offset+m.length;return m;
    });
    return out+esc(text.slice(last));
  }
  const richLine=(text,seen)=>String(text).split('**').map((part,i)=>i%2?`<b class="ssm-hl">${withTerms(part,seen)}</b>`:withTerms(part,seen)).join('');
  function ensureSummaryStyle(){
    if(global.MDEnglishWordPopup&&global.MDEnglishWordPopup.ensureStyle)global.MDEnglishWordPopup.ensureStyle();
    if(document.getElementById('ssm-sum-style'))return;
    const st=document.createElement('style');st.id='ssm-sum-style';
    st.textContent='.ssm-sec{font-size:13px;font-weight:800;letter-spacing:.02em;margin:0 0 4px}'+
      '.ssm-item{display:flex;gap:12px;padding:14px 0;border-top:1px solid #EEF2F7}.ssm-item:first-of-type{border-top:0}'+
      '.ssm-num{flex:none;width:24px;height:24px;border-radius:50%;color:#fff;font-weight:800;font-size:13px;display:flex;align-items:center;justify-content:center;margin-top:1px}'+
      '.ssm-h{font-weight:800;font-size:16px;line-height:1.45;margin-bottom:6px;color:var(--text)}'+
      '.ssm-pg{font-size:11px;font-weight:600;color:var(--textMuted);margin-left:6px;white-space:nowrap}'+
      '.ssm-item{word-break:keep-all;overflow-wrap:anywhere}.ssm-t{list-style:none;margin:0;padding:0}.ssm-t li{position:relative;padding-left:13px;font-size:15px;line-height:1.65;margin:2px 0;color:var(--text)}'+
      '.ssm-t li:before{content:"";position:absolute;left:1px;top:.72em;width:5px;height:5px;border-radius:50%;background:#94A3B8}'+
      '.ssm-hl{font-weight:800;background:linear-gradient(transparent 58%,#FDE68A 58%);padding:0 1px}'+
      '.ssm-more .ssm-h{font-size:15px;font-weight:700}.ssm-more .ssm-t li{font-size:14px;color:#334155}';
    document.head.appendChild(st);
  }
  function itemHtml(item,i,seen,gColor,numbered){
    return `<div class="ssm-item">${numbered?`<div class="ssm-num" style="background:${gColor}">${i+1}</div>`:''}
      <div style="min-width:0;flex:1"><div class="ssm-h">${richLine(item.h,seen)}${item.p?`<span class="ssm-pg">${esc(item.p)}쪽</span>`:''}</div>
      <ul class="ssm-t">${(item.t||[]).map(line=>`<li>${richLine(line,seen)}</li>`).join('')}</ul></div></div>`;
  }

  function renderSummary(n){
    const c=chapterOf(n);if(!c){renderHome();return}
    currentMode='past-menu';
    const gColor=color();
    ensureSummaryStyle();
    const seen=new Set();
    const body=c.core?`
      <div class="card" style="border-top:3px solid ${gColor};padding-bottom:6px">
        <div class="ssm-sec" style="color:${gColor}">꼭 외울 것</div>
        ${c.core.map((item,i)=>itemHtml(item,i,seen,gColor,true)).join('')}
      </div>
      ${(c.more||[]).length?`<div class="card ssm-more" style="background:#F8FAFC;padding-bottom:6px">
        <div class="ssm-sec" style="color:#64748B">한 번 읽어 둘 것</div>
        ${c.more.map((item,i)=>itemHtml(item,i,seen,gColor,false)).join('')}
      </div>`:''}`:`
      <div class="card" style="border-left:3px solid ${gColor}">
        <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:8px;font-size:14px;line-height:1.7">
          ${(c.summary||[]).map(line=>`<li>${withTerms(line,seen)}</li>`).join('')}
        </ul>
      </div>`;
    app.innerHTML=`
      <div style="padding-top:24px;margin-bottom:16px">
        <button type="button" class="text-nav" onclick="mdSsmHome()">${icon('arrowLeft',14)} 3급 필기로</button>
        <div style="font-size:12px;color:var(--textDim);font-weight:700">${esc(c.subject)} · ${esc(c.label)}</div>
        <h1 style="font-size:21px;font-weight:800;margin:2px 0 4px 0;color:${gColor}">${esc(c.title)}</h1>
        <p style="font-size:12px;color:var(--textDim)">핵심 정리 · 교재 ${esc(c.pages)}쪽${seen.size?' · 점선 밑줄 용어는 누르면 풀이가 나옵니다':''}</p>
      </div>
      ${body}
      <button class="btn btn-accent" style="width:100%;border-color:${gColor};background:${gColor};padding:14px;font-size:15px;font-weight:800;margin-bottom:24px" onclick="${global.__mdSsmConcept?`mdSsmConceptChapter(${c.n})`:`mdSsmStartChapter(${c.n},'study')`}">${global.__mdSsmConcept?'이 장 개념 학습':'이 장 문제 풀기'}</button>`;
    if(typeof window.scrollTo==='function')window.scrollTo(0,0);
  }

  async function startChapter(n,mode){
    if(typeof confirmPastProgressReplacement==='function'&&!await confirmPastProgressReplacement())return;
    const p=examOf(n);if(!p){showToast('문제를 불러오지 못했습니다.');return}
    const pool=p.questions.filter(q=>usable(p,q)).map(q=>({...q,_year:p.meta.year,_session:p.meta.session,'회차':p.meta.session,_short:p.meta.gradeShort}));
    if(!pool.length){showToast('이 장에는 아직 문제가 없습니다.');return}
    pastSubjectId=ID;pastBaseShort=SHORT;pastVariant='all';
    pastQueue=mode==='shuffle'?shuffle(pool):pool;
    pastIdx=0;pastAnswers=new Array(pastQueue.length).fill(null);
    pastMode='study';pastStartedAt=Date.now();
    pastAllYears=true;pastYear=null;pastSession=null;
    currentMode='past';
    renderPastCard();
  }

  async function openHome(){
    renderPastLoading('선박안전관리사 3급 문제를 불러오는 중입니다');
    const ok=await loadData();
    if(!ok){
      app.innerHTML=`<div class="card" style="margin-top:24px"><div style="font-weight:800;margin-bottom:8px">문제를 불러오지 못했습니다</div>
        <div style="font-size:13px;color:var(--textDim);margin-bottom:12px">인터넷 연결을 확인한 뒤 다시 시도하세요.</div>
        <button class="btn btn-accent" onclick="mdSsmHome()">다시 시도</button></div>`;
      return;
    }
    if(typeof pastDataSubjectsLoaded!=='undefined')pastDataSubjectsLoaded.add(ID);
    renderHome();
  }

  global.mdSsmHome=openHome;
  global.mdSsmShowSummary=renderSummary;
  global.mdSsmStartChapter=startChapter;

  // 3급은 면접이 없으므로 학습유형 화면 없이 바로 필기 첫 화면으로 갑니다.
  const originalPick=global.pickPrepType;
  if(typeof originalPick==='function')global.pickPrepType=function(subjectId){
    if(subjectId===ID){openHome();return}
    return originalPick.apply(this,arguments);
  };
  // 기출 흐름이 '년도 선택'으로 돌아올 때(그만두기·결과 후)도 3급 첫 화면으로.
  const originalYearPick=global.renderPastYearPick;
  if(typeof originalYearPick==='function')global.renderPastYearPick=function(subjectId,baseShort){
    if(subjectId===ID||baseShort===SHORT){renderHome();return}
    return originalYearPick.apply(this,arguments);
  };
  const originalPastHome=global.renderPastHome;
  if(typeof originalPastHome==='function')global.renderPastHome=function(subjectId){
    if(subjectId===ID){return openHome()}
    return originalPastHome.apply(this,arguments);
  };

  // 문제 카드·오답/북마크 목록의 '2026년 N회' 표시를 '교재 N장'으로 바꿉니다.
  function relabelCard(){
    const q=typeof pastQueue!=='undefined'&&pastQueue[pastIdx];
    if(!q||q._short!==SHORT)return;
    const root=typeof app!=='undefined'&&app?app:document;
    const tags=[...root.querySelectorAll('.tag')];
    const yearTag=tags.find(t=>t.textContent.trim()===`${q._year}년`);
    const sessionTag=tags.find(t=>t.textContent.trim()===`${q['회차']}회`);
    if(yearTag)yearTag.textContent='교재';
    if(sessionTag)sessionTag.textContent=(chapterOf(q['회차'])||{}).label||`${q['회차']}장`;
  }
  const originalCard=global.renderPastCard;
  if(typeof originalCard==='function')global.renderPastCard=function(){
    const result=originalCard.apply(this,arguments);
    try{relabelCard()}catch(error){}
    return result;
  };
  function relabelText(root){
    if(!root)return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
    nodes.forEach(node=>{
      if(!SUBJECT_RE.test(node.nodeValue)){SUBJECT_RE.lastIndex=0;return}
      SUBJECT_RE.lastIndex=0;
      node.nodeValue=node.nodeValue.replace(SUBJECT_RE,(all,n,subject)=>`교재 ${(chapterOf(n)||{}).label||n+'장'} · ${subject}`);
    });
  }
  ['renderPastWrongsList','renderPastMarksList'].forEach(name=>{
    const original=global[name];
    if(typeof original!=='function')return;
    global[name]=function(){
      const result=original.apply(this,arguments);
      try{relabelText(typeof app!=='undefined'&&app?app:document.body)}catch(error){}
      return result;
    };
  });
  global.__mdSsmWritten={ID,SHORT,YEAR,SUBJECT_NAMES,loadData,placeLabel,relabelText,richLine,withTerms,itemHtml,ensureSummaryStyle,esc,color,chapterOf,chapters,examOf,usable,elective,renderHome,renderSummary,startChapter};
})(window);
