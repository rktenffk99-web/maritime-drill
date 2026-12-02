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

  // v5.81: 3급 학습 기록·설정은 'md_'로 시작하는 이름이어야 Drive 동기화와 백업에 들어간다.
  // 예전 이름(md-ssm-…)으로 이 기기에만 남아 있던 기록을 새 이름으로 옮긴다(카드 기록은 합친다).
  const KEY_MOVES=[['md-ssm-cards-v576','md_ssm_cards_v1',true],['md-ssm-elective-v575','md_ssm_elective_v1',false],
    ['md-ssm-daily-v578','md_ssm_daily_v1',false],['md-ssm-tab-v579','md_ssm_tab_v1',false]];
  function mergeCardMaps(base,extra){
    const out=Object.assign({},base);
    Object.entries(extra||{}).forEach(([k,v])=>{
      const cur=out[k];
      if(cur==null){out[k]=v;return}
      if(typeof v==='number'||typeof cur==='number'){out[k]=Math.max(Number(cur)||0,Number(v)||0);return}
      if(!v||typeof v!=='object')return;
      const seenA=Number(cur.seen)||0,seenB=Number(v.seen)||0;
      if(seenB>seenA||(seenB===seenA&&(Number(v.last)||0)>(Number(cur.last)||0)))out[k]=v;
    });
    return out;
  }
  function migrateKeys(){
    KEY_MOVES.forEach(([from,to,merge])=>{
      try{
        const old=localStorage.getItem(from);if(old==null)return;
        const cur=localStorage.getItem(to);
        let next=old;
        if(cur!=null){
          if(!merge){localStorage.removeItem(from);return}
          const a=JSON.parse(cur),b=JSON.parse(old);
          if(!a||typeof a!=='object'||!b||typeof b!=='object')return;
          next=JSON.stringify(mergeCardMaps(a,b));
        }
        if(next!==cur)localStorage.setItem(to,next);
        if(localStorage.getItem(to)===next)localStorage.removeItem(from);
      }catch(error){console.warn('[ssm] 학습 기록 이름을 옮기지 못했습니다',from,error)}
    });
  }
  migrateKeys();

  // v5.75: 선택과목(항해·기관·산업안전관리 중 1). 항해를 고르면 산업안전관리는 접고,
  // 항해는 3급 항해사 기출의 '항해' 과목으로 공부한다.
  const ELECTIVE_KEY='md_ssm_elective_v1';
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

  // ── 3급 필기 화면들 ──
  // v5.78: 첫 화면은 '오늘 할 것'과 시작 버튼만 크게, 장별 학습·모의시험·선택과목은 아래 메뉴로.
  // 모든 화면의 뒤로 가기는 같은 자리(맨 위 왼쪽)에 둔다.
  function leaveSession(){if(document.body)document.body.classList.remove('md-ssm-session')}
  function ensureMenuStyle(){
    if(document.getElementById('ssm-menu-style'))return;
    const st=document.createElement('style');st.id='ssm-menu-style';
    st.textContent='.ssm-menu{padding:6px 0}'+
      '.ssm-row{display:flex;align-items:center;gap:12px;width:100%;min-height:64px;padding:12px 16px;border:0;border-top:1px solid #EEF2F7;background:transparent;font:inherit;text-align:left;color:var(--text);cursor:pointer}'+
      '.ssm-menu>.ssm-row:first-child{border-top:0}.ssm-row:hover{background:#F8FAFC}.ssm-row.static{cursor:default;background:transparent;flex-wrap:wrap}'+
      '.ssm-row .ic{flex:none;display:flex}.ssm-row .tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}'+
      '.ssm-row .tx b{font-size:15px;font-weight:800}.ssm-row .tx small{font-size:12px;color:#64748B;line-height:1.5}.ssm-row .go{flex:none;color:#94A3B8;display:flex}'+
      '.ssm-segs{display:inline-flex;background:#EEF2F7;border-radius:10px;padding:3px}'+
      '.ssm-seg{border:0;background:transparent;font:inherit;font-size:13px;font-weight:800;color:#475569;padding:6px 12px;border-radius:8px;cursor:pointer;min-height:34px}'+
      '.ssm-seg.on{background:#fff;color:#0F172A;box-shadow:0 1px 2px rgba(15,23,42,.18)}'+
      '.ssm-sec-t{font-size:14px;font-weight:800;margin-bottom:10px}'+
      '.ssm-ch-list{display:flex;flex-direction:column;gap:8px}.ssm-ch{display:flex;gap:6px}'+
      '.ssm-ch-main{flex:1;min-width:0;text-align:left;padding:11px 14px;border:1px solid #CBD5E1;border-radius:10px;background:#fff;font:inherit;font-size:14px;font-weight:700;color:var(--text);cursor:pointer;line-height:1.5}'+
      '.ssm-ch-main small{display:block;margin-top:3px;color:#64748B;font-weight:600;font-size:12px}'+
      '.ssm-ch-side{flex:none;width:64px;border:1px solid #CBD5E1;border-radius:10px;background:#F8FAFC;font:inherit;font-size:13px;font-weight:800;color:#334155;cursor:pointer}'+
      // v5.79 장 목록
      '.ssm-next{display:grid;grid-template-columns:1fr auto;grid-template-areas:"k go" "t go" "s go";align-items:center;width:100%;margin:0 0 12px;padding:12px 16px;border:2px solid;border-radius:14px;background:#fff;font:inherit;text-align:left;cursor:pointer;box-shadow:0 1px 3px rgba(15,23,42,.08)}'+
      '.ssm-next .k{grid-area:k;font-size:12px;font-weight:900}.ssm-next .t{grid-area:t;font-size:16px;font-weight:800;color:var(--text);line-height:1.45}.ssm-next .s{grid-area:s;font-size:12px;color:#64748B}.ssm-next .go{grid-area:go;display:flex}'+
      '.ssm-tabs{display:flex;gap:6px;margin:0 0 10px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}.ssm-tabs::-webkit-scrollbar{display:none}'+
      '.ssm-tab{flex:1 0 auto;min-width:76px;display:flex;flex-direction:column;align-items:center;gap:1px;padding:8px 10px;border:1px solid #CBD5E1;border-radius:12px;background:#fff;font:inherit;cursor:pointer;color:#334155}'+
      '.ssm-tab b{font-size:14px;font-weight:800}.ssm-tab small{font-size:11px;color:#64748B;font-weight:700}'+
      '.ssm-tab.on{background:var(--ssm-tc,#0369A1);border-color:var(--ssm-tc,#0369A1);color:#fff}.ssm-tab.on small{color:#E0F2FE}'+
      '.ssm-ch-card{padding:6px 10px}.ssm-ch-card .ssm-ch-list{gap:0}.ssm-ch{display:flex;align-items:stretch;gap:4px;border-top:1px solid #EEF2F7}.ssm-ch:first-child{border-top:0}'+
      '.ssm-ch.hl{animation:ssmhl 1.6s ease-out}@keyframes ssmhl{0%{background:#FEF3C7}100%{background:transparent}}'+
      '.ssm-chr{flex:1;min-width:0;display:flex;gap:10px;align-items:flex-start;padding:11px 4px;border:0;background:transparent;font:inherit;text-align:left;cursor:pointer;color:var(--text)}'+
      '.ssm-chr .lb{flex:none;min-width:58px;font-size:12px;font-weight:900;color:var(--ssm-tc,#0369A1);padding-top:2px;line-height:1.5}'+
      '.ssm-chr .mid{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}.ssm-chr .tt{font-size:15px;font-weight:700;line-height:1.45;word-break:keep-all;overflow-wrap:anywhere}'+
      '.ssm-chr .pg{display:flex;align-items:center;gap:8px;font-size:11px;color:#64748B;font-weight:700}.ssm-chr .bar{flex:0 0 72px;height:5px;border-radius:5px;background:#E2E8F0;overflow:hidden}.ssm-chr .bar i{display:block;height:100%;background:var(--ssm-tc,#0369A1)}'+
      '.ssm-chip-due{font-size:11px;font-weight:900;color:#1D4ED8;background:#DBEAFE;border-radius:999px;padding:1px 8px}'+
      '.ssm-chip-next{font-size:11px;font-weight:900;color:#B45309;background:#FEF3C7;border-radius:999px;padding:1px 8px}.ssm-chip-done{display:inline-flex;align-items:center;gap:3px;font-size:11px;font-weight:900;color:#047857}'+
      '.ssm-chs{flex:none;width:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border:0;background:transparent;color:#475569;font:inherit;font-size:11px;font-weight:800;cursor:pointer;border-radius:10px}.ssm-chs:hover{background:#F1F5F9}'+
      '.ssm-ch-help{font-size:12px;color:#64748B;margin:8px 4px 6px;line-height:1.6;display:flex;align-items:center;gap:3px;flex-wrap:wrap}';
    document.head.appendChild(st);
  }
  function pageHead(back,backLabel,title,sub){
    return `<div style="padding-top:24px;margin-bottom:16px">
      <button type="button" class="text-nav" onclick="${back}">${icon('arrowLeft',14)} ${backLabel}</button>
      <h1 style="font-size:22px;font-weight:800;margin:0 0 4px 0;color:${color()}">${title}</h1>
      ${sub?`<p style="font-size:13px;color:var(--textDim);line-height:1.6">${sub}</p>`:''}
    </div>`;
  }
  const FOOTNOTE='<p style="font-size:11px;color:var(--textMuted);margin:4px 2px 24px">해설의 쪽수는 해양수산부 선박안전관리사 교재 기준입니다. 교재 발간 뒤 바뀐 법령은 현행 법령을 함께 확인하세요.</p>';
  const activeList=()=>chapters().filter(c=>elective()==='산업안전관리'||c.subject!=='산업안전관리');
  function renderHome(){
    leaveSession();ensureMenuStyle();
    currentMode='past-menu';pastReturnView=null;
    pastSubjectId=ID;pastBaseShort=SHORT;pastYearPickVariant='all';
    const gColor=color(),pick=elective(),concept=global.__mdSsmConcept;
    const row=(iconName,title,sub,action)=>`<button type="button" class="ssm-row" onclick="${action}"><span class="ic" style="color:${gColor}">${icon(iconName,20)}</span><span class="tx"><b>${title}</b><small>${sub}</small></span><span class="go">${icon('chevronRight',18)}</span></button>`;
    const seg=name=>`<button type="button" class="ssm-seg${pick===name?' on':''}" aria-pressed="${pick===name}" onclick="mdSsmSetElective('${name}')">${name}</button>`;
    app.innerHTML=`
      ${pageHead('renderSubjectSelect()','과목 선택으로',`선박안전관리사 3급 <span style="font-size:14px;font-weight:600;color:var(--textDim)">· 필기</span>`,'')}
      ${concept?concept.homeCard():''}
      <div class="card ssm-menu">
        ${row('book','장별 학습 · 핵심 정리',(()=>{const nx=concept&&concept.nextChapter();return `${activeList().length}개 장${nx?` · 다음: ${esc(nx.label)} ${esc(nx.title)}`:' · 모두 익힘'}`})(),'mdSsmChapters()')}
        ${row('target','모의시험',(()=>{const M=global.__mdSsmMock,last=M&&M.loadHistory()[0];if(!last)return `실제 시험처럼 과목당 ${PAST_MOCK_PER_SUBJECT}문항 · 결과로 약한 장 찾기`;const j=M.judge(last.subjects);return `지난 모의 ${last.score}점 · ${j&&j.pass?'합격선 통과':'합격선 미달'}`})(),'mdSsmMock()')}
        ${pick==='항해'?row('compass','항해 문제만 풀기',"3급 항해사 기출 '항해' 과목만 몰아서",'mdSsmOpenNavigation()'):''}
        <div class="ssm-row static"><span class="ic" style="color:${gColor}">${icon('list',20)}</span><span class="tx"><b>선택과목</b><small>3급 이상 항해사·기관사 면허가 있으면 면제</small></span><span class="ssm-segs" role="group" aria-label="선택과목">${ELECTIVES.map(seg).join('')}</span></div>
      </div>
      ${FOOTNOTE}`;
    if(typeof window.scrollTo==='function')window.scrollTo(0,0);
  }
  // v5.79: 장 목록 — 과목 탭으로 한 과목씩, 장은 한 줄(진행 막대·정리 아이콘), 맨 위에 '이어서'.
  // 장 학습·핵심 정리에서 돌아오면 같은 탭의 그 장 위치로.
  const TAB_KEY='md_ssm_tab_v1';
  const SHORT_NAMES={'선박관계법규':'법규','해사안전관리론':'안전관리','해사안전경영론':'안전경영','선박자원관리론':'자원관리','산업안전관리':'산업안전'};
  function readTab(){try{return localStorage.getItem(TAB_KEY)||''}catch(error){return ''}}
  function saveTab(name){try{localStorage.setItem(TAB_KEY,name)}catch(error){}}
  const cardCount=c=>(c.core||[]).length+(c.more||[]).length;
  function chapterRow(c,next){
    const concept=global.__mdSsmConcept;
    // v5.81: 막대는 배운 카드, '익힘'은 모든 카드를 다음 날 이후에도 떠올렸을 때, '복습 n'은 오늘 복습할 카드.
    const cards=cardCount(c),done=concept?concept.studiedCount(c):0,learned=concept?concept.learnedCount(c):0,due=concept?concept.dueCountOf(c):0;
    const pct=cards?Math.round(done/cards*100):0;
    const go=concept&&c.core?`mdSsmConceptChapter(${c.n})`:`mdSsmStartChapter(${c.n},'study')`;
    const state=[due?`<span class="ssm-chip-due">복습 ${due}</span>`:'',cards&&learned===cards?`<span class="ssm-chip-done">${icon('checkCircle',14)} 익힘</span>`:'',next&&next.n===c.n?'<span class="ssm-chip-next">다음</span>':''].join('');
    return `<div class="ssm-ch" data-ch="${c.n}">
        <button type="button" class="ssm-chr" onclick="${go}" aria-label="${esc(c.label)} ${esc(c.title)} 학습">
          <span class="lb">${esc(c.label)}</span>
          <span class="mid"><span class="tt">${esc(c.title)}</span>
            <span class="pg"><span class="bar"><i style="width:${pct}%"></i></span><span class="nm">${done}/${cards}</span>${state}</span></span>
        </button>
        <button type="button" class="ssm-chs" onclick="mdSsmShowSummary(${c.n})" aria-label="${esc(c.label)} 핵심 정리" title="핵심 정리">${icon('book',18)}<span>정리</span></button>
      </div>`;
  }
  function renderChapters(focus){
    leaveSession();ensureMenuStyle();
    currentMode='ssm-menu';
    app.style.setProperty('--ssm-tc',color());
    const gColor=color(),pick=elective(),list=chapters(),concept=global.__mdSsmConcept;
    const subjects=SUBJECT_NAMES.filter(name=>list.some(c=>c.subject===name)&&(name!=='산업안전관리'||pick==='산업안전관리'));
    const next=concept?concept.nextChapter():null,saved=concept&&concept.savedSession?concept.savedSession():null;
    const focused=focus?chapterOf(focus):null;
    let tab=(focused&&focused.subject)||readTab()||(next&&next.subject)||subjects[0];
    if(!subjects.includes(tab))tab=(next&&subjects.includes(next.subject))?next.subject:subjects[0];
    saveTab(tab);
    const tabs=subjects.map(name=>{
      const cs=list.filter(c=>c.subject===name),all=cs.reduce((t,c)=>t+cardCount(c),0);
      const done=concept?cs.reduce((t,c)=>t+concept.studiedCount(c),0):0;
      return `<button type="button" role="tab" class="ssm-tab${name===tab?' on':''}" aria-selected="${name===tab}" onclick="mdSsmChapterTab('${name}')"><b>${SHORT_NAMES[name]||esc(name)}</b><small>${cs.length}장 · ${all?Math.round(done/all*100):0}%</small></button>`;
    }).join('');
    app.innerHTML=`
      ${pageHead('mdSsmMenu()','3급 필기로','장별 학습 · 핵심 정리','')}
      ${saved?`<button type="button" class="ssm-next" style="border-color:${gColor}" onclick="mdSsmConceptResume()">
        <span class="k" style="color:${gColor}">하던 학습 이어서 하기</span><span class="t">${esc((saved.after&&saved.after.title)||'개념 학습')}</span><span class="s">남은 ${saved.steps.length-saved.idx}단계</span><span class="go" style="color:${gColor}">${icon('chevronRight',20)}</span></button>`:
      next?`<button type="button" class="ssm-next" style="border-color:${gColor}" onclick="mdSsmConceptChapter(${next.n})">
        <span class="k" style="color:${gColor}">이어서 학습</span><span class="t">${esc(next.label)} ${esc(next.title)}</span><span class="s">${esc(next.subject)}</span><span class="go" style="color:${gColor}">${icon('chevronRight',20)}</span></button>`:''}
      <div class="ssm-tabs" role="tablist" aria-label="과목">${tabs}</div>
      <div class="card ssm-ch-card"><div class="ssm-ch-list">${list.filter(c=>c.subject===tab).map(c=>chapterRow(c,next)).join('')}</div>
        <p class="ssm-ch-help">장을 누르면 카드 읽기 → 확인 문제 → 떠올리기, ${icon('book',13)} 정리는 그 장의 한눈 요약입니다.</p></div>
      ${FOOTNOTE}`;
    const row=focused&&app.querySelector(`[data-ch="${focused.n}"]`);
    if(row&&typeof row.scrollIntoView==='function'){row.scrollIntoView({block:'center'});row.classList.add('hl')}
    else if(typeof window.scrollTo==='function')window.scrollTo(0,0);
  }
  global.mdSsmChapterTab=name=>{saveTab(name);renderChapters()};
  function renderMock(){
    leaveSession();ensureMenuStyle();
    currentMode='ssm-menu';pastReturnView=null;
    pastSubjectId=ID;pastBaseShort=SHORT;pastYearPickVariant='all';
    const gColor=color(),pick=elective();
    const bySubject=new Map();
    chapters().map(c=>examOf(c.n)).filter(Boolean).forEach(p=>p.questions.forEach(q=>{if(usable(p,q))bySubject.set(q['과목'],(bySubject.get(q['과목'])||0)+1)}));
    const mockSubjects=SUBJECT_NAMES.filter(name=>bySubject.has(name)&&(name!=='산업안전관리'||pick==='산업안전관리'));
    app.innerHTML=`
      ${pageHead('mdSsmMenu()','3급 필기로','모의시험','실제 시험처럼 과목당 '+PAST_MOCK_PER_SUBJECT+'문항 무작위 · 4지 택일 · 과목별 40점 이상, 평균 60점 이상 합격')}
      <div class="card" style="border-top:3px solid ${gColor}">
        <div class="ssm-sec-t">과목 고르기</div>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px">
          ${mockSubjects.map(name=>`<label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid #E5E7EB;border-radius:8px;cursor:pointer;background:#fff">
            <input type="checkbox" class="past-allyears-subj-check" value="${esc(name)}" checked style="width:18px;height:18px;accent-color:${gColor}">
            <span style="flex:1;font-size:14px;font-weight:600">${esc(name)}</span>
            <span style="font-size:12px;color:var(--textDim)">${bySubject.get(name)}문</span></label>`).join('')}
        </div>
        ${pick==='항해'?'<div style="font-size:12px;color:var(--textDim);margin:-4px 0 12px">선택과목 항해는 3급 항해사 기출로 공부합니다(첫 화면 메뉴의 \'항해 문제만 풀기\').</div>':''}
        <div style="display:flex;flex-direction:column;gap:8px">
          <button type="button" class="btn btn-accent" style="width:100%;margin:0;border-color:${gColor};background:${gColor};padding:14px;font-size:15px;font-weight:800" onclick="${global.mdSsmStartMock?'mdSsmStartMock()':"startPastAllYearsSession('mock')"}">모의시험 시작 (과목당 ${PAST_MOCK_PER_SUBJECT}문)</button>
          <button type="button" class="btn btn-outline" style="width:100%;margin:0;border-color:#94A3B8;color:#334155;padding:13px;font-size:14px;font-weight:800" onclick="startPastAllYearsSession('study')">고른 과목 문제 전체 풀기</button>
        </div>
      </div>
      ${mockRecordHtml()}
      ${FOOTNOTE}`;
    if(typeof window.scrollTo==='function')window.scrollTo(0,0);
  }
  // v5.82: 모의시험 화면 — 최근 모의 점수와, 다음 모의에 조금 더 섞을 약한 장.
  function mockRecordHtml(){
    const M=global.__mdSsmMock;if(!M)return '';
    const hist=M.loadHistory().slice(0,5),weak=[...M.chapterWeakness().entries()].filter(([,v])=>v>=0.3).sort((a,b)=>b[1]-a[1]).slice(0,4);
    const date=at=>{const d=new Date(at);return Number.isFinite(d.getTime())?`${d.getMonth()+1}/${d.getDate()}`:''};
    const rows=hist.map(r=>{const j=M.judge(r.subjects);return `<div style="display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-top:1px solid #EEF2F7;font-size:13px"><span>${date(r.at)} · ${Object.keys(r.subjects||{}).length}과목</span><span><b>${r.score}점</b> <span style="font-size:11px;font-weight:800;color:${j&&j.pass?'#047857':'#B91C1C'}">${j&&j.pass?'합격선 통과':'합격선 미달'}</span></span></div>`}).join('');
    const weakHtml=weak.map(([n])=>{const c=chapterOf(n);return c?`<li>${esc(c.label)} ${esc(c.title)}</li>`:''}).join('');
    if(!rows&&!weakHtml)return '<div class="card" style="font-size:12px;color:#64748B;line-height:1.6">모의를 보면 여기에 점수 기록이 쌓이고, 틀린 문제의 카드는 개념 학습 복습으로 넘어갑니다. 개념 학습에서 헷갈린 장과 모의에서 많이 틀린 장은 다음 모의에 조금 더 섞습니다.</div>';
    return `<div class="card">${rows?`<div class="ssm-sec-t">최근 모의</div>${rows}`:''}
      ${weakHtml?`<div class="ssm-sec-t" style="margin-top:${rows?14:0}px">다음 모의에 조금 더 섞을 약한 장</div><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.8">${weakHtml}</ul>
      <div style="font-size:11px;color:#64748B;margin-top:4px">개념 학습에서 헷갈린 카드와 최근 모의 오답으로 정합니다. 지난 모의에서 맞힌 문제는 덜 냅니다.</div>`:''}</div>`;
  }
  global.mdSsmMenu=()=>renderHome();
  global.mdSsmChapters=focus=>{loadData().then(ok=>{if(ok)renderChapters(focus);else openHome()})};
  global.mdSsmMock=()=>{loadData().then(ok=>{if(ok)renderMock();else openHome()})};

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
    leaveSession();currentMode='ssm-menu';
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
        <button type="button" class="text-nav" onclick="mdSsmChapters(${c.n})">${icon('arrowLeft',14)} 장 목록으로</button>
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
    leaveSession();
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
  global.__mdSsmWritten={ID,SHORT,YEAR,SUBJECT_NAMES,TAB_KEY,ELECTIVE_KEY,migrateKeys,mergeCardMaps,loadData,placeLabel,relabelText,richLine,withTerms,itemHtml,ensureSummaryStyle,esc,color,chapterOf,chapters,examOf,usable,elective,renderHome,renderChapters,renderMock,renderSummary,startChapter};
})(window);
