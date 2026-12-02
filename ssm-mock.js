// v5.82: 선박안전관리사 3급 모의시험 — 항해사 모의시험에서 쓰던 방식을 3급에 붙이고, 개념 학습과 기록을 주고받는다.
// · 문제 고르기: 과목당 25문. 약한 장은 '약하게만' 더 섞고(최대 1.6배), 지난 모의 두 번에서 맞힌 문제는 덜(0.35배),
//   틀린 문제는 조금 더(1.4배) 낸다. 약한 장 = 개념 학습에서 헷갈린 카드 비율과 최근 모의 3회의 장별 오답률 중 큰 쪽.
// · 채점(제출 트랜잭션 안): 모의 기록(과목·장별 점수, 맞힌/틀린 문제)을 저장하고, 틀린 문제의 카드는 내일 복습으로 당긴다.
// · 결과 화면: 합격 판정(과목마다 40점, 평균 60점), 과목별 점수, 장별 정답률(낮은 순, 바로 학습), 지난 모의와 비교,
//   틀린 문제의 카드 바로 복습.
(function(global){
  'use strict';
  const W=()=>global.__mdSsmWritten,C=()=>global.__mdSsmConcept;
  const HISTORY_KEY='md_ssm_mock_history_v1';
  const KEEP=12,KEEP_IDS=2;
  const perSubject=()=>typeof PAST_MOCK_PER_SUBJECT==='number'?PAST_MOCK_PER_SUBJECT:25;
  const esc=s=>W().esc(s);
  const qid=q=>`${Number(q['회차'])}:${Number(q['번호'])}`;
  const curMode=()=>typeof pastMode!=='undefined'?pastMode:null;
  function loadHistory(){
    try{const v=JSON.parse(localStorage.getItem(HISTORY_KEY)||'[]');return Array.isArray(v)?v.filter(r=>r&&typeof r==='object'):[]}catch(error){return []}
  }
  function isSsmMock(queue,mode){return mode==='mock'&&Array.isArray(queue)&&queue.length>0&&queue.every(q=>q&&q._short==='ssm')}

  // ── 문제 고르기 ──
  function chapterWeakness(){
    const out=new Map(),c=C(),cards=c?c.load():{};
    W().chapters().forEach(ch=>{
      if(!ch.core)return;
      const keys=[...(ch.core||[]).map((x,i)=>`${ch.n}:core:${i}`),...(ch.more||[]).map((x,i)=>`${ch.n}:more:${i}`)];
      const studied=keys.filter(k=>cards[k]);
      if(studied.length)out.set(ch.n,0.8*studied.filter(k=>(Number(cards[k].miss)||0)>0).length/studied.length);
    });
    const agg=new Map();
    loadHistory().slice(0,3).forEach(r=>Object.entries(r.ch||{}).forEach(([n,v])=>{
      if(!Array.isArray(v))return;const a=agg.get(Number(n))||[0,0];a[0]+=Number(v[0])||0;a[1]+=Number(v[1])||0;agg.set(Number(n),a);
    }));
    agg.forEach(([ok,total],n)=>{if(total>=2)out.set(n,Math.max(out.get(n)||0,1-ok/total))});
    return out;
  }
  function lastResults(){
    const m=new Map();
    loadHistory().slice(0,KEEP_IDS).reverse().forEach(r=>{(r.right||[]).forEach(id=>m.set(id,'ok'));(r.wrong||[]).forEach(id=>m.set(id,'wrong'))});
    return m;
  }
  function weightOf(q,weak,last){
    let w=1+0.6*Math.min(1,weak.get(Number(q['회차']))||0);
    const l=last.get(qid(q));
    if(l==='ok')w*=0.35;else if(l==='wrong')w*=1.4;
    return w;
  }
  // 무게를 준 비복원 추출(Efraimidis–Spirakis).
  function weightedPick(list,k,weight){
    return list.map(q=>({q,key:Math.pow(Math.random(),1/Math.max(weight(q),1e-6))})).sort((a,b)=>b.key-a.key).slice(0,k).map(x=>x.q);
  }
  async function startMock(){
    if(typeof confirmPastProgressReplacement==='function'&&!await confirmPastProgressReplacement())return;
    const w=W();
    const picked=[...document.querySelectorAll('.past-allyears-subj-check')].filter(c=>c.checked).map(c=>c.value);
    if(!picked.length){showToast('과목을 1개 이상 선택해주세요.');return}
    if(!await w.loadData()){showToast('데이터를 불러오지 못했습니다.');return}
    const weak=chapterWeakness(),last=lastResults(),bySubj=new Map(),years=new Set();
    getPastExamsByBase(w.SHORT,'all').forEach(p=>p.questions.forEach(q=>{
      if(!picked.includes(q['과목'])||(typeof mdSourceQuestionUsable==='function'&&!mdSourceQuestionUsable(p,q)))return;
      if(!bySubj.has(q['과목']))bySubj.set(q['과목'],[]);
      bySubj.get(q['과목']).push({...q,_year:p.meta.year,_session:p.meta.session,'회차':p.meta.session,_short:p.meta.gradeShort});
      years.add(p.meta.year);
    }));
    // 실제 시험처럼 과목 순서대로, 과목 안에서는 섞어서.
    const pool=w.SUBJECT_NAMES.filter(name=>bySubj.has(name)).flatMap(name=>shuffle(weightedPick(bySubj.get(name),perSubject(),q=>weightOf(q,weak,last))));
    if(!pool.length){showToast('해당 조건의 문제가 없습니다.');return}
    if(typeof renderPastLoading==='function')renderPastLoading('모의시험을 준비하는 중입니다');
    if(typeof ensurePastExplainForYears==='function')await ensurePastExplainForYears([...years]);
    pastSubjectId=w.ID;pastBaseShort=w.SHORT;pastYearPickVariant='all';pastVariant='all';pastReturnView=null;
    pastQueue=pool;pastIdx=0;pastAnswers=new Array(pool.length).fill(null);pastMode='mock';pastStartedAt=Date.now();
    pastAllYears=true;pastYear=null;pastSession=null;currentMode='past';
    renderPastCard();
  }

  // ── 채점: 제출 트랜잭션 안에서 기록 ──
  function store(key,value,label){
    if(typeof safeStorageSet==='function'){if(safeStorageSet(key,value,label)!==true)throw new Error(`${label} 저장 실패`);return}
    localStorage.setItem(key,value);
  }
  function summarize(queue,answers){
    const subjects={},ch={},wrong=[],right=[];let correct=0,answered=0;
    queue.forEach((q,i)=>{
      const a=answers[i],ok=a===q['정답'];
      if(a!==null&&a!==undefined)answered++;if(ok)correct++;
      const s=subjects[q['과목']]||(subjects[q['과목']]={correct:0,total:0});s.total++;if(ok)s.correct++;
      const n=Number(q['회차']),c=ch[n]||(ch[n]=[0,0]);c[1]++;if(ok)c[0]++;
      (ok?right:wrong).push(qid(q));
    });
    Object.values(subjects).forEach(s=>{s.score=Math.round(s.correct/s.total*100)});
    const total=queue.length;
    return {total,correct,answered,score:total?Math.round(correct/total*100):0,subjects,ch,wrong,right,sig:Object.keys(subjects).sort().join('|')};
  }
  function commit(queue,answers,id){
    const hist=loadHistory();
    if(id!=null&&hist.some(r=>String(r.id)===String(id)))return;
    const row={id:String(id!=null?id:Date.now()),at:new Date().toISOString(),...summarize(queue,answers)};
    const c=C();
    if(c&&typeof c.applyMockResult==='function'){
      const applied=c.applyMockResult(queue.map((q,i)=>({n:Number(q['회차']),num:Number(q['번호']),ok:answers[i]===q['정답']})),store);
      row.review=applied.review;row.unseen=applied.unseen;row.cards=applied.cards;
    }
    // 문제별 맞힘/틀림·카드 목록은 최근 두 번만 남긴다(다음 모의 고르기와 바로 복습에만 쓴다).
    const next=[row,...hist].slice(0,KEEP).map((r,i)=>{if(i<KEEP_IDS)return r;const {wrong,right,cards,...rest}=r;return rest});
    store(HISTORY_KEY,JSON.stringify(next),'3급 모의시험 기록');
  }
  const origCommit=global.mdCommitPastSubmission;
  if(typeof origCommit==='function'){
    global.mdCommitPastSubmission=function(action){
      const queue=typeof pastQueue!=='undefined'?pastQueue:null;
      if(!isSsmMock(queue,curMode()))return origCommit.apply(this,arguments);
      const snapshot=queue.slice(),answers=pastAnswers.slice(),id=typeof pastResultId!=='undefined'?pastResultId:null;
      // 3급 기록을 먼저 쓰고 원래 단계(오답 노트 … 시험지 삭제)를 뒤에 — 시험지 삭제가 끝 단계로 남게.
      return origCommit.call(this,()=>{commit(snapshot,answers,id);action()});
    };
  }

  // ── 결과 화면 분석 ──
  function judge(subjects){
    const order=W().SUBJECT_NAMES;
    const rows=Object.entries(subjects||{}).filter(([,s])=>s&&s.total>0).map(([label,s])=>({label,correct:s.correct,total:s.total,exact:s.correct/s.total*100}))
      .sort((a,b)=>order.indexOf(a.label)-order.indexOf(b.label));
    if(!rows.length)return null;
    const average=rows.reduce((t,r)=>t+r.exact,0)/rows.length;
    const failing=rows.filter(r=>r.exact<40-1e-9).map(r=>({...r,need:Math.max(0,Math.ceil(0.4*r.total-1e-9)-r.correct)}));
    const sim=rows.map(r=>({...r}));failing.forEach(f=>{sim.find(x=>x.label===f.label).correct+=f.need});
    let extra=failing.reduce((t,f)=>t+f.need,0);
    const avg=()=>sim.reduce((t,r)=>t+r.correct/r.total*100,0)/sim.length;
    while(avg()<60-1e-9){const open=sim.filter(r=>r.correct<r.total).sort((a,b)=>a.total-b.total);if(!open.length)break;open[0].correct++;extra++}
    return {rows,average,failing,pass:!failing.length&&average>=60-1e-9,extra};
  }
  const bar=(pct,color)=>`<div style="height:7px;background:#E2E8F0;border-radius:999px;overflow:hidden"><div style="height:100%;width:${Math.max(0,Math.min(100,pct))}%;background:${color}"></div></div>`;
  const tone=pct=>pct>=60?'#059669':pct>=40?'#D97706':'#DC2626';
  function judgementHtml(j){
    if(!j)return '';
    const color=j.pass?'#047857':'#B91C1C';
    const reasons=j.pass?'모든 과목 40점 이상, 평균 60점 이상입니다.':[...j.failing.map(f=>`${esc(f.label)} ${Math.round(f.exact)}점 → 과락(40점)까지 ${f.need}문제 더`),j.average<60?`평균 ${Math.round(j.average*10)/10}점 → 60점 필요`:''].filter(Boolean).join('<br>');
    return `<div data-ssm-judgement style="padding:12px;border-radius:10px;border:1.5px solid ${color};margin:12px 0 14px">
      <div style="font-size:16px;font-weight:900;color:${color}">${j.pass?'합격선 통과':'합격선 미달'} · 평균 ${Math.round(j.average*10)/10}점</div>
      <div style="font-size:12px;color:#334155;margin-top:6px;line-height:1.6">${reasons}${j.pass?'':`<br><b>최소 ${j.extra}문제 더 맞히면 합격선</b>`}</div>
      <div style="font-size:10px;color:#64748B;margin-top:8px">합격 기준: 과목마다 40점 이상, 전 과목 평균 60점 이상. 안 푼 문제는 0점으로 계산합니다.</div></div>`;
  }
  function subjectsHtml(row){
    const order=W().SUBJECT_NAMES;
    return Object.entries(row.subjects||{}).sort((a,b)=>order.indexOf(a[0])-order.indexOf(b[0])).map(([name,s])=>
      `<div style="padding:9px 0;border-top:1px solid #EEF2F7"><div style="display:flex;justify-content:space-between;gap:8px;font-size:13px"><b>${esc(name)}</b><b style="color:${tone(s.score)}">${s.score}점 <span style="font-size:11px;color:#64748B;font-weight:600">${s.correct}/${s.total}</span></b></div><div style="margin-top:5px">${bar(s.score,tone(s.score))}</div></div>`).join('');
  }
  function chaptersHtml(row){
    const w=W();
    const list=Object.entries(row.ch||{}).map(([n,v])=>({c:w.chapterOf(Number(n)),ok:Number(v[0])||0,total:Number(v[1])||0})).filter(x=>x.c&&x.total)
      // 문제가 한두 개뿐인 장이 0%로 맨 위에 오지 않게, 정렬은 (맞힘+1)/(문제+2)로.
      .map(x=>({...x,pct:Math.round(x.ok/x.total*100),rank:(x.ok+1)/(x.total+2)})).sort((a,b)=>a.rank-b.rank||b.total-a.total);
    const weakest=list.filter(x=>x.pct<100).slice(0,8);
    if(!weakest.length)return '<div style="font-size:12px;color:#047857;font-weight:700">모든 장을 다 맞혔습니다.</div>';
    return weakest.map(x=>`<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid #EEF2F7">
        <div style="flex:1;min-width:0"><div style="font-size:13px;font-weight:700;line-height:1.45"><span style="color:${w.color()};font-weight:900">${esc(x.c.label)}</span> ${esc(x.c.title)}</div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:4px"><div style="flex:0 0 90px">${bar(x.pct,tone(x.pct))}</div><span style="font-size:11px;color:#64748B;font-weight:700">${x.ok}/${x.total} · ${x.pct}%</span></div></div>
        ${x.c.core?`<button type="button" class="btn btn-outline" style="flex:none;width:auto;min-width:0;min-height:0;white-space:nowrap;margin:0;padding:7px 12px;font-size:12px;font-weight:800;border-color:#94A3B8;color:#334155" onclick="mdSsmConceptChapter(${x.c.n})">이 장 학습</button>`:''}</div>`).join('');
  }
  function trendHtml(row){
    const list=loadHistory().filter(r=>r.sig===row.sig).slice(0,6);
    if(list.length<2)return '<div style="font-size:12px;color:#64748B">같은 과목 구성으로 모의를 한 번 더 보면 여기서 점수 변화를 비교합니다.</div>';
    const order=W().SUBJECT_NAMES,subjects=Object.keys(row.subjects||{}).sort((a,b)=>order.indexOf(a)-order.indexOf(b));
    const short={'선박관계법규':'법규','해사안전관리론':'안전관리','해사안전경영론':'안전경영','선박자원관리론':'자원관리','산업안전관리':'산업안전'};
    const date=at=>{const d=new Date(at);return Number.isFinite(d.getTime())?`${d.getMonth()+1}/${d.getDate()}`:'—'};
    const diff=(a,b)=>typeof a==='number'&&typeof b==='number'&&a!==b?`<span style="font-size:10px;color:${a>b?'#059669':'#DC2626'}">${a>b?'▲':'▼'}${Math.abs(a-b)}</span>`:'';
    const rows=list.map((r,i)=>{const prev=list[i+1],cur=String(r.id)===String(row.id);
      const cells=subjects.map(s=>{const v=r.subjects&&r.subjects[s]?r.subjects[s].score:null,p=prev&&prev.subjects&&prev.subjects[s]?prev.subjects[s].score:null;return `<td style="padding:5px;text-align:center">${v==null?'—':v}${diff(v,p)}</td>`}).join('');
      return `<tr style="${cur?'background:#F1F5F9;font-weight:800':''}"><td style="padding:5px;white-space:nowrap">${date(r.at)}${cur?' (이번)':''}</td><td style="padding:5px;text-align:center"><b>${r.score}</b>${diff(r.score,prev&&prev.score)}</td>${cells}</tr>`}).join('');
    return `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="color:#64748B"><th style="padding:5px;text-align:left">날짜</th><th style="padding:5px">전체</th>${subjects.map(s=>`<th style="padding:5px">${esc(short[s]||s)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function render(){
    if(typeof currentMode==='undefined'||currentMode!=='past-result')return;
    if(typeof pastQueue==='undefined'||!isSsmMock(pastQueue,curMode()))return;
    const app=document.getElementById('app');
    if(!app||document.getElementById('md-ssm-mock-analysis')||!W())return;
    const id=String((typeof pastResultId!=='undefined'&&pastResultId)||'');
    const row=loadHistory().find(r=>String(r.id)===id)||{id,...summarize(pastQueue,pastAnswers)};
    const color=W().color();
    const cards=Array.isArray(row.cards)?row.cards:[];
    const feed=cards.length?`<div data-ssm-mock-cards style="padding:12px;border-radius:10px;background:#F8FAFC;border:1px solid #E2E8F0;margin-top:14px">
        <div style="font-size:13px;font-weight:900">틀린 문제의 카드 ${cards.length}장</div>
        <div style="font-size:12px;color:#475569;margin-top:4px;line-height:1.6">${row.review?`배운 카드 ${row.review}장은 내일 복습에 넣었습니다.`:''}${row.unseen?` 아직 안 배운 카드 ${row.unseen}장은 새 카드로 남아 있습니다.`:''} 다음 모의에는 약한 장을 조금 더 섞습니다.</div>
        <button type="button" class="btn btn-accent" style="width:100%;margin:10px 0 0;padding:12px;font-size:14px;font-weight:800;background:${color};border-color:${color}" onclick="mdSsmMockReviewCards()">틀린 문제의 카드 지금 복습하기${cards.length>16?' (먼저 16장)':''}</button></div>`:'';
    const host=document.createElement('section');
    host.id='md-ssm-mock-analysis';host.className='card';host.style.cssText=`margin-top:14px;border-left:4px solid ${color}`;
    host.innerHTML=`<div style="font-size:18px;font-weight:900">3급 모의시험 분석</div>
      ${judgementHtml(judge(row.subjects))}
      <div style="font-size:13px;font-weight:900;margin-top:6px">과목별 점수</div>${subjectsHtml(row)}
      ${feed}
      <div style="font-size:13px;font-weight:900;margin:16px 0 2px">장별 정답률 <span style="font-size:11px;color:#64748B;font-weight:600">· 낮은 장부터</span></div>${chaptersHtml(row)}
      <div style="font-size:13px;font-weight:900;margin:16px 0 6px">지난 모의와 비교 <span style="font-size:11px;color:#64748B;font-weight:600">· 같은 과목 구성</span></div>${trendHtml(row)}`;
    const firstCard=app.querySelector('.card');
    if(firstCard&&firstCard.parentNode)firstCard.parentNode.insertBefore(host,firstCard.nextSibling);else app.appendChild(host);
  }
  function reviewLast(){
    const id=String((typeof pastResultId!=='undefined'&&pastResultId)||'');
    const hist=loadHistory(),row=hist.find(r=>String(r.id)===id)||hist[0];
    if(!row||!Array.isArray(row.cards)||!row.cards.length){showToast('복습할 카드가 없습니다.');return}
    C().reviewCards(row.cards,'모의에서 틀린 카드');
  }
  const app=document.getElementById('app');
  if(app&&typeof MutationObserver!=='undefined')new MutationObserver(()=>{(global.requestAnimationFrame||setTimeout)(render)}).observe(app,{childList:true});

  global.__mdSsmMock={HISTORY_KEY,loadHistory,chapterWeakness,lastResults,weightOf,weightedPick,summarize,judge,isSsmMock,commit,render};
  global.mdSsmStartMock=startMock;
  global.mdSsmMockReviewCards=reviewLast;
})(window);
