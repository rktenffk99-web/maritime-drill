// v5.76~5.77: 선박안전관리사 3급 개념 학습 — 한 흐름으로 배우고, 떠올리고, 다르게 다시 묻는다.
// · 새 카드: 읽기 → 형광펜 부분을 빈칸으로 떠올리기 → 그 카드를 묻는 문제(보기를 가리고 먼저 답 떠올리기).
// · 문장형 보기나 '옳지 않은/아닌 것' 문제는 네 보기를 모두 O/X로 판정한다.
// · 복습 카드: 같은 문제를 다시 내지 않고, 카드 숫자를 바꾼 변형 O·X로 묻는다(숫자가 없으면 아직 안 푼 문제, 보기 순서 섞음).
// · 헷갈리는 숫자: 여러 장에서 같은 단위 기준을 모아 '이건 몇이었지?'를 섞어 묻는다.
// · 선택과목이 항해면 3급 항해사 기출 '항해' 문제를 같은 흐름에 섞는다.
// 새로 배운 것·틀린 것은 다음 날, 맞힐 때마다 3·7·21·60일 뒤에 다시 나온다(간격 반복). 기록은 이 기기에만,
// 틀린 문제는 기존 오답 노트에도 넣는다.
(function(global){
  'use strict';
  const W=()=>global.__mdSsmWritten;
  const KEY='md-ssm-cards-v576';
  const INTERVALS=[1,3,7,21,60];
  const REVIEW_LIMIT=30,NUM_PER_DAY=10,NAV_NEW=10,NAV_DUE_LIMIT=20;
  const DAY=86400000;
  const today=()=>Math.floor((Date.now()-new Date().getTimezoneOffset()*60000)/DAY);
  const shuffle=list=>{const a=list.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
  // '아닌/틀린 것'을 묻는 문제: 답은 틀린(해당하지 않는) 하나다. '제외되는 것은?', '할 수 없는 것은?'은
  // 조건에 맞는 하나를 고르는 문제라 여기에 넣지 않는다.
  const NEG_RE=/(옳지\s*않|아닌 것|틀린 것|거리가 먼|해당하지 않|맞지 않|적절하지 않|포함되지 않|부적절)/;

  // ── 기록(카드·숫자·항해·본 문제) ──
  function load(){try{const v=JSON.parse(localStorage.getItem(KEY)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch(error){return {}}}
  function save(map){try{localStorage.setItem(KEY,JSON.stringify(map))}catch(error){}}
  const cardKey=(n,part,i)=>`${n}:${part}:${i}`;
  const factKey=f=>`f:${f.n}:${f.part}:${f.i}:${f.k}:${f.j}`;
  const navKey=q=>`nav:${typeof pqid==='function'?pqid(q):[q._year,q._short,q['회차'],q['과목'],q['번호']].join('|')}`;
  function gradeKey(k,ok){
    const map=load(),old=map[k]||{box:-1,due:0,seen:0};
    const box=ok?Math.min(old.box+1,INTERVALS.length-1):0;
    map[k]={box,due:today()+(ok?INTERVALS[box]:1),seen:(old.seen||0)+1,last:today()};
    save(map);
  }
  function markSeen(n,num){const map=load();map[`qs:${n}:${num}`]=today();save(map)}
  function itemsOf(c){
    return [...(c.core||[]).map((item,i)=>({n:c.n,part:'core',i,item})),...(c.more||[]).map((item,i)=>({n:c.n,part:'more',i,item}))];
  }
  const factsOf=c=>(c.facts||[]).map(f=>({...f,n:c.n}));
  function learnedCount(c){const map=load();return itemsOf(c).filter(r=>(map[cardKey(r.n,r.part,r.i)]||{}).box>=1).length}
  function activeChapters(){
    const w=W(),skip=w.elective()==='항해'?'산업안전관리':null;
    return w.chapters().filter(c=>c.subject!==skip&&c.core);
  }
  function dueRefs(){
    const map=load(),t=today(),out=[];
    activeChapters().forEach(c=>itemsOf(c).forEach(r=>{const s=map[cardKey(r.n,r.part,r.i)];if(s&&s.due<=t)out.push(r)}));
    return out;
  }
  function nextChapter(){
    const map=load();
    return activeChapters().find(c=>itemsOf(c).some(r=>!map[cardKey(r.n,r.part,r.i)]))||null;
  }
  // 숫자 사실: 이미 배운(한 번이라도 본) 카드의 것만. 기한이 된 것 먼저, 그다음 새것.
  function dailyFacts(){
    const map=load(),t=today(),due=[],fresh=[];
    activeChapters().forEach(c=>factsOf(c).forEach(f=>{
      if(!map[cardKey(f.n,f.part,f.i)])return;
      const s=map[factKey(f)];
      if(!s)fresh.push(f);else if(s.due<=t)due.push(f);
    }));
    return [...shuffle(due),...shuffle(fresh)].slice(0,NUM_PER_DAY);
  }
  const navDueCount=()=>{const map=load(),t=today();return Object.keys(map).filter(k=>k.startsWith('nav:')&&map[k].due<=t).length};

  // ── 숫자 바꾸기(변형 O·X, 헷갈리는 숫자) ──
  const numValue=s=>parseFloat(String(s).replace(/,/g,''));
  function fmtNum(v,like){
    const r=Math.round(v*10)/10;
    const txt=Number.isInteger(r)?String(r):r.toFixed(1);
    return /,/.test(like)&&r>=1000?Number(r).toLocaleString('en-US'):txt;
  }
  function unitPool(unit){
    const pool=[];
    W().chapters().forEach(c=>(c.facts||[]).forEach(f=>{if(f.unit===unit)pool.push({num:f.num,n:c.n})}));
    return pool;
  }
  function altNums(fact,count){
    const v=numValue(fact.num),seen=new Set([v]),out=[];
    const pool=shuffle(unitPool(fact.unit)).sort((a,b)=>(a.n===fact.n)-(b.n===fact.n));
    pool.forEach(p=>{const x=numValue(p.num);if(out.length<count&&!seen.has(x)){seen.add(x);out.push(p.num)}});
    const synth=fact.unit==='연도'?[v+10,v-10,v+4,v-4,v+20]:[v*2,v/2,v*3,v+1,v-1,v*10,v+2];
    shuffle(synth).forEach(x=>{if(out.length<count&&x>0&&!seen.has(x)){seen.add(x);out.push(fmtNum(x,fact.num))}});
    return out.slice(0,count);
  }
  const swapNum=(fact,num)=>fact.ans.replace(fact.num,num);
  function lineWith(fact,replacement){
    const c=W().chapterOf(fact.n),item=(c[fact.part]||[])[fact.i],segs=String(item.t[fact.k]).split('**');
    segs[fact.j]=replacement;return {item,segs};
  }

  // ── 세션 ──
  let S=null;
  function ssmQuestion(n,num){
    const w=W(),p=w.examOf(n);if(!p)return null;
    const q=p.questions.find(x=>Number(x['번호'])===Number(num));
    if(!q||!w.usable(p,q))return null;
    return {...q,_year:p.meta.year,_short:p.meta.gradeShort,_session:n,'회차':n};
  }
  const qOfStep=st=>st.type==='nav'?st.q:ssmQuestion(st.n,st.num);
  // 복습 카드: 숫자가 있으면 숫자를 바꾼 O·X, 없으면 아직 안 푼(또는 가장 오래전에 푼) 문제를 보기 섞어서.
  function reviewFollowUp(ref){
    const c=W().chapterOf(ref.n);
    const facts=factsOf(c).filter(f=>f.part===ref.part&&f.i===ref.i);
    if(facts.length){
      const fact=facts[Math.floor(Math.random()*facts.length)];
      const truth=Math.random()<0.5,alt=truth?null:altNums(fact,1)[0];
      if(truth||alt)return [{type:'ox',ref,fact,truth,shown:truth?fact.ans:swapNum(fact,alt)}];
    }
    const nums=(ref.item.q||[]).slice();if(!nums.length)return [];
    const map=load();
    nums.sort((a,b)=>(map[`qs:${ref.n}:${a}`]??-1)-(map[`qs:${ref.n}:${b}`]??-1)||Math.random()-0.5);
    return [{type:'q',ref,n:ref.n,num:nums[0],shuffled:true}];
  }
  function cardGroup(ref,mode){
    const head={type:'card',ref,mode};
    if(mode==='review')return [head,...reviewFollowUp(ref)];
    return [head,...(ref.item.q||[]).map(num=>({type:'q',ref,n:ref.n,num}))];
  }
  function numStep(fact){
    const alts=altNums(fact,3);if(alts.length<3)return null;
    const choices=shuffle([fact.ans,...alts.map(a=>swapNum(fact,a))]);
    return {type:'num',fact,choices,answer:choices.indexOf(fact.ans)};
  }
  async function loadNavigation(){
    if(W().elective()!=='항해'||typeof ensurePastDataForSubject!=='function')return [];
    try{await ensurePastDataForSubject('navi3')}catch(error){showToast('항해 문제를 불러오지 못해 이번에는 빼고 진행합니다.');return []}
    const seen=new Set(),out=[];
    getPastExamsForSubject('navi3').sort((a,b)=>(a.meta.gradeShort==='navi3'?0:1)-(b.meta.gradeShort==='navi3'?0:1)).forEach(p=>p.questions.forEach(q=>{
      if(q['과목']!=='항해'||(typeof mdSourceQuestionUsable==='function'&&!mdSourceQuestionUsable(p,q)))return;
      const sig=String(q['문제']).replace(/\s+/g,'');if(seen.has(sig))return;seen.add(sig);
      out.push({...q,_year:p.meta.year,_short:p.meta.gradeShort,_session:p.meta.session,'회차':p.meta.session});
    }));
    return out;
  }
  async function navigationSteps(){
    const all=await loadNavigation();if(!all.length)return {due:[],fresh:[]};
    const map=load(),t=today();
    const due=shuffle(all.filter(q=>{const s=map[navKey(q)];return s&&s.due<=t})).slice(0,NAV_DUE_LIMIT);
    const fresh=shuffle(all.filter(q=>!map[navKey(q)])).slice(0,NAV_NEW);
    const years=[...new Set([...due,...fresh].map(q=>q._year))];
    if(years.length&&typeof ensurePastExplainForYears==='function'){try{await ensurePastExplainForYears(years)}catch(error){}}
    return {due:due.map(q=>({type:'nav',q,shuffled:true})),fresh:fresh.map(q=>({type:'nav',q}))};
  }
  function begin(steps,title,after){
    steps=steps.filter(s=>!(s.type==='q'||s.type==='nav')||qOfStep(s));
    S={steps,idx:0,phase:'read',title,after,cards:{},answers:{},revealed:new Set(),open:false,marks:[]};
    if(!steps.length){showToast('학습할 내용이 없습니다.');W().renderHome();return}
    S.phase=phaseFor(steps[0]);
    render();
  }
  const phaseFor=st=>st&&st.type==='card'&&st.mode==='review'?'recall':'read';
  async function chapterSession(n,onlyRefs){
    const w=W();if(!await w.loadData()){showToast('데이터를 불러오지 못했습니다.');return}
    const c=w.chapterOf(n);if(!c||!c.core){w.startChapter(n,'study');return}
    const steps=[];(onlyRefs||itemsOf(c)).forEach(r=>steps.push(...cardGroup(r,'new')));
    if(!onlyRefs)(c.rest||[]).forEach(num=>steps.push({type:'q',ref:null,n:c.n,num}));
    begin(steps,`${c.label} ${c.title}`,{kind:'chapter',n});
  }
  async function todaySession(){
    const w=W();if(!await w.loadData()){showToast('데이터를 불러오지 못했습니다.');return}
    if(typeof renderPastLoading==='function')renderPastLoading('오늘의 개념 학습을 준비하는 중입니다');
    const nav=await navigationSteps();
    // 복습 묶음: 복습 카드(+변형 O·X), 헷갈리는 숫자, 항해 복습을 섞는다.
    const groups=[
      ...shuffle(dueRefs()).slice(0,REVIEW_LIMIT).map(r=>cardGroup(r,'review')),
      ...dailyFacts().map(numStep).filter(Boolean).map(s=>[s]),
      ...nav.due.map(s=>[s]),
    ];
    const steps=shuffle(groups).flat();
    // 새 장과 새 항해 문제는 번갈아: 카드 두 장마다 항해 한 문제.
    const next=nextChapter(),fresh=nav.fresh.slice();
    if(next){
      const map=load();
      itemsOf(next).filter(r=>!map[cardKey(r.n,r.part,r.i)]).forEach((r,k)=>{
        steps.push(...cardGroup(r,'new'));
        if(k%2===1&&fresh.length)steps.push(fresh.shift());
      });
      (next.rest||[]).forEach(num=>steps.push({type:'q',ref:null,n:next.n,num}));
    }
    steps.push(...fresh);
    if(!steps.length){showToast('오늘 할 것이 없습니다. 장을 골라 다시 볼 수 있어요.');w.renderHome();return}
    begin(steps,'오늘의 개념 학습',{kind:'today',n:next&&next.n});
  }

  // ── 화면 ──
  function ensureStyle(){
    W().ensureSummaryStyle();
    if(document.getElementById('ssm-concept-style'))return;
    const st=document.createElement('style');st.id='ssm-concept-style';
    st.textContent='.ssm-blank{display:inline-block;min-width:3.2em;padding:0 6px;margin:0 1px;border:0;border-bottom:2px solid #F59E0B;background:#FEF3C7;color:transparent;border-radius:3px;font:inherit;font-weight:800;cursor:pointer;line-height:1.4}'+
      '.ssm-blank.gap{cursor:default;color:transparent}'+
      '.ssm-hide .ssm-t{filter:blur(6px);user-select:none}'+
      '.ssm-tag{display:inline-block;font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;margin-bottom:8px}'+
      '.ssm-choice{display:block;width:100%;text-align:left;padding:12px 14px;margin:0 0 8px;border:2px solid #E5E7EB;border-radius:10px;background:#fff;font-size:15px;line-height:1.6;color:var(--text);cursor:pointer}'+
      '.ssm-choice.ok{background:#D1FAE5;border-color:#10B981;color:#065F46}.ssm-choice.no{background:#FEE2E2;border-color:#DC2626;color:#991B1B}'+
      '.ssm-judge{display:flex;gap:8px;align-items:center;padding:10px 12px;margin:0 0 8px;border:2px solid #E5E7EB;border-radius:10px;background:#fff}'+
      '.ssm-judge .tx{flex:1;font-size:15px;line-height:1.6;min-width:0}.ssm-judge.ok{background:#F0FDF4;border-color:#10B981}.ssm-judge.no{background:#FEF2F2;border-color:#DC2626}'+
      '.ssm-ox{flex:none;width:42px;height:38px;border-radius:8px;border:2px solid #CBD5E1;background:#fff;font-weight:900;font-size:16px;cursor:pointer;color:#475569}'+
      '.ssm-ox.on{border-color:var(--ox);background:var(--ox);color:#fff}'+
      '.ssm-big-ox{flex:1;padding:16px;border-radius:12px;border:2px solid #CBD5E1;background:#fff;font-size:22px;font-weight:900;cursor:pointer}';
    document.head.appendChild(st);
  }
  const step=()=>S&&S.steps[S.idx];
  const cardCount=()=>S.steps.filter(s=>s.type==='card').length;
  const cardIndex=()=>S.steps.slice(0,S.idx+1).filter(s=>s.type==='card').length;
  function header(){
    const w=W(),st=step();
    const n=st.type==='nav'?null:(st.n||(st.ref&&st.ref.n)||(st.fact&&st.fact.n));
    const c=n&&w.chapterOf(n);
    const pct=Math.round(S.idx/S.steps.length*100);
    const where=st.type==='nav'?`항해 · 3급 항해사 기출 ${w.esc(st.q._year)}년 ${w.esc(st.q['회차'])}회`:
      c?`${w.esc(c.subject)}${S.title.includes(c.title)?'':` · ${w.esc(c.label)} ${w.esc(c.title)}`}`:'';
    return `<div style="padding-top:24px;margin-bottom:14px">
      <button type="button" class="text-nav" onclick="mdSsmConceptQuit()">${icon('arrowLeft',14)} 3급 필기로</button>
      <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--textDim);font-weight:700">
        <span>${w.esc(S.title)}</span><span>${S.idx+1} / ${S.steps.length}</span></div>
      <div style="font-size:12px;color:var(--textMuted);margin-top:2px">${where}</div>
      <div style="height:4px;background:#E5E7EB;border-radius:4px;margin-top:8px"><div style="height:4px;width:${pct}%;background:${w.color()};border-radius:4px"></div></div>
    </div>`;
  }
  function clozeLine(text,seen,k){
    const w=W();
    return String(text).split('**').map((part,i)=>{
      if(!(i%2))return w.withTerms(part,seen);
      const id=`${k}-${i}`;
      return S.revealed.has(id)?`<b class="ssm-hl">${w.esc(part)}</b>`:`<button type="button" class="ssm-blank" aria-label="빈칸 보기" onclick="mdSsmConceptReveal('${id}')">${w.esc(part)}</button>`;
    }).join('');
  }
  function tagHtml(part){
    const gColor=W().color();
    return part==='core'?`<span class="ssm-tag" style="background:${gColor};color:#fff">꼭 외울 것</span>`:`<span class="ssm-tag" style="background:#E2E8F0;color:#475569">한 번 읽어 둘 것</span>`;
  }
  function cardHtml(ref,cloze){
    const w=W(),gColor=w.color(),seen=new Set(),item=ref.item;
    const hasBlanks=item.t.some(line=>line.includes('**'));
    const lines=item.t.map((line,k)=>`<li>${cloze&&hasBlanks?clozeLine(line,seen,k):w.richLine(line,seen)}</li>`).join('');
    const hidden=cloze&&!hasBlanks&&!S.revealed.has('all');
    return `<div class="card${hidden?' ssm-hide':''}" style="border-top:3px solid ${gColor}">${tagHtml(ref.part)}
      <div class="ssm-h" style="font-size:18px">${w.richLine(item.h,seen)}${item.p?`<span class="ssm-pg">교재 ${w.esc(item.p)}쪽</span>`:''}</div>
      <ul class="ssm-t">${lines}</ul></div>`;
  }
  function blanksLeft(ref){
    const hasBlanks=ref.item.t.some(line=>line.includes('**'));
    if(!hasBlanks)return S.revealed.has('all')?0:1;
    let left=0;ref.item.t.forEach((line,k)=>String(line).split('**').forEach((part,i)=>{if(i%2&&!S.revealed.has(`${k}-${i}`))left++}));
    return left;
  }
  const bigBtn=(label,onclick,outline)=>{const g=W().color();return `<button class="btn ${outline?'btn-outline':'btn-accent'}" style="width:100%;margin:0 0 8px;padding:14px;font-size:15px;font-weight:800;border-color:${g};${outline?`color:${g}`:`background:${g}`}" onclick="${onclick}">${label}</button>`};
  function render(){
    ensureStyle();
    const st=step();
    if(!st){renderEnd();return}
    let body='';
    if(st.type==='card'&&S.phase==='read'){
      body=`${cardHtml(st.ref,false)}
        <p style="font-size:12px;color:var(--textDim);margin:-4px 2px 12px">읽었으면 가리고 떠올려 보세요. 형광펜 부분이 빈칸이 됩니다.</p>
        ${bigBtn('가리고 떠올리기',"mdSsmConceptPhase('recall')")}`;
    }else if(st.type==='card'){
      const left=blanksLeft(st.ref),g=W().color();
      body=`<p style="font-size:13px;color:var(--textDim);margin:0 2px 8px;font-weight:700">${st.mode==='review'?'복습 — 먼저 떠올린 뒤 빈칸을 눌러 확인하세요':'빈칸에 들어갈 말을 떠올린 뒤 눌러서 확인하세요'}</p>
        ${cardHtml(st.ref,true)}
        ${left?bigBtn(st.ref.item.t.some(l=>l.includes('**'))?'빈칸 모두 보기':'내용 펼치기',"mdSsmConceptReveal('*')",true):
        `<div style="display:flex;gap:8px"><button class="btn btn-outline" style="flex:1;margin:0;padding:14px;font-size:15px;font-weight:800;border-color:#DC2626;color:#DC2626" onclick="mdSsmConceptGrade(false)">헷갈림</button>
        <button class="btn btn-accent" style="flex:1;margin:0;padding:14px;font-size:15px;font-weight:800;border-color:${g};background:${g}" onclick="mdSsmConceptGrade(true)">떠올림</button></div>`}`;
    }else if(st.type==='ox'){
      body=oxHtml(st);
    }else if(st.type==='num'){
      body=numHtml(st);
    }else{
      body=questionHtml(st);
    }
    app.innerHTML=header()+body+'<div style="height:24px"></div>';
    if(typeof window.scrollTo==='function')window.scrollTo(0,0);
  }

  // 문제(3급·항해 공통): 보기를 가리고 먼저 떠올린 뒤 연다. 문장형/부정형은 네 보기 모두 O/X 판정.
  function judgeMode(q){
    const texts=q['선택지'].map(o=>String(typeof pastChoiceText==='function'?pastChoiceText(o):o));
    const avg=texts.reduce((s,t)=>s+t.length,0)/texts.length;
    return NEG_RE.test(q['문제'])||avg>=12;
  }
  const truthOf=(q,i)=>NEG_RE.test(q['문제'])?i!==q['정답']:i===q['정답'];
  function orderOf(st,q){
    if(!st.order)st.order=st.shuffled?shuffle(q['선택지'].map((_,i)=>i)):q['선택지'].map((_,i)=>i);
    return st.order;
  }
  function explainHtml(q){
    if(q._short==='ssm'){
      const e=global.MD_EXPLAIN&&global.MD_EXPLAIN[`${q._year}|${q._short}|${q['회차']}|${q['과목']}|${q['번호']}`];
      return e&&e.html?`<div style="font-size:14px;line-height:1.7">${e.html}</div>`:'';
    }
    return typeof renderExplainBlock==='function'?renderExplainBlock(q,{compact:true}):'';
  }
  function questionHtml(st){
    const w=W(),g=w.color(),q=qOfStep(st);
    const text=s=>global.MDEnglishWordPopup?global.MDEnglishWordPopup.html(q,s):w.esc(s);
    const choiceText=o=>text(typeof pastChoiceText==='function'?pastChoiceText(o):o);
    const a=S.answers[S.idx],order=orderOf(st,q),judge=judgeMode(q),neg=NEG_RE.test(q['문제']);
    const markers=['①','②','③','④'];
    const label=st.type==='nav'?'항해 문제':st.ref?(st.shuffled?'복습 문제 · 보기 순서 섞음':'방금 카드 확인 문제'):'이 장 나머지 문제';
    let choices='';
    if(!S.open&&!a){
      choices=`<div style="padding:14px;border:2px dashed #CBD5E1;border-radius:10px;color:var(--textDim);font-size:13px;margin-bottom:10px;text-align:center">보기를 가렸습니다. 답을 먼저 떠올려 보세요.</div>${bigBtn('떠올렸으면 보기 열기','mdSsmConceptOpen()')}`;
    }else if(judge){
      choices=`<div style="font-size:12px;color:var(--textDim);margin-bottom:8px">${neg?'아닌·틀린 것을 고르는 문제입니다. 보기마다 맞거나 해당하면 O, 틀리거나 해당하지 않으면 X. 답은 X인 하나입니다.':'보기마다 문제에 맞는 답이면 O, 아니면 X. 답은 O인 하나입니다.'}</div>`+
        order.map((i,d)=>{
          const mark=a?a.marks[i]:S.marks[i],truth=truthOf(q,i);
          const cls=a?(mark===truth?' ok':' no'):'';
          const btn=(v,l,color)=>`<button type="button" class="ssm-ox${mark===v?' on':''}" style="--ox:${color}" ${a?'disabled':''} onclick="mdSsmConceptMark(${i},${v})">${l}</button>`;
          return `<div class="ssm-judge${cls}"><div class="tx"><b style="margin-right:6px">${markers[d]}</b>${choiceText(q['선택지'][i])}${a?`<div style="font-size:12px;font-weight:700;margin-top:2px;color:${truth?'#065F46':'#991B1B'}">${truth?'맞는 내용':'틀린 내용'}${i===q['정답']?' · 정답':''}</div>`:''}</div>${btn(true,'O','#10B981')}${btn(false,'X','#DC2626')}</div>`;
        }).join('')+(a?'':bigBtn('판정 확인','mdSsmConceptJudge()'));
    }else{
      choices=order.map((i,d)=>{
        let cls='';if(a){if(i===q['정답'])cls=' ok';else if(i===a.pick)cls=' no'}
        return `<button type="button" class="ssm-choice${cls}" ${a?'disabled':''} onclick="mdSsmConceptAnswer(${i})"><b style="margin-right:8px">${markers[d]}</b>${choiceText(q['선택지'][i])}</button>`;
      }).join('');
    }
    const fig=global.__mdFigureImages&&q._short!=='ssm'?global.__mdFigureImages.html(q):'';
    return `<div class="card" style="border-left:3px solid ${g}">
        <div style="font-size:12px;font-weight:800;color:${g};margin-bottom:6px">${label}</div>
        <div style="font-size:16px;line-height:1.7;margin-bottom:14px;white-space:pre-wrap">${text(q['문제'])}</div>${fig}
        ${choices}
      </div>
      ${a?`<div class="card" style="background:${a.ok?'#F0FDF4':'#FEF2F2'}"><div style="font-weight:800;margin-bottom:6px;color:${a.ok?'#065F46':'#991B1B'}">${a.ok?'정답':'오답 — 오답 노트에 담았습니다'}</div>${explainHtml(q)}</div>
      ${bigBtn('다음','mdSsmConceptNext()')}`:''}`;
  }
  function oxHtml(st){
    const w=W(),g=w.color(),a=S.answers[S.idx],seen=new Set();
    const {item,segs}=lineWith(st.fact,st.shown);
    const line=w.richLine(segs.join('**'),seen);
    const right=a?w.richLine(item.t[st.fact.k],new Set()):'';
    return `<div class="card" style="border-top:3px solid ${g}">${tagHtml(st.ref.part)}<span class="ssm-tag" style="background:#FEF3C7;color:#92400E;margin-left:6px">변형 O·X</span>
        <div class="ssm-h" style="font-size:16px">${w.richLine(item.h,seen)}</div>
        <div style="font-size:16px;line-height:1.7;margin:6px 0 4px">${line}</div>
        <div style="font-size:12px;color:var(--textDim)">이 문장이 맞으면 O, 틀리면 X</div></div>
      ${a?`<div class="card" style="background:${a.ok?'#F0FDF4':'#FEF2F2'}"><div style="font-weight:800;margin-bottom:6px;color:${a.ok?'#065F46':'#991B1B'}">${a.ok?'정답':'오답'} — 이 문장은 ${st.truth?'맞습니다':'틀렸습니다'}</div>
        <div style="font-size:14px;line-height:1.7">카드 원문: ${right}</div></div>${bigBtn('다음','mdSsmConceptNext()')}`:
      `<div style="display:flex;gap:10px"><button class="ssm-big-ox" style="color:#10B981;border-color:#10B981" onclick="mdSsmConceptOx(true)">O</button><button class="ssm-big-ox" style="color:#DC2626;border-color:#DC2626" onclick="mdSsmConceptOx(false)">X</button></div>`}`;
  }
  function numHtml(st){
    const w=W(),g=w.color(),a=S.answers[S.idx],c=w.chapterOf(st.fact.n);
    const {item,segs}=lineWith(st.fact,'\u0000');
    const line=w.richLine(segs.join('**'),new Set()).replace(/<b class="ssm-hl">\u0000<\/b>/,`<span class="ssm-blank gap">${w.esc(st.fact.ans)}</span>`);
    let choices='';
    if(!S.open&&!a)choices=bigBtn('떠올렸으면 보기 열기','mdSsmConceptOpen()');
    else choices=st.choices.map((ch,i)=>{
      let cls='';if(a){if(i===st.answer)cls=' ok';else if(i===a.pick)cls=' no'}
      return `<button type="button" class="ssm-choice${cls}" ${a?'disabled':''} onclick="mdSsmConceptAnswer(${i})">${w.esc(ch)}</button>`;
    }).join('');
    return `<div class="card" style="border-top:3px solid ${g}"><span class="ssm-tag" style="background:#FEF3C7;color:#92400E">헷갈리는 숫자</span>
        <div style="font-size:12px;color:var(--textDim);font-weight:700">${w.esc(c.subject)} · ${w.esc(c.label)} ${w.esc(c.title)}</div>
        <div class="ssm-h" style="font-size:16px;margin-top:4px">${w.richLine(item.h,new Set())}</div>
        <div style="font-size:16px;line-height:1.7;margin:6px 0 2px">${line}</div>
        <div style="font-size:12px;color:var(--textDim)">빈칸에 들어갈 기준은? 비슷한 숫자가 다른 장에도 나옵니다.</div></div>
      ${choices}
      ${a?`<div class="card" style="background:${a.ok?'#F0FDF4':'#FEF2F2'};font-weight:800;color:${a.ok?'#065F46':'#991B1B'}">${a.ok?'정답':'오답'} — ${w.esc(st.fact.ans)}</div>${bigBtn('다음','mdSsmConceptNext()')}`:''}`;
  }

  // ── 동작 ──
  function phase(p){if(!S)return;S.phase=p;render()}
  function reveal(id){
    if(!S)return;const st=step();if(!st||st.type!=='card')return;
    if(id==='*'){st.ref.item.t.forEach((line,k)=>String(line).split('**').forEach((part,i)=>{if(i%2)S.revealed.add(`${k}-${i}`)}));S.revealed.add('all')}
    else S.revealed.add(id);
    render();
  }
  function openChoices(){if(!S)return;S.open=true;render()}
  function mark(i,v){if(!S||S.answers[S.idx])return;S.marks[i]=v;render()}
  function cardResult(ref){const k=cardKey(ref.n,ref.part,ref.i);return S.cards[k]||(S.cards[k]={ref,recall:null,wrong:0})}
  function gradeCard(ok){const st=step();if(!st||st.type!=='card')return;cardResult(st.ref).recall=ok;advance()}
  // 한 문제의 결과를 기록: 카드·숫자·항해의 다음 복습일, 오답 노트, 본 문제.
  function settleAnswer(st,ok,pick){
    S.answers[S.idx]={ok,pick,marks:S.marks.slice()};
    if(st.ref&&!ok)cardResult(st.ref).wrong++;
    if(st.type==='q'||st.type==='nav'){
      const q=qOfStep(st);
      if(st.type==='q')markSeen(st.n,st.num);
      if(st.type==='nav')gradeKey(navKey(q),ok);
      if(!ok&&typeof addPastWrong==='function'){try{addPastWrong(q,pick)}catch(error){}}
    }
    if(st.type==='ox'||st.type==='num')gradeKey(factKey(st.fact),ok);
    render();
  }
  function answer(i){
    if(!S)return;const st=step();if(!st||S.answers[S.idx])return;
    if(st.type==='num'){settleAnswer(st,i===st.answer,i);return}
    const q=qOfStep(st);if(!q)return;
    settleAnswer(st,i===q['정답'],i);
  }
  function judge(){
    if(!S)return;const st=step(),q=st&&qOfStep(st);if(!q||S.answers[S.idx])return;
    if(q['선택지'].some((_,i)=>typeof S.marks[i]!=='boolean')){showToast('네 보기를 모두 O/X로 판정해 주세요.');return}
    const ok=q['선택지'].every((_,i)=>S.marks[i]===truthOf(q,i));
    const neg=NEG_RE.test(q['문제']);
    const odd=q['선택지'].map((_,i)=>i).filter(i=>neg?S.marks[i]===false:S.marks[i]===true);
    settleAnswer(st,ok,odd.length===1?odd[0]:-1);
  }
  function ox(v){if(!S)return;const st=step();if(!st||S.answers[S.idx])return;settleAnswer(st,v===st.truth,v?0:1)}
  function settle(ref){
    if(!ref)return;
    const r=cardResult(ref);if(r.settled)return;
    r.settled=true;gradeKey(cardKey(ref.n,ref.part,ref.i),r.recall===true&&!r.wrong);
  }
  function advance(){
    if(!S)return;
    const cur=step();
    S.idx++;S.revealed=new Set();S.open=false;S.marks=[];
    const nxt=step();
    if(cur&&cur.ref&&(!nxt||nxt.type==='card'||nxt.ref!==cur.ref))settle(cur.ref);
    S.phase=phaseFor(nxt);
    render();
  }
  function renderEnd(){
    const w=W(),gColor=w.color();
    Object.values(S.cards).forEach(r=>settle(r.ref));
    const cards=Object.values(S.cards);
    const shaky=cards.filter(r=>!(r.recall===true&&!r.wrong));
    const answers=Object.entries(S.answers).map(([idx,a])=>({...a,st:S.steps[idx]}));
    const count=type=>answers.filter(a=>a.st.type===type);
    const stat=(name,list)=>list.length?`${name} ${list.filter(a=>a.ok).length}/${list.length}`:'';
    const line=[stat('문제',count('q')),stat('변형 O·X',count('ox')),stat('헷갈리는 숫자',count('num')),stat('항해',count('nav'))].filter(Boolean).join(' · ');
    const next=nextChapter(),after=S.after||{};
    global.__mdSsmConceptLast={shaky:shaky.map(r=>r.ref)};
    app.innerHTML=`
      <div style="padding-top:24px;margin-bottom:16px">
        <button type="button" class="text-nav" onclick="mdSsmConceptQuit()">${icon('arrowLeft',14)} 3급 필기로</button>
        <h1 style="font-size:21px;font-weight:800;margin:2px 0 4px;color:${gColor}">${w.esc(S.title)} 끝</h1>
        <p style="font-size:13px;color:var(--textDim);line-height:1.6">${cards.length?`카드 ${cards.length}장 중 바로 떠올린 카드 ${cards.length-shaky.length}장`:''}${line?`<br>${line} 정답`:''}</p>
      </div>
      ${shaky.length?`<div class="card" style="border-left:3px solid #DC2626">
        <div style="font-size:14px;font-weight:800;margin-bottom:8px">다시 볼 카드 ${shaky.length}장 <span style="font-size:12px;font-weight:600;color:var(--textDim)">· 내일 복습에 다시 나옵니다</span></div>
        <ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.7">${shaky.map(r=>`<li>${w.esc(r.ref.item.h)}</li>`).join('')}</ul>
      </div>`:cards.length?`<div class="card" style="border-left:3px solid #10B981;font-size:14px;font-weight:700">모든 카드를 떠올렸습니다. 복습 일정에 맞춰 다시 나옵니다.</div>`:''}
      <div style="display:flex;flex-direction:column;gap:8px">
        ${shaky.length?`<button class="btn btn-accent" style="width:100%;border-color:${gColor};background:${gColor};padding:14px;font-size:15px;font-weight:800" onclick="mdSsmConceptRetry()">헷갈린 카드만 지금 다시</button>`:''}
        ${next?`<button class="btn btn-outline" style="width:100%;border-color:${gColor};color:${gColor};padding:14px;font-size:15px;font-weight:800" onclick="mdSsmConceptChapter(${next.n})">다음 장: ${w.esc(next.label)} ${w.esc(next.title)}</button>`:''}
        ${after.kind==='chapter'?`<button class="btn btn-outline" style="width:100%;padding:12px;font-size:14px;font-weight:700;border-color:#94A3B8;color:#334155" onclick="mdSsmShowSummary(${after.n})">이 장 정리 한눈에 보기</button>`:''}
        <button class="btn btn-outline" style="width:100%;padding:12px;font-size:14px;font-weight:700;border-color:#94A3B8;color:#334155" onclick="mdSsmConceptQuit()">3급 필기로</button>
      </div><div style="height:24px"></div>`;
    S=null;
    if(typeof window.scrollTo==='function')window.scrollTo(0,0);
  }
  function retry(){
    const last=global.__mdSsmConceptLast;if(!last||!last.shaky.length)return;
    const steps=[];last.shaky.forEach(r=>steps.push(...cardGroup(r,'review')));
    begin(steps,'헷갈린 카드 다시',{kind:'retry'});
  }
  function quit(){
    if(S){Object.values(S.cards).forEach(r=>{if(r.recall!==null)settle(r.ref)});S=null}
    if(global.MDEnglishWordPopup)global.MDEnglishWordPopup.hide();
    W().renderHome();
  }

  // ── 첫 화면 카드 ──
  function homeCard(){
    const w=W(),gColor=w.color(),map=load();
    const due=Math.min(dueRefs().length,REVIEW_LIMIT),facts=dailyFacts().length,next=nextChapter();
    const nav=w.elective()==='항해'?Math.min(navDueCount(),NAV_DUE_LIMIT)+NAV_NEW:0;
    const total=activeChapters().reduce((s,c)=>s+itemsOf(c).length,0);
    const learned=activeChapters().reduce((s,c)=>s+itemsOf(c).filter(r=>(map[cardKey(r.n,r.part,r.i)]||{}).box>=1).length,0);
    const plan=[due?`복습 카드 ${due}장`:'',facts?`헷갈리는 숫자 ${facts}개`:'',next?`새 장 ${w.esc(next.label)} ${w.esc(next.title)}`:'',nav?`항해 ${nav}문제`:''].filter(Boolean);
    return `<div class="card" style="border-left:3px solid ${gColor};background:#F8FBFF">
      <div style="font-size:15px;font-weight:800;margin-bottom:4px">오늘의 개념 학습</div>
      <div style="font-size:12px;color:var(--textDim);margin-bottom:10px;line-height:1.6">새 카드는 읽기 → 가리고 떠올리기 → 보기를 가린 문제. 복습은 같은 문제 대신 숫자를 바꾼 O·X로, 여러 장의 비슷한 숫자는 섞어서 묻습니다.${w.elective()==='항해'?' 선택과목 항해 문제도 함께 나옵니다.':''}<br>익힌 카드 ${learned} / ${total}장</div>
      ${plan.length?`<div style="font-size:13px;font-weight:700;margin-bottom:10px;line-height:1.6">${plan.join(' · ')}</div>`:''}
      <button class="btn btn-accent" style="width:100%;margin:0;border-color:${gColor};background:${gColor};padding:14px;font-size:15px;font-weight:800" onclick="mdSsmConceptToday()" ${plan.length?'':'disabled'}>${plan.length?'시작':'오늘 할 것이 없습니다'}</button>
    </div>`;
  }

  global.__mdSsmConcept={session:()=>S,homeCard,learnedCount,dueRefs,dailyFacts,nextChapter,load,KEY,INTERVALS,today,altNums,judgeMode,truthOf,NEG_RE};
  global.mdSsmConceptChapter=n=>chapterSession(n);
  global.mdSsmConceptToday=todaySession;
  global.mdSsmConceptPhase=phase;
  global.mdSsmConceptReveal=reveal;
  global.mdSsmConceptGrade=gradeCard;
  global.mdSsmConceptOpen=openChoices;
  global.mdSsmConceptMark=mark;
  global.mdSsmConceptJudge=judge;
  global.mdSsmConceptAnswer=answer;
  global.mdSsmConceptOx=ox;
  global.mdSsmConceptNext=advance;
  global.mdSsmConceptRetry=retry;
  global.mdSsmConceptQuit=quit;
})(window);
